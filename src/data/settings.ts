/**
 * App options: the user's settings, persisted as JSON in localStorage.
 *
 * Headless data layer — no DOM, no UI. `src/data/localstore.ts`, which owns the
 * storage keys and the JSON encoding, is the only thing this module touches.
 * Every read fills in the defaults for anything missing or unusable, so the
 * rest of the app never sees a half-written option.
 *
 * The one option so far is the list of file extensions a search looks in:
 * Markdown and plain text (`md`, `txt`) on a fresh install, editable in the
 * options screen as a comma-separated list. An empty list means "every file
 * type" and drops the extension filter from the Dropbox request.
 */
import { normalizeExtensions } from '../utils/format';
import { DEFAULT_SEARCH_EXTENSIONS } from './dropbox/search';
import { getItem, setItem } from './localstore';

export interface Settings {
  /** File extensions the Dropbox search is restricted to, normalized (lowercase, no leading dot). */
  searchExtensions: string[];
}

/** What a fresh install uses. */
export const DEFAULT_SETTINGS: Settings = {
  searchExtensions: [...DEFAULT_SEARCH_EXTENSIONS],
};

/** The stored settings, with the defaults filled in for anything missing or unusable. */
export function loadSettings(): Settings {
  const stored = getItem('settings');
  const record = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  const extensions = Array.isArray(record.searchExtensions)
    ? record.searchExtensions.filter((entry): entry is string => typeof entry === 'string')
    : undefined;
  return {
    searchExtensions: extensions ? normalizeExtensions(extensions) : [...DEFAULT_SETTINGS.searchExtensions],
  };
}

/** Persist `settings` (the extension list normalized), returning what was actually stored. */
export function saveSettings(settings: Settings): Settings {
  const clean: Settings = { searchExtensions: normalizeExtensions(settings.searchExtensions) };
  setItem('settings', clean);
  return clean;
}

/** The options field's comma-separated text -> the stored list (`'md, .txt'` -> `['md', 'txt']`). */
export function parseSearchExtensions(text: string): string[] {
  return normalizeExtensions(text.split(','));
}

/** The stored list -> the options field's text (`['md', 'txt']` -> `'md, txt'`). */
export function formatSearchExtensions(extensions: readonly string[]): string {
  return extensions.join(', ');
}
