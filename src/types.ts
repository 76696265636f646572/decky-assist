export type SpoilerMode = "hint" | "balanced" | "direct";

export type GameLibraryFilter = "installed" | "all";

export interface LibraryGameEntry {
  app_id: number;
  title: string;
  installed: boolean;
}

export interface PluginSettings {
  base_url: string;
  api_key: string;
  model: string;
  screenshot_default: boolean;
  screenshot_on_followup: boolean;
  show_screenshot_in_chat: boolean;
  spoiler_mode: SpoilerMode;
  verify_ssl: boolean;
  litellm_conversation_tracking: boolean;
  chat_expiry_minutes: number;
  enter_to_send: boolean;
  show_reasoning: boolean;
  web_tools_enabled: boolean;
  searxng_base_url: string;
  installed_games_tool_enabled: boolean;
  owned_games_tool_enabled: boolean;
  game_launch_tool_enabled: boolean;
  voice_input_enabled: boolean;
  voice_continue_after_send: boolean;
  voice_follow_up_listen_seconds: number;
  voice_model_name: string;
  voice_model_path: string;
}

export interface GameContext {
  app_id: number | null;
  title: string;
}

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  usedScreenshot?: boolean;
  screenshotBase64?: string;
  reasoning?: string;
  isStreaming?: boolean;
  reasoningExpanded?: boolean;
  toolCalls?: ToolCallStep[];
  toolCallsExpanded?: boolean;
  turnItems?: TurnItem[];
}

export type TurnItem =
  | {
      kind: "reasoning";
      id: string;
      text: string;
      expanded?: boolean;
      startedAt?: number;
      endedAt?: number;
    }
  | {
      kind: "tool";
      step: ToolCallStep;
    };

export interface AskAssistantResult {
  answer: string;
  reasoning?: string | null;
  used_screenshot: boolean;
  model: string;
  game_context: GameContext & { has_screenshot?: boolean };
}

export interface AssistantStreamEvent {
  request_id: string;
  type: "reasoning" | "content" | "tool_start" | "tool_result";
  delta?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  label?: string;
  output?: string;
  is_error?: boolean;
}

export interface ToolCallStep {
  id: string;
  name: string;
  label: string;
  input?: Record<string, unknown>;
  output?: string;
  isError?: boolean;
  status: "running" | "complete";
}

export interface VoiceRecordingResult {
  recording: boolean;
  transcript?: string;
  no_speech_timeout?: boolean;
}

export interface VoiceRecordingStatusResult {
  recording: boolean;
  auto_stopped: boolean;
  level: number;
}

export interface VoiceRecordingLevelEvent {
  auto_stopped: boolean;
}

export interface VoiceModelInfo {
  name: string;
  label: string;
  language: string;
  size_mb: number;
  slow_on_steam_deck: boolean;
  downloaded: boolean;
  path: string | null;
}

export interface VoiceModelsResult {
  models: VoiceModelInfo[];
}

export interface VoiceModelDownloadResult {
  name: string;
  path: string;
}

export interface VoiceModelDownloadProgress {
  name: string;
  phase?: "download" | "extract";
  downloaded_bytes: number;
  total_bytes: number;
  percent: number | null;
}

export interface ScreenshotResult {
  success: boolean;
  image_base64: string | null;
  error: string | null;
}

export interface ModelsResult {
  models: string[];
}
