/**
 * Search memory: the most recent search queries, newest first.
 *
 * Headless data layer — no DOM, no UI. Every executed search is pushed onto the
 * front of the stack (the most recent search has the highest priority), the
 * stack is capped at MAX_SEARCH_HISTORY (oldest evicted on push), and the whole
 * list is persisted as JSON in localStorage, the longest-lived storage the app
 * has. `pushSearch()` is pure so the recency/cap rules can be tested directly.
 */

/** How many recent searches are kept. Anything older is evicted. */
export const MAX_SEARCH_HISTORY = 30;

const SEARCH_HISTORY_KEY = 'search:history';

/**
 * Pure: push `query` onto the front of `history` and return a new array.
 * - trims the query; an empty/whitespace-only query changes nothing
 * - a query already in the history is moved to the front, never duplicated
 * - anything past `limit` entries is evicted oldest-first
 */
export function pushSearch(history: readonly string[], query: string, limit = MAX_SEARCH_HISTORY): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [...history];
  const withoutRepeat = history.filter((entry) => entry !== trimmed);
  return [trimmed, ...withoutRepeat].slice(0, limit);
}

/** The stored search history, newest first. Absent/corrupt storage reads as empty. */
export function loadSearchHistory(): string[] {
  const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((entry): entry is string => typeof entry === 'string').slice(0, MAX_SEARCH_HISTORY);
}

function saveSearchHistory(history: string[]): void {
  localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(history));
}

/**
 * Log an executed search: push it onto the front of the stored stack, evict
 * beyond MAX_SEARCH_HISTORY, persist, and return the new history. An empty
 * query is ignored and never touches storage.
 */
export function recordSearch(query: string): string[] {
  if (!query.trim()) return loadSearchHistory();
  const history = pushSearch(loadSearchHistory(), query);
  saveSearchHistory(history);
  return history;
}
