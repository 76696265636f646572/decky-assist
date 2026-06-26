/**
 * Capture a clean, full-screen screenshot by getting the Quick Access Menu and
 * on-screen keyboard out of the frame without the slow close/reopen animations.
 *
 * - The QAM is a side panel that *overlays* the screen without resizing it, so
 *   it's enough to dim it to transparent for the capture and restore it after
 *   (gamescope composites whatever each window currently renders). No close /
 *   reopen, so the user stays on the same tab with no visual churn.
 * - The keyboard, when a game is running, *shrinks the game view* to make room.
 *   So it can't merely be hidden — it must actually be dismissed (by blurring
 *   the focused field) so the game reflows back to fullscreen before we capture.
 */

interface RestorableStyle {
  style: CSSStyleDeclaration;
  previousOpacity: string;
}

function hideViaOpacity(element: HTMLElement | null | undefined, store: RestorableStyle[]): void {
  if (!element) {
    return;
  }
  store.push({ style: element.style, previousOpacity: element.style.getPropertyValue("opacity") });
  element.style.setProperty("opacity", "0", "important");
}

/**
 * Dismiss the on-screen keyboard. It is bound to the focused text field, so
 * blurring the focused element — and any inputs in the chat — closes it. `root`
 * is an element from the QAM popup, used to reach the correct document (the
 * plugin module's own `document` is a different realm and would miss it).
 */
function dismissKeyboard(root: HTMLElement | null | undefined): void {
  const doc = root?.ownerDocument ?? null;
  if (!doc) {
    return;
  }
  const active = doc.activeElement as (HTMLElement & { blur?: () => void }) | null;
  if (active && typeof active.blur === "function") {
    active.blur();
  }
  root?.querySelectorAll?.("input, textarea").forEach((element) => {
    if (element instanceof HTMLElement) {
      element.blur();
    }
  });
}

export async function takeCleanScreenshot<T>(
  screenshotFn: () => Promise<T>,
  options: { qamRoot?: HTMLElement | null } = {}
): Promise<T> {
  const hidden: RestorableStyle[] = [];

  try {
    // Dismiss the keyboard so a running game reflows back to fullscreen.
    dismissKeyboard(options.qamRoot);

    // Dim the QAM out of the frame (it overlays, so no gap is left behind).
    const qamDocument = options.qamRoot?.ownerDocument ?? null;
    hideViaOpacity(qamDocument?.documentElement, hidden);

    // Wait for the keyboard to close and the game to reflow to fullscreen
    // before gamescope grabs the frame.
    await new Promise((resolve) => setTimeout(resolve, 300));

    return await screenshotFn();
  } finally {
    for (const { style, previousOpacity } of hidden) {
      style.opacity = previousOpacity;
    }
  }
}
