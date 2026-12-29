import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubGlobals, stubStorage } from '../../../tests/mocks/globals';
import {
  TOKEN_URL,
  tokenErrors,
  authorizationCodeSuccess,
  authorizationCodeNoRefresh,
  redirectErrors,
  json,
  mockDropboxFetch,
  refreshSuccess,
} from '../../../tests/mocks/dropbox';
import { s256Challenge } from './pkce';
import { AuthRevokedError, authorizeUrl, completeLogin, getAccessToken, isConnected } from './auth';

const TOKENS_KEY = 'dropbox:tokens';
const VERIFIER_KEY = 'dropbox:pkce_verifier';
const STATE_KEY = 'dropbox:oauth_state';
const REDIRECT_URI = 'https://www.simple.gy/quick-open-file/';

let browser: ReturnType<typeof stubGlobals>;

const seedTokens = (tokens: { accessToken: string; refreshToken: string; expiresAt: number }) =>
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
const storedTokens = () => JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null');
const freshTokens = () => ({
  accessToken: 'AT-FRESH',
  refreshToken: 'RT-1',
  expiresAt: Date.now() + 3 * 3600_000,
});

function seedCallback(search = '?code=CODE-1&state=STATE-1') {
  browser.setUrl(search);
  sessionStorage.setItem(VERIFIER_KEY, 'VERIFIER-1');
  sessionStorage.setItem(STATE_KEY, 'STATE-1');
}

beforeEach(() => {
  vi.stubEnv('DROPBOX_APP_KEY', 'test-app-key');
  stubStorage();
  browser = stubGlobals();
});

describe('authorizeUrl()', () => {
  it('builds the Dropbox PKCE authorize URL and stashes verifier + state', async () => {
    const url = new URL(await authorizeUrl());
    expect(url.origin + url.pathname).toBe('https://www.dropbox.com/oauth2/authorize');
    expect(url.searchParams.get('client_id')).toBe('test-app-key');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT_URI);
    expect(url.searchParams.get('token_access_type')).toBe('offline');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');

    const verifier = sessionStorage.getItem(VERIFIER_KEY)!;
    // PKCE spec: 43-128 chars from [A-Za-z0-9-._~]
    expect(verifier).toMatch(/^[0-9a-zA-Z\-._~]{43,128}$/);
    expect(url.searchParams.get('code_challenge')).toBe(await s256Challenge(verifier));
    expect(url.searchParams.get('state')).toBe(sessionStorage.getItem(STATE_KEY));
    // Exactly the documented authorize parameters, nothing else.
    expect([...url.searchParams.keys()].sort()).toEqual([
      'client_id',
      'code_challenge',
      'code_challenge_method',
      'redirect_uri',
      'response_type',
      'state',
      'token_access_type',
    ]);
  });

  it('throws when DROPBOX_APP_KEY is missing', async () => {
    vi.stubEnv('DROPBOX_APP_KEY', '');
    await expect(authorizeUrl()).rejects.toThrow('DROPBOX_APP_KEY is not set');
  });
});

describe('completeLogin(): authorization_code responses', () => {
  it('exchanges the code with PKCE, saves tokens, and strips the URL', async () => {
    seedCallback();
    const { calls } = mockDropboxFetch(() => json(authorizationCodeSuccess()));
    const before = Date.now();

    await expect(completeLogin()).resolves.toBe(true);

    expect(calls).toHaveLength(1);
    // Documented token exchange: POST form-encoded to /oauth2/token with exactly these params.
    expect(calls[0].url).toBe(TOKEN_URL);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].contentType).toContain('application/x-www-form-urlencoded');
    const form = calls[0].form!;
    expect(form.get('grant_type')).toBe('authorization_code');
    expect(form.get('code')).toBe('CODE-1');
    expect(form.get('client_id')).toBe('test-app-key');
    expect(form.get('code_verifier')).toBe('VERIFIER-1');
    expect(form.get('redirect_uri')).toBe(REDIRECT_URI);
    expect([...form.keys()].sort()).toEqual(['client_id', 'code', 'code_verifier', 'grant_type', 'redirect_uri']);

    const tokens = storedTokens();
    expect(tokens.accessToken).toBe('sl.ACCESS-1');
    expect(tokens.refreshToken).toBe('REFRESH-1');
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 14400 * 1000);

    expect(browser.location.search).toBe('');
    expect(browser.replaceStateCalls).toHaveLength(1);
    expect(sessionStorage.getItem(VERIFIER_KEY)).toBeNull();
    expect(sessionStorage.getItem(STATE_KEY)).toBeNull();
  });

  it('is a no-op the second time (one-shot callback)', async () => {
    seedCallback();
    const { calls } = mockDropboxFetch(() => json(authorizationCodeSuccess()));
    await completeLogin();
    await expect(completeLogin()).resolves.toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('returns false and calls nothing when the URL has no callback', async () => {
    const { calls } = mockDropboxFetch(() => json(authorizationCodeSuccess()));
    await expect(completeLogin()).resolves.toBe(false);
    expect(calls).toHaveLength(0);
    expect(browser.replaceStateCalls).toHaveLength(0);
  });

  it('shares one exchange between concurrent calls (single-flight)', async () => {
    seedCallback();
    const { calls } = mockDropboxFetch(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return json(authorizationCodeSuccess());
    });
    await expect(Promise.all([completeLogin(), completeLogin(), completeLogin()])).resolves.toEqual([true, true, true]);
    expect(calls).toHaveLength(1);
  });

  it('refuses to save a session when Dropbox returns no refresh_token', async () => {
    seedCallback();
    mockDropboxFetch(() => json(authorizationCodeNoRefresh()));
    await expect(completeLogin()).rejects.toThrow(/refresh token/);
    expect(storedTokens()).toBeNull();
    expect(browser.location.search).toBe('');
  });

  it('reports a rejected/expired code and leaves existing tokens alone', async () => {
    const existing = { accessToken: 'OLD-AT', refreshToken: 'OLD-RT', expiresAt: Date.now() + 1000 };
    seedTokens(existing);
    seedCallback();
    mockDropboxFetch(() => json(tokenErrors.invalidGrantCode, 400));

    await expect(completeLogin()).rejects.toThrow('Dropbox rejected the login code; connect again.');
    expect(storedTokens()).toEqual(existing);
    expect(browser.location.search).toBe('');
  });

  it('surfaces invalid_client / invalid_request token errors', async () => {
    seedCallback();
    mockDropboxFetch(() => json(tokenErrors.invalidClient, 400));
    await expect(completeLogin()).rejects.toThrow(/Dropbox token request failed \(400\)/);
    expect(storedTokens()).toBeNull();

    seedCallback();
    mockDropboxFetch(() => json(tokenErrors.invalidRequest, 400));
    await expect(completeLogin()).rejects.toThrow(/Dropbox token request failed \(400\)/);
  });

  it('surfaces a token endpoint 500', async () => {
    seedCallback();
    mockDropboxFetch(() => new Response('server error', { status: 500 }));
    await expect(completeLogin()).rejects.toThrow(/Dropbox token request failed \(500\)/);
    expect(storedTokens()).toBeNull();
  });

  it('surfaces a network failure during the exchange and still strips the URL', async () => {
    seedCallback();
    mockDropboxFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    await expect(completeLogin()).rejects.toThrow('Failed to fetch');
    expect(storedTokens()).toBeNull();
    expect(browser.location.search).toBe('');
  });

  it('reports state mismatch for a tampered state without calling Dropbox', async () => {
    seedCallback('?code=CODE-1&state=TAMPERED');
    const { calls } = mockDropboxFetch(() => json(authorizationCodeSuccess()));
    await expect(completeLogin()).rejects.toThrow('Dropbox login state mismatch; start over.');
    expect(calls).toHaveLength(0);
    expect(browser.location.search).toBe('');
  });

  it('reports state mismatch when the verifier is missing (callback in a new context)', async () => {
    browser.setUrl('?code=CODE-1&state=STATE-1');
    sessionStorage.setItem(STATE_KEY, 'STATE-1');
    const { calls } = mockDropboxFetch(() => json(authorizationCodeSuccess()));
    await expect(completeLogin()).rejects.toThrow('Dropbox login state mismatch; start over.');
    expect(calls).toHaveLength(0);
  });

  it('reports an ?error= redirect (access_denied) and strips the URL', async () => {
    const error = redirectErrors.accessDenied;
    browser.setUrl(`?error=${error.error}&error_description=${encodeURIComponent(error.error_description)}`);
    const { calls } = mockDropboxFetch(() => json(authorizationCodeSuccess()));
    await expect(completeLogin()).rejects.toThrow(/Dropbox login failed: The user chose not to allow/);
    expect(calls).toHaveLength(0);
    expect(browser.location.search).toBe('');
  });

  it('passes through the error_description for ?error=invalid_request', async () => {
    const error = redirectErrors.invalidRequest;
    browser.setUrl(`?error=${error.error}&error_description=${encodeURIComponent(error.error_description)}`);
    mockDropboxFetch(() => json(authorizationCodeSuccess()));
    await expect(completeLogin()).rejects.toThrow('Dropbox login failed: your session is expired, please sign in again');
  });
});

describe('getAccessToken(): cached token and refresh_token responses', () => {
  it('returns a fresh cached access token without any network call', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(refreshSuccess()));
    await expect(getAccessToken()).resolves.toBe('AT-FRESH');
    expect(calls).toHaveLength(0);
  });

  it('refreshes inside the 5-minute buffer and keeps the refresh token', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() + 4 * 60_000 });
    const { calls } = mockDropboxFetch(() => json(refreshSuccess()));

    await expect(getAccessToken()).resolves.toBe('sl.ACCESS-2');

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(TOKEN_URL);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].contentType).toContain('application/x-www-form-urlencoded');
    expect(calls[0].form!.get('grant_type')).toBe('refresh_token');
    expect(calls[0].form!.get('refresh_token')).toBe('RT-1');
    expect(calls[0].form!.get('client_id')).toBe('test-app-key');
    expect([...calls[0].form!.keys()].sort()).toEqual(['client_id', 'grant_type', 'refresh_token']);

    const tokens = storedTokens();
    expect(tokens.accessToken).toBe('sl.ACCESS-2');
    expect(tokens.refreshToken).toBe('RT-1');
    expect(tokens.expiresAt).toBeGreaterThan(Date.now() + 3 * 3600_000);
  });

  it('refreshes a long-expired access token', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() - 600_000 });
    mockDropboxFetch(() => json(refreshSuccess()));
    await expect(getAccessToken()).resolves.toBe('sl.ACCESS-2');
  });

  it('stores a rotated refresh token when Dropbox returns one', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() - 1000 });
    mockDropboxFetch(() => json(refreshSuccess({ refresh_token: 'RT-ROTATED' })));
    await getAccessToken();
    expect(storedTokens().refreshToken).toBe('RT-ROTATED');
  });

  it('forceRefresh bypasses a fresh cache', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(refreshSuccess()));
    await expect(getAccessToken(true)).resolves.toBe('sl.ACCESS-2');
    expect(calls).toHaveLength(1);
  });

  it('treats invalid_grant on refresh as revoked: AuthRevokedError + session cleared', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-DEAD', expiresAt: Date.now() - 1000 });
    mockDropboxFetch(() => json(tokenErrors.invalidGrantRefresh, 400));

    await expect(getAccessToken()).rejects.toThrow(AuthRevokedError);
    await expect(getAccessToken()).rejects.toThrow('Not connected to Dropbox');
    expect(isConnected()).toBe(false);
    expect(storedTokens()).toBeNull();
  });

  it('treats an empty stored refresh token as revoked without a network call', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: '', expiresAt: Date.now() - 1000 });
    const { calls } = mockDropboxFetch(() => json(refreshSuccess()));

    await expect(getAccessToken()).rejects.toThrow(AuthRevokedError);
    expect(calls).toHaveLength(0);
    expect(isConnected()).toBe(false);
  });

  it('keeps tokens when the refresh fails with a network error', async () => {
    const tokens = { accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() - 1000 };
    seedTokens(tokens);
    mockDropboxFetch(() => {
      throw new TypeError('Failed to fetch');
    });

    await expect(getAccessToken()).rejects.toThrow('Failed to fetch');
    expect(storedTokens()).toEqual(tokens);
    expect(isConnected()).toBe(true);
  });

  it('keeps tokens when the refresh returns a 500', async () => {
    const tokens = { accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() - 1000 };
    seedTokens(tokens);
    mockDropboxFetch(() => new Response('server error', { status: 500 }));

    await expect(getAccessToken()).rejects.toThrow(/Dropbox token request failed \(500\)/);
    expect(storedTokens()).toEqual(tokens);
  });
});
