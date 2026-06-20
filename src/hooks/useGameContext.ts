import { useEffect, useState } from "react";
import { resolveGameContext } from "../lib/resolveGameContext";
import type { GameContext } from "../types";

export function useGameContext(): GameContext {
  const [context, setContext] = useState<GameContext>({
    app_id: null,
    title: "No game detected",
  });

  useEffect(() => {
    let cancelled = false;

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

    refresh();
    const interval = window.setInterval(refresh, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  return context;
}
