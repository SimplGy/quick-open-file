import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, clearAll, clearAllExcept, getItem, removeItem, setItem } from './localstore';

beforeEach(() => {
  stubStorage();
});

describe('localstore: the single owner of the storage keys', () => {
  it('stores each logical name under its fast-open localStorage key', () => {
    setItem('searchHistory', ['todo']);
    setItem('openedFiles', [{ id: 'id:a', name: 'a.txt', lastUpdatedAt: 1 }]);
    setItem('loadedFiles', { 'id:a': 'full text' });
    setItem('dropboxTokens', { accessToken: 'AT', refreshToken: 'RT', expiresAt: 1 });

    expect(localStorage.getItem('fast-open:searches')).toBe('["todo"]');
    expect(localStorage.getItem('fast-open:opened')).toBe(
      JSON.stringify([{ id: 'id:a', name: 'a.txt', lastUpdatedAt: 1 }]),
    );
    expect(localStorage.getItem('fast-open:loaded')).toBe('{"id:a":"full text"}');
    expect(localStorage.getItem('fast-open:dropbox-tokens')).toBe(
      JSON.stringify({ accessToken: 'AT', refreshToken: 'RT', expiresAt: 1 }),
    );
  });

  it('has a distinct key for every logical name', () => {
    expect(Object.keys(STORAGE_KEYS).sort()).toEqual([
      'dropboxTokens',
      'lastSession',
      'loadedFiles',
      'openedFiles',
      'searchHistory',
      'settings',
    ]);
    expect(new Set(Object.values(STORAGE_KEYS)).size).toBe(6);
  });

  it('round-trips arrays and objects through JSON', () => {
    setItem('searchHistory', ['a', 'b']);
    setItem('openedFiles', []);
    setItem('dropboxTokens', { accessToken: 'AT' });

    expect(getItem('searchHistory')).toEqual(['a', 'b']);
    expect(getItem('openedFiles')).toEqual([]);
    expect(getItem('dropboxTokens')).toEqual({ accessToken: 'AT' });
  });

  it('returns undefined for a key that was never stored', () => {
    expect(getItem('searchHistory')).toBeUndefined();
    expect(getItem('openedFiles')).toBeUndefined();
    expect(getItem('dropboxTokens')).toBeUndefined();
  });

  it('overwrites the previous value on setItem', () => {
    setItem('searchHistory', ['old']);
    setItem('searchHistory', ['new']);
    expect(getItem('searchHistory')).toEqual(['new']);
  });

  it('returns undefined when the stored text is not valid JSON', () => {
    localStorage.setItem(STORAGE_KEYS.searchHistory, 'not json at all');
    expect(getItem('searchHistory')).toBeUndefined();
  });

  it('removeItem deletes only that key', () => {
    setItem('searchHistory', ['a']);
    setItem('openedFiles', ['kept']);
    removeItem('searchHistory');

    expect(getItem('searchHistory')).toBeUndefined();
    expect(getItem('openedFiles')).toEqual(['kept']);
  });

  it('removeItem on an unset key is a no-op', () => {
    expect(() => removeItem('dropboxTokens')).not.toThrow();
    expect(localStorage.length).toBe(0);
  });

  it('clearAllExcept keeps the listed keys and deletes every other stored value', () => {
    setItem('searchHistory', ['todo']);
    setItem('openedFiles', [{ id: 'id:a', name: 'a.txt', lastUpdatedAt: 1 }]);
    setItem('loadedFiles', { 'id:a': { meta: { id: 'id:a', name: 'a.txt', lastUpdatedAt: 1 }, text: 'x' } });
    setItem('dropboxTokens', { accessToken: 'AT' });
    setItem('lastSession', 1);
    setItem('settings', { searchExtensions: ['md'] });

    clearAllExcept(['dropboxTokens']);

    expect(getItem('dropboxTokens')).toEqual({ accessToken: 'AT' });
    expect(getItem('searchHistory')).toBeUndefined();
    expect(getItem('openedFiles')).toBeUndefined();
    expect(getItem('loadedFiles')).toBeUndefined();
    expect(getItem('lastSession')).toBeUndefined();
    expect(getItem('settings')).toBeUndefined();
    expect(localStorage.length).toBe(1);
  });

  it('clearAll wipes everything in localStorage, including keys it does not know', () => {
    setItem('dropboxTokens', { accessToken: 'AT' });
    setItem('searchHistory', ['todo']);
    localStorage.setItem('some other key', 'x');

    clearAll();

    expect(localStorage.length).toBe(0);
    expect(getItem('dropboxTokens')).toBeUndefined();
  });
});
