import { describe, expect, it } from 'vitest';
import type { FileMetadata, FullFile } from '../data/types/file';
import { emojiFor, firstEmoji } from './emoji';

describe('firstEmoji()', () => {
  it('finds an emoji standing among plain text', () => {
    expect(firstEmoji('# Thai Curry\n\nEmoji: 🍛')).toBe('🍛');
    expect(firstEmoji('🍛')).toBe('🍛');
  });

  it('keeps a ZWJ-joined emoji whole', () => {
    expect(firstEmoji('## Family\n\nEmoji: 👨‍👩‍👧‍👦')).toBe('👨‍👩‍👧‍👦');
    expect(firstEmoji('⚙️ gear')).toBe('⚙');
  });

  it('returns the first emoji when there are several', () => {
    expect(firstEmoji('🍛 then 😀')).toBe('🍛');
    expect(firstEmoji('one 🍛 two 😀 three 🍜')).toBe('🍛');
  });

  it('returns undefined when the text has no emoji', () => {
    expect(firstEmoji('plain text')).toBeUndefined();
    expect(firstEmoji('')).toBeUndefined();
    expect(firstEmoji('   ')).toBeUndefined();
  });

  it('stops an emoji at the first code point that is not ZWJ-joined', () => {
    expect(firstEmoji('👍🏽 thumbs up')).toBe('👍');
    expect(firstEmoji('🇺🇸 flag')).toBe('🇺');
  });

  it('treats any code point at or above 8500 as emoji-related', () => {
    expect(firstEmoji('日本語のメモ 📝')).toBe('日');
    expect(firstEmoji('→ arrow →')).toBe('→');
  });

  it('only scans the first 24 characters of the text', () => {
    expect(firstEmoji(`${'x'.repeat(23)}🍛`)).toBe('🍛');
    expect(firstEmoji(`${'x'.repeat(24)}🍛`)).toBeUndefined();
  });

  it('counts characters as grapheme clusters, not code points', () => {
    const composed = 'e\u0301';
    expect(firstEmoji(`${composed.repeat(23)}🍛`)).toBe('🍛');
    expect(firstEmoji(`${composed.repeat(24)}🍛`)).toBeUndefined();
  });
});

describe('emojiFor()', () => {
  const file: FileMetadata = { id: 'id:thai', name: 'Thai Curry.md', lastUpdatedAt: 0 };
  const cached: Record<string, FullFile> = {
    'id:thai': { meta: file, text: '# Thai Curry\n\nEmoji: 🍛' },
  };

  it('reads the emoji from the cached contents', () => {
    expect(emojiFor(file, cached)).toBe('🍛');
  });

  it('returns undefined when the file is not in the cache', () => {
    expect(emojiFor({ ...file, id: 'id:other' }, cached)).toBeUndefined();
    expect(emojiFor(file, {})).toBeUndefined();
  });

  it('returns undefined when the cached contents have no emoji', () => {
    const plain: Record<string, FullFile> = { 'id:thai': { meta: file, text: 'no emoji here' } };
    expect(emojiFor(file, plain)).toBeUndefined();
  });
});
