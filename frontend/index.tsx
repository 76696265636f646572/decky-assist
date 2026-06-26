import { definePlugin } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { FaCog } from "react-icons/fa";
import { SettingsTab } from "./components/SettingsTab";
import { registerChatTab, unregisterChatTab } from "./lib/registerChatTab";

export default definePlugin(() => {
  registerChatTab();

  return {
    name: "Decky Assist",
    titleView: <div className={staticClasses.Title}>Decky Assist Settings</div>,
    content: <SettingsTab />,
    icon: <FaCog />,
    onDismount() {
      unregisterChatTab();
    },
  };
});
