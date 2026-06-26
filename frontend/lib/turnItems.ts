import type { ToolCallStep, TurnItem } from "../types";

function finalizeOpenReasoningItems(items: TurnItem[], endedAt = Date.now()): TurnItem[] {
  return items.map((item) => {
    if (item.kind === "reasoning" && item.startedAt && !item.endedAt) {
      return { ...item, endedAt };
    }
    return item;
  });
}

function collapseReasoningItems(items: TurnItem[]): TurnItem[] {
  return finalizeOpenReasoningItems(items).map((item) =>
    item.kind === "reasoning" ? { ...item, expanded: false } : item
  );
}

export function collapseReasoningTurn(items: TurnItem[]): TurnItem[] {
  return collapseReasoningItems(items);
}

export function appendReasoningTurn(items: TurnItem[], delta: string): TurnItem[] {
  if (!delta) {
    return items;
  }

  const last = items[items.length - 1];
  if (last?.kind === "reasoning") {
    let nextDelta = delta;
    if (delta.startsWith(last.text)) {
      nextDelta = delta.slice(last.text.length);
    } else if (last.text.endsWith(delta)) {
      return items;
    }
    if (!nextDelta) {
      return items;
    }
    return [
      ...items.slice(0, -1),
      {
        ...last,
        text: last.text + nextDelta,
        expanded: last.expanded ?? true,
        startedAt: last.startedAt ?? Date.now(),
      },
    ];
  }

  let nextDelta = delta;
  const priorReasoning = reasoningFromTurnItems(items);
  if (priorReasoning && delta.startsWith(priorReasoning)) {
    nextDelta = delta.slice(priorReasoning.length);
  } else {
    const previousSegment = [...items]
      .reverse()
      .find((item): item is Extract<TurnItem, { kind: "reasoning" }> => item.kind === "reasoning");
    if (previousSegment && delta === previousSegment.text) {
      return items;
    }
  }

  if (!nextDelta.trim()) {
    return items;
  }

  return [
    ...collapseReasoningItems(items),
    {
      kind: "reasoning",
      id: crypto.randomUUID(),
      text: nextDelta,
      expanded: true,
      startedAt: Date.now(),
    },
  ];
}

export function toggleReasoningTurn(items: TurnItem[], thoughtId: string): TurnItem[] {
  return items.map((item) => {
    if (item.kind !== "reasoning" || item.id !== thoughtId) {
      return item;
    }
    const expanded = item.expanded ?? true;
    return { ...item, expanded: !expanded };
  });
}

export function upsertToolTurn(items: TurnItem[], step: ToolCallStep): TurnItem[] {
  const index = items.findIndex((item) => item.kind === "tool" && item.step.id === step.id);
  if (index >= 0) {
    const next = [...items];
    next[index] = { kind: "tool", step };
    return next;
  }

  return [...collapseReasoningItems(items), { kind: "tool", step }];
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
      expanded: true,
    });
  }
  for (const step of toolCalls ?? []) {
    items.push({ kind: "tool", step });
  }
  return items;
}
