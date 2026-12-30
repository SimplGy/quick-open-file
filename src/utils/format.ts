/**
 * Headless text helpers shared across the app — no DOM, no UI, no data access.
 */

/** `todo.txt` -> `todo`, `archive.tar.gz` -> `archive.tar`, `.gitignore` -> `.gitignore`. */
export function withoutExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * Epoch ms -> a calendar date in the runtime's current locale (`1/2/2026` in
 * en-US, `02/01/2026` in en-GB, `02.01.2026` in de-DE). Date only — no time of
 * day. `locale` is there for tests; the app leaves it out.
 */
export function formatDate(epochMs: number, locale?: string): string {
  return new Date(epochMs).toLocaleDateString(locale);
}

/**
 * File extensions the way Dropbox's search wants them: lowercase, no leading
 * dots, no blanks, no repeats, in the order given
 * (`['.MD', ' txt ', 'md', '']` -> `['md', 'txt']`).
 */
export function normalizeExtensions(extensions: readonly string[]): string[] {
  const cleaned: string[] = [];
  for (const entry of extensions) {
    const extension = entry.trim().replace(/^\.+/, '').toLowerCase();
    if (extension && !cleaned.includes(extension)) cleaned.push(extension);
  }
  return cleaned;
}
