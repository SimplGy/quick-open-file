/** Dropbox account and session shapes (storage: `fast-open:dropbox-tokens`). */

/** Dropbox account from `users/get_current_account` (the fields the app uses). */
export interface Account {
  account_id: string;
  email: string;
  name: {
    display_name: string;
  };
}

/** The durable Dropbox session stored in `localStorage` under `fast-open:dropbox-tokens`. */
export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds; refreshed `EXPIRY_BUFFER_MS` before this. */
  expiresAt: number;
}

/** What the app should show after `resolveConnection()` (auth states A–H). */
export type ConnectionState =
  | { status: 'no-app-key' }
  | { status: 'signed-out' }
  | { status: 'connected'; account: Account }
  | { status: 'error'; message: string };
