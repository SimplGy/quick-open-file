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

const REMOVE_REVEAL = 44;

let revealedItem: HTMLElement | undefined;

let lastSwipeAt = 0;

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
  paint(options);
}

function paint(options: FileListOptions): void {
  const { search, recent, intro, onPick, onRemove } = options;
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
    sections.push(recentsSection(recentFiles, { onPick, onRemove, cached }));
  } else if (!search && intro) {
    // A brand-new account (nothing opened, nothing searched) gets a short intro
    // instead of a blank screen; an account whose recent files were all removed
    // gets nothing.
    sections.push(introSection());
  }

  const screen = make('div', 'file-list-screen');
  screen.append(...sections);
  root.replaceChildren(screen);
  revealedItem = undefined;
}

/**
 * The "🕘 Recent files" section, with an Edit link in its header while there is
 * no search: Edit switches the rows to remove buttons so a file the user does
 * not want listed can be dropped from the recents; Done switches back.
 */
function recentsSection(
  files: readonly FileMetadata[],
  { onPick, onRemove, cached }: Pick<FileListOptions, 'onPick' | 'onRemove'> & {
    cached: Readonly<Record<string, FullFile>>;
  },
): HTMLElement {
  const section = make('section', 'file-section');
  const header = make('div', 'file-section-header');
  header.append(make('h2', 'muted', '🕘 Recent files'));
  section.append(header, rows(files, onPick, cached, onRemove));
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
    const item = make('li', 'file-row-item');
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
    row.addEventListener('click', () => {
      if (Date.now() - lastSwipeAt < 400) return;
      if (revealedItem === item) {
        hideRevealed();
        return;
      }
      onPick(file);
    });

    if (onRemove) {
      const removeButton = make('button', 'file-row-remove muted bg-warn-light', '×');
      removeButton.type = 'button';
      removeButton.setAttribute('aria-label', `Remove ${file.name} from recent files`);
      removeButton.addEventListener('click', () => onRemove(file));

      const hint = make('button', 'file-row-hint muted', '‹');
      hint.type = 'button';
      hint.setAttribute('aria-label', `Show remove button for ${file.name}`);
      hint.addEventListener('click', () => toggleReveal(item));

      item.append(removeButton, row, hint);
      addSwipe(item, row);
    } else {
      item.append(row);
    }

    list.append(item);
  }
  return list;
}

function hideRevealed() {
  revealedItem?.classList.remove('open');
  revealedItem = undefined;
}

function revealItem(item: HTMLElement) {
  hideRevealed();
  item.classList.add('open');
  revealedItem = item;
}

function toggleReveal(item: HTMLElement) {
  if (revealedItem === item) {
    hideRevealed();
    return;
  }
  revealItem(item);
}

function addSwipe(item: HTMLElement, row: HTMLElement) {
  let startX = 0;
  let startY = 0;
  let moved = 0;
  let tracking = false;

  row.addEventListener('touchstart', (event) => {
    const touch = event.touches[0];
    if (touch == null) return;
    startX = touch.clientX;
    startY = touch.clientY;
    moved = 0;
    tracking = true;
  });

  row.addEventListener('touchmove', (event) => {
    const touch = event.touches[0];
    if (!tracking || touch == null) return;
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    if (Math.abs(dy) > Math.abs(dx)) {
      tracking = false;
      row.style.transform = '';
      return;
    }
    moved = dx;
    const travel = (revealedItem === item ? -REMOVE_REVEAL : 0) + dx;
    row.style.transform = `translateX(${Math.max(-REMOVE_REVEAL, Math.min(0, travel))}px)`;
  });

  row.addEventListener('touchend', () => {
    if (!tracking) return;
    tracking = false;
    row.style.transform = '';
    if (Math.abs(moved) > 8) lastSwipeAt = Date.now();
    const travel = (revealedItem === item ? -REMOVE_REVEAL : 0) + moved;
    if (travel <= -REMOVE_REVEAL / 2) revealItem(item);
    else if (revealedItem === item) hideRevealed();
  });
}

document.addEventListener('click', (event) => {
  if (revealedItem == null) return;
  if (event.target instanceof Node && revealedItem.contains(event.target)) return;
  hideRevealed();
});

/** Clear <main>. */
export function hideFileList(): void {
  root.replaceChildren();
  revealedItem = undefined;
}

