import {
  ButtonItem,
  DropdownItem,
  DropdownOption,
  PanelSection,
  PanelSectionRow,
  SliderField,
  ToggleField,
} from "@decky/ui";
import { useEffect, useMemo } from "react";
import {
  VOICE_FOLLOW_UP_LISTEN_MAX,
  VOICE_FOLLOW_UP_LISTEN_MIN,
  formatFollowUpListenLabel,
} from "./constants";
import type { SettingsForm } from "./useSettingsForm";

export function VoiceSettingsPanel({ form }: { form: SettingsForm }) {
  const {
    settings,
    voiceModels,
    selectedVoiceModelInfo,
    downloadingModel,
    downloadPercent,
    downloadPhase,
    ensureVoiceCatalog,
  } = form;

  // Defer the voice catalog request until the Voice tab is first shown.
  useEffect(() => {
    ensureVoiceCatalog();
  }, [ensureVoiceCatalog]);

  const voiceModelOptions = useMemo<DropdownOption[]>(
    () =>
      voiceModels.map((model) => ({
        data: model.name,
        label: `${model.label} · ${model.size_mb} MB${model.downloaded ? " ✓" : ""}`,
      })),
    [voiceModels]
  );

  return (
    <PanelSection title="Voice Input">
      <PanelSectionRow>
        <ToggleField
          label="Enable voice input"
          description="Show a microphone button in Chat to dictate questions. Audio is transcribed on-device and never sent to the provider."
          checked={settings.voice_input_enabled}
          onChange={(checked) => form.onToggle("voice_input_enabled", checked)}
        />
      </PanelSectionRow>
      {settings.voice_input_enabled ? (
        <>
          <PanelSectionRow>
            <DropdownItem
              layout="below"
              label="Speech model"
              description={
                selectedVoiceModelInfo?.slow_on_steam_deck
                  ? "On-device Whisper model for dictation. Download the model once before your first voice message. Whisper Medium can be slow to transcribe on Steam Deck; Tiny, Base, or Small models are faster if latency matters."
                  : "On-device Whisper model for dictation. Download the model once before your first voice message."
              }
              rgOptions={
                voiceModelOptions.length
                  ? voiceModelOptions
                  : [{ data: "", label: "No models available" }]
              }
              selectedOption={settings.voice_model_name}
              onChange={form.onSelectVoiceModel}
              strDefaultLabel="Select a speech model"
              disabled={downloadingModel}
            />
          </PanelSectionRow>
          {!selectedVoiceModelInfo?.downloaded || downloadingModel ? (
            <PanelSectionRow>
              <ButtonItem
                layout="below"
                disabled={downloadingModel || !settings.voice_model_name}
                onClick={form.onDownloadVoiceModel}
              >
                {downloadingModel
                  ? "Downloading..."
                  : `Download model (${selectedVoiceModelInfo?.size_mb ?? "?"} MB)`}
              </ButtonItem>
            </PanelSectionRow>
          ) : null}
          {downloadingModel ? (
            <PanelSectionRow>
              <div style={{ width: "100%" }}>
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
            </PanelSectionRow>
          ) : null}
          <PanelSectionRow>
            <ToggleField
              label="Continue voice after send"
              description="After a dictated message is sent and the assistant replies, automatically listen for your next question."
              checked={settings.voice_continue_after_send}
              onChange={(checked) => form.onToggle("voice_continue_after_send", checked)}
            />
          </PanelSectionRow>
          {settings.voice_continue_after_send ? (
            <PanelSectionRow>
              <SliderField
                layout="below"
                label="Follow-up listen timeout"
                description={`Stop listening when no speech is heard. Recordings longer than 30 seconds may fail. Currently ${formatFollowUpListenLabel(settings.voice_follow_up_listen_seconds)}.`}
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
                onChange={(value) => form.onSlider("voice_follow_up_listen_seconds", value)}
              />
            </PanelSectionRow>
          ) : null}
        </>
      ) : null}
    </PanelSection>
  );
}
