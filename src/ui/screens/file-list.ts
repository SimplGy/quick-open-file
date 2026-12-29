/**
 * Screen 3 — file list.
 *
 * One list, two sources: while there is a search query it shows the matching
 * files (disambiguation when more than one matched); with no search it shows
 * the recently opened files (newest first, `src/data/recent-files.ts`). The
 * search bar stays pinned in the footer, so the query can be edited without
 * leaving the screen.
 *
 * Skeleton: rendering and tap handling only. Nothing queries Dropbox
 * `files/search_v2` yet — main.ts owns what feeds the list.
 */
import { make, screenRoot } from '../dom';

export interface FileListEntry {
  /** File name, e.g. todo.txt. */
  name: string;
  /** Full Dropbox path, e.g. /notes/2026/todo.txt. */
  path: string;
}

export interface FileListOptions {
  entries: readonly FileListEntry[];
  /** Called with the file the user tapped. */
  onPick: (entry: FileListEntry) => void;
  /** Shown when there is nothing to list: "No files yet." for recents, "No matches." for a search. */
  emptyMessage?: string;
}

/** Show the file list, or its (rare) empty state. */
export function showFileList({ entries, onPick, emptyMessage = 'No files yet.' }: FileListOptions): void {
  if (entries.length === 0) {
    screenRoot().replaceChildren(make('p', 'screen-empty', emptyMessage));
    return;
  }
  const list = make('ol', 'file-list');
  for (const entry of entries) {
    const item = document.createElement('li');
    const row = make('button', 'file-row');
    row.type = 'button';
    row.append(make('span', 'file-row-name', entry.name), make('span', 'file-row-path', entry.path));
    row.addEventListener('click', () => onPick(entry));
    item.append(row);
    list.append(item);
  }
  screenRoot().replaceChildren(list);
}

/** Clear <main>. */
export function hideFileList(): void {
  screenRoot().replaceChildren();
}
