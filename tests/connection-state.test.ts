import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubGlobals, stubStorage } from './mocks/globals';
import {
  API_BASE_URL,
  TOKEN_URL,
  accountSuccess,
  apiErrors,
  authorizationCodeSuccess,
  json,
  mockDropboxFetch,
  refreshSuccess,
  tokenErrors,
} from './mocks/dropbox';
import { authorizeUrl, disconnect } from '../src/data/dropbox/auth';
import { resolveConnection } from '../src/data/dropbox/connection';

const TOKENS_KEY = 'dropbox:tokens';
const VERIFIER_KEY = 'dropbox:pkce_verifier';
const STATE_KEY = 'dropbox:oauth_state';
const ACCOUNT_URL = `${API_BASE_URL}/users/get_current_account`;

let browser: ReturnType<typeof stubGlobals>;

const seedTokens = (tokens: { accessToken: string; refreshToken: string; expiresAt: number }) =>
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
const freshTokens = () => ({ accessToken: 'AT-FRESH', refreshToken: 'RT-1', expiresAt: Date.now() + 3 * 3600_000 });
const storedTokens = () => JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null');
const seedCallback = (search = '?code=CODE-1&state=STATE-1') => {
  browser.setUrl(search);
  sessionStorage.setItem(VERIFIER_KEY, 'VERIFIER-1');
  sessionStorage.setItem(STATE_KEY, 'STATE-1');
};

beforeEach(() => {
  vi.stubEnv('DROPBOX_APP_KEY', 'test-app-key');
  stubStorage();
  browser = stubGlobals();
});

describe('state A: no app key', () => {
  it('resolves to no-app-key without any network call', async () => {
    vi.stubEnv('DROPBOX_APP_KEY', '');
    const { calls } = mockDropboxFetch(() => json(accountSuccess()));

    await expect(resolveConnection()).resolves.toEqual({ status: 'no-app-key' });
    expect(calls).toHaveLength(0);
  });
});

describe('state B: never tried', () => {
  it('resolves to signed-out without any network call', async () => {
    const { calls } = mockDropboxFetch(() => json(accountSuccess()));

    await expect(resolveConnection()).resolves.toEqual({ status: 'signed-out' });
    expect(calls).toHaveLength(0);
  });
});

describe('state C -> D: authorizeUrl -> callback -> connected', () => {
  it('completes the whole login flow headlessly', async () => {
    // C: start login; verifier + state land in sessionStorage, URL carries the challenge.
    const url = new URL(await authorizeUrl());
    const state = url.searchParams.get('state')!;
    const verifier = sessionStorage.getItem(VERIFIER_KEY)!;
    expect(verifier).toBeTruthy();

    // D: Dropbox redirects back with code + state in the same browsing context.
    browser.setUrl(`?code=CODE-1&state=${state}`);
    const { calls } = mockDropboxFetch((target) => (target === TOKEN_URL ? json(authorizationCodeSuccess()) : json(accountSuccess())));

    const result = await resolveConnection();

    expect(result).toEqual({ status: 'connected', account: accountSuccess() });
    expect(calls.map((call) => call.url)).toEqual([TOKEN_URL, ACCOUNT_URL]);
    expect(calls[0].form!.get('grant_type')).toBe('authorization_code');
    expect(calls[0].form!.get('code_verifier')).toBe(verifier);
    expect(calls[1].authorization).toBe('Bearer sl.ACCESS-1');
    expect(storedTokens().accessToken).toBe('sl.ACCESS-1');
    expect(storedTokens().refreshToken).toBe('REFRESH-1');
    expect(browser.location.search).toBe('');
  });
});

describe('state D: callback failures', () => {
  it('state mismatch -> error result, no network, existing tokens intact', async () => {
    const existing = freshTokens();
    seedTokens(existing);
    seedCallback('?code=CODE-1&state=WRONG');
    const { calls } = mockDropboxFetch(() => json(accountSuccess()));

    await expect(resolveConnection()).resolves.toEqual({
      status: 'error',
      message: 'Dropbox login state mismatch; start over.',
    });
    expect(calls).toHaveLength(0);
    expect(storedTokens()).toEqual(existing);
    expect(browser.location.search).toBe('');
  });

  it('rejected code -> error result, nothing saved', async () => {
    seedCallback();
    mockDropboxFetch(() => json(tokenErrors.invalidGrantCode, 400));

    await expect(resolveConnection()).resolves.toEqual({
      status: 'error',
      message: 'Dropbox rejected the login code; connect again.',
    });
    expect(localStorage.getItem(TOKENS_KEY)).toBeNull();
  });

  it('?error= redirect -> error result carrying the error_description', async () => {
    browser.setUrl('?error=access_denied&error_description=User+denied');
    const { calls } = mockDropboxFetch(() => json(accountSuccess()));

    await expect(resolveConnection()).resolves.toEqual({
      status: 'error',
      message: 'Dropbox login failed: User denied',
    });
    expect(calls).toHaveLength(0);
  });
});

describe('state E: connected, valid key', () => {
  it('resolves to connected with the account and no token refresh', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(accountSuccess()));

    await expect(resolveConnection()).resolves.toEqual({ status: 'connected', account: accountSuccess() });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(ACCOUNT_URL);
    expect(calls[0].authorization).toBe('Bearer AT-FRESH');
  });
});

describe('state F: connected, old key', () => {
  it('silently refreshes an expired access token before the API call', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() - 1000 });
    const { calls } = mockDropboxFetch((url) => (url === TOKEN_URL ? json(refreshSuccess()) : json(accountSuccess())));

    await expect(resolveConnection()).resolves.toEqual({ status: 'connected', account: accountSuccess() });
    expect(calls.map((call) => call.url)).toEqual([TOKEN_URL, ACCOUNT_URL]);
    expect(calls[0].form!.get('grant_type')).toBe('refresh_token');
    expect(calls[0].form!.get('refresh_token')).toBe('RT-1');
    expect(calls[1].authorization).toBe('Bearer sl.ACCESS-2');
    expect(storedTokens().accessToken).toBe('sl.ACCESS-2');
    expect(storedTokens().refreshToken).toBe('RT-1');
  });

  it('also refreshes inside the 5-minute buffer', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-1', expiresAt: Date.now() + 2 * 60_000 });
    const { calls } = mockDropboxFetch((url) => (url === TOKEN_URL ? json(refreshSuccess()) : json(accountSuccess())));

    await expect(resolveConnection()).resolves.toEqual({ status: 'connected', account: accountSuccess() });
    expect(calls[0].url).toBe(TOKEN_URL);
  });
});

describe('state G: API said 401', () => {
  it('refreshes and retries after a 401 expired_access_token', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch((url, _init, call) => {
      if (url === TOKEN_URL) return json(refreshSuccess());
      if (call.authorization === 'Bearer AT-FRESH') return json(apiErrors.expiredAccessToken, 401);
      return json(accountSuccess());
    });

    await expect(resolveConnection()).resolves.toEqual({ status: 'connected', account: accountSuccess() });
    expect(calls.map((call) => call.url)).toEqual([ACCOUNT_URL, TOKEN_URL, ACCOUNT_URL]);
  });

  it('surfaces a 401 missing_scope without refreshing and keeps tokens', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(apiErrors.missingScope, 401));

    const result = await resolveConnection();

    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.message).toContain('missing_scope');
    expect(calls).toHaveLength(1);
    expect(storedTokens().accessToken).toBe('AT-FRESH');
  });
});

describe('state H: session revoked', () => {
  it('resolves to an error and clears the dead session when refresh is invalid_grant', async () => {
    seedTokens({ accessToken: 'AT-OLD', refreshToken: 'RT-DEAD', expiresAt: Date.now() - 1000 });
    mockDropboxFetch(() => json(tokenErrors.invalidGrantRefresh, 400));

    await expect(resolveConnection()).resolves.toEqual({
      status: 'error',
      message: 'Dropbox access was revoked; connect again.',
    });
    expect(localStorage.getItem(TOKENS_KEY)).toBeNull();
  });
});

describe('disconnect()', () => {
  it('drops the stored session so resolution falls back to signed-out', async () => {
    seedTokens(freshTokens());
    disconnect();

    const { calls } = mockDropboxFetch(() => json(accountSuccess()));
    await expect(resolveConnection()).resolves.toEqual({ status: 'signed-out' });
    expect(calls).toHaveLength(0);
  });
});
