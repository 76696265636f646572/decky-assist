---
name: Enter to send setting
overview: Add a persisted `enter_to_send` setting (default on) that sends chat messages on Enter via the Decky TextField (required for Steam Deck virtual keyboard), hides the send button when enabled, clears input immediately on send while keeping focus, and blocks send until the answer arrives.
todos:
  - id: settings-schema
    content: Add enter_to_send to types.ts, settings_defaults.py (default true), and test_default_settings_shape
    status: completed
  - id: settings-ui
    content: Add Enter to send ToggleField in SettingsTab Assistant Behavior section
    status: completed
  - id: composer-textfield
    content: Keep Decky TextField in ChatTab with Enter key handler and 8px border radius (no custom textarea)
    status: completed
  - id: chattab-wire
    content: Load enter_to_send in ChatTab settings effect, hide send button when enabled
    status: completed
  - id: enter-send-fix
    content: Fix Enter not sending — merge settings on read, key handler with stopPropagation, pass text to onAsk
    status: completed
  - id: post-send-ux
    content: Clear input on send, keep focus, send button hidden or disabled while busy, restore text on error
    status: completed
isProject: false
---

# Enter to Send Setting

## Context

The chat composer in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) uses Decky `TextField` (single-line `<input>`). This is required so the Steam Deck virtual keyboard opens on focus. A custom `<textarea>` was tried but broke virtual keyboard support and was reverted.

**Goals:**
- Persisted toggle: Enter sends when enabled
- **Setting default: `true`** (Enter sends out of the box)
- Keep Decky `TextField` for Steam Deck keyboard compatibility
- Hide the send button when `enter_to_send` is on (Enter is the primary send action)
- **Do not change placeholder text** (none in repo today; any existing `placeholder` prop must be left untouched)

## Behavior matrix

| `enter_to_send` | Enter | Send button |
|---|---|---|
| `true` (default) | Send if not busy and text non-empty; else no-op | Hidden |
| `false` | No-op | Visible; click to send |

| While `busy` (waiting for answer) | TextField | Send button (when visible) | Enter to send |
|---|---|---|---|
| After send | Enabled, cleared, focused | Disabled (`!canSend`) | Blocked via `busy` check |
| User may draft next message | Yes | Stays disabled until answer | Stays blocked until answer |

```mermaid
flowchart TD
  keyDown[onKeyDown on TextField]
  setting[enter_to_send setting]
  busy[busy state]
  enter{Enter?}
  send[onAsk with question text]
  blockEnter[preventDefault on Enter]

  keyDown --> enter
  setting --> enter
  busy --> enter
  enter -->|yes + enter_to_send + not busy + text| send
  enter -->|yes + enter_to_send + empty/busy| blockEnter
  enter -->|yes + not enter_to_send| blockEnter
```

## Setting schema

| Field | Type | Default | UI |
|---|---|---|---|
| `enter_to_send` | `boolean` | `true` | ToggleField under **Assistant Behavior** in [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx) |

Follow the same pattern as [`chat_expiry_minutes`](src/types.ts) / [`screenshot_on_followup`](.cursor/plans/4-follow-up_screenshot_setting_7ebb3cfd.plan.md):

- [`src/types.ts`](src/types.ts) — add to `PluginSettings`
- [`lib/settings_defaults.py`](lib/settings_defaults.py) — add `"enter_to_send": True`
- [`tests/test_provider.py`](tests/test_provider.py) — assert default in `test_default_settings_shape`
- [`main.py`](main.py) — **merge defaults on read** in `_get_settings` (see follow-up fix below)

**Settings UI copy:**
- Label: `Enter to send`
- Description: `Press Enter to send. When off, use the send button.`

Place the toggle in the Assistant Behavior section (after spoiler mode, before screenshot toggles).

## Chat composer

Keep the Decky `TextField` in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx):

**Styling:** `composerTextField` style with `borderRadius: "8px"` to match adjacent icon buttons.

**Keyboard handler:**
```ts
if (event.nativeEvent.isComposing) return;
const isEnter = event.key === "Enter" || event.keyCode === 13;
if (!isEnter) return;

event.preventDefault();
event.stopPropagation();

if (enterToSend && !busy && question.trim()) {
  onAsk(question);
}
```

**Focus:** `composerContainerRef` wraps the TextField; after send/clear/error, focus via `composerContainerRef.current?.querySelector("input")?.focus()`.

**Send button:** Rendered only when `!enterToSend`. When visible, uses `canSend = Boolean(question.trim()) && !busy`.

**ChatTab wiring:**
- Add `enterToSend` state, loaded from `settings.enter_to_send !== false` in the existing `settingsVersion` effect (treat missing key as `true` for users with pre-feature saved settings)
- `onAsk(messageText?: string)` uses `(messageText ?? question).trim()` so keyboard send passes text
- Do **not** set `disabled={busy}` on the TextField — user can draft while waiting
- Guard `onAsk` with `busyRef.current` to prevent double-send

## Follow-up fix: Enter not sending

**Root cause:** Persisted settings saved before `enter_to_send` was added returned a partial dict without that key. `setEnterToSend(undefined)` treated Enter-to-send as off. Parent UI may also intercept Enter before bubble-phase handlers.

**Fixes applied:**

1. **Backend** [`main.py`](main.py) — merge stored settings with defaults on read:
   ```python
   def _get_settings(self) -> dict:
       stored = self.settings.getSetting("settings", DEFAULT_SETTINGS.copy())
       merged = {**DEFAULT_SETTINGS, **stored}
       return {key: merged[key] for key in DEFAULT_SETTINGS}
   ```

2. **Frontend** [`ChatTab.tsx`](src/components/ChatTab.tsx) — `setEnterToSend(settings.enter_to_send !== false)` so missing/undefined defaults to on.

3. **Composer** — `onKeyDown` + `stopPropagation()`; `keyCode === 13` fallback; skip when `isComposing`.

## Follow-up: Post-send composer UX

After validation passes in `onAsk`:

1. **Clear immediately** — `setQuestion("")` before the API call (not after the answer arrives)
2. **Keep focus** — `requestAnimationFrame(() => composerContainerRef.current?.querySelector("input")?.focus())` after clear
3. **Send disabled while waiting** — `setBusy(true)`; send button (when visible) uses `canSend`; Enter blocked via `busy` check
4. **TextField stays enabled** — user can keep focus and draft the next message while waiting
5. **On error** — restore `setQuestion(text)`, refocus composer, remove optimistic user message (existing behavior)

```mermaid
sequenceDiagram
  participant User
  participant Composer
  participant ChatTab
  participant API

  User->>Composer: Enter or Send
  Composer->>ChatTab: onAsk(text)
  ChatTab->>ChatTab: validate, guard busyRef
  ChatTab->>ChatTab: setQuestion(""), focus composer
  ChatTab->>ChatTab: append user message, setBusy(true)
  ChatTab->>API: askAssistant(text)
  Note over Composer,ChatTab: canSend=false, Enter blocked
  API-->>ChatTab: answer or error
  alt success
    ChatTab->>ChatTab: append assistant message
  else error
    ChatTab->>ChatTab: restore question text, refocus
  end
  ChatTab->>ChatTab: setBusy(false)
```

## Files changed

| File | Change |
|---|---|
| [`src/types.ts`](src/types.ts) | `enter_to_send: boolean` |
| [`lib/settings_defaults.py`](lib/settings_defaults.py) | default `True` |
| [`main.py`](main.py) | merge defaults on `_get_settings` read |
| [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx) | `emptySettings`, ToggleField |
| [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) | load setting, TextField Enter handler, hide send when on, optimistic clear/focus, `onAsk(text)` |
| [`tests/test_provider.py`](tests/test_provider.py) | assert `enter_to_send is True` |

## Verification

- `pnpm run typecheck`
- `ReadLints` on touched TS files
- `pnpm test`
- Manual:
  - With default on, Enter sends; send button hidden
  - With setting off, send button visible and works; Enter does not send
  - Steam Deck virtual keyboard opens on TextField focus
  - After send, input clears immediately and stays focused
  - Enter blocked while waiting for answer; TextField remains typable
  - On failed send, text is restored to input
  - Users with old saved settings get `enter_to_send` default without re-saving (after backend deploy)
