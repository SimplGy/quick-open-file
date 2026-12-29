/**
 * Screen 2 — main file view.
 *
 * Renders the opened text file into <main id="screen">. The persistent search
 * bar and the tiny status line stay in the footer (signed-in chrome, main.ts).
 *
 * Skeleton: the file is shown as a path header plus its text. Nothing loads
 * files from Dropbox yet — main.ts decides what to pass in.
 */
import { make, screenRoot } from '../dom';

export interface OpenFile {
  /** Full Dropbox path, e.g. /notes/todo.txt. */
  path: string;
  /** The file's text. */
  text: string;
}

/** Show a file, or the empty state when nothing has been opened yet. */
export function showFileView(file?: OpenFile): void {
  if (!file) {
    screenRoot().replaceChildren(make('p', 'screen-empty', 'No file open.'));
    return;
  }
  const article = make('article', 'file-view');
  article.append(make('h1', 'file-path', file.path), make('pre', 'file-text', file.text));
  screenRoot().replaceChildren(article);
}

/** Clear <main>. */
export function hideFileView(): void {
  screenRoot().replaceChildren();
}
