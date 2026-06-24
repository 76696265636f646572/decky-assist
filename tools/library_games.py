"""Search the user's Steam library snapshot supplied by the frontend."""

from __future__ import annotations

from typing import Any

from .base import BaseTool, ToolMetadata, ToolParameter
from .library_context import LibraryToolContext

MAX_LIMIT = 50
DEFAULT_LIMIT = 20


class ListLibraryGamesTool(BaseTool):
    metadata = ToolMetadata(
        name="list_library_games",
        description=(
            "Search the user's Steam library on this device. "
            "Always format results as a numbered list so the user can follow up with "
            "'launch game 2' or 'launch game [name]'. "
            "Use when the user asks about games they own, have installed, or want help choosing."
        ),
        category="library",
        icon="library",
    )
    parameters = [
        ToolParameter(
            name="query",
            type="string",
            description="Optional case-insensitive substring to match against game titles.",
            required=False,
            default="",
        ),
        ToolParameter(
            name="limit",
            type="integer",
            description="Maximum number of games to return (default 20, max 50).",
            required=False,
            default=DEFAULT_LIMIT,
        ),
    ]

    def __init__(self, context: LibraryToolContext):
        self._context = context

    def status_label(self, arguments: dict[str, Any]) -> str:
        query = str(arguments.get("query") or "").strip()
        if query:
            return f'Searching library for "{query}"'
        return "Listing library games"

    def execute(self, arguments: dict[str, Any]) -> str:
        if not self._context.snapshot:
            return "Library unavailable or empty on this device."

        query = str(arguments.get("query") or "").strip().lower()
        try:
            limit = int(arguments.get("limit", DEFAULT_LIMIT))
        except (TypeError, ValueError):
            limit = DEFAULT_LIMIT
        limit = max(1, min(limit, MAX_LIMIT))

        games = self._context.snapshot
        if query:
            games = [
                game
                for game in games
                if query in str(game.get("title") or "").lower()
            ]

        games = games[:limit]
        self._context.last_listed_games = list(games)

        if not games:
            if query:
                return f'No library games matched "{query}".'
            return "No library games matched the request."

        lines = [
            f"Library games ({len(games)} shown):",
            "Reply with the number or game name to launch (e.g. launch game 2 or launch Hades).",
        ]
        for index, game in enumerate(games, start=1):
            app_id = game.get("app_id")
            title = str(game.get("title") or "Unknown")
            installed = bool(game.get("installed"))
            status = "installed" if installed else "not installed"
            if app_id is not None:
                lines.append(f"{index}. {title} ({app_id}, {status})")
            else:
                lines.append(f"{index}. {title} ({status})")

        return "\n".join(lines)
