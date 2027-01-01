import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import { MAX_SEARCH_HISTORY, loadSearchHistory, pushSearch, recordSearch } from './search-history';

/** What is currently persisted as the search history (undefined when nothing is). */
const stored = () => getItem('searchHistory');
/** `count` distinct entries, newest first: ['q1', 'q2', ...]. */
const queries = (count: number, prefix = 'q') => Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`);

describe('pushSearch(): the pure recent-search reducer', () => {
  it('pushes a new query onto the front (newest first)', () => {
    expect(pushSearch(['b', 'a'], 'c')).toEqual(['c', 'b', 'a']);
    expect(pushSearch([], 'first')).toEqual(['first']);
  });

  it('trims the query before keeping it', () => {
    expect(pushSearch([], '  hello world  ')).toEqual(['hello world']);
  });

  it('ignores an empty or whitespace-only query', () => {
    const history = ['b', 'a'];
    expect(pushSearch(history, '')).toEqual(['b', 'a']);
    expect(pushSearch(history, ' \t ')).toEqual(['b', 'a']);
  });

  it('does not mutate the array it is given', () => {
    const history = ['b', 'a'];
    const next = pushSearch(history, 'c');
    expect(history).toEqual(['b', 'a']);
    expect(next).not.toBe(history);
  });

  it('moves a repeated query back to the front instead of duplicating it', () => {
    expect(pushSearch(['c', 'b', 'a'], 'a')).toEqual(['a', 'c', 'b']);
  });

  it('treats queries differing only in case as separate entries', () => {
    expect(pushSearch(['Foo'], 'foo')).toEqual(['foo', 'Foo']);
  });

  it('caps the history at the default limit, evicting the oldest', () => {
    const history = queries(MAX_SEARCH_HISTORY);
    const oldest = history[MAX_SEARCH_HISTORY - 1];
    const next = pushSearch(history, 'newest');
    expect(MAX_SEARCH_HISTORY).toBe(20);
    expect(next).toHaveLength(MAX_SEARCH_HISTORY);
    expect(next[0]).toBe('newest');
    expect(next).not.toContain(oldest);
    expect(next).toContain(history[0]);
  });

  it('keeps only the 20 most recent after many pushes', () => {
    let history: string[] = [];
    for (let i = 1; i <= 100; i++) history = pushSearch(history, `q${i}`);
    expect(history).toHaveLength(MAX_SEARCH_HISTORY);
    expect(history[0]).toBe('q100');
    expect(history[MAX_SEARCH_HISTORY - 1]).toBe('q81');
    expect(history).not.toContain('q80');
  });

  it('promoting the oldest entry of a full history evicts nothing', () => {
    const history = queries(MAX_SEARCH_HISTORY);
    const oldest = history[MAX_SEARCH_HISTORY - 1];
    const next = pushSearch(history, oldest);
    expect(next).toHaveLength(MAX_SEARCH_HISTORY);
    expect(next[0]).toBe(oldest);
    // the repeat freed its own slot, so the next-oldest stays in the list
    expect(next[MAX_SEARCH_HISTORY - 1]).toBe(history[MAX_SEARCH_HISTORY - 2]);
  });

  it('respects an explicit limit', () => {
    expect(pushSearch(['b', 'a'], 'c', 2)).toEqual(['c', 'b']);
    expect(pushSearch(['b', 'a'], 'c', 1)).toEqual(['c']);
    expect(pushSearch(['b', 'a'], 'c', 0)).toEqual([]);
  });
});

describe('recordSearch() / loadSearchHistory(): persisted search memory', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('starts empty', () => {
    expect(loadSearchHistory()).toEqual([]);
  });

  it('persists every search newest-first in the localstore', () => {
    recordSearch('annual report');
    recordSearch('todo');
    expect(stored()).toEqual(['todo', 'annual report']);
    expect(loadSearchHistory()).toEqual(['todo', 'annual report']);
  });

  it('returns the new history from recordSearch', () => {
    expect(recordSearch('one')).toEqual(['one']);
    expect(recordSearch('two')).toEqual(['two', 'one']);
  });

  it('persists the trimmed query', () => {
    recordSearch('  spaced  ');
    expect(stored()).toEqual(['spaced']);
  });

  it('never stores more than 20 searches', () => {
    for (let i = 1; i <= 40; i++) recordSearch(`search ${i}`);
    const history = loadSearchHistory();
    expect(history).toHaveLength(MAX_SEARCH_HISTORY);
    expect(history[0]).toBe('search 40');
    expect(history[MAX_SEARCH_HISTORY - 1]).toBe('search 21');
    expect(stored()).toHaveLength(MAX_SEARCH_HISTORY);
  });

  it('promotes a repeated search instead of storing it twice', () => {
    recordSearch('docs');
    recordSearch('notes');
    recordSearch('docs');
    expect(loadSearchHistory()).toEqual(['docs', 'notes']);
  });

  it('does not record an empty or whitespace-only query', () => {
    recordSearch('kept');
    expect(recordSearch('')).toEqual(['kept']);
    expect(recordSearch('   ')).toEqual(['kept']);
    expect(stored()).toEqual(['kept']);
  });

  it('does not write anything for an empty query when storage is empty', () => {
    recordSearch('  ');
    expect(localStorage.length).toBe(0);
  });

  it.each([
    ['invalid JSON', 'not json at all'],
    ['not an array', JSON.stringify({ query: 'docs' })],
    ['a JSON number', '42'],
    ['a JSON string', JSON.stringify('docs')],
  ])('reads a corrupted stored value as empty (%s)', (_label, raw) => {
    localStorage.setItem(STORAGE_KEYS.searchHistory, raw);
    expect(loadSearchHistory()).toEqual([]);
  });

  it('drops non-string entries from a stored array', () => {
    localStorage.setItem(STORAGE_KEYS.searchHistory, JSON.stringify(['ok', 42, null, { query: 'docs' }, 'also ok']));
    expect(loadSearchHistory()).toEqual(['ok', 'also ok']);
  });

  it('caps a hand-widened stored array at the limit', () => {
    localStorage.setItem(STORAGE_KEYS.searchHistory, JSON.stringify(queries(MAX_SEARCH_HISTORY + 5)));
    expect(loadSearchHistory()).toHaveLength(MAX_SEARCH_HISTORY);
  });
});
