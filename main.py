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

sys.path.insert(0, os.path.dirname(__file__))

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
from tools import create_web_tool_registry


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


class Plugin:
    def __init__(self):
        self.settings = SettingsManager(name="settings", settings_directory=_settings_directory())

    def _get_settings(self) -> dict:
        stored = self.settings.getSetting("settings", DEFAULT_SETTINGS.copy())
        merged = {**DEFAULT_SETTINGS, **stored}
        return {key: merged[key] for key in DEFAULT_SETTINGS}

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

    async def capture_screenshot(self) -> dict:
        decky.logger.info("Attempting screenshot capture")
        return await asyncio.to_thread(capture_screenshot, _runtime_directory())

    async def ask_assistant(
        self,
        question: str,
        include_screenshot: bool,
        game_context: dict | None,
        conversation_id: str | None = None,
        history: list[dict] | None = None,
        request_id: str | None = None,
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
            screenshot = await self.capture_screenshot()
            if not screenshot.get("success"):
                raise ProviderError(screenshot.get("error") or "Screenshot capture failed.")
            image_base64 = screenshot.get("image_base64")
            used_screenshot = True

        context = dict(game_context or {})
        if used_screenshot:
            context["has_screenshot"] = True

        web_tools_enabled = bool(settings.get("web_tools_enabled", False))
        system_prompt = build_system_prompt(
            settings.get("spoiler_mode", "hint"),
            context,
            web_tools_enabled,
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

        answer = ""
        reasoning = ""

        try:
            if web_tools_enabled:
                tool_registry = create_web_tool_registry(
                    settings.get("searxng_base_url", ""),
                    verify_ssl=bool(settings.get("verify_ssl", True)),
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
                if web_tools_enabled:
                    tool_registry = create_web_tool_registry(
                    settings.get("searxng_base_url", ""),
                    verify_ssl=bool(settings.get("verify_ssl", True)),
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
                        on_chunk=on_chunk,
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
        decky.logger.info("decky-assist loaded")

    async def _unload(self):
        decky.logger.info("decky-assist unloading")

    async def _uninstall(self):
        decky.logger.info("decky-assist uninstalling")

    async def _migration(self):
        decky.logger.info("decky-assist migration complete")
