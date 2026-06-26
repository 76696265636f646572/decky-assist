"""Search the user's Steam library snapshot supplied by the frontend."""

from __future__ import annotations

from typing import Any, Literal

from .base import BaseTool, ToolMetadata, ToolParameter
from .library_context import LibraryToolContext

MAX_LIMIT = 50
DEFAULT_LIMIT = 20

LibraryScope = Literal["installed", "owned"]

_LIST_PARAMETERS = [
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

_LIST_TOOL_SUFFIX = (
    "Always format results as a numbered list so the user can follow up with "
    "'launch game 2' or 'launch game [name]'."
)


def _games_for_scope(snapshot: list[dict[str, Any]], scope: LibraryScope) -> list[dict[str, Any]]:
    if scope == "installed":
        return [game for game in snapshot if game.get("installed")]
    return list(snapshot)


def _execute_list(
    context: LibraryToolContext,
    *,
    scope: LibraryScope,
    arguments: dict[str, Any],
) -> str:
    if not context.snapshot:
        return "Library unavailable or empty on this device."

    query = str(arguments.get("query") or "").strip().lower()
    try:
        limit = int(arguments.get("limit", DEFAULT_LIMIT))
    except (TypeError, ValueError):
        limit = DEFAULT_LIMIT
    limit = max(1, min(limit, MAX_LIMIT))

    games = _games_for_scope(context.snapshot, scope)
    if query:
        games = [
            game
            for game in games
            if query in str(game.get("title") or "").lower()
        ]

    games = games[:limit]
    context.last_listed_games = list(games)

    label = "Installed games" if scope == "installed" else "Owned games"
    if not games:
        if query:
            return f'No {label.lower()} matched "{query}".'
        return f"No {label.lower()} matched the request."

    lines = [
        f"{label} ({len(games)} shown):",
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


class ListInstalledGamesTool(BaseTool):
    metadata = ToolMetadata(
        name="list_installed_games",
        description=(
            "Search games installed on this Steam Deck. "
            "Use when the user asks about installed games, what they can play right now, "
            "or wants help choosing from games on this device. "
            f"{_LIST_TOOL_SUFFIX}"
        ),
        category="library",
        icon="library",
    )
    parameters = _LIST_PARAMETERS

    def __init__(self, context: LibraryToolContext):
        self._context = context

    def status_label(self, arguments: dict[str, Any]) -> str:
        query = str(arguments.get("query") or "").strip()
        if query:
            return f'Searching installed games for "{query}"'
        return "Listing installed games"

    def execute(self, arguments: dict[str, Any]) -> str:
        return _execute_list(self._context, scope="installed", arguments=arguments)


class ListOwnedGamesTool(BaseTool):
    metadata = ToolMetadata(
        name="list_owned_games",
        description=(
            "Search all games in the user's Steam library on this device, including "
            "games that are owned but not currently installed. "
            "Use when the user asks about their full library, owned games, or titles "
            "they have not installed yet. "
            f"{_LIST_TOOL_SUFFIX}"
        ),
        category="library",
        icon="library",
    )
    parameters = _LIST_PARAMETERS

    def __init__(self, context: LibraryToolContext):
        self._context = context

    def status_label(self, arguments: dict[str, Any]) -> str:
        query = str(arguments.get("query") or "").strip()
        if query:
            return f'Searching owned games for "{query}"'
        return "Listing owned games"

    def execute(self, arguments: dict[str, Any]) -> str:
        return _execute_list(self._context, scope="owned", arguments=arguments)
