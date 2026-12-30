import './styles.scss';
import type { Account } from '../data/types/dropbox';
import type { FileMetadata } from '../data/types/file';
import { downloadFile } from '../data/dropbox/api';
import { disconnect } from '../data/dropbox/auth';
import { resolveConnection } from '../data/dropbox/connection';
import { searchFiles } from '../data/dropbox/search';
import { needsUrlReset, recordAppPutAway } from '../data/last-session';
import { loadRecentFiles, recordOpenedFile, removeRecentFile } from '../data/recent-files';
import { loadSearchHistory, recordSearch } from '../data/search-history';
import { loadSettings } from '../data/settings';
import { requestPersistentStorage } from '../data/storage';
import { errorMessage } from '../utils/error';
import { el } from '../utils/dom';
import { routeFromHash } from '../utils/route';
import { hideFileList, showFileList } from './screens/file-list';
import { hideFileView, showFileView } from './screens/file-view';
import { hideOptions, showOptions } from './screens/options';
import { hideSignedOut, showSignedOut } from './screens/signed-out';
import { currentAppUrl, navigate, onAppUrlChange } from './router';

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

let signedIn = false;
let openFileId: string | undefined;
let searchCache: { query: string; files: FileMetadata[] } | undefined;
let searchInFlight: string | undefined;

function closeView() {
  if (history.state?.appNav) {
    history.back();
    return;
  }
  navigate({ route: { name: 'home' }, query: currentAppUrl().query }, { replace: true });
}

async function openFileById(fileId: string) {
  openFileId = fileId;
  footer.classList.add('viewing-file');
  const known = loadRecentFiles().find((candidate) => candidate.id === fileId);
  showFileView({ file: known, notice: 'Loading…', onClose: closeView });
  try {
    const { meta, text } = await downloadFile(fileId);
    recordOpenedFile(meta);
    if (openFileId !== fileId) return;
    showFileView({ file: meta, text, onClose: closeView });
  } catch (error) {
    if (openFileId !== fileId) return;
    showFileView({ file: known, notice: `Could not load the file: ${errorMessage(error)}`, onClose: closeView });
  }
}

function searchResultsFor(query: string) {
  return searchCache?.query === query ? searchCache.files : undefined;
}

async function loadSearch(query: string) {
  if (searchInFlight === query) return;
  searchInFlight = query;
  try {
    // The extensions option decides which file types the search looks in.
    const { files, raw } = await searchFiles(query, loadSettings().searchExtensions);
    console.log(`search "${query}": ${files.length} file(s)`, files);
    console.log(`search "${query}": Dropbox raw response`, raw);
    searchCache = { query, files };
  } catch (error) {
    console.error(`search "${query}" failed:`, errorMessage(error));
  } finally {
    if (searchInFlight === query) searchInFlight = undefined;
  }
}

function syncSearchBox(query: string) {
  searchInput.value = query;
  searchClearButton.hidden = query === '';
}

function showFiles(query: string) {
  footer.classList.remove('viewing-file');
  syncSearchBox(query);
  const recent = loadRecentFiles();
  showFileList({
    search: query ? (searchResultsFor(query) ?? null) : null,
    recent,
    // A new account has nothing opened and nothing searched: greet it instead of showing nothing.
    intro: !query && recent.length === 0 && loadSearchHistory().length === 0,
    onPick: (file) => navigate({ route: { name: 'file', fileId: file.id }, query: currentAppUrl().query }),
    onRemove: (file) => {
      removeRecentFile(file.id);
      applyUrl();
    },
  });
}

function applyUrl() {
  if (!signedIn) return;
  const { route, query } = currentAppUrl();
  if (routeFromHash(location.hash) === undefined) {
    navigate({ route: { name: 'home' }, query }, { replace: true });
    return;
  }
  if (route.name === 'file') {
    if (route.fileId === openFileId) return;
    void openFileById(route.fileId);
    return;
  }
  openFileId = undefined;
  if (route.name === 'options') {
    footer.classList.add('viewing-file');
    showOptions({ onClose: closeView });
    return;
  }
  showFiles(query);
  if (query && searchResultsFor(query) === undefined) {
    void loadSearch(query).then(() => {
      const now = currentAppUrl();
      if (now.route.name === 'home' && now.query === query) showFiles(query);
    });
  }
}

/** Put the cursor in the search box, ready to type (without scrolling the page). */
function focusSearch() {
  searchInput.focus({ preventScroll: true });
}

function showConnected(account: Account) {
  hideSignedOut();
  signedIn = true;
  status.textContent = `Connected as ${account.name.display_name}`;
  statusRow.classList.add('status-connected');
  connectButton.hidden = true;
  disconnectButton.hidden = false;
  optionsButton.hidden = false;
  searchBar.hidden = false;
  if (needsUrlReset()) {
    navigate({ route: { name: 'home' }, query: '' }, { replace: true });
  } else {
    applyUrl();
  }
  if (currentAppUrl().route.name === 'home') focusSearch();
}

/** Back to the splash, clearing whatever signed-in screen was showing. */
function showSplash(message: string) {
  signedIn = false;
  openFileId = undefined;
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

optionsButton.addEventListener('click', () => {
  navigate({ route: { name: 'options' }, query: currentAppUrl().query });
});

// TODO(search-ui): a search that matches exactly one file could jump straight to showFile(file) instead of listing it.

searchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const query = searchInput.value.trim();
  const current = currentAppUrl();
  if (query === current.query) return;
  if (query) recordSearch(query);
  navigate({ route: current.route, query });
});

/** The clear (×) button is only there while there is text to clear. */
function syncClearButton() {
  searchClearButton.hidden = searchInput.value === '';
}

const clearEmptySearch = () => {
  syncClearButton();
  if (searchInput.value.trim() !== '') return;
  const current = currentAppUrl();
  if (current.query === '') return;
  navigate({ route: current.route, query: '' });
};
searchInput.addEventListener('input', clearEmptySearch);
searchInput.addEventListener('search', clearEmptySearch);

searchClearButton.addEventListener('click', () => {
  searchInput.value = '';
  syncClearButton();
  searchInput.focus();
  const current = currentAppUrl();
  if (current.query !== '') navigate({ route: current.route, query: '' });
});

// On app resume, silently refresh the access token (if near expiry) and re-check the session.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void render();
  }
});

// Putting the app away ends the session: stamp the time so the next open knows
// how long the user has been away. Stamping the put-away (rather than every
// open) means a stray `visible` event at startup cannot look like a fresh,
// short gap.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') recordAppPutAway();
});
window.addEventListener('pagehide', () => recordAppPutAway());

onAppUrlChange(applyUrl);

void requestPersistentStorage();
void render();

