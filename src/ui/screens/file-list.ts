/**
 * Screen 3 — file list.
 *
 * One list, two sources: while there is a search query it shows the matching
 * files (disambiguation when more than one matched); with no search it shows
 * the recently opened files (newest first, `src/data/recent-files.ts`). Each
 * row is a file: pretty name, plus its display path when Dropbox gave one.
 * The search bar stays pinned in the footer, so the query can be edited without
 * leaving the screen.
 *
 * Skeleton: rendering and tap handling only. Nothing queries Dropbox
 * `files/search_v2` yet — main.ts owns what feeds the list.
 */
import type { FileRef } from '../../data/types/file';
import { make, screenRoot } from '../dom';

export interface FileListOptions {
  entries: readonly FileRef[];
  /** Called with the file the user tapped. */
  onPick: (file: FileRef) => void;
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
  for (const file of entries) {
    const item = document.createElement('li');
    const row = make('button', 'file-row');
    row.type = 'button';
    row.append(make('span', 'file-row-name', file.name));
    if (file.path) row.append(make('span', 'file-row-path', file.path));
    row.addEventListener('click', () => onPick(file));
    item.append(row);
    list.append(item);
  }
  screenRoot().replaceChildren(list);
}

/** Clear <main>. */
export function hideFileList(): void {
  screenRoot().replaceChildren();
}

