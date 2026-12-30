import './styles.scss';
import type { Account } from '../data/types/dropbox';
import type { FileRef } from '../data/types/file';
import { downloadFile } from '../data/dropbox/api';
import { disconnect } from '../data/dropbox/auth';
import { resolveConnection } from '../data/dropbox/connection';
import { searchFiles } from '../data/dropbox/search';
import { fileToResume, loadLastSession, recordAppPutAway } from '../data/last-session';
import { loadRecentFiles, recordOpenedFile, removeRecentFile } from '../data/recent-files';
import { loadSearchHistory, recordSearch } from '../data/search-history';
import { loadSettings } from '../data/settings';
import { requestPersistentStorage } from '../data/storage';
import { errorMessage } from '../utils/error';
import { el } from '../utils/dom';
import { hideFileList, showFileList } from './screens/file-list';
import { hideFileView, showFileView } from './screens/file-view';
import { hideOptions, showOptions } from './screens/options';
import { hideSignedOut, showSignedOut } from './screens/signed-out';

// Signed-in chrome (footer): the search bar and the tiny status line. The
// screens themselves live in ./screens and render into <main id="screen">.
const footer = el('footer');
const statusRow = el('#status-row');
const status = el('#status');
const connectButton = el('#connect');
const disconnectButton = el('#disconnect');
const optionsButton = el('#options');
const searchBar = el('#search');
const searchInput = el<HTMLInputElement>('#search-input');
const searchClearButton = el<HTMLButtonElement>('#search-clear');

/** Results of the search the user last submitted; `null` when no search is active. */
let activeSearch: FileRef[] | null = null;

/** The file on screen right now, if any: what comes back when the app is reopened within the hour. */
let viewingFile: FileRef | undefined;

/** Open a file: fetch its contents from Dropbox by id, then show them in the file view. */
async function showFile(file: FileRef): Promise<void> {
  const onClose = () => showFiles();
  viewingFile = file;
  // Full-screen file view: the footer (search bar + status line) is hidden until the file is closed.
  footer.classList.add('viewing-file');
  showFileView({ file, notice: 'Loading…', onClose });
  try {
    const text = await downloadFile(file);
    showFileView({ file, text, onClose });
  } catch (error) {
    showFileView({ file, notice: `Could not load the file: ${errorMessage(error)}`, onClose });
  }
}

/** Signed-in home: the file list — search results (while searching) over recent files. */
function showFiles(): void {
  viewingFile = undefined;
  footer.classList.remove('viewing-file');
  const recent = loadRecentFiles();
  showFileList({
    search: activeSearch,
    recent,
    // A new account has nothing opened and nothing searched: greet it instead of showing nothing.
    intro: recent.length === 0 && loadSearchHistory().length === 0,
    onPick: (file) => {
      recordOpenedFile(file);
      void showFile(file);
    },
    onRemove: (file) => {
      removeRecentFile(file.id);
      showFiles();
    },
  });
}

/**
 * Where the signed-in app lands on open (startup and every return to the app):
 * less than an hour after the app was put away with a file on screen, that file
 * is open again. An hour or more away, or with no file open when the app was
 * put away, it starts fresh on the file list with the search box focused and
 * ready to type. The gap is measured from when the app was last put away (see
 * the visibility handlers below), so re-landing inside one open — e.g. a
 * `visible` event right after startup — makes the same decision.
 */
function landSignedIn(): void {
  const openFileId = fileToResume(loadLastSession());
  const file = openFileId ? loadRecentFiles().find((candidate) => candidate.id === openFileId) : undefined;
  if (file) {
    void showFile(file);
    return;
  }
  showFiles();
  focusSearch();
}

/** Put the cursor in the search box, ready to type (without scrolling the page). */
function focusSearch(): void {
  searchInput.focus({ preventScroll: true });
}

/**
 * Options: the settings screen replaces the list and hides the footer, so its
 * textarea is the only text field on screen (see the note in index.html). The
 * close button calls `showFiles()`, which brings the footer back.
 */
function openOptions(): void {
  viewingFile = undefined;
  footer.classList.add('viewing-file');
  showOptions({ onClose: () => showFiles() });
}

function showConnected(account: Account): void {
  hideSignedOut();
  status.textContent = `Connected as ${account.name.display_name}`;
  statusRow.classList.add('status-connected');
  connectButton.hidden = true;
  disconnectButton.hidden = false;
  optionsButton.hidden = false;
  searchBar.hidden = false;
  landSignedIn();
}

/** Back to the splash, clearing whatever signed-in screen was showing. */
function showSplash(message: string): void {
  activeSearch = null;
  viewingFile = undefined;
  footer.classList.remove('viewing-file');
  hideFileView();
  hideFileList();
  hideOptions();
  showSignedOut(message);
}

let renderInFlight: Promise<void> | undefined;

/** Serialized: overlapping triggers (startup, visibilitychange) share one in-flight render. */
function render(): Promise<void> {
  renderInFlight ??= renderOnce().finally(() => {
    renderInFlight = undefined;
  });
  return renderInFlight;
}

async function renderOnce(): Promise<void> {
  const state = await resolveConnection();
  if (state.status === 'connected') {
    showConnected(state.account);
  } else if (state.status === 'error') {
    showSplash(state.message);
  } else {
    showSplash(state.status === 'no-app-key' ? 'Set DROPBOX_APP_KEY in .env to enable Dropbox.' : 'Not connected.');
  }
}

disconnectButton.addEventListener('click', () => {
  disconnect();
  showSplash('Not Connected.');
});

optionsButton.addEventListener('click', openOptions);

// TODO(search-ui): a search that matches exactly one file could jump straight to showFile(file) instead of listing it.

/**
 * A submitted search: remember it in the recent searches (newest first, capped
 * at 30), ask Dropbox for filename matches, and show them in the file list's
 * search-results section. Mapping results and Dropbox's raw response are still
 * logged to the console. Submitting an empty query clears the search, so the
 * screen goes back to recent files only.
 */
async function runSearch(rawQuery: string): Promise<void> {
  const query = rawQuery.trim();
  if (!query) {
    activeSearch = null;
    showFiles();
    return;
  }
  recordSearch(query);
  try {
    // The extensions option decides which file types the search looks in.
    const { files, raw } = await searchFiles(query, loadSettings().searchExtensions);
    console.log(`search "${query}": ${files.length} file(s)`, files);
    console.log(`search "${query}": Dropbox raw response`, raw);
    activeSearch = files;
    showFiles();
  } catch (error) {
    console.error(`search "${query}" failed:`, errorMessage(error));
  }
}

searchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  void runSearch(searchInput.value);
});

/** The clear (×) button is only there while there is text to clear. */
function syncClearButton(): void {
  searchClearButton.hidden = searchInput.value === '';
}

// An empty field means "no search": clear the results so the list goes back to
// recent files. That covers deleting the text and any native clear control the
// browser still offers.
const clearEmptySearch = () => {
  syncClearButton();
  if (searchInput.value.trim() === '' && activeSearch !== null) void runSearch('');
};
searchInput.addEventListener('input', clearEmptySearch);
searchInput.addEventListener('search', clearEmptySearch);

searchClearButton.addEventListener('click', () => {
  searchInput.value = '';
  syncClearButton();
  searchInput.focus();
  void runSearch('');
});

// On app resume, silently refresh the access token (if near expiry) and re-check the session.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void render();
  }
});

// Putting the app away ends the session: stamp the time and the file that was on
// screen, so the next open can bring that file back within the hour. Stamping
// the put-away (rather than every open) means a stray `visible` event at
// startup cannot look like a fresh, short gap.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') recordAppPutAway(viewingFile?.id);
});
window.addEventListener('pagehide', () => recordAppPutAway(viewingFile?.id));

void requestPersistentStorage();
void render();

