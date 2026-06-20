import { staticClasses } from "@decky/ui";
import { createElement } from "react";
import { FaComments } from "react-icons/fa";
import { ChatTab } from "../components/ChatTab";

export const DECKY_ASSIST_CHAT_TAB_ID = 10_001;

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

export function registerChatTab(): void {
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
