import './styles.scss';
import type { Account } from '../data/dropbox/api';
import { disconnect } from '../data/dropbox/auth';
import { resolveConnection } from '../data/dropbox/connection';
import { loadRecentFiles, recordOpenedFile } from '../data/recent-files';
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

/** Signed-in home: the file list of recently opened files (a search replaces the list with its matches). */
function showRecentFiles(): void {
  showFileList({
    entries: loadRecentFiles(),
    onPick: (entry) => {
      // TODO(open): fetch the file body from Dropbox, then showFileView({ path, text }).
      recordOpenedFile(entry);
      showFileView({ path: entry.path, text: '' });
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

// TODO(search): when the search bar is submitted, run the Dropbox
// `files/search_v2` metadata query and route the result:
//   exactly 1 match   -> showFileView(file)
//   more than 1 match -> showFileList({ entries: matches, onPick: ..., emptyMessage: 'No matches.' })
//   no matches        -> showFileList({ entries: [], onPick: ..., emptyMessage: 'No matches.' })
//   cleared query     -> showRecentFiles()  (the list goes back to recently opened files)

// On app resume, silently refresh the access token (if near expiry) and re-check the session.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void render();
  }
});

void requestPersistentStorage();
void render();

