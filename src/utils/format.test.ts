import { describe, expect, it } from 'vitest';
import { extensionOf, formatDate, normalizeExtensions, withoutExtension } from './format';

describe('withoutExtension()', () => {
  it('drops the last extension', () => {
    expect(withoutExtension('todo.txt')).toBe('todo');
    expect(withoutExtension('Recipe - Thai Green Curry.md')).toBe('Recipe - Thai Green Curry');
  });

  it('only drops the final extension of a multi-dot name', () => {
    expect(withoutExtension('archive.tar.gz')).toBe('archive.tar');
  });

  it('leaves names without an extension alone', () => {
    expect(withoutExtension('Makefile')).toBe('Makefile');
    expect(withoutExtension('README')).toBe('README');
  });

  it('keeps dotfiles intact (the leading dot is not an extension)', () => {
    expect(withoutExtension('.gitignore')).toBe('.gitignore');
    expect(withoutExtension('.config.json')).toBe('.config');
  });

  it('handles a trailing dot by dropping it', () => {
    expect(withoutExtension('todo.')).toBe('todo');
  });

  it('returns an empty string unchanged', () => {
    expect(withoutExtension('')).toBe('');
  });
});

describe('extensionOf()', () => {
  it('returns the last extension, lowercased', () => {
    expect(extensionOf('todo.txt')).toBe('txt');
    expect(extensionOf('Recipe - Thai Green Curry.MD')).toBe('md');
    expect(extensionOf('archive.tar.gz')).toBe('gz');
  });

  it('returns an empty string when there is no extension', () => {
    expect(extensionOf('Makefile')).toBe('');
    expect(extensionOf('README')).toBe('');
    expect(extensionOf('todo.')).toBe('');
    expect(extensionOf('')).toBe('');
  });

  it('treats a leading dot as part of the name, not an extension', () => {
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('.config.json')).toBe('json');
  });
});

describe('formatDate()', () => {
  // Noon UTC, so the calendar day lands on the same date in every real timezone.
  const ms = Date.UTC(2026, 0, 15, 12, 0, 0);

  it('lays the date out the way the given locale does', () => {
    expect(formatDate(ms, 'en-US')).toMatch(/^\d{1,2}\/\d{1,2}\/\d{4}$/);
    expect(formatDate(ms, 'en-GB')).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(formatDate(ms, 'de-DE')).toMatch(/^\d{1,2}\.\d{1,2}\.\d{4}$/);
  });

  it('is a date only — no time of day', () => {
    expect(formatDate(ms, 'en-US')).not.toContain(':');
  });

  it('uses the runtime locale when none is given', () => {
    expect(formatDate(ms)).toBe(new Date(ms).toLocaleDateString());
  });
});

describe('normalizeExtensions()', () => {
  it('lowercases, trims and strips leading dots', () => {
    expect(normalizeExtensions(['.MD', ' txt ', 'JPEG'])).toEqual(['md', 'txt', 'jpeg']);
  });

  it('drops blanks and repeats, keeping the order given', () => {
    expect(normalizeExtensions(['', '  ', '.', 'md', 'md', 'txt', 'MD'])).toEqual(['md', 'txt']);
  });

  it('returns an empty list for an empty list', () => {
    expect(normalizeExtensions([])).toEqual([]);
  });

  it('does not mutate the list it is given', () => {
    const input = ['.MD'];
    normalizeExtensions(input);
    expect(input).toEqual(['.MD']);
  });
});
