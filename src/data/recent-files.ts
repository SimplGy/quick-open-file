/**
 * Recent files: the files most recently opened, newest first.
 *
 * Headless data layer — no DOM, no UI. Opening a file pushes it onto the front
 * of the stack (the most recent file has the highest priority), the stack is
 * capped at MAX_RECENT_FILES (oldest evicted on push), and the whole list is
 * persisted as JSON in localStorage, the longest-lived storage the app has.
 * `pushRecentFile()` is pure so the recency/cap rules can be tested directly.
 * The file list screen shows this stack whenever there is no search query.
 *
 * Entries are `FileRef`s (`./types/file.d.ts`): the Dropbox file `id` is the
 * identity, `name` is the pretty file name, `path` is the optional display path,
 * `modifiedAt` is the optional content modification time (Dropbox's
 * `client_modified`), and `lastUpdatedAt` is the epoch-ms timestamp of the last
 * server check. Persistence goes through `./localstore`, which owns the key.
 */
import { getItem, setItem } from './localstore';
import type { FileMetadata } from './types/file';

/** How many recently opened files are kept. Anything older is evicted. */
export const MAX_RECENT_FILES = 30;

/** Trimmed FileRef, or undefined when the entry is unusable (no id/name or no integer lastUpdatedAt). */
export function cleanFileMetadata(entry: unknown): FileMetadata | undefined {
  if (typeof entry !== 'object' || entry === null) return undefined;
  const { id, name, path, modifiedAt, lastUpdatedAt } = entry as Record<string, unknown>;
  const cleanId = typeof id === 'string' ? id.trim() : '';
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanId || !cleanName) return undefined;
  if (typeof lastUpdatedAt !== 'number' || !Number.isInteger(lastUpdatedAt) || lastUpdatedAt < 0) return undefined;
  const file: FileMetadata = { id: cleanId, name: cleanName, lastUpdatedAt };
  const cleanPath = typeof path === 'string' ? path.trim() : '';
  if (cleanPath) file.path = cleanPath;
  if (typeof modifiedAt === 'number' && Number.isInteger(modifiedAt) && modifiedAt >= 0) file.modifiedAt = modifiedAt;
  return file;
}

/**
 * Pure: push `file` onto the front of `files` and return a new array.
 * - trims id, name and path; an empty id or name changes nothing
 * - `lastUpdatedAt` must be an integer millisecond timestamp (≥ 0); it is kept
 *   exactly as given — the clock is the caller's business, not this function's
 * - a file already in the list (same Dropbox id) is moved to the front — with
 *   its name, path, modifiedAt and lastUpdatedAt refreshed — never duplicated,
 *   so a rename or move keeps a single entry
 * - a blank/absent path is stored as no path at all; a `modifiedAt` that is not
 *   an integer millisecond timestamp (≥ 0) is stored as no `modifiedAt` at all
 * - anything past `limit` entries is evicted oldest-first
 */
export function pushRecentFile(files: readonly FileMetadata[], file: FileMetadata, limit = MAX_RECENT_FILES): FileMetadata[] {
  const entry = cleanFileMetadata(file);
  if (!entry) return [...files];
  const withoutRepeat = files.filter((existing) => existing.id !== entry.id);
  return [entry, ...withoutRepeat].slice(0, limit);
}

/** The stored recent files, newest first. Absent/corrupt storage reads as empty. */
export function loadRecentFiles(): FileMetadata[] {
  const parsed = getItem('openedFiles');
  if (!Array.isArray(parsed)) return [];
  const files: FileMetadata[] = [];
  for (const entry of parsed) {
    const file = cleanFileMetadata(entry);
    if (file) files.push(file);
  }
  return files.slice(0, MAX_RECENT_FILES);
}

function saveRecentFiles(files: FileMetadata[]): void {
  setItem('openedFiles', files);
}

/**
 * Record an opened file: push it onto the front of the stored stack, evict
 * beyond MAX_RECENT_FILES, persist, and return the new list. An entry without
 * an id or name is ignored and never touches storage.
 */
export function recordOpenedFile(file: FileMetadata): FileMetadata[] {
  if (!cleanFileMetadata(file)) return loadRecentFiles();
  const files = pushRecentFile(loadRecentFiles(), file);
  saveRecentFiles(files);
  return files;
}

/**
 * Forget one recent file (the user removed it from the list), persist, and
 * return the new list. Removing an id that is not in the list changes nothing.
 * Only the recent-files entry goes: the file itself, its contents and the
 * search history are untouched, so opening it again puts it back.
 */
export function removeRecentFile(id: string): FileMetadata[] {
  const files = loadRecentFiles().filter((file) => file.id !== id);
  saveRecentFiles(files);
  return files;
}

