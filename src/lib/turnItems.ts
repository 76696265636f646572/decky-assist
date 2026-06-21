import type { ToolCallStep, TurnItem } from "../types";

export function appendReasoningTurn(items: TurnItem[], delta: string): TurnItem[] {
  if (!delta) {
    return items;
  }

  const last = items[items.length - 1];
  if (last?.kind === "reasoning") {
    return [
      ...items.slice(0, -1),
      {
        ...last,
        text: last.text + delta,
      },
    ];
  }

  return [
    ...items,
    {
      kind: "reasoning",
      id: crypto.randomUUID(),
      text: delta,
    },
  ];
}

export function upsertToolTurn(items: TurnItem[], step: ToolCallStep): TurnItem[] {
  const index = items.findIndex((item) => item.kind === "tool" && item.step.id === step.id);
  if (index >= 0) {
    const next = [...items];
    next[index] = { kind: "tool", step };
    return next;
  }

  return [...items, { kind: "tool", step }];
}

export function hasTurnActivity(items: TurnItem[] | undefined): boolean {
  if (!items?.length) {
    return false;
  }

  return items.some(
    (item) => item.kind === "tool" || (item.kind === "reasoning" && item.text.trim().length > 0)
  );
}

export function reasoningFromTurnItems(items: TurnItem[]): string {
  return items
    .filter((item): item is Extract<TurnItem, { kind: "reasoning" }> => item.kind === "reasoning")
    .map((item) => item.text)
    .join("");
}

export function toolCallsFromTurnItems(items: TurnItem[]): ToolCallStep[] {
  return items
    .filter((item): item is Extract<TurnItem, { kind: "tool" }> => item.kind === "tool")
    .map((item) => item.step);
}

export function legacyTurnItems(reasoning?: string, toolCalls?: ToolCallStep[]): TurnItem[] {
  const items: TurnItem[] = [];
  if (reasoning?.trim()) {
    items.push({
      kind: "reasoning",
      id: crypto.randomUUID(),
      text: reasoning,
    });
  }
  for (const step of toolCalls ?? []) {
    items.push({ kind: "tool", step });
  }
  return items;
}
