/**
 * Headless text helpers shared across the app — no DOM, no UI, no data access.
 */

/** `todo.txt` -> `todo`, `archive.tar.gz` -> `archive.tar`, `.gitignore` -> `.gitignore`. */
export function withoutExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}
