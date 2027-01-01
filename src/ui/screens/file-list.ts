/**
 * File list screen
 *
 * The signed-in home screen stacks up to two sections in one scroll area:
 *  - "🔍 Search results"
 *  - "🕘 Recent files"
 */
import type { FileMetadata, FullFile } from '../../data/types/file';
import type { FileListOptions } from '../../data/types/file-list';
import { loadLoadedFiles } from '../../data/loaded-files';
import { loadRecentFiles, removeRecentFile } from '../../data/recent-files';
import { cachedResults, loadSearch } from '../../data/search-cache';
import { loadSearchHistory } from '../../data/search-history';
import { el, make } from '../../utils/dom';
import { emojiFor } from '../../utils/emoji';
import { withoutExtension } from '../../utils/format';
import { relativeTime } from '../../utils/time';
import { syncSearchBox } from '../bottom-bar';
import { currentAppUrl, navigate } from '../router';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

/** The options of the list currently on screen; edit mode repaints from them. */
let current: FileListOptions | undefined;

/** Whether the recent-files list is in edit mode (remove buttons showing). */
let editingRecent = false;

export function showHome(query: string) {
  syncSearchBox(query);
  const recent = loadRecentFiles();
  showFileList({
    search: query ? (cachedResults(query) ?? null) : null,
    recent,
    // A new account has nothing opened and nothing searched: greet it instead of showing nothing.
    intro: !query && recent.length === 0 && loadSearchHistory().length === 0,
    onPick: (file) => navigate({ route: { name: 'file', fileId: file.id }, query: currentAppUrl().query }),
    onRemove: (file) => {
      removeRecentFile(file.id);
      showHome(currentAppUrl().query);
    },
  });
  if (query && cachedResults(query) == null) {
    void loadSearch(query).then(() => {
      const now = currentAppUrl();
      if (now.route.name === 'home' && now.query === query) showHome(query);
    });
  }
}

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
  const cached = loadLoadedFiles();
  const sections: HTMLElement[] = [];

  if (search) {
    const results = make('section', 'file-section');
    results.append(make('h2', '', '🔍 Search results'));
    results.append(
      search.length === 0 ? make('p', 'file-section-empty muted', 'No results.') : rows(search, onPick, cached),
    );
    sections.push(results);
  }

  // While searching, the recent files stay below the results — but a file that
  // the search already returned is shown once, in the results.
  const resultIds = new Set((search ?? []).map((file) => file.id));
  const recentFiles = recent.filter((file) => !resultIds.has(file.id));

  if (recentFiles.length > 0) {
    sections.push(recentsSection(recentFiles, { search, onPick, onRemove, cached }));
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
  { search, onPick, onRemove, cached }: Pick<FileListOptions, 'search' | 'onPick' | 'onRemove'> & {
    cached: Readonly<Record<string, FullFile>>;
  },
): HTMLElement {
  const section = make('section', 'file-section');
  const header = make('div', 'file-section-header');
  header.append(make('h2', 'muted', '🕘 Recent files'));

  if (!search) {
    const editButton = make('button', 'file-section-action muted', editingRecent ? 'Done' : 'Edit');
    editButton.type = 'button';
    editButton.addEventListener('click', () => {
      editingRecent = !editingRecent;
      paint();
    });
    header.append(editButton);
  }

  section.append(header, rows(files, onPick, cached, editingRecent ? onRemove : undefined));
  return section;
}

/** First-run intro: shown instead of an empty list for a new account. */
function introSection(): HTMLElement {
  const section = make('section', 'file-section');
  section.append(
    make('h2', 'muted', '👋 Welcome'),
    make('p', 'file-section-empty muted', 'Search Dropbox to open a file. The files you open will show up here.'),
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
  cached: Readonly<Record<string, FullFile>>,
  onRemove?: (file: FileMetadata) => void,
): HTMLOListElement {
  const list = make('ol', 'list');
  for (const file of files) {
    const item = document.createElement('li');
    const row = make('button', 'file-row');
    row.type = 'button';
    const title = withoutExtension(file.name);
    const emoji = emojiFor(file, cached);
    const name = emoji != null && !title.startsWith(emoji) ? `${emoji} ${title}` : title;
    row.append(
      make('span', 'file-row-name', name),
      // The full path already ends in the file name with its extension; a file with no path falls back to its name.
      make('span', 'file-row-path muted text-xs', file.path ?? file.name),
    );
    // The file view header carries the full `Modified:` stamp; the list only
    // flags files touched in the last 7 days, so old ones stay clean.
    if (file.modifiedAt != null) {
      const modified = relativeTime(file.modifiedAt);
      if (modified) row.append(make('span', 'file-row-modified muted', `Modified: ${modified}`));
    }
    row.addEventListener('click', () => onPick(file));
    item.append(row);

    if (onRemove) {
      item.className = 'file-row-item';
      const removeButton = make('button', 'file-row-remove muted bg-warn-light', '×');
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

