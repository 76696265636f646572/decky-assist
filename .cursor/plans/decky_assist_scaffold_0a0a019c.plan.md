---
name: Decky Assist Scaffold
overview: Create a new Decky Loader plugin named `decky-assist` from a clean template-style scaffold. The MVP will provide a tabbed Decky UI for current-game AI help, with OpenAI-compatible provider settings, backend-proxied requests, optional screenshots, and focused verification.
todos:
  - id: scaffold-template
    content: Scaffold Decky plugin files and metadata for `decky-assist`.
    status: completed
  - id: backend-provider
    content: Implement backend settings, provider calls, model fetching, and test connection.
    status: completed
  - id: frontend-tabs
    content: Build Chat and Settings tabs with typed backend RPC wrappers.
    status: completed
  - id: game-and-screenshot
    content: Add current-game context and configurable screenshot support.
    status: completed
  - id: verification
    content: Add focused tests/build checks and Steam Deck manual verification docs.
    status: completed
isProject: false
---

# decky-assist MVP Plan

## Confirmed Direction

- Workspace: `/home/sander/projects/decky-ai-assist` is empty, so scaffold from scratch.
- Plugin identity: use `decky-assist` as the plugin/package identifier, even though the containing folder is currently `decky-ai-assist`.
- UX: manual Decky quick access panel with separate Chat and Settings tabs.
- Primary flow: ask a current-game question using Steam app title and app ID, with optional screenshot context.
- Provider approach: Python backend proxy calls an OpenAI-compatible `/v1/chat/completions` endpoint.
- Defaults: no default provider URL; user must configure provider/model first.

## Proposed Architecture

```mermaid
flowchart LR
  user[User] --> deckyPanel[Decky Panel]
  deckyPanel --> chatTab[Chat Tab]
  deckyPanel --> settingsTab[Settings Tab]
  chatTab --> frontendApi[src/api.ts]
  settingsTab --> frontendApi
  frontendApi --> backend[main.py Backend]
  backend --> gameContext[Current Game Title And AppID]
  backend --> screenshot[Best Effort Screenshot]
  backend --> provider[OpenAI Compatible Provider]
  provider --> backend
  backend --> chatTab
```

## Scaffold And Project Files

- Create Decky-template-style project files: [`package.json`](package.json), [`plugin.json`](plugin.json), [`main.py`](main.py), [`src/index.tsx`](src/index.tsx), [`README.md`](README.md), [`LICENSE`](LICENSE), and build config matching the current Decky plugin template.
- Keep frontend code organized under [`src/`](src/): plugin entry, tab layout, settings form, chat state, typed backend API wrappers, and shared types.
- Keep backend logic in [`main.py`](main.py) for the MVP, with small helper modules only if the file becomes hard to follow.

## Backend Responsibilities

- Store settings using Decky-compatible settings storage: base URL, API key, selected model, optional vision model/capability state, screenshot default, and spoiler mode.
- Expose RPC methods for the frontend:
  - get/save settings
  - test connection
  - fetch models from `/v1/models`
  - ask assistant
  - get current game title/app ID
  - capture screenshot when requested and supported
- Send LLM requests through `/v1/chat/completions`, including text-only messages or OpenAI-style multimodal content when screenshots are enabled.
- Implement best-effort SteamOS/Game Mode screenshot capture with graceful errors if capture is unavailable.
- Build the system prompt around gaming assistance, current-game context, and the selected spoiler mode.

## Frontend Responsibilities

- Chat tab: question input, current game display, per-request screenshot toggle, session-only chat history, loading/error states, and answer rendering.
- Settings tab: provider URL, API key, model selection fetched from `/v1/models`, screenshot default, vision capability behavior, spoiler mode, and Test Connection button.
- Disable or explain screenshot controls when no vision-capable model/capability is configured.
- Keep chat history in memory only for the active plugin session.

## Verification Scope

- Add focused backend tests for provider request construction, settings serialization, spoiler prompt behavior, and error handling around provider/screenshot failures.
- Add frontend build/type checks for the Decky UI scaffold and API types.
- Include manual Steam Deck verification steps in [`README.md`](README.md): configure local provider, fetch models, test connection, ask text-only question, enable screenshot, ask vision question while a game is running.

## Implementation Order

1. Scaffold the Decky plugin template structure and metadata.
2. Add backend settings, provider client, model fetching, and test connection.
3. Add frontend tabs, settings form, and session-only chat state.
4. Add current-game context and ask flow.
5. Add configurable screenshot capture and multimodal request support.
6. Add focused tests/build checks and README verification notes.