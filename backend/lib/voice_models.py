"""Catalog and download support for offline sherpa-onnx Whisper speech models.

Models are fetched from the sherpa-onnx release index and stored under the
plugin's persistent data directory so they survive plugin restarts.
"""

from __future__ import annotations

import json
import os
import shutil
import ssl
import tarfile
import tempfile
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

from .voice_stt import VoiceError

ProgressPhase = Literal["download", "extract"]
ProgressCallback = Callable[[ProgressPhase, int, int], None]

_BASE_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models"
_USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)
MODEL_MANIFEST = "model.json"


@dataclass(frozen=True)
class VoiceModel:
    name: str
    label: str
    language: str
    size_mb: int
    whisper_language: str
    slow_on_steam_deck: bool = False

    @property
    def url(self) -> str:
        return f"{_BASE_URL}/sherpa-onnx-{self.name}.tar.bz2"


# Sherpa-onnx Whisper models (smallest → largest). Tiny/base are fastest on Steam Deck CPU.
VOICE_MODELS: tuple[VoiceModel, ...] = (
    VoiceModel("whisper-tiny.en", "English — Tiny (fast)", "en", 113, "en"),
    VoiceModel("whisper-tiny", "Multilingual — Tiny (fast)", "multi", 111, ""),
    VoiceModel("whisper-base.en", "English — Base", "en", 199, "en"),
    VoiceModel("whisper-base", "Multilingual — Base", "multi", 198, ""),
    VoiceModel("whisper-distil-small.en", "English — Distil Small", "en", 432, "en"),
    VoiceModel("whisper-small.en", "English — Small", "en", 606, "en"),
    VoiceModel("whisper-small", "Multilingual — Small", "multi", 610, ""),
    VoiceModel("whisper-turbo", "Multilingual — Turbo", "multi", 538, ""),
    VoiceModel("whisper-distil-medium.en", "English — Distil Medium", "en", 960, "en"),
    VoiceModel("whisper-distil-large-v2", "Multilingual — Distil Large v2", "multi", 550, ""),
    VoiceModel("whisper-distil-large-v3", "Multilingual — Distil Large v3", "multi", 505, ""),
    VoiceModel("whisper-distil-large-v3.5", "Multilingual — Distil Large v3.5", "multi", 504, ""),
    VoiceModel("whisper-large-v1", "Multilingual — Large v1", "multi", 1017, "", slow_on_steam_deck=True),
    VoiceModel("whisper-large-v2", "Multilingual — Large v2", "multi", 1082, "", slow_on_steam_deck=True),
    VoiceModel("whisper-large-v3", "Multilingual — Large v3", "multi", 1019, "", slow_on_steam_deck=True),
    VoiceModel(
        "whisper-medium.en",
        "English — Medium",
        "en",
        1818,
        "en",
        slow_on_steam_deck=True,
    ),
    VoiceModel(
        "whisper-medium",
        "Multilingual — Medium",
        "multi",
        1842,
        "",
        slow_on_steam_deck=True,
    ),
)

_MODELS_BY_NAME = {model.name: model for model in VOICE_MODELS}


def whisper_language_for_model(name: str) -> str:
    model = _MODELS_BY_NAME.get(name)
    return model.whisper_language if model else ""


def _ssl_context(verify_ssl: bool) -> ssl.SSLContext | None:
    if verify_ssl:
        return None
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    return context


def model_install_dir(models_root: str, name: str) -> str:
    return os.path.join(models_root, name)


def manifest_path(models_root: str, name: str) -> str:
    return os.path.join(model_install_dir(models_root, name), MODEL_MANIFEST)


def _read_manifest(install_dir: str) -> dict | None:
    path = os.path.join(install_dir, MODEL_MANIFEST)
    if not os.path.isfile(path):
        return None
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict):
        return None
    return data


def _manifest_is_valid(install_dir: str, manifest: dict) -> bool:
    for key in ("encoder", "decoder", "tokens"):
        value = manifest.get(key)
        if not value or not os.path.isfile(value):
            return False
    return True


def is_downloaded(models_root: str, name: str) -> bool:
    install_dir = model_install_dir(models_root, name)
    manifest = _read_manifest(install_dir)
    return manifest is not None and _manifest_is_valid(install_dir, manifest)


def list_models(models_root: str) -> list[dict]:
    """Return the model catalog annotated with on-device download status."""
    catalog: list[dict] = []
    for model in VOICE_MODELS:
        downloaded = is_downloaded(models_root, model.name)
        catalog.append(
            {
                "name": model.name,
                "label": model.label,
                "language": model.language,
                "size_mb": model.size_mb,
                "slow_on_steam_deck": model.slow_on_steam_deck,
                "downloaded": downloaded,
                "path": model_install_dir(models_root, model.name) if downloaded else None,
            }
        )
    return catalog


def _discover_model_files(root: str) -> tuple[str, str, str]:
    encoders: list[str] = []
    decoders: list[str] = []
    tokens: list[str] = []
    for dirpath, _dirnames, filenames in os.walk(root):
        for filename in filenames:
            path = os.path.join(dirpath, filename)
            lower = filename.lower()
            if "encoder" in lower and lower.endswith(".onnx"):
                encoders.append(path)
            elif "decoder" in lower and lower.endswith(".onnx"):
                decoders.append(path)
            elif lower.endswith("-tokens.txt") or lower.endswith("tokens.txt"):
                tokens.append(path)

    def _prefer_int8(paths: list[str]) -> str | None:
        if not paths:
            return None
        for path in paths:
            if ".int8.onnx" in path.lower():
                return path
        return paths[0]

    encoder = _prefer_int8(encoders)
    decoder = _prefer_int8(decoders)
    token_file = tokens[0] if tokens else None
    if not encoder or not decoder or not token_file:
        raise VoiceError("Downloaded model archive is missing encoder, decoder, or tokens files.")
    return encoder, decoder, token_file


def _write_manifest(install_dir: str, whisper_language: str) -> None:
    encoder, decoder, tokens = _discover_model_files(install_dir)
    manifest = {
        "encoder": encoder,
        "decoder": decoder,
        "tokens": tokens,
        "language": whisper_language,
    }
    with open(os.path.join(install_dir, MODEL_MANIFEST), "w", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2)


def download_model(
    models_root: str,
    name: str,
    *,
    verify_ssl: bool = True,
    timeout: int = 120,
    on_progress: ProgressCallback | None = None,
) -> str:
    """Download and extract a model, returning its install directory."""
    model = _MODELS_BY_NAME.get(name)
    if model is None:
        raise VoiceError(f"Unknown speech model: {name}")

    os.makedirs(models_root, exist_ok=True)
    install_dir = model_install_dir(models_root, name)
    if is_downloaded(models_root, name):
        return install_dir

    request = urllib.request.Request(model.url, headers={"User-Agent": _USER_AGENT})
    context = _ssl_context(verify_ssl)

    with tempfile.TemporaryDirectory(dir=models_root) as work_dir:
        archive_path = os.path.join(work_dir, f"{name}.tar.bz2")
        try:
            with urllib.request.urlopen(request, timeout=timeout, context=context) as response, open(
                archive_path, "wb"
            ) as out:
                total = int(response.headers.get("Content-Length") or 0)
                downloaded = 0
                chunk_size = 256 * 1024
                if on_progress:
                    on_progress("download", 0, total)
                while True:
                    chunk = response.read(chunk_size)
                    if not chunk:
                        break
                    out.write(chunk)
                    downloaded += len(chunk)
                    if on_progress:
                        on_progress("download", downloaded, total)
        except (urllib.error.URLError, OSError) as exc:
            raise VoiceError(f"Could not download speech model: {exc}") from exc

        if on_progress:
            on_progress("extract", 0, 0)

        extract_dir = os.path.join(work_dir, "extracted")
        os.makedirs(extract_dir, exist_ok=True)
        try:
            with tarfile.open(archive_path, "r:bz2") as archive:
                if hasattr(tarfile, "data_filter"):
                    archive.extractall(extract_dir, filter="data")
                else:
                    archive.extractall(extract_dir)
        except (tarfile.TarError, OSError) as exc:
            raise VoiceError(f"Downloaded model archive is invalid: {exc}") from exc

        entries = [entry for entry in os.listdir(extract_dir) if not entry.startswith(".")]
        if len(entries) == 1 and os.path.isdir(os.path.join(extract_dir, entries[0])):
            source = os.path.join(extract_dir, entries[0])
        else:
            source = extract_dir

        if os.path.isdir(install_dir):
            shutil.rmtree(install_dir, ignore_errors=True)
        shutil.move(source, install_dir)
        _write_manifest(install_dir, model.whisper_language)

    return install_dir
