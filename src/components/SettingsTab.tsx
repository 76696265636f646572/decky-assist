import {
  ButtonItem,
  Dropdown,
  DropdownOption,
  PanelSection,
  PanelSectionRow,
  SliderField,
  TextField,
  ToggleField,
} from "@decky/ui";
import { toaster } from "@decky/api";
import { useEffect, useMemo, useState } from "react";
import {
  fetchProviderModels,
  getSettings,
  saveSettings,
  testProviderConnection,
} from "../api";
import { bumpSettingsVersion } from "../lib/settingsVersion";
import type { PluginSettings, SpoilerMode } from "../types";

const spoilerOptions: DropdownOption[] = [
  { data: "hint", label: "Spoiler-light hints" },
  { data: "balanced", label: "Balanced" },
  { data: "direct", label: "Direct answers" },
];

function formatChatExpiryLabel(minutes: number): string {
  if (minutes <= 0) {
    return "Never";
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return `${minutes} minutes`;
}

const emptySettings: PluginSettings = {
  base_url: "",
  api_key: "",
  model: "",
  screenshot_default: false,
  screenshot_on_followup: false,
  spoiler_mode: "hint",
  verify_ssl: true,
  litellm_conversation_tracking: false,
  chat_expiry_minutes: 0,
  enter_to_send: true,
  show_reasoning: true,
  web_tools_enabled: false,
  searxng_base_url: "",
};

interface SettingsTabProps {
  onSettingsSaved?: (settings: PluginSettings) => void;
}

export function SettingsTab({ onSettingsSaved }: SettingsTabProps = {}) {
  const [settings, setSettings] = useState<PluginSettings>(emptySettings);
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getSettings();
        if (!cancelled) {
          setSettings(loaded);
          if (loaded.base_url.trim()) {
            try {
              const result = await fetchProviderModels();
              if (!cancelled) {
                setModels(result.models);
              }
            } catch {
              // Model list is optional on load; user can fetch manually.
            }
          }
        }
      } catch (error) {
        toaster.toast({
          title: "Settings error",
          body: String(error),
        });
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const modelOptions = useMemo<DropdownOption[]>(
    () => models.map((model) => ({ data: model, label: model })),
    [models]
  );

  const screenshotEnabled = Boolean(settings.base_url.trim());

  const update = <K extends keyof PluginSettings>(key: K, value: PluginSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const persist = async (next: PluginSettings) => {
    const saved = await saveSettings(next);
    setSettings(saved);
    bumpSettingsVersion();
    onSettingsSaved?.(saved);
    return saved;
  };

  const onModelChange = async (option: { data: unknown }) => {
    const model = String(option.data ?? "");
    if (!model) {
      return;
    }
    const next = { ...settings, model };
    setSettings(next);
    setBusy(true);
    try {
      await persist(next);
      toaster.toast({
        title: "Model saved",
        body: model,
      });
    } catch (error) {
      toaster.toast({
        title: "Could not save model",
        body: String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const onFetchModels = async () => {
    setBusy(true);
    try {
      await persist(settings);
      const result = await fetchProviderModels();
      setModels(result.models);
      toaster.toast({
        title: "Models loaded",
        body: `${result.models.length} model(s) available`,
      });
    } catch (error) {
      toaster.toast({
        title: "Could not fetch models",
        body: String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const onTestConnection = async () => {
    setBusy(true);
    try {
      await persist(settings);
      const result = await testProviderConnection();
      toaster.toast({
        title: "Connection OK",
        body: result.message,
      });
    } catch (error) {
      toaster.toast({
        title: "Connection failed",
        body: String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => {
    setBusy(true);
    try {
      await persist(settings);
      toaster.toast({
        title: "Settings saved",
        body: "decky-assist settings updated",
      });
    } catch (error) {
      toaster.toast({
        title: "Save failed",
        body: String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <PanelSection title="Settings">
        <PanelSectionRow>Loading settings...</PanelSectionRow>
      </PanelSection>
    );
  }

  return (
    <>
      <PanelSection title="Provider">
        <PanelSectionRow>
          <TextField
            label="Base URL"
            description="OpenAI-compatible endpoint, e.g. http://127.0.0.1:11434/v1"
            value={settings.base_url}
            onChange={(event) => update("base_url", event.target.value)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField
            label="API Key"
            description="Optional for local providers"
            value={settings.api_key}
            onChange={(event) => update("api_key", event.target.value)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Verify SSL certificates"
            description="Turn off only for self-signed or local HTTPS endpoints."
            checked={settings.verify_ssl}
            onChange={(checked) => update("verify_ssl", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={busy} onClick={onFetchModels}>
            Fetch Models
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <Dropdown
            rgOptions={modelOptions.length ? modelOptions : [{ data: "", label: "Fetch models first" }]}
            selectedOption={settings.model || ""}
            onChange={onModelChange}
            strDefaultLabel="Select model"
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={busy} onClick={onTestConnection}>
            Test Connection
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="LiteLLM conversation tracking"
            description="Send litellm_session_id on chat requests so LiteLLM proxies can group turns into one conversation."
            checked={settings.litellm_conversation_tracking}
            onChange={(checked) => update("litellm_conversation_tracking", checked)}
          />
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Assistant Behavior">
        <PanelSectionRow>
          <Dropdown
            rgOptions={spoilerOptions}
            selectedOption={settings.spoiler_mode}
            onChange={(option) => update("spoiler_mode", option.data as SpoilerMode)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Enter to send"
            description="Press Enter to send. When off, use the send button."
            checked={settings.enter_to_send}
            onChange={(checked) => update("enter_to_send", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Show reasoning"
            description="Display model thinking while it generates. Thinking expands during reasoning and collapses when the answer streams."
            checked={settings.show_reasoning}
            onChange={(checked) => update("show_reasoning", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Enable web tools"
            description="Allow capable models to search the web and fetch public pages during answers."
            checked={settings.web_tools_enabled}
            onChange={(checked) => update("web_tools_enabled", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <TextField
            label="SearXNG Base URL"
            description="Optional. When set, searches use this SearXNG instance before DuckDuckGo fallback."
            value={settings.searxng_base_url}
            disabled={!settings.web_tools_enabled}
            onChange={(event) => update("searxng_base_url", event.target.value)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Include screenshot by default"
            description={
              screenshotEnabled
                ? "New questions will start with screenshot enabled."
                : "Configure a provider base URL to enable screenshot defaults."
            }
            checked={settings.screenshot_default}
            disabled={!screenshotEnabled}
            onChange={(checked) => update("screenshot_default", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <div style={{ maxWidth: "280px", width: "100%" }}>
            <div style={{ marginBottom: "2px" }}>Clear chat after inactivity</div>
            <div
              style={{
                fontSize: "0.82em",
                opacity: 0.75,
                marginBottom: "10px",
              }}
            >
              {formatChatExpiryLabel(settings.chat_expiry_minutes)}
            </div>
            <SliderField
              layout="below"
              label=""
              description="Clear history after this long without messages in the current chat session."
              value={settings.chat_expiry_minutes}
              min={0}
              max={240}
              step={15}
              showValue={false}
              notchTicksVisible={false}
              notchLabels={[
                { notchIndex: 0, label: "Off", value: 0 },
                { notchIndex: 16, label: "4h", value: 240 },
              ]}
              onChange={(value) => update("chat_expiry_minutes", value)}
            />
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Include screenshot on follow-up messages"
            description={
              screenshotEnabled
                ? "Default camera state for follow-up messages. You can still toggle the camera per message in chat."
                : "Configure a provider base URL to enable screenshot options."
            }
            checked={settings.screenshot_on_followup}
            disabled={!screenshotEnabled}
            onChange={(checked) => update("screenshot_on_followup", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={busy} onClick={onSave}>
            Save Settings
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
