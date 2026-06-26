import type { DropdownOption } from "@decky/ui";
import type { PluginSettings } from "../../types";

export const spoilerOptions: DropdownOption[] = [
  { data: "hint", label: "Spoiler-light hints" },
  { data: "balanced", label: "Balanced" },
  { data: "direct", label: "Direct answers" },
];

export const VOICE_FOLLOW_UP_LISTEN_MIN = 3;
export const VOICE_FOLLOW_UP_LISTEN_MAX = 30;

export function formatFollowUpListenLabel(seconds: number): string {
  return seconds === 1 ? "1 second" : `${seconds} seconds`;
}

export function formatChatExpiryLabel(minutes: number): string {
  if (minutes <= 0) {
    return "Never";
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? "1 hour" : `${hours} hours`;
  }
  return `${minutes} minutes`;
}

export const emptySettings: PluginSettings = {
  base_url: "",
  api_key: "",
  model: "",
  screenshot_default: false,
  screenshot_on_followup: false,
  show_screenshot_in_chat: false,
  spoiler_mode: "hint",
  verify_ssl: true,
  litellm_conversation_tracking: false,
  chat_expiry_minutes: 0,
  enter_to_send: true,
  show_reasoning: true,
  web_tools_enabled: false,
  searxng_base_url: "",
  installed_games_tool_enabled: false,
  owned_games_tool_enabled: false,
  game_launch_tool_enabled: false,
  voice_input_enabled: false,
  voice_continue_after_send: false,
  voice_follow_up_listen_seconds: 10,
  voice_model_name: "",
  voice_model_path: "",
};
