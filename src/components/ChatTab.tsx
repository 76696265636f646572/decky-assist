import {
  ButtonItem,
  PanelSection,
  PanelSectionRow,
  TextField,
  ToggleField,
} from "@decky/ui";
import { toaster } from "@decky/api";
import { useEffect, useState } from "react";
import { askAssistant, getSettings } from "../api";
import { useGameContext } from "../hooks/useGameContext";
import { useSettingsVersion } from "../hooks/useSettingsVersion";
import { MarkdownMessage } from "./MarkdownMessage";
import type { ChatMessage, PluginSettings } from "../types";

export function ChatTab() {
  const game = useGameContext();
  const settingsVersion = useSettingsVersion();
  const [question, setQuestion] = useState("");
  const [includeScreenshot, setIncludeScreenshot] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [screenshotEnabled, setScreenshotEnabled] = useState(false);
  const [selectedModel, setSelectedModel] = useState("");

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
        setSelectedModel(settings.model.trim());
        setIncludeScreenshot(enabled && settings.screenshot_default);
      } catch {
        if (!cancelled) {
          setScreenshotEnabled(false);
          setSelectedModel("");
          setIncludeScreenshot(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsVersion]);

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

    const userMessage: ChatMessage = {
      id: `${Date.now()}-user`,
      role: "user",
      content: question.trim(),
      usedScreenshot: includeScreenshot,
    };

    setMessages((current) => [...current, userMessage]);
    setBusy(true);

    try {
      const result = await askAssistant(question.trim(), includeScreenshot, game);
      const assistantMessage: ChatMessage = {
        id: `${Date.now()}-assistant`,
        role: "assistant",
        content: result.answer,
        usedScreenshot: result.used_screenshot,
      };
      setMessages((current) => [...current, assistantMessage]);
      setQuestion("");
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

  return (
    <>
      <PanelSection title="Current Game">
        <PanelSectionRow>
          <div>
            <strong>{game.title}</strong>
            {game.app_id ? <div>Steam app ID: {game.app_id}</div> : null}
          </div>
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Ask">
        <PanelSectionRow>
          <div>
            <strong>Model:</strong> {selectedModel || "Not selected — configure in Settings"}
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField
            label="Question"
            description="Ask for help with your current game"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Include screenshot"
            description={
              screenshotEnabled
                ? "Send a screen capture with this question."
                : "Configure a provider base URL in Settings to enable screenshots."
            }
            checked={includeScreenshot}
            disabled={!screenshotEnabled || busy}
            onChange={setIncludeScreenshot}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={busy} onClick={onAsk}>
            {busy ? "Thinking..." : "Ask"}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>

      {messages.length > 0 ? (
        <PanelSection title="Session History">
          {messages.map((message) => (
            <PanelSectionRow key={message.id}>
              <div>
                <strong>{message.role === "user" ? "You" : "Assist"}</strong>
                {message.usedScreenshot ? <span> (screenshot)</span> : null}
                {message.role === "assistant" ? (
                  <MarkdownMessage content={message.content} />
                ) : (
                  <div style={{ whiteSpace: "pre-wrap" }}>{message.content}</div>
                )}
              </div>
            </PanelSectionRow>
          ))}
        </PanelSection>
      ) : null}
    </>
  );
}
