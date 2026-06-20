---
name: Chat expiry setting
overview: Add a persisted `chat_expiry_minutes` setting (0 = never) and clear in-memory chat history in ChatTab when there has been no message activity for that duration.
todos:
  - id: settings-schema
    content: Add chat_expiry_minutes to types.ts and settings_defaults.py (default 0)
    status: completed
  - id: settings-ui
    content: Add compact expiry slider to SettingsTab under Assistant Behavior
    status: completed
  - id: chattab-expiry
    content: Implement inactivity tracking, interval check, clear helper, and onAsk preflight in ChatTab
    status: completed
  - id: test-defaults
    content: Assert chat_expiry_minutes default in test_default_settings_shape
    status: completed
isProject: false
---

# Chat Expiration After Inactivity

## Context

Chat history is **session-only** in [`ChatTab.tsx`](src/components/ChatTab.tsx) (`useState` for `messages`, `conversationIdRef` for optional LiteLLM grouping). Nothing is stored on disk. Expiration therefore means clearing that in-memory state and starting a fresh `conversationIdRef` — no backend/RPC changes beyond the settings schema.

**Chosen behavior:** Clear history after **inactivity** (no completed turns for N minutes). The timer resets on each successful send/receive cycle.

```mermaid
flowchart TD
  settings[Settings.chat_expiry_minutes]
  activity[lastActivityAtRef]
  timer[Interval check every 60s]
  onAsk[onAsk preflight]
  clear[Clear messages + new conversationId]
  toast[Optional toast notification]

  settings --> timer
  settings --> onAsk
  activity --> timer
  activity --> onAsk
  timer -->|"expired & messages.length > 0"| clear
  onAsk -->|"expired"| clear
  clear --> toast
```

## Setting schema

| Field | Type | Default | Meaning |
|---|---|---|---|
| `chat_expiry_minutes` | `number` | `0` | Minutes of inactivity before clearing chat; `0` = disabled |

Add to both sides of the existing settings mirror:

- [`src/types.ts`](src/types.ts) — `PluginSettings.chat_expiry_minutes`
- [`lib/settings_defaults.py`](lib/settings_defaults.py) — `"chat_expiry_minutes": 0`

`main.py` `_save_settings` already whitelists keys from `DEFAULT_SETTINGS`, so no handler changes needed.

## Settings UI

In [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx), under **Assistant Behavior**, add a compact `SliderField` wrapped in a `maxWidth: 280px` container:

| Prop | Value |
|---|---|
| `layout` | `"below"` |
| `min` | `0` (Off) |
| `max` | `240` (4 hours) |
| `step` | `15` |
| `notchTicksVisible` | `false` |
| `showValue` | `false` |

End notch labels only: Off (0), 4h (240). Layout:

1. **Title** — "Clear chat after inactivity"
2. **Value** — on its own line below the title, smaller text (`0.82em`, reduced opacity) via `formatChatExpiryLabel()` (e.g. "45 minutes", "Never")
3. **Slider** — `SliderField` with empty `label`
4. **Description** — "Clear history after this long without messages in the current chat session."

Update `emptySettings` to include `chat_expiry_minutes: 0`.

## ChatTab expiry logic

All changes in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) — frontend only.

1. **Track activity** — `lastActivityAtRef = useRef<number | null>(null)`
   - Set to `Date.now()` after each **successful** assistant reply (end of `onAsk` try block).
   - Leave `null` while chat is empty (no timer running).

2. **Load setting** — extend the existing `settingsVersion` `useEffect` to store `chatExpiryMinutes` in state (or ref).

3. **Clear helper** — `clearExpiredChat(notify: boolean)`:
   - `setMessages([])`
   - `conversationIdRef.current = crypto.randomUUID()`
   - `lastActivityAtRef.current = null`
   - Reset composer screenshot toggle to `screenshot_default` (same as fresh tab)
   - If `notify`, toast: *"Chat cleared — no activity for {N} minutes"*

4. **Passive expiry** — `useEffect` when `chatExpiryMinutes > 0` and `messages.length > 0`:
   - `setInterval` every 60s
   - If `Date.now() - lastActivityAtRef.current >= chatExpiryMinutes * 60_000`, call `clearExpiredChat(true)`
   - Skip while `busy` (don't clear mid-request)

5. **Send-time expiry** — at the start of `onAsk`, before building `priorHistory`:
   - If expired, `clearExpiredChat(false)` so the new question starts a fresh conversation (no toast — user is actively engaging)

6. **Disabled path** — when `chat_expiry_minutes === 0`, no interval; send-time check is a no-op.

## Files

| File | Change |
|---|---|
| [`src/types.ts`](src/types.ts) | Add `chat_expiry_minutes: number` |
| [`lib/settings_defaults.py`](lib/settings_defaults.py) | Default `0` |
| [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx) | Compact `SliderField` + `emptySettings` |
| [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) | Activity tracking, interval, clear helper |
| [`tests/test_provider.py`](tests/test_provider.py) | Assert `chat_expiry_minutes == 0` in `test_default_settings_shape` |

**Not changed:** [`main.py`](main.py), [`src/api.ts`](src/api.ts), [`lib/provider_client.py`](lib/provider_client.py).

## Test plan

- **Automated:** `pytest tests/test_provider.py::test_default_settings_shape`
- **Manual:**
  1. Drag expiry slider to **15 minutes**, save, open Chat tab, send a few messages.
  2. Wait (or temporarily lower interval/threshold during dev) — history clears with toast while tab stays open.
  3. With stale history, send a new message — starts fresh without including old `priorHistory`.
  4. Drag slider to **Never** (0) — history persists indefinitely while tab is mounted.
  5. Confirm `conversationIdRef` resets on expiry when LiteLLM tracking is enabled (new session id on next send).
