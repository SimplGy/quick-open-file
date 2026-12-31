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
import type { FileMetadata, FullFile } from '../../data/types/file';
import { downloadFile } from '../../data/dropbox/api';
import { cachedFile, sameFileContents } from '../../data/loaded-files';
import { loadRecentFiles, recordOpenedFile } from '../../data/recent-files';
import { el, make } from '../../utils/dom';
import { errorMessage } from '../../utils/error';
import { extensionOf, formatDate, withoutExtension } from '../../utils/format';
import { renderMarkdown } from '../../utils/markdown';
import { relativeTime } from '../../utils/time';

/** The <main> every signed-in screen renders into (index.html). */
const root = el('#screen');

let openedId: string | undefined;

/** Show a file (header + its text, or a notice while loading / on error), or the empty state when nothing is open. */
export function showFileView(fullFile: FullFile, onClose: () => void): void {
  paint(fullFile.meta, fileBody(fullFile.meta, fullFile.text), onClose);
}

/**
 * The file's contents: Markdown files (`.md`) render as formatted HTML; every
 * other type is shown verbatim in monospace. The HTML comes from
 * `renderMarkdown()`, which escapes raw HTML in the source and drops unsafe
 * URLs, so it is safe to hand to `innerHTML` — the one place the app does.
 */
function fileBody(file: FileMetadata, text: string): HTMLElement {
  if (extensionOf(file.name) === 'md') {
    const rendered = make('div', 'markdown');
    rendered.innerHTML = renderMarkdown(text);
    return rendered;
  }
  return make('pre', 'file-text', text);
}

function paint(file: FileMetadata | undefined, body: HTMLElement, onClose: () => void): void {
  const closeButton = make('button', 'screen-close muted', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close');
  closeButton.addEventListener('click', onClose);

  // The header carries the file's full `Modified:` stamp — relative within the
  // last 7 days, a date beyond that — so the list can stay clean and only flag
  // recent activity.
  const heading = make('div', 'screen-heading');
  if (file) {
    heading.append(make('h1', 'screen-title', withoutExtension(file.name)));
    if (file.modifiedAt != null) {
      const modified = relativeTime(file.modifiedAt) ?? formatDate(file.modifiedAt);
      heading.append(make('p', 'file-modified muted text-s', `Modified: ${modified}`));
    }
  }

  const header = make('header', 'screen-header');
  header.append(heading, closeButton);

  const article = make('article', 'screen-view');
  article.append(header, body);
  root.replaceChildren(article);
}

export async function openFile(fileId: string, onClose: () => void): Promise<void> {
  if (openedId === fileId) return;
  openedId = fileId;
  const cached = cachedFile(fileId);
  const known = cached ? undefined : loadRecentFiles().find((candidate) => candidate.id === fileId);
  if (cached) showFileView(cached, onClose);
  else paint(known, make('p', 'file-notice muted', 'Loading…'), onClose);
  try {
    const fullFile = await downloadFile(fileId);
    recordOpenedFile(fullFile.meta);
    if (openedId !== fileId) return;
    if (cached && sameFileContents(cached, fullFile)) return;
    showFileView(fullFile, onClose);
  } catch (error) {
    if (openedId !== fileId || cached) return;
    paint(known, make('p', 'file-notice muted', `Could not load the file: ${errorMessage(error)}`), onClose);
  }
}

/** Clear <main>. */
export function hideFileView(): void {
  openedId = undefined;
  root.replaceChildren();
}
