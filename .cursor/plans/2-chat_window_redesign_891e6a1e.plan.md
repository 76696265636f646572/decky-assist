---
name: chat window redesign
overview: "Redesign the Decky Assist chat into a Steam Deck Friends-style conversation view with bottom composer, screenshot icon toggle, auto-scroll, and the selected extra states: typing indicator, clearer send/error handling, and an empty state."
todos:
  - id: refactor-chat-layout
    content: Refactor ChatTab into a single chat shell with top game context, scrollable messages, and bottom composer.
    status: completed
  - id: bubble-styling
    content: Add Steam Deck Friends-style left/right chat bubbles while preserving markdown rendering.
    status: completed
  - id: screenshot-icon-toggle
    content: Replace the screenshot ToggleField row with a compact accessible icon toggle.
    status: completed
  - id: scroll-and-states
    content: Add auto-scroll, typing indicator, empty state, and clearer busy/error handling.
    status: completed
  - id: verify
    content: Check lints and run typecheck if practical after implementation.
    status: completed
isProject: false
---

# Chat Window Redesign Plan

## Scope

- Update [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx) as the main implementation file.
- Keep the existing backend contract intact: `askAssistant(question, includeScreenshot, game)` and settings validation stay unchanged.
- Reuse [`src/components/MarkdownMessage.tsx`](src/components/MarkdownMessage.tsx) for assistant replies; adjust only if bubble spacing needs a small polish pass.

## UX Direction

Create a single chat-window layout inspired by Steam Deck Friends chat:

- Compact top context strip for the current game.
- Scrollable message area in the middle.
- Composer pinned visually to the bottom of the chat window.
- Right-aligned user bubbles and left-aligned assistant bubbles with dark translucent surfaces, soft radius, subtle borders, and readable spacing.
- Screenshot becomes a compact camera/icon toggle next to the input instead of a full `ToggleField` row.
- Model display is removed from the chat UI, while model validation remains in `onAsk` so setup errors still surface clearly.

```mermaid
flowchart TD
  ChatTab[ChatTab] --> GameStrip[Current Game Strip]
  ChatTab --> MessageViewport[Scrollable Message Viewport]
  ChatTab --> BottomComposer[Bottom Composer]
  BottomComposer --> ScreenshotIcon[Camera Toggle]
  BottomComposer --> QuestionInput[Question Input]
  BottomComposer --> SendButton[Send Button]
  MessageViewport --> AutoScroll[Auto Scroll Anchor]
```

## Implementation Steps

1. Refactor chat state and imports in [`src/components/ChatTab.tsx`](src/components/ChatTab.tsx):
   - Remove `selectedModel` state and the rendered `Model:` row.
   - Add `useRef` for the scroll container/end anchor.
   - Add icon imports from `react-icons/fa`, likely `FaCamera`, `FaCameraRetro`, or `FaImage` plus a send icon if it fits the UI.

2. Replace the current stacked `PanelSection` ask/history layout with a chat shell:
   - Header strip: game title and optional Steam app ID.
   - Message viewport: empty state when there are no messages, bubbles when messages exist.
   - Bottom composer: text field, screenshot icon toggle, and send button grouped together.

3. Implement Steam Friends-style bubbles:
   - User messages align right with a blue-tinted Deck-style bubble.
   - Assistant messages align left with a dark neutral bubble.
   - Show a small sender label (`You` / `Assist`) and screenshot marker only when relevant.
   - Preserve markdown rendering inside assistant bubbles and `whiteSpace: "pre-wrap"` for user bubbles.

4. Add auto-scroll behavior:
   - Use an effect keyed on `messages.length` and `busy`.
   - Scroll the message viewport or bottom anchor after new user/assistant messages and while the typing state appears.

5. Add the selected extra UX improvements:
   - Typing state: show a small assistant bubble such as `Assist is thinking...` while `busy` is true.
   - Send/error states: keep the button disabled while busy, keep the current toast errors, and avoid losing context by restoring/removing the optimistic user message only when the request fails.
   - Empty state: show a friendly prompt before the first message, including the current game title and a hint that screenshots can be toggled from the camera icon.

6. Verify locally:
   - Run TypeScript/lint diagnostics for changed files via `ReadLints`.
   - If available and reasonable, run `pnpm run typecheck` after implementation.

## Notes

- The optional improvements selected for this pass are `typing_state`, `send_states`, and `empty_state`.
- The other suggested improvements will remain out of scope unless you want them added later.