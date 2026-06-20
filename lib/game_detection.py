"""Detect the currently running Steam game from process information."""

from __future__ import annotations

import re
import subprocess

STEAM_APP_ID_RE = re.compile(r"reaper SteamLaunch AppId=(\d+)")


def detect_running_game() -> dict:
    try:
        result = subprocess.run(
            ["pgrep", "-af", "reaper SteamLaunch AppId="],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return {"app_id": None, "title": None, "source": None}

    for line in result.stdout.splitlines():
        match = STEAM_APP_ID_RE.search(line)
        if not match:
            continue
        return {
            "app_id": int(match.group(1)),
            "title": None,
            "source": "process",
        }

    return {"app_id": None, "title": None, "source": None}
