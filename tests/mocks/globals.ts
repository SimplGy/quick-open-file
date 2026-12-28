import { vi } from 'vitest';

export const APP_URL = 'https://www.simple.gy/quick-open-file/';

/**
 * In-memory Web Storage for tests.
 * Node 25 ships an experimental global `localStorage` (no methods unless
 * `--localstorage-file` is set), so tests install this instead.
 */
export function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

/** Installs fresh in-memory `localStorage` + `sessionStorage` globals. */
export function stubStorage(): void {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
}

/**
 * Stubs the `location` and `history` globals with a controllable fake so tests can
 * set the URL (e.g. an OAuth callback `?code=...&state=...`) and assert on
 * `location.assign` / `history.replaceState` without real navigation.
 */
export function stubGlobals(initialUrl = APP_URL) {
  let href = initialUrl;
  const assign = vi.fn((next: string) => {
    href = new URL(next, href).toString();
  });
  const replaceStateCalls: string[] = [];

  const location = {
    get href() {
      return href;
    },
    get search() {
      return new URL(href).search;
    },
    get origin() {
      return new URL(href).origin;
    },
    get pathname() {
      return new URL(href).pathname;
    },
    assign,
  };

  const history = {
    replaceState(_data: unknown, _title: string, next: string) {
      replaceStateCalls.push(next);
      href = new URL(next, href).toString();
    },
  };

  vi.stubGlobal('location', location);
  vi.stubGlobal('history', history);

  return {
    location,
    assign,
    replaceStateCalls,
    /** Point the fake browser at `${APP_URL}${search}`, e.g. `'?code=X&state=Y'`. */
    setUrl(search = '') {
      href = APP_URL + search;
      replaceStateCalls.length = 0;
      assign.mockClear();
    },
  };
}
