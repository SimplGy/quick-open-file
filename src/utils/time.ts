/**
 * Headless relative-time helpers — no DOM, no state. `now` is a parameter so the
 * rules can be tested without freezing the clock.
 */

/** At or past this age the caller should show an absolute date instead of relative time. */
export const RELATIVE_TIME_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;

const count = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`;

/**
 * How long ago `epochMs` was, for anything younger than RELATIVE_TIME_LIMIT_MS
 * (7 days), or `undefined` when it is that old or older — the caller shows a
 * date instead.
 *
 * - under a minute (and future timestamps, e.g. clock skew): "just now"
 * - under 24 hours: hours + minutes — "3 hours, 12 minutes ago"; a zero part is
 *   left out ("1 hour ago", "12 minutes ago")
 * - 24 hours up to 7 days: days + hours — "2 days, 3 hours ago"; a zero hour
 *   part is left out ("1 day ago")
 */
export function relativeTime(epochMs: number, now: number = Date.now()): string | undefined {
  const elapsed = Math.max(0, now - epochMs);
  if (elapsed >= RELATIVE_TIME_LIMIT_MS) return undefined;

  const totalMinutes = Math.floor(elapsed / MINUTE_MS);
  if (totalMinutes === 0) return 'just now';

  const parts: string[] = [];
  if (totalMinutes < DAY_MINUTES) {
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours > 0) parts.push(count(hours, 'hour'));
    if (minutes > 0) parts.push(count(minutes, 'minute'));
  } else {
    const days = Math.floor(totalMinutes / DAY_MINUTES);
    const hours = Math.floor((totalMinutes % DAY_MINUTES) / 60);
    parts.push(count(days, 'day'));
    if (hours > 0) parts.push(count(hours, 'hour'));
  }
  return `${parts.join(', ')} ago`;
}
