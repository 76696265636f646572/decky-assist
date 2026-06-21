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
        title = game_context.get("title") or "Unknown"
        app_id = game_context.get("app_id")
        if app_id is not None:
            lines.append(f"Current game: {title} (Steam app ID: {app_id}).")
        else:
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

    return "\n".join(lines)
