import { Navigation, Router } from "@decky/ui";

export const SETTINGS_ROUTE = "/decky-assist-settings";

/**
 * Close the quick access menu and navigate to the fullscreen settings route.
 * Prefers the modern `Navigation` API and falls back to the deprecated
 * `Router` for older SteamUI builds (same pattern as openExternalUrl).
 */
export function openSettingsRoute(): void {
  try {
    if (typeof Navigation.CloseSideMenus === "function") {
      Navigation.CloseSideMenus();
      Navigation.Navigate(SETTINGS_ROUTE);
      return;
    }
  } catch {
    // Fall through to deprecated Router API.
  }

  Router.CloseSideMenus();
  Router.Navigate(SETTINGS_ROUTE);
}
