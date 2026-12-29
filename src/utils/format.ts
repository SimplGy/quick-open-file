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
