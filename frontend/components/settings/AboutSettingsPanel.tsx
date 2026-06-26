import { ButtonItem, PanelSection, PanelSectionRow } from "@decky/ui";
import { openExternalUrl } from "../../lib/openExternalUrl";

const GITHUB_URL = "https://github.com/76696265636f646572/decky-assist";
const VERSION = "0.1.0";

export function AboutSettingsPanel() {
  return (
    <PanelSection title="About">
      <PanelSectionRow>
        <div style={{ fontSize: "0.95em", lineHeight: 1.6 }}>
          <div style={{ fontWeight: 600 }}>Decky Assist</div>
          <div style={{ opacity: 0.75 }}>Version {VERSION}</div>
          <div style={{ opacity: 0.75, marginTop: "8px" }}>
            AI game assistant for Decky Loader with OpenAI-compatible local providers.
          </div>
        </div>
      </PanelSectionRow>
      <PanelSectionRow>
        <ButtonItem layout="below" onClick={() => openExternalUrl(GITHUB_URL)}>
          GitHub repository
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
}
