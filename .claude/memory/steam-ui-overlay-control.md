---
name: steam-ui-overlay-control
description: "How to hide the QAM and on-screen keyboard for clean screenshots in this Decky plugin, plus SteamUI gotchas"
metadata: 
  node_type: memory
  type: reference
  originSessionId: f3496459-6c13-47de-b479-1c152943dc10
---

Controlling SteamUI overlays from this plugin (see [src/lib/cleanScreenshot.ts](src/lib/cleanScreenshot.ts)):

- **Hide QAM:** `Router.CloseSideMenus()` from `@decky/ui`. Reopen with `Navigation.OpenQuickAccessMenu(tabId)`. Our Assist tab is a custom QAM tab id (`10001`, see [src/lib/qamTabId.ts](src/lib/qamTabId.ts)); passing it to `OpenQuickAccessMenu` restores that tab (no-arg reopen lands on the wrong tab). Decky tab = `999`, both live in Steam's QAM tab bar.
- **`executeInTab("SP", …)` HANGS FOREVER** — "SP" is not a resolvable tab on this build, the promise never resolves. Don't use it. Access SteamUI globals directly (`window.SteamClient`, `Router`, `Navigation`) like the rest of the codebase does.
- **On-screen keyboard:** renders in the **"Steam Big Picture Mode"** root window (class `VirtualKeyboardVisible`), NOT the QAM popup or SharedJSContext. `SteamClient.Input.ModalKeyboardDismissed()` / `StandaloneKeyboardDismissed()` do NOT dismiss it. It IS dismissed by **blurring the focused input in the QuickAccess popup document** (cross-window). Use the QAM popup's document via an element's `ownerDocument`, not the plugin module's `document` (wrong realm).
- The plugin/React renders into the **QuickAccess popup** document, separate from SharedJSContext. `document.activeElement` at module scope is the wrong window.
- Gotcha: after send, ChatTab re-focuses the composer via rAF, which re-summons the keyboard — skip that re-focus when capturing.

**Debugging live SteamUI:** CEF debugger is on the Deck at `http://localhost:8080/json/list` (ssh `steamdeck`). Targets: `SharedJSContext`, `QuickAccess_uid2`, `Steam Big Picture Mode`. Speak CDP `Runtime.evaluate` over a websocket to introspect/test live. Deploy needs `sudo` (password-gated) — only `dist/index.js` is writable as `deck` without sudo; user deploys via `deploy.sh`.
