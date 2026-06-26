import { ButtonItem, PanelSection, PanelSectionRow } from "@decky/ui";
import { useEffect, useState } from "react";
import { getSettings, listVoiceModels } from "../../api";
import { useSettingsVersion } from "../../hooks/useSettingsVersion";
import { openSettingsRoute } from "../../lib/openSettingsRoute";
import type { PluginSettings, VoiceModelInfo } from "../../types";

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <PanelSectionRow>
      <div style={{ display: "flex", justifyContent: "space-between", width: "100%", gap: "8px" }}>
        <span style={{ opacity: 0.7 }}>{label}</span>
        <span style={{ textAlign: "right", overflow: "hidden", textOverflow: "ellipsis" }}>
          {value}
        </span>
      </div>
    </PanelSectionRow>
  );
}

function baseUrlSummary(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (!trimmed) {
    return "Not configured";
  }
  try {
    const parsed = new URL(trimmed);
    return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  } catch {
    return trimmed;
  }
}

export function SettingsSummaryPanel() {
  const settingsVersion = useSettingsVersion();
  const [settings, setSettings] = useState<PluginSettings | null>(null);
  const [voiceModels, setVoiceModels] = useState<VoiceModelInfo[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await getSettings();
        if (!cancelled) {
          setSettings(loaded);
        }
      } catch {
        // Leave the summary empty; opening Settings will surface real errors.
      }
      try {
        const result = await listVoiceModels();
        if (!cancelled) {
          setVoiceModels(result.models);
        }
      } catch {
        // Catalog is optional for the summary.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [settingsVersion]);

  const voiceModelInfo = settings
    ? voiceModels.find((model) => model.name === settings.voice_model_name)
    : undefined;

  let speechModelSummary = "None selected";
  if (settings?.voice_model_name) {
    const label = voiceModelInfo?.label ?? settings.voice_model_name;
    const downloaded =
      voiceModelInfo?.downloaded ?? Boolean(settings.voice_model_path);
    speechModelSummary = `${label} · ${downloaded ? "Downloaded" : "Not downloaded"}`;
  }

  return (
    <>
      <PanelSection title="Provider">
        <SummaryRow
          label="Base URL"
          value={settings ? baseUrlSummary(settings.base_url) : "…"}
        />
        <SummaryRow label="Model" value={settings?.model || "None selected"} />
        <SummaryRow label="API key" value={settings?.api_key ? "Set" : "Not set"} />
      </PanelSection>

      <PanelSection title="Voice">
        <SummaryRow
          label="Voice input"
          value={settings?.voice_input_enabled ? "Enabled" : "Disabled"}
        />
        <SummaryRow label="Speech model" value={speechModelSummary} />
      </PanelSection>

      <PanelSection>
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={openSettingsRoute}>
            Open Settings
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}
