import type { GameLibraryFilter, LibraryGameEntry } from "../types";

const SNAPSHOT_CAP = 500;

type AppOverviewRaw = {
  appid?: string | number;
  appId?: string | number;
  display_name?: string;
  name?: string;
  installed?: boolean;
  is_installed?: boolean;
  m_bInstalled?: boolean;
  bInstalled?: boolean;
  size_on_disk?: number;
  m_nSizeOnDisk?: number;
  rt_last_time_locally_played?: number;
  m_rtLastTimePlayed?: number;
  is_non_steam?: boolean;
  is_steam?: boolean;
  app_type?: number | string;
  m_eAppType?: number;
  local_per_client_data?: { installed?: boolean; is_installed?: boolean };
  per_client_data?: { installed?: boolean; is_installed?: boolean };
};

type CollectionStore = {
  allGamesCollection?: { allApps?: unknown; visibleApps?: unknown; apps?: unknown };
  myGamesCollection?: { allApps?: unknown; visibleApps?: unknown; apps?: unknown };
  allShortcutsCollection?: { allApps?: unknown; visibleApps?: unknown; apps?: unknown };
};

function appIdFrom(raw: unknown): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  if (typeof raw === "string") {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  if (raw && typeof raw === "object") {
    const node = raw as AppOverviewRaw;
    for (const key of ["appid", "appId"] as const) {
      const value = Number(node[key]);
      if (Number.isFinite(value) && value > 0) {
        return value;
      }
    }
  }
  return 0;
}

function isNonSteam(raw: AppOverviewRaw): boolean {
  return (
    !!raw.is_non_steam ||
    raw.is_steam === false ||
    raw.app_type === 1073741824 ||
    raw.m_eAppType === 1073741824 ||
    raw.app_type === "shortcut"
  );
}

function readOptionalBoolean(node: unknown, keys: string[]): boolean | undefined {
  if (!node || typeof node !== "object") {
    return undefined;
  }
  for (const key of keys) {
    const value = (node as Record<string, unknown>)[key];
    if (value !== undefined) {
      return Boolean(value);
    }
  }
  return undefined;
}

function perClientData(raw: AppOverviewRaw): { installed?: boolean; is_installed?: boolean } | null {
  const pcd = raw.local_per_client_data ?? raw.per_client_data;
  if (Array.isArray(pcd)) {
    return pcd[0] ?? null;
  }
  return pcd ?? null;
}

function deriveInstalled(raw: AppOverviewRaw): boolean {
  const explicit = readOptionalBoolean(raw, ["installed", "is_installed", "m_bInstalled", "bInstalled"]);
  if (explicit !== undefined) {
    return explicit;
  }

  const clientData = perClientData(raw);
  if (clientData) {
    const pcdInstalled = readOptionalBoolean(clientData, ["installed", "is_installed"]);
    if (pcdInstalled !== undefined) {
      return pcdInstalled;
    }
  }

  const sizeOnDisk = Number(raw.size_on_disk ?? raw.m_nSizeOnDisk ?? 0);
  if (Number.isFinite(sizeOnDisk) && sizeOnDisk > 0) {
    return true;
  }

  const lastLocal = Number(raw.rt_last_time_locally_played ?? raw.m_rtLastTimePlayed ?? 0);
  if (Number.isFinite(lastLocal) && lastLocal > 0) {
    return true;
  }

  return false;
}

function titleFrom(raw: AppOverviewRaw, appId: number): string {
  const title = raw.display_name?.trim() || raw.name?.trim();
  if (title) {
    return title;
  }

  const overview = window.appStore?.GetAppOverviewByAppID?.(appId) as AppOverviewRaw | null | undefined;
  const fromStore = overview?.display_name?.trim() || overview?.name?.trim();
  return fromStore || `App ${appId}`;
}

function normalizeEntry(raw: unknown): LibraryGameEntry | null {
  const appId = appIdFrom(raw);
  if (!appId) {
    return null;
  }

  let node: AppOverviewRaw =
    raw && typeof raw === "object" ? (raw as AppOverviewRaw) : { appid: appId };

  if (!node.display_name && !node.name) {
    const overview = window.appStore?.GetAppOverviewByAppID?.(appId) as AppOverviewRaw | null | undefined;
    if (overview) {
      node = { ...overview, ...node, appid: appId };
    }
  }

  return {
    app_id: appId,
    title: titleFrom(node, appId),
    installed: deriveInstalled(node),
  };
}

function collectFromValue(value: unknown, out: Map<number, LibraryGameEntry>, includeNonSteam: boolean): void {
  if (!value) {
    return;
  }

  if (typeof value === "number" || typeof value === "string") {
    const entry = normalizeEntry(value);
    if (entry) {
      out.set(entry.app_id, entry);
    }
    return;
  }

  if (value instanceof Set || value instanceof Map) {
    for (const item of value.values()) {
      collectFromValue(item, out, includeNonSteam);
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectFromValue(item, out, includeNonSteam);
    }
    return;
  }

  if (typeof value === "object") {
    const raw = value as AppOverviewRaw;
    if (isNonSteam(raw) && !includeNonSteam) {
      return;
    }
    const entry = normalizeEntry(raw);
    if (entry) {
      out.set(entry.app_id, entry);
    }
  }
}

function collectionApps(collection: { allApps?: unknown; visibleApps?: unknown; apps?: unknown } | undefined): unknown {
  return collection?.allApps ?? collection?.visibleApps ?? collection?.apps;
}

function getCollectionStore(): CollectionStore | null {
  const store = (window as Window & { collectionStore?: CollectionStore }).collectionStore;
  return store ?? null;
}

function gatherLibraryEntries(filter: GameLibraryFilter): Map<number, LibraryGameEntry> {
  const out = new Map<number, LibraryGameEntry>();
  const includeNonSteam = filter === "all";
  const store = getCollectionStore();

  if (store) {
    collectFromValue(collectionApps(store.allGamesCollection), out, true);
    if (includeNonSteam) {
      collectFromValue(collectionApps(store.myGamesCollection), out, true);
      collectFromValue(collectionApps(store.allShortcutsCollection), out, true);
    }
  }

  return out;
}

function applyFilter(entries: LibraryGameEntry[], filter: GameLibraryFilter): LibraryGameEntry[] {
  if (filter === "all") {
    return entries;
  }
  return entries.filter((entry) => entry.installed);
}

export async function listLibraryGames(options: {
  filter: GameLibraryFilter;
}): Promise<LibraryGameEntry[]> {
  try {
    const gathered = applyFilter([...gatherLibraryEntries(options.filter).values()], options.filter);
    gathered.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
    return gathered.slice(0, SNAPSHOT_CAP);
  } catch {
    return [];
  }
}
