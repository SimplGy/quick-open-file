/**
 * Screen 4 — options.
 *
 * The app's settings, rendered into <main id="screen">: a header with the title
 * and a close button, and one field — the comma-separated list of file
 * extensions the Dropbox search looks in. Every keystroke is saved
 * (`src/data/settings.ts`), so there is nothing to submit; the list is back in
 * time for the next search. It is a full-screen view like the file view — the
 * footer (search bar included) is hidden while it is up — so the close button
 * is the way back.
 */
import type { OptionsScreenOptions } from '../../data/types/options';
import { clearAll, clearAllExcept } from '../../data/localstore';
import {
  formatSearchExtensions,
  loadSettings,
  parseSearchExtensions,
  saveSettings,
} from '../../data/settings';
import { el, make } from '../../utils/dom';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

/** Show the options screen. */
export function showOptions({ onClose }: OptionsScreenOptions): void {
  const closeButton = make('button', 'screen-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close options');
  closeButton.addEventListener('click', onClose);

  const heading = make('div', 'screen-heading');
  heading.append(make('h1', 'screen-title', 'Options'));

  const header = make('header', 'screen-header');
  header.append(heading, closeButton);

  const label = document.createElement('label');
  label.textContent = 'Search file extensions';
  label.htmlFor = 'options-extensions';

  const field = document.createElement('input');
  field.id = 'options-extensions';
  field.type = 'text';
  field.autocomplete = 'off';
  field.autocapitalize = 'off';
  field.spellcheck = false;
  field.value = formatSearchExtensions(loadSettings().searchExtensions);
  field.addEventListener('input', () => {
    saveSettings({ searchExtensions: parseSearchExtensions(field.value) });
  });

  const hint = make('p', 'hint', 'Comma-separated, no dots: md, txt. Leave empty to search every file type.');

  const body = make('div', 'body');
  body.append(label, field, hint);

  const clearHistory = make('button', 'text-link', 'Clear history');
  clearHistory.type = 'button';
  clearHistory.addEventListener('click', () => clearAllExcept(['dropboxTokens']));

  const clearEverything = make('button', 'text-link warning', 'Purge all cache');
  clearEverything.type = 'button';
  clearEverything.addEventListener('click', () => clearAll());

  const links = make('div', 'debug-links');
  links.append(clearHistory, clearEverything);

  const debug = make('section', 'debug');
  debug.append(make('h2', 'debug-title', 'Debug Controls'), links);

  const article = make('article', 'screen-view');
  article.append(header, body, debug);
  root.replaceChildren(article);
}

/** Clear <main>. */
export function hideOptions(): void {
  root.replaceChildren();
}
