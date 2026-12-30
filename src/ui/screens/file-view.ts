/**
 * Screen 2 — main file view.
 *
 * Renders the opened text file into <main id="screen">: a header bar with the
 * file name (no extension, no path), its `Modified:` stamp and a close button
 * in the top right, then the file's contents below it — rendered Markdown for a
 * `.md` file (`renderMarkdown()`), verbatim monospace text for anything else.
 * The persistent search bar and the tiny status line stay in the footer
 * (signed-in chrome, main.ts).
 */
import type { FileMetadata } from '../../data/types/file';
import { el, make } from '../../utils/dom';
import { extensionOf, formatDate, withoutExtension } from '../../utils/format';
import { renderMarkdown } from '../../utils/markdown';
import { relativeTime } from '../../utils/time';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

export interface OpenFile {
  /** The file that was opened (Dropbox id, pretty name, optional display path). */
  file?: FileMetadata;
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
    root.replaceChildren(make('p', 'screen-empty', 'No file open.'));
    return;
  }
  const closeButton = make('button', 'file-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close');
  closeButton.addEventListener('click', open.onClose);

  // The header carries the file's full `Modified:` stamp — relative within the
  // last 7 days, a date beyond that — so the list can stay clean and only flag
  // recent activity.
  const heading = make('div', 'file-heading');
  if (open.file) {
    heading.append(make('h1', 'file-title', withoutExtension(open.file.name)));
    if (open.file.modifiedAt !== undefined) {
      const modified = relativeTime(open.file.modifiedAt) ?? formatDate(open.file.modifiedAt);
      heading.append(make('p', 'file-modified', `Modified: ${modified}`));
    }
  }

  const header = make('header', 'file-header');
  header.append(heading, closeButton);

  const article = make('article', 'file-view');
  article.append(header);
  if (open.notice !== undefined) article.append(make('p', 'file-notice', open.notice));
  else if (open.file) article.append(fileBody(open.file, open.text ?? ''));
  root.replaceChildren(article);
}

/**
 * The file's contents: Markdown files (`.md`) render as formatted HTML; every
 * other type is shown verbatim in monospace. The HTML comes from
 * `renderMarkdown()`, which escapes raw HTML in the source and drops unsafe
 * URLs, so it is safe to hand to `innerHTML` — the one place the app does.
 */
function fileBody(file: FileMetadata, text: string): HTMLElement {
  if (extensionOf(file.name) === 'md') {
    const rendered = make('div', 'file-markdown');
    rendered.innerHTML = renderMarkdown(text);
    return rendered;
  }
  return make('pre', 'file-text', text);
}

/** Clear <main>. */
export function hideFileView(): void {
  root.replaceChildren();
}

