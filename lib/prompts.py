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
    game_library_tool_enabled: bool = False,
    game_library_filter: str = "installed",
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

    if game_library_tool_enabled:
        scope = (
            "installed games on this device"
            if game_library_filter == "installed"
            else "all games in the user's library on this device"
        )
        lines.append(
            "The game library tool is enabled. Call list_library_games to search "
            f"{scope}. Present its results to the user as a numbered list so they can "
            "say 'launch game 2' or 'launch game [name]'."
        )
        if game_launch_tool_enabled:
            lines.append(
                "The launch_game tool is enabled. When the user asks to launch, open, "
                "or start a game, call launch_game with list_index from the latest "
                "list_library_games result, or with title or app_id."
            )

    return "\n".join(lines)
