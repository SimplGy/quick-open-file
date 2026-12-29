import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubStorage } from '../../../tests/mocks/globals';
import {
  API_BASE_URL,
  TOKEN_URL,
  apiErrors,
  json,
  mockDropboxFetch,
  refreshSuccess,
  tokenErrors,
} from '../../../tests/mocks/dropbox';
import { AuthRevokedError, isConnected } from './auth';
import { getCurrentAccount } from './api';

const TOKENS_KEY = 'dropbox:tokens';

const seedTokens = (tokens: { accessToken: string; refreshToken: string; expiresAt: number }) =>
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
const storedTokens = () => JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null');
const freshTokens = () => ({
  accessToken: 'AT-FRESH',
  refreshToken: 'RT-1',
  expiresAt: Date.now() + 3 * 3600_000,
});
const accountRoute = `${API_BASE_URL}/users/get_current_account`;

beforeEach(() => {
  vi.stubEnv('DROPBOX_APP_KEY', 'test-app-key');
  stubStorage();
});

describe('rpc(): users/get_current_account responses', () => {
  it('calls the API with the bearer token and returns the account', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json({ name: { display_name: 'Eric Miller' }, email: 'eric@example.com' }));

    const account = await getCurrentAccount();

    expect(account.email).toBe('eric@example.com');
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(accountRoute);
    expect(calls[0].authorization).toBe('Bearer AT-FRESH');
    expect(calls[0].rawBody).toBe('null');
    expect(calls.every((call) => call.url !== TOKEN_URL)).toBe(true);
  });

  it.each([
    ['expired_access_token', apiErrors.expiredAccessToken],
    ['invalid_access_token', apiErrors.invalidAccessToken],
  ])('refreshes and retries once on a 401 %s', async (_tag, errorBody) => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch((url, _init, call) => {
      if (url === TOKEN_URL) return json(refreshSuccess());
      if (call.authorization === 'Bearer AT-FRESH') return json(errorBody, 401);
      return json({ name: { display_name: 'Eric Miller' }, email: 'eric@example.com' });
    });

    const account = await getCurrentAccount();

    expect(account.name.display_name).toBe('Eric Miller');
    expect(calls).toHaveLength(3);
    expect(calls[0].authorization).toBe('Bearer AT-FRESH');
    expect(calls[1].url).toBe(TOKEN_URL);
    expect(calls[2].authorization).toBe('Bearer sl.ACCESS-2');
    expect(storedTokens().accessToken).toBe('sl.ACCESS-2');
  });

  it('does not refresh on a 401 missing_scope: error surfaced, tokens intact', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(apiErrors.missingScope, 401));

    await expect(getCurrentAccount()).rejects.toThrow(/missing_scope/);

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(accountRoute);
    expect(storedTokens()).toEqual(expect.objectContaining({ accessToken: 'AT-FRESH', refreshToken: 'RT-1' }));
  });

  it('retries only once: a second 401 is thrown', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch((url) => {
      if (url === TOKEN_URL) return json(refreshSuccess());
      return json(apiErrors.expiredAccessToken, 401);
    });

    await expect(getCurrentAccount()).rejects.toThrow(/expired_access_token/);

    expect(calls).toHaveLength(3);
    expect(calls.map((call) => call.url)).toEqual([accountRoute, TOKEN_URL, accountRoute]);
  });

  it('clears the session when the 401-triggered refresh is invalid_grant', async () => {
    seedTokens(freshTokens());
    mockDropboxFetch((url) => (url === TOKEN_URL ? json(tokenErrors.invalidGrantRefresh, 400) : json(apiErrors.expiredAccessToken, 401)));

    await expect(getCurrentAccount()).rejects.toThrow(AuthRevokedError);
    expect(isConnected()).toBe(false);
  });

  it('does not refresh on a 500 API error and keeps tokens', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(apiErrors.internalServerError, 500));

    await expect(getCurrentAccount()).rejects.toThrow(/Dropbox API users\/get_current_account failed \(500\)/);

    expect(calls).toHaveLength(1);
    expect(isConnected()).toBe(true);
  });
});
