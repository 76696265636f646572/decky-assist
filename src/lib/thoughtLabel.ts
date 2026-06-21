import type { TurnItem } from "../types";

type ReasoningItem = Extract<TurnItem, { kind: "reasoning" }>;

export function formatThoughtDuration(startedAt: number, endedAt: number): string {
  const seconds = Math.max(1, Math.round((endedAt - startedAt) / 1000));
  return `Thought for ${seconds}s`;
}

export function thoughtDisplayLabel(
  item: ReasoningItem,
  options: { isLatestThought: boolean; isStreaming: boolean; now?: number }
): string {
  if (!item.startedAt) {
    return "Thought";
  }

  const end =
    item.endedAt ??
    (options.isLatestThought && options.isStreaming
      ? (options.now ?? Date.now())
      : item.startedAt);

  return formatThoughtDuration(item.startedAt, end);
}
