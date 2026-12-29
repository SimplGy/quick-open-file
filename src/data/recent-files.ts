/**
 * Recent files: the files most recently opened, newest first.
 *
 * Headless data layer — no DOM, no UI. Opening a file pushes it onto the front
 * of the stack (the most recent file has the highest priority), the stack is
 * capped at MAX_RECENT_FILES (oldest evicted on push), and the whole list is
 * persisted as JSON in localStorage, the longest-lived storage the app has.
 * `pushRecentFile()` is pure so the recency/cap rules can be tested directly.
 * The file list screen shows this stack whenever there is no search query.
 */

/** How many recently opened files are kept. Anything older is evicted. */
export const MAX_RECENT_FILES = 30;

const RECENT_FILES_KEY = 'recent:files';

export interface RecentFile {
  /** File name, e.g. todo.txt. */
  name: string;
  /** Full Dropbox path, e.g. /notes/2026/todo.txt. Identity of the entry. */
  path: string;
}

function isRecentFile(entry: unknown): entry is RecentFile {
  if (typeof entry !== 'object' || entry === null) return false;
  const { name, path } = entry as Partial<RecentFile>;
  return typeof name === 'string' && typeof path === 'string' && path !== '';
}

/**
 * Pure: push `file` onto the front of `files` and return a new array.
 * - trims name and path; an empty path changes nothing
 * - a file already in the list (same path) is moved to the front — with its
 *   name refreshed — never duplicated
 * - anything past `limit` entries is evicted oldest-first
 */
export function pushRecentFile(files: readonly RecentFile[], file: RecentFile, limit = MAX_RECENT_FILES): RecentFile[] {
  const path = file.path.trim();
  if (!path) return [...files];
  const entry: RecentFile = { name: file.name.trim(), path };
  const withoutRepeat = files.filter((existing) => existing.path !== path);
  return [entry, ...withoutRepeat].slice(0, limit);
}

/** The stored recent files, newest first. Absent/corrupt storage reads as empty. */
export function loadRecentFiles(): RecentFile[] {
  const raw = localStorage.getItem(RECENT_FILES_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isRecentFile).slice(0, MAX_RECENT_FILES);
}

function saveRecentFiles(files: RecentFile[]): void {
  localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(files));
}

/**
 * Record an opened file: push it onto the front of the stored stack, evict
 * beyond MAX_RECENT_FILES, persist, and return the new list. An empty path is
 * ignored and never touches storage.
 */
export function recordOpenedFile(file: RecentFile): RecentFile[] {
  if (!file.path.trim()) return loadRecentFiles();
  const files = pushRecentFile(loadRecentFiles(), file);
  saveRecentFiles(files);
  return files;
}
