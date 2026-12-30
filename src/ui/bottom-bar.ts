import type { Account } from '../data/types/dropbox';
import { recordSearch } from '../data/search-history';
import { el } from '../utils/dom';
import { currentAppUrl, navigate } from './router';

// Signed-in footer: the search bar and the tiny status line.
const footer = el('footer');
const statusRow = el('#status-row');
const status = el('#status');
const connectButton = el('#connect');
const disconnectButton = el('#disconnect');
const optionsButton = el('#options');
const searchBar = el('#search');
const searchInput = el<HTMLInputElement>('#search-input');
const searchClearButton = el<HTMLButtonElement>('#search-clear');

export function showSignedInBottomBar(account: Account) {
  status.textContent = `Connected as ${account.name.display_name}`;
  statusRow.classList.add('status-connected');
  connectButton.hidden = true;
  disconnectButton.hidden = false;
  optionsButton.hidden = false;
  searchBar.hidden = false;
}

export function setViewingFile(viewing: boolean) {
  footer.classList.toggle('viewing-file', viewing);
}

export function syncSearchBox(query: string) {
  searchInput.value = query;
  searchClearButton.hidden = query === '';
}

export function focusSearch() {
  searchInput.focus({ preventScroll: true });
}

export function onDisconnectClick(listener: () => void) {
  disconnectButton.addEventListener('click', listener);
}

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

searchInput.addEventListener('input', clearEmptySearch);
searchInput.addEventListener('search', clearEmptySearch);

searchClearButton.addEventListener('click', () => {
  searchInput.value = '';
  syncClearButton();
  searchInput.focus();
  const current = currentAppUrl();
  if (current.query !== '') navigate({ route: current.route, query: '' });
});

optionsButton.addEventListener('click', () => {
  navigate({ route: { name: 'options' }, query: currentAppUrl().query });
});
