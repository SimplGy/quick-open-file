/**
 * Headless crypto / encoding helpers — no DOM, no module dependencies; only the
 * platform globals `btoa`, `crypto` and `TextEncoder` (present in browsers and
 * Node).
 */

/** Base64url (RFC 4648 §5): `+` -> `-`, `/` -> `_`, no `=` padding. */
export function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** `byteCount` random bytes, base64url-encoded (32 bytes -> 43 characters). */
export function randomString(byteCount = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(byteCount)));
}

/** PKCE S256 code challenge: `base64url(SHA-256(verifier))`. */
export async function s256Challenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}
