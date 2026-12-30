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

  const label = make('label', 'options-label', 'Search file extensions');
  label.htmlFor = 'options-extensions';

  const field = make('input', 'options-input');
  field.id = 'options-extensions';
  field.type = 'text';
  field.autocomplete = 'off';
  field.autocapitalize = 'off';
  field.spellcheck = false;
  field.value = formatSearchExtensions(loadSettings().searchExtensions);
  field.addEventListener('input', () => {
    saveSettings({ searchExtensions: parseSearchExtensions(field.value) });
  });

  const hint = make('p', 'options-hint', 'Comma-separated, no dots: md, txt. Leave empty to search every file type.');

  const body = make('div', 'options-body');
  body.append(label, field, hint);

  const article = make('article', 'screen-view');
  article.append(header, body);
  root.replaceChildren(article);
}

/** Clear <main>. */
export function hideOptions(): void {
  root.replaceChildren();
}
