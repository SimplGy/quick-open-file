import './styles.scss';
import type { Account } from '../data/types/dropbox';
import { disconnect } from '../data/dropbox/auth';
import { errorMessage, resolveConnection } from '../data/dropbox/connection';
import { searchFiles } from '../data/dropbox/search';
import { loadRecentFiles, recordOpenedFile } from '../data/recent-files';
import { recordSearch } from '../data/search-history';
import { requestPersistentStorage } from '../data/storage';
import { el } from './dom';
import { hideFileList, showFileList } from './screens/file-list';
import { hideFileView, showFileView } from './screens/file-view';
import { hideSignedOut, showSignedOut } from './screens/signed-out';

// Signed-in chrome (footer): the search bar and the tiny status line. The
// screens themselves live in ./screens and render into <main id="screen">.
const statusRow = el('#status-row');
const status = el('#status');
const connectButton = el('#connect');
const disconnectButton = el('#disconnect');
const searchBar = el('#search');
const searchInput = el<HTMLInputElement>('#search-input');

/** Signed-in home: the file list of recently opened files (a search replaces the list with its matches). */
function showRecentFiles(): void {
  showFileList({
    entries: loadRecentFiles(),
    onPick: (file) => {
      // TODO(open): fetch the file body from Dropbox, then showFileView({ file, text }).
      recordOpenedFile(file);
      showFileView({ file, text: '' });
    },
  });
}

function showConnected(account: Account): void {
  hideSignedOut();
  status.textContent = `Connected as ${account.name.display_name}`;
  statusRow.classList.add('status-connected');
  connectButton.hidden = true;
  disconnectButton.hidden = false;
  searchBar.hidden = false;
  showRecentFiles();
}

/** Back to the splash, clearing whatever signed-in screen was showing. */
function showSplash(message: string): void {
  hideFileView();
  hideFileList();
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

// TODO(search-ui): feed the results into the screens instead of logging them —
//   exactly 1 match   -> showFileView(file) (once the file body can be loaded)
//   more than 1 match -> showFileList({ entries: files, onPick: ..., emptyMessage: 'No matches.' })
//   no matches        -> showFileList({ entries: [], onPick: ..., emptyMessage: 'No matches.' })
//   cleared query     -> showRecentFiles()  (the list goes back to recently opened files)

/**
 * A submitted search: remember it in the recent searches (newest first, capped
 * at 30) and ask Dropbox for filename matches. Both the mapped results and
 * Dropbox's raw response are logged for now — the screens get the files in the
 * next step.
 */
async function runSearch(rawQuery: string): Promise<void> {
  const query = rawQuery.trim();
  if (!query) return;
  recordSearch(query);
  try {
    const { files, raw } = await searchFiles(query);
    console.log(`search "${query}": ${files.length} file(s)`, files);
    console.log(`search "${query}": Dropbox raw response`, raw);
  } catch (error) {
    console.error(`search "${query}" failed:`, errorMessage(error));
  }
}

searchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  void runSearch(searchInput.value);
});

// On app resume, silently refresh the access token (if near expiry) and re-check the session.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void render();
  }
});

void requestPersistentStorage();
void render();

