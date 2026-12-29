/**
 * Headless helpers for turning thrown values into display strings.
 */

/** A display string for anything thrown: `Error` → its message, anything else → `String(value)`. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
