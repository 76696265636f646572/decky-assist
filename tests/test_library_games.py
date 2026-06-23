"""Tests for the library games assistant tool."""

from lib.settings_defaults import DEFAULT_SETTINGS
from tools.library_games import ListLibraryGamesTool

SAMPLE_LIBRARY = [
    {"app_id": 570, "title": "Dota 2", "installed": True},
    {"app_id": 1145360, "title": "Hades", "installed": True},
    {"app_id": 1245620, "title": "Elden Ring", "installed": False},
    {"app_id": 1536610, "title": "OpenTTD", "installed": True},
]


def test_settings_defaults_include_game_library_keys():
    assert DEFAULT_SETTINGS["game_library_tool_enabled"] is False
    assert DEFAULT_SETTINGS["game_library_filter"] == "installed"


def test_list_library_games_empty_snapshot():
    tool = ListLibraryGamesTool([])

    output = tool.execute({})

    assert output == "Library unavailable or empty on this device."


def test_list_library_games_lists_games():
    tool = ListLibraryGamesTool(SAMPLE_LIBRARY)

    output = tool.execute({})

    assert "Library games (4 shown):" in output
    assert "Hades (1145360, installed)" in output
    assert "Elden Ring (1245620, not installed)" in output


def test_list_library_games_filters_by_query():
    tool = ListLibraryGamesTool(SAMPLE_LIBRARY)

    output = tool.execute({"query": "had"})

    assert "Hades (1145360, installed)" in output
    assert "Dota 2" not in output


def test_list_library_games_respects_limit():
    tool = ListLibraryGamesTool(SAMPLE_LIBRARY)

    output = tool.execute({"limit": 2})

    assert output.count("- ") == 2


def test_list_library_games_caps_limit_at_fifty():
    library = [
        {"app_id": index, "title": f"Game {index}", "installed": True}
        for index in range(100)
    ]
    tool = ListLibraryGamesTool(library)

    output = tool.execute({"limit": 999})

    assert output.count("- ") == 50


def test_list_library_games_no_match_message():
    tool = ListLibraryGamesTool(SAMPLE_LIBRARY)

    output = tool.execute({"query": "zzzznotfound"})

    assert output == 'No library games matched "zzzznotfound".'


def test_list_library_games_status_label():
    tool = ListLibraryGamesTool(SAMPLE_LIBRARY)

    assert tool.status_label({"query": "Hades"}) == 'Searching library for "Hades"'
    assert tool.status_label({}) == "Listing library games"
