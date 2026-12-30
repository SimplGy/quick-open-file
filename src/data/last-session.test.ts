import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import { REOPEN_WINDOW_MS, fileToResume, loadLastSession, recordAppPutAway, type LastSession } from './last-session';

const NOW = 1_767_225_600_000; // 2026-01-01T00:00:00Z
const session = (overrides: Partial<LastSession> = {}): LastSession => ({ at: NOW, openFileId: 'id:recipe.md', ...overrides });

describe('fileToResume(): the one-hour reopen window', () => {
  it('is one hour', () => {
    expect(REOPEN_WINDOW_MS).toBe(60 * 60 * 1000);
  });

  it('brings back the file that was open while the app was put away less than an hour ago', () => {
    expect(fileToResume(session(), NOW)).toBe('id:recipe.md');
    expect(fileToResume(session({ at: NOW - 1 }), NOW)).toBe('id:recipe.md');
    expect(fileToResume(session({ at: NOW - 59 * 60_000 }), NOW)).toBe('id:recipe.md');
    expect(fileToResume(session({ at: NOW - (REOPEN_WINDOW_MS - 1) }), NOW)).toBe('id:recipe.md');
  });

  it('starts on the list once an hour has passed', () => {
    expect(fileToResume(session({ at: NOW - REOPEN_WINDOW_MS }), NOW)).toBeUndefined();
    expect(fileToResume(session({ at: NOW - REOPEN_WINDOW_MS - 1 }), NOW)).toBeUndefined();
    expect(fileToResume(session({ at: NOW - 30 * 86_400_000 }), NOW)).toBeUndefined();
  });

  it('starts on the list when no file was open at put-away, however recent it was', () => {
    expect(fileToResume({ at: NOW }, NOW)).toBeUndefined();
    expect(fileToResume({ at: NOW - 60_000 }, NOW)).toBeUndefined();
  });

  it('starts on the list when the app has never been put away', () => {
    expect(fileToResume(undefined, NOW)).toBeUndefined();
  });

  it('treats a stored time in the future (clock skew) as recent', () => {
    expect(fileToResume(session({ at: NOW + 60_000 }), NOW)).toBe('id:recipe.md');
  });
});

describe('recordAppPutAway() / loadLastSession(): the persisted session', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('reads undefined when the app has never been put away', () => {
    expect(loadLastSession()).toBeUndefined();
  });

  it('persists the put-away time and the file that was open', () => {
    recordAppPutAway('id:recipe.md', NOW);
    expect(getItem('lastSession')).toEqual({ at: NOW, openFileId: 'id:recipe.md' });
    expect(loadLastSession()).toEqual({ at: NOW, openFileId: 'id:recipe.md' });
  });

  it('persists the put-away time alone when no file was open', () => {
    recordAppPutAway(undefined, NOW);
    expect(getItem('lastSession')).toEqual({ at: NOW });
    expect(loadLastSession()).toEqual({ at: NOW });
    expect('openFileId' in loadLastSession()!).toBe(false);
  });

  it('drops a blank file id instead of storing one', () => {
    recordAppPutAway('   ', NOW);
    expect(getItem('lastSession')).toEqual({ at: NOW });
    recordAppPutAway('', NOW);
    expect(getItem('lastSession')).toEqual({ at: NOW });
  });

  it('trims the file id before keeping it', () => {
    recordAppPutAway('  id:recipe.md  ', NOW);
    expect(loadLastSession()).toEqual({ at: NOW, openFileId: 'id:recipe.md' });
  });

  it('keeps only the most recent session', () => {
    recordAppPutAway('id:old.md', NOW - 10_000);
    recordAppPutAway('id:new.md', NOW);
    expect(loadLastSession()).toEqual({ at: NOW, openFileId: 'id:new.md' });
    recordAppPutAway(undefined, NOW);
    expect(loadLastSession()).toEqual({ at: NOW });
  });

  it('defaults to the current clock', () => {
    const before = Date.now();
    recordAppPutAway(undefined);
    const stored = loadLastSession();
    expect(stored?.at).toBeGreaterThanOrEqual(before);
    expect(stored?.at).toBeLessThanOrEqual(Date.now());
  });

  it.each([
    ['a string', JSON.stringify('1767225600000')],
    ['a number', JSON.stringify(1767225600000)],
    ['null', JSON.stringify(null)],
    ['an object with no time', JSON.stringify({ openFileId: 'id:a' })],
    ['a time that is not an integer', JSON.stringify({ at: 1767225600000.5 })],
    ['a negative time', JSON.stringify({ at: -1 })],
    ['invalid JSON', '{oops'],
  ])('reads a corrupted stored value as undefined (%s)', (_label, raw) => {
    localStorage.setItem(STORAGE_KEYS.lastSession, raw);
    expect(loadLastSession()).toBeUndefined();
  });

  it('keeps the time but drops a file id of the wrong type', () => {
    localStorage.setItem(STORAGE_KEYS.lastSession, JSON.stringify({ at: NOW, openFileId: 42 }));
    expect(loadLastSession()).toEqual({ at: NOW });
    localStorage.setItem(STORAGE_KEYS.lastSession, JSON.stringify({ at: NOW, openFileId: '   ' }));
    expect(loadLastSession()).toEqual({ at: NOW });
  });
});
