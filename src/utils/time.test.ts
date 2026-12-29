import { describe, expect, it } from 'vitest';
import { RELATIVE_TIME_LIMIT_MS, relativeTime } from './time';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** `relativeTime` for something modified `elapsed` ms before the fixed NOW. */
const ago = (elapsed: number) => relativeTime(NOW - elapsed, NOW);

describe('relativeTime()', () => {
  it('says "just now" under a minute', () => {
    expect(ago(0)).toBe('just now');
    expect(ago(59_999)).toBe('just now');
  });

  it('treats future timestamps (clock skew) as "just now"', () => {
    expect(relativeTime(NOW + 5 * MINUTE, NOW)).toBe('just now');
  });

  it('says minutes under an hour', () => {
    expect(ago(1 * MINUTE)).toBe('1 minute ago');
    expect(ago(59 * MINUTE)).toBe('59 minutes ago');
    expect(ago(12 * MINUTE + 30_000)).toBe('12 minutes ago');
  });

  it('says hours and minutes under a day', () => {
    expect(ago(1 * HOUR)).toBe('1 hour ago');
    expect(ago(3 * HOUR + 12 * MINUTE)).toBe('3 hours, 12 minutes ago');
    expect(ago(1 * HOUR + 1 * MINUTE)).toBe('1 hour, 1 minute ago');
    expect(ago(23 * HOUR + 59 * MINUTE)).toBe('23 hours, 59 minutes ago');
  });

  it('says days and hours from 24 hours up to 7 days', () => {
    expect(ago(DAY)).toBe('1 day ago');
    expect(ago(DAY + 30 * MINUTE)).toBe('1 day ago');
    expect(ago(DAY + 1 * HOUR)).toBe('1 day, 1 hour ago');
    expect(ago(2 * DAY + 3 * HOUR)).toBe('2 days, 3 hours ago');
    expect(ago(6 * DAY + 23 * HOUR + 59 * MINUTE)).toBe('6 days, 23 hours ago');
  });

  it('returns undefined at 7 days and beyond, so the caller can show a date', () => {
    expect(RELATIVE_TIME_LIMIT_MS).toBe(7 * DAY);
    expect(ago(DAY - 1)).toBe('23 hours, 59 minutes ago');
    expect(ago(RELATIVE_TIME_LIMIT_MS - 1)).toBe('6 days, 23 hours ago');
    expect(ago(RELATIVE_TIME_LIMIT_MS)).toBeUndefined();
    expect(ago(8 * DAY)).toBeUndefined();
    expect(ago(365 * DAY)).toBeUndefined();
  });

  it('defaults to the current clock when no `now` is given', () => {
    expect(relativeTime(Date.now())).toBe('just now');
    expect(relativeTime(Date.now() - 3 * DAY)).toBe('3 days ago');
    expect(relativeTime(0)).toBeUndefined();
  });
});
