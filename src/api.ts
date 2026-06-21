import { callable } from "@decky/api";
import type {
  AskAssistantResult,
  ChatHistoryMessage,
  GameContext,
  ModelsResult,
  PluginSettings,
  ScreenshotResult,
} from "./types";

export const ASSISTANT_STREAM_EVENT = "assistant_stream";

export const getSettings = callable<[], PluginSettings>("get_settings");
export const saveSettings = callable<[PluginSettings], PluginSettings>("save_settings");
export const fetchProviderModels = callable<[], ModelsResult>("fetch_provider_models");
export const testProviderConnection = callable<[], { ok: boolean; message: string }>(
  "test_provider_connection"
);
export const captureScreenshot = callable<[], ScreenshotResult>("capture_screenshot");
export const getRunningGame = callable<[], GameContext>("get_running_game");
export const askAssistant = callable<
  [
    question: string,
    includeScreenshot: boolean,
    gameContext: GameContext | null,
    conversationId: string | null,
    history: ChatHistoryMessage[],
    requestId: string | null,
  ],
  AskAssistantResult
>("ask_assistant");
