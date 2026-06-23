import json
import io
import os
import struct
import subprocess
import wave
from unittest.mock import MagicMock, patch

import pytest

from lib.voice_stt import (
    CaptureSession,
    VoiceError,
    _capture_command,
    _capture_reader_loop,
    _select_capture_tool,
    find_model_files,
    start_capture,
    stop_and_transcribe,
    stop_capture,
    transcribe_wav,
)


def _write_test_wav(path: os.PathLike[str] | str, *, frames: int = 1600) -> None:
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(struct.pack("<h", 1000) * frames)


def _write_model_manifest(model_dir: os.PathLike[str]) -> None:
    root = os.path.join(model_dir, "")
    encoder = os.path.join(root, "tiny-encoder.int8.onnx")
    decoder = os.path.join(root, "tiny-decoder.onnx")
    tokens = os.path.join(root, "tiny-tokens.txt")
    for path in (encoder, decoder, tokens):
        with open(path, "w", encoding="utf-8") as handle:
            handle.write("stub")
    manifest = {
        "encoder": encoder,
        "decoder": decoder,
        "tokens": tokens,
        "language": "en",
    }
    with open(os.path.join(root, "model.json"), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle)


def test_capture_command_parecord_is_mono_16k():
    command = _capture_command("parecord", "/tmp/out.wav")
    assert command[0] == "parecord"
    assert "--channels=1" in command
    assert "--rate=16000" in command
    assert command[-1] == "/tmp/out.wav"


def test_capture_command_parecord_uses_device():
    command = _capture_command("parecord", "/tmp/out.wav", "mic-source")
    assert command[1] == "--device=mic-source"


def test_capture_command_arecord_is_mono_16k():
    command = _capture_command("arecord", "/tmp/out.wav")
    assert command[0] == "arecord"
    assert command[-1] == "/tmp/out.wav"
    assert "16000" in command


def test_capture_command_arecord_uses_pipewire_when_pactl_present():
    with patch("lib.voice_stt.shutil.which", side_effect=lambda tool: tool == "pactl"):
        command = _capture_command("arecord", "/tmp/out.wav")
    assert command[1:3] == ["-D", "pipewire"]


def test_capture_command_unknown_tool_returns_none():
    assert _capture_command("sox", "/tmp/out.wav") is None


def test_select_capture_tool_prefers_parec():
    with patch("lib.voice_stt.shutil.which", side_effect=lambda tool: tool in ("parec", "arecord")):
        assert _select_capture_tool() == "parec"


def test_select_capture_tool_falls_back_to_arecord():
    with patch("lib.voice_stt.shutil.which", side_effect=lambda tool: tool == "arecord"):
        assert _select_capture_tool() == "arecord"


def test_select_capture_tool_returns_none_when_missing():
    with patch("lib.voice_stt.shutil.which", return_value=None):
        assert _select_capture_tool() is None


def test_start_capture_raises_when_no_tool():
    with patch("lib.voice_stt._select_capture_tool", return_value=None):
        with pytest.raises(VoiceError, match="No microphone capture tool"):
            start_capture("/tmp/decky-assist-test")


def test_stream_capture_command_parec_is_raw_mono_16k():
    from lib.voice_stt import _stream_capture_command

    command = _stream_capture_command("parec")
    assert command is not None
    assert command[0] == "parec"
    assert "--record" in command
    assert "--channels=1" in command
    assert "--rate=16000" in command
    assert "--raw" in command


def test_stream_capture_command_parec_uses_device():
    from lib.voice_stt import _stream_capture_command

    command = _stream_capture_command("parec", "mic-source")
    assert command is not None
    assert command[-1] == "--device=mic-source"


def test_start_capture_launches_subprocess(tmp_path):
    fake_process = MagicMock()
    with patch("lib.voice_stt._select_capture_tool", return_value="parec"), patch(
        "lib.voice_stt._default_capture_device", return_value="mic-source"
    ), patch("lib.voice_stt._wake_capture_device"), patch(
        "lib.voice_stt._start_capture_reader"
    ), patch(
        "lib.voice_stt.subprocess.Popen", return_value=fake_process
    ) as popen:
        session = start_capture(str(tmp_path))

    assert session.tool == "parec"
    assert session.process is fake_process
    assert session.wav_path.endswith("decky-assist-voice.wav")
    popen.assert_called_once()
    _args, kwargs = popen.call_args
    assert kwargs["stdout"] == subprocess.PIPE
    assert kwargs["env"]["XDG_RUNTIME_DIR"] == f"/run/user/{os.getuid()}"
    assert _args[0][-1] == "--device=mic-source"


def test_stop_capture_raises_when_no_audio(tmp_path):
    fake_process = MagicMock()
    fake_process.poll.return_value = None
    fake_process.stderr = None
    session = CaptureSession(
        process=fake_process,
        wav_path=str(tmp_path / "missing.wav"),
        tool="parecord",
    )
    with pytest.raises(VoiceError, match="No audio was captured"):
        stop_capture(session)
    assert fake_process.terminate.call_count >= 1


def test_stop_capture_raises_for_header_only_wav(tmp_path):
    wav_path = tmp_path / "empty.wav"
    _write_test_wav(wav_path, frames=0)
    fake_process = MagicMock()
    fake_process.poll.return_value = 0
    fake_process.stderr = b"Connection failure: Connection refused"
    session = CaptureSession(process=fake_process, wav_path=str(wav_path), tool="parecord")
    with pytest.raises(VoiceError, match="Connection refused"):
        stop_capture(session)


def test_stop_capture_returns_path_for_recorded_audio(tmp_path):
    wav_path = tmp_path / "voice.wav"
    _write_test_wav(wav_path)
    fake_process = MagicMock()
    fake_process.poll.return_value = 0  # already exited
    fake_process.stderr = None
    session = CaptureSession(process=fake_process, wav_path=str(wav_path), tool="parec")
    with patch("lib.voice_stt._stop_capture_reader"):
        assert stop_capture(session) == str(wav_path)
    fake_process.terminate.assert_not_called()


def test_stop_capture_raises_for_silent_audio(tmp_path):
    wav_path = tmp_path / "silent.wav"
    _write_test_wav(wav_path, frames=3200)
    with wave.open(str(wav_path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(b"\x00\x00" * 3200)
    fake_process = MagicMock()
    fake_process.poll.return_value = 0
    fake_process.stderr = None
    session = CaptureSession(process=fake_process, wav_path=str(wav_path), tool="parecord")
    with pytest.raises(VoiceError, match="captured silence"):
        stop_capture(session)


def test_capture_reader_auto_stops_after_speech(tmp_path):
    noise = struct.pack("<h", 800) * 1600
    speech = struct.pack("<h", 12000) * 16000
    pcm = noise * 5 + speech + noise * 40

    fake_process = MagicMock()
    fake_process.stdout = io.BytesIO(pcm)
    fake_process.poll.return_value = None
    fake_process.stderr = None

    def terminate() -> None:
        fake_process.poll.return_value = 0

    fake_process.terminate.side_effect = terminate

    wav_path = tmp_path / "voice.wav"
    session = CaptureSession(process=fake_process, wav_path=str(wav_path), tool="parec")
    wav_handle = wave.open(str(wav_path), "wb")
    wav_handle.setnchannels(1)
    wav_handle.setsampwidth(2)
    wav_handle.setframerate(16000)

    _capture_reader_loop(session, wav_handle)

    assert session.auto_stopped
    assert os.path.getsize(wav_path) > 44


def test_find_model_files_reads_manifest(tmp_path):
    model_dir = tmp_path / "whisper-tiny.en"
    model_dir.mkdir()
    _write_model_manifest(model_dir)
    manifest = find_model_files(str(model_dir))
    assert manifest is not None
    assert manifest["language"] == "en"
    assert manifest["encoder"].endswith("tiny-encoder.int8.onnx")


def test_find_model_files_returns_none_when_absent(tmp_path):
    assert find_model_files(str(tmp_path)) is None


def test_transcribe_wav_raises_without_model():
    with pytest.raises(VoiceError, match="No speech model found"):
        transcribe_wav("/tmp/voice.wav", None)


def test_transcribe_wav_uses_sherpa(tmp_path):
    wav_path = tmp_path / "voice.wav"
    _write_test_wav(wav_path)
    model_dir = tmp_path / "whisper-tiny.en"
    model_dir.mkdir()
    _write_model_manifest(model_dir)

    mock_stream = MagicMock()
    mock_stream.result.text = "hello world"
    mock_recognizer = MagicMock()
    mock_recognizer.create_stream.return_value = mock_stream

    with patch("lib.voice_stt._get_recognizer", return_value=mock_recognizer):
        assert transcribe_wav(str(wav_path), str(model_dir)) == "hello world"

    mock_stream.accept_waveform.assert_called_once()
    mock_recognizer.decode_stream.assert_called_once_with(mock_stream)


def test_stop_and_transcribe_skips_silent_follow_up_timeout(tmp_path):
    wav_path = tmp_path / "voice.wav"
    _write_test_wav(wav_path, frames=3200)
    fake_process = MagicMock()
    fake_process.poll.return_value = 0
    fake_process.stderr = None
    session = CaptureSession(
        process=fake_process,
        wav_path=str(wav_path),
        tool="parec",
        ended_without_speech=True,
    )
    assert stop_and_transcribe(session, None) == ""
    assert not wav_path.exists()


def test_stop_and_transcribe_returns_empty_for_silent_capture(tmp_path):
    wav_path = tmp_path / "silent.wav"
    _write_test_wav(wav_path, frames=3200)
    with wave.open(str(wav_path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(b"\x00\x00" * 3200)
    fake_process = MagicMock()
    fake_process.poll.return_value = 0
    fake_process.stderr = None
    session = CaptureSession(process=fake_process, wav_path=str(wav_path), tool="parec")

    with patch("lib.voice_stt.stop_capture", side_effect=VoiceError("Microphone captured silence")):
        assert stop_and_transcribe(session, None) == ""

    assert session.ended_without_speech
