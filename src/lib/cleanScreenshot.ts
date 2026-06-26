import { Navigation, Router } from "@decky/ui";
import { DECKY_ASSIST_CHAT_TAB_ID } from "./qamTabId";

/**
 * Dismiss the Steam on-screen keyboard. It is bound to the focused text field
 * and hides when that field is blurred. The QAM (and the chat input) render in
 * a separate popup document, so we must blur within THAT document — the plugin
 * module's own `document` is a different realm and blurring there misses the
 * keyboard. `root` is an element from the QAM popup (the chat shell), used to
 * reach the correct document and the chat's input fields.
 */
function dismissKeyboard(root: HTMLElement | null): void {
  const doc = root?.ownerDocument ?? document;
  const active = doc.activeElement as (HTMLElement & { blur?: () => void }) | null;
  if (active && typeof active.blur === "function") {
    active.blur();
  }
  root?.querySelectorAll?.("input, textarea").forEach((el) => {
    if (el instanceof HTMLElement) {
      el.blur();
    }
  });
}

/**
 * Hide the Quick Access Menu and on-screen keyboard, run a screenshot capture,
 * then reopen the menu on the Assist tab. Capturing while the QAM and keyboard
 * are closed yields a full-screen image, so no right-edge crop is needed.
 *
 * Uses the official @decky/ui navigation API (`Router.CloseSideMenus` /
 * `Navigation.OpenQuickAccessMenu`) rather than poking the SteamUI store
 * directly — the store shape is not stable across Steam builds, and an earlier
 * `executeInTab("SP", …)` approach hung indefinitely because "SP" is not a
 * resolvable tab. Reopening with the Assist tab id puts the user back where
 * they sent from so the streamed response is visible. Hiding is best-effort:
 * if the API is unavailable the capture still proceeds rather than blocking.
 */
export async function takeCleanScreenshot<T>(
  screenshotFn: () => Promise<T>,
  options: { blurRoot?: HTMLElement | null } = {}
): Promise<T> {
  const canClose = typeof Router?.CloseSideMenus === "function";
  const canReopen = typeof Navigation?.OpenQuickAccessMenu === "function";

  const root = options.blurRoot ?? null;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  try {
    dismissKeyboard(root);

    if (canClose) {
      Router.CloseSideMenus();
    }

    // Let the QAM close. Blur again afterwards in case focus (and thus the
    // keyboard) was restored during the close, then let that animation settle.
    await wait(300);
    dismissKeyboard(root);
    await wait(250);

    return await screenshotFn();
  } finally {
    if (canClose && canReopen) {
      try {
        // The Assist tab is a custom QAM tab id, outside the QuickAccessTab enum.
        Navigation.OpenQuickAccessMenu(DECKY_ASSIST_CHAT_TAB_ID as never);
      } catch {
        Navigation.OpenQuickAccessMenu();
      }
    }
  }
}
