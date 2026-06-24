"""Tests for game context enrichment."""

from lib.game_context import enrich_game_context


def test_enrich_keeps_valid_frontend_context():
    context = enrich_game_context({"app_id": 1145360, "title": "Hades"})

    assert context == {"app_id": 1145360, "title": "Hades"}


def test_enrich_fills_app_id_from_backend(monkeypatch):
    monkeypatch.setattr(
        "lib.game_context.detect_running_game",
        lambda: {"app_id": 1536610, "title": None, "source": "process"},
    )

    context = enrich_game_context({"app_id": None, "title": "No game detected"})

    assert context["app_id"] == 1536610
    assert "title" not in context


def test_enrich_keeps_frontend_title_when_adding_backend_app_id(monkeypatch):
    monkeypatch.setattr(
        "lib.game_context.detect_running_game",
        lambda: {"app_id": 1536610, "title": None, "source": "process"},
    )

    context = enrich_game_context({"app_id": None, "title": "OpenTTD"})

    assert context == {"app_id": 1536610, "title": "OpenTTD"}


def test_build_system_prompt_skips_placeholder_without_app_id():
    from lib.prompts import build_system_prompt

    prompt = build_system_prompt("hint", {"app_id": None, "title": "No game detected"})

    assert "Current game:" not in prompt
