/**
 * Capture a clean, full-screen screenshot by hiding the Quick Access Menu and
 * on-screen keyboard *instantly* (via `opacity: 0`) instead of animating them
 * closed. gamescope composites whatever each window currently renders, so a
 * transparent window is simply excluded from the capture. This avoids the slow
 * close/reopen animations (~550ms) and the visual churn of the QAM sliding away
 * and back — we just dim the overlays for the capture, then restore them, so
 * the user stays on the same tab with the keyboard still up.
 */

interface RestorableStyle {
  style: CSSStyleDeclaration;
  previousOpacity: string;
}

function hideViaOpacity(element: HTMLElement | null | undefined, store: RestorableStyle[]): void {
  if (!element) {
    return;
  }
  store.push({ style: element.style, previousOpacity: element.style.opacity });
  element.style.opacity = "0";
}

/**
 * The on-screen keyboard renders in the Big Picture window (a separate document
 * from the QAM popup), reachable via the SteamUI popup manager.
 */
function getBigPictureDocument(): Document | null {
  try {
    const popups = (window as { g_PopupManager?: { m_mapPopups?: Map<unknown, unknown> } })
      .g_PopupManager?.m_mapPopups;
    if (!popups?.forEach) {
      return null;
    }
    let doc: Document | null = null;
    popups.forEach((popup) => {
      const win = (popup as { window?: Window })?.window;
      if (win?.document?.title === "Steam Big Picture Mode") {
        doc = win.document;
      }
    });
    return doc;
  } catch {
    return null;
  }
}

/**
 * Find the on-screen keyboard's container in the Big Picture document. Its class
 * names are minified and change across Steam builds, so detect it structurally:
 * a full-width element in the lower part of the screen with many descendants
 * (the keys). Only called when the keyboard is actually open.
 */
function findKeyboardContainer(doc: Document): HTMLElement | null {
  const win = doc.defaultView;
  if (!win) {
    return null;
  }
  const width = win.innerWidth;
  const height = win.innerHeight;

  let best: HTMLElement | null = null;
  let bestCount = 0;
  doc.querySelectorAll("div").forEach((element) => {
    const rect = element.getBoundingClientRect();
    if (rect.width >= width * 0.85 && rect.top >= height * 0.35 && rect.height >= height * 0.3) {
      const count = element.querySelectorAll("*").length;
      if (count > 120 && count < 600 && count > bestCount) {
        bestCount = count;
        best = element as HTMLElement;
      }
    }
  });
  return best;
}

export async function takeCleanScreenshot<T>(
  screenshotFn: () => Promise<T>,
  options: { qamRoot?: HTMLElement | null } = {}
): Promise<T> {
  const hidden: RestorableStyle[] = [];

  try {
    // Hide the QAM: its popup is the document the chat UI itself renders into.
    const qamDocument = options.qamRoot?.ownerDocument ?? null;
    hideViaOpacity(qamDocument?.documentElement, hidden);

    // Hide the on-screen keyboard, but only if it is currently open.
    const bigPicture = getBigPictureDocument();
    if (bigPicture?.querySelector('[class~="VirtualKeyboardVisible"]')) {
      hideViaOpacity(findKeyboardContainer(bigPicture), hidden);
    }

    // Give the windows a moment to repaint transparent before gamescope grabs
    // the frame. Much shorter than waiting on close animations.
    await new Promise((resolve) => setTimeout(resolve, 100));

    return await screenshotFn();
  } finally {
    for (const { style, previousOpacity } of hidden) {
      style.opacity = previousOpacity;
    }
  }
}
