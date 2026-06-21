---
name: Streaming reasoning display
overview: Add SSE streaming for chat completions, push partial tokens to the UI via Decky events, and render an expandable/collapsible reasoning section (expanded during thinking, collapsed when the answer streams). Add a `show_reasoning` setting (default on).
todos:
  - id: stream-client
    content: Add SSE stream_chat_completion + parse_stream_delta + non-stream reasoning extraction in provider_client.py
    status: completed
  - id: backend-emit
    content: Wire main.py ask_assistant to stream, emit assistant_stream events, fallback to blocking
    status: completed
  - id: setting
    content: Add show_reasoning setting (default on) in defaults, types, SettingsTab, tests
    status: completed
  - id: api-types
    content: Extend types, AskAssistantResult, and askAssistant RPC with requestId
    status: completed
  - id: chat-ui
    content: Streaming assistant bubble, ReasoningBlock, event listener, collapse/expand behavior
    status: completed
  - id: tests
    content: Unit tests for stream delta parsing and reasoning extraction
    status: completed
  - id: live-stream-fix
    content: Process SSE lines incrementally and emit chunks via run_coroutine_threadsafe so reasoning appears during generation
    status: completed
isProject: false
---

# Streaming Reasoning Display

## Context

Today chat is **fully blocking**: [`ask_assistant`](main.py) calls [`chat_completion`](lib/provider_client.py) without `stream: true`, and [`ChatTab`](src/components/ChatTab.tsx) shows a static `TypingBubble` until the full answer arrives.

To show live thinking + live answer text, we need streaming end-to-end. Decky RPC is request/response only, but [`decky.emit`](https://github.com/SteamDeckHomebrew/decky-loader/blob/main/backend/decky_loader/plugin/imports/decky.pyi) + [`addEventListener`](node_modules/@decky/api/src/index.ts) from `@decky/api` is the standard pattern for pushing partial data to the frontend.

LiteLLM and other OpenAI-compatible providers expose reasoning in stream deltas as `delta.reasoning_content` and/or `delta.reasoning` (field name varies by provider/vLLM parser). The client should accept **both**.

```mermaid
sequenceDiagram
  participant UI as ChatTab
  participant RPC as ask_assistant
  participant Main as main.py
  participant Client as provider_client
  participant API as Provider_SSE

  UI->>UI: addEventListener assistant_stream
  UI->>UI: create placeholder assistant message
  UI->>RPC: askAssistant(..., requestId)
  RPC->>Main: ask_assistant(..., request_id)
  Main->>Client: stream_chat_completion(on_chunk)
  Client->>API: POST stream=true
  loop SSE lines
    API-->>Client: data delta
    Client->>Main: on_chunk(type, delta)
    Main->>UI: decky.emit assistant_stream
    UI->>UI: append reasoning or content
  end
  Client-->>Main: final answer + reasoning
  Main-->>RPC: AskAssistantResult
  UI->>UI: finalize message, collapse reasoning
```

## 1. Backend: SSE streaming + reasoning extraction

**File:** [`lib/provider_client.py`](lib/provider_client.py)

Add `stream_chat_completion(...)` that:
- Sets `"stream": true` on the existing chat payload (reuse `build_chat_messages`, `litellm_session_id`, etc.)
- Opens the HTTP response as a **line iterator** (still `urllib`; no new deps)
- **Processes each SSE line as it arrives** via `_read_sse_stream` — do **not** buffer the full response before calling `on_chunk` (see §7)
- Parses OpenAI SSE: `data: {...}` lines, skip `[DONE]`
- For each chunk, reads `choices[0].delta` and extracts:
  - `reasoning_content` **or** `reasoning` → callback `("reasoning", text)`
  - `content` → callback `("content", text)`
- Returns `(full_content: str, full_reasoning: str)` accumulated at end
- Raises `ProviderError` if stream ends with empty content (same as today)

Add a small pure helper (easy to unit test):

```python
def parse_stream_delta(chunk_json: dict) -> tuple[str | None, str | None]:
    # returns (reasoning_delta, content_delta)
```

**Non-streaming fallback:** keep existing `chat_completion` and extend it to also read `message.reasoning_content` / `message.reasoning` when present. Use this if streaming fails (HTTP error, no `text/event-stream`, malformed stream) so non-streaming providers still work.

**File:** [`main.py`](main.py)

- Add optional `request_id: str | None` param to `ask_assistant`
- Try `stream_chat_completion` first; on chunk callback, emit:

```python
await decky.emit("assistant_stream", {
    "request_id": request_id,
    "type": "reasoning" | "content",
    "delta": "...",
})
```

- Use `asyncio.run_coroutine_threadsafe(decky.emit(...), loop)` because streaming runs in `asyncio.to_thread` (do not buffer emits until the stream ends)
- Return extended result: `{ answer, reasoning, used_screenshot, model, game_context }`
- On stream failure, fall back to blocking `chat_completion` (no live chunks; UI keeps placeholder until RPC returns)

## 2. Setting: show / hide reasoning

**Files:**
- [`lib/settings_defaults.py`](lib/settings_defaults.py) — `show_reasoning: True` (per your preference)
- [`src/types.ts`](src/types.ts) — `show_reasoning: boolean`
- [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx) — toggle under **Assistant Behavior**:

> **Show reasoning** — Display model thinking while it generates. Thinking expands during reasoning and collapses when the answer streams.

- [`tests/test_provider.py`](tests/test_provider.py) — assert default in `test_default_settings_shape`

When `show_reasoning` is off:
- Reasoning deltas are still received but **not rendered** (answer still streams live)
- Completed messages omit the reasoning section

## 3. Frontend types + RPC

**File:** [`src/types.ts`](src/types.ts)

```typescript
export interface ChatMessage {
  // existing fields...
  reasoning?: string;
  isStreaming?: boolean;
  reasoningExpanded?: boolean; // UI state
}

export interface AskAssistantResult {
  answer: string;
  reasoning?: string | null;
  // existing fields...
}

export interface AssistantStreamEvent {
  request_id: string;
  type: "reasoning" | "content";
  delta: string;
}
```

**File:** [`src/api.ts`](src/api.ts)

- Extend `askAssistant` with `requestId: string | null` as last arg
- Export constant `ASSISTANT_STREAM_EVENT = "assistant_stream"`

## 4. Chat UI: live streaming bubble

**File:** [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx)

Replace the `busy ? <TypingBubble />` pattern with an **in-message streaming assistant bubble**:

### Send flow changes
1. Generate `requestId = crypto.randomUUID()`
2. Append optimistic **assistant placeholder** immediately (empty `content`, `isStreaming: true`, `reasoningExpanded: true`)
3. `setBusy(true)` as today
4. `await askAssistant(..., requestId)`
5. On success, finalize placeholder: set `isStreaming: false`, `reasoningExpanded: false`, sync `content`/`reasoning` from RPC result (covers missed events)
6. On error, remove placeholder + user message (existing behavior)

### Event listener (`useEffect`)
- `addEventListener(ASSISTANT_STREAM_EVENT, handler)` on mount, `removeEventListener` on unmount
- Handler filters by `request_id`, updates the placeholder message via `setMessages`:
  - `type === "reasoning"` and `showReasoning` → append to `reasoning`, keep `reasoningExpanded: true`
  - `type === "content"` → append to `content`, set `reasoningExpanded: false` (auto-collapse when answer starts)

### `ChatBubble` / new `ReasoningBlock` component
Extract assistant rendering into a richer bubble:

| Phase | Reasoning section | Answer section |
|-------|-------------------|----------------|
| Reasoning streaming | Expanded, live text (`whiteSpace: pre-wrap`, muted style) | Empty or hidden |
| Content streaming | Collapsed header ("Thinking" + chevron) if reasoning exists | Live plain text (`pre-wrap`) |
| Complete | Collapsed by default; tap header to expand | `MarkdownMessage` (re-render markdown once streaming ends) |

Use plain text during streaming to avoid broken partial markdown; switch to [`MarkdownMessage`](src/components/MarkdownMessage.tsx) only when `!isStreaming`.

Optional small new file [`src/components/ReasoningBlock.tsx`](src/components/ReasoningBlock.tsx) for the collapsible section — keeps `ChatTab` readable.

### Settings consumption
- Load `show_reasoning` in the existing `useSettingsVersion` effect (same pattern as `enter_to_send`)
- Pass `showReasoning` into bubble renderer

### History
- `priorHistory` continues to send only `{ role, content }` — **do not** include reasoning in provider history

## 5. Tests

**File:** [`tests/test_provider.py`](tests/test_provider.py)

Add unit tests for:
- `parse_stream_delta` with `reasoning_content`, `reasoning`, `content`, empty/malformed chunks
- `stream_chat_completion` with mocked line iterator (no real HTTP)
- Non-streaming `chat_completion` extracting `reasoning_content` from final message
- Default `show_reasoning is True`

## 6. Manual verification (your LiteLLM setup)

After implementation, test against your LiteLLM proxy with model `Gemma4:26B-A4B`:
1. Enable **Show reasoning** → send a question → thinking section expands with live tokens, then collapses when answer text appears; answer streams token-by-token
2. Disable **Show reasoning** → answer still streams; no thinking UI
3. Toggle setting mid-session via Settings → Save → confirm Chat tab picks it up
4. Confirm multi-turn history still works (reasoning not sent as prior turns)

**Security note:** rotate the API key you shared in chat; do not commit it to the repo.

## 7. Bug fix: reasoning only visible after full answer

**Symptom:** Thinking/reasoning appeared all at once when the RPC completed, not token-by-token during generation.

**Root cause:** The initial implementation read the entire SSE response into a list (`_iter_sse_data_lines`) and only then called `on_chunk` in `_consume_sse_lines`. All `decky.emit` events fired in a burst right before `ask_assistant` returned, so the UI looked non-streaming.

**Fix:**
1. **`lib/provider_client.py`** — Replace buffered read with `_read_sse_stream`, which iterates `for raw_line in response` and calls `_apply_sse_data_line` + `on_chunk` immediately per line.
2. **`main.py`** — Emit each chunk with `asyncio.run_coroutine_threadsafe(decky.emit(...), loop)` from the worker thread instead of `call_soon_threadsafe` + `create_task`.

**Test:** `test_read_sse_stream_invokes_on_chunk_per_line` asserts `on_chunk` fires once per SSE line while the mock response is iterated.

## Files touched (summary)

| File | Change |
|------|--------|
| [`lib/provider_client.py`](lib/provider_client.py) | SSE streaming, delta parser, non-stream reasoning extraction |
| [`main.py`](main.py) | `request_id`, `decky.emit`, streaming with fallback |
| [`lib/settings_defaults.py`](lib/settings_defaults.py) | `show_reasoning: True` |
| [`src/types.ts`](src/types.ts) | Extended message/result/event types |
| [`src/api.ts`](src/api.ts) | `requestId` param, event constant |
| [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) | Streaming bubble, event listener, send flow |
| [`src/components/ReasoningBlock.tsx`](src/components/ReasoningBlock.tsx) | Collapsible thinking UI (new) |
| [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx) | Show reasoning toggle |
| [`tests/test_provider.py`](tests/test_provider.py) | Stream parser + settings tests |
