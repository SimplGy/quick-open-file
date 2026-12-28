import './styles.scss';
import { getCurrentAccount, type Account } from '../data/dropbox/api';
import { appKey, authorizeUrl, completeLogin, disconnect, isConnected } from '../data/dropbox/auth';
import { requestPersistentStorage } from '../data/storage';

function el(selector: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const status = el('#status');
const connectButton = el('#connect');
const disconnectButton = el('#disconnect');

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function showSignedOut(message: string): void {
  status.textContent = message;
  connectButton.hidden = false;
  connectButton.toggleAttribute('disabled', !appKey());
  disconnectButton.hidden = true;
}

function showConnected(account: Account): void {
  status.textContent = `Connected as ${account.name.display_name} (${account.email})`;
  connectButton.hidden = true;
  disconnectButton.hidden = false;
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
  try {
    if (await completeLogin()) {
      status.textContent = 'Connected. Checking Dropbox…';
    }
  } catch (error) {
    showSignedOut(errorMessage(error));
    return;
  }

  if (!isConnected()) {
    showSignedOut(appKey() ? 'Not connected.' : 'Set DROPBOX_APP_KEY in .env to enable Dropbox.');
    return;
  }

  try {
    showConnected(await getCurrentAccount());
  } catch (error) {
    showSignedOut(errorMessage(error));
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
