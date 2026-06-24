"""Tests for the library games assistant tool."""

from tools.launch_game import LaunchGameTool
from tools.library_context import LibraryToolContext
from tools.library_games import ListInstalledGamesTool, ListOwnedGamesTool

from lib.settings_defaults import DEFAULT_SETTINGS

SAMPLE_LIBRARY = [
    {"app_id": 570, "title": "Dota 2", "installed": True},
    {"app_id": 1145360, "title": "Hades", "installed": True},
    {"app_id": 1245620, "title": "Elden Ring", "installed": False},
    {"app_id": 1536610, "title": "OpenTTD", "installed": True},
]


def test_settings_defaults_include_game_library_keys():
    assert DEFAULT_SETTINGS["installed_games_tool_enabled"] is False
    assert DEFAULT_SETTINGS["owned_games_tool_enabled"] is False
    assert DEFAULT_SETTINGS["game_launch_tool_enabled"] is False


def test_list_installed_games_empty_snapshot():
    tool = ListInstalledGamesTool(LibraryToolContext([]))

    output = tool.execute({})

    assert output == "Library unavailable or empty on this device."


def test_list_owned_games_empty_snapshot():
    tool = ListOwnedGamesTool(LibraryToolContext([]))

    output = tool.execute({})

    assert output == "Library unavailable or empty on this device."


def test_list_installed_games_filters_to_installed_only():
    context = LibraryToolContext(SAMPLE_LIBRARY)
    tool = ListInstalledGamesTool(context)

    output = tool.execute({})

    assert "Installed games (3 shown):" in output
    assert "1. Dota 2 (570, installed)" in output
    assert "Elden Ring" not in output
    assert len(context.last_listed_games) == 3


def test_list_owned_games_includes_not_installed():
    context = LibraryToolContext(SAMPLE_LIBRARY)
    tool = ListOwnedGamesTool(context)

    output = tool.execute({})

    assert "Owned games (4 shown):" in output
    assert "3. Elden Ring (1245620, not installed)" in output
    assert "launch game 2" in output
    assert len(context.last_listed_games) == 4


def test_list_owned_games_filters_by_query():
    tool = ListOwnedGamesTool(LibraryToolContext(SAMPLE_LIBRARY))

    output = tool.execute({"query": "had"})

    assert "1. Hades (1145360, installed)" in output
    assert "Dota 2" not in output


def test_list_installed_games_respects_limit():
    tool = ListInstalledGamesTool(LibraryToolContext(SAMPLE_LIBRARY))

    output = tool.execute({"limit": 2})

    assert output.count(". ") >= 2
    assert "Installed games (2 shown):" in output


def test_list_owned_games_no_match_message():
    tool = ListOwnedGamesTool(LibraryToolContext(SAMPLE_LIBRARY))

    output = tool.execute({"query": "zzzznotfound"})

    assert output == 'No owned games matched "zzzznotfound".'


def test_launch_game_by_list_index():
    launched: list[int] = []
    context = LibraryToolContext(SAMPLE_LIBRARY)
    ListOwnedGamesTool(context).execute({})
    tool = LaunchGameTool(context, launch_game=launched.append)

    output = tool.execute({"list_index": 2})

    assert output == 'Launching "Hades" (app ID 1145360).'
    assert launched == [1145360]


def test_launch_game_by_title():
    launched: list[int] = []
    tool = LaunchGameTool(LibraryToolContext(SAMPLE_LIBRARY), launch_game=launched.append)

    output = tool.execute({"title": "OpenTTD"})

    assert output == 'Launching "OpenTTD" (app ID 1536610).'
    assert launched == [1536610]


def test_launch_game_by_app_id():
    launched: list[int] = []
    tool = LaunchGameTool(LibraryToolContext(SAMPLE_LIBRARY), launch_game=launched.append)

    output = tool.execute({"app_id": 570})

    assert output == 'Launching "Dota 2" (app ID 570).'
    assert launched == [570]


def test_launch_game_requires_recent_list_for_index():
    tool = LaunchGameTool(LibraryToolContext(SAMPLE_LIBRARY))

    output = tool.execute({"list_index": 1})

    assert "Call list_installed_games or list_owned_games first" in output


def test_launch_game_rejects_unknown_app_id():
    tool = LaunchGameTool(LibraryToolContext(SAMPLE_LIBRARY), launch_game=lambda _app_id: None)

    output = tool.execute({"app_id": 999999})

    assert "not in the user's library snapshot" in output


def test_launch_game_without_handler():
    tool = LaunchGameTool(LibraryToolContext(SAMPLE_LIBRARY))

    output = tool.execute({"app_id": 570})

    assert "Steam client is unavailable" in output
