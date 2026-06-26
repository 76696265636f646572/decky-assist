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
- Voice auto-stop when you finish speaking (adaptive silence detection on captured audio)
- Optional **continue voice after send** for hands-free follow-up questions
- Configurable spoiler behavior: hint, balanced, or direct
- Session-only chat history with optional inactivity expiry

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
pnpm test
```

Deploy to a configured Steam Deck host (default SSH host `steamdeck`):

```bash
./deploy.sh
```

This builds the frontend, vendors Python deps if needed, rsyncs to the Deck, and restarts `plugin_loader`.

Manual install: copy `plugin.json`, `package.json`, `LICENSE`, `main.py`, `lib/`, `py_modules/`, and `dist/index.js` into the plugin directory, then:

```bash
sudo systemctl restart plugin_loader
```

## Settings

1. Open **Settings** in the plugin panel.
2. Enter your provider **Base URL** (for example `http://192.168.1.10:11434/v1`).
3. Optionally enter an **API Key**.
4. Tap **Fetch Models** and select a model.
5. Tap **Test Connection**.
6. Adjust assistant behavior (spoiler mode, screenshots, chat expiry, and so on).
7. Tap **Save Settings** at the bottom of the page.

No default provider URL is configured; setup is required before asking questions.

## Voice input

Voice input is off by default and fully offline — captured audio is transcribed
on-device and is never sent to the AI provider. Only the resulting text is sent,
and only after you submit it (voice messages auto-send after transcription).

### Setup

1. Enable **Enable voice input** in Settings → **Voice Input**.
2. Pick a **Speech model** and tap **Download model**.
   Models are [sherpa-onnx Whisper](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models)
   archives (tiny/base, English or multilingual), stored on-device and reused on
   future launches. Previously downloaded Vosk models are ignored — re-download
   after upgrading.
3. Vendor `sherpa-onnx` for Decky's embedded CPython 3.11 before deploying
   (`pnpm vendor:py` — copies wheels into `py_modules/`, which `main.py` adds
   to `sys.path`). Ensure `parecord` (or `arecord`) is installed.

Additional voice settings appear once voice input is enabled:

- **Continue voice after send** — after a dictated message is sent and the assistant replies, listening starts again automatically for your next question.
- **Follow-up listen timeout** (when continue is enabled) — stop listening when no speech is heard within this many seconds (3–30 s, default 10 s). Recordings are capped at 30 s; longer captures may fail transcription.

### Using voice in Chat

1. Tap the microphone button to start recording.
2. Speak your question. Recording auto-stops after a short pause when you finish speaking.
3. The transcript is sent automatically. Review the assistant reply, or keep talking if **continue voice after send** is on.

Tap the microphone again to stop manually at any time.

> Note: as with other Game Mode microphone tooling on SteamOS, capture is most
> reliable while a game is running. In Steam Settings, confirm your microphone
> is enabled under Voice if capture fails.

## Manual verification on Steam Deck

1. Install and enable the plugin in Decky.
2. Start a game.
3. Open the Decky menu and launch **Decky Assist**.
4. In **Settings**, configure your local provider and fetch models.
5. Run **Test Connection** and confirm success.
6. In **Chat**, ask a text-only question and verify an answer appears with the current game shown.
7. Enable **Include screenshot** and ask a UI-related question.
8. Confirm screenshot failures show a clear error instead of crashing the plugin.
9. (Optional) Enable **Voice input**, download a speech model, then dictate a question in Chat. Confirm the transcript is sent and the assistant replies.
10. (Optional) Enable **Continue voice after send**, set a follow-up listen timeout, and confirm listening restarts after the reply. Stay silent to confirm listening stops without an error when the timeout elapses.

## Project layout

- `main.py` — Decky Python backend and RPC entry points (must stay at the plugin root; Decky loads it from there)
- `backend/lib/` — provider client, prompts, screenshot capture, voice STT/VAD, defaults
- `backend/tools/` — model-callable assistant tools (web search/fetch, library, launch)
- `frontend/` — React/TypeScript frontend (Rollup entry: `frontend/index.tsx`)
- `tests/` — focused backend unit tests

## License

BSD-3-Clause
