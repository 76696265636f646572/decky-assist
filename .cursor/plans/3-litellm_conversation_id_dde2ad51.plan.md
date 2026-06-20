---
name: litellm conversation id
overview: Opt-in LiteLLM session tracking plus multi-turn chat history so follow-up questions include prior turns in provider requests.
todos:
  - id: settings-toggle
    content: Add the LiteLLM conversation tracking setting to defaults, types, and Settings UI.
    status: completed
  - id: frontend-id
    content: Generate stable ChatTab conversation/message ids and pass history + conversation id to askAssistant.
    status: completed
  - id: backend-payload
    content: Thread optional conversation id and history through RPC; send litellm_session_id and full messages array.
    status: completed
  - id: tests
    content: Add backend tests for history forwarding, default omission, and enabled LiteLLM payload behavior.
    status: completed
isProject: false
---

# Add LiteLLM Conversation ID and Multi-Turn Context

## Scope

Two related features:

1. **LiteLLM session tracking (opt-in)** — send `litellm_session_id` so LiteLLM proxies can group requests in logs/analytics.
2. **Multi-turn follow-up context (always on)** — send prior user/assistant turns in the OpenAI `messages` array so the model can answer follow-up questions.

These are different mechanisms:

| Mechanism | Purpose | When sent |
|---|---|---|
| `messages` history | Model memory for follow-ups | Every chat request |
| `litellm_session_id` | LiteLLM observability grouping | Only when Settings toggle is on |
| `ChatMessage.id` / `conversationIdRef` | Frontend UI keys / session id | Local only (not sent as provider context ids) |

Conversation id lifetime matches session-only chat history: one UUID per `ChatTab` mount, lost when the QAM tab is closed.

## Files to touch

| File | Change |
|---|---|
| [lib/settings_defaults.py](lib/settings_defaults.py) | `litellm_conversation_tracking: False` |
| [src/types.ts](src/types.ts) | `litellm_conversation_tracking`, `ChatHistoryMessage` |
| [src/components/SettingsTab.tsx](src/components/SettingsTab.tsx) | Provider toggle + `emptySettings` field |
| [src/components/ChatTab.tsx](src/components/ChatTab.tsx) | `conversationIdRef`, `crypto.randomUUID()` message ids, pass `priorHistory` |
| [src/api.ts](src/api.ts) | `askAssistant(..., conversationId, history)` |
| [main.py](main.py) | `ask_assistant(..., conversation_id, history)` |
| [lib/provider_client.py](lib/provider_client.py) | `build_chat_messages()`, optional `litellm_session_id` |
| [tests/test_provider.py](tests/test_provider.py) | History + LiteLLM payload tests |

## Implementation

### 1. Settings toggle (LiteLLM only)

Add `litellm_conversation_tracking: false` to defaults, types, and Settings UI under Provider:

> LiteLLM conversation tracking — Send `litellm_session_id` on chat requests so LiteLLM proxies can group turns into one conversation.

Do **not** send `litellm_session_id` on test-connection requests.

### 2. Frontend ids and history

In `ChatTab`:

```typescript
const conversationIdRef = useRef(crypto.randomUUID());

// Before appending the optimistic user message:
const priorHistory = messages.map(({ role, content }) => ({ role, content }));

const userMessage: ChatMessage = {
  id: crypto.randomUUID(),
  role: "user",
  content: question.trim(),
  usedScreenshot: includeScreenshot,
};

await askAssistant(
  question.trim(),
  includeScreenshot,
  game,
  litellmTrackingEnabled ? conversationIdRef.current : null,
  priorHistory,
);
```

- `conversationIdRef` — stable per chat tab session; passed only when toggle enabled.
- `ChatMessage.id` — UI React keys only; not sent to provider.
- `priorHistory` — prior turns only (excludes the in-flight user message).

### 3. RPC contract

`askAssistant` / `ask_assistant` signature:

```
question, includeScreenshot, gameContext, conversationId | null, history[]
```

Forward both optional `conversation_id` and `history` into `chat_completion`. Leave `verify_provider_connection` unchanged.

### 4. Provider payload

In `lib/provider_client.py`:

```python
def build_chat_messages(system_prompt, history, question, image_base64=None):
    messages = [{"role": "system", "content": system_prompt}]
    for turn in history or []:
        role, content = turn.get("role"), turn.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": build_user_content(question, image_base64)})
    return messages
```

```python
payload = {
    "model": model,
    "messages": build_chat_messages(system_prompt, history, question, image_base64),
    "temperature": 0.4,
}
if conversation_id and conversation_id.strip():
    payload["litellm_session_id"] = conversation_id.strip()
```

Screenshot images attach only to the **current** user turn via `build_user_content`. Prior turns are text-only.

### 5. Tests

- `build_chat_messages` includes prior turns and skips invalid entries.
- `chat_completion` forwards history in payload `messages`.
- Default path omits `litellm_session_id`.
- `conversation_id="..."` sets `litellm_session_id`.
- Default settings include `litellm_conversation_tracking: False`.

## Validation

```bash
pnpm run typecheck
pnpm test
```

## Re-implementation checklist

If this feature is removed or needs to be re-added:

1. Restore `litellm_conversation_tracking` in defaults, types, Settings UI.
2. Add `conversationIdRef` + `priorHistory` in `ChatTab`; use `crypto.randomUUID()` for message ids.
3. Extend `askAssistant` callable with `conversationId` and `history` args.
4. Add `build_chat_messages()` and wire `history` + optional `litellm_session_id` in `chat_completion`.
5. Do not change test-connection payload.
6. Run typecheck + pytest.

## Out of scope

- Persisting chat across QAM reloads.
- Provider-specific thread/response ids (OpenAI Assistants, Responses API `previous_response_id`).
- Trimming history for token limits (future enhancement if chats grow long).
