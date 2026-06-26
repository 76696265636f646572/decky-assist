"""Launch a game from the user's library snapshot."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from .base import BaseTool, ToolMetadata, ToolParameter
from .library_context import LibraryToolContext


class GameLaunchError(Exception):
    pass


def _normalize_title(value: str) -> str:
    return value.strip().casefold()


def _resolve_by_title(snapshot: list[dict[str, Any]], title: str) -> dict[str, Any] | None:
    needle = _normalize_title(title)
    if not needle:
        return None

    exact = [
        game
        for game in snapshot
        if _normalize_title(str(game.get("title") or "")) == needle
    ]
    if len(exact) == 1:
        return exact[0]
    if len(exact) > 1:
        return None

    partial = [
        game
        for game in snapshot
        if needle in _normalize_title(str(game.get("title") or ""))
    ]
    if len(partial) == 1:
        return partial[0]
    return None


class LaunchGameTool(BaseTool):
    metadata = ToolMetadata(
        name="launch_game",
        description=(
            "Launch a game from the user's library on this Steam Deck. "
            "Use when the user asks to launch, open, or start a game by name or by "
            "the number from a recent list_installed_games or list_owned_games result."
        ),
        category="library",
        icon="play",
    )
    parameters = [
        ToolParameter(
            name="list_index",
            type="integer",
            description=(
                "1-based index from the most recent list_installed_games or "
                "list_owned_games result (e.g. 2 for the second game listed)."
            ),
            required=False,
        ),
        ToolParameter(
            name="title",
            type="string",
            description="Game title or distinctive substring to match against the library.",
            required=False,
        ),
        ToolParameter(
            name="app_id",
            type="integer",
            description="Steam app ID when already known from a library listing.",
            required=False,
        ),
    ]

    def __init__(
        self,
        context: LibraryToolContext,
        launch_game: Callable[[int], None] | None = None,
    ):
        self._context = context
        self._launch_game = launch_game

    def status_label(self, arguments: dict[str, Any]) -> str:
        title = str(arguments.get("title") or "").strip()
        if title:
            return f'Launching "{title}"'
        app_id = arguments.get("app_id")
        if app_id is not None:
            return f"Launching app {app_id}"
        list_index = arguments.get("list_index")
        if list_index is not None:
            return f"Launching game #{list_index}"
        return "Launching game"

    def _game_from_snapshot(self, app_id: int) -> dict[str, Any] | None:
        for game in self._context.snapshot:
            if int(game.get("app_id") or 0) == app_id:
                return game
        return None

    def _resolve_game(self, arguments: dict[str, Any]) -> dict[str, Any]:
        if not self._context.snapshot:
            raise GameLaunchError("Library unavailable or empty on this device.")

        app_id = arguments.get("app_id")
        if app_id is not None:
            try:
                resolved_id = int(app_id)
            except (TypeError, ValueError) as exc:
                raise GameLaunchError("Invalid app_id.") from exc
            game = self._game_from_snapshot(resolved_id)
            if not game:
                raise GameLaunchError(
                    f"App ID {resolved_id} is not in the user's library snapshot."
                )
            return game

        list_index = arguments.get("list_index")
        if list_index is not None:
            try:
                index = int(list_index)
            except (TypeError, ValueError) as exc:
                raise GameLaunchError("Invalid list_index.") from exc
            if index < 1:
                raise GameLaunchError("list_index must be at least 1.")
            if not self._context.last_listed_games:
                raise GameLaunchError(
                    "No recent library list is available. Call list_installed_games or "
                    "list_owned_games first, or launch by title or app_id."
                )
            if index > len(self._context.last_listed_games):
                raise GameLaunchError(
                    f"list_index {index} is out of range for the most recent library list "
                    f"({len(self._context.last_listed_games)} games shown)."
                )
            return self._context.last_listed_games[index - 1]

        title = str(arguments.get("title") or "").strip()
        if title:
            game = _resolve_by_title(self._context.snapshot, title)
            if game:
                return game
            raise GameLaunchError(
                f'No unique library match for "{title}". '
                "Try list_installed_games or list_owned_games first or provide app_id."
            )

        raise GameLaunchError(
            "Provide list_index, title, or app_id to launch a game."
        )

    def execute(self, arguments: dict[str, Any]) -> str:
        try:
            game = self._resolve_game(arguments)
            app_id = int(game.get("app_id") or 0)
            title = str(game.get("title") or f"App {app_id}")
            if not app_id:
                return "Could not determine app ID for the selected game."

            if not self._launch_game:
                return "Could not launch game: Steam client is unavailable from the plugin backend."

            self._launch_game(app_id)
            installed = bool(game.get("installed"))
            if installed:
                return f'Launching "{title}" (app ID {app_id}).'
            return (
                f'Starting install/launch flow for "{title}" (app ID {app_id}). '
                "The game was not marked installed locally."
            )
        except GameLaunchError as exc:
            return str(exc)
