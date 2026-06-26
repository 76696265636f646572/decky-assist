import { addEventListener, removeEventListener, toaster } from "@decky/api";
import { TextField } from "@decky/ui";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEventHandler,
} from "react";
import { FaCamera, FaImage, FaMicrophone, FaPaperPlane } from "react-icons/fa";
import { ListeningVisualizer } from "./ListeningVisualizer";
import {
  ASSISTANT_STREAM_EVENT,
  askAssistant,
  captureScreenshot,
  getSettings,
  getVoiceRecordingStatus,
  startVoiceRecording,
  stopVoiceRecording,
  VOICE_RECORDING_LEVEL_EVENT,
} from "../api";
import { useGameContext } from "../hooks/useGameContext";
import { useSettingsVersion } from "../hooks/useSettingsVersion";
import { MarkdownMessage } from "./MarkdownMessage";
import { ReasoningBlock } from "./ReasoningBlock";
import { TurnActivity } from "./TurnActivity";
import { getGameIconUrl } from "../lib/getGameIconUrl";
import { resolveGameContext } from "../lib/resolveGameContext";
import { listLibraryGames } from "../lib/listLibraryGames";
import { takeCleanScreenshot } from "../lib/cleanScreenshot";
import { appIdFromLaunchTool, handleLaunchRequest } from "../lib/launchSteamGame";
import { MicLevelMonitor } from "../lib/micLevelMonitor";
import {
  appendReasoningTurn,
  collapseReasoningTurn,
  hasTurnActivity,
  legacyTurnItems,
  reasoningFromTurnItems,
  toggleReasoningTurn,
  toolCallsFromTurnItems,
  upsertToolTurn,
} from "../lib/turnItems";
import type {
  AssistantStreamEvent,
  ChatMessage,
  PluginSettings,
  ToolCallStep,
  TurnItem,
  VoiceRecordingLevelEvent,
} from "../types";

const chatShell: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  minHeight: 0,
  maxHeight: "100%",
  overflow: "hidden",
  boxSizing: "border-box",
};

const gameStrip: CSSProperties = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  gap: "10px",
  padding: "10px 14px",
  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
  borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
  background: "rgba(0, 0, 0, 0.15)",
  minWidth: 0,
  overflow: "hidden",
};

const gameStripContext: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  fontSize: "0.92em",
  opacity: 0.9,
};

const messageViewport: CSSProperties = {
  flex: 1,
  minHeight: 0,
  minWidth: 0,
  overflowY: "auto",
  overflowX: "hidden",
  padding: "12px 10px",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
};

const composerRow: CSSProperties = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  gap: "8px",
  padding: "10px 12px",
  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
  background: "rgba(0, 0, 0, 0.2)",
};

const composerInputWrap: CSSProperties = {
  flex: 1,
  minWidth: 0,
  position: "relative",
};

const composerOverlay: CSSProperties = {
  position: "absolute",
  inset: 0,
  display: "flex",
  pointerEvents: "none",
};

const iconButtonBase: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "40px",
  height: "40px",
  flexShrink: 0,
  boxSizing: "border-box",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  borderRadius: "8px",
  background: "rgba(255, 255, 255, 0.06)",
  color: "inherit",
  cursor: "pointer",
  padding: 0,
};

const composerTextField: CSSProperties = {
  borderRadius: "8px",
};

const bubbleRow = (isUser: boolean): CSSProperties => ({
  display: "flex",
  flexDirection: "column",
  alignItems: isUser ? "flex-end" : "flex-start",
  maxWidth: "88%",
  minWidth: 0,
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
  maxWidth: "100%",
  minWidth: 0,
  wordBreak: "break-word",
  overflowWrap: "anywhere",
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
  minHeight: 0,
  minWidth: 0,
};

const typingDots: CSSProperties = {
  display: "inline-flex",
  gap: "4px",
  marginLeft: "6px",
  verticalAlign: "middle",
};

function formatExpiryMinutes(minutes: number): string {
  if (minutes <= 0) {
    return "Never";
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return `${minutes} minutes`;
}

function buildMessageScrollKey(messages: ChatMessage[]): string {
  return messages
    .map((message) => {
      const parts = [message.id, message.content.length];
      if (message.isStreaming) {
        parts.push(String(message.reasoning?.length ?? 0));
        parts.push(buildTurnItemsScrollKey(message.turnItems));
      }
      return parts.join(":");
    })
    .join("|");
}

function buildTurnItemsScrollKey(items: TurnItem[] | undefined): string {
  if (!items?.length) {
    return "";
  }

  return items
    .map((item) => {
      if (item.kind === "reasoning") {
        return `r:${item.text.length}`;
      }
      return `t:${item.step.status}:${item.step.name}:${item.step.label}`;
    })
    .join(",");
}

function isChatExpired(lastActivityAt: number | null, expiryMinutes: number): boolean {
  if (expiryMinutes <= 0 || lastActivityAt === null) {
    return false;
  }
  return Date.now() - lastActivityAt >= expiryMinutes * 60_000;
}

interface ChatBubbleProps {
  message: ChatMessage;
  showReasoning: boolean;
  onToggleReasoning: (messageId: string) => void;
  onToggleThought: (messageId: string, thoughtId: string) => void;
}

const bubbleScreenshot: CSSProperties = {
  display: "block",
  marginBottom: "6px",
  maxWidth: "100%",
  borderRadius: "6px",
  border: "1px solid rgba(255, 255, 255, 0.12)",
};

function ChatBubble({
  message,
  showReasoning,
  onToggleReasoning,
  onToggleThought,
}: ChatBubbleProps) {
  const isUser = message.role === "user";
  const showScreenshotIcon = isUser && Boolean(message.usedScreenshot);
  const isStreaming = Boolean(message.isStreaming);
  const hasContent = Boolean(message.content);
  const turnItems =
    message.turnItems ??
    legacyTurnItems(message.reasoning, message.toolCalls);
  const hasActivity = hasTurnActivity(turnItems);
  const hasReasoning = Boolean(message.reasoning?.trim()) || hasActivity;

  return (
    <div style={bubbleRow(isUser)}>
      <div style={bubbleLabel}>
        <span>{isUser ? "You" : "Assist"}</span>
        {showScreenshotIcon ? (
          <FaImage size={11} aria-label="Screenshot included" title="Screenshot included" />
        ) : null}
      </div>
      {message.screenshotBase64 ? (
        <img
          src={`data:image/png;base64,${message.screenshotBase64}`}
          alt="Screenshot sent with this message"
          style={bubbleScreenshot}
        />
      ) : null}
      <div style={bubbleBody(isUser)}>
        {isUser ? (
          <div style={{ whiteSpace: "pre-wrap" }}>{message.content}</div>
        ) : (
          <>
            {hasActivity ? (
              <TurnActivity
                items={turnItems}
                expanded={message.reasoningExpanded ?? false}
                isStreaming={isStreaming}
                showReasoning={showReasoning}
                onToggle={() => onToggleReasoning(message.id)}
                onToggleThought={(thoughtId) => onToggleThought(message.id, thoughtId)}
              />
            ) : (
              <ReasoningBlock
                reasoning={message.reasoning ?? ""}
                expanded={message.reasoningExpanded ?? false}
                isStreaming={isStreaming}
                showReasoning={showReasoning}
                onToggle={() => onToggleReasoning(message.id)}
              />
            )}
            {hasContent ? (
              isStreaming ? (
                <div style={{ whiteSpace: "pre-wrap" }}>{message.content}</div>
              ) : (
                <MarkdownMessage content={message.content} />
              )
            ) : isStreaming && !hasReasoning ? (
              <div style={{ opacity: 0.85 }}>
                Thinking
                <span style={typingDots} aria-hidden="true">
                  <span>.</span>
                  <span>.</span>
                  <span>.</span>
                </span>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

export function ChatTab() {
  const game = useGameContext();
  const gameIconUrl = useMemo(() => getGameIconUrl(game.app_id), [game.app_id]);
  const settingsVersion = useSettingsVersion();
  const [question, setQuestion] = useState("");
  const [includeScreenshot, setIncludeScreenshot] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [screenshotEnabled, setScreenshotEnabled] = useState(false);
  const [screenshotOnFollowup, setScreenshotOnFollowup] = useState(false);
  const [screenshotDefault, setScreenshotDefault] = useState(false);
  const [litellmTrackingEnabled, setLitellmTrackingEnabled] = useState(false);
  const [chatExpiryMinutes, setChatExpiryMinutes] = useState(0);
  const [enterToSend, setEnterToSend] = useState(true);
  const [showReasoning, setShowReasoning] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micMonitorReady, setMicMonitorReady] = useState(false);
  const recordingRef = useRef(false);
  const finishingRecordingRef = useRef(false);
  const micMonitorRef = useRef<MicLevelMonitor | null>(null);
  const finishRecordingRef = useRef<(() => Promise<void>) | null>(null);
  const startVoiceRecordingSessionRef = useRef<((followUp?: boolean) => Promise<void>) | null>(
    null
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageViewportRef = useRef<HTMLDivElement>(null);
  const lastScrollKeyRef = useRef("");
  const composerContainerRef = useRef<HTMLDivElement>(null);
  const chatShellRef = useRef<HTMLDivElement>(null);
  const conversationIdRef = useRef(crypto.randomUUID());
  const lastActivityAtRef = useRef<number | null>(null);
  const busyRef = useRef(false);
  const transcribingRef = useRef(false);
  const activeRequestIdRef = useRef<string | null>(null);
  const showReasoningRef = useRef(true);
  const prevGameAppIdRef = useRef<number | null | undefined>(undefined);

  const resetChatSession = useCallback(() => {
    setMessages([]);
    conversationIdRef.current = crypto.randomUUID();
    lastActivityAtRef.current = null;
    activeRequestIdRef.current = null;
    lastScrollKeyRef.current = "";
    setIncludeScreenshot(screenshotEnabled && screenshotDefault);
    if (busyRef.current) {
      setBusy(false);
    }
  }, [screenshotDefault, screenshotEnabled]);

  const clearExpiredChat = useCallback(
    (notify: boolean, expiryMinutes = chatExpiryMinutes) => {
      resetChatSession();
      if (notify && expiryMinutes > 0) {
        toaster.toast({
          title: "Chat cleared",
          body: `No activity for ${formatExpiryMinutes(expiryMinutes)}.`,
        });
      }
    },
    [chatExpiryMinutes, resetChatSession]
  );

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    transcribingRef.current = transcribing;
  }, [transcribing]);

  useEffect(() => {
    showReasoningRef.current = showReasoning;
  }, [showReasoning]);

  const onToggleReasoning = useCallback((messageId: string) => {
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId
          ? { ...message, reasoningExpanded: !message.reasoningExpanded }
          : message
      )
    );
  }, []);

  const onToggleThought = useCallback((messageId: string, thoughtId: string) => {
    setMessages((current) =>
      current.map((message) => {
        if (message.id !== messageId) {
          return message;
        }
        const turnItems = message.turnItems ?? [];
        return {
          ...message,
          turnItems: toggleReasoningTurn(turnItems, thoughtId),
        };
      })
    );
  }, []);

  useEffect(() => {
    const handler = (event: AssistantStreamEvent) => {
      const requestId = activeRequestIdRef.current;
      if (!requestId || event.request_id !== requestId) {
        return;
      }

      if (event.type === "tool_result" && event.name === "launch_game" && !event.is_error) {
        const appId = appIdFromLaunchTool(event.input, event.output);
        if (appId) {
          void handleLaunchRequest(appId);
        }
      }

      setMessages((current) =>
        current.map((message) => {
          if (!message.isStreaming) {
            return message;
          }

          const turnItems = message.turnItems ?? [];

          if (event.type === "reasoning") {
            if (!showReasoningRef.current) {
              return message;
            }
            const nextTurnItems = appendReasoningTurn(turnItems, event.delta ?? "");
            return {
              ...message,
              turnItems: nextTurnItems,
              reasoning: reasoningFromTurnItems(nextTurnItems),
              toolCalls: toolCallsFromTurnItems(nextTurnItems),
              reasoningExpanded: true,
            };
          }

          if (event.type === "tool_start") {
            const toolCallId = event.id ?? `${event.name ?? "tool"}-${message.toolCalls?.length ?? 0}`;
            const nextToolCall: ToolCallStep = {
              id: toolCallId,
              name: event.name ?? "tool",
              label: event.label ?? event.name ?? "Using tool",
              input: event.input,
              status: "running",
            };
            const nextTurnItems = upsertToolTurn(turnItems, nextToolCall);
            return {
              ...message,
              turnItems: nextTurnItems,
              toolCalls: toolCallsFromTurnItems(nextTurnItems),
              reasoningExpanded: true,
            };
          }

          if (event.type === "tool_result") {
            const toolCallId = event.id ?? `${event.name ?? "tool"}-${message.toolCalls?.length ?? 0}`;
            const completedToolCall: ToolCallStep = {
              id: toolCallId,
              name: event.name ?? "tool",
              label: event.label ?? event.name ?? "Using tool",
              input: event.input,
              output: event.output,
              isError: Boolean(event.is_error),
              status: "complete",
            };
            const nextTurnItems = upsertToolTurn(turnItems, completedToolCall);
            return {
              ...message,
              turnItems: nextTurnItems,
              toolCalls: toolCallsFromTurnItems(nextTurnItems),
              reasoningExpanded: true,
            };
          }

          return {
            ...message,
            content: message.content + (event.delta ?? ""),
            turnItems: collapseReasoningTurn(turnItems),
            reasoningExpanded: false,
          };
        })
      );
    };

    const listener = addEventListener(ASSISTANT_STREAM_EVENT, handler);

    return () => {
      removeEventListener(ASSISTANT_STREAM_EVENT, listener);
    };
  }, []);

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
        setScreenshotDefault(settings.screenshot_default);
        setIncludeScreenshot(enabled && settings.screenshot_default);
        setScreenshotOnFollowup(settings.screenshot_on_followup);
        setLitellmTrackingEnabled(settings.litellm_conversation_tracking);
        setChatExpiryMinutes(settings.chat_expiry_minutes);
        setEnterToSend(settings.enter_to_send !== false);
        setShowReasoning(settings.show_reasoning !== false);
        setVoiceEnabled(Boolean(settings.voice_input_enabled));
      } catch {
        if (!cancelled) {
          setScreenshotEnabled(false);
          setIncludeScreenshot(false);
          setVoiceEnabled(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsVersion]);

  useEffect(() => {
    if (chatExpiryMinutes <= 0 || messages.length === 0) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (busyRef.current) {
        return;
      }
      if (isChatExpired(lastActivityAtRef.current, chatExpiryMinutes)) {
        clearExpiredChat(true);
      }
    }, 60_000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [chatExpiryMinutes, messages.length, clearExpiredChat]);

  useEffect(() => {
    const prev = prevGameAppIdRef.current;
    if (prev === undefined) {
      prevGameAppIdRef.current = game.app_id;
      return;
    }
    if (prev === game.app_id) {
      return;
    }
    prevGameAppIdRef.current = game.app_id;
    resetChatSession();
  }, [game.app_id, resetChatSession]);

  const scrollToBottom = useCallback((instant: boolean) => {
    const viewport = messageViewportRef.current;
    if (viewport) {
      viewport.scrollTo({
        top: viewport.scrollHeight,
        behavior: instant ? "auto" : "smooth",
      });
      return;
    }
    messagesEndRef.current?.scrollIntoView({
      behavior: instant ? "auto" : "smooth",
      block: "end",
    });
  }, []);

  useEffect(() => {
    const scrollKey = buildMessageScrollKey(messages);
    if (scrollKey === lastScrollKeyRef.current) {
      return;
    }
    lastScrollKeyRef.current = scrollKey;
    scrollToBottom(busy);
  }, [messages, busy, scrollToBottom]);

  const onAsk = async (
    messageText?: string,
    focusComposer: boolean = true,
    fromVoice: boolean = false
  ) => {
    const text = (messageText ?? question).trim();
    if (!text) {
      toaster.toast({
        title: "Missing question",
        body: "Type a question before asking.",
      });
      return;
    }

    if (busyRef.current) {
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

    const expired = isChatExpired(lastActivityAtRef.current, settings.chat_expiry_minutes);
    if (expired) {
      clearExpiredChat(false, settings.chat_expiry_minutes);
    }

    const priorHistory = expired
      ? []
      : messages
          .filter((message) => !message.isStreaming)
          .map(({ role, content }) => ({ role, content }));
    const sendScreenshot = includeScreenshot;

    setQuestion("");
    // Skip re-focusing the composer when capturing a screenshot — re-focusing
    // re-summons the on-screen keyboard, which would then appear in the shot.
    if (focusComposer && !sendScreenshot) {
      requestAnimationFrame(() => {
          composerContainerRef.current?.querySelector("input")?.focus();
      });
    }

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      usedScreenshot: sendScreenshot,
    };

    const requestId = crypto.randomUUID();
    const assistantPlaceholderId = crypto.randomUUID();
    const conversationIdAtStart = conversationIdRef.current;
    activeRequestIdRef.current = requestId;

    const assistantPlaceholder: ChatMessage = {
      id: assistantPlaceholderId,
      role: "assistant",
      content: "",
      reasoning: "",
      isStreaming: true,
      reasoningExpanded: true,
      turnItems: [],
      toolCalls: [],
    };

    setMessages((current) => [...current, userMessage, assistantPlaceholder]);
    setBusy(true);
    busyRef.current = true;
    let succeeded = false;

    try {
      const libraryGames =
        settings.installed_games_tool_enabled || settings.owned_games_tool_enabled
          ? await listLibraryGames({ filter: "all" })
          : [];

      const gameContext = await resolveGameContext();

      let screenshotBase64: string | null = null;

      if (sendScreenshot) {
        const shot = await takeCleanScreenshot(() => captureScreenshot(), {
          blurRoot: chatShellRef.current,
        });
        if (!shot.success || !shot.image_base64) {
          throw new Error(shot.error || "Screenshot capture failed.");
        }
        screenshotBase64 = shot.image_base64;
        if (settings.show_screenshot_in_chat) {
          setMessages((current) =>
            current.map((message) =>
              message.id === userMessage.id
                ? { ...message, screenshotBase64: shot.image_base64 ?? undefined }
                : message
            )
          );
        }
      }

      const result = await askAssistant(
        text,
        sendScreenshot,
        gameContext,
        litellmTrackingEnabled ? conversationIdRef.current : null,
        priorHistory,
        requestId,
        libraryGames,
        screenshotBase64
      );
      if (conversationIdRef.current !== conversationIdAtStart) {
        return;
      }
      setMessages((current) =>
        current.map((message) => {
          if (message.id === userMessage.id) {
            return {
              ...message,
              usedScreenshot: result.used_screenshot,
            };
          }
          if (message.id === assistantPlaceholderId) {
            const preservedTurnItems =
              message.turnItems && hasTurnActivity(message.turnItems)
                ? collapseReasoningTurn(message.turnItems)
                : showReasoningRef.current && result.reasoning
                  ? collapseReasoningTurn(
                      legacyTurnItems(result.reasoning, message.toolCalls)
                    )
                  : undefined;
            const reasoning =
              showReasoningRef.current && preservedTurnItems
                ? reasoningFromTurnItems(preservedTurnItems)
                : showReasoningRef.current && result.reasoning
                  ? result.reasoning
                  : undefined;
            return {
              ...message,
              content: result.answer,
              reasoning,
              turnItems: preservedTurnItems,
              toolCalls: preservedTurnItems
                ? toolCallsFromTurnItems(preservedTurnItems)
                : message.toolCalls,
              isStreaming: false,
              reasoningExpanded: false,
            };
          }
          return message;
        })
      );
      setIncludeScreenshot(screenshotOnFollowup);
      lastActivityAtRef.current = Date.now();
      succeeded = true;
    } catch (error) {
      if (conversationIdRef.current !== conversationIdAtStart) {
        return;
      }
      toaster.toast({
        title: "Ask failed",
        body: String(error),
      });
      setMessages((current) =>
        current.filter(
          (message) => message.id !== userMessage.id && message.id !== assistantPlaceholderId
        )
      );
      setQuestion(text);
      requestAnimationFrame(() => {
        composerContainerRef.current?.querySelector("input")?.focus();
      });
    } finally {
      activeRequestIdRef.current = null;
      busyRef.current = false;
      setBusy(false);
      if (
        succeeded &&
        fromVoice &&
        settings.voice_continue_after_send &&
        settings.voice_input_enabled
      ) {
        void startVoiceRecordingSessionRef.current?.(true);
      }
    }
  };

  const focusComposer = useCallback(() => {
    requestAnimationFrame(() => {
      composerContainerRef.current?.querySelector("input")?.focus();
    });
  }, []);

  const stopMicMonitor = useCallback(async () => {
    await micMonitorRef.current?.stop();
    setMicMonitorReady(false);
  }, []);

  const getMicAnalyser = useCallback(
    () => (micMonitorReady ? micMonitorRef.current?.getAnalyser() : undefined),
    [micMonitorReady]
  );

  useEffect(() => {
    return () => {
      void micMonitorRef.current?.stop();
    };
  }, []);

  const finishRecording = useCallback(async () => {
    if (!recordingRef.current || finishingRecordingRef.current) {
      return;
    }

    finishingRecordingRef.current = true;
    recordingRef.current = false;
    setRecording(false);
    await stopMicMonitor();
    setTranscribing(true);
    transcribingRef.current = true;
    try {
      const result = await stopVoiceRecording();
      const transcript = (result.transcript ?? "").trim();
      if (transcript) {
        onAsk(transcript, false, true);
      } else if (!result.no_speech_timeout) {
        toaster.toast({
          title: "No speech detected",
          body: "Try again and speak clearly into the microphone.",
        });
      }
    } catch (error) {
      toaster.toast({
        title: "Transcription failed",
        body: String(error),
      });
    } finally {
      setTranscribing(false);
      transcribingRef.current = false;
      finishingRecordingRef.current = false;
    }
  }, [stopMicMonitor]);

  useEffect(() => {
    finishRecordingRef.current = finishRecording;
  }, [finishRecording]);

  useEffect(() => {
    if (!recording) {
      return;
    }

    let cancelled = false;

    const handler = (event: VoiceRecordingLevelEvent) => {
      if (cancelled || !event.auto_stopped) {
        return;
      }
      void finishRecordingRef.current?.();
    };

    const listener = addEventListener(VOICE_RECORDING_LEVEL_EVENT, handler);

    const pollAutoStop = async () => {
      try {
        const status = await getVoiceRecordingStatus();
        if (cancelled || !status.auto_stopped) {
          return;
        }
        void finishRecordingRef.current?.();
      } catch {
        // Fallback only when push events are missed.
      }
    };

    const interval = window.setInterval(() => {
      void pollAutoStop();
    }, 250);

    return () => {
      cancelled = true;
      removeEventListener(VOICE_RECORDING_LEVEL_EVENT, listener);
      window.clearInterval(interval);
    };
  }, [recording]);

  const startVoiceRecordingSession = useCallback(async (followUp = false) => {
    if (busyRef.current || transcribingRef.current || recordingRef.current) {
      return;
    }

    try {
      const settings = await getSettings();
      const modelName = settings.voice_model_name.trim();
      const modelPath = settings.voice_model_path.trim();
      if (modelName && !modelPath) {
        toaster.toast({
          title: "Speech model not downloaded",
          body: "Download the selected speech model in Settings before using voice input.",
        });
        return;
      }

      await startVoiceRecording(followUp);
      if (!micMonitorRef.current) {
        micMonitorRef.current = new MicLevelMonitor();
      }
      const monitorReady = await micMonitorRef.current.start();
      setMicMonitorReady(monitorReady);
      recordingRef.current = true;
      setRecording(true);
    } catch (error) {
      await stopMicMonitor();
      toaster.toast({
        title: "Could not start recording",
        body: String(error),
      });
    }
  }, [stopMicMonitor]);

  useEffect(() => {
    startVoiceRecordingSessionRef.current = startVoiceRecordingSession;
  }, [startVoiceRecordingSession]);

  const onToggleVoice = useCallback(async () => {
    if (busyRef.current || transcribingRef.current) {
      return;
    }

    if (recordingRef.current) {
      await finishRecording();
      return;
    }

    await startVoiceRecordingSession();
  }, [finishRecording, startVoiceRecordingSession]);

  const canSend = Boolean(question.trim()) && !busy && !recording && !transcribing;
  const voiceBusy = busy || transcribing;
  const voiceActive = recording || transcribing;
  const micListeningStyle: CSSProperties = {
    background: "rgba(26, 159, 255, 0.35)",
    borderColor: "rgba(26, 159, 255, 0.5)",
    color: "#fff",
  };

  const onComposerKeyDown: KeyboardEventHandler<HTMLInputElement> = (event) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const isEnter = event.key === "Enter" || event.keyCode === 13;
    if (!isEnter) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (enterToSend && !busy && question.trim()) {
      onAsk(question);
    }
  };

  return (
    <div ref={chatShellRef} style={{ ...chatShell, width: "100%" }}>
      <div style={gameStrip}>
        <div style={gameStripContext}>
          {gameIconUrl ? (
            <img
              src={gameIconUrl}
              alt=""
              width={20}
              height={20}
              style={{ borderRadius: "4px", flexShrink: 0 }}
            />
          ) : null}
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {game.title}
          </span>
        </div>
      </div>

      <div ref={messageViewportRef} style={messageViewport}>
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
              <ChatBubble
                key={message.id}
                message={message}
                showReasoning={showReasoning}
                onToggleReasoning={onToggleReasoning}
                onToggleThought={onToggleThought}
              />
            ))}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div style={composerRow}>
        {voiceEnabled ? (
          <button
            type="button"
            aria-label={recording ? "Stop listening" : transcribing ? "Transcribing" : "Start listening"}
            aria-pressed={recording}
            disabled={voiceBusy && !recording}
            title={recording ? "Stop listening" : transcribing ? "Transcribing..." : "Start listening"}
            onClick={onToggleVoice}
            style={{
              ...iconButtonBase,
              ...(recording ? micListeningStyle : {}),
              opacity: voiceBusy && !recording ? 0.4 : 1,
              cursor: voiceBusy && !recording ? "not-allowed" : "pointer",
            }}
          >
            <FaMicrophone size={18} />
          </button>
        ) : null}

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
          disabled={!screenshotEnabled || busy || voiceActive}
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
            opacity: !screenshotEnabled || busy || voiceActive ? 0.4 : 1,
            cursor: !screenshotEnabled || busy || voiceActive ? "not-allowed" : "pointer",
            background: includeScreenshot
              ? "rgba(26, 159, 255, 0.35)"
              : iconButtonBase.background,
            borderColor: includeScreenshot
              ? "rgba(26, 159, 255, 0.5)"
              : "rgba(255, 255, 255, 0.12)",
            display: voiceActive ? "none" : "block",
          }}
        >
          <FaCamera size={18} />
        </button>

        <div ref={composerContainerRef} style={composerInputWrap}>
          <TextField
            label=""
            description=""
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={onComposerKeyDown}
            disabled={voiceActive}
            style={{
              ...composerTextField,
              visibility: voiceActive ? "hidden" : "visible",
            }}
          />
          {voiceActive ? (
            <div style={composerOverlay}>
              <ListeningVisualizer
                label={recording ? "Listening" : "Transcribing"}
                ariaLabel={recording ? "Listening for speech" : "Transcribing speech"}
                animateBars={recording}
                getAnalyser={recording && micMonitorReady ? getMicAnalyser : undefined}
              />
            </div>
          ) : null}
        </div>

        {!enterToSend ? (
          <button
            type="button"
            aria-label={busy ? "Sending" : "Send message"}
            disabled={!canSend}
            title={busy ? "Thinking..." : "Send"}
            onClick={() => onAsk()}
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
        ) : null}
      </div>
    </div>
  );
}
