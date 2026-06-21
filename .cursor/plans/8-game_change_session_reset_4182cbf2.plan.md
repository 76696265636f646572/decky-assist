---
name: Game change session reset
overview: Reset in-memory chat session (messages, conversation id, activity timer) whenever the running game app_id changes, using Steam launch/close events for fast detection plus the existing poll as fallback. Silent reset with no toast; in-flight requests are discarded.
todos:
  - id: game-events
    content: Add RegisterForGameActionStart/End listeners in useGameContext.ts with poll fallback
    status: completed
  - id: reset-helper
    content: Refactor clearExpiredChat into shared resetChatSession with request invalidation
    status: completed
  - id: app-id-effect
    content: Add ChatTab useEffect to reset session silently when game.app_id changes
    status: completed
  - id: onask-guard
    content: Guard onAsk success handler against stale results after session reset
    status: completed
isProject: false
---

# Reset chat session on game launch/close

## Goal

When the active game changes — launch, close, or switch to another title — clear the current chat session so history and LiteLLM `conversationIdRef` do not carry over from the previous game.

**Chosen behavior (from your answers):**
- **Silent reset** — no toast
- **Event-driven detection** — hook Steam game-action events for fast reset, keep 5s polling as fallback

## Current state

Session state is entirely in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx):

- `messages` (UI history sent as `priorHistory` on follow-ups)
- `conversationIdRef` (optional LiteLLM grouping)
- `lastActivityAtRef` (inactivity expiry)

Game context comes from [`src/hooks/useGameContext.ts`](src/hooks/useGameContext.ts), which polls `resolveGameContext()` every 5s. `ChatTab` already uses `game.app_id` for the header strip and passes `game` into `askAssistant`, but does **not** reset session on change.

Existing [`clearExpiredChat`](src/components/ChatTab.tsx) is the right reset primitive — it already clears messages, rotates `conversationIdRef`, resets activity, and restores the screenshot toggle default.

```mermaid
flowchart LR
  steamEvents[SteamClient game action events]
  poll[5s poll fallback]
  resolve[resolveGameContext]
  hook[useGameContext]
  chattab[ChatTab app_id effect]
  reset[resetChatSession]

  steamEvents --> resolve
  poll --> resolve
  resolve --> hook
  hook --> chattab
  chattab -->|"app_id changed"| reset
```

## Implementation

### 1. Faster game detection in `useGameContext`

In [`src/hooks/useGameContext.ts`](src/hooks/useGameContext.ts):

- Keep the existing `refresh()` + 5s interval.
- On mount, if `SteamClient?.Apps` is available, register:
  - `RegisterForGameActionStart` → call `refresh()`
  - `RegisterForGameActionEnd` → call `refresh()`
- On cleanup, call `.unregister()` on both registrations and clear the interval.
- Wrap registration in try/catch so desktop/dev environments without `SteamClient` still work via polling only.

Types are already in `@decky/ui` (`RegisterForGameActionStart` / `RegisterForGameActionEnd` on `SteamClient.Apps`).

### 2. Generalize session reset in `ChatTab`

In [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx):

- Extract a shared `resetChatSession` helper (rename/refactor from `clearExpiredChat`) that always:
  - `setMessages([])`
  - `conversationIdRef.current = crypto.randomUUID()`
  - `lastActivityAtRef.current = null`
  - `setIncludeScreenshot(screenshotEnabled && screenshotDefault)`
  - **`activeRequestIdRef.current = null`** (ignore streaming deltas)
  - **`setBusy(false)`** if a request was in flight (so composer is usable for the new game)
- Keep `clearExpiredChat(notify, expiryMinutes)` as a thin wrapper that calls `resetChatSession` and only shows the expiry toast when `notify && expiryMinutes > 0`.

### 3. Reset on `app_id` change

Add a `useEffect` in `ChatTab` keyed on `game.app_id`:

- Track `prevGameAppIdRef` (`undefined` on first run).
- **First run:** store current `app_id`, do not reset (fresh mount).
- **Later runs:** if `prev !== game.app_id`, call `resetChatSession()` silently and update the ref.

This covers all required transitions:

| Transition | Resets? |
|---|---|
| `null → appId` (launch) | Yes |
| `appId → null` (close) | Yes |
| `appIdA → appIdB` (switch) | Yes |
| `null → null` | No |
| Same `app_id`, title update only | No |

### 4. Guard in-flight `onAsk` completion

Streaming is already gated by `activeRequestIdRef`. The final `askAssistant` result still applies via message IDs, so add a session guard in `onAsk`:

- Capture `conversationIdAtStart = conversationIdRef.current` before the request.
- In the success `setMessages` block, **skip updates** if `conversationIdRef.current !== conversationIdAtStart` (session was reset mid-request).
- Do not show an error toast for discarded results.

## Files

| File | Change |
|---|---|
| [`src/hooks/useGameContext.ts`](src/hooks/useGameContext.ts) | Steam game-action event listeners + immediate refresh |
| [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) | Shared reset helper, `app_id` change effect, `onAsk` guard |

**Not changed:** backend, settings schema, API/RPC.

## Test plan

**Manual (Steam Deck or Steam desktop with a game):**
1. Open Assist chat, send a few messages about Game A.
2. Close Game A → history clears silently; empty state shows new context title.
3. Launch Game B → history stays clear; ask a question — `priorHistory` is empty and new `conversationIdRef` is used.
4. Switch directly A → B without returning to desktop — session resets on `app_id` change.
5. Start an ask, then close/switch game before the answer arrives — no stale assistant bubble appears; composer is usable again.
6. Confirm inactivity expiry still works and still shows its toast when configured.

**Dev fallback:** Without `SteamClient`, confirm 5s polling still eventually triggers reset on game change.
