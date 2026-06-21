export type SpoilerMode = "hint" | "balanced" | "direct";

export interface PluginSettings {
  base_url: string;
  api_key: string;
  model: string;
  screenshot_default: boolean;
  screenshot_on_followup: boolean;
  spoiler_mode: SpoilerMode;
  verify_ssl: boolean;
  litellm_conversation_tracking: boolean;
  chat_expiry_minutes: number;
  enter_to_send: boolean;
  show_reasoning: boolean;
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
  reasoning?: string;
  isStreaming?: boolean;
  reasoningExpanded?: boolean;
}

export interface AskAssistantResult {
  answer: string;
  reasoning?: string | null;
  used_screenshot: boolean;
  model: string;
  game_context: GameContext & { has_screenshot?: boolean };
}

export interface AssistantStreamEvent {
  request_id: string;
  type: "reasoning" | "content";
  delta: string;
}

export interface ScreenshotResult {
  success: boolean;
  image_base64: string | null;
  error: string | null;
}

export interface ModelsResult {
  models: string[];
}
