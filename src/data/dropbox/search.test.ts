import { beforeEach, describe, expect, it, vi } from 'vitest';
import { stubStorage } from '../../../tests/mocks/globals';
import { API_BASE_URL, TOKEN_URL, apiErrors, json, mockDropboxFetch, refreshSuccess } from '../../../tests/mocks/dropbox';
import { setItem } from '../localstore';
import { DEFAULT_SEARCH_EXTENSIONS, MAX_SEARCH_RESULTS, searchFiles } from './search';

const SEARCH_URL = `${API_BASE_URL}/files/search_v2`;

const seedTokens = (tokens: { accessToken: string; refreshToken: string; expiresAt: number }) =>
  setItem('dropboxTokens', tokens);
const freshTokens = () => ({ accessToken: 'AT-FRESH', refreshToken: 'RT-1', expiresAt: Date.now() + 3 * 3600_000 });

/** A files.FileMetadata payload as files/search_v2 returns it. */
const fileMetadata = (name: string, overrides: Record<string, unknown> = {}) => ({
  '.tag': 'file',
  id: `id:${name}`,
  name,
  path_lower: `/notes/${name.toLowerCase()}`,
  path_display: `/notes/${name}`,
  client_modified: '2026-01-01T00:00:00Z',
  server_modified: '2026-01-02T00:00:00Z',
  rev: '0123456789abcdef',
  size: 42,
  is_downloadable: true,
  content_hash: 'a'.repeat(64),
  ...overrides,
});
const fileMatch = (name: string, overrides: Record<string, unknown> = {}) => ({
  metadata: { metadata: fileMetadata(name, overrides) },
  match_type: { '.tag': 'filename' },
});
const searchResult = (matches: unknown[], overrides: Record<string, unknown> = {}) => ({
  matches,
  has_more: false,
  ...overrides,
});

beforeEach(() => {
  vi.stubEnv('DROPBOX_APP_KEY', 'test-app-key');
  stubStorage();
  seedTokens(freshTokens());
});

describe('searchFiles(): files/search_v2 filename search', () => {
  it('POSTs files/search_v2 with the query, filename_only and the md/text extensions', async () => {
    const { calls } = mockDropboxFetch(() => json(searchResult([fileMatch('todo.txt')])));

    await searchFiles('todo');

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(SEARCH_URL);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].contentType).toContain('application/json');
    expect(calls[0].authorization).toBe('Bearer AT-FRESH');
    expect(JSON.parse(calls[0].rawBody!)).toEqual({
      query: 'todo',
      options: {
        filename_only: true,
        max_results: MAX_SEARCH_RESULTS,
        file_extensions: ['md', 'txt'],
      },
    });
  });

  it('defaults the search to Markdown and plain text only', () => {
    expect(DEFAULT_SEARCH_EXTENSIONS).toEqual(['md', 'txt']);
  });

  it('sends the extensions it is given, normalized for Dropbox', async () => {
    const { calls } = mockDropboxFetch(() => json(searchResult([])));

    await searchFiles('todo', ['.MD', ' txt ', 'md', '', '  ']);

    expect(JSON.parse(calls[0].rawBody!).options.file_extensions).toEqual(['md', 'txt']);
  });

  it('leaves file_extensions out when given no extensions (search everything)', async () => {
    const { calls } = mockDropboxFetch(() => json(searchResult([])));

    await searchFiles('todo', []);

    expect(JSON.parse(calls[0].rawBody!).options).toEqual({
      filename_only: true,
      max_results: MAX_SEARCH_RESULTS,
    });
  });

  it('trims the query before sending it', async () => {
    const { calls } = mockDropboxFetch(() => json(searchResult([])));
    await searchFiles('  todo  ');
    expect(JSON.parse(calls[0].rawBody!).query).toBe('todo');
  });

  it('returns no files and no raw response for an empty query, without a network call', async () => {
    const { calls } = mockDropboxFetch(() => json(searchResult([fileMatch('todo.txt')])));
    await expect(searchFiles('')).resolves.toEqual({ files: [], raw: null });
    await expect(searchFiles('   ')).resolves.toEqual({ files: [], raw: null });
    expect(calls).toHaveLength(0);
  });

  it('maps file matches to FileMetadata entries stamped with a fresh lastUpdatedAt', async () => {
    const before = Date.now();
    mockDropboxFetch(() =>
      json(
        searchResult([
          fileMatch('todo.txt'),
          fileMatch('Read me.txt', { id: 'id:readme', path_display: '/Docs/Read me.txt' }),
        ]),
      ),
    );

    const { files } = await searchFiles('todo');
    const after = Date.now();

    expect(files).toEqual([
      { id: 'id:todo.txt', name: 'todo.txt', path: '/notes/todo.txt', lastUpdatedAt: expect.any(Number), modifiedAt: Date.parse('2026-01-01T00:00:00Z') },
      { id: 'id:readme', name: 'Read me.txt', path: '/Docs/Read me.txt', lastUpdatedAt: expect.any(Number), modifiedAt: Date.parse('2026-01-01T00:00:00Z') },
    ]);
    for (const file of files) {
      expect(Number.isInteger(file.lastUpdatedAt)).toBe(true);
      expect(file.lastUpdatedAt).toBeGreaterThanOrEqual(before);
      expect(file.lastUpdatedAt).toBeLessThanOrEqual(after);
    }
  });

  it('converts client_modified (ISO 8601) into modifiedAt epoch milliseconds', async () => {
    mockDropboxFetch(() =>
      json(
        searchResult([
          fileMatch('todo.txt', { client_modified: '2026-03-04T05:06:07Z' }),
          fileMatch('offset.txt', { id: 'id:offset', client_modified: '2026-03-04T07:06:07+02:00' }),
        ]),
      ),
    );

    const { files } = await searchFiles('todo');

    expect(files[0].modifiedAt).toBe(Date.parse('2026-03-04T05:06:07Z'));
    expect(files[1].modifiedAt).toBe(Date.parse('2026-03-04T07:06:07+02:00'));
    expect(files[0].modifiedAt).toBe(files[1].modifiedAt);
  });

  it('leaves modifiedAt out when client_modified is missing or not a parseable timestamp', async () => {
    mockDropboxFetch(() =>
      json(
        searchResult([
          fileMatch('missing.txt', { client_modified: undefined }),
          fileMatch('blank.txt', { client_modified: '   ' }),
          fileMatch('garbage.txt', { client_modified: 'not a date' }),
          fileMatch('number.txt', { client_modified: 1767225600000 }),
          fileMatch('null.txt', { client_modified: null }),
        ]),
      ),
    );

    const { files } = await searchFiles('todo');

    expect(files).toHaveLength(5);
    for (const file of files) expect('modifiedAt' in file).toBe(false);
    expect(files[0]).toEqual({
      id: 'id:missing.txt',
      name: 'missing.txt',
      path: '/notes/missing.txt',
      lastUpdatedAt: expect.any(Number),
    });
  });

  it('skips folders and deleted entries, keeping only files', async () => {
    mockDropboxFetch(() =>
      json(
        searchResult([
          fileMatch('todo.txt'),
          { metadata: { metadata: { '.tag': 'folder', id: 'id:folder', name: 'todo-folder', path_display: '/todo-folder' } } },
          { metadata: { metadata: { '.tag': 'deleted', name: 'todo-gone.txt' } } },
        ]),
      ),
    );

    const { files } = await searchFiles('todo');

    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('todo.txt');
  });

  it('leaves the path out when path_display is null or missing', async () => {
    mockDropboxFetch(() =>
      json(
        searchResult([
          fileMatch('unmounted.txt', { path_display: null, path_lower: null }),
          fileMatch('nopath.txt', { path_display: undefined }),
          fileMatch('blank.txt', { path_display: '   ' }),
        ]),
      ),
    );

    const { files } = await searchFiles('todo');

    expect(files).toHaveLength(3);
    for (const file of files) expect('path' in file).toBe(false);
    expect(files[0]).toEqual({
      id: 'id:unmounted.txt',
      name: 'unmounted.txt',
      lastUpdatedAt: expect.any(Number),
      modifiedAt: Date.parse('2026-01-01T00:00:00Z'),
    });
  });

  it('drops matches without a usable id or name', async () => {
    mockDropboxFetch(() =>
      json(
        searchResult([
          fileMatch('todo.txt'),
          { metadata: { metadata: fileMetadata('no-id.txt', { id: undefined }) } },
          { metadata: { metadata: fileMetadata('no-name.txt', { name: undefined }) } },
          { metadata: {} },
          {},
        ]),
      ),
    );

    const { files } = await searchFiles('todo');

    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('todo.txt');
  });

  it('returns no files when Dropbox matches nothing, plus its raw response', async () => {
    mockDropboxFetch(() => json(searchResult([])));
    const { files, raw } = await searchFiles('zzz');
    expect(files).toEqual([]);
    expect(raw).toEqual({ matches: [], has_more: false });
  });

  it("hands back Dropbox's raw response alongside the mapped files", async () => {
    const raw = searchResult([fileMatch('todo.txt')], { has_more: true, cursor: 'CURSOR-1' });
    mockDropboxFetch(() => json(raw));

    const result = await searchFiles('todo');

    expect(result.raw).toEqual(raw);
    expect(result.files).toHaveLength(1);
    expect(result.files[0].name).toBe('todo.txt');
  });

  it('reads only the first page (has_more/cursor ignored for now)', async () => {
    const { calls } = mockDropboxFetch(() =>
      json(searchResult([fileMatch('todo.txt')], { has_more: true, cursor: 'CURSOR-1' })),
    );

    const { files } = await searchFiles('todo');

    expect(files).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });

  it('surfaces a Dropbox API error', async () => {
    mockDropboxFetch(() => json(apiErrors.internalServerError, 500));
    await expect(searchFiles('todo')).rejects.toThrow(/Dropbox API files\/search_v2 failed \(500\)/);
  });

  it('refreshes and retries once on a 401 expired_access_token (via rpc)', async () => {
    const { calls } = mockDropboxFetch((url, _init, call) => {
      if (url === TOKEN_URL) return json(refreshSuccess());
      if (call.authorization === 'Bearer AT-FRESH') return json(apiErrors.expiredAccessToken, 401);
      return json(searchResult([fileMatch('todo.txt')]));
    });

    const { files } = await searchFiles('todo');

    expect(files).toHaveLength(1);
    expect(calls.map((call) => call.url)).toEqual([SEARCH_URL, TOKEN_URL, SEARCH_URL]);
  });
});
