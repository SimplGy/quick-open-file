import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import { DEFAULT_SETTINGS, formatSearchExtensions, loadSettings, parseSearchExtensions, saveSettings } from './settings';

beforeEach(() => {
  stubStorage();
});

describe('loadSettings() / saveSettings(): the persisted options', () => {
  it('defaults to Markdown and plain text on a fresh install', () => {
    expect(loadSettings()).toEqual({ searchExtensions: ['md', 'txt'] });
    expect(DEFAULT_SETTINGS).toEqual({ searchExtensions: ['md', 'txt'] });
  });

  it('persists the extension list and reads it back', () => {
    saveSettings({ searchExtensions: ['md', 'markdown', 'txt'] });
    expect(getItem('settings')).toEqual({ searchExtensions: ['md', 'markdown', 'txt'] });
    expect(loadSettings()).toEqual({ searchExtensions: ['md', 'markdown', 'txt'] });
  });

  it('normalizes what it saves (.MD -> md, blanks and repeats dropped)', () => {
    expect(saveSettings({ searchExtensions: ['.MD', ' txt ', 'md', ''] })).toEqual({
      searchExtensions: ['md', 'txt'],
    });
    expect(loadSettings()).toEqual({ searchExtensions: ['md', 'txt'] });
  });

  it('keeps an empty list (search every file type) as empty', () => {
    saveSettings({ searchExtensions: [] });
    expect(loadSettings()).toEqual({ searchExtensions: [] });
  });

  it.each([
    ['invalid JSON', 'not json at all'],
    ['a JSON number', '42'],
    ['a JSON array', JSON.stringify(['md'])],
    ['a string', JSON.stringify('md, txt')],
    ['null', JSON.stringify(null)],
    ['an object with no options', JSON.stringify({ other: true })],
    ['an option of the wrong type', JSON.stringify({ searchExtensions: 'md, txt' })],
  ])('falls back to the defaults for a corrupted stored value (%s)', (_label, raw) => {
    localStorage.setItem(STORAGE_KEYS.settings, raw);
    expect(loadSettings()).toEqual({ searchExtensions: ['md', 'txt'] });
  });

  it('drops non-string entries inside the stored list', () => {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ searchExtensions: ['md', 42, null, 'txt'] }));
    expect(loadSettings()).toEqual({ searchExtensions: ['md', 'txt'] });
  });
});

describe('parseSearchExtensions() / formatSearchExtensions(): the options text field', () => {
  it('splits a comma-separated list and normalizes each entry', () => {
    expect(parseSearchExtensions('md, .txt')).toEqual(['md', 'txt']);
    expect(parseSearchExtensions('.MD,TXT')).toEqual(['md', 'txt']);
  });

  it('reads an empty field as an empty list (no extension filter)', () => {
    expect(parseSearchExtensions('')).toEqual([]);
    expect(parseSearchExtensions('   ')).toEqual([]);
  });

  it('ignores stray commas and spaces', () => {
    expect(parseSearchExtensions(' md ,, txt , ')).toEqual(['md', 'txt']);
  });

  it('formats the stored list back into the field text', () => {
    expect(formatSearchExtensions(['md', 'txt'])).toBe('md, txt');
    expect(formatSearchExtensions(['md'])).toBe('md');
    expect(formatSearchExtensions([])).toBe('');
  });

  it('round-trips through the field', () => {
    for (const list of [['md', 'txt'], ['md'], [], ['md', 'markdown', 'txt']]) {
      expect(parseSearchExtensions(formatSearchExtensions(list))).toEqual(list);
    }
  });
});
