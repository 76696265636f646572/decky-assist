"""Offline speech-to-text capture for Steam Deck / Game Mode.

Captures microphone audio with PulseAudio (``parecord``) or ALSA (``arecord``)
and transcribes it locally with sherpa-onnx (Whisper). All audio stays on the
device; nothing is sent to the configured AI provider until the user submits
the resulting text.
"""

from __future__ import annotations

import array
import json
import os
import shutil
import struct
import subprocess
import threading
import wave
from dataclasses import dataclass
from typing import Any

_MODEL_MANIFEST = "model.json"
_CAPTURE_RATE = 16000
_WAV_FILENAME = "decky-assist-voice.wav"
_MIN_CAPTURE_FRAMES = 1600  # ~100 ms at 16 kHz
_MIN_PEAK_AMPLITUDE = 128  # reject all-zero / near-silent captures
_RECOGNIZER_THREADS = 2

_recognizer_cache: dict[str, Any] = {}
_recognizer_lock = threading.Lock()


class VoiceError(Exception):
    """Raised when voice capture or transcription cannot be completed."""


@dataclass
class CaptureSession:
    process: subprocess.Popen
    wav_path: str
    tool: str


def _capture_env() -> dict[str, str]:
    """Environment for PipeWire/Pulse capture tools on SteamOS."""
    env = os.environ.copy()
    env.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
    return env


def _default_capture_device() -> str | None:
    """Return the default PulseAudio/PipeWire input source, if available."""
    if not shutil.which("pactl"):
        return None
    try:
        result = subprocess.run(
            ["pactl", "get-default-source"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
            env=_capture_env(),
        )
    except (subprocess.SubprocessError, OSError):
        return None
    device = (result.stdout or "").strip()
    return device or None


def _wake_capture_device(device: str | None) -> None:
    """Unmute the capture source so PipeWire does not record silence."""
    if not shutil.which("pactl"):
        return
    target = device or "@DEFAULT_SOURCE@"
    try:
        subprocess.run(
            ["pactl", "set-source-mute", target, "0"],
            capture_output=True,
            timeout=2,
            check=False,
            env=_capture_env(),
        )
    except (subprocess.SubprocessError, OSError):
        pass


def _capture_command(tool: str, wav_path: str, device: str | None = None) -> list[str] | None:
    if tool == "parecord":
        command = [
            "parecord",
            "--channels=1",
            f"--rate={_CAPTURE_RATE}",
            "--format=s16le",
            "--file-format=wav",
            wav_path,
        ]
        if device:
            command[1:1] = [f"--device={device}"]
        return command
    if tool == "arecord":
        command = [
            "arecord",
            "-q",
            "-f",
            "S16_LE",
            "-r",
            str(_CAPTURE_RATE),
            "-c",
            "1",
            wav_path,
        ]
        if device:
            command[1:1] = ["-D", device]
        elif shutil.which("pactl"):
            command[1:1] = ["-D", "pipewire"]
        return command
    return None


def _select_capture_tool() -> str | None:
    for tool in ("parecord", "arecord"):
        if shutil.which(tool):
            return tool
    return None


def _wav_frame_count(wav_path: str) -> int:
    with wave.open(wav_path, "rb") as wav_file:
        return wav_file.getnframes()


def _wav_peak_amplitude(wav_path: str) -> int:
    with wave.open(wav_path, "rb") as wav_file:
        frames = wav_file.readframes(wav_file.getnframes())
    if not frames:
        return 0
    samples = struct.unpack(f"<{len(frames) // 2}h", frames)
    return max(abs(sample) for sample in samples)


def start_capture(runtime_dir: str) -> CaptureSession:
    """Start recording the microphone to a WAV file and return the session."""
    tool = _select_capture_tool()
    if not tool:
        raise VoiceError(
            "No microphone capture tool found. Install pulseaudio-utils (parecord) "
            "or alsa-utils (arecord)."
        )

    os.makedirs(runtime_dir, exist_ok=True)
    wav_path = os.path.join(runtime_dir, _WAV_FILENAME)
    try:
        if os.path.isfile(wav_path):
            os.remove(wav_path)
    except OSError:
        pass

    device = _default_capture_device()
    _wake_capture_device(device)
    command = _capture_command(tool, wav_path, device)
    assert command is not None  # tool came from _select_capture_tool

    try:
        process = subprocess.Popen(
            command,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            env=_capture_env(),
        )
    except OSError as exc:
        raise VoiceError(f"Could not start microphone capture: {exc}") from exc

    return CaptureSession(process=process, wav_path=wav_path, tool=tool)


def stop_capture(session: CaptureSession) -> str:
    """Stop recording and return the path to the captured WAV file."""
    process = session.process
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)

    stderr = b""
    if process.stderr is not None:
        read = getattr(process.stderr, "read", None)
        if callable(read):
            stderr = read()
        elif isinstance(process.stderr, bytes):
            stderr = process.stderr

    if not os.path.isfile(session.wav_path):
        raise VoiceError(
            "No audio was captured. Check the microphone is connected and unmuted."
        )

    try:
        frame_count = _wav_frame_count(session.wav_path)
    except (wave.Error, OSError) as exc:
        raise VoiceError(f"Could not read captured audio: {exc}") from exc

    if frame_count < _MIN_CAPTURE_FRAMES:
        detail = stderr.decode(errors="replace").strip()
        if detail:
            detail = f" ({detail})"
        raise VoiceError(
            "No audio was captured. Check the microphone is connected and unmuted."
            f"{detail}"
        )

    if _wav_peak_amplitude(session.wav_path) < _MIN_PEAK_AMPLITUDE:
        raise VoiceError(
            "Microphone captured silence. In Steam Settings, open Voice and "
            "confirm your microphone is enabled, then try again."
        )

    return session.wav_path


def find_model_files(model_dir: str | None) -> dict | None:
    """Load a downloaded model manifest from the install directory."""
    if not model_dir or not os.path.isdir(model_dir):
        return None
    manifest_path = os.path.join(model_dir, _MODEL_MANIFEST)
    if not os.path.isfile(manifest_path):
        return None
    try:
        with open(manifest_path, encoding="utf-8") as handle:
            manifest = json.load(handle)
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(manifest, dict):
        return None
    for key in ("encoder", "decoder", "tokens"):
        path = manifest.get(key)
        if not path or not os.path.isfile(path):
            return None
    return manifest


def _read_wav_samples(wav_path: str) -> tuple[array.array, int]:
    try:
        wave_file = wave.open(wav_path, "rb")
    except (wave.Error, OSError) as exc:
        raise VoiceError(f"Could not read captured audio: {exc}") from exc

    with wave_file:
        if wave_file.getnchannels() != 1 or wave_file.getsampwidth() != 2:
            raise VoiceError("Captured audio is not 16-bit mono PCM.")
        sample_rate = wave_file.getframerate()
        frames = wave_file.readframes(wave_file.getnframes())

    if not frames:
        return array.array("f"), sample_rate

    samples_int16 = array.array("h")
    samples_int16.frombytes(frames)
    samples_float32 = array.array("f", (sample / 32768.0 for sample in samples_int16))
    return samples_float32, sample_rate


def _get_recognizer(manifest: dict) -> Any:
    cache_key = manifest["encoder"]
    with _recognizer_lock:
        cached = _recognizer_cache.get(cache_key)
        if cached is not None:
            return cached

        try:
            import sherpa_onnx  # type: ignore[import-not-found]
        except ImportError as exc:
            raise VoiceError(
                "The 'sherpa-onnx' package is not installed in the plugin backend."
            ) from exc

        language = manifest.get("language") or ""
        recognizer = sherpa_onnx.OfflineRecognizer.from_whisper(
            encoder=manifest["encoder"],
            decoder=manifest["decoder"],
            tokens=manifest["tokens"],
            num_threads=_RECOGNIZER_THREADS,
            language=language,
        )
        _recognizer_cache[cache_key] = recognizer
        return recognizer


def transcribe_wav(wav_path: str, model_dir: str | None) -> str:
    """Transcribe a WAV file with sherpa-onnx Whisper."""
    manifest = find_model_files(model_dir)
    if not manifest:
        raise VoiceError(
            "No speech model found. Download a model in Settings or check the model path."
        )

    samples, sample_rate = _read_wav_samples(wav_path)
    if len(samples) == 0:
        return ""

    recognizer = _get_recognizer(manifest)
    stream = recognizer.create_stream()
    stream.accept_waveform(sample_rate, samples)
    recognizer.decode_stream(stream)
    return (stream.result.text or "").strip()


def stop_and_transcribe(session: CaptureSession, model_dir: str | None) -> str:
    """Stop the capture session, transcribe it, and clean up the WAV file."""
    wav_path = stop_capture(session)
    try:
        return transcribe_wav(wav_path, model_dir)
    finally:
        try:
            os.remove(wav_path)
        except OSError:
            pass
