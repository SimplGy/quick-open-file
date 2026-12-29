/**
 * Screen 2 — main file view.
 *
 * Renders the opened text file into <main id="screen">. The persistent search
 * bar and the tiny status line stay in the footer (signed-in chrome, main.ts).
 *
 * Skeleton: the file is shown as a header (its display path, or its name when
 * Dropbox gave no path) plus its text. Nothing loads files from Dropbox yet —
 * main.ts decides what to pass in.
 */
import type { FileRef } from '../../data/types/file';
import { make, screenRoot } from '../dom';

export interface OpenFile {
  /** The file that was opened (Dropbox id, pretty name, optional display path). */
  file: FileRef;
  /** The file's text. */
  text: string;
}

/** Show a file, or the empty state when nothing has been opened yet. */
export function showFileView(open?: OpenFile): void {
  if (!open) {
    screenRoot().replaceChildren(make('p', 'screen-empty', 'No file open.'));
    return;
  }
  const article = make('article', 'file-view');
  article.append(make('h1', 'file-path', open.file.path ?? open.file.name), make('pre', 'file-text', open.text));
  screenRoot().replaceChildren(article);
}

/** Clear <main>. */
export function hideFileView(): void {
  screenRoot().replaceChildren();
}

