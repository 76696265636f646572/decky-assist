"""Search the user's Steam library snapshot supplied by the frontend."""

from __future__ import annotations

from typing import Any

from .base import BaseTool, ToolMetadata, ToolParameter

MAX_LIMIT = 50
DEFAULT_LIMIT = 20


class ListLibraryGamesTool(BaseTool):
    metadata = ToolMetadata(
        name="list_library_games",
        description=(
            "Search the user's Steam library on this device. "
            "Use when the user asks about games they own or have installed."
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

    def __init__(self, library_snapshot: list[dict[str, Any]] | None = None):
        self._library = library_snapshot or []

    def status_label(self, arguments: dict[str, Any]) -> str:
        query = str(arguments.get("query") or "").strip()
        if query:
            return f'Searching library for "{query}"'
        return "Listing library games"

    def execute(self, arguments: dict[str, Any]) -> str:
        if not self._library:
            return "Library unavailable or empty on this device."

        query = str(arguments.get("query") or "").strip().lower()
        try:
            limit = int(arguments.get("limit", DEFAULT_LIMIT))
        except (TypeError, ValueError):
            limit = DEFAULT_LIMIT
        limit = max(1, min(limit, MAX_LIMIT))

        games = self._library
        if query:
            games = [
                game
                for game in games
                if query in str(game.get("title") or "").lower()
            ]

        games = games[:limit]

        if not games:
            if query:
                return f'No library games matched "{query}".'
            return "No library games matched the request."

        lines = [f"Library games ({len(games)} shown):"]
        for game in games:
            app_id = game.get("app_id")
            title = str(game.get("title") or "Unknown")
            installed = bool(game.get("installed"))
            status = "installed" if installed else "not installed"
            if app_id is not None:
                lines.append(f"- {title} ({app_id}, {status})")
            else:
                lines.append(f"- {title} ({status})")

        return "\n".join(lines)
