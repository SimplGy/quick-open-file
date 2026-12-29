import { describe, expect, it } from 'vitest';
import { withoutExtension } from './format';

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
