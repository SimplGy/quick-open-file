import './styles.scss';
import type { Account } from '../data/types/dropbox';
import { disconnect } from '../data/dropbox/auth';
import { resolveConnection } from '../data/dropbox/connection';
import { needsUrlReset, recordAppPutAway } from '../data/last-session';
import { requestPersistentStorage } from '../data/storage';
import { routeFromHash } from '../utils/route';
import { trackAppHeight } from '../utils/viewport';
import { focusSearch, searchBoxQuery, setViewingFile, showSignedInBottomBar } from './bottom-bar';
import { hideFileList, showHome } from './screens/file-list';
import { hideFileView, openFile } from './screens/file-view';
import { hideOptions, showOptions } from './screens/options';
import { hideSignedOut, showSignedOut } from './screens/signed-out';
import { currentAppUrl, navigate, onAppUrlChange } from './router';

let signedIn = false;

const SCREEN_CLASS = { home: 'file-list', options: 'options', file: 'file-view' } as const;

function closeView() {
  if (history.state?.appNav) {
    history.back();
    return;
  }
  navigate({ route: { name: 'home' }, query: currentAppUrl().query }, { replace: true });
}

function applyUrl() {
  if (!signedIn) return;
  const { route, query } = currentAppUrl();
  if (routeFromHash(location.hash) == null) {
    navigate({ route: { name: 'home' }, query }, { replace: true });
    return;
  }
  setViewingFile(route.name !== 'home');
  document.body.className = SCREEN_CLASS[route.name];
  if (route.name === 'file') {
    void openFile(route.fileId, closeView);
    return;
  }
  hideFileView();
  if (route.name === 'options') {
    showOptions({
      onClose: closeView,
      onDisconnect: () => {
        disconnect();
        showSplash('Not Connected.');
      },
    });
    return;
  }
  showHome(query);
}

function showConnected(account: Account) {
  hideSignedOut();
  signedIn = true;
  showSignedInBottomBar(account);
  const typed = searchBoxQuery();
  if (needsUrlReset() || (typed && currentAppUrl().route.name === 'home' && currentAppUrl().query === '')) {
    navigate({ route: { name: 'home' }, query: typed }, { replace: true });
  } else {
    applyUrl();
  }
  if (currentAppUrl().route.name === 'home') focusSearch();
}

/** Back to the splash, clearing whatever signed-in screen was showing. */
function showSplash(message: string) {
  signedIn = false;
  document.body.className = '';
  setViewingFile(false);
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
trackAppHeight();
if (currentAppUrl().route.name === 'home') focusSearch();
void render();
