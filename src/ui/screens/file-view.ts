/**
 * Screen 2 — main file view.
 *
 * Renders the opened text file into <main id="screen">: a header bar with the
 * file name (no extension, no path) and a close button in the top right, then
 * the file's text below it. The persistent search bar and the tiny status line
 * stay in the footer (signed-in chrome, main.ts).
 */
import type { FileRef } from '../../data/types/file';
import { make, screenRoot } from '../dom';
import { withoutExtension } from '../../utils/format';

export interface OpenFile {
  /** The file that was opened (Dropbox id, pretty name, optional display path). */
  file: FileRef;
  /** The file's text, once loaded from Dropbox. */
  text?: string;
  /** A one-line notice shown instead of the body (e.g. "Loading…" or a load error). */
  notice?: string;
  /** Called when the header's close button is tapped (back to the file list). */
  onClose: () => void;
}

/** Show a file (header + its text, or a notice while loading / on error), or the empty state when nothing is open. */
export function showFileView(open?: OpenFile): void {
  if (!open) {
    screenRoot().replaceChildren(make('p', 'screen-empty', 'No file open.'));
    return;
  }
  const closeButton = make('button', 'file-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close');
  closeButton.addEventListener('click', open.onClose);

  const header = make('header', 'file-header');
  header.append(make('h1', 'file-title', withoutExtension(open.file.name)), closeButton);

  const body =
    open.notice === undefined ? make('pre', 'file-text', open.text ?? '') : make('p', 'file-notice', open.notice);

  const article = make('article', 'file-view');
  article.append(header, body);
  screenRoot().replaceChildren(article);
}

/** Clear <main>. */
export function hideFileView(): void {
  screenRoot().replaceChildren();
}

