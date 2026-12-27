// Safe key/value storage. In some webviews and sandboxed iframes the mere
// access to localStorage throws (opaque origin / blocked storage), which
// used to kill the whole bundle at startup and leave a black screen.
// Every access is guarded and falls back to an in-memory map, so the game
// always boots; persistence is best-effort.
const memory = new Map<string, string>();

export function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

export function storageSet(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* in-memory fallback already saved */
  }
}

export function storageRemove(key: string): void {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
