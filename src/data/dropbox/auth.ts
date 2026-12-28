import { randomString, s256Challenge } from './pkce';

const AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';

const VERIFIER_STORAGE_KEY = 'dropbox:pkce_verifier';
const STATE_STORAGE_KEY = 'dropbox:oauth_state';
const TOKENS_STORAGE_KEY = 'dropbox:tokens';

/** Refresh this long before the access token actually expires. */
const SECONDS = 1000;
const MINUTES = SECONDS * 60;
const EXPIRY_BUFFER_MS = 5 * MINUTES;

/** Thrown when Dropbox reports the stored grant (refresh token or code) is no longer valid. */
export class AuthRevokedError extends Error {}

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

export function appKey(): string | undefined {
  const key = import.meta.env.DROPBOX_APP_KEY;
  return key ? key : undefined;
}

/** Where Dropbox sends the user back to. Must be registered in the App Console. */
export function redirectUri(): string {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/index\.html$/, '');
  return url.toString();
}

function loadTokens(): TokenSet | undefined {
  const raw = localStorage.getItem(TOKENS_STORAGE_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as TokenSet;
  } catch {
    return undefined;
  }
}

function saveTokens(tokens: TokenSet): void {
  localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(tokens));
}

export function isConnected(): boolean {
  return loadTokens() !== undefined;
}

export function disconnect(): void {
  localStorage.removeItem(TOKENS_STORAGE_KEY);
}

/** Builds the Dropbox authorize URL and stashes the PKCE verifier + state for the callback. */
export async function authorizeUrl(): Promise<string> {
  const key = appKey();
  if (!key) throw new Error('DROPBOX_APP_KEY is not set');
  const verifier = randomString();
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_STORAGE_KEY, verifier);
  sessionStorage.setItem(STATE_STORAGE_KEY, state);
  const params = new URLSearchParams({
    client_id: key,
    response_type: 'code',
    redirect_uri: redirectUri(),
    token_access_type: 'offline',
    state,
    code_challenge: await s256Challenge(verifier),
    code_challenge_method: 'S256',
  });
  return `${AUTHORIZE_URL}?${params}`;
}

async function requestTokens(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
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
 * Handles a ?code=... redirect back from Dropbox. Returns true when a redirect
 * was handled, false when there was nothing to do.
 *
 * Single-flight: concurrent callers (e.g. startup render + visibilitychange)
 * share one exchange so the one-shot PKCE verifier is never consumed twice.
 */
export function completeLogin(): Promise<boolean> {
  loginInFlight ??= handleLoginRedirect().finally(() => {
    loginInFlight = undefined;
  });
  return loginInFlight;
}

async function handleLoginRedirect(): Promise<boolean> {
  const params = new URLSearchParams(location.search);
  const error = params.get('error');
  const code = params.get('code');
  const state = params.get('state');
  if (!error && !code) return false;

  const expectedState = sessionStorage.getItem(STATE_STORAGE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_STORAGE_KEY);
  sessionStorage.removeItem(STATE_STORAGE_KEY);
  sessionStorage.removeItem(VERIFIER_STORAGE_KEY);
  // The callback URL is one-shot: strip ?code/?error before doing anything else so
  // a failed or repeated render never re-processes the same code.
  history.replaceState(null, '', redirectUri());

  if (error) throw new Error(`Dropbox login failed: ${params.get('error_description') ?? error}`);
  if (!code) return false;
  if (!verifier || state !== expectedState) throw new Error('Dropbox login state mismatch; start over.');

  const key = appKey();
  if (!key) throw new Error('DROPBOX_APP_KEY is not set');
  let tokenResponse: TokenResponse;
  try {
    tokenResponse = await requestTokens({
      grant_type: 'authorization_code',
      code,
      client_id: key,
      code_verifier: verifier,
      redirect_uri: redirectUri(),
    });
  } catch (error) {
    if (error instanceof AuthRevokedError) throw new Error('Dropbox rejected the login code; connect again.');
    throw error;
  }
  if (!tokenResponse.refresh_token) {
    throw new Error('Dropbox did not return a refresh token; refusing to save a session that cannot be renewed.');
  }
  saveTokens({
    accessToken: tokenResponse.access_token,
    refreshToken: tokenResponse.refresh_token,
    expiresAt: Date.now() + tokenResponse.expires_in * 1000,
  });
  return true;
}

async function refresh(tokens: TokenSet): Promise<TokenSet> {
  if (!tokens.refreshToken) {
    // An unrefreshable session is as good as revoked — treat it like Dropbox rejected it.
    throw new AuthRevokedError('Dropbox access was revoked; connect again.');
  }
  const key = appKey();
  if (!key) throw new Error('DROPBOX_APP_KEY is not set');
  const tokenResponse = await requestTokens({
    grant_type: 'refresh_token',
    refresh_token: tokens.refreshToken,
    client_id: key,
  });
  const updated: TokenSet = {
    accessToken: tokenResponse.access_token,
    refreshToken: tokenResponse.refresh_token ?? tokens.refreshToken,
    expiresAt: Date.now() + tokenResponse.expires_in * 1000,
  };
  saveTokens(updated);
  return updated;
}

export async function getAccessToken(forceRefresh = false): Promise<string> {
  const tokens = loadTokens();
  if (!tokens) throw new Error('Not connected to Dropbox');
  if (!forceRefresh && Date.now() < tokens.expiresAt - EXPIRY_BUFFER_MS) return tokens.accessToken;
  try {
    return (await refresh(tokens)).accessToken;
  } catch (error) {
    // The refresh token itself was rejected — drop the dead session so the UI asks to reconnect.
    if (error instanceof AuthRevokedError) disconnect();
    throw error;
  }
}
