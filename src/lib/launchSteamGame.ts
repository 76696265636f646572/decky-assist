import { executeInTab, toaster } from "@decky/api";

type SteamAppsClient = {
  RunGame?: (appId: string, launchOptions: string, param2: number, launchSource: number) => void;
};

function getSteamAppsClients(): SteamAppsClient[] {
  const clients: SteamAppsClient[] = [];
  const seen = new Set<SteamAppsClient>();

  const windows: Array<Window | null | undefined> = [
    window,
    window.opener as Window | null,
    window.parent !== window ? window.parent : null,
  ];

  for (const win of windows) {
    if (!win) {
      continue;
    }
    const apps = (win as Window & { SteamClient?: { Apps?: SteamAppsClient } }).SteamClient?.Apps;
    if (apps?.RunGame && !seen.has(apps)) {
      seen.add(apps);
      clients.push(apps);
    }
  }

  return clients;
}

function runGameOnClient(apps: SteamAppsClient, appId: number): void {
  apps.RunGame!(String(appId), "", 0, 0);
}

async function launchViaExecuteInTab(appId: number): Promise<boolean> {
  const expression = `(function(){try{if(typeof SteamClient!=="undefined"&&SteamClient.Apps&&SteamClient.Apps.RunGame){SteamClient.Apps.RunGame("${appId}","",0,0);return true;}}catch(e){}return false;})()`;

  for (const tab of ["SharedJSContext", "QuickAccess"]) {
    try {
      const result = await executeInTab(tab, false, expression);
      if (result?.success && result?.result === true) {
        return true;
      }
    } catch {
      // Try the next Steam tab context.
    }
  }

  return false;
}

export function appIdFromLaunchTool(
  input?: Record<string, unknown>,
  output?: string | null
): number | null {
  const fromInput = Number(input?.app_id);
  if (Number.isFinite(fromInput) && fromInput > 0) {
    return fromInput;
  }

  const match = output?.match(/app ID (\d+)/i);
  if (!match) {
    return null;
  }

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function launchSteamGame(appId: number): Promise<boolean> {
  if (!Number.isFinite(appId) || appId <= 0) {
    return false;
  }

  for (const apps of getSteamAppsClients()) {
    try {
      runGameOnClient(apps, appId);
      return true;
    } catch {
      // Try the next SteamClient.Apps instance.
    }
  }

  return launchViaExecuteInTab(appId);
}

export async function handleLaunchRequest(appId: number): Promise<void> {
  if (!Number.isFinite(appId) || appId <= 0) {
    return;
  }

  const launched = await launchSteamGame(appId);
  if (!launched) {
    toaster.toast({
      title: "Launch failed",
      body: "Could not launch the game via Steam. Try launching from your library.",
    });
  }
}
