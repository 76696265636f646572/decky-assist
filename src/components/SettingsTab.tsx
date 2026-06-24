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
import { addEventListener, removeEventListener, toaster } from "@decky/api";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  VOICE_MODEL_DOWNLOAD_EVENT,
  downloadVoiceModel,
  fetchProviderModels,
  getSettings,
  listVoiceModels,
  saveSettings,
  testProviderConnection,
} from "../api";
import { bumpSettingsVersion } from "../lib/settingsVersion";
import type {
  GameLibraryFilter,
  PluginSettings,
  SpoilerMode,
  VoiceModelDownloadProgress,
  VoiceModelInfo,
} from "../types";

const spoilerOptions: DropdownOption[] = [
  { data: "hint", label: "Spoiler-light hints" },
  { data: "balanced", label: "Balanced" },
  { data: "direct", label: "Direct answers" },
];

const gameLibraryFilterOptions: DropdownOption[] = [
  { data: "installed", label: "Installed games" },
  { data: "all", label: "All library games" },
];

const VOICE_FOLLOW_UP_LISTEN_MIN = 3;
const VOICE_FOLLOW_UP_LISTEN_MAX = 30;

function formatFollowUpListenLabel(seconds: number): string {
  return seconds === 1 ? "1 second" : `${seconds} seconds`;
}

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
  game_library_tool_enabled: false,
  game_library_filter: "installed",
  game_launch_tool_enabled: false,
  voice_input_enabled: false,
  voice_continue_after_send: false,
  voice_follow_up_listen_seconds: 10,
  voice_model_name: "",
  voice_model_path: "",
};

interface SettingsTabProps {
  onSettingsSaved?: (settings: PluginSettings) => void;
}

export function SettingsTab({ onSettingsSaved }: SettingsTabProps = {}) {
  const [settings, setSettings] = useState<PluginSettings>(emptySettings);
  const [models, setModels] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [voiceModels, setVoiceModels] = useState<VoiceModelInfo[]>([]);
  const [downloadingModel, setDownloadingModel] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [downloadPhase, setDownloadPhase] = useState<"download" | "extract">("download");
  const activeDownloadRef = useRef<string | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await listVoiceModels();
        if (!cancelled) {
          setVoiceModels(result.models);
        }
      } catch {
        // Catalog is optional; voice still works with a manually placed model.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handler = (event: VoiceModelDownloadProgress) => {
      if (event.name !== activeDownloadRef.current) {
        return;
      }
      setDownloadPercent(event.percent);
      setDownloadPhase(event.phase === "extract" ? "extract" : "download");
    };
    const listener = addEventListener(VOICE_MODEL_DOWNLOAD_EVENT, handler);
    return () => {
      removeEventListener(VOICE_MODEL_DOWNLOAD_EVENT, listener);
    };
  }, []);

  const modelOptions = useMemo<DropdownOption[]>(
    () => models.map((model) => ({ data: model, label: model })),
    [models]
  );

  const selectedVoiceModel = settings.voice_model_name;
  const selectedVoiceModelInfo = useMemo(
    () => voiceModels.find((model) => model.name === selectedVoiceModel),
    [voiceModels, selectedVoiceModel]
  );

  const voiceModelOptions = useMemo<DropdownOption[]>(
    () =>
      voiceModels.map((model) => ({
        data: model.name,
        label: `${model.label} · ${model.size_mb} MB${model.downloaded ? " ✓" : ""}`,
      })),
    [voiceModels]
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

  const onGameLibraryFilterChange = async (option: { data: unknown }) => {
    const filter = String(option.data ?? "");
    if (filter !== "installed" && filter !== "all") {
      return;
    }
    if (filter === settings.game_library_filter) {
      return;
    }
    const next = { ...settings, game_library_filter: filter as GameLibraryFilter };
    setSettings(next);
    try {
      await persist(next);
    } catch (error) {
      toaster.toast({
        title: "Could not save library scope",
        body: String(error),
      });
    }
  };

  const onSelectVoiceModel = async (option: { data: unknown }) => {
    const name = String(option.data ?? "");
    if (!name || name === settings.voice_model_name) {
      return;
    }
    const info = voiceModels.find((model) => model.name === name);
    // Point transcription at the model only once it is on disk; otherwise clear
    // the path so a stale model is not used for the newly chosen language.
    const next = {
      ...settings,
      voice_model_name: name,
      voice_model_path: info?.downloaded && info.path ? info.path : "",
    };
    setSettings(next);
    try {
      await persist(next);
    } catch (error) {
      toaster.toast({ title: "Could not save model", body: String(error) });
    }
  };

  const onDownloadVoiceModel = async () => {
    if (!selectedVoiceModel) {
      return;
    }
    activeDownloadRef.current = selectedVoiceModel;
    setDownloadPercent(null);
    setDownloadPhase("download");
    setDownloadingModel(true);
    try {
      const result = await downloadVoiceModel(selectedVoiceModel);
      const refreshed = await listVoiceModels();
      setVoiceModels(refreshed.models);
      const next = {
        ...settings,
        voice_model_name: selectedVoiceModel,
        voice_model_path: result.path,
      };
      setSettings(next);
      await persist(next);
      toaster.toast({
        title: "Speech model ready",
        body: selectedVoiceModelInfo?.label ?? selectedVoiceModel,
      });
    } catch (error) {
      toaster.toast({
        title: "Download failed",
        body: String(error),
      });
    } finally {
      setDownloadingModel(false);
      setDownloadPercent(null);
      setDownloadPhase("download");
      activeDownloadRef.current = null;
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

      <PanelSection title="Chat">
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
          <div style={{ maxWidth: "280px", width: "100%" }}>
            <SliderField
              layout="below"
              label="Clear chat after inactivity"
              description={`Clear history after this long without messages in the current chat session. Currently ${formatChatExpiryLabel(settings.chat_expiry_minutes).toLowerCase()}.`}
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
      </PanelSection>

      <PanelSection title="Screenshots">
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
      </PanelSection>

      <PanelSection title="Tools">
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
            label="Enable game library tool"
            description="Allow capable models to search your Steam library during answers."
            checked={settings.game_library_tool_enabled}
            onChange={(checked) => update("game_library_tool_enabled", checked)}
          />
        </PanelSectionRow>
        <PanelSectionRow>
          <div style={{ marginTop: "12px", width: "100%" }}>
            <Dropdown
              rgOptions={gameLibraryFilterOptions}
              selectedOption={settings.game_library_filter}
              disabled={!settings.game_library_tool_enabled}
              onChange={onGameLibraryFilterChange}
              strDefaultLabel="Library scope"
            />
          </div>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Enable launch game tool"
            description="Let the assistant launch games by name or by number from a library list."
            checked={settings.game_launch_tool_enabled}
            disabled={!settings.game_library_tool_enabled}
            onChange={(checked) => update("game_launch_tool_enabled", checked)}
          />
        </PanelSectionRow>
      </PanelSection>

      <PanelSection title="Voice Input">
        <PanelSectionRow>
          <ToggleField
            label="Enable voice input"
            description="Show a microphone button in Chat to dictate questions. Audio is transcribed on-device and never sent to the provider."
            checked={settings.voice_input_enabled}
            onChange={(checked) => update("voice_input_enabled", checked)}
          />
        </PanelSectionRow>
        {settings.voice_input_enabled ? (
          <>
            <PanelSectionRow>
              <div style={{ width: "100%" }}>
                <div style={{ marginBottom: "2px" }}>Speech model</div>
                <div style={{ marginBottom: "10px" }}>
                  On-device Whisper model for dictation. Download the model once before your first
                  voice message.
                </div>
                <Dropdown
                  rgOptions={
                    voiceModelOptions.length
                      ? voiceModelOptions
                      : [{ data: "", label: "No models available" }]
                  }
                  selectedOption={selectedVoiceModel}
                  onChange={onSelectVoiceModel}
                  strDefaultLabel="Select a speech model"
                  disabled={downloadingModel}
                />
                {selectedVoiceModelInfo?.slow_on_steam_deck ? (
                  <div
                    style={{
                      fontSize: "0.82em",
                      opacity: 0.75,
                      marginTop: "8px",
                    }}
                  >
                    Whisper Medium can be slow to transcribe on Steam Deck. Tiny, Base, or Small
                    models are faster if latency matters.
                  </div>
                ) : null}
                {!selectedVoiceModelInfo?.downloaded || downloadingModel ? (
                  <div style={{ marginTop: "10px" }}>
                    <ButtonItem
                      layout="below"
                      disabled={downloadingModel || !selectedVoiceModel}
                      onClick={onDownloadVoiceModel}
                    >
                      {downloadingModel
                        ? "Downloading..."
                        : `Download model (${selectedVoiceModelInfo?.size_mb ?? "?"} MB)`}
                    </ButtonItem>
                  </div>
                ) : null}
                {downloadingModel ? (
                  <div style={{ marginTop: "10px" }}>
                    <div style={{ fontSize: "0.82em", opacity: 0.75, marginBottom: "6px" }}>
                      {downloadPhase === "extract"
                        ? "Extracting… this can take a minute on Steam Deck"
                        : downloadPercent === null
                          ? "Downloading…"
                          : `Downloading… ${Math.round(downloadPercent)}%`}
                    </div>
                    <div
                      style={{
                        height: "6px",
                        borderRadius: "3px",
                        background: "rgba(255, 255, 255, 0.12)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width:
                            downloadPhase === "extract" || downloadPercent === null
                              ? "100%"
                              : `${downloadPercent}%`,
                          background:
                            downloadPhase === "extract"
                              ? "rgba(26, 159, 255, 0.45)"
                              : "rgba(26, 159, 255, 0.8)",
                          transition: "width 0.2s ease, background 0.2s ease",
                        }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            </PanelSectionRow>
            <PanelSectionRow>
              <ToggleField
                label="Continue voice after send"
                description="After a dictated message is sent and the assistant replies, automatically listen for your next question."
                checked={settings.voice_continue_after_send}
                onChange={(checked) => update("voice_continue_after_send", checked)}
              />
            </PanelSectionRow>
            {settings.voice_continue_after_send ? (
              <PanelSectionRow>
                <div style={{ maxWidth: "280px", width: "100%" }}>
                  <div style={{ marginBottom: "2px" }}>Follow-up listen timeout</div>
                  <div
                    style={{
                      fontSize: "0.82em",
                      opacity: 0.75,
                      marginBottom: "10px",
                    }}
                  >
                    {formatFollowUpListenLabel(settings.voice_follow_up_listen_seconds)}
                  </div>
                  <SliderField
                    layout="below"
                    label=""
                    description="Stop listening when no speech is heard. Recordings longer than 30 seconds may fail."
                    value={settings.voice_follow_up_listen_seconds}
                    min={VOICE_FOLLOW_UP_LISTEN_MIN}
                    max={VOICE_FOLLOW_UP_LISTEN_MAX}
                    step={1}
                    showValue={false}
                    notchTicksVisible={false}
                    notchLabels={[
                      { notchIndex: 0, label: "3s", value: VOICE_FOLLOW_UP_LISTEN_MIN },
                      {
                        notchIndex: VOICE_FOLLOW_UP_LISTEN_MAX - VOICE_FOLLOW_UP_LISTEN_MIN,
                        label: "30s",
                        value: VOICE_FOLLOW_UP_LISTEN_MAX,
                      },
                    ]}
                    onChange={(value) => update("voice_follow_up_listen_seconds", value)}
                  />
                </div>
              </PanelSectionRow>
            ) : null}
          </>
        ) : null}
      </PanelSection>

      <PanelSection>
        <PanelSectionRow>
          <ButtonItem layout="below" disabled={busy} onClick={onSave}>
            Save Settings
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
