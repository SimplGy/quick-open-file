/**
 * Last-session marker: when the app was last put away, and which file was on
 * screen at that moment.
 *
 * Headless data layer — no DOM, no UI. The signed-in landing screen depends on
 * it: less than REOPEN_WINDOW_MS (one hour) after the app was put away, the
 * file that was open then comes back; an hour or more ago, or with no file open
 * when the app was put away, the app starts fresh on the file list with the
 * search box focused. Stamping the moment the app is put away — instead of
 * every time it opens — keeps a stray "visible" event during one open from
 * looking like a short gap. `fileToResume()` is pure so the window can be
 * tested without freezing the clock. Persistence goes through `./localstore`,
 * which owns the key.
 */
import { getItem, setItem } from './localstore';

export const RESET_AFTER_MS = 60 * 60 * 1000;

export function loadLastPutAwayAt(): number | undefined {
  const stored = getItem('lastSession');
  return typeof stored === 'number' && Number.isInteger(stored) && stored >= 0 ? stored : undefined;
}

export function recordAppPutAway(now: number = Date.now()): void {
  setItem('lastSession', now);
}

export function needsUrlReset(now: number = Date.now()): boolean {
  const lastPutAwayAt = loadLastPutAwayAt();
  return lastPutAwayAt !== undefined && now - lastPutAwayAt >= RESET_AFTER_MS;
}
