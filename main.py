import asyncio
import os
import sys

import decky

try:
    from settings import SettingsManager
except ImportError:  # pragma: no cover - local dev without Decky runtime
    class SettingsManager:  # type: ignore[no-redef]
        def __init__(self, name: str, settings_directory: str):
            self._path = os.path.join(settings_directory, f"{name}.json")
            self._data: dict = {}

        def read(self):
            if os.path.isfile(self._path):
                import json

                with open(self._path, "r", encoding="utf-8") as handle:
                    self._data = json.load(handle)
            return self._data

        def getSetting(self, key: str, defaults):
            return self._data.get(key, defaults)

        def setSetting(self, key: str, value):
            self._data[key] = value

        def commit(self):
            import json

            os.makedirs(os.path.dirname(self._path), exist_ok=True)
            with open(self._path, "w", encoding="utf-8") as handle:
                json.dump(self._data, handle, indent=2)

_plugin_dir = os.path.dirname(__file__)
sys.path.insert(0, _plugin_dir)
_backend_dir = os.path.join(_plugin_dir, "backend")
if os.path.isdir(_backend_dir):
    sys.path.insert(0, _backend_dir)
_py_modules = os.path.join(_plugin_dir, "py_modules")
if os.path.isdir(_py_modules):
    sys.path.insert(0, _py_modules)

from lib.game_context import enrich_game_context
from lib.game_detection import detect_running_game
from lib.prompts import build_system_prompt
from lib.provider_client import (
    ProviderError,
    chat_completion,
    chat_completion_with_tools,
    fetch_models,
    stream_chat_completion,
    stream_chat_completion_with_tools,
    verify_provider_connection,
)
from lib.screenshot import capture_screenshot
from lib.settings_defaults import DEFAULT_SETTINGS
from lib.voice_models import download_model, is_downloaded, list_models
from lib.voice_vad import clamp_follow_up_listen_seconds
from lib.voice_stt import (
    CaptureSession,
    VoiceError,
    get_capture_status,
    start_capture,
    stop_and_transcribe,
    stop_capture,
)
from tools import create_assistant_tool_registry


def _settings_directory() -> str:
    return (
        os.environ.get("DECKY_PLUGIN_SETTINGS_DIR")
        or getattr(decky, "DECKY_PLUGIN_SETTINGS_DIR", None)
        or os.path.join(os.path.expanduser("~"), ".config", "decky-assist")
    )


def _runtime_directory() -> str:
    return (
        getattr(decky, "DECKY_RUNTIME_DIR", None)
        or getattr(decky, "decky_RUNTIME_DIR", None)
        or os.path.join(os.path.expanduser("~"), ".local", "share", "decky-assist")
    )


def _plugin_directory() -> str:
    return (
        os.environ.get("DECKY_PLUGIN_DIR")
        or getattr(decky, "DECKY_PLUGIN_DIR", None)
        or os.path.dirname(__file__)
    )


def _models_directory() -> str:
    return os.path.join(_runtime_directory(), "models")


class Plugin:
    def __init__(self):
        self.settings = SettingsManager(name="settings", settings_directory=_settings_directory())
        self._voice_session: CaptureSession | None = None

    def _get_settings(self) -> dict:
        stored = self.settings.getSetting("settings", DEFAULT_SETTINGS.copy())
        merged = {**DEFAULT_SETTINGS, **stored}
        if "game_library_tool_enabled" in stored:
            legacy = bool(stored["game_library_tool_enabled"])
            if "installed_games_tool_enabled" not in stored:
                merged["installed_games_tool_enabled"] = legacy
            if "owned_games_tool_enabled" not in stored:
                merged["owned_games_tool_enabled"] = legacy
        cleaned = {key: merged[key] for key in DEFAULT_SETTINGS}
        if str(cleaned.get("voice_model_name", "")).startswith("vosk-"):
            cleaned["voice_model_name"] = ""
            cleaned["voice_model_path"] = ""
        cleaned["voice_follow_up_listen_seconds"] = clamp_follow_up_listen_seconds(
            cleaned.get(
                "voice_follow_up_listen_seconds",
                DEFAULT_SETTINGS["voice_follow_up_listen_seconds"],
            )
        )
        return cleaned

    def _save_settings(self, updated: dict) -> dict:
        merged = {**DEFAULT_SETTINGS, **updated}
        cleaned = {key: merged[key] for key in DEFAULT_SETTINGS}
        self.settings.setSetting("settings", cleaned)
        self.settings.commit()
        return cleaned

    async def get_settings(self) -> dict:
        return self._get_settings()

    async def save_settings(self, settings: dict) -> dict:
        decky.logger.info("Saving decky-assist settings")
        return await asyncio.to_thread(self._save_settings, settings)

    def _provider_kwargs(self, settings: dict) -> dict:
        return {
            "verify_ssl": bool(settings.get("verify_ssl", True)),
        }

    async def fetch_provider_models(self) -> dict:
        settings = self._get_settings()
        base_url = settings.get("base_url", "").strip()
        if not base_url:
            raise ProviderError("Configure a provider base URL before fetching models.")

        models = await asyncio.to_thread(
            fetch_models,
            base_url,
            settings.get("api_key") or None,
            20,
            **self._provider_kwargs(settings),
        )
        return {"models": models}

    async def test_provider_connection(self) -> dict:
        settings = self._get_settings()
        return await asyncio.to_thread(
            verify_provider_connection,
            settings.get("base_url", ""),
            settings.get("api_key") or None,
            settings.get("model", ""),
            20,
            **self._provider_kwargs(settings),
        )

    async def get_running_game(self) -> dict:
        return await asyncio.to_thread(detect_running_game)

    async def start_voice_recording(self, follow_up: bool = False) -> dict:
        settings = self._get_settings()
        if not settings.get("voice_input_enabled"):
            raise VoiceError("Enable voice input in Settings first.")

        model_name = str(settings.get("voice_model_name") or "").strip()
        if model_name and not is_downloaded(_models_directory(), model_name):
            raise VoiceError(
                "Speech model is not downloaded. Download it in Settings before using voice input."
            )

        if self._voice_session is not None:
            try:
                await asyncio.to_thread(stop_capture, self._voice_session)
            except VoiceError:
                pass
            self._voice_session = None

        no_speech_timeout_ms = None
        if follow_up:
            listen_seconds = settings["voice_follow_up_listen_seconds"]
            no_speech_timeout_ms = listen_seconds * 1000
            decky.logger.info(
                "Starting follow-up voice capture (listen %ss for speech)",
                listen_seconds,
            )
        else:
            decky.logger.info("Starting voice capture")
        loop = asyncio.get_running_loop()

        def on_auto_stop() -> None:
            asyncio.run_coroutine_threadsafe(
                decky.emit("voice_recording_level", {"auto_stopped": True}),
                loop,
            )

        self._voice_session = await asyncio.to_thread(
            start_capture,
            _runtime_directory(),
            on_auto_stop,
            no_speech_timeout_ms=no_speech_timeout_ms,
        )
        return {"recording": True}

    async def stop_voice_recording(self) -> dict:
        session = self._voice_session
        self._voice_session = None
        if session is None:
            return {"transcript": "", "recording": False, "no_speech_timeout": False}

        settings = self._get_settings()
        model_path = (settings.get("voice_model_path") or "").strip() or None
        decky.logger.info("Stopping voice capture and transcribing")
        transcript = await asyncio.to_thread(stop_and_transcribe, session, model_path)
        return {
            "transcript": transcript,
            "recording": False,
            "no_speech_timeout": session.ended_without_speech,
        }

    async def get_voice_recording_status(self) -> dict:
        return get_capture_status(self._voice_session)

    async def list_voice_models(self) -> dict:
        models = await asyncio.to_thread(list_models, _models_directory())
        return {"models": models}

    async def download_voice_model(self, name: str) -> dict:
        settings = self._get_settings()
        loop = asyncio.get_running_loop()

        def on_progress(phase: str, current: int, total: int) -> None:
            percent = round(current / total * 100, 1) if phase == "download" and total else None
            asyncio.run_coroutine_threadsafe(
                decky.emit(
                    "voice_model_download",
                    {
                        "name": name,
                        "phase": phase,
                        "downloaded_bytes": current,
                        "total_bytes": total,
                        "percent": percent,
                    },
                ),
                loop,
            )

        decky.logger.info("Downloading voice model %s", name)
        path = await asyncio.to_thread(
            download_model,
            _models_directory(),
            name,
            verify_ssl=bool(settings.get("verify_ssl", True)),
            on_progress=on_progress,
        )
        return {"name": name, "path": path}

    async def capture_screenshot(self) -> dict:
        decky.logger.info("Attempting screenshot capture")
        return await asyncio.to_thread(
            capture_screenshot,
            _runtime_directory(),
        )

    async def ask_assistant(
        self,
        question: str,
        include_screenshot: bool,
        game_context: dict | None,
        conversation_id: str | None = None,
        history: list[dict] | None = None,
        request_id: str | None = None,
        library_games: list[dict] | None = None,
        screenshot_base64: str | None = None,
    ) -> dict:
        settings = self._get_settings()
        base_url = settings.get("base_url", "").strip()
        model = settings.get("model", "").strip()

        if not base_url:
            raise ProviderError("Configure a provider base URL in Settings.")
        if not model:
            raise ProviderError("Select a model in Settings.")
        if not question or not question.strip():
            raise ProviderError("Enter a question before asking.")

        image_base64 = None
        used_screenshot = False

        if include_screenshot:
            if screenshot_base64 and screenshot_base64.strip():
                image_base64 = screenshot_base64.strip()
                used_screenshot = True
            else:
                screenshot = await self.capture_screenshot()
                if not screenshot.get("success"):
                    raise ProviderError(screenshot.get("error") or "Screenshot capture failed.")
                image_base64 = screenshot.get("image_base64")
                used_screenshot = True

        context = enrich_game_context(game_context)
        if used_screenshot:
            context["has_screenshot"] = True

        web_tools_enabled = bool(settings.get("web_tools_enabled", False))
        installed_games_tool_enabled = bool(settings.get("installed_games_tool_enabled", False))
        owned_games_tool_enabled = bool(settings.get("owned_games_tool_enabled", False))
        game_launch_tool_enabled = bool(settings.get("game_launch_tool_enabled", False))
        library_tools_enabled = installed_games_tool_enabled or owned_games_tool_enabled
        tools_enabled = web_tools_enabled or library_tools_enabled
        system_prompt = build_system_prompt(
            settings.get("spoiler_mode", "hint"),
            context,
            web_tools_enabled,
            installed_games_tool_enabled,
            owned_games_tool_enabled,
            game_launch_tool_enabled,
        )

        loop = asyncio.get_running_loop()
        provider_kwargs = self._provider_kwargs(settings)

        def on_chunk(chunk_type: str, payload) -> None:
            if not request_id or not request_id.strip():
                return

            event = {
                "request_id": request_id.strip(),
                "type": chunk_type,
            }
            if isinstance(payload, dict):
                event.update(payload)
            else:
                event["delta"] = payload

            asyncio.run_coroutine_threadsafe(
                decky.emit(
                    "assistant_stream",
                    event,
                ),
                loop,
            )

        def request_launch(app_id: int) -> None:
            decky.logger.info("Requesting Steam launch for app_id=%s", app_id)
            asyncio.run_coroutine_threadsafe(
                decky.emit("launch_steam_game", {"app_id": app_id}),
                loop,
            )

        launch_game_handler = request_launch if game_launch_tool_enabled else None

        answer = ""
        reasoning = ""

        try:
            if tools_enabled:
                tool_registry = create_assistant_tool_registry(
                    web_tools_enabled=web_tools_enabled,
                    searxng_base_url=settings.get("searxng_base_url", ""),
                    verify_ssl=bool(settings.get("verify_ssl", True)),
                    installed_games_tool_enabled=installed_games_tool_enabled,
                    owned_games_tool_enabled=owned_games_tool_enabled,
                    game_launch_tool_enabled=game_launch_tool_enabled,
                    library_snapshot=library_games if library_tools_enabled else None,
                    launch_game=launch_game_handler,
                )
                answer, reasoning = await asyncio.to_thread(
                    stream_chat_completion_with_tools,
                    base_url,
                    settings.get("api_key") or None,
                    model,
                    system_prompt,
                    question.strip(),
                    tool_registry.definitions(),
                    tool_registry.execute,
                    image_base64,
                    120,
                    **provider_kwargs,
                    conversation_id=conversation_id,
                    history=history,
                    on_chunk=on_chunk,
                    tool_status_label=tool_registry.status_label,
                )
            else:
                answer, reasoning = await asyncio.to_thread(
                    stream_chat_completion,
                    base_url,
                    settings.get("api_key") or None,
                    model,
                    system_prompt,
                    question.strip(),
                    image_base64,
                    120,
                    **provider_kwargs,
                    conversation_id=conversation_id,
                    history=history,
                    on_chunk=on_chunk,
                )
        except Exception as stream_exc:
            decky.logger.warning(
                "Streaming chat failed, falling back to blocking completion: %s",
                stream_exc,
            )
            try:
                if tools_enabled:
                    tool_registry = create_assistant_tool_registry(
                        web_tools_enabled=web_tools_enabled,
                        searxng_base_url=settings.get("searxng_base_url", ""),
                        verify_ssl=bool(settings.get("verify_ssl", True)),
                    installed_games_tool_enabled=installed_games_tool_enabled,
                    owned_games_tool_enabled=owned_games_tool_enabled,
                    game_launch_tool_enabled=game_launch_tool_enabled,
                    library_snapshot=library_games if library_tools_enabled else None,
                        launch_game=launch_game_handler,
                    )
                    answer, reasoning = await asyncio.to_thread(
                        chat_completion_with_tools,
                        base_url,
                        settings.get("api_key") or None,
                        model,
                        system_prompt,
                        question.strip(),
                        tool_registry.definitions(),
                        tool_registry.execute,
                        image_base64,
                        120,
                        **provider_kwargs,
                        conversation_id=conversation_id,
                        history=history,
                        tool_status_label=tool_registry.status_label,
                    )
                else:
                    answer, reasoning = await asyncio.to_thread(
                        chat_completion,
                        base_url,
                        settings.get("api_key") or None,
                        model,
                        system_prompt,
                        question.strip(),
                        image_base64,
                        120,
                        **provider_kwargs,
                        conversation_id=conversation_id,
                        history=history,
                    )
            except ProviderError:
                raise
            except Exception as exc:  # pragma: no cover
                decky.logger.exception("ask_assistant failed")
                raise ProviderError(str(exc)) from exc

        return {
            "answer": answer,
            "reasoning": reasoning or None,
            "used_screenshot": used_screenshot,
            "model": model,
            "game_context": context,
        }

    async def _main(self):
        self.settings.read()
        try:
            import sherpa_onnx  # noqa: F401 — bundled in py_modules for offline STT

            decky.logger.info("decky-assist loaded (sherpa-onnx available)")
        except ImportError:
            decky.logger.info(
                "decky-assist loaded (sherpa-onnx missing — run pnpm vendor:py before deploy)"
            )

    async def _unload(self):
        if self._voice_session is not None:
            try:
                await asyncio.to_thread(stop_capture, self._voice_session)
            except VoiceError:
                pass
            self._voice_session = None
        decky.logger.info("decky-assist unloading")

    async def _uninstall(self):
        decky.logger.info("decky-assist uninstalling")

    async def _migration(self):
        decky.logger.info("decky-assist migration complete")
