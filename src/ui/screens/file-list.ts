/**
 * Screen 3 — file list.
 *
 * The signed-in home screen shows one of two sections, never both:
 *  - "🔍 Search results" — while a search is active (`search` is non-null). No
 *    matches shows `No results.`; recent files are not shown at all.
 *  - "🕘 Recent files" — only when there is no active search: the recently opened
 *    files, newest first (`src/data/recent-files.ts`). Left out when there are
 *    none (the initial state of a fresh install), leaving the screen empty.
 * Each row shows the file name without its extension, the full path (file
 * name + extension included) in small text below it, and — when Dropbox gave a
 * modification time — a `Modified: <time>` line: relative for the last 7 days
 * ("3 hours, 12 minutes ago"), a locale date beyond that; tapping it opens that
 * file (screen 2). The search bar stays pinned in the footer, so the query can
 * be edited without leaving the screen.
 */
import type { FileRef } from '../../data/types/file';
import { el, make } from '../../utils/dom';
import { formatDate, withoutExtension } from '../../utils/format';
import { relativeTime } from '../../utils/time';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

export interface FileListOptions {
  /** Results for the active search; `null` when there is no search (no search-results section at all). */
  search: readonly FileRef[] | null;
  /** Recently opened files; only shown while there is no active search, and left out entirely when empty. */
  recent: readonly FileRef[];
  /** Called with the file the user tapped. */
  onPick: (file: FileRef) => void;
}

/** Show the file list: the search results when searching, otherwise the recent files. */
export function showFileList({ search, recent, onPick }: FileListOptions): void {
  if (search) {
    const results = make('section', 'file-section');
    results.append(make('h2', 'file-section-title', '🔍 Search results'));
    results.append(search.length === 0 ? make('p', 'file-section-empty', 'No results.') : rows(search, onPick));
    root.replaceChildren(results);
    return;
  }

  if (recent.length === 0) {
    root.replaceChildren();
    return;
  }

  const recents = make('section', 'file-section');
  recents.append(make('h2', 'file-section-title', '🕘 Recent files'), rows(recent, onPick));
  root.replaceChildren(recents);
}

/** One tappable row per file: the name without its extension, the full path underneath, then the `Modified:` time. */
function rows(files: readonly FileRef[], onPick: (file: FileRef) => void): HTMLOListElement {
  const list = make('ol', 'file-list');
  for (const file of files) {
    const item = document.createElement('li');
    const row = make('button', 'file-row');
    row.type = 'button';
    row.append(
      make('span', 'file-row-name', withoutExtension(file.name)),
      // The full path already ends in the file name with its extension; a file with no path falls back to its name.
      make('span', 'file-row-path', file.path ?? file.name),
    );
    if (file.modifiedAt !== undefined) {
      const modified = relativeTime(file.modifiedAt) ?? formatDate(file.modifiedAt);
      row.append(make('span', 'file-row-modified', `Modified: ${modified}`));
    }
    row.addEventListener('click', () => onPick(file));
    item.append(row);
    list.append(item);
  }
  return list;
}

/** Clear <main>. */
export function hideFileList(): void {
  root.replaceChildren();
}

