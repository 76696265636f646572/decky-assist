import { definePlugin, routerHook } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { FaCog } from "react-icons/fa";
import { SettingsRouter } from "./components/settings/SettingsRouter";
import { SettingsSummaryPanel } from "./components/settings/SettingsSummaryPanel";
import { SETTINGS_ROUTE } from "./lib/openSettingsRoute";
import { registerChatTab, unregisterChatTab } from "./lib/registerChatTab";

export default definePlugin(() => {
  registerChatTab();
  routerHook.addRoute(SETTINGS_ROUTE, SettingsRouter, { exact: true });

  return {
    name: "Decky Assist",
    titleView: <div className={staticClasses.Title}>Decky Assist Settings</div>,
    content: <SettingsSummaryPanel />,
    icon: <FaCog />,
    onDismount() {
      unregisterChatTab();
      routerHook.removeRoute(SETTINGS_ROUTE);
    },
  };
});
