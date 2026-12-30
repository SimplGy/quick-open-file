/**
 * App-open marker: when the user last opened the app.
 *
 * Headless data layer — no DOM, no UI. The signed-in landing screen depends on
 * how long the app has been closed: less than REOPEN_WINDOW_MS (one hour) ago
 * it picks up where the user left off, an hour or more ago it starts fresh on
 * the file list with the search box focused. `shouldResumeLastFile()` is pure
 * so the boundary can be tested without freezing the clock. Persistence goes
 * through `./localstore`, which owns the key.
 */
import { getItem, setItem } from './localstore';

/** How long after the app was last opened it still counts as "the same session". */
export const REOPEN_WINDOW_MS = 60 * 60 * 1000;

/** Epoch ms of the last time the app was opened; `undefined` when never opened (or unreadable). */
export function loadLastOpenedAt(): number | undefined {
  const stored = getItem('lastOpenedAt');
  return typeof stored === 'number' && Number.isInteger(stored) && stored >= 0 ? stored : undefined;
}

/** Remember that the app was opened at `now` (default: right now), so the next open knows how long it has been. */
export function recordAppOpened(now: number = Date.now()): void {
  setItem('lastOpenedAt', now);
}

/**
 * Pure: was the app last opened less than REOPEN_WINDOW_MS ago?
 *
 * `true` — within the hour, so the app resumes what the user was doing.
 * `false` — an hour or more has passed, or the app has never been opened
 * before (no stored timestamp): the app starts fresh on the file list.
 */
export function shouldResumeLastFile(lastOpenedAt: number | undefined, now: number = Date.now()): boolean {
  return lastOpenedAt !== undefined && now - lastOpenedAt < REOPEN_WINDOW_MS;
}
