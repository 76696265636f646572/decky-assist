"""Best-effort screenshot capture for Steam Deck / Game Mode."""

from __future__ import annotations

import base64
import os
import shutil
import subprocess
import time
from typing import Any


def _load_gamescope_env() -> dict[str, str]:
    env = os.environ.copy()
    env_path = os.path.join(
        env.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"),
        "gamescope-environment",
    )
    if not os.path.isfile(env_path):
        return env

    with open(env_path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or "=" not in line:
                continue
            key, _, value = line.partition("=")
            env[key] = value
    return env


def _run_capture_command(command: list[str], env: dict[str, str] | None = None) -> bytes | None:
    try:
        result = subprocess.run(
            command,
            check=True,
            capture_output=True,
            env=env,
            timeout=10,
        )
    except (subprocess.SubprocessError, OSError):
        return None

    if command[-1] == "-":
        return result.stdout or None

    output_path = command[-1]
    if not os.path.isfile(output_path):
        return None

    try:
        with open(output_path, "rb") as image_file:
            return image_file.read()
    except OSError:
        return None


def _capture_via_gamescope(env: dict[str, str]) -> bytes | None:
    display = env.get("DISPLAY", ":0")
    screenshot_path = "/tmp/gamescope.png"

    try:
        if os.path.isfile(screenshot_path):
            os.remove(screenshot_path)
    except OSError:
        pass

    command = [
        "xprop",
        "-root",
        "-f",
        "GAMESCOPECTRL_REQUEST_SCREENSHOT",
        "32c",
        "-set",
        "GAMESCOPECTRL_REQUEST_SCREENSHOT",
        "0",
    ]
    try:
        result = subprocess.run(
            command,
            env={**env, "DISPLAY": display},
            capture_output=True,
            timeout=5,
            check=False,
        )
    except (subprocess.SubprocessError, OSError):
        return None

    if result.returncode != 0:
        return None

    # Poll frequently so we return as soon as gamescope finishes writing, but
    # only accept a PNG that ends with its IEND chunk so we never read a
    # half-written file. 100 * 0.05s keeps the original ~5s timeout.
    for _ in range(100):
        if os.path.isfile(screenshot_path) and os.path.getsize(screenshot_path) > 0:
            try:
                with open(screenshot_path, "rb") as image_file:
                    data = image_file.read()
            except OSError:
                return None
            if data.endswith(b"IEND\xaeB`\x82"):
                return data
        time.sleep(0.05)

    return None


def _capture_via_grim(env: dict[str, str], output_path: str) -> bytes | None:
    if not shutil.which("grim"):
        return None

    command_env = env.copy()
    command_env.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
    command_env.setdefault(
        "WAYLAND_DISPLAY",
        command_env.get("GAMESCOPE_WAYLAND_DISPLAY", "wayland-0"),
    )

    for command in (
        ["grim", output_path],
        ["grim", "-"],
    ):
        image_bytes = _run_capture_command(command, env=command_env)
        if image_bytes:
            return image_bytes
    return None


def capture_screenshot(
    runtime_dir: str | None = None,
) -> dict[str, Any]:
    temp_dir = runtime_dir or os.path.join(
        os.environ.get("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}"),
        "decky-assist",
    )
    os.makedirs(temp_dir, exist_ok=True)
    output_path = os.path.join(temp_dir, "decky-assist-screenshot.png")
    env = _load_gamescope_env()

    attempts: list[tuple[str, bytes | None]] = [
        ("gamescope", _capture_via_gamescope(env)),
        ("grim", _capture_via_grim(env, output_path)),
    ]

    for method, image_bytes in attempts:
        if not image_bytes:
            continue
        try:
            if os.path.isfile(output_path):
                os.remove(output_path)
        except OSError:
            pass
        return {
            "success": True,
            "image_base64": base64.b64encode(image_bytes).decode("ascii"),
            "error": None,
            "method": method,
        }

    return {
        "success": False,
        "image_base64": None,
        "error": (
            "Screenshot capture failed. Gamescope and grim could not capture the screen."
        ),
        "method": None,
    }
