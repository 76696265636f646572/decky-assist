import { Navigation, Router } from "@decky/ui";

function normalizeHttpUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function openExternalUrl(url: string): boolean {
  const normalized = normalizeHttpUrl(url);
  if (!normalized) {
    return false;
  }

  try {
    if (typeof Navigation.NavigateToExternalWeb === "function") {
      Navigation.NavigateToExternalWeb(normalized);
      return true;
    }
  } catch {
    // Fall through to deprecated Router API.
  }

  try {
    if (typeof Router.NavigateToExternalWeb === "function") {
      Router.NavigateToExternalWeb(normalized);
      return true;
    }
  } catch {
    // Fall through to window.open for dev/desktop.
  }

  window.open(normalized, "_blank", "noopener,noreferrer");
  return true;
}
