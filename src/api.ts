import { callable } from "@decky/api";
import type {
  AskAssistantResult,
  ChatHistoryMessage,
  GameContext,
  LibraryGameEntry,
  ModelsResult,
  PluginSettings,
  ScreenshotResult,
  VoiceModelDownloadResult,
  VoiceModelsResult,
  VoiceRecordingResult,
  VoiceRecordingStatusResult,
} from "./types";

export const ASSISTANT_STREAM_EVENT = "assistant_stream";
export const LAUNCH_STEAM_GAME_EVENT = "launch_steam_game";
export const VOICE_MODEL_DOWNLOAD_EVENT = "voice_model_download";
export const VOICE_RECORDING_LEVEL_EVENT = "voice_recording_level";

export const getSettings = callable<[], PluginSettings>("get_settings");
export const saveSettings = callable<[PluginSettings], PluginSettings>("save_settings");
export const fetchProviderModels = callable<[], ModelsResult>("fetch_provider_models");
export const testProviderConnection = callable<[], { ok: boolean; message: string }>(
  "test_provider_connection"
);
export const captureScreenshot = callable<[qamCropWidth?: number], ScreenshotResult>(
  "capture_screenshot"
);
export const getRunningGame = callable<[], GameContext>("get_running_game");
export const startVoiceRecording = callable<[followUp?: boolean], VoiceRecordingResult>(
  "start_voice_recording"
);
export const stopVoiceRecording = callable<[], VoiceRecordingResult>("stop_voice_recording");
export const getVoiceRecordingStatus = callable<[], VoiceRecordingStatusResult>(
  "get_voice_recording_status"
);
export const listVoiceModels = callable<[], VoiceModelsResult>("list_voice_models");
export const downloadVoiceModel = callable<[name: string], VoiceModelDownloadResult>(
  "download_voice_model"
);
export const askAssistant = callable<
  [
    question: string,
    includeScreenshot: boolean,
    gameContext: GameContext | null,
    conversationId: string | null,
    history: ChatHistoryMessage[],
    requestId: string | null,
    libraryGames: LibraryGameEntry[],
    qamCropWidth?: number,
    screenshotBase64?: string | null,
  ],
  AskAssistantResult
>("ask_assistant");
