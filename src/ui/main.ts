import './styles.scss';
import { getCurrentAccount, type Account } from '../data/dropbox/api';
import { appKey, authorizeUrl, completeLogin, disconnect, isConnected } from '../data/dropbox/auth';

function el<T extends Element>(selector: string): T {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

const status = el<HTMLParagraphElement>('#status');
const connectButton = el<HTMLButtonElement>('#connect');
const disconnectButton = el<HTMLButtonElement>('#disconnect');

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function showSignedOut(message: string): void {
  status.textContent = message;
  connectButton.hidden = false;
  connectButton.disabled = !appKey();
  disconnectButton.hidden = true;
}

function showConnected(account: Account): void {
  status.textContent = `Connected as ${account.name.display_name} (${account.email})`;
  connectButton.hidden = true;
  disconnectButton.hidden = false;
}

async function render(): Promise<void> {
  try {
    if (await completeLogin()) {
      status.textContent = 'Connected. Checking Dropbox…';
    }
  } catch (error) {
    showSignedOut(errorMessage(error));
    return;
  }

  if (!isConnected()) {
    showSignedOut(appKey() ? 'Not connected to Dropbox.' : 'Set DROPBOX_APP_KEY in .env to enable Dropbox.');
    return;
  }

  try {
    showConnected(await getCurrentAccount());
  } catch (error) {
    showSignedOut(errorMessage(error));
  }
}

connectButton.addEventListener('click', async () => {
  connectButton.disabled = true;
  try {
    location.assign(await authorizeUrl());
  } catch (error) {
    showSignedOut(errorMessage(error));
  }
});

disconnectButton.addEventListener('click', () => {
  disconnect();
  showSignedOut('Disconnected from Dropbox.');
});

void render();
