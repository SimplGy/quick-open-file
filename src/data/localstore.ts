/**
 * Persistence service — the one place that knows where the app's data lives.
 *
 * Everything persistent is kept in `localStorage` as JSON. The key names and
 * the encoding stay private to this file, so renaming a key (or swapping the
 * backing store later) is a change here only. Callers address data by a short
 * logical name — `'searchHistory'`, `'openedFiles'`, `'dropboxTokens'`,
 * `'lastSession'`, `'settings'` — and never touch `localStorage` themselves.
 */

/** Logical name -> the actual localStorage key. */
export const STORAGE_KEYS = {
  searchHistory: 'fast-open:searches',
  openedFiles: 'fast-open:opened',
  loadedFiles: 'fast-open:loaded',
  dropboxTokens: 'fast-open:dropbox-tokens',
  lastSession: 'fast-open:last-session',
  settings: 'fast-open:settings',
} as const;

export type StoreKey = keyof typeof STORAGE_KEYS;

/** The parsed JSON stored for `key`, or `undefined` when nothing usable is stored. */
export function getItem(key: StoreKey): unknown {
  const raw = localStorage.getItem(STORAGE_KEYS[key]);
  if (raw == null) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Persist `value` as JSON under `key` (overwrites whatever was there). */
export function setItem(key: StoreKey, value: unknown): void {
  localStorage.setItem(STORAGE_KEYS[key], JSON.stringify(value));
}

/** Delete whatever is stored under `key`. */
export function removeItem(key: StoreKey): void {
  localStorage.removeItem(STORAGE_KEYS[key]);
}

export function clearAllExcept(keep: readonly StoreKey[]): void {
  for (const key of Object.keys(STORAGE_KEYS) as StoreKey[]) {
    if (!keep.includes(key)) removeItem(key);
  }
}

export function clearAll(): void {
  localStorage.clear();
}
