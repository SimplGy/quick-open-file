import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import {
  MAX_RECENT_FILES,
  loadRecentFiles,
  pushRecentFile,
  recordOpenedFile,
  type RecentFile,
} from './recent-files';

const KEY = 'recent:files';
const stored = () => JSON.parse(localStorage.getItem(KEY) ?? 'null');
const file = (name: string, path = `/notes/${name}`): RecentFile => ({ name, path });
/** `count` distinct entries, newest first. */
const files = (count: number, prefix = 'file') =>
  Array.from({ length: count }, (_, index) => file(`${prefix}${index + 1}.txt`));

describe('pushRecentFile(): the pure recent-files reducer', () => {
  it('pushes a newly opened file onto the front (newest first)', () => {
    expect(pushRecentFile([file('b.txt'), file('a.txt')], file('c.txt'))).toEqual([file('c.txt'), file('b.txt'), file('a.txt')]);
    expect(pushRecentFile([], file('first.txt'))).toEqual([file('first.txt')]);
  });

  it('trims the name and path before keeping them', () => {
    expect(pushRecentFile([], { name: '  todo.txt ', path: '  /notes/todo.txt  ' })).toEqual([
      file('todo.txt', '/notes/todo.txt'),
    ]);
  });

  it('ignores a file with an empty path', () => {
    const recent = [file('b.txt'), file('a.txt')];
    expect(pushRecentFile(recent, { name: 'x.txt', path: '' })).toEqual([file('b.txt'), file('a.txt')]);
    expect(pushRecentFile(recent, { name: 'x.txt', path: '   ' })).toEqual([file('b.txt'), file('a.txt')]);
  });

  it('does not mutate the array it is given', () => {
    const recent = [file('b.txt'), file('a.txt')];
    const next = pushRecentFile(recent, file('c.txt'));
    expect(recent).toEqual([file('b.txt'), file('a.txt')]);
    expect(next).not.toBe(recent);
  });

  it('moves a reopened file back to the front instead of duplicating it', () => {
    const recent = [file('c.txt'), file('b.txt'), file('a.txt')];
    expect(pushRecentFile(recent, file('a.txt'))).toEqual([file('a.txt'), file('c.txt'), file('b.txt')]);
  });

  it('treats the path as the identity and refreshes the name on reopen', () => {
    const recent = [file('old-name.txt', '/notes/todo.txt')];
    expect(pushRecentFile(recent, file('todo.txt', '/notes/todo.txt'))).toEqual([file('todo.txt', '/notes/todo.txt')]);
  });

  it('keeps same-named files in different folders apart', () => {
    const recent = [file('todo.txt', '/work/todo.txt')];
    expect(pushRecentFile(recent, file('todo.txt', '/notes/todo.txt'))).toEqual([
      file('todo.txt', '/notes/todo.txt'),
      file('todo.txt', '/work/todo.txt'),
    ]);
  });

  it('caps the list at the default limit, evicting the oldest', () => {
    const recent = files(MAX_RECENT_FILES);
    const oldest = recent[MAX_RECENT_FILES - 1];
    const next = pushRecentFile(recent, file('newest.txt'));
    expect(MAX_RECENT_FILES).toBe(30);
    expect(next).toHaveLength(MAX_RECENT_FILES);
    expect(next[0]).toEqual(file('newest.txt'));
    expect(next).not.toContainEqual(oldest);
    expect(next).toContainEqual(recent[0]);
  });

  it('keeps only the 30 most recent after many opens', () => {
    let recent: RecentFile[] = [];
    for (let i = 1; i <= 100; i++) recent = pushRecentFile(recent, file(`f${i}.txt`));
    expect(recent).toHaveLength(MAX_RECENT_FILES);
    expect(recent[0]).toEqual(file('f100.txt'));
    expect(recent[MAX_RECENT_FILES - 1]).toEqual(file('f71.txt'));
    expect(recent).not.toContainEqual(file('f70.txt'));
  });

  it('promoting the oldest entry of a full list evicts nothing', () => {
    const recent = files(MAX_RECENT_FILES);
    const oldest = recent[MAX_RECENT_FILES - 1];
    const next = pushRecentFile(recent, oldest);
    expect(next).toHaveLength(MAX_RECENT_FILES);
    expect(next[0]).toEqual(oldest);
    // the repeat freed its own slot, so the next-oldest stays in the list
    expect(next[MAX_RECENT_FILES - 1]).toEqual(recent[MAX_RECENT_FILES - 2]);
  });

  it('respects an explicit limit', () => {
    expect(pushRecentFile([file('b.txt'), file('a.txt')], file('c.txt'), 2)).toEqual([file('c.txt'), file('b.txt')]);
    expect(pushRecentFile([file('b.txt'), file('a.txt')], file('c.txt'), 1)).toEqual([file('c.txt')]);
    expect(pushRecentFile([file('b.txt'), file('a.txt')], file('c.txt'), 0)).toEqual([]);
  });
});

describe('recordOpenedFile() / loadRecentFiles(): persisted recent files', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('starts empty', () => {
    expect(loadRecentFiles()).toEqual([]);
  });

  it('persists every opened file newest-first under recent:files', () => {
    recordOpenedFile(file('annual.txt'));
    recordOpenedFile(file('todo.txt'));
    expect(stored()).toEqual([file('todo.txt'), file('annual.txt')]);
    expect(loadRecentFiles()).toEqual([file('todo.txt'), file('annual.txt')]);
  });

  it('returns the new list from recordOpenedFile', () => {
    expect(recordOpenedFile(file('one.txt'))).toEqual([file('one.txt')]);
    expect(recordOpenedFile(file('two.txt'))).toEqual([file('two.txt'), file('one.txt')]);
  });

  it('persists the trimmed name and path', () => {
    recordOpenedFile({ name: ' todo.txt ', path: ' /notes/todo.txt ' });
    expect(stored()).toEqual([file('todo.txt', '/notes/todo.txt')]);
  });

  it('never stores more than 30 files', () => {
    for (let i = 1; i <= 40; i++) recordOpenedFile(file(`file${i}.txt`));
    const recent = loadRecentFiles();
    expect(recent).toHaveLength(MAX_RECENT_FILES);
    expect(recent[0]).toEqual(file('file40.txt'));
    expect(recent[MAX_RECENT_FILES - 1]).toEqual(file('file11.txt'));
    expect(stored()).toHaveLength(MAX_RECENT_FILES);
  });

  it('promotes a reopened file instead of storing it twice', () => {
    recordOpenedFile(file('docs.txt'));
    recordOpenedFile(file('notes.txt'));
    recordOpenedFile(file('docs.txt'));
    expect(loadRecentFiles()).toEqual([file('docs.txt'), file('notes.txt')]);
  });

  it('does not record an empty path', () => {
    recordOpenedFile(file('kept.txt'));
    expect(recordOpenedFile({ name: 'x.txt', path: '' })).toEqual([file('kept.txt')]);
    expect(recordOpenedFile({ name: 'x.txt', path: '   ' })).toEqual([file('kept.txt')]);
    expect(stored()).toEqual([file('kept.txt')]);
  });

  it('does not write anything for an empty path when storage is empty', () => {
    recordOpenedFile({ name: 'x.txt', path: '  ' });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it.each([
    ['invalid JSON', 'not json at all'],
    ['not an array', JSON.stringify({ files: [{ name: 'a.txt', path: '/a.txt' }] })],
    ['a JSON number', '42'],
    ['a JSON string', JSON.stringify('todo.txt')],
  ])('reads a corrupted stored value as empty (%s)', (_label, raw) => {
    localStorage.setItem(KEY, raw);
    expect(loadRecentFiles()).toEqual([]);
  });

  it('drops entries that are not { name, path } with a non-empty path', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { name: 'ok.txt', path: '/ok.txt' },
        { name: 'no-path.txt', path: '' },
        { name: 'no-name.txt' },
        { path: '/nameless.txt' },
        { name: 42, path: '/number.txt' },
        null,
        'string entry',
        { name: 'also-ok.txt', path: '/also-ok.txt' },
      ]),
    );
    expect(loadRecentFiles()).toEqual([file('ok.txt', '/ok.txt'), file('also-ok.txt', '/also-ok.txt')]);
  });

  it('caps a hand-widened stored array at the limit', () => {
    localStorage.setItem(KEY, JSON.stringify(files(MAX_RECENT_FILES + 5)));
    expect(loadRecentFiles()).toHaveLength(MAX_RECENT_FILES);
  });
});
