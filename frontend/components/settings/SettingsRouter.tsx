import { Tabs } from "@decky/ui";
import { useMemo, useState, type ReactNode } from "react";
import { AboutSettingsPanel } from "./AboutSettingsPanel";
import { ChatSettingsPanel } from "./ChatSettingsPanel";
import { HelpSettingsPanel } from "./HelpSettingsPanel";
import { ProviderSettingsPanel } from "./ProviderSettingsPanel";
import { ScreenshotsSettingsPanel } from "./ScreenshotsSettingsPanel";
import { ToolsSettingsPanel } from "./ToolsSettingsPanel";
import { VoiceSettingsPanel } from "./VoiceSettingsPanel";
import { useSettingsForm } from "./useSettingsForm";

interface SettingsTabDef {
  id: string;
  title: string;
  content: ReactNode;
}

export function SettingsRouter() {
  const form = useSettingsForm();
  const [activeTab, setActiveTab] = useState("provider");

  const tabs = useMemo<SettingsTabDef[]>(
    () => [
      { id: "provider", title: "Provider", content: <ProviderSettingsPanel form={form} /> },
      { id: "chat", title: "Chat", content: <ChatSettingsPanel form={form} /> },
      { id: "screens", title: "Screens", content: <ScreenshotsSettingsPanel form={form} /> },
      { id: "tools", title: "Tools", content: <ToolsSettingsPanel form={form} /> },
      { id: "voice", title: "Voice", content: <VoiceSettingsPanel form={form} /> },
      { id: "help", title: "Help", content: <HelpSettingsPanel /> },
      { id: "about", title: "About", content: <AboutSettingsPanel /> },
    ],
    [form]
  );

  return (
    <div
      style={{
        marginTop: "40px",
        height: "calc(100% - 40px)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {form.loading ? (
        <div style={{ padding: "24px" }}>Loading settings…</div>
      ) : (
        <Tabs tabs={tabs} activeTab={activeTab} onShowTab={setActiveTab} />
      )}
    </div>
  );
}
