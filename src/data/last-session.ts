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

/** How long after the app was put away the file that was open comes back. */
export const REOPEN_WINDOW_MS = 60 * 60 * 1000;

/** What the app was showing when it was last put away. */
export interface LastSession {
  /** When the app was put away: integer milliseconds since the Unix epoch. */
  at: number;
  /** The file that was on screen at that moment; absent when the user was on the list. */
  openFileId?: string;
}

/** The stored last session, or `undefined` when the app has never been put away (or the value is unusable). */
export function loadLastSession(): LastSession | undefined {
  const stored = getItem('lastSession');
  if (typeof stored !== 'object' || stored === null) return undefined;
  const { at, openFileId } = stored as Record<string, unknown>;
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0) return undefined;
  const session: LastSession = { at };
  const cleanId = typeof openFileId === 'string' ? openFileId.trim() : '';
  if (cleanId) session.openFileId = cleanId;
  return session;
}

/** Remember that the app was put away at `now` (default: right now), with `openFileId` on screen when there was one. */
export function recordAppPutAway(openFileId?: string, now: number = Date.now()): void {
  const session: LastSession = { at: now };
  const cleanId = openFileId?.trim();
  if (cleanId) session.openFileId = cleanId;
  setItem('lastSession', session);
}

/**
 * Pure: the file to reopen when the app comes back, or `undefined` to start on
 * the file list.
 *
 * The file that was on screen when the app was put away, as long as that was
 * less than REOPEN_WINDOW_MS ago. A session with no file open — or no session
 * at all, i.e. the app has never been put away — has nothing to bring back.
 */
export function fileToResume(session: LastSession | undefined, now: number = Date.now()): string | undefined {
  if (!session?.openFileId) return undefined;
  return now - session.at < REOPEN_WINDOW_MS ? session.openFileId : undefined;
}
