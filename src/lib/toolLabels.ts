import type { ToolCallStep } from "../types";

function quoted(value: string): string {
  const trimmed = value.trim();
  return trimmed ? `"${trimmed}"` : "";
}

function hostFromUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    return "";
  }
  try {
    return new URL(trimmed).hostname;
  } catch {
    try {
      return new URL(`https://${trimmed}`).hostname;
    } catch {
      return trimmed.split("/")[0] ?? trimmed;
    }
  }
}

export function isCompactToolStep(step: ToolCallStep): boolean {
  return step.name === "web_search" || step.name === "web_fetch";
}

export function toolStepDisplayLabel(step: ToolCallStep): string {
  if (step.name === "web_search") {
    const query = String(step.input?.query ?? "").trim();
    const target = quoted(query) || "the web";
    if (step.status === "running") {
      return `Searching for ${target}`;
    }
    if (step.isError) {
      return `Search failed for ${target}`;
    }
    return `Searched for ${target}`;
  }

  if (step.name === "web_fetch") {
    const host = hostFromUrl(String(step.input?.url ?? ""));
    const target = quoted(host) || "page";
    if (step.status === "running") {
      return `Reading ${target}`;
    }
    if (step.isError) {
      return `Read failed for ${target}`;
    }
    return `Read ${target}`;
  }

  return step.label;
}

export function shouldShowToolOutput(step: ToolCallStep): boolean {
  return !isCompactToolStep(step);
}
