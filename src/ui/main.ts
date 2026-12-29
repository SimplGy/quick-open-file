import './styles.scss';
import type { Account } from '../data/dropbox/api';
import { appKey, authorizeUrl, disconnect } from '../data/dropbox/auth';
import { errorMessage, resolveConnection } from '../data/dropbox/connection';
import { requestPersistentStorage } from '../data/storage';

function el(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const statusRow = el('#status-row');
const status = el('#status');
const connectButton = el('#connect');
const disconnectButton = el('#disconnect');
const search = el('#search');
const footer = el('footer');

function showSignedOut(message: string): void {
  status.textContent = message;
  statusRow.classList.remove('status-connected');
  connectButton.hidden = false;
  connectButton.toggleAttribute('disabled', !appKey());
  disconnectButton.hidden = true;
  search.hidden = true;
  footer.classList.add('signed-out');
}

function showConnected(account: Account): void {
  status.textContent = `Connected as ${account.name.display_name}`;
  statusRow.classList.add('status-connected');
  connectButton.hidden = true;
  disconnectButton.hidden = false;
  search.hidden = false;
  footer.classList.remove('signed-out');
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
    showSignedOut(state.message);
  } else {
    showSignedOut(state.status === 'no-app-key' ? 'Set DROPBOX_APP_KEY in .env to enable Dropbox.' : 'Not connected.');
  }
}

connectButton.addEventListener('click', async () => {
  connectButton.toggleAttribute('disabled', true);
  try {
    location.assign(await authorizeUrl());
  } catch (error) {
    showSignedOut(errorMessage(error));
  }
});

disconnectButton.addEventListener('click', () => {
  disconnect();
  showSignedOut('Not Connected.');
});

// On app resume, silently refresh the access token (if near expiry) and re-check the session.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    void render();
  }
});

void requestPersistentStorage();
void render();
