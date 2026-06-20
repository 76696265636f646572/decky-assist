import { TextField } from "@decky/ui";
import { toaster } from "@decky/api";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FaCamera, FaImage, FaPaperPlane } from "react-icons/fa";
import { askAssistant, getSettings } from "../api";
import { useGameContext } from "../hooks/useGameContext";
import { useSettingsVersion } from "../hooks/useSettingsVersion";
import { MarkdownMessage } from "./MarkdownMessage";
import type { ChatMessage, PluginSettings } from "../types";

const chatShell: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  minHeight: "420px",
  height: "100%",
};

const gameStrip: CSSProperties = {
  flexShrink: 0,
  padding: "10px 14px",
  borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
  background: "rgba(0, 0, 0, 0.15)",
};

const messageViewport: CSSProperties = {
  flex: 1,
  overflowY: "auto",
  padding: "12px 10px",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
};

const composerRow: CSSProperties = {
  flexShrink: 0,
  display: "flex",
  alignItems: "flex-end",
  gap: "8px",
  padding: "10px 12px",
  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
  background: "rgba(0, 0, 0, 0.2)",
};

const iconButtonBase: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "40px",
  height: "40px",
  flexShrink: 0,
  border: "1px solid rgba(255, 255, 255, 0.12)",
  borderRadius: "8px",
  background: "rgba(255, 255, 255, 0.06)",
  color: "inherit",
  cursor: "pointer",
  padding: 0,
};

const bubbleRow = (isUser: boolean): CSSProperties => ({
  display: "flex",
  flexDirection: "column",
  alignItems: isUser ? "flex-end" : "flex-start",
  maxWidth: "88%",
  alignSelf: isUser ? "flex-end" : "flex-start",
});

const bubbleLabel: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "5px",
  fontSize: "0.72em",
  opacity: 0.65,
  marginBottom: "4px",
  paddingLeft: "4px",
  paddingRight: "4px",
};

const bubbleBody = (isUser: boolean): CSSProperties => ({
  padding: "10px 14px",
  borderRadius: isUser ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
  background: isUser
    ? "rgba(26, 159, 255, 0.28)"
    : "rgba(38, 42, 50, 0.92)",
  border: `1px solid ${isUser ? "rgba(26, 159, 255, 0.35)" : "rgba(255, 255, 255, 0.1)"}`,
  lineHeight: 1.45,
  wordBreak: "break-word",
});

const emptyState: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  padding: "24px 20px",
  opacity: 0.75,
  gap: "8px",
};

const typingDots: CSSProperties = {
  display: "inline-flex",
  gap: "4px",
  marginLeft: "6px",
  verticalAlign: "middle",
};

interface ChatBubbleProps {
  message: ChatMessage;
}

function ChatBubble({ message }: ChatBubbleProps) {
  const isUser = message.role === "user";
  const showScreenshotIcon = isUser && Boolean(message.usedScreenshot);
  return (
    <div style={bubbleRow(isUser)}>
      <div style={bubbleLabel}>
        <span>{isUser ? "You" : "Assist"}</span>
        {showScreenshotIcon ? (
          <FaImage size={11} aria-label="Screenshot included" title="Screenshot included" />
        ) : null}
      </div>
      <div style={bubbleBody(isUser)}>
        {isUser ? (
          <div style={{ whiteSpace: "pre-wrap" }}>{message.content}</div>
        ) : (
          <MarkdownMessage content={message.content} />
        )}
      </div>
    </div>
  );
}

function TypingBubble() {
  return (
    <div style={bubbleRow(false)}>
      <div style={bubbleLabel}>Assist</div>
      <div style={{ ...bubbleBody(false), opacity: 0.85 }}>
        Thinking
        <span style={typingDots} aria-hidden="true">
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </span>
      </div>
    </div>
  );
}

export function ChatTab() {
  const game = useGameContext();
  const settingsVersion = useSettingsVersion();
  const [question, setQuestion] = useState("");
  const [includeScreenshot, setIncludeScreenshot] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [screenshotEnabled, setScreenshotEnabled] = useState(false);
  const [screenshotOnFollowup, setScreenshotOnFollowup] = useState(false);
  const [litellmTrackingEnabled, setLitellmTrackingEnabled] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const conversationIdRef = useRef(crypto.randomUUID());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings: PluginSettings = await getSettings();
        if (cancelled) {
          return;
        }
        const enabled = Boolean(settings.base_url.trim());
        setScreenshotEnabled(enabled);
        setIncludeScreenshot(enabled && settings.screenshot_default);
        setScreenshotOnFollowup(settings.screenshot_on_followup);
        setLitellmTrackingEnabled(settings.litellm_conversation_tracking);
      } catch {
        if (!cancelled) {
          setScreenshotEnabled(false);
          setIncludeScreenshot(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsVersion]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, busy]);

  const onAsk = async () => {
    if (!question.trim()) {
      toaster.toast({
        title: "Missing question",
        body: "Type a question before asking.",
      });
      return;
    }

    const settings = await getSettings();
    if (!settings.base_url.trim()) {
      toaster.toast({
        title: "Provider not configured",
        body: "Set a base URL in Decky Assist Settings.",
      });
      return;
    }
    if (!settings.model.trim()) {
      toaster.toast({
        title: "No model selected",
        body: "Fetch models in Settings, pick one, then try again.",
      });
      return;
    }

    const priorHistory = messages.map(({ role, content }) => ({ role, content }));
    const sendScreenshot = includeScreenshot;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: question.trim(),
      usedScreenshot: sendScreenshot,
    };

    setMessages((current) => [...current, userMessage]);
    setBusy(true);

    try {
      const result = await askAssistant(
        question.trim(),
        sendScreenshot,
        game,
        litellmTrackingEnabled ? conversationIdRef.current : null,
        priorHistory
      );
      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: result.answer,
      };
      setMessages((current) => [
        ...current.map((message) =>
          message.id === userMessage.id
            ? { ...message, usedScreenshot: result.used_screenshot }
            : message
        ),
        assistantMessage,
      ]);
      setQuestion("");
      setIncludeScreenshot(screenshotOnFollowup);
    } catch (error) {
      toaster.toast({
        title: "Ask failed",
        body: String(error),
      });
      setMessages((current) => current.slice(0, -1));
    } finally {
      setBusy(false);
    }
  };

  const canSend = Boolean(question.trim()) && !busy;

  return (
    <div style={chatShell}>
      <div style={gameStrip}>
        <strong>{game.title}</strong>
        {game.app_id ? (
          <div style={{ fontSize: "0.85em", opacity: 0.7, marginTop: "2px" }}>
            Steam app ID: {game.app_id}
          </div>
        ) : null}
      </div>

      <div style={messageViewport}>
        {messages.length === 0 && !busy ? (
          <div style={emptyState}>
            <div style={{ fontSize: "1.05em", fontWeight: 600 }}>Ask about {game.title}</div>
            <div style={{ fontSize: "0.9em", maxWidth: "280px" }}>
              Type a question below to get help with your current game. Tap the camera icon to
              include a screenshot.
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <ChatBubble key={message.id} message={message} />
            ))}
            {busy ? <TypingBubble /> : null}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div style={composerRow}>
        <button
          type="button"
          aria-label={
            !screenshotEnabled
              ? "Configure a provider in Settings to enable screenshots"
              : includeScreenshot
                ? "Screenshot included — tap to disable"
                : "Include screenshot — tap to enable"
          }
          aria-pressed={includeScreenshot}
          disabled={!screenshotEnabled || busy}
          title={
            !screenshotEnabled
              ? "Configure a provider in Settings to enable screenshots"
              : includeScreenshot
                ? "Screenshot on"
                : "Screenshot off"
          }
          onClick={() => setIncludeScreenshot((current) => !current)}
          style={{
            ...iconButtonBase,
            opacity: !screenshotEnabled || busy ? 0.4 : 1,
            cursor: !screenshotEnabled || busy ? "not-allowed" : "pointer",
            background: includeScreenshot
              ? "rgba(26, 159, 255, 0.35)"
              : iconButtonBase.background,
            borderColor: includeScreenshot
              ? "rgba(26, 159, 255, 0.5)"
              : "rgba(255, 255, 255, 0.12)",
          }}
        >
          <FaCamera size={18} />
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <TextField
            label=""
            description=""
            value={question}
            disabled={busy}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </div>

        <button
          type="button"
          aria-label={busy ? "Sending" : "Send message"}
          disabled={!canSend}
          title={busy ? "Thinking..." : "Send"}
          onClick={onAsk}
          style={{
            ...iconButtonBase,
            opacity: canSend ? 1 : 0.4,
            cursor: canSend ? "pointer" : "not-allowed",
            background: canSend
              ? "rgba(26, 159, 255, 0.35)"
              : iconButtonBase.background,
            borderColor: canSend
              ? "rgba(26, 159, 255, 0.5)"
              : "rgba(255, 255, 255, 0.12)",
          }}
        >
          <FaPaperPlane size={16} />
        </button>
      </div>
    </div>
  );
}
