import { describe, expect, it, vi } from 'vitest';
import { el, make } from './dom';

/**
 * The only DOM API these helpers touch, faked: the test environment is node
 * (no jsdom), matching the hand-stubbed globals in tests/mocks/globals.ts.
 */
function fakeDocument(found: Record<string, unknown> = {}) {
  const querySelector = vi.fn((selector: string) => found[selector] ?? null);
  const createElement = vi.fn((tag: string) => ({
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
  }));
  vi.stubGlobal('document', { querySelector, createElement });
  return { querySelector, createElement };
}

describe('el()', () => {
  it('returns the element matching the selector', () => {
    const target = { id: 'screen' };
    const { querySelector } = fakeDocument({ '#screen': target });
    expect(el('#screen')).toBe(target);
    expect(querySelector).toHaveBeenCalledWith('#screen');
  });

  it('throws a loud error when the markup is missing', () => {
    fakeDocument();
    expect(() => el('#nope')).toThrow('Missing element: #nope');
  });
});

describe('make()', () => {
  it('creates the element with its class name and text', () => {
    const { createElement } = fakeDocument();
    const node = make('span', 'file-row-name', 'todo');
    expect(createElement).toHaveBeenCalledWith('span');
    expect(node.tagName).toBe('SPAN');
    expect(node.className).toBe('file-row-name');
    expect(node.textContent).toBe('todo');
  });

  it('sets the class name and leaves textContent alone when no text is given', () => {
    fakeDocument();
    const node = make('ol', 'file-list');
    expect(node.className).toBe('file-list');
    expect(node.textContent).toBe('');
  });
});
