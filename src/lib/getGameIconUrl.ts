export function getGameIconUrl(appId: number | null): string | null {
  if (!appId) {
    return null;
  }

  const overview = window.appStore?.GetAppOverviewByAppID?.(appId);
  if (!overview) {
    return null;
  }

  return window.appStore?.GetIconURLForApp?.(overview as never) ?? null;
}
