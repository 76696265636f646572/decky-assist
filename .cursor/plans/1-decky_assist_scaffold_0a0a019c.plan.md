---
name: Decky Assist Scaffold
overview: Decky Loader plugin `decky-assist` for current-game AI help via OpenAI-compatible providers, with Assist chat in the QAM sidebar, Settings in the Decky plugin panel, optional screenshots, markdown answers, and a strict Steam Deck deploy verification flow.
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
  - id: markdown-rendering
    content: Render assistant replies as Markdown in Chat (react-markdown + remark-gfm).
    status: completed
  - id: deploy-verification
    content: Always verify `dist/index.js` size and markdown markers after Steam Deck deploys.
    status: completed
isProject: false
---

# decky-assist MVP Plan

## Confirmed Direction

- Plugin identity: `decky-assist` (workspace folder may be `decky-ai-assist`).
- **Assist** chat lives in its own Quick Access Menu sidebar tab (via Decky `__TABS_HOOK_INSTANCE`).
- **Settings** stay in the Decky plugin panel (Decky → Decky Assist).
- Primary flow: ask a current-game question using Steam app title and app ID, with optional screenshot context.
- Provider approach: Python backend proxy calls an OpenAI-compatible `/v1/chat/completions` endpoint.
- Defaults: no default provider URL; user must configure provider/model first.
- Screenshot toggle enabled when a provider base URL is set; uses the same selected model for text and vision.
- Assistant replies render as **Markdown**; user messages stay plain text.

## Proposed Architecture

```mermaid
flowchart LR
  user[User] --> qamTab[Assist QAM Tab]
  user --> deckyPanel[Decky Plugin Panel]
  qamTab --> chatTab[ChatTab]
  deckyPanel --> settingsTab[SettingsTab]
  chatTab --> markdown[MarkdownMessage]
  chatTab --> frontendApi[src/api.ts]
  settingsTab --> frontendApi
  frontendApi --> backend[main.py Backend]
  backend --> gameContext[Game Detection]
  backend --> screenshot[Gamescope Screenshot]
  backend --> provider[OpenAI Compatible Provider]
  provider --> backend
  markdown --> chatTab
```

## Scaffold And Project Files

- Decky-template-style project: [`package.json`](package.json), [`plugin.json`](plugin.json), [`main.py`](main.py), [`src/index.tsx`](src/index.tsx), [`rollup.config.js`](rollup.config.js), [`README.md`](README.md), [`LICENSE`](LICENSE).
- Frontend under [`src/`](src/): plugin entry, Assist tab registration, Chat, Settings, typed API wrappers, game context hooks.
- Backend helpers under [`lib/`](lib/): provider client, prompts, screenshot capture, game detection, settings defaults.

## Backend Responsibilities

- Settings: base URL, API key, model, screenshot default, spoiler mode, `verify_ssl`.
- RPC: get/save settings, fetch models, test connection, ask assistant, get running game, capture screenshot.
- OpenAI-compatible URLs via `build_api_url()` (accepts base URLs with or without trailing `/v1`).
- Screenshot capture: Gamescope `GAMESCOPECTRL_REQUEST_SCREENSHOT` via `xprop`, then read `/tmp/gamescope.png`; fallback to `grim` if installed.
- Game detection: `SteamClient` → `Router.MainRunningApp` / `RunningApps` → process scan (`reaper SteamLaunch AppId=`).
- System prompt includes spoiler mode and asks the model to reply in Markdown when helpful.

## Frontend Responsibilities

- **Chat** (`src/components/ChatTab.tsx`): question input, game/model display, screenshot toggle, session history, pre-flight validation (URL + model).
- **Settings** (`src/components/SettingsTab.tsx`): provider config, fetch models, auto-save on model selection, test connection.
- **Markdown** (`src/components/MarkdownMessage.tsx`): assistant message rendering with `react-markdown` + `remark-gfm` (bold, lists, code, links, headings).

## Markdown Rendering

- Dependency: `react-markdown` + `remark-gfm` (bundled into `dist/index.js`, not externalized).
- Only **assistant** messages use `MarkdownMessage`; user messages use `whiteSpace: pre-wrap`.
- Styled for Steam Deck dark UI (inline code, code blocks, blockquotes, links).
- System prompt line: *"Format replies in Markdown when it improves clarity (lists, emphasis, short headings)."*

### Markdown deploy pitfall (fixed)

A partial deploy left a **stale 23 KB** `dist/index.js` on the Deck while the local build was **~625 KB** with markdown bundled. Symptoms: literal `**Graphics**` in chat instead of bold.

**Always verify after deploy:**

```bash
# Local build
pnpm run build
wc -c dist/index.js
# Expect ~600000+ bytes once react-markdown is included

# On Steam Deck (ssh steamdeck)
wc -c /home/deck/homebrew/plugins/decky-assist/dist/index.js
rg -c "MarkdownMessage|remarkGfm|fontWeight: 600" /home/deck/homebrew/plugins/decky-assist/dist/index.js
# Expect size match (within a few KB) and count >= 3
```

If sizes differ, the frontend was not updated. Do **not** rely on rsync to staging alone — copy `index.js` directly into `dist/`.

## Steam Deck Force Deploy (canonical)

Use this sequence after every frontend change:

```bash
pnpm run build

rsync -avz dist/index.js main.py plugin.json package.json LICENSE \
  steamdeck:~/decky-assist-deploy/
rsync -avz lib/ steamdeck:~/decky-assist-deploy/lib/

ssh steamdeck 'set -e
PLUGIN=/home/deck/homebrew/plugins/decky-assist
STAGING=/home/deck/decky-assist-deploy
echo deck | sudo -S rm -rf "$PLUGIN/dist"
echo deck | sudo -S mkdir -p "$PLUGIN/dist" "$PLUGIN/lib"
echo deck | sudo -S cp "$STAGING/index.js" "$PLUGIN/dist/index.js"
echo deck | sudo -S cp "$STAGING/main.py" "$STAGING/plugin.json" "$STAGING/package.json" "$STAGING/LICENSE" "$PLUGIN/"
echo deck | sudo -S cp -r "$STAGING/lib/." "$PLUGIN/lib/"
echo deck | sudo -S chown -R deck:deck "$PLUGIN"
wc -c "$PLUGIN/dist/index.js"
rg -c "MarkdownMessage|remarkGfm" "$PLUGIN/dist/index.js" || true
echo deck | sudo -S systemctl restart plugin_loader
'
```

After deploy: close and reopen the QAM so Steam reloads the plugin frontend. Old session messages do not re-render; ask a **new** question to verify Markdown.

## Verification Scope

- Backend: `pytest tests/` (provider URLs, prompts, screenshot helpers, game detection).
- Frontend: `pnpm run typecheck` and `pnpm run build`.
- Steam Deck manual checks:
  1. Configure provider, fetch models, select model (auto-saved), test connection.
  2. Open **Assist** tab — game title/app ID visible while playing.
  3. Ask text-only question; answer renders with Markdown (**bold**, lists).
  4. Enable screenshot; ask UI question; confirm Gamescope capture works.
  5. Confirm `dist/index.js` size on Deck matches local build.

## Implementation Order

1. Scaffold the Decky plugin template structure and metadata.
2. Add backend settings, provider client, model fetching, and test connection.
3. Add Assist QAM tab + Settings plugin panel.
4. Add current-game context, Gamescope screenshot capture, and ask flow.
5. Add Markdown rendering for assistant replies.
6. Add focused tests/build checks, deploy verification steps, and README notes.
