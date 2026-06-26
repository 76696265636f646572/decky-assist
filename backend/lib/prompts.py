"""System prompt helpers for decky-assist."""

from typing import Any

SPOILER_MODES = ("hint", "balanced", "direct")

SPOILER_INSTRUCTIONS: dict[str, str] = {
    "hint": (
        "Give spoiler-light hints only. Do not reveal full solutions, story twists, "
        "or exact walkthrough steps unless the user explicitly asks for more detail."
    ),
    "balanced": (
        "Balance helpfulness with spoiler awareness. Offer practical guidance and "
        "moderate detail, but warn before major story spoilers."
    ),
    "direct": (
        "Provide direct, complete answers. The user has opted in to full spoilers."
    ),
}


def build_system_prompt(
    spoiler_mode: str,
    game_context: dict[str, Any] | None = None,
    web_tools_enabled: bool = False,
    installed_games_tool_enabled: bool = False,
    owned_games_tool_enabled: bool = False,
    game_launch_tool_enabled: bool = False,
) -> str:
    mode = spoiler_mode if spoiler_mode in SPOILER_MODES else "hint"
    lines = [
        "You are Decky Assist, a concise gaming assistant on a Steam Deck.",
        "Help the player with the current game using the provided context.",
        "Prefer actionable, controller-friendly guidance.",
        "Format replies in Markdown when it improves clarity (lists, emphasis, short headings).",
        SPOILER_INSTRUCTIONS[mode],
    ]

    if game_context:
        title = (game_context.get("title") or "").strip()
        app_id = game_context.get("app_id")
        if title.lower() == "no game detected" and not app_id:
            pass
        elif app_id is not None:
            display_title = title or "Unknown"
            lines.append(f"Current game: {display_title} (Steam app ID: {app_id}).")
        elif title:
            lines.append(f"Current game: {title}.")

    if game_context and game_context.get("has_screenshot"):
        lines.append(
            "A screenshot of the current screen is attached. Use it to interpret "
            "UI, objectives, maps, inventory, or on-screen clues."
        )

    if web_tools_enabled:
        lines.append(
            "Web tools are enabled. Call web_search when the answer depends on current information, "
            "patch notes, guides, or facts beyond your training data. Call web_fetch when a specific "
            "URL or search result needs full page details."
        )

    library_tool_lines: list[str] = []
    if installed_games_tool_enabled:
        library_tool_lines.append(
            "Call list_installed_games when the user asks about games installed on this device "
            "or wants help choosing something they can play right now."
        )
    if owned_games_tool_enabled:
        library_tool_lines.append(
            "Call list_owned_games when the user asks about all owned library games, "
            "including titles not installed locally."
        )
    if library_tool_lines:
        lines.append(
            "The game library tools are enabled. "
            + " ".join(library_tool_lines)
            + " Present results as a numbered list so they can say 'launch game 2' or "
            "'launch game [name]'."
        )
        if game_launch_tool_enabled:
            lines.append(
                "The launch_game tool is enabled. When the user asks to launch, open, "
                "or start a game, call launch_game with list_index from the latest "
                "list_installed_games or list_owned_games result, or with title or app_id."
            )

    return "\n".join(lines)
