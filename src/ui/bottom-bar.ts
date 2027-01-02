import type { Account } from '../data/types/dropbox';
import { recordSearch } from '../data/search-history';
import { el } from '../utils/dom';
import { currentAppUrl, navigate } from './router';

// Signed-in footer: the search bar and the tiny status line.
const footer = el('footer');
const statusRow = el('#status-row');
const status = el('#status');
const connectButton = el('#connect');
const optionsButton = el('#options');
const searchBar = el('#search');
const searchInput = el<HTMLInputElement>('#search-input');
const searchClearButton = el<HTMLButtonElement>('#search-clear');

export function showSignedInBottomBar(account: Account) {
  status.textContent = `Connected as ${account.name.display_name}`;
  statusRow.classList.add('status-connected');
  connectButton.hidden = true;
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

export function searchBoxQuery(): string {
  return searchInput.value.trim();
}

export function focusSearch() {
  searchInput.focus({ preventScroll: true });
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

function submitSearch() {
  const query = searchInput.value.trim();
  const current = currentAppUrl();
  if (query === current.query) return;
  if (query) recordSearch(query);
  navigate({ route: current.route, query });
}

let pointerOutsideSearch = false;

document.addEventListener(
  'pointerdown',
  (event) => {
    pointerOutsideSearch = !(event.target instanceof Node && searchBar.contains(event.target));
  },
  true,
);

searchInput.addEventListener('focus', () => {
  pointerOutsideSearch = false;
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  submitSearch();
});

searchInput.addEventListener('blur', () => {
  if (pointerOutsideSearch) return;
  submitSearch();
});

searchInput.addEventListener('input', clearEmptySearch);
searchInput.addEventListener('search', clearEmptySearch);

searchClearButton.addEventListener('click', () => {
  searchInput.value = '';
  syncClearButton();
  const current = currentAppUrl();
  if (current.query !== '') navigate({ route: current.route, query: '' });
});

optionsButton.addEventListener('click', () => {
  navigate({ route: { name: 'options' }, query: currentAppUrl().query });
});
