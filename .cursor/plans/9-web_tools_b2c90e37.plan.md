---
name: web tools
overview: Add web search and web fetch tools from the referenced assistant pattern, wire them into this plugin's OpenAI-compatible chat flow, and show live tool activity in the chat UI with a glowing ChatGPT-like search status.
todos:
  - id: add-tool-package
    content: Create the root Python tool package and implement web search/fetch with DuckDuckGo, optional SearXNG, and SSRF safeguards.
    status: completed
  - id: wire-tool-loop
    content: Extend the provider client and main plugin RPC flow to advertise tools, execute requested tool calls, and stream tool status events.
    status: completed
  - id: render-tool-activity
    content: Extend frontend types and chat UI to show collapsible tool calls with a glowing active `Searching {query}` status.
    status: completed
  - id: add-settings
    content: Add web tool settings, defaults, and settings UI controls for enablement and optional SearXNG base URL.
    status: completed
  - id: verify
    content: Add/adjust tests and run typecheck plus Python tests.
    status: completed
  - id: follow-up-ui-timeline
    content: TurnActivity timeline, thought duration labels, tool compact labels, scroll/link fixes, thought collapse on tool and final content.
    status: completed
  - id: follow-up-backend-ssl
    content: verify_ssl for web tools, HTTPSHandler for web_fetch on Deck, stream fallback without duplicate on_chunk.
    status: completed
isProject: false
---

# Web Tool Integration Plan

## Scope

Implement a new root Python package at [`tools/`](tools/) with [`tools/web_search.py`](tools/web_search.py) and [`tools/web_fetch.py`](tools/web_fetch.py), then connect those tools to the existing request path in [`main.py`](main.py) and [`lib/provider_client.py`](lib/provider_client.py). The UI will show tool calls alongside existing reasoning in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx), using a new reusable tool activity component.

Current stream handling is narrow and only supports reasoning/content:

```277:303:src/components/ChatTab.tsx
useEffect(() => {
  const handler = (event: AssistantStreamEvent) => {
    const requestId = activeRequestIdRef.current;
    if (!requestId || event.request_id !== requestId) {
      return;
    }

    setMessages((current) =>
      current.map((message) => {
        if (!message.isStreaming) {
          return message;
        }
        if (event.type === "reasoning") {
          if (!showReasoningRef.current) {
            return message;
          }
          return {
            ...message,
            reasoning: (message.reasoning ?? "") + event.delta,
            reasoningExpanded: true,
          };
        }
        return {
          ...message,
          content: message.content + event.delta,
          reasoningExpanded: false,
        };
      })
    );
  };
```

That event path will be extended rather than replaced.

## Backend Plan

- Create [`tools/__init__.py`](tools/__init__.py), [`tools/base.py`](tools/base.py), [`tools/web_search.py`](tools/web_search.py), and [`tools/web_fetch.py`](tools/web_fetch.py).
- Implement `web_search` with a stdlib HTTP client:
  - Default DuckDuckGo Instant Answer API plus HTML fallback.
  - Optional SearXNG support when a configured SearXNG base URL is present.
  - Arguments: `query`, `num_results`, and optional `gaming_focus`.
  - Tool status label: `Searching for "{query}"` (UI also shows `Searched for "{query}"` when complete).
- Implement `web_fetch` with SSRF protections:
  - Validate URL scheme and resolve host before fetching.
  - Block loopback, private, link-local, multicast, and unspecified addresses.
  - Strip scripts/styles/nav-like content with **regex-based extraction** (`re` + `html.unescape`). Do **not** use `html.parser` / `HTMLParser` — see Post-Implementation Finding below.
  - Arguments: `url` and optional `extract` keyword.
- Extend [`lib/provider_client.py`](lib/provider_client.py) to support OpenAI-compatible tool calls:
  - Include `tools` in chat payloads when enabled.
  - Parse streamed and non-streamed `tool_calls` deltas.
  - Add a bounded tool loop, likely `stream_chat_completion_with_tools(...)`, to call the model, execute requested tools, append `tool` messages, then continue until final content.
  - Keep existing `stream_chat_completion(...)` behavior for providers/models without tool support.
- Update [`main.py`](main.py) to build the tool registry, emit live stream events for `tool_start` and `tool_result`, and fall back cleanly if the provider rejects tools.
- Add settings in [`lib/settings_defaults.py`](lib/settings_defaults.py) for enabling web tools and optional SearXNG base URL.

## Frontend Plan

- Extend [`src/types.ts`](src/types.ts) with `ToolCallStep` and tool stream event variants such as `tool_start`, `tool_result`, and possibly `tool_error`.
- Add a new [`src/components/TurnActivity.tsx`](src/components/TurnActivity.tsx) (replaces the initial `ToolActivityBlock` sketch): interleaved reasoning + tool timeline, collapsible per thought.
- In [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx):
  - Store tool steps on the streaming assistant message.
  - Render tool activity above assistant content and near reasoning.
  - Display active web search as `Searching for "query"` with a soft pulsing/glowing treatment; hide tool result bodies in the panel.
  - Preserve existing final markdown rendering and reasoning collapse behavior.
- Add settings controls in [`src/components/SettingsTab.tsx`](src/components/SettingsTab.tsx): enable web tools, optional SearXNG base URL, and a short help description.

## Flow

```mermaid
sequenceDiagram
  participant ChatTab
  participant MainPy
  participant ProviderClient
  participant ToolRegistry
  participant Web

  ChatTab->>MainPy: ask_assistant(question, requestId)
  MainPy->>ProviderClient: stream_chat_completion_with_tools(..., on_chunk)
  ProviderClient->>MainPy: on_chunk("tool_start", "Searching query")
  MainPy->>ChatTab: assistant_stream tool_start
  ProviderClient->>ToolRegistry: execute web_search or web_fetch
  ToolRegistry->>Web: HTTP request
  Web-->>ToolRegistry: results/content
  ProviderClient->>MainPy: on_chunk("tool_result", summary)
  MainPy->>ChatTab: assistant_stream tool_result
  ProviderClient->>ProviderClient: append tool result and continue model call
  ProviderClient->>MainPy: on_chunk("content", answer delta)
  MainPy->>ChatTab: final streamed answer
```

## Verification

- Add Python tests in [`tests/test_provider.py`](tests/test_provider.py) for tool payload shape, streamed tool-call parsing, and bounded tool loop behavior.
- Add focused tests for `web_search` and `web_fetch` helpers, especially SearXNG URL construction and SSRF blocking.
- Run `npm run typecheck` and `npm test` after implementation.
- **Decky runtime smoke test** (required for backend import changes): after deploy, confirm `plugin_loader` logs show `decky-assist loaded` and **not** `Failed to start Decky Assist!`. On dev machine: `ssh steamdeck "journalctl -u plugin_loader -n 80 --no-pager | rg 'decky-assist|Failed to start'"`.

## Notes

- The referenced zip has DuckDuckGo-based `web_search.py` and SSRF-safe `web_fetch.py`; it does not include SearXNG. Adapt those concepts to this repo’s stdlib-first style.
- Avoid adding backend dependencies unless stdlib parsing is too brittle for the target behavior.
- **Decky plugin Python is sandboxed and incomplete.** Modules that work in local dev (e.g. CPython 3.13 venv) may fail inside Decky’s embedded plugin runtime. Treat “passes pytest locally” as necessary but not sufficient.

## Post-Implementation Finding

### Symptom: Settings stuck loading, send disabled, camera grayed out

These are **frontend symptoms of a backend plugin that never started**. `ChatTab` and `SettingsTab` call `get_settings` via RPC; if [`main.py`](main.py) fails to import, no RPC handlers register and the UI appears broken even though the frontend bundle is fine.

### Root cause (2026-06-21): `html.parser` unavailable in Decky sandbox

Initial [`tools/web_fetch.py`](tools/web_fetch.py) used:

```python
from html.parser import HTMLParser
```

Decky’s plugin loader failed at import time:

```
ModuleNotFoundError: No module named 'html.parser'
  File ".../decky-assist/main.py", line 50, in <module>
    from tools import create_web_tool_registry
  File ".../decky-assist/tools/web_fetch.py", line 11, in <module>
    from html.parser import HTMLParser
```

Because `main.py` imports `tools` at module level, **the entire plugin failed to load** — not just web fetch.

### Fix applied

Replace `html.parser.HTMLParser` with regex-based extraction in [`tools/web_fetch.py`](tools/web_fetch.py):

- Use `re` patterns to strip `script`/`style`/`nav`/etc., convert block tags to newlines, strip remaining tags.
- Use `html.unescape()` for entity decoding (`html` module is available; `html.parser` is not).
- Helper: `_html_to_readable_text(body) -> tuple[str, str]` (title, text).

Safe stdlib modules observed in this plugin context: `urllib`, `json`, `re`, `html` (unescape only), `socket`, `ipaddress`, `asyncio`. **Do not assume** full stdlib parity with system Python.

### Other pitfalls found during rollout

- **Duplicate code appended to module files** (`tools/base.py`, `tools/__init__.py`, `tools/web_search.py`, `tools/web_fetch.py`) caused `SyntaxError: from __future__ imports must occur at the beginning of the file`. Always verify each new file ends cleanly with a single implementation.
- **Eager import in `main.py`**: `from tools import create_web_tool_registry` runs at plugin load even when web tools are disabled in settings. Prefer lazy-importing tool code inside the `web_tools_enabled` branch if future tool modules add heavy or risky dependencies.
- **Deploy must include new packages**: [`deploy.sh`](deploy.sh) rsyncs [`lib/`](lib/) and [`tools/`](tools/). Missing `tools/` on device reproduces import failure.
- **Plugin dir permissions on Deck**: `/home/deck/homebrew/plugins/decky-assist` is root-owned; `tools/` may be user-writable. Full deploy needs sudo; hot-fixing only `tools/` can work without sudo but still requires `plugin_loader` restart/reload.

### Checklist for future backend work

1. No `html.parser`, `html.entities` submodules, or third-party packages unless verified on-device.
2. Import [`main.py`](main.py) under a stubbed `decky` module in tests (smoke test).
3. Deploy and check `journalctl -u plugin_loader` for `decky-assist loaded`.
4. Confirm Settings tab loads and chat send/camera enable when provider is configured.
5. Ensure [`deploy.sh`](deploy.sh) (or equivalent) copies every new backend directory.

## Follow-up Changes (2026-06-21)

### UI: Turn timeline replaces flat tool block

- Removed [`src/components/ToolActivityBlock.tsx`](src/components/ToolActivityBlock.tsx) in favor of [`src/components/TurnActivity.tsx`](src/components/TurnActivity.tsx).
- Added `TurnItem` union (`reasoning` | `tool`) in [`src/types.ts`](src/types.ts) and helpers in [`src/lib/turnItems.ts`](src/lib/turnItems.ts).
- [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) builds an interleaved timeline: reasoning segments and tool steps in order, not one merged reasoning blob.
- Stream handler uses `appendReasoningTurn`, `upsertToolTurn`, `collapseReasoningTurn`, and `toggleReasoningTurn`.

### UI: Thought segments and labels

- Each model reasoning round is a separate collapsible segment (not “Thinking 1 / 2”).
- Labels use duration: **`Thought for 3s`** via [`src/lib/thoughtLabel.ts`](src/lib/thoughtLabel.ts).
- Reasoning items track `startedAt` / `endedAt`; timer ticks live while the latest thought is streaming.
- **Auto-collapse previous thought** when a new segment starts (`appendReasoningTurn`).
- **Collapse all thoughts when a tool runs** (`upsertToolTurn` on new tool insert).
- **Collapse all thoughts when final answer content starts** (`collapseReasoningTurn` on first `content` delta and on turn completion).
- **Cumulative reasoning dedupe**: providers that resend prior reasoning text in later segments are stripped in `appendReasoningTurn`.

### UI: Tool activity appearance

- Compact tool rows for `web_search` and `web_fetch` — no Running/Done badge, no result body in the panel.
- Labels in [`src/lib/toolLabels.ts`](src/lib/toolLabels.ts):
  - Search: `Searching for "query"` → `Searched for "query"` (glow while running).
  - Fetch: `Reading "hostname"` → `Read "hostname"`.
- Backend status labels aligned in [`tools/web_search.py`](tools/web_search.py) and [`tools/web_fetch.py`](tools/web_fetch.py) (hostname only for fetch).

### UI: Scroll and links

- Auto-scroll only when streaming **content** changes (`buildMessageScrollKey` in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx)); toggling thoughts/activity no longer jumps to bottom.
- Instant scroll while `busy`, smooth scroll when idle; scroll via message viewport ref.
- Markdown links open in Steam’s external browser via [`src/lib/openExternalUrl.ts`](src/lib/openExternalUrl.ts) + `Navigation.NavigateToExternalWeb` from `@decky/ui` ([`src/components/MarkdownMessage.tsx`](src/components/MarkdownMessage.tsx)).

### Backend: SSL and HTTP on Deck

- **`verify_ssl` setting now applies to web tools**, not only LiteLLM ([`tools/http.py`](tools/http.py), [`tools/__init__.py`](tools/__init__.py), [`main.py`](main.py)).
- `create_web_tool_registry(..., verify_ssl=...)` passes flag into `WebSearchTool` / `WebFetchTool`.
- Settings fallback: if `main.py` is stale, registry reads `verify_ssl` from `/home/deck/homebrew/settings/decky-assist/settings.json`.
- **`web_fetch` SSL on Deck**: do not pass `context=` to `OpenerDirector.open()` — use `HTTPSHandler` via `build_url_opener()` (Deck plugin Python raises `TypeError` otherwise).

### Backend: DuckDuckGo and provider behavior

- DuckDuckGo from Deck requires **browser User-Agent** and **POST** to `html.duckduckgo.com/html/` (GET returns bot/202 with empty useful body); lite fallback as last resort.
- Stream failure fallback (`chat_completion_with_tools`) must **not** pass `on_chunk` — re-emitting tool/reasoning events duplicated the timeline.
- Tool loop cap (`max_tool_rounds=4`): some models (e.g. `GPT-OSS:20B`) may loop tools without answering; on cap, prefer returning partial content if any (see [`lib/provider_client.py`](lib/provider_client.py)).
- **`verify_ssl: false`** fixes LiteLLM self-signed certs; web tools previously still verified strictly → `URLError: CERTIFICATE_VERIFY_FAILED` in tool output until wired.

### Deck deployment notes

- Writable without sudo: `tools/`, `lib/`.
- Root-owned on device: `main.py`, `dist/index.js` — full UI/backend fixes need `sudo cp` + `sudo systemctl restart plugin_loader`.
- Stale files seen on Deck (not in repo): `tools/http_utils.py`, `tools/game_guide.py` — safe to ignore if not imported; current code uses [`tools/http.py`](tools/http.py).
- Smoke test web tools on Deck: `python3 -c "from tools import create_web_tool_registry; ..."` from plugin dir with `verify_ssl=False` if using local HTTPS SearXNG.

### Updated file map (beyond original plan)

| Area | Files |
|------|--------|
| Tool HTTP/SSL | [`tools/http.py`](tools/http.py) |
| Turn timeline | [`src/lib/turnItems.ts`](src/lib/turnItems.ts), [`src/components/TurnActivity.tsx`](src/components/TurnActivity.tsx) |
| Thought labels | [`src/lib/thoughtLabel.ts`](src/lib/thoughtLabel.ts) |
| Tool labels | [`src/lib/toolLabels.ts`](src/lib/toolLabels.ts) |
| External links | [`src/lib/openExternalUrl.ts`](src/lib/openExternalUrl.ts) |
| Markdown | [`src/components/MarkdownMessage.tsx`](src/components/MarkdownMessage.tsx) |

### Verification additions

- Python: `verify_ssl` helper, web search POST fallback, SSRF, tool loop parsing (36 tests in [`tests/test_provider.py`](tests/test_provider.py)).
- Deck: `WebSearchTool().execute(...)` returns DuckDuckGo results; `web_fetch` to `https://example.com` after `HTTPSHandler` fix.
- UI: multi-thought turn with tool steps; no duplicate thoughts after stream fallback; link click opens external browser; thought collapse on tool/content; scroll stable when expanding thoughts after completion.