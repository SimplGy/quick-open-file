/**
 * Markdown -> HTML for the file view, with the sharp edges filed off.
 *
 * `marked` (zero dependencies, ~24 kB gzipped in the bundle) does the parsing;
 * the file's
 * contents are the user's own Dropbox data, so the one thing this wrapper adds
 * is safety against a hostile file: raw HTML in the source is shown as text
 * instead of being interpreted, and links/images may only point at http(s),
 * mailto or a relative URL — anything else (`javascript:`, `data:`, ...) is
 * dropped (for a link the label stays, for an image the alt text stays).
 *
 * Headless: takes markdown text, returns an HTML string. No DOM, so it can be
 * tested directly; the file view puts the result into the page.
 */
import { Marked } from 'marked';

/** Escape text so it is safe inside element content or a quoted attribute. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** The URL if it is a web, mail or relative URL; `undefined` for anything else. */
export function safeUrl(href: string): string | undefined {
  const url = href.trim();
  if (!url) return undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url);
  if (!scheme) return url; // relative path, fragment or query
  return /^(https?|mailto)$/i.test(scheme[1]) ? url : undefined;
}

const markdown = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      const url = safeUrl(href);
      if (!url) return label;
      const titleAttribute = title ? ` title="${escapeHtml(title)}"` : '';
      return `<a href="${escapeHtml(url)}"${titleAttribute}>${label}</a>`;
    },
    image({ href, title, text }) {
      const url = safeUrl(href);
      if (!url) return escapeHtml(text);
      const titleAttribute = title ? ` title="${escapeHtml(title)}"` : '';
      return `<img src="${escapeHtml(url)}" alt="${escapeHtml(text)}"${titleAttribute}>`;
    },
  },
});

/** Markdown source -> HTML. */
export function renderMarkdown(source: string): string {
  return markdown.parse(source, { async: false });
}
