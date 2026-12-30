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
 * instead of an empty screen. The recent-files header carries an Edit link
 * (no search active) that turns the rows into remove buttons, so a file the
 * user does not want listed can be dropped from the recents.
 *
 * Each row shows the file name without its extension, the full path (file
 * name + extension included) in tiny text below it, and — for a file modified
 * in the last 7 days — a `Modified: <time>` line ("3 hours, 12 minutes ago");
 * older files carry their stamp only in the file view header (screen 2), which
 * the tap opens. The search bar stays pinned in the footer, so the query can be
 * edited without leaving the screen.
 */
import type { FileMetadata } from '../../data/types/file';
import { el, make } from '../../utils/dom';
import { withoutExtension } from '../../utils/format';
import { relativeTime } from '../../utils/time';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

export interface FileListOptions {
  /** Results for the active search; `null` when there is no search (no search-results section at all). */
  search: readonly FileMetadata[] | null;
  /** Recently opened files, newest first. Shown even while searching, minus any file already in the results. */
  recent: readonly FileMetadata[];
  /** Show the first-run intro when there is nothing to list (no recent files and no searches yet). */
  intro: boolean;
  /** Called with the file the user tapped. */
  onPick: (file: FileMetadata) => void;
  /** Called with a recent file the user removed in edit mode (drop it from the list). */
  onRemove: (file: FileMetadata) => void;
}

/** The options of the list currently on screen; edit mode repaints from them. */
let current: FileListOptions | undefined;

/** Whether the recent-files list is in edit mode (remove buttons showing). */
let editingRecent = false;

/** Show the file list: the search results (while searching) over the recent files. */
export function showFileList(options: FileListOptions): void {
  current = options;
  // Edit mode belongs to the recent files; a new search starts afresh.
  if (options.search) editingRecent = false;
  paint();
}

/** Draw the list from `current`, in edit mode or not. */
function paint(): void {
  const { search, recent, intro, onPick, onRemove } = current!;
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
    sections.push(recentsSection(recentFiles, { search, onPick, onRemove }));
  } else {
    // Nothing left to edit.
    editingRecent = false;
    if (!search && intro) {
      // A brand-new account (nothing opened, nothing searched) gets a short intro
      // instead of a blank screen; an account whose recent files were all removed
      // gets nothing.
      sections.push(introSection());
    }
  }

  const screen = make('div', 'file-list-screen');
  screen.append(...sections);
  root.replaceChildren(screen);
}

/**
 * The "🕘 Recent files" section, with an Edit link in its header while there is
 * no search: Edit switches the rows to remove buttons so a file the user does
 * not want listed can be dropped from the recents; Done switches back.
 */
function recentsSection(
  files: readonly FileMetadata[],
  { search, onPick, onRemove }: Pick<FileListOptions, 'search' | 'onPick' | 'onRemove'>,
): HTMLElement {
  const section = make('section', 'file-section');
  const header = make('div', 'file-section-header');
  header.append(make('h2', 'file-section-title', '🕘 Recent files'));

  if (!search) {
    const editButton = make('button', 'file-section-action', editingRecent ? 'Done' : 'Edit');
    editButton.type = 'button';
    editButton.addEventListener('click', () => {
      editingRecent = !editingRecent;
      paint();
    });
    header.append(editButton);
  }

  section.append(header, rows(files, onPick, editingRecent ? onRemove : undefined));
  return section;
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

/**
 * One tappable row per file: the name without its extension, the full path
 * underneath, then the `Modified:` time. With `onRemove` (edit mode) each row
 * also gets a remove button beside it.
 */
function rows(
  files: readonly FileMetadata[],
  onPick: (file: FileMetadata) => void,
  onRemove?: (file: FileMetadata) => void,
): HTMLOListElement {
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
    // The file view header carries the full `Modified:` stamp; the list only
    // flags files touched in the last 7 days, so old ones stay clean.
    if (file.modifiedAt !== undefined) {
      const modified = relativeTime(file.modifiedAt);
      if (modified) row.append(make('span', 'file-row-modified', `Modified: ${modified}`));
    }
    row.addEventListener('click', () => onPick(file));
    item.append(row);

    if (onRemove) {
      item.className = 'file-row-item';
      const removeButton = make('button', 'file-row-remove', '×');
      removeButton.type = 'button';
      removeButton.setAttribute('aria-label', `Remove ${file.name} from recent files`);
      removeButton.addEventListener('click', () => onRemove(file));
      item.append(removeButton);
    }

    list.append(item);
  }
  return list;
}

/** Clear <main>. */
export function hideFileList(): void {
  editingRecent = false;
  root.replaceChildren();
}

