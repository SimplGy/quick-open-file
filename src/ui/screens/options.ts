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
import { minidenticon } from 'minidenticons';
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

function advancedOption(link: HTMLElement, hint: string): HTMLElement {
  const option = make('div', 'advanced-option');
  option.append(link, make('p', 'advanced-hint muted text-s', hint));
  return option;
}

/** Show the options screen. */
export function showOptions({ onClose, onDisconnect }: OptionsScreenOptions): void {
  const closeButton = make('button', 'screen-close muted', '×');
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

  const hint = make('p', 'hint muted text-s', 'Comma-separated, no dots: md, txt. Leave empty to search every file type.');

  const body = make('div', 'body');
  body.append(label, field, hint);

  const clearHistory = make('button', 'text-link', 'Clear history');
  clearHistory.type = 'button';
  clearHistory.addEventListener('click', () => clearAllExcept(['dropboxTokens']));

  const clearEverything = make('button', 'text-link warning', 'Purge all cache');
  clearEverything.type = 'button';
  clearEverything.addEventListener('click', () => clearAll());

  const disconnectFromDropbox = make('button', 'text-link', 'Disconnect from Dropbox');
  disconnectFromDropbox.type = 'button';
  disconnectFromDropbox.addEventListener('click', onDisconnect);

  const links = make('div', 'advanced-links');
  links.append(
    advancedOption(clearHistory, 'Get rid of cached recent files.'),
    advancedOption(disconnectFromDropbox, 'Log out, in case you want to switch accounts.'),
    advancedOption(clearEverything, 'Seems scary. Not actually that scary — we just delete everything in local storage.'),
  );

  const advanced = make('section', 'advanced');
  advanced.append(make('h2', 'advanced-title', 'Advanced'), links);

  const revision = make('p', 'version muted text-xs', `Revision: ${import.meta.env.VITE_COMMIT_HASH}`);
  const revisionMark = document.createElement('img');
  revisionMark.src = `data:image/svg+xml;utf8,${encodeURIComponent(minidenticon(import.meta.env.VITE_COMMIT_HASH ?? '', 60, 45))}`;
  revision.append(revisionMark);

  const article = make('article', 'screen-view');
  article.append(header, body, advanced, revision);
  root.replaceChildren(article);
}

/** Clear <main>. */
export function hideOptions(): void {
  root.replaceChildren();
}
