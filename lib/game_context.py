"""Normalize and enrich game context passed from the frontend."""

from __future__ import annotations

from typing import Any

from lib.game_detection import detect_running_game

_PLACEHOLDER_TITLE = "no game detected"


def _is_placeholder(title: str | None) -> bool:
    return not (title or "").strip() or (title or "").strip().lower() == _PLACEHOLDER_TITLE


def enrich_game_context(game_context: dict[str, Any] | None) -> dict[str, Any]:
    """Fill missing app_id from backend detection when the frontend sent a placeholder."""
    context = dict(game_context or {})
    app_id = context.get("app_id")
    title = context.get("title")

    has_app_id = isinstance(app_id, int) and app_id > 0
    if has_app_id and not _is_placeholder(title):
        return context

    detected = detect_running_game()
    detected_id = detected.get("app_id")
    if isinstance(detected_id, int) and detected_id > 0:
        context["app_id"] = detected_id

    if _is_placeholder(title):
        context.pop("title", None)

    return context
