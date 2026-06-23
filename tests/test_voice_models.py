import io
import json
import os
import tarfile
from unittest.mock import patch

import pytest

from lib.voice_models import (
    MODEL_MANIFEST,
    VOICE_MODELS,
    VoiceError,
    download_model,
    is_downloaded,
    list_models,
    model_install_dir,
)


def test_list_models_reports_status_for_full_catalog(tmp_path):
    models = list_models(str(tmp_path))
    assert len(models) == len(VOICE_MODELS)
    assert {m["name"] for m in models} == {m.name for m in VOICE_MODELS}
    assert all(m["downloaded"] is False and m["path"] is None for m in models)


def _write_valid_install(install: os.PathLike[str], *, language: str = "en") -> None:
    root = os.path.join(install, "")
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
        "language": language,
    }
    with open(os.path.join(root, MODEL_MANIFEST), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle)


def test_is_downloaded_true_for_valid_manifest(tmp_path):
    name = VOICE_MODELS[0].name
    install = tmp_path / name
    install.mkdir(parents=True)
    _write_valid_install(install)
    assert is_downloaded(str(tmp_path), name) is True


def test_is_downloaded_false_for_empty_dir(tmp_path):
    name = VOICE_MODELS[0].name
    (tmp_path / name).mkdir()
    assert is_downloaded(str(tmp_path), name) is False


def test_download_unknown_model_raises(tmp_path):
    with pytest.raises(VoiceError, match="Unknown speech model"):
        download_model(str(tmp_path), "does-not-exist")


def _make_model_tar(model_name: str) -> bytes:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:bz2") as archive:
        for filename, content in (
            (f"{model_name}/tiny-encoder.int8.onnx", "encoder"),
            (f"{model_name}/tiny-decoder.onnx", "decoder"),
            (f"{model_name}/tiny-tokens.txt", "tokens"),
        ):
            data = content.encode()
            info = tarfile.TarInfo(name=filename)
            info.size = len(data)
            archive.addfile(info, io.BytesIO(data))
    return buffer.getvalue()


class _FakeResponse(io.BytesIO):
    def __init__(self, payload: bytes):
        super().__init__(payload)
        self.headers = {"Content-Length": str(len(payload))}

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()
        return False


def test_download_model_extracts_top_level_dir(tmp_path):
    model = VOICE_MODELS[0]
    payload = _make_model_tar(model.name)
    with patch(
        "lib.voice_models.urllib.request.urlopen",
        return_value=_FakeResponse(payload),
    ):
        path = download_model(str(tmp_path), model.name)

    assert path == model_install_dir(str(tmp_path), model.name)
    assert os.path.isfile(os.path.join(path, MODEL_MANIFEST))
    assert is_downloaded(str(tmp_path), model.name)


def test_download_model_reports_progress(tmp_path):
    model = VOICE_MODELS[0]
    payload = _make_model_tar(model.name)
    events: list[tuple[str, int, int]] = []
    with patch(
        "lib.voice_models.urllib.request.urlopen",
        return_value=_FakeResponse(payload),
    ):
        download_model(
            str(tmp_path),
            model.name,
            on_progress=lambda phase, downloaded, total: events.append((phase, downloaded, total)),
        )

    assert events[0] == ("download", 0, len(payload))
    download_events = [event for event in events if event[0] == "download"]
    assert download_events[-1] == ("download", len(payload), len(payload))
    assert ("extract", 0, 0) in events
    assert [event[1] for event in download_events] == sorted(event[1] for event in download_events)


def test_download_model_skips_when_already_present(tmp_path):
    model = VOICE_MODELS[0]
    install = tmp_path / model.name
    install.mkdir(parents=True)
    _write_valid_install(install)
    with patch("lib.voice_models.urllib.request.urlopen") as urlopen:
        path = download_model(str(tmp_path), model.name)

    urlopen.assert_not_called()
    assert path == str(install)


def test_download_model_wraps_network_errors(tmp_path):
    model = VOICE_MODELS[0]
    import urllib.error

    with patch(
        "lib.voice_models.urllib.request.urlopen",
        side_effect=urllib.error.URLError("boom"),
    ):
        with pytest.raises(VoiceError, match="Could not download speech model"):
            download_model(str(tmp_path), model.name)
