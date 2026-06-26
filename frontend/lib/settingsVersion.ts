let version = 0;
const listeners = new Set<() => void>();

export function getSettingsVersion(): number {
  return version;
}

export function bumpSettingsVersion(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}

export function subscribeSettingsVersion(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
