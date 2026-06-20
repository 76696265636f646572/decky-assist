# decky-assist

AI game assistant plugin for [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) on Steam Deck.

Ask questions about the game you are playing, with optional screenshot context, using any OpenAI-compatible provider (local-first).

## Features

- Tabbed Decky quick access UI with **Chat** and **Settings**
- Current-game context via Steam app title and app ID
- OpenAI-compatible `/v1/chat/completions` and `/v1/models` support
- Backend-proxied provider calls (API keys stay out of the frontend)
- Optional screenshot capture (best effort via `grim` on SteamOS)
- Configurable spoiler behavior: hint, balanced, or direct
- Session-only chat history

## Requirements

- Steam Deck with Decky Loader installed
- An OpenAI-compatible AI server reachable from the Deck (for example Ollama or LM Studio on the local network)
- For screenshots: a configured provider endpoint and `grim` available in Game Mode

## Development

```bash
pnpm install
pnpm run build
pnpm run typecheck
python -m pytest tests/
```

Deploy the built plugin to your Deck (copy `plugin.json`, `package.json`, `LICENSE`, `main.py`, `lib/`, and `dist/index.js`), then restart the plugin loader:

```bash
sudo systemctl restart plugin_loader
```

## Settings

1. Open **Settings** in the plugin panel.
2. Enter your provider **Base URL** (for example `http://192.168.1.10:11434/v1`).
3. Optionally enter an **API Key**.
4. Tap **Fetch Models** and select a model.
5. Tap **Test Connection**.
6. Choose spoiler mode and optional screenshot default.
7. Tap **Save Settings**.

No default provider URL is configured; setup is required before asking questions.

## Manual verification on Steam Deck

1. Install and enable the plugin in Decky.
2. Start a game.
3. Open the Decky menu and launch **Decky Assist**.
4. In **Settings**, configure your local provider and fetch models.
5. Run **Test Connection** and confirm success.
6. In **Chat**, ask a text-only question and verify an answer appears with the current game shown.
7. Enable **Include screenshot** and ask a UI-related question.
8. Confirm screenshot failures show a clear error instead of crashing the plugin.

## Project layout

- `main.py` — Decky Python backend and RPC entry points
- `lib/` — provider client, prompts, screenshot capture, defaults
- `src/` — React/TypeScript frontend
- `tests/` — focused backend unit tests

## License

BSD-3-Clause
