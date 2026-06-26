import { addEventListener } from "@decky/api";
import { staticClasses } from "@decky/ui";
import { createElement } from "react";
import { FaComments } from "react-icons/fa";
import { LAUNCH_STEAM_GAME_EVENT } from "../api";
import { ChatTab } from "../components/ChatTab";
import { handleLaunchRequest } from "./launchSteamGame";
import { DECKY_ASSIST_CHAT_TAB_ID } from "./qamTabId";

export { DECKY_ASSIST_CHAT_TAB_ID };

declare global {
  interface Window {
    __TABS_HOOK_INSTANCE?: {
      add: (tab: {
        id: number;
        title: unknown;
        content: unknown;
        icon: unknown;
      }) => void;
      removeById: (id: number) => void;
    };
  }
}

let launchListenerRegistered = false;

function ensureLaunchListener(): void {
  if (launchListenerRegistered) {
    return;
  }

  addEventListener(LAUNCH_STEAM_GAME_EVENT, (event: { app_id?: number }) => {
    void handleLaunchRequest(Number(event?.app_id ?? 0));
  });
  launchListenerRegistered = true;
}

export function registerChatTab(): void {
  ensureLaunchListener();

  window.__TABS_HOOK_INSTANCE?.add({
    id: DECKY_ASSIST_CHAT_TAB_ID,
    title: createElement("div", { className: staticClasses.Title }, "Assist"),
    content: createElement(ChatTab),
    icon: createElement(FaComments),
  });
}

export function unregisterChatTab(): void {
  window.__TABS_HOOK_INSTANCE?.removeById(DECKY_ASSIST_CHAT_TAB_ID);
}
