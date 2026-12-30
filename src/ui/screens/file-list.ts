/**
 * Screen 3 — file list.
 *
 * The signed-in home screen stacks up to two sections in one scroll area:
 *  - "🔍 Search results" — while a search is active (`search` is non-null). No
 *    matches shows `No results.`.
 *  - "🕘 Recent files" — the recently opened files, newest first
 *    (`src/data/recent-files.ts`). Left out when there are none. While a search
 *    is active the recents stay on screen, minus any file that is already in
 *    the results (each file is listed once, under the results), so a search
 *    never duplicates a row.
 * A brand-new account (nothing opened, nothing searched) gets a short intro
 * instead of an empty screen.
 *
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
  /** Recently opened files, newest first. Shown even while searching, minus any file already in the results. */
  recent: readonly FileRef[];
  /** Show the first-run intro when there is nothing to list (no recent files and no searches yet). */
  intro: boolean;
  /** Called with the file the user tapped. */
  onPick: (file: FileRef) => void;
}

/** Show the file list: the search results (while searching) over the recent files. */
export function showFileList({ search, recent, intro, onPick }: FileListOptions): void {
  const sections: HTMLElement[] = [];

  if (search) {
    const results = make('section', 'file-section');
    results.append(make('h2', 'file-section-title', '🔍 Search results'));
    results.append(search.length === 0 ? make('p', 'file-section-empty', 'No results.') : rows(search, onPick));
    sections.push(results);
  }

  // While searching, the recent files stay below the results — but a file that
  // the search already returned is shown once, in the results.
  const resultIds = new Set((search ?? []).map((file) => file.id));
  const recentFiles = recent.filter((file) => !resultIds.has(file.id));

  if (recentFiles.length > 0) {
    const recents = make('section', 'file-section');
    recents.append(make('h2', 'file-section-title', '🕘 Recent files'), rows(recentFiles, onPick));
    sections.push(recents);
  } else if (!search && intro) {
    // A brand-new account (nothing opened, nothing searched) gets a short intro
    // instead of a blank screen; an account whose recent files were all removed
    // gets nothing.
    sections.push(introSection());
  }

  const screen = make('div', 'file-list-screen');
  screen.append(...sections);
  root.replaceChildren(screen);
}

/** First-run intro: shown instead of an empty list for a new account. */
function introSection(): HTMLElement {
  const section = make('section', 'file-section');
  section.append(
    make('h2', 'file-section-title', '👋 Welcome'),
    make('p', 'file-section-empty', 'Search Dropbox to open a file. The files you open will show up here.'),
  );
  return section;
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

