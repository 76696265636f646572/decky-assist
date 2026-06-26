import json
from unittest.mock import patch

import pytest

from lib.prompts import SPOILER_MODES, build_system_prompt
from lib.provider_client import (
    ProviderError,
    _consume_sse_lines,
    _read_sse_stream,
    build_api_url,
    build_chat_messages,
    build_user_content,
    chat_completion,
    fetch_models,
    normalize_base_url,
    parse_stream_delta,
    parse_stream_tool_calls,
    stream_chat_completion,
    stream_chat_completion_with_tools,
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


def test_build_chat_messages_includes_prior_turns():
    messages = build_chat_messages(
        "system",
        [
            {"role": "user", "content": "Where am I?"},
            {"role": "assistant", "content": "You are in Tartarus."},
        ],
        "What next?",
    )
    assert messages[0] == {"role": "system", "content": "system"}
    assert messages[1] == {"role": "user", "content": "Where am I?"}
    assert messages[2] == {"role": "assistant", "content": "You are in Tartarus."}
    assert messages[3] == {"role": "user", "content": "What next?"}


def test_build_chat_messages_skips_invalid_history_entries():
    messages = build_chat_messages(
        "system",
        [
            {"role": "system", "content": "ignored"},
            {"role": "user", "content": "   "},
            {"role": "assistant", "content": "Valid reply"},
        ],
        "Follow up",
    )
    assert len(messages) == 3
    assert messages[1] == {"role": "assistant", "content": "Valid reply"}
    assert messages[2] == {"role": "user", "content": "Follow up"}


@patch("lib.provider_client._request_json")
def test_chat_completion_forwards_history(mock_request):
    mock_request.return_value = {
        "choices": [{"message": {"content": "Keep going left."}}]
    }
    chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "And then?",
        history=[
            {"role": "user", "content": "Where should I go?"},
            {"role": "assistant", "content": "Go left."},
        ],
    )
    payload = mock_request.call_args.kwargs["payload"]
    assert payload["messages"][1]["content"] == "Where should I go?"
    assert payload["messages"][2]["content"] == "Go left."
    assert payload["messages"][3]["content"] == "And then?"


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
    answer, reasoning = chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "Where should I go?",
    )
    assert answer == "Try the left path."
    assert reasoning == ""
    payload = mock_request.call_args.kwargs["payload"]
    assert "litellm_session_id" not in payload


@patch("lib.provider_client._request_json")
def test_chat_completion_extracts_reasoning_content(mock_request):
    mock_request.return_value = {
        "choices": [
            {
                "message": {
                    "content": "The answer.",
                    "reasoning_content": "Let me think...",
                }
            }
        ]
    }
    answer, reasoning = chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "Question?",
    )
    assert answer == "The answer."
    assert reasoning == "Let me think..."


@patch("lib.provider_client._request_json")
def test_chat_completion_extracts_reasoning_field(mock_request):
    mock_request.return_value = {
        "choices": [
            {
                "message": {
                    "content": "The answer.",
                    "reasoning": "Thinking aloud.",
                }
            }
        ]
    }
    answer, reasoning = chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "Question?",
    )
    assert answer == "The answer."
    assert reasoning == "Thinking aloud."


@patch("lib.provider_client._request_json")
def test_chat_completion_includes_litellm_session_id(mock_request):
    mock_request.return_value = {
        "choices": [{"message": {"content": "Try the left path."}}]
    }
    chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "Where should I go?",
        conversation_id="conv-abc-123",
    )
    payload = mock_request.call_args.kwargs["payload"]
    assert payload["litellm_session_id"] == "conv-abc-123"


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
    assert DEFAULT_SETTINGS["screenshot_on_followup"] is False
    assert DEFAULT_SETTINGS["show_screenshot_in_chat"] is False
    assert DEFAULT_SETTINGS["verify_ssl"] is True
    assert DEFAULT_SETTINGS["litellm_conversation_tracking"] is False
    assert DEFAULT_SETTINGS["chat_expiry_minutes"] == 0
    assert DEFAULT_SETTINGS["enter_to_send"] is True
    assert DEFAULT_SETTINGS["show_reasoning"] is True
    assert DEFAULT_SETTINGS["web_tools_enabled"] is False
    assert DEFAULT_SETTINGS["searxng_base_url"] == ""
    assert DEFAULT_SETTINGS["voice_follow_up_listen_seconds"] == 10


def test_parse_stream_delta_reasoning_content():
    chunk = {
        "choices": [{"delta": {"reasoning_content": "hmm"}}],
    }
    reasoning, content = parse_stream_delta(chunk)
    assert reasoning == "hmm"
    assert content is None


def test_parse_stream_delta_reasoning_alias():
    chunk = {
        "choices": [{"delta": {"reasoning": "think"}}],
    }
    reasoning, content = parse_stream_delta(chunk)
    assert reasoning == "think"
    assert content is None


def test_parse_stream_delta_content():
    chunk = {
        "choices": [{"delta": {"content": "Hello"}}],
    }
    reasoning, content = parse_stream_delta(chunk)
    assert reasoning is None
    assert content == "Hello"


def test_parse_stream_delta_empty_chunk():
    assert parse_stream_delta({}) == (None, None)
    assert parse_stream_delta({"choices": []}) == (None, None)


def test_parse_stream_tool_calls_extracts_deltas():
    chunk = {
        "choices": [
            {
                "delta": {
                    "tool_calls": [
                        {
                            "index": 0,
                            "id": "call_1",
                            "type": "function",
                            "function": {
                                "name": "web_search",
                                "arguments": '{"query":"Hades"}',
                            },
                        }
                    ]
                }
            }
        ]
    }

    tool_calls = parse_stream_tool_calls(chunk)

    assert tool_calls[0]["id"] == "call_1"
    assert tool_calls[0]["function"]["name"] == "web_search"


def test_consume_sse_lines_accumulates_reasoning_and_content():
    lines = [
        'data: {"choices":[{"delta":{"reasoning_content":"one"}}]}',
        'data: {"choices":[{"delta":{"reasoning_content":" two"}}]}',
        'data: {"choices":[{"delta":{"content":"Hi"}}]}',
        "data: [DONE]",
    ]
    chunks: list[tuple[str, str]] = []

    def on_chunk(chunk_type: str, delta: str) -> None:
        chunks.append((chunk_type, delta))

    content, reasoning = _consume_sse_lines(lines, on_chunk)
    assert content == "Hi"
    assert reasoning == "one two"
    assert chunks == [
        ("reasoning", "one"),
        ("reasoning", " two"),
        ("content", "Hi"),
    ]


@patch("lib.provider_client._read_sse_stream")
def test_stream_chat_completion_sets_stream_flag(mock_read_stream):
    mock_read_stream.return_value = ("Answer", "")
    content, reasoning = stream_chat_completion(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "Question?",
        conversation_id="session-1",
    )
    assert content == "Answer"
    assert reasoning == ""
    payload = mock_read_stream.call_args.args[2]
    assert payload["stream"] is True
    assert payload["litellm_session_id"] == "session-1"


def test_read_sse_stream_invokes_on_chunk_per_line():
    lines = [
        b'data: {"choices":[{"delta":{"reasoning_content":"one"}}]}\n',
        b'data: {"choices":[{"delta":{"content":"Hi"}}]}\n',
    ]
    chunks: list[tuple[str, str]] = []

    class FakeResponse:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def __iter__(self):
            return iter(lines)

    def on_chunk(chunk_type: str, delta: str) -> None:
        chunks.append((chunk_type, delta))

    with patch("urllib.request.urlopen", return_value=FakeResponse()):
        content, reasoning = _read_sse_stream(
            "http://localhost:11434/v1/chat/completions",
            None,
            {"model": "llama3", "messages": [], "stream": True},
            30,
            True,
            on_chunk,
        )

    assert content == "Hi"
    assert reasoning == "one"
    assert chunks == [("reasoning", "one"), ("content", "Hi")]


@patch("lib.provider_client._read_sse_stream_turn")
def test_stream_chat_completion_with_tools_executes_and_continues(mock_read_turn):
    mock_read_turn.side_effect = [
        {
            "content": "",
            "reasoning": "",
            "tool_calls": [
                {
                    "id": "call_1",
                    "type": "function",
                    "function": {
                        "name": "web_search",
                        "arguments": '{"query":"Hades boss guide"}',
                    },
                }
            ],
        },
        {"content": "Use cover and wait for the opening.", "reasoning": "", "tool_calls": []},
    ]
    chunks: list[tuple[str, object]] = []

    def execute_tool(name: str, arguments: dict):
        assert name == "web_search"
        assert arguments["query"] == "Hades boss guide"
        return "Search results"

    answer, reasoning = stream_chat_completion_with_tools(
        "http://localhost:11434/v1",
        None,
        "llama3",
        "system",
        "How do I win?",
        [
            {
                "type": "function",
                "function": {
                    "name": "web_search",
                    "description": "Search",
                    "parameters": {"type": "object", "properties": {}, "required": []},
                },
            }
        ],
        execute_tool,
        on_chunk=lambda chunk_type, payload: chunks.append((chunk_type, payload)),
        tool_status_label=lambda name, arguments: f"Searching {arguments['query']}",
    )

    assert answer == "Use cover and wait for the opening."
    assert reasoning == ""
    first_payload = mock_read_turn.call_args_list[0].args[2]
    second_payload = mock_read_turn.call_args_list[1].args[2]
    assert first_payload["tools"][0]["function"]["name"] == "web_search"
    assert second_payload["messages"][-2]["tool_calls"][0]["id"] == "call_1"
    assert second_payload["messages"][-1]["role"] == "tool"
    assert chunks[0][0] == "tool_start"
    assert chunks[1][0] == "tool_result"


@patch("tools.web_search._request")
def test_web_search_uses_configured_searxng(mock_request):
    from tools.web_search import WebSearchTool

    mock_request.return_value = json.dumps(
        {
            "results": [
                {
                    "title": "Guide",
                    "url": "https://example.com/guide",
                    "content": "Useful guide text",
                }
            ]
        }
    )

    output = WebSearchTool("https://searx.example").execute(
        {"query": "Hades", "num_results": 1}
    )

    assert "Search results from SearXNG" in output
    assert "Useful guide text" in output
    assert mock_request.call_args.args[0].startswith("https://searx.example/search?")


@patch("tools.web_search._request")
def test_web_search_duckduckgo_uses_post_html_fallback(mock_request):
    from tools.web_search import WebSearchTool

    def fake_request(url, *, method="GET", data=None, headers=None, timeout=10, verify_ssl=True):
        if "api.duckduckgo.com" in url:
            return json.dumps({"AbstractText": "", "RelatedTopics": []})
        if method == "POST" and "html.duckduckgo.com/html/" in url:
            return (
                '<div class="result">'
                '<a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com">'
                "Example Result</a>"
                '<a class="result__snippet">Patch notes summary</a>'
                "</div>"
            )
        raise AssertionError(f"unexpected request: {method} {url}")

    mock_request.side_effect = fake_request
    output = WebSearchTool().execute({"query": "Hades 2 patch notes", "num_results": 1})

    assert "Search results from DuckDuckGo" in output
    assert "Example Result" in output
    assert "https://example.com" in output


def test_web_fetch_blocks_loopback_urls():
    from tools.web_fetch import FetchSafetyError, _validate_public_url

    with pytest.raises(FetchSafetyError):
        _validate_public_url("http://127.0.0.1:8080")


def test_web_tools_honor_verify_ssl_setting():
    import ssl

    from tools.http import ssl_context
    from tools.web_search import WebSearchTool

    context = ssl_context(False)
    assert context is not None
    assert context.verify_mode == ssl.CERT_NONE
    assert context.check_hostname is False
    assert ssl_context(True) is None

    tool = WebSearchTool(verify_ssl=False)
    assert tool.verify_ssl is False
