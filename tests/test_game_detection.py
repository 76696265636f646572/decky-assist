from unittest.mock import patch

from lib.game_detection import detect_running_game


@patch("lib.game_detection.subprocess.run")
def test_detect_running_game_from_steam_reaper(mock_run):
    mock_run.return_value.stdout = (
        "23399 /home/deck/.local/share/Steam/ubuntu12_32/reaper "
        "SteamLaunch AppId=1536610 -- /path/to/openttd"
    )
    mock_run.return_value.returncode = 0

    result = detect_running_game()

    assert result == {
        "app_id": 1536610,
        "title": None,
        "source": "process",
    }


@patch("lib.game_detection.subprocess.run")
def test_detect_running_game_when_none_running(mock_run):
    mock_run.return_value.stdout = ""
    mock_run.return_value.returncode = 1

    result = detect_running_game()

    assert result["app_id"] is None
