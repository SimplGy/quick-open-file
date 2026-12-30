import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import { RESET_AFTER_MS, loadLastPutAwayAt, needsUrlReset, recordAppPutAway } from './last-session';

const NOW = 1_767_225_600_000; // 2026-01-01T00:00:00Z

describe('needsUrlReset(): the one-hour reset window', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('is one hour', () => {
    expect(RESET_AFTER_MS).toBe(60 * 60 * 1000);
  });

  it('does not reset while the app was put away less than an hour ago', () => {
    recordAppPutAway(NOW);
    expect(needsUrlReset(NOW)).toBe(false);
    expect(needsUrlReset(NOW + 1)).toBe(false);
    expect(needsUrlReset(NOW + 59 * 60_000)).toBe(false);
    expect(needsUrlReset(NOW + (RESET_AFTER_MS - 1))).toBe(false);
  });

  it('resets once an hour has passed', () => {
    recordAppPutAway(NOW);
    expect(needsUrlReset(NOW + RESET_AFTER_MS)).toBe(true);
    expect(needsUrlReset(NOW + RESET_AFTER_MS + 1)).toBe(true);
    expect(needsUrlReset(NOW + 30 * 86_400_000)).toBe(true);
  });

  it('does not reset when the app has never been put away', () => {
    expect(needsUrlReset(NOW)).toBe(false);
  });

  it('does not reset when the stored put-away time is in the future (clock skew)', () => {
    recordAppPutAway(NOW + 60_000);
    expect(needsUrlReset(NOW)).toBe(false);
  });
});

describe('recordAppPutAway() / loadLastPutAwayAt(): the persisted put-away time', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('reads undefined when the app has never been put away', () => {
    expect(loadLastPutAwayAt()).toBeUndefined();
  });

  it('persists the put-away time and reads it back', () => {
    recordAppPutAway(NOW);
    expect(getItem('lastSession')).toBe(NOW);
    expect(loadLastPutAwayAt()).toBe(NOW);
  });

  it('keeps only the most recent put-away time', () => {
    recordAppPutAway(NOW - 10_000);
    recordAppPutAway(NOW);
    expect(loadLastPutAwayAt()).toBe(NOW);
  });

  it('defaults to the current clock', () => {
    const before = Date.now();
    recordAppPutAway();
    const stored = loadLastPutAwayAt();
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
    localStorage.setItem(STORAGE_KEYS.lastSession, raw);
    expect(loadLastPutAwayAt()).toBeUndefined();
  });
});
