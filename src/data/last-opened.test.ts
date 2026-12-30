import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import { REOPEN_WINDOW_MS, loadLastOpenedAt, recordAppOpened, shouldResumeLastFile } from './last-opened';

const NOW = 1_767_225_600_000; // 2026-01-01T00:00:00Z

describe('shouldResumeLastFile(): the one-hour reopen window', () => {
  it('is one hour', () => {
    expect(REOPEN_WINDOW_MS).toBe(60 * 60 * 1000);
  });

  it('resumes while the app was last opened less than an hour ago', () => {
    expect(shouldResumeLastFile(NOW, NOW)).toBe(true);
    expect(shouldResumeLastFile(NOW - 1, NOW)).toBe(true);
    expect(shouldResumeLastFile(NOW - 59 * 60_000, NOW)).toBe(true);
    expect(shouldResumeLastFile(NOW - (REOPEN_WINDOW_MS - 1), NOW)).toBe(true);
  });

  it('starts fresh once an hour has passed', () => {
    expect(shouldResumeLastFile(NOW - REOPEN_WINDOW_MS, NOW)).toBe(false);
    expect(shouldResumeLastFile(NOW - REOPEN_WINDOW_MS - 1, NOW)).toBe(false);
    expect(shouldResumeLastFile(NOW - 30 * 86_400_000, NOW)).toBe(false);
  });

  it('starts fresh when the app has never been opened', () => {
    expect(shouldResumeLastFile(undefined, NOW)).toBe(false);
  });

  it('treats a stored timestamp in the future (clock skew) as recent', () => {
    expect(shouldResumeLastFile(NOW + 60_000, NOW)).toBe(true);
  });
});

describe('recordAppOpened() / loadLastOpenedAt(): the persisted open time', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('reads undefined when the app has never been opened', () => {
    expect(loadLastOpenedAt()).toBeUndefined();
  });

  it('persists the open time and reads it back', () => {
    recordAppOpened(NOW);
    expect(getItem('lastOpenedAt')).toBe(NOW);
    expect(loadLastOpenedAt()).toBe(NOW);
  });

  it('keeps only the most recent open', () => {
    recordAppOpened(NOW - 10_000);
    recordAppOpened(NOW);
    expect(loadLastOpenedAt()).toBe(NOW);
  });

  it('defaults to the current clock', () => {
    const before = Date.now();
    recordAppOpened();
    const stored = loadLastOpenedAt();
    expect(stored).toBeGreaterThanOrEqual(before);
    expect(stored).toBeLessThanOrEqual(Date.now());
  });

  it.each([
    ['a string', JSON.stringify('1767225600000')],
    ['a float', JSON.stringify(1767225600000.5)],
    ['a negative number', JSON.stringify(-1)],
    ['null', JSON.stringify(null)],
    ['an object', JSON.stringify({ at: NOW })],
    ['invalid JSON', '{oops'],
  ])('reads a corrupted stored value as undefined (%s)', (_label, raw) => {
    localStorage.setItem(STORAGE_KEYS.lastOpenedAt, raw);
    expect(loadLastOpenedAt()).toBeUndefined();
  });
});
