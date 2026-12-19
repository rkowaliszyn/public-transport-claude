// Local storage on the device: IndexedDB through idb-keyval. The UI reads and writes here first; sync runs in the background.
import { createStore, get, set } from 'idb-keyval';

const store = createStore('rytmy', 'kv');

export async function dbGet<T>(key: string, fallback: T): Promise<T> {
  try {
    const v = await get<T>(key, store);
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

const pending = new Map<string, ReturnType<typeof setTimeout>>();
/** Debounced write so rapid edits (typing a note) do not hammer IndexedDB. */
export function dbSet(key: string, value: unknown, delay = 150): void {
  clearTimeout(pending.get(key));
  pending.set(
    key,
    setTimeout(() => {
      pending.delete(key);
      void set(key, value, store).catch(() => undefined);
    }, delay),
  );
}

/** Flush all pending writes immediately (called when the page is hidden). */
export function dbFlush(values: Record<string, unknown>): void {
  for (const [k, t] of pending) {
    clearTimeout(t);
    pending.delete(k);
    if (k in values) void set(k, values[k], store).catch(() => undefined);
  }
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
