"""Model-callable assistant tools."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path

from .base import BaseTool, ToolParameter, ToolMetadata, ToolRegistry
from .library_context import LibraryToolContext
from .library_games import ListInstalledGamesTool, ListOwnedGamesTool
from .launch_game import LaunchGameTool
from .web_fetch import WebFetchTool
from .web_search import WebSearchTool

_SETTINGS_PATHS = (
    Path("/home/deck/homebrew/settings/decky-assist/settings.json"),
    Path.home() / "homebrew/settings/decky-assist/settings.json",
)


def _load_saved_settings() -> dict:
    for path in _SETTINGS_PATHS:
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        settings = data.get("settings", data)
        if isinstance(settings, dict):
            return settings
    return {}


def create_web_tool_registry(
    searxng_base_url: str | None = None,
    *,
    verify_ssl: bool | None = None,
) -> ToolRegistry:
    saved = _load_saved_settings()
    if searxng_base_url is None:
        searxng_base_url = saved.get("searxng_base_url", "")
    if verify_ssl is None:
        verify_ssl = bool(saved.get("verify_ssl", True))

    registry = ToolRegistry()
    registry.register(
        WebSearchTool(searxng_base_url=searxng_base_url, verify_ssl=verify_ssl)
    )
    registry.register(WebFetchTool(verify_ssl=verify_ssl))
    return registry


def create_assistant_tool_registry(
    *,
    web_tools_enabled: bool = False,
    searxng_base_url: str | None = None,
    verify_ssl: bool | None = None,
    installed_games_tool_enabled: bool = False,
    owned_games_tool_enabled: bool = False,
    game_launch_tool_enabled: bool = False,
    library_snapshot: list[dict] | None = None,
    launch_game: Callable[[int], None] | None = None,
) -> ToolRegistry:
    registry = ToolRegistry()

    if web_tools_enabled:
        web_registry = create_web_tool_registry(
            searxng_base_url=searxng_base_url,
            verify_ssl=verify_ssl,
        )
        for tool in web_registry._tools.values():
            registry.register(tool)

    library_tools_enabled = installed_games_tool_enabled or owned_games_tool_enabled
    if library_tools_enabled:
        library_context = LibraryToolContext(library_snapshot)
        if installed_games_tool_enabled:
            registry.register(ListInstalledGamesTool(library_context))
        if owned_games_tool_enabled:
            registry.register(ListOwnedGamesTool(library_context))
        if game_launch_tool_enabled:
            registry.register(LaunchGameTool(library_context, launch_game=launch_game))

    return registry


__all__ = [
    "BaseTool",
    "ToolMetadata",
    "ToolParameter",
    "ToolRegistry",
    "LibraryToolContext",
    "LaunchGameTool",
    "ListInstalledGamesTool",
    "ListOwnedGamesTool",
    "WebFetchTool",
    "WebSearchTool",
    "create_assistant_tool_registry",
    "create_web_tool_registry",
]
