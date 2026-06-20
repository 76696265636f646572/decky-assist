---
name: Follow-up screenshot setting
overview: Global setting sets the follow-up screenshot default; the in-chat camera toggle overrides per message within the current conversation without changing Settings.
todos:
  - id: settings-schema
    content: Add screenshot_on_followup to settings_defaults.py, types.ts, and SettingsTab UI (default false)
    status: completed
  - id: chattab-logic
    content: Load global default in ChatTab; sendScreenshot = includeScreenshot; reset toggle after each send
    status: completed
  - id: test-defaults
    content: Update test_default_settings_shape to assert screenshot_on_followup is False
    status: completed
  - id: in-chat-toggle
    content: Keep camera enabled on follow-ups; per-message override does not change global setting
    status: completed
  - id: settings-copy
    content: Update Settings toggle description to clarify default vs per-message camera override
    status: completed
isProject: false
---

# Skip Screenshots on Follow-Up Messages

## Context

The recent commit ([844ec9c](844ec9c)) added multi-turn chat history: [`ChatTab.tsx`](src/components/ChatTab.tsx) sends `priorHistory` on every `askAssistant` call. If `screenshot_default` is on, every turn can trigger a costly Gamescope/grim capture even though prior turns already provide text context.

**Goal:** Default follow-up messages to no screenshot, while still letting the user opt in per message from the chat composer camera toggle. The in-chat choice applies only to the current conversation and does not write back to Settings.

No backend/RPC changes are required — screenshot capture is gated by the `include_screenshot` boolean in [`main.py`](main.py). The frontend computes the effective value before calling `askAssistant`.

## Two-layer design

| Layer | Scope | Purpose |
|---|---|---|
| **Global setting** `screenshot_on_followup` | Persisted in Settings | Default state of the in-chat camera toggle after each sent message (for follow-ups) |
| **In-chat camera toggle** `includeScreenshot` | Session-only, per message | User override for the next send; does not change Settings |

| Field | Type | Default | UI label |
|---|---|---|---|
| `screenshot_on_followup` | `boolean` | `false` | Include screenshot on follow-up messages |

- **Off (default):** After each sent message, the camera toggle resets to off for the next compose.
- **On:** After each sent message, the camera toggle resets to on for the next compose.
- **In-chat camera:** Always available when a provider is configured, including on follow-ups. Tapping it toggles screenshot for the **current** message only.

First message behavior is unchanged: `screenshot_default` seeds `includeScreenshot` on tab load.

## Data flow

```mermaid
flowchart LR
  globalDefault[Settings.screenshot_on_followup]
  chatToggle[ChatTab.includeScreenshot]
  onAsk[onAsk send]
  rpc[askAssistant includeScreenshot]
  backend[main.py capture if include_screenshot]
  resetAfterSend[Reset toggle to global default]

  globalDefault --> resetAfterSend
  resetAfterSend --> chatToggle
  chatToggle --> onAsk
  onAsk --> rpc
  rpc --> backend
  onAsk --> resetAfterSend
```

**Send logic** — the in-chat toggle is authoritative at send time:

```typescript
const sendScreenshot = includeScreenshot;
```

**After successful send** — reset composer toggle to global follow-up default (session-only; does not persist to Settings):

```typescript
setIncludeScreenshot(screenshotOnFollowup);
```

## ChatTab UX

In [`ChatTab.tsx`](src/components/ChatTab.tsx):

1. Load `screenshot_on_followup` as `screenshotOnFollowup` (global default for post-send reset).
2. Camera button stays enabled on follow-ups when a provider is configured (`screenshotEnabled`).
3. User taps camera to include/exclude a screenshot for the current message only.
4. After each successful send, reset `includeScreenshot` to `screenshotOnFollowup`.
5. Remove follow-up gating that disabled the camera or blocked `sendScreenshot` when the global setting was off.

## Settings UX

In [`SettingsTab.tsx`](src/components/SettingsTab.tsx), update the follow-up toggle description to clarify it is a **default**, not a hard lock:

> Default camera state for follow-up messages. You can still toggle the camera per message in chat.

## Files

| File | Change |
|---|---|
| [`lib/settings_defaults.py`](lib/settings_defaults.py) | `screenshot_on_followup: False` (done) |
| [`src/types.ts`](src/types.ts) | `screenshot_on_followup` on `PluginSettings` (done) |
| [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx) | Toggle description clarifying default vs per-message override |
| [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) | `sendScreenshot = includeScreenshot`; camera always toggleable; reset after send |
| [`tests/test_provider.py`](tests/test_provider.py) | Assert default key in `DEFAULT_SETTINGS` (done) |

**Not changed:** [`main.py`](main.py), [`src/api.ts`](src/api.ts), [`lib/provider_client.py`](lib/provider_client.py).

## Test plan

- **Defaults:** `pytest tests/test_provider.py::test_default_settings_shape` — `screenshot_on_followup is False`.
- **Manual:**
  1. Enable "Include screenshot by default"; disable "Include screenshot on follow-up messages".
  2. First question — screenshot captured when camera on.
  3. Follow-up — camera off by default; no screenshot unless user taps camera before send.
  4. Tap camera on follow-up, send — screenshot captured; global setting still off in Settings.
  5. Next follow-up — camera off again (reset to global default).
  6. Enable global follow-up setting, save — follow-ups start with camera on; user can still turn off per message.
