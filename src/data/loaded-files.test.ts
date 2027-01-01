import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import type { FileMetadata, FullFile } from './types/file';
import { MAX_LOADED_FILES, cacheLoadedFile, cachedFile, loadLoadedFiles, pushLoadedFile, sameFileContents } from './loaded-files';

const stored = () => getItem('loadedFiles');
const meta = (name: string, lastUpdatedAt = 1_700_000_000_000): FileMetadata => ({
  id: `id:${name}`,
  name: `${name}.txt`,
  lastUpdatedAt,
});
const file = (name: string, text: string = `${name} text`): FullFile => ({ meta: meta(name), text });
const names = (count: number) => Array.from({ length: count }, (_, index) => `n${index}`);

beforeEach(() => {
  stubStorage();
});

describe('pushLoadedFile(): the pure loaded-files reducer', () => {
  it('adds a file as the most recent entry, ahead of the ones already cached', () => {
    expect(pushLoadedFile({}, file('a'))).toEqual({ 'id:a': file('a') });
    const cache = pushLoadedFile({ 'id:a': file('a') }, file('b'));
    expect(cache).toEqual({ 'id:b': file('b'), 'id:a': file('a') });
    expect(Object.keys(cache)).toEqual(['id:b', 'id:a']);
  });

  it('moves a file that is already cached to the front, with its metadata and text replaced', () => {
    const refreshed: FullFile = { meta: meta('a', 1_700_000_999_000), text: 'new text' };
    const cache = pushLoadedFile({ 'id:a': file('a', 'old text'), 'id:b': file('b') }, refreshed);
    expect(cache).toEqual({ 'id:a': refreshed, 'id:b': file('b') });
    expect(Object.keys(cache)).toEqual(['id:a', 'id:b']);
  });

  it('keeps the text exactly as given, including empty text and newlines', () => {
    expect(pushLoadedFile({}, file('a', ''))).toEqual({ 'id:a': file('a', '') });
    expect(pushLoadedFile({}, file('a', 'line one\nline two\n'))).toEqual({ 'id:a': file('a', 'line one\nline two\n') });
    expect(pushLoadedFile({}, file('a', '  padded  '))).toEqual({ 'id:a': file('a', '  padded  ') });
  });

  it('trims the metadata id, name and path and drops a blank path', () => {
    const padded: FullFile = {
      meta: { id: ' id:a ', name: '  a.txt ', path: '  /notes/a.txt  ', lastUpdatedAt: 42 },
      text: 'x',
    };
    expect(pushLoadedFile({}, padded)).toEqual({
      'id:a': { meta: { id: 'id:a', name: 'a.txt', path: '/notes/a.txt', lastUpdatedAt: 42 }, text: 'x' },
    });
    const blankPath: FullFile = { meta: { id: 'id:a', name: 'a.txt', path: '   ', lastUpdatedAt: 42 }, text: 'x' };
    expect(pushLoadedFile({}, blankPath)).toEqual({
      'id:a': { meta: { id: 'id:a', name: 'a.txt', lastUpdatedAt: 42 }, text: 'x' },
    });
  });

  it('ignores a file that is not a full file', () => {
    const cache = { 'id:a': file('a') };
    expect(pushLoadedFile(cache, { meta: meta('b'), text: 42 } as unknown as FullFile)).toEqual(cache);
    expect(pushLoadedFile(cache, { meta: { ...meta('b'), id: '' }, text: 'x' })).toEqual(cache);
    expect(pushLoadedFile(cache, { meta: { ...meta('b'), name: ' ' }, text: 'x' })).toEqual(cache);
    expect(pushLoadedFile(cache, { meta: { ...meta('b'), lastUpdatedAt: 1.5 }, text: 'x' })).toEqual(cache);
    expect(pushLoadedFile(cache, { text: 'x' } as unknown as FullFile)).toEqual(cache);
    expect(pushLoadedFile(cache, 'not a file' as unknown as FullFile)).toEqual(cache);
  });

  it('keeps at most MAX_LOADED_FILES (twenty), evicting the oldest', () => {
    expect(MAX_LOADED_FILES).toBe(20);
    let cache: Record<string, FullFile> = {};
    for (const name of names(21)) cache = pushLoadedFile(cache, file(name));
    const keys = Object.keys(cache);
    expect(keys.length).toBe(20);
    expect(keys[0]).toBe('id:n20');
    expect(keys[19]).toBe('id:n1');
    expect(cache['id:n0']).toBeUndefined();
  });

  it('honours a custom limit', () => {
    let cache: Record<string, FullFile> = {};
    for (const name of ['a', 'b', 'c']) cache = pushLoadedFile(cache, file(name), 2);
    expect(Object.keys(cache)).toEqual(['id:c', 'id:b']);
  });

  it('does not mutate the cache it is given', () => {
    const cache = { 'id:a': file('a') };
    pushLoadedFile(cache, file('b'));
    expect(cache).toEqual({ 'id:a': file('a') });
  });
});

describe('loadLoadedFiles(): the stored cache', () => {
  it('reads as empty when nothing is stored', () => {
    expect(loadLoadedFiles()).toEqual({});
  });

  it('returns the stored files', () => {
    localStorage.setItem(STORAGE_KEYS.loadedFiles, JSON.stringify({ 'id:a': file('a'), 'id:b': file('b') }));
    expect(loadLoadedFiles()).toEqual({ 'id:a': file('a'), 'id:b': file('b') });
  });

  it('reads as empty when the stored value is corrupt or not an object', () => {
    localStorage.setItem(STORAGE_KEYS.loadedFiles, 'not json at all');
    expect(loadLoadedFiles()).toEqual({});
    localStorage.setItem(STORAGE_KEYS.loadedFiles, '["id:a"]');
    expect(loadLoadedFiles()).toEqual({});
    localStorage.setItem(STORAGE_KEYS.loadedFiles, '"text"');
    expect(loadLoadedFiles()).toEqual({});
    localStorage.setItem(STORAGE_KEYS.loadedFiles, 'null');
    expect(loadLoadedFiles()).toEqual({});
  });

  it('drops entries that are not full files and keeps the rest', () => {
    localStorage.setItem(
      STORAGE_KEYS.loadedFiles,
      JSON.stringify({
        'id:a': file('a'),
        'id:b': 'just the text, from the old text-only cache',
        'id:c': { meta: meta('c'), text: 42 },
        'id:d': { meta: meta('d') },
        'id:e': null,
      }),
    );
    expect(loadLoadedFiles()).toEqual({ 'id:a': file('a') });
  });

  it('drops an entry whose metadata id does not match its key', () => {
    localStorage.setItem(STORAGE_KEYS.loadedFiles, JSON.stringify({ 'id:a': file('b') }));
    expect(loadLoadedFiles()).toEqual({});
  });

  it('caps a stored cache that is over the limit, keeping the most recent', () => {
    const overLimit = Object.fromEntries(names(21).map((name) => [`id:${name}`, file(name)]));
    localStorage.setItem(STORAGE_KEYS.loadedFiles, JSON.stringify(overLimit));
    const keys = Object.keys(loadLoadedFiles());
    expect(keys.length).toBe(20);
    expect(keys[0]).toBe('id:n0');
    expect(keys[19]).toBe('id:n19');
    expect(keys).not.toContain('id:n20');
  });
});

describe('cachedFile(): one cached file', () => {
  it('returns the full file for a cached id', () => {
    cacheLoadedFile(file('a', 'alpha'));
    expect(cachedFile('id:a')).toEqual(file('a', 'alpha'));
  });

  it('returns undefined for a file that is not cached', () => {
    cacheLoadedFile(file('a', 'alpha'));
    expect(cachedFile('id:b')).toBeUndefined();
    expect(cachedFile('id:a')).toEqual(file('a', 'alpha'));
  });

  it('keeps empty text as an empty string', () => {
    cacheLoadedFile(file('a', ''));
    expect(cachedFile('id:a')).toEqual(file('a', ''));
  });
});

describe('cacheLoadedFile(): writing the cache', () => {
  it('persists the whole full file under fast-open:loaded as a file-id -> FullFile hash', () => {
    cacheLoadedFile(file('a', 'alpha'));
    expect(localStorage.getItem('fast-open:loaded')).toBe(JSON.stringify({ 'id:a': file('a', 'alpha') }));
    expect(stored()).toEqual({ 'id:a': file('a', 'alpha') });
  });

  it('returns the whole cache, most recent first', () => {
    cacheLoadedFile(file('a'));
    expect(cacheLoadedFile(file('b'))).toEqual({ 'id:b': file('b'), 'id:a': file('a') });
    expect(Object.keys(stored() as Record<string, FullFile>)).toEqual(['id:b', 'id:a']);
  });

  it('never stores more than the twenty most recent files', () => {
    for (const name of names(21)) cacheLoadedFile(file(name));
    const keys = Object.keys(stored() as Record<string, FullFile>);
    expect(keys.length).toBe(20);
    expect(keys[0]).toBe('id:n20');
    expect(keys[19]).toBe('id:n1');
    expect(cachedFile('id:n0')).toBeUndefined();
    expect(cachedFile('id:n20')).toEqual(file('n20'));
  });

  it('replaces a file that is already cached instead of duplicating it', () => {
    cacheLoadedFile(file('a', 'old'));
    cacheLoadedFile(file('b'));
    cacheLoadedFile(file('a', 'new'));
    expect(stored()).toEqual({ 'id:a': file('a', 'new'), 'id:b': file('b') });
  });

  it('ignores a file that is not a full file without touching storage', () => {
    expect(cacheLoadedFile({ meta: { ...meta('a'), id: ' ' }, text: 'x' })).toEqual({});
    expect(cacheLoadedFile({ meta: meta('a'), text: null } as unknown as FullFile)).toEqual({});
    expect(localStorage.length).toBe(0);
  });
});

describe('sameFileContents(): a cached file against a freshly downloaded one', () => {
  it('is true for matching copies, even when only lastUpdatedAt differs', () => {
    expect(sameFileContents(file('a', 'alpha'), file('a', 'alpha'))).toBe(true);
    const cached: FullFile = { meta: meta('a', 1_700_000_000_000), text: 'a text' };
    const fresh: FullFile = { meta: meta('a', 1_700_000_999_000), text: 'a text' };
    expect(sameFileContents(cached, fresh)).toBe(true);
  });

  it('is false when the text differs', () => {
    expect(sameFileContents(file('a', 'alpha'), file('a', 'alpha '))).toBe(false);
    expect(sameFileContents(file('a', ''), file('a', 'x'))).toBe(false);
  });

  it('is false when any metadata field differs', () => {
    expect(sameFileContents(file('a'), file('b'))).toBe(false);
    expect(sameFileContents(file('a'), { meta: { ...meta('a'), name: 'other.txt' }, text: 'a text' })).toBe(false);
    expect(sameFileContents(file('a'), { meta: { ...meta('a'), path: '/notes/a.txt' }, text: 'a text' })).toBe(false);
    expect(sameFileContents(file('a'), { meta: { ...meta('a'), modifiedAt: 1 }, text: 'a text' })).toBe(false);
  });
});
