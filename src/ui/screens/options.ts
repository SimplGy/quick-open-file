/**
 * Screen 4 — options.
 *
 * The app's settings, rendered into <main id="screen">: a header with the title
 * and a close button, and one field — the comma-separated list of file
 * extensions the Dropbox search looks in. Every keystroke is saved
 * (`src/data/settings.ts`), so there is nothing to submit; the list is back in
 * time for the next search. The footer is hidden while this screen is up (the
 * search box would be a second text field on screen, which turns on the iOS
 * keyboard's field-navigation arrows), so the close button is the way back.
 */
import {
  formatSearchExtensions,
  loadSettings,
  parseSearchExtensions,
  saveSettings,
} from '../../data/settings';
import { el, make } from '../../utils/dom';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

export interface OptionsScreenOptions {
  /** Called when the header's close button is tapped (back to the file list). */
  onClose: () => void;
}

/** Show the options screen. */
export function showOptions({ onClose }: OptionsScreenOptions): void {
  const closeButton = make('button', 'file-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close options');
  closeButton.addEventListener('click', onClose);

  const header = make('header', 'file-header');
  header.append(make('h1', 'file-title', 'Options'), closeButton);

  const label = make('label', 'options-label', 'Search file extensions');
  label.htmlFor = 'options-extensions';

  const field = document.createElement('textarea');
  field.id = 'options-extensions';
  field.className = 'options-input';
  field.rows = 2;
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

  const article = make('article', 'file-view');
  article.append(header, body);
  root.replaceChildren(article);
}

/** Clear <main>. */
export function hideOptions(): void {
  root.replaceChildren();
}
