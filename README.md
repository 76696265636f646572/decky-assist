# decky-assist

AI game assistant plugin for [Decky Loader](https://github.com/SteamDeckHomebrew/decky-loader) on Steam Deck.

Ask questions about the game you are playing, with optional screenshot context, using any OpenAI-compatible provider (local-first).

## Features

- Tabbed Decky quick access UI with **Chat** and **Settings**
- Current-game context via Steam app title and app ID
- OpenAI-compatible `/v1/chat/completions` and `/v1/models` support
- Backend-proxied provider calls (API keys stay out of the frontend)
- Optional screenshot capture (best effort via `grim` on SteamOS)
- Optional offline voice input: dictate questions, transcribed on-device with sherpa-onnx (Whisper)
- Configurable spoiler behavior: hint, balanced, or direct
- Session-only chat history

## Requirements

- Steam Deck with Decky Loader installed
- An OpenAI-compatible AI server reachable from the Deck (for example Ollama or LM Studio on the local network)
- For screenshots: a configured provider endpoint and `grim` available in Game Mode
- For voice input: a microphone capture tool (`parecord` from pulseaudio-utils or `arecord` from alsa-utils), the vendored `sherpa-onnx` Python package in `py_modules/`, and a Whisper model on the device (see **Voice input**)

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

## Voice input

Voice input is off by default and fully offline — captured audio is transcribed
on-device and is never sent to the AI provider. Only the resulting text is sent,
and only after you submit it.

1. Enable **Voice input** in Settings.
2. Pick a speech model from the dropdown and tap **Download model**.
   Models are [sherpa-onnx Whisper](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)
   archives (tiny/base, English or multilingual), stored on-device and reused on
   future launches. Previously downloaded Vosk models are ignored — re-download
   after upgrading.
3. Vendor `sherpa-onnx` for Decky's embedded CPython 3.11 before deploying
   (`pnpm vendor:py` — copies wheels into `py_modules/`, which `main.py` adds
   to `sys.path`). Ensure `parecord` (or `arecord`) is installed.
4. In **Chat**, tap the microphone button to start recording, speak, then tap
   again to stop. The transcript is appended to the composer for review before
   sending.

> Note: as with other Game Mode microphone tooling on SteamOS, capture is most
> reliable while a game is running. Verify on real hardware.

## Manual verification on Steam Deck

1. Install and enable the plugin in Decky.
2. Start a game.
3. Open the Decky menu and launch **Decky Assist**.
4. In **Settings**, configure your local provider and fetch models.
5. Run **Test Connection** and confirm success.
6. In **Chat**, ask a text-only question and verify an answer appears with the current game shown.
7. Enable **Include screenshot** and ask a UI-related question.
8. Confirm screenshot failures show a clear error instead of crashing the plugin.
9. (Optional) Enable **Voice input**, pick a language and tap **Download model**,
   then tap the microphone in Chat, speak a question, and confirm the transcript
   appears in the composer. Confirm a missing model or microphone shows a clear
   error.

## Project layout

- `main.py` — Decky Python backend and RPC entry points
- `lib/` — provider client, prompts, screenshot capture, voice STT, defaults
- `src/` — React/TypeScript frontend
- `tests/` — focused backend unit tests

## License

BSD-3-Clause
