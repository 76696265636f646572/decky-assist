/** Width of the open Quick Access Menu overlay, for screenshot cropping. */
export function measureQamWidth(root: HTMLElement | null): number {
  if (!root) {
    return 0;
  }

  let element: HTMLElement | null = root;
  let width = 0;

  while (element) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && rect.right >= window.innerWidth - 1) {
      width = Math.max(width, rect.width);
    }
    element = element.parentElement;
  }

  return Math.round(width);
}
