import { Router } from "@decky/ui";
import { getRunningGame } from "../api";
import type { GameContext } from "../types";

const DISPLAY_STATUS_RUNNING = 4;

type SteamAppsClient = {
  GetRunningAppID?: () => Promise<number>;
};

type SteamAppOverview = {
  display_name?: string;
};

type RunningAppOverview = {
  appid?: string | number;
  display_name?: string;
  display_status?: number;
};

function lookupTitle(appId: number, fallbackTitle?: string | null): string {
  if (fallbackTitle?.trim()) {
    return fallbackTitle;
  }

  const appStore = (window as Window & {
    appStore?: { GetAppOverviewByAppID?: (id: number) => SteamAppOverview | null };
  }).appStore;
  const overview = appStore?.GetAppOverviewByAppID?.(appId);
  return overview?.display_name?.trim() || `App ${appId}`;
}

function fromAppId(appId: number, fallbackTitle?: string | null): GameContext {
  return {
    app_id: appId,
    title: lookupTitle(appId, fallbackTitle),
  };
}

function fromRunningApp(app: RunningAppOverview | undefined): GameContext | null {
  if (!app?.appid) {
    return null;
  }

  const appId = Number(app.appid);
  if (!appId) {
    return null;
  }

  return fromAppId(appId, app.display_name);
}

async function fromSteamClient(): Promise<GameContext | null> {
  const apps = (window as Window & { SteamClient?: { Apps?: SteamAppsClient } }).SteamClient?.Apps;
  const appId = (await apps?.GetRunningAppID?.()) ?? 0;
  if (!appId) {
    return null;
  }
  return fromAppId(appId);
}

function fromRouter(): GameContext | null {
  const main = Router.MainRunningApp;
  const fromMain = fromRunningApp(main);
  if (fromMain) {
    return fromMain;
  }

  const runningApps = Router.RunningApps ?? [];
  const activelyRunning = runningApps.find(
    (app) => app.display_status === DISPLAY_STATUS_RUNNING,
  );
  const fromActive = fromRunningApp(activelyRunning);
  if (fromActive) {
    return fromActive;
  }

  return fromRunningApp(runningApps[0]);
}

export async function resolveGameContext(): Promise<GameContext> {
  try {
    const fromClient = await fromSteamClient();
    if (fromClient) {
      return fromClient;
    }
  } catch {
    // Fall through to other detection methods.
  }

  try {
    const fromRouterState = fromRouter();
    if (fromRouterState) {
      return fromRouterState;
    }
  } catch {
    // Fall through to backend detection.
  }

  try {
    const fromBackend = await getRunningGame();
    if (fromBackend.app_id) {
      return fromAppId(fromBackend.app_id, fromBackend.title);
    }
  } catch {
    // No game detected.
  }

  return { app_id: null, title: "No game detected" };
}
