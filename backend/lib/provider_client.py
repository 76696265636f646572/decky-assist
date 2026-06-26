"""OpenAI-compatible provider client for decky-assist."""

from __future__ import annotations

import base64
import json
import ssl
import urllib.error
import urllib.request
from collections.abc import Callable
from typing import Any

ChunkCallback = Callable[[str, Any], None]
ToolExecutor = Callable[[str, dict[str, Any]], str]
ToolStatusLabel = Callable[[str, dict[str, Any]], str]


class ProviderError(Exception):
    def __init__(self, message: str, status_code: int | None = None):
        super().__init__(message)
        self.status_code = status_code


def normalize_base_url(base_url: str) -> str:
    return base_url.strip().rstrip("/")


def build_api_url(base_url: str, path: str) -> str:
    """Build an OpenAI-compatible URL from a base that may already include /v1."""
    normalized = normalize_base_url(base_url)
    api_root = normalized if normalized.endswith("/v1") else f"{normalized}/v1"
    return f"{api_root}/{path.lstrip('/')}"


def _ssl_context(verify_ssl: bool) -> ssl.SSLContext | None:
    if verify_ssl:
        return None
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    return context


def _request_json(
    method: str,
    url: str,
    api_key: str | None = None,
    payload: dict[str, Any] | None = None,
    timeout: int = 60,
    verify_ssl: bool = True,
) -> Any:
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")

    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(
            request,
            timeout=timeout,
            context=_ssl_context(verify_ssl),
        ) as response:
            body = response.read().decode("utf-8")
            if not body:
                return {}
            return json.loads(body)
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise ProviderError(
            f"Provider request failed ({exc.code}): {detail or exc.reason}",
            status_code=exc.code,
        ) from exc
    except urllib.error.URLError as exc:
        reason = str(exc.reason)
        if "CERTIFICATE_VERIFY_FAILED" in reason and verify_ssl:
            raise ProviderError(
                "Could not verify the provider SSL certificate. "
                "Disable SSL verification in Settings for self-signed or local certificates."
            ) from exc
        raise ProviderError(f"Could not reach provider: {exc.reason}") from exc


def fetch_models(
    base_url: str,
    api_key: str | None = None,
    timeout: int = 20,
    verify_ssl: bool = True,
) -> list[str]:
    url = build_api_url(base_url, "models")
    payload = _request_json(
        "GET",
        url,
        api_key=api_key,
        timeout=timeout,
        verify_ssl=verify_ssl,
    )
    models = payload.get("data", [])
    ids = [model.get("id") for model in models if isinstance(model, dict) and model.get("id")]
    return sorted(set(ids))


def verify_provider_connection(
    base_url: str,
    api_key: str | None,
    model: str,
    timeout: int = 20,
    verify_ssl: bool = True,
) -> dict[str, Any]:
    if not base_url.strip():
        raise ProviderError("Provider base URL is required.")
    if not model.strip():
        raise ProviderError("A model must be selected before testing the connection.")

    url = build_api_url(base_url, "chat/completions")
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": "Reply with OK only."}],
        "max_tokens": 8,
        "temperature": 0,
    }
    response = _request_json(
        "POST",
        url,
        api_key=api_key,
        payload=payload,
        timeout=timeout,
        verify_ssl=verify_ssl,
    )
    choices = response.get("choices", [])
    message = ""
    if choices and isinstance(choices[0], dict):
        message = choices[0].get("message", {}).get("content", "")
    return {"ok": True, "message": (message or "Connection successful.").strip()}


def build_user_content(question: str, image_base64: str | None = None) -> Any:
    if not image_base64:
        return question

    return [
        {"type": "text", "text": question},
        {
            "type": "image_url",
            "image_url": {"url": f"data:image/png;base64,{image_base64}"},
        },
    ]


def build_chat_messages(
    system_prompt: str,
    history: list[dict[str, str]] | None,
    question: str,
    image_base64: str | None = None,
) -> list[dict[str, Any]]:
    messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt}]
    for turn in history or []:
        role = turn.get("role")
        content = turn.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            messages.append({"role": role, "content": content})
    messages.append(
        {
            "role": "user",
            "content": build_user_content(question, image_base64),
        }
    )
    return messages


def _build_chat_payload(
    model: str,
    system_prompt: str,
    question: str,
    image_base64: str | None = None,
    conversation_id: str | None = None,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "model": model,
        "messages": build_chat_messages(system_prompt, history, question, image_base64),
        "temperature": 0.4,
    }
    if conversation_id and conversation_id.strip():
        payload["litellm_session_id"] = conversation_id.strip()
    return payload


def _build_chat_payload_from_messages(
    model: str,
    messages: list[dict[str, Any]],
    conversation_id: str | None = None,
    tools: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": 0.4,
    }
    if conversation_id and conversation_id.strip():
        payload["litellm_session_id"] = conversation_id.strip()
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"
    return payload


def _extract_message_text(content: Any) -> str:
    if isinstance(content, list):
        text_parts = [
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and part.get("type") == "text"
        ]
        return "\n".join(part for part in text_parts if part)
    if isinstance(content, str):
        return content
    return ""


def _extract_message_reasoning(message: dict[str, Any]) -> str:
    reasoning = message.get("reasoning_content") or message.get("reasoning")
    if isinstance(reasoning, str):
        return reasoning
    return ""


def parse_stream_delta(chunk_json: dict[str, Any]) -> tuple[str | None, str | None]:
    """Return (reasoning_delta, content_delta) from one SSE chunk."""
    choices = chunk_json.get("choices")
    if not choices or not isinstance(choices[0], dict):
        return None, None
    delta = choices[0].get("delta")
    if not isinstance(delta, dict):
        return None, None

    reasoning = delta.get("reasoning_content") or delta.get("reasoning")
    content = delta.get("content")
    reasoning_delta = reasoning if isinstance(reasoning, str) and reasoning else None
    content_delta = content if isinstance(content, str) and content else None
    return reasoning_delta, content_delta


def parse_stream_tool_calls(chunk_json: dict[str, Any]) -> list[dict[str, Any]]:
    """Return OpenAI-compatible tool call deltas from one SSE chunk."""
    choices = chunk_json.get("choices")
    if not choices or not isinstance(choices[0], dict):
        return []
    choice = choices[0]
    delta = choice.get("delta")
    if isinstance(delta, dict):
        tool_calls = delta.get("tool_calls")
        if isinstance(tool_calls, list):
            return [tool_call for tool_call in tool_calls if isinstance(tool_call, dict)]

    message = choice.get("message")
    if isinstance(message, dict):
        tool_calls = message.get("tool_calls")
        if isinstance(tool_calls, list):
            normalized: list[dict[str, Any]] = []
            for index, tool_call in enumerate(tool_calls):
                if not isinstance(tool_call, dict):
                    continue
                function = tool_call.get("function")
                if not isinstance(function, dict):
                    function = {}
                name = str(function.get("name") or "").strip()
                if not name:
                    continue
                normalized.append(
                    {
                        "index": index,
                        "id": tool_call.get("id"),
                        "type": tool_call.get("type"),
                        "function": {
                            "name": name,
                            "arguments": function.get("arguments") or "",
                        },
                    }
                )
            return normalized
    return []


def _choice_finish_reason(chunk_json: dict[str, Any]) -> str | None:
    choices = chunk_json.get("choices")
    if not choices or not isinstance(choices[0], dict):
        return None
    finish_reason = choices[0].get("finish_reason")
    return finish_reason if isinstance(finish_reason, str) else None


def _consume_sse_lines(
    lines: list[str],
    on_chunk: ChunkCallback | None = None,
) -> tuple[str, str]:
    full_content = ""
    full_reasoning = ""

    for line in lines:
        full_content, full_reasoning = _apply_sse_data_line(
            line,
            on_chunk,
            full_content,
            full_reasoning,
        )

    return full_content.strip(), full_reasoning.strip()


def _apply_sse_data_line(
    line: str,
    on_chunk: ChunkCallback | None,
    full_content: str,
    full_reasoning: str,
) -> tuple[str, str]:
    if not line.startswith("data:"):
        return full_content, full_reasoning

    data = line[5:].strip()
    if not data or data == "[DONE]":
        return full_content, full_reasoning

    try:
        chunk_json = json.loads(data)
    except json.JSONDecodeError:
        return full_content, full_reasoning
    if not isinstance(chunk_json, dict):
        return full_content, full_reasoning

    reasoning_delta, content_delta = parse_stream_delta(chunk_json)
    if reasoning_delta:
        full_reasoning += reasoning_delta
        if on_chunk:
            on_chunk("reasoning", reasoning_delta)
    if content_delta:
        full_content += content_delta
        if on_chunk:
            on_chunk("content", content_delta)

    return full_content, full_reasoning


def _read_sse_stream(
    url: str,
    api_key: str | None,
    payload: dict[str, Any],
    timeout: int,
    verify_ssl: bool,
    on_chunk: ChunkCallback | None = None,
) -> tuple[str, str]:
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url, data=data, headers=headers, method="POST")
    full_content = ""
    full_reasoning = ""

    try:
        with urllib.request.urlopen(
            request,
            timeout=timeout,
            context=_ssl_context(verify_ssl),
        ) as response:
            for raw_line in response:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                full_content, full_reasoning = _apply_sse_data_line(
                    line,
                    on_chunk,
                    full_content,
                    full_reasoning,
                )
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise ProviderError(
            f"Provider request failed ({exc.code}): {detail or exc.reason}",
            status_code=exc.code,
        ) from exc
    except urllib.error.URLError as exc:
        reason = str(exc.reason)
        if "CERTIFICATE_VERIFY_FAILED" in reason and verify_ssl:
            raise ProviderError(
                "Could not verify the provider SSL certificate. "
                "Disable SSL verification in Settings for self-signed or local certificates."
            ) from exc
        raise ProviderError(f"Could not reach provider: {exc.reason}") from exc

    return full_content.strip(), full_reasoning.strip()


def _normalize_tool_calls(tool_calls_by_index: dict[int, dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for index in sorted(tool_calls_by_index):
        tool_call = tool_calls_by_index[index]
        function = tool_call.get("function")
        if not isinstance(function, dict):
            function = {}
        name = str(function.get("name") or "").strip()
        if not name:
            continue
        normalized.append(
            {
                "id": str(tool_call.get("id") or f"call_{index}"),
                "type": str(tool_call.get("type") or "function"),
                "function": {
                    "name": name,
                    "arguments": str(function.get("arguments") or ""),
                },
            }
        )
    return normalized


def _apply_tool_call_delta(
    tool_calls_by_index: dict[int, dict[str, Any]],
    tool_call_delta: dict[str, Any],
) -> None:
    raw_index = tool_call_delta.get("index", 0)
    index = raw_index if isinstance(raw_index, int) else 0
    current = tool_calls_by_index.setdefault(
        index,
        {"id": "", "type": "function", "function": {"name": "", "arguments": ""}},
    )

    if isinstance(tool_call_delta.get("id"), str):
        current["id"] = tool_call_delta["id"]
    if isinstance(tool_call_delta.get("type"), str):
        current["type"] = tool_call_delta["type"]

    function_delta = tool_call_delta.get("function")
    if isinstance(function_delta, dict):
        current_function = current.setdefault("function", {"name": "", "arguments": ""})
        if isinstance(function_delta.get("name"), str):
            current_function["name"] = str(current_function.get("name") or "") + function_delta["name"]
        if isinstance(function_delta.get("arguments"), str):
            current_function["arguments"] = (
                str(current_function.get("arguments") or "") + function_delta["arguments"]
            )


def _parse_tool_arguments(raw_arguments: str) -> dict[str, Any]:
    if not raw_arguments.strip():
        return {}
    try:
        parsed = json.loads(raw_arguments)
    except json.JSONDecodeError:
        return {"_raw": raw_arguments}
    return parsed if isinstance(parsed, dict) else {"value": parsed}


def _summarize_tool_output(output: str) -> str:
    compact = " ".join(output.split())
    if len(compact) <= 220:
        return compact
    return f"{compact[:217]}..."


def _read_sse_stream_turn(
    url: str,
    api_key: str | None,
    payload: dict[str, Any],
    timeout: int,
    verify_ssl: bool,
    on_chunk: ChunkCallback | None = None,
) -> dict[str, Any]:
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url, data=data, headers=headers, method="POST")
    full_content = ""
    full_reasoning = ""
    finish_reason = None
    tool_calls_by_index: dict[int, dict[str, Any]] = {}

    try:
        with urllib.request.urlopen(
            request,
            timeout=timeout,
            context=_ssl_context(verify_ssl),
        ) as response:
            for raw_line in response:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line or not line.startswith("data:"):
                    continue

                data_line = line[5:].strip()
                if not data_line or data_line == "[DONE]":
                    continue

                try:
                    chunk_json = json.loads(data_line)
                except json.JSONDecodeError:
                    continue
                if not isinstance(chunk_json, dict):
                    continue

                reasoning_delta, content_delta = parse_stream_delta(chunk_json)
                if reasoning_delta:
                    full_reasoning += reasoning_delta
                    if on_chunk:
                        on_chunk("reasoning", reasoning_delta)
                if content_delta:
                    full_content += content_delta
                    if on_chunk:
                        on_chunk("content", content_delta)

                for tool_call_delta in parse_stream_tool_calls(chunk_json):
                    _apply_tool_call_delta(tool_calls_by_index, tool_call_delta)

                finish_reason = _choice_finish_reason(chunk_json) or finish_reason
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise ProviderError(
            f"Provider request failed ({exc.code}): {detail or exc.reason}",
            status_code=exc.code,
        ) from exc
    except urllib.error.URLError as exc:
        reason = str(exc.reason)
        if "CERTIFICATE_VERIFY_FAILED" in reason and verify_ssl:
            raise ProviderError(
                "Could not verify the provider SSL certificate. "
                "Disable SSL verification in Settings for self-signed or local certificates."
            ) from exc
        raise ProviderError(f"Could not reach provider: {exc.reason}") from exc

    return {
        "content": full_content.strip(),
        "reasoning": full_reasoning.strip(),
        "tool_calls": _normalize_tool_calls(tool_calls_by_index),
        "finish_reason": finish_reason,
    }


def _execute_tool_calls(
    messages: list[dict[str, Any]],
    tool_calls: list[dict[str, Any]],
    execute_tool: ToolExecutor,
    tool_status_label: ToolStatusLabel | None,
    on_chunk: ChunkCallback | None,
) -> None:
    for tool_call in tool_calls:
        function = tool_call.get("function")
        if not isinstance(function, dict):
            continue
        name = str(function.get("name") or "").strip()
        arguments = _parse_tool_arguments(str(function.get("arguments") or ""))
        tool_call_id = str(tool_call.get("id") or name)
        label = tool_status_label(name, arguments) if tool_status_label else name

        if on_chunk:
            on_chunk(
                "tool_start",
                {
                    "id": tool_call_id,
                    "name": name,
                    "input": arguments,
                    "label": label,
                },
            )

        is_error = False
        try:
            output = execute_tool(name, arguments)
        except Exception as exc:
            is_error = True
            output = f"{type(exc).__name__}: {exc}"

        messages.append(
            {
                "role": "tool",
                "tool_call_id": tool_call_id,
                "name": name,
                "content": output,
            }
        )

        if on_chunk:
            on_chunk(
                "tool_result",
                {
                    "id": tool_call_id,
                    "name": name,
                    "input": arguments,
                    "label": label,
                    "output": _summarize_tool_output(output),
                    "is_error": is_error,
                },
            )


def stream_chat_completion(
    base_url: str,
    api_key: str | None,
    model: str,
    system_prompt: str,
    question: str,
    image_base64: str | None = None,
    timeout: int = 120,
    verify_ssl: bool = True,
    conversation_id: str | None = None,
    history: list[dict[str, str]] | None = None,
    on_chunk: ChunkCallback | None = None,
) -> tuple[str, str]:
    if not base_url.strip():
        raise ProviderError("Provider base URL is required.")
    if not model.strip():
        raise ProviderError("A model must be selected.")

    url = build_api_url(base_url, "chat/completions")
    payload = _build_chat_payload(
        model,
        system_prompt,
        question,
        image_base64,
        conversation_id,
        history,
    )
    payload["stream"] = True

    full_content, full_reasoning = _read_sse_stream(
        url,
        api_key,
        payload,
        timeout,
        verify_ssl,
        on_chunk,
    )

    if not full_content:
        raise ProviderError("Provider returned an empty response.")

    return full_content, full_reasoning


def stream_chat_completion_with_tools(
    base_url: str,
    api_key: str | None,
    model: str,
    system_prompt: str,
    question: str,
    tools: list[dict[str, Any]],
    execute_tool: ToolExecutor,
    image_base64: str | None = None,
    timeout: int = 120,
    verify_ssl: bool = True,
    conversation_id: str | None = None,
    history: list[dict[str, str]] | None = None,
    on_chunk: ChunkCallback | None = None,
    tool_status_label: ToolStatusLabel | None = None,
    max_tool_rounds: int = 4,
) -> tuple[str, str]:
    if not base_url.strip():
        raise ProviderError("Provider base URL is required.")
    if not model.strip():
        raise ProviderError("A model must be selected.")
    if not tools:
        return stream_chat_completion(
            base_url,
            api_key,
            model,
            system_prompt,
            question,
            image_base64,
            timeout,
            verify_ssl,
            conversation_id,
            history,
            on_chunk,
        )

    url = build_api_url(base_url, "chat/completions")
    messages = build_chat_messages(system_prompt, history, question, image_base64)
    full_content = ""
    full_reasoning = ""

    for round_index in range(max_tool_rounds + 1):
        payload = _build_chat_payload_from_messages(
            model,
            messages,
            conversation_id=conversation_id,
            tools=tools,
        )
        payload["stream"] = True
        result = _read_sse_stream_turn(
            url,
            api_key,
            payload,
            timeout,
            verify_ssl,
            on_chunk,
        )

        content = str(result.get("content") or "")
        reasoning = str(result.get("reasoning") or "")
        tool_calls = result.get("tool_calls")
        tool_calls = tool_calls if isinstance(tool_calls, list) else []

        if reasoning:
            full_reasoning = f"{full_reasoning}{reasoning}"
        if content:
            full_content = f"{full_content}{content}"

        if not tool_calls:
            if not full_content:
                raise ProviderError("Provider returned an empty response.")
            return full_content.strip(), full_reasoning.strip()

        if round_index >= max_tool_rounds:
            if full_content.strip():
                return full_content.strip(), full_reasoning.strip()
            raise ProviderError("Provider exceeded the maximum number of tool rounds.")

        messages.append(
            {
                "role": "assistant",
                "content": content or None,
                "tool_calls": tool_calls,
            }
        )
        _execute_tool_calls(
            messages,
            tool_calls,
            execute_tool,
            tool_status_label,
            on_chunk,
        )

    raise ProviderError("Provider exceeded the maximum number of tool rounds.")


def chat_completion_with_tools(
    base_url: str,
    api_key: str | None,
    model: str,
    system_prompt: str,
    question: str,
    tools: list[dict[str, Any]],
    execute_tool: ToolExecutor,
    image_base64: str | None = None,
    timeout: int = 120,
    verify_ssl: bool = True,
    conversation_id: str | None = None,
    history: list[dict[str, str]] | None = None,
    on_chunk: ChunkCallback | None = None,
    tool_status_label: ToolStatusLabel | None = None,
    max_tool_rounds: int = 4,
) -> tuple[str, str]:
    if not tools:
        return chat_completion(
            base_url,
            api_key,
            model,
            system_prompt,
            question,
            image_base64,
            timeout,
            verify_ssl,
            conversation_id,
            history,
        )

    url = build_api_url(base_url, "chat/completions")
    messages = build_chat_messages(system_prompt, history, question, image_base64)
    full_content = ""
    full_reasoning = ""

    for round_index in range(max_tool_rounds + 1):
        payload = _build_chat_payload_from_messages(
            model,
            messages,
            conversation_id=conversation_id,
            tools=tools,
        )
        response = _request_json(
            "POST",
            url,
            api_key=api_key,
            payload=payload,
            timeout=timeout,
            verify_ssl=verify_ssl,
        )
        choices = response.get("choices", [])
        if not choices or not isinstance(choices[0], dict):
            raise ProviderError("Provider returned no completion choices.")

        message = choices[0].get("message", {})
        if not isinstance(message, dict):
            message = {}

        content = _extract_message_text(message.get("content"))
        reasoning = _extract_message_reasoning(message)
        tool_calls = message.get("tool_calls")
        tool_calls = tool_calls if isinstance(tool_calls, list) else []

        if reasoning and on_chunk:
            on_chunk("reasoning", reasoning)
        if content and on_chunk:
            on_chunk("content", content)
        if reasoning:
            full_reasoning = f"{full_reasoning}{reasoning}"
        if content:
            full_content = f"{full_content}{content}"

        if not tool_calls:
            if not full_content.strip():
                raise ProviderError("Provider returned an empty response.")
            return full_content.strip(), full_reasoning.strip()

        if round_index >= max_tool_rounds:
            if full_content.strip():
                return full_content.strip(), full_reasoning.strip()
            raise ProviderError("Provider exceeded the maximum number of tool rounds.")

        messages.append(
            {
                "role": "assistant",
                "content": content or None,
                "tool_calls": tool_calls,
            }
        )
        _execute_tool_calls(
            messages,
            tool_calls,
            execute_tool,
            tool_status_label,
            on_chunk,
        )

    raise ProviderError("Provider exceeded the maximum number of tool rounds.")


def chat_completion(
    base_url: str,
    api_key: str | None,
    model: str,
    system_prompt: str,
    question: str,
    image_base64: str | None = None,
    timeout: int = 120,
    verify_ssl: bool = True,
    conversation_id: str | None = None,
    history: list[dict[str, str]] | None = None,
) -> tuple[str, str]:
    if not base_url.strip():
        raise ProviderError("Provider base URL is required.")
    if not model.strip():
        raise ProviderError("A model must be selected.")

    url = build_api_url(base_url, "chat/completions")
    payload = _build_chat_payload(
        model,
        system_prompt,
        question,
        image_base64,
        conversation_id,
        history,
    )
    response = _request_json(
        "POST",
        url,
        api_key=api_key,
        payload=payload,
        timeout=timeout,
        verify_ssl=verify_ssl,
    )
    choices = response.get("choices", [])
    if not choices or not isinstance(choices[0], dict):
        raise ProviderError("Provider returned no completion choices.")

    message = choices[0].get("message", {})
    if not isinstance(message, dict):
        message = {}

    content = _extract_message_text(message.get("content"))
    reasoning = _extract_message_reasoning(message)

    if not content.strip():
        raise ProviderError("Provider returned an empty response.")

    return content.strip(), reasoning.strip()


def encode_image_file(path: str) -> str:
    with open(path, "rb") as image_file:
        return base64.b64encode(image_file.read()).decode("ascii")
