import { PanelSection, PanelSectionRow, TextField, ToggleField } from "@decky/ui";
import type { SettingsForm } from "./useSettingsForm";

export function ToolsSettingsPanel({ form }: { form: SettingsForm }) {
  const { settings } = form;

  return (
    <PanelSection title="Tools">
      <PanelSectionRow>
        <ToggleField
          label="Enable web tools"
          description="Allow capable models to search the web and fetch public pages during answers."
          checked={settings.web_tools_enabled}
          onChange={(checked) => form.onToggle("web_tools_enabled", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField
          label="SearXNG Base URL"
          description="Optional. When set, searches use this SearXNG instance before DuckDuckGo fallback."
          value={settings.searxng_base_url}
          disabled={!settings.web_tools_enabled}
          onChange={(event) => form.update("searxng_base_url", event.target.value)}
          onBlur={form.onBlurField}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Enable installed games tool"
          description="Let the assistant search games installed on this Steam Deck."
          checked={settings.installed_games_tool_enabled}
          onChange={(checked) => form.onToggle("installed_games_tool_enabled", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Enable owned games tool"
          description="Let the assistant search your full Steam library, including games not installed locally."
          checked={settings.owned_games_tool_enabled}
          onChange={(checked) => form.onToggle("owned_games_tool_enabled", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Enable launch game tool"
          description="Let the assistant launch games by name or by number from a library list."
          checked={settings.game_launch_tool_enabled}
          disabled={!settings.installed_games_tool_enabled && !settings.owned_games_tool_enabled}
          onChange={(checked) => form.onToggle("game_launch_tool_enabled", checked)}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
