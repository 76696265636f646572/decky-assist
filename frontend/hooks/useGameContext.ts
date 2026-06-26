import { useEffect, useState } from "react";
import { resolveGameContext } from "../lib/resolveGameContext";
import type { GameContext } from "../types";

type SteamAppsClient = {
  RegisterForGameActionStart?: (
    callback: (gameActionId: number, appId: string, action: string) => void
  ) => { unregister: () => void };
  RegisterForGameActionEnd?: (
    callback: (gameActionId: number) => void
  ) => { unregister: () => void };
};

export function useGameContext(): GameContext {
  const [context, setContext] = useState<GameContext>({
    app_id: null,
    title: "No game detected",
  });

  useEffect(() => {
    let cancelled = false;
    const unregisterCallbacks: Array<() => void> = [];

    const refresh = async () => {
      try {
        const next = await resolveGameContext();
        if (!cancelled) {
          setContext(next);
        }
      } catch {
        if (!cancelled) {
          setContext({ app_id: null, title: "No game detected" });
        }
      }
    };

    try {
      const apps = (window as Window & { SteamClient?: { Apps?: SteamAppsClient } }).SteamClient
        ?.Apps;
      if (apps?.RegisterForGameActionStart && apps.RegisterForGameActionEnd) {
        unregisterCallbacks.push(
          apps.RegisterForGameActionStart(() => {
            void refresh();
          }).unregister
        );
        unregisterCallbacks.push(
          apps.RegisterForGameActionEnd(() => {
            void refresh();
          }).unregister
        );
      }
    } catch {
      // Fall back to polling only.
    }

    refresh();
    const interval = window.setInterval(refresh, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      for (const unregister of unregisterCallbacks) {
        try {
          unregister();
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, []);

  return context;
}
