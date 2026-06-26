import { DropdownItem, PanelSection, PanelSectionRow, SliderField, ToggleField } from "@decky/ui";
import type { SpoilerMode } from "../../types";
import { formatChatExpiryLabel, spoilerOptions } from "./constants";
import type { SettingsForm } from "./useSettingsForm";

export function ChatSettingsPanel({ form }: { form: SettingsForm }) {
  const { settings } = form;

  return (
    <PanelSection title="Chat">
      <PanelSectionRow>
        <DropdownItem
          layout="below"
          label="Spoiler mode"
          description="How much the assistant reveals when answering about a game."
          rgOptions={spoilerOptions}
          selectedOption={settings.spoiler_mode}
          onChange={(option) => form.onDropdown("spoiler_mode", option.data as SpoilerMode)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Enter to send"
          description="Press Enter to send. When off, use the send button."
          checked={settings.enter_to_send}
          onChange={(checked) => form.onToggle("enter_to_send", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <ToggleField
          label="Show reasoning"
          description="Display model thinking while it generates. Thinking expands during reasoning and collapses when the answer streams."
          checked={settings.show_reasoning}
          onChange={(checked) => form.onToggle("show_reasoning", checked)}
        />
      </PanelSectionRow>
      <PanelSectionRow>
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
          onChange={(value) => form.onSlider("chat_expiry_minutes", value)}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}
