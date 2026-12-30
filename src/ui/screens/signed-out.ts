/**
 * Screen 1 — not logged in (splash).
 *
 * While the app is signed out the footer becomes the whole screen (`signed-out`
 * on <footer>): the app logo, the message plus one big Connect Dropbox button,
 * and nothing else on screen. The splash lives in the footer rather than <main>
 * because the footer already holds the status line and the Connect button; the
 * signed-in chrome in main.ts puts those same elements back to work once
 * connected. The logo is hidden again on the way out so the footer's signed-in
 * layout is unchanged.
 */
import { appKey, authorizeUrl } from '../../data/dropbox/auth';
import { errorMessage } from '../../utils/error';
import { el } from '../../utils/dom';

const footer = el('footer');
const logo = el<HTMLImageElement>('#logo');
const statusRow = el('#status-row');
const status = el('#status');
const connectButton = el<HTMLButtonElement>('#connect');
const disconnectButton = el('#disconnect');
const optionsButton = el('#options');
const searchBar = el('#search');

/** Show the splash with `message` ("Not connected.", an auth error, ...). */
export function showSignedOut(message: string): void {
  status.textContent = message;
  statusRow.classList.remove('status-connected');
  logo.hidden = false;
  connectButton.hidden = false;
  connectButton.toggleAttribute('disabled', !appKey());
  disconnectButton.hidden = true;
  optionsButton.hidden = true;
  searchBar.hidden = true;
  footer.classList.add('signed-out');
}

/** Leave the splash (the signed-in chrome in main.ts takes the footer back). */
export function hideSignedOut(): void {
  logo.hidden = true;
  footer.classList.remove('signed-out');
}

connectButton.addEventListener('click', async () => {
  connectButton.toggleAttribute('disabled', true);
  try {
    location.assign(await authorizeUrl());
  } catch (error) {
    showSignedOut(errorMessage(error));
  }
});
