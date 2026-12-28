import { randomString, s256Challenge } from './pkce';

/**
 * Dropbox OAuth 2.0 — Authorization Code flow with PKCE for a public client.
 * Transcribed from https://developers.dropbox.com/oauth-guide#implementing-pkce
 *
 *  1. Send the user to https://www.dropbox.com/oauth2/authorize with
 *     client_id, response_type=code, redirect_uri, state, code_challenge,
 *     code_challenge_method=S256 (plus token_access_type=offline for a refresh_token).
 *  2. Dropbox redirects back to redirect_uri?code=...&state=...
 *  3. POST https://api.dropboxapi.com/oauth2/token (application/x-www-form-urlencoded) with
 *     code, grant_type=authorization_code, client_id, code_verifier, redirect_uri.
 *  4. Call the API with `Authorization: Bearer <access_token>`.
 *
 * Refreshing: POST the same token endpoint with
 *     grant_type=refresh_token, refresh_token, client_id.
 *
 * Docs also require the authorize page to open in the system browser, never in
 * a web-view, so users who sign in to Dropbox with their Google account can
 * complete the Google flow.
 */

const AUTHORIZE_ENDPOINT = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_ENDPOINT = 'https://api.dropboxapi.com/oauth2/token';

const CODE_VERIFIER_KEY = 'dropbox:pkce_verifier';
const OAUTH_STATE_KEY = 'dropbox:oauth_state';
const TOKENS_KEY = 'dropbox:tokens';

/** Refresh this long before the access token actually expires. */
const SECONDS = 1000;
const MINUTES = 60 * SECONDS;
const EXPIRY_BUFFER_MS = 5 * MINUTES;

export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

/** Dropbox answered the token endpoint with 400 invalid_grant: the code or refresh token is dead. */
export class AuthRevokedError extends Error {}

export function appKey(): string | undefined {
  const key = import.meta.env.DROPBOX_APP_KEY;
  return key ? key : undefined;
}

/** Must exactly match a Redirect URI registered for the app in the Dropbox App Console. */
export function redirectUri(): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/index\.html$/, '');
  return url.toString();
}

function loadTokens(): TokenSet | undefined {
  const raw = localStorage.getItem(TOKENS_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as TokenSet;
  } catch {
    return undefined;
  }
}

function saveTokens(tokens: TokenSet): void {
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
}

export function isConnected(): boolean {
  return loadTokens() !== undefined;
}

export function disconnect(): void {
  localStorage.removeItem(TOKENS_KEY);
}

/** Step 1 — the Dropbox authorization URL (PKCE: S256 challenge of a random verifier). */
export async function authorizeUrl(): Promise<string> {
  const key = appKey();
  if (!key) throw new Error('DROPBOX_APP_KEY is not set');
  const codeVerifier = randomString(32); // 43 chars of [A-Za-z0-9_-] (spec: 43-128 of [A-Za-z0-9-._~])
  const state = randomString(16);
  sessionStorage.setItem(CODE_VERIFIER_KEY, codeVerifier);
  sessionStorage.setItem(OAUTH_STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: key,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge: await s256Challenge(codeVerifier),
    code_challenge_method: 'S256',
    token_access_type: 'offline',
    state,
  });
  return `${AUTHORIZE_ENDPOINT}?${params.toString()}`;
}

/** Step 3 and refresh — POST the Dropbox token endpoint (form-encoded). */
async function postToken(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  if (!response.ok) {
    const body = await response.text();
    if (response.status === 400 && body.includes('invalid_grant')) {
      throw new AuthRevokedError('Dropbox access was revoked; connect again.');
    }
    throw new Error(`Dropbox token request failed (${response.status}): ${body}`);
  }
  return (await response.json()) as TokenResponse;
}

let loginInFlight: Promise<boolean> | undefined;

/**
 * Steps 2-3 — consume the redirect back from Dropbox. Returns true when a code
 * was exchanged, false when the URL carried no callback. One-shot: the query
 * and the transient PKCE state are consumed before any network call, and
 * concurrent callers share the same exchange.
 */
export function completeLogin(): Promise<boolean> {
  loginInFlight ??= handleRedirectBack().finally(() => {
    loginInFlight = undefined;
  });
  return loginInFlight;
}

async function handleRedirectBack(): Promise<boolean> {
  const query = new URLSearchParams(location.search);
  const error = query.get('error');
  const code = query.get('code');
  const state = query.get('state');
  if (!error && !code) return false;

  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  const codeVerifier = sessionStorage.getItem(CODE_VERIFIER_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
  sessionStorage.removeItem(CODE_VERIFIER_KEY);
  history.replaceState(null, '', redirectUri());

  if (error) throw new Error(`Dropbox login failed: ${query.get('error_description') ?? error}`);
  if (!code) return false;
  if (!codeVerifier || state !== expectedState) throw new Error('Dropbox login state mismatch; start over.');

  const key = appKey();
  if (!key) throw new Error('DROPBOX_APP_KEY is not set');

  let tokenResponse: TokenResponse;
  try {
    tokenResponse = await postToken({
      code,
      grant_type: 'authorization_code',
      client_id: key,
      redirect_uri: redirectUri(),
      code_verifier: codeVerifier,
    });
  } catch (e) {
    if (e instanceof AuthRevokedError) throw new Error('Dropbox rejected the login code; connect again.');
    throw e;
  }
  if (!tokenResponse.refresh_token) {
    throw new Error('Dropbox did not return a refresh token; refusing to save a session that cannot be renewed.');
  }
  saveTokens({
    accessToken: tokenResponse.access_token,
    refreshToken: tokenResponse.refresh_token,
    expiresAt: Date.now() + tokenResponse.expires_in * SECONDS,
  });
  return true;
}

/** Refresh the short-lived access token using the long-lived refresh token. */
async function refresh(tokens: TokenSet): Promise<TokenSet> {
  if (!tokens.refreshToken) {
    throw new AuthRevokedError('Dropbox access was revoked; connect again.');
  }
  const key = appKey();
  if (!key) throw new Error('DROPBOX_APP_KEY is not set');
  const tokenResponse = await postToken({
    grant_type: 'refresh_token',
    refresh_token: tokens.refreshToken,
    client_id: key,
  });
  const updated: TokenSet = {
    accessToken: tokenResponse.access_token,
    refreshToken: tokenResponse.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + tokenResponse.expires_in * SECONDS,
  };
  saveTokens(updated);
  return updated;
}

/** Step 4 — a valid bearer token for API calls, refreshing when near expiry. */
export async function getAccessToken(forceRefresh = false): Promise<string> {
  const tokens = loadTokens();
  if (!tokens) throw new Error('Not connected to Dropbox');
  if (!forceRefresh && Date.now() < tokens.expiresAt - EXPIRY_BUFFER_MS) return tokens.accessToken;
  try {
    return (await refresh(tokens)).accessToken;
  } catch (error) {
    if (error instanceof AuthRevokedError) disconnect();
    throw error;
  }
}

