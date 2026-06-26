import { PanelSection, PanelSectionRow, ToggleField } from "@decky/ui";
import type { SettingsForm } from "./useSettingsForm";

export function ScreenshotsSettingsPanel({ form }: { form: SettingsForm }) {
  const { settings, screenshotEnabled } = form;

  return (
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
          onChange={(checked) => form.onToggle("screenshot_default", checked)}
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
          onChange={(checked) => form.onToggle("screenshot_on_followup", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show screenshot in chat"
          description={
            screenshotEnabled
              ? "Display the captured screenshot on your message after sending."
              : "Configure a provider base URL to enable screenshot options."
          }
          checked={settings.show_screenshot_in_chat}
          disabled={!screenshotEnabled}
          onChange={(checked) => form.onToggle("show_screenshot_in_chat", checked)}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
