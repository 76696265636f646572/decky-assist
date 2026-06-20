import json
from unittest.mock import patch

import pytest

from lib.prompts import SPOILER_MODES, build_system_prompt
from lib.provider_client import (
    ProviderError,
    build_api_url,
    build_user_content,
    chat_completion,
    fetch_models,
    normalize_base_url,
    verify_provider_connection,
)


def test_normalize_base_url_trims_trailing_slash():
    assert normalize_base_url("http://localhost:11434/v1/") == "http://localhost:11434/v1"


def test_build_api_url_with_and_without_v1_suffix():
    assert build_api_url("https://litellm.example/v1", "models") == "https://litellm.example/v1/models"
    assert build_api_url("https://litellm.example", "chat/completions") == "https://litellm.example/v1/chat/completions"


def test_build_system_prompt_includes_game_and_screenshot_context():
    prompt = build_system_prompt(
        "hint",
        {"title": "Hades", "app_id": 1145360, "has_screenshot": True},
    )
    assert "Hades" in prompt
    assert "1145360" in prompt
    assert "screenshot" in prompt.lower()
    assert "spoiler-light" in prompt.lower()


@pytest.mark.parametrize("mode", SPOILER_MODES)
def test_build_system_prompt_supports_all_spoiler_modes(mode: str):
    prompt = build_system_prompt(mode, None)
    assert mode in ("hint", "balanced", "direct")
    assert "Decky Assist" in prompt


def test_build_user_content_text_only():
    assert build_user_content("Where am I?") == "Where am I?"


def test_build_user_content_multimodal():
    content = build_user_content("What is on screen?", "abc123")
    assert isinstance(content, list)
    assert content[0]["type"] == "text"
    assert "abc123" in content[1]["image_url"]["url"]


@patch("lib.provider_client._request_json")
def test_fetch_models_returns_sorted_ids(mock_request):
    mock_request.return_value = {
        "data": [{"id": "llama3"}, {"id": "gpt-4o"}, {"id": "llama3"}]
    }
    assert fetch_models("http://localhost:11434/v1") == ["gpt-4o", "llama3"]


@patch("lib.provider_client._request_json")
def test_test_connection_requires_model(mock_request):
    mock_request.return_value = {"choices": [{"message": {"content": "OK"}}]}
    result = verify_provider_connection("http://localhost:11434/v1", None, "llama3")
    assert result["ok"] is True
    assert "OK" in result["message"]


def test_test_connection_missing_model_raises():
    with pytest.raises(ProviderError):
        verify_provider_connection("http://localhost:11434/v1", None, "")


@patch("lib.provider_client._request_json")
def test_chat_completion_returns_message_text(mock_request):
    mock_request.return_value = {
        "choices": [{"message": {"content": "Try the left path."}}]
    }
    answer = chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "Where should I go?",
    )
    assert answer == "Try the left path."


@patch("lib.provider_client._request_json")
def test_chat_completion_empty_response_raises(mock_request):
    mock_request.return_value = {"choices": [{"message": {"content": ""}}]}
    with pytest.raises(ProviderError):
        chat_completion(
            "http://localhost:11434/v1",
            None,
            "llama3",
            "system",
            "hello",
        )


@patch("lib.screenshot.shutil.which", return_value=None)
@patch("lib.screenshot._capture_via_gamescope", return_value=None)
def test_capture_screenshot_without_tools(mock_gamescope, mock_which):
    from lib.screenshot import capture_screenshot

    result = capture_screenshot()
    assert result["success"] is False
    assert "failed" in (result["error"] or "").lower()


@patch("lib.screenshot._capture_via_gamescope", return_value=b"\x89PNG\r\n")
@patch("lib.screenshot.shutil.which", return_value=None)
def test_capture_screenshot_gamescope_success(mock_which, mock_gamescope):
    from lib.screenshot import capture_screenshot

    result = capture_screenshot("/tmp")
    assert result["success"] is True
    assert result["method"] == "gamescope"
    assert result["image_base64"] is not None


@patch("lib.screenshot._capture_via_gamescope", return_value=None)
@patch("lib.screenshot._capture_via_grim", return_value=b"\x89PNG\r\n")
@patch("lib.screenshot.shutil.which", return_value="/usr/bin/grim")
def test_capture_screenshot_grim_fallback(mock_which, mock_grim, mock_gamescope):
    from lib.screenshot import capture_screenshot

    result = capture_screenshot("/tmp")
    assert result["success"] is True
    assert result["method"] == "grim"


def test_default_settings_shape():
    from lib.settings_defaults import DEFAULT_SETTINGS

    assert DEFAULT_SETTINGS["base_url"] == ""
    assert DEFAULT_SETTINGS["screenshot_default"] is False
    assert DEFAULT_SETTINGS["verify_ssl"] is True
