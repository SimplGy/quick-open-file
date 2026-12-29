/**
 * Screen 3 — file list.
 *
 * The signed-in home screen: two stacked sections.
 *  - "Search results" — only while a search is active (`search` is non-null);
 *    with no search the whole section is left out. No matches shows `No results.`.
 *  - "Recent files" — the recently opened files, newest first
 *    (`src/data/recent-files.ts`); the whole section is left out when there are
 *    none (the initial state of a fresh install).
 * Each row shows the file name without its extension, with the full path (file
 * name + extension included) in small text below it; tapping it opens that file
 * (screen 2). The search bar stays pinned in the footer, so the query can be
 * edited without leaving the screen.
 */
import type { FileRef } from '../../data/types/file';
import { make, screenRoot } from '../dom';

export interface FileListOptions {
  /** Results for the active search; `null` when there is no search (no search-results section at all). */
  search: readonly FileRef[] | null;
  /** Recently opened files; the section is left out entirely when this is empty. */
  recent: readonly FileRef[];
  /** Called with the file the user tapped. */
  onPick: (file: FileRef) => void;
}

/** Show the file list: search results on top (when searching), then recent files. */
export function showFileList({ search, recent, onPick }: FileListOptions): void {
  const sections: HTMLElement[] = [];

  if (search) {
    const results = make('section', 'file-section');
    results.append(make('h2', 'file-section-title', 'Search results'));
    results.append(search.length === 0 ? make('p', 'file-section-empty', 'No results.') : rows(search, onPick));
    sections.push(results);
  }

  if (recent.length > 0) {
    const recents = make('section', 'file-section');
    recents.append(make('h2', 'file-section-title', 'Recent files'), rows(recent, onPick));
    sections.push(recents);
  }

  screenRoot().replaceChildren(...sections);
}

/** `todo.txt` -> `todo`, `archive.tar.gz` -> `archive.tar`, `.gitignore` -> `.gitignore`. */
function withoutExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** One tappable row per file: the name without its extension, the full path underneath. */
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
    row.addEventListener('click', () => onPick(file));
    item.append(row);
    list.append(item);
  }
  return list;
}

/** Clear <main>. */
export function hideFileList(): void {
  screenRoot().replaceChildren();
}

