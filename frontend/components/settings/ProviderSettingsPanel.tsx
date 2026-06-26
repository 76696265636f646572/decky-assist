import {
  ButtonItem,
  DropdownItem,
  DropdownOption,
  Focusable,
  PanelSection,
  PanelSectionRow,
  TextField,
  ToggleField,
} from "@decky/ui";
import { useMemo, useState, type CSSProperties } from "react";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import type { SettingsForm } from "./useSettingsForm";

export function ProviderSettingsPanel({ form }: { form: SettingsForm }) {
  const { settings, models, busy } = form;
  const [showApiKey, setShowApiKey] = useState(false);

  const modelOptions = useMemo<DropdownOption[]>(
    () => models.map((model) => ({ data: model, label: model })),
    [models]
  );

  return (
    <PanelSection title="Provider">
      <PanelSectionRow>
        <TextField
          label="Base URL"
          description="OpenAI-compatible endpoint, e.g. http://127.0.0.1:11434/v1"
          value={settings.base_url}
          onChange={(event) => form.update("base_url", event.target.value)}
          onBlur={form.onBlurField}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField
          label="API Key"
          description="Optional for local providers"
          value={settings.api_key}
          style={
            { WebkitTextSecurity: showApiKey ? "none" : "disc" } as CSSProperties
          }
          onChange={(event) => form.update("api_key", event.target.value)}
          onBlur={form.onBlurField}
          inlineControls={
            <Focusable
              onActivate={() => setShowApiKey((visible) => !visible)}
              style={{
                // Absolute so the eye leaves the flex flow: the input fills the
                // full field width (no reserved gutter) and the eye overlays its
                // right edge, vertically centered.
                position: "absolute",
                right: "8px",
                top: "50%",
                transform: "translateY(-50%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "4px",
                cursor: "pointer",
                color: "#ffffff",
              }}
              aria-label={showApiKey ? "Hide API key" : "Show API key"}
            >
              {showApiKey ? <FaEyeSlash /> : <FaEye />}
            </Focusable>
          }
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Verify SSL certificates"
          description="Turn off only for self-signed or local HTTPS endpoints."
          checked={settings.verify_ssl}
          onChange={(checked) => form.onToggle("verify_ssl", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy} onClick={form.onFetchModels}>
          Fetch Models
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <DropdownItem
          layout="below"
          label="LLM Model"
          description="Chat model from your configured provider."
          rgOptions={modelOptions.length ? modelOptions : [{ data: "", label: "Fetch models first" }]}
          selectedOption={settings.model || ""}
          onChange={form.onModelChange}
          strDefaultLabel="Select model"
          disabled={busy}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy} onClick={form.onTestConnection}>
          Test Connection
        </ButtonItem>
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="LiteLLM conversation tracking"
          description="Send litellm_session_id on chat requests so LiteLLM proxies can group turns into one conversation."
          checked={settings.litellm_conversation_tracking}
          onChange={(checked) => form.onToggle("litellm_conversation_tracking", checked)}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
