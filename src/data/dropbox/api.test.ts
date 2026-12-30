import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubStorage } from '../../../tests/mocks/globals';
import { API_BASE_URL, TOKEN_URL, apiErrors, downloadResponse, json, mockDropboxFetch, refreshSuccess, tokenErrors } from '../../../tests/mocks/dropbox';
import { getItem, setItem } from '../localstore';
import type { TokenSet } from '../types/dropbox';
import type { FileMetadata } from '../types/file';
import { AuthRevokedError, isConnected } from './auth';
import { downloadFile, getCurrentAccount } from './api';

const seedTokens = (tokens: TokenSet) => setItem('dropboxTokens', tokens);
const storedTokens = () => (getItem('dropboxTokens') as TokenSet) ?? null;
const freshTokens = () => ({
  accessToken: 'AT-FRESH',
  refreshToken: 'RT-1',
  expiresAt: Date.now() + 3 * 3600_000,
});
const accountRoute = `${API_BASE_URL}/users/get_current_account`;
const downloadRoute = 'https://content.dropboxapi.com/2/files/download';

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

describe('downloadFile(): files/download by Dropbox id', () => {
  const fileId = 'id:a4ayc_80_OEAAAAAAAAAXw';
  const expectedFile: FileMetadata = {
    id: fileId,
    name: 'todo.txt',
    path: '/notes/todo.txt',
    modifiedAt: Date.parse('2026-01-01T00:00:00Z'),
    lastUpdatedAt: 0,
  };

  it('POSTs files/download with the id in Dropbox-API-Arg and returns the metadata plus the text', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => downloadResponse('line one\nline two'));

    const result = await downloadFile(fileId);

    expect(result.text).toBe('line one\nline two');
    expect(result.meta).toEqual({ ...expectedFile, lastUpdatedAt: expect.any(Number) });
    expect(Number.isInteger(result.meta.lastUpdatedAt)).toBe(true);
    expect(result.meta.lastUpdatedAt).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(downloadRoute);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].authorization).toBe('Bearer AT-FRESH');
    expect(JSON.parse(calls[0].dropboxApiArg!)).toEqual({ path: fileId });
    expect(calls[0].rawBody).toBeNull();
  });

  it('caches the downloaded full file under fast-open:loaded', async () => {
    seedTokens(freshTokens());
    mockDropboxFetch(() => downloadResponse('line one\nline two'));

    await downloadFile(fileId);

    expect(getItem('loadedFiles')).toEqual({
      [fileId]: { meta: { ...expectedFile, lastUpdatedAt: expect.any(Number) }, text: 'line one\nline two' },
    });
  });

  it('does not cache a failed download', async () => {
    seedTokens(freshTokens());
    mockDropboxFetch(() => new Response('{"error_summary":"path/not_found/.."}', { status: 409 }));

    await expect(downloadFile(fileId)).rejects.toThrow(/files\/download failed \(409\)/);
    expect(getItem('loadedFiles')).toBeUndefined();
  });

  it('refreshes and retries once on a 401 expired_access_token', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch((url, _init, call) => {
      if (url === TOKEN_URL) return json(refreshSuccess());
      if (call.authorization === 'Bearer AT-FRESH') return json(apiErrors.expiredAccessToken, 401);
      return downloadResponse('content');
    });

    await expect(downloadFile(fileId)).resolves.toEqual({
      meta: { ...expectedFile, lastUpdatedAt: expect.any(Number) },
      text: 'content',
    });

    expect(calls.map((call) => call.url)).toEqual([downloadRoute, TOKEN_URL, downloadRoute]);
    expect(calls[2].authorization).toBe('Bearer sl.ACCESS-2');
    expect(storedTokens().accessToken).toBe('sl.ACCESS-2');
  });

  it('does not refresh on a 401 missing_scope and surfaces the error', async () => {
    seedTokens(freshTokens());
    const { calls } = mockDropboxFetch(() => json(apiErrors.missingScope, 401));

    await expect(downloadFile(fileId)).rejects.toThrow(/Dropbox API files\/download failed \(401\)/);

    expect(calls).toHaveLength(1);
  });

  it('surfaces a Dropbox error status with the response body', async () => {
    seedTokens(freshTokens());
    mockDropboxFetch(() => new Response('{"error_summary":"path/not_found/.."}', { status: 409 }));

    await expect(downloadFile(fileId)).rejects.toThrow(/Dropbox API files\/download failed \(409\).*path\/not_found/);
  });

  it('fails fast when the response carries no usable file metadata', async () => {
    seedTokens(freshTokens());
    mockDropboxFetch(() => new Response('content', { status: 200 }));

    await expect(downloadFile(fileId)).rejects.toThrow(/returned no usable file metadata/);
  });

  it('clears the session when the 401-triggered refresh is invalid_grant', async () => {
    seedTokens(freshTokens());
    mockDropboxFetch((url) => (url === TOKEN_URL ? json(tokenErrors.invalidGrantRefresh, 400) : json(apiErrors.expiredAccessToken, 401)));

    await expect(downloadFile(fileId)).rejects.toThrow(AuthRevokedError);
    expect(isConnected()).toBe(false);
  });
});
