import { beforeEach, describe, expect, it } from 'vitest';
import { stubStorage } from '../../tests/mocks/globals';
import { STORAGE_KEYS, getItem } from './localstore';
import type { FileMetadata } from './types/file';
import { MAX_RECENT_FILES, loadRecentFiles, pushRecentFile, recordOpenedFile, removeRecentFile } from './recent-files';

/** What is currently persisted as the recent files (undefined when nothing is). */
const stored = () => getItem('openedFiles');
/** A FileRef whose Dropbox id is derived from its name, with `/notes/<name>` as path unless given. */
const file = (name: string, path: string = `/notes/${name}`, lastUpdatedAt = 1_700_000_000_000): FileMetadata => ({
  id: `id:${name}`,
  name,
  path,
  lastUpdatedAt,
});
/** `count` distinct files, newest first. */
const files = (count: number, prefix = 'file') =>
  Array.from({ length: count }, (_, index) => file(`${prefix}${index + 1}.txt`));

describe('pushRecentFile(): the pure recent-files reducer', () => {
  it('pushes a newly opened file onto the front (newest first)', () => {
    expect(pushRecentFile([file('b.txt'), file('a.txt')], file('c.txt'))).toEqual([file('c.txt'), file('b.txt'), file('a.txt')]);
    expect(pushRecentFile([], file('first.txt'))).toEqual([file('first.txt')]);
  });

  it('trims the id, name and path before keeping them', () => {
    expect(pushRecentFile([], { id: ' id:ABC ', name: '  todo.txt ', path: '  /notes/todo.txt  ', lastUpdatedAt: 42 })).toEqual([
      { id: 'id:ABC', name: 'todo.txt', path: '/notes/todo.txt', lastUpdatedAt: 42 },
    ]);
  });

  it('keeps lastUpdatedAt exactly as given and never invents a timestamp', () => {
    const next = pushRecentFile([], { id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1735689600123 });
    expect(next).toEqual([{ id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1735689600123 }]);
    // 0 is the "never checked with the server" timestamp and stays 0
    expect(pushRecentFile([], { id: 'id:2', name: 'other.txt', lastUpdatedAt: 0 })).toEqual([
      { id: 'id:2', name: 'other.txt', lastUpdatedAt: 0 },
    ]);
  });

  it('drops a blank or missing path instead of storing one', () => {
    expect(pushRecentFile([], { id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1 })).toEqual([
      { id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1 },
    ]);
    expect(pushRecentFile([], { id: 'id:1', name: 'todo.txt', path: '   ', lastUpdatedAt: 1 })).toEqual([
      { id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1 },
    ]);
    expect('path' in pushRecentFile([], { id: 'id:1', name: 'todo.txt', path: '', lastUpdatedAt: 1 })[0]).toBe(false);
  });

  it('ignores a file with an empty id or an empty name', () => {
    const recent = [file('b.txt'), file('a.txt')];
    expect(pushRecentFile(recent, { id: '', name: 'x.txt', lastUpdatedAt: 1 })).toEqual(recent);
    expect(pushRecentFile(recent, { id: '   ', name: 'x.txt', lastUpdatedAt: 1 })).toEqual(recent);
    expect(pushRecentFile(recent, { id: 'id:x', name: '', lastUpdatedAt: 1 })).toEqual(recent);
    expect(pushRecentFile(recent, { id: 'id:x', name: '  ', lastUpdatedAt: 1 })).toEqual(recent);
  });

  it('ignores a file whose lastUpdatedAt is not an integer millisecond timestamp', () => {
    const recent = [file('b.txt'), file('a.txt')];
    expect(pushRecentFile(recent, { id: 'id:x', name: 'x.txt', lastUpdatedAt: Number.NaN })).toEqual(recent);
    expect(pushRecentFile(recent, { id: 'id:x', name: 'x.txt', lastUpdatedAt: Number.POSITIVE_INFINITY })).toEqual(recent);
    expect(pushRecentFile(recent, { id: 'id:x', name: 'x.txt', lastUpdatedAt: 1735689600123.5 })).toEqual(recent);
    expect(pushRecentFile(recent, { id: 'id:x', name: 'x.txt', lastUpdatedAt: -1 })).toEqual(recent);
    expect(pushRecentFile(recent, { id: 'id:x', name: 'x.txt', lastUpdatedAt: '1735689600123' as unknown as number })).toEqual(
      recent,
    );
  });

  it('keeps a valid modifiedAt as given and leaves it out when missing or invalid', () => {
    expect(pushRecentFile([], { id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1, modifiedAt: 1767225600000 })).toEqual([
      { id: 'id:1', name: 'todo.txt', lastUpdatedAt: 1, modifiedAt: 1767225600000 },
    ]);
    // 0 is a valid epoch-ms timestamp (1970), not a "never checked" sentinel like lastUpdatedAt's
    expect(pushRecentFile([], { id: 'id:2', name: 'epoch.txt', lastUpdatedAt: 1, modifiedAt: 0 })).toEqual([
      { id: 'id:2', name: 'epoch.txt', lastUpdatedAt: 1, modifiedAt: 0 },
    ]);
    expect(pushRecentFile([], { id: 'id:3', name: 'no.txt', lastUpdatedAt: 1 })).toEqual([
      { id: 'id:3', name: 'no.txt', lastUpdatedAt: 1 },
    ]);
    for (const modifiedAt of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, -1, '1767225600000' as unknown as number]) {
      const next = pushRecentFile([], { id: 'id:4', name: 'bad.txt', lastUpdatedAt: 1, modifiedAt });
      expect(next).toEqual([{ id: 'id:4', name: 'bad.txt', lastUpdatedAt: 1 }]);
      expect('modifiedAt' in next[0]).toBe(false);
    }
  });

  it('refreshes modifiedAt when a reopened file moves to the front', () => {
    const recent = [file('b.txt'), { ...file('a.txt'), modifiedAt: 1 }];
    const reopened: FileMetadata = { ...file('a.txt'), lastUpdatedAt: 1_700_000_999_000, modifiedAt: 2 };
    expect(pushRecentFile(recent, reopened)).toEqual([reopened, file('b.txt')]);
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

  it('keeps one entry per Dropbox id and refreshes name, path and lastUpdatedAt on reopen', () => {
    const recent = [file('old-name.txt')];
    const refreshed: FileMetadata = {
      id: 'id:old-name.txt',
      name: 'new-name.txt',
      path: '/archive/new-name.txt',
      lastUpdatedAt: 1_700_000_123_456,
    };
    expect(pushRecentFile(recent, refreshed)).toEqual([refreshed]);
  });

  it('keeps files that share a name and path apart when their ids differ', () => {
    const recent = [file('todo.txt')];
    const replacement: FileMetadata = { id: 'id:recreated', name: 'todo.txt', path: '/notes/todo.txt', lastUpdatedAt: 1 };
    expect(pushRecentFile(recent, replacement)).toEqual([replacement, file('todo.txt')]);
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
    let recent: FileMetadata[] = [];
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

  it('persists every opened file newest-first in the localstore', () => {
    recordOpenedFile(file('annual.txt'));
    recordOpenedFile(file('todo.txt'));
    expect(stored()).toEqual([file('todo.txt'), file('annual.txt')]);
    expect(loadRecentFiles()).toEqual([file('todo.txt'), file('annual.txt')]);
  });

  it('returns the new list from recordOpenedFile', () => {
    expect(recordOpenedFile(file('one.txt'))).toEqual([file('one.txt')]);
    expect(recordOpenedFile(file('two.txt'))).toEqual([file('two.txt'), file('one.txt')]);
  });

  it('persists the trimmed id, name and path, and the given lastUpdatedAt', () => {
    recordOpenedFile({ id: ' id:ABC ', name: ' todo.txt ', path: ' /notes/todo.txt ', lastUpdatedAt: 1735689600123 });
    expect(stored()).toEqual([
      { id: 'id:ABC', name: 'todo.txt', path: '/notes/todo.txt', lastUpdatedAt: 1735689600123 },
    ]);
  });

  it('persists a file that has no path', () => {
    recordOpenedFile({ id: 'id:1', name: 'todo.txt', lastUpdatedAt: 7 });
    expect(stored()).toEqual([{ id: 'id:1', name: 'todo.txt', lastUpdatedAt: 7 }]);
  });

  it('persists modifiedAt alongside the rest of the entry and reads it back', () => {
    recordOpenedFile({ id: 'id:1', name: 'todo.txt', lastUpdatedAt: 7, modifiedAt: 1767225600000 });
    expect(stored()).toEqual([{ id: 'id:1', name: 'todo.txt', lastUpdatedAt: 7, modifiedAt: 1767225600000 }]);
    expect(loadRecentFiles()).toEqual([{ id: 'id:1', name: 'todo.txt', lastUpdatedAt: 7, modifiedAt: 1767225600000 }]);
  });

  it('never stores more than 30 files', () => {
    for (let i = 1; i <= 40; i++) recordOpenedFile(file(`file${i}.txt`));
    const recent = loadRecentFiles();
    expect(recent).toHaveLength(MAX_RECENT_FILES);
    expect(recent[0]).toEqual(file('file40.txt'));
    expect(recent[MAX_RECENT_FILES - 1]).toEqual(file('file11.txt'));
    expect(stored()).toHaveLength(MAX_RECENT_FILES);
  });

  it('promotes a reopened file instead of storing it twice, even after a rename', () => {
    recordOpenedFile(file('docs.txt'));
    recordOpenedFile(file('notes.txt'));
    recordOpenedFile({ id: 'id:docs.txt', name: 'docs-renamed.txt', path: '/notes/docs-renamed.txt', lastUpdatedAt: 1_700_000_111_222 });
    expect(loadRecentFiles()).toEqual([
      { id: 'id:docs.txt', name: 'docs-renamed.txt', path: '/notes/docs-renamed.txt', lastUpdatedAt: 1_700_000_111_222 },
      file('notes.txt'),
    ]);
  });

  it('does not record an entry without an id, a name or a valid lastUpdatedAt', () => {
    recordOpenedFile(file('kept.txt'));
    expect(recordOpenedFile({ id: '', name: 'x.txt', lastUpdatedAt: 1 })).toEqual([file('kept.txt')]);
    expect(recordOpenedFile({ id: 'id:x', name: '   ', lastUpdatedAt: 1 })).toEqual([file('kept.txt')]);
    expect(recordOpenedFile({ id: 'id:x', name: 'x.txt', lastUpdatedAt: 1.5 })).toEqual([file('kept.txt')]);
    expect(recordOpenedFile({ id: 'id:x', name: 'x.txt', lastUpdatedAt: Number.NaN })).toEqual([file('kept.txt')]);
    expect(stored()).toEqual([file('kept.txt')]);
  });

  it('does not write anything for an unusable entry when storage is empty', () => {
    recordOpenedFile({ id: '', name: 'x.txt', lastUpdatedAt: 1 });
    expect(localStorage.length).toBe(0);
  });

  it.each([
    ['invalid JSON', 'not json at all'],
    ['not an array', JSON.stringify({ files: [{ id: 'id:a', name: 'a.txt', lastUpdatedAt: 1 }] })],
    ['a JSON number', '42'],
    ['a JSON string', JSON.stringify('todo.txt')],
  ])('reads a corrupted stored value as empty (%s)', (_label, raw) => {
    localStorage.setItem(STORAGE_KEYS.openedFiles, raw);
    expect(loadRecentFiles()).toEqual([]);
  });

  it('drops unusable entries (old shapes, bad ids, missing/invalid lastUpdatedAt)', () => {
    localStorage.setItem(
      STORAGE_KEYS.openedFiles,
      JSON.stringify([
        { id: 'id:ok', name: 'ok.txt', path: '/ok.txt', lastUpdatedAt: 1735689600123 },
        { name: 'legacy.txt', path: '/legacy.txt' },
        { id: '', name: 'no-id.txt', path: '/no-id.txt', lastUpdatedAt: 1 },
        { id: 'id:no-name', lastUpdatedAt: 1 },
        { id: 42, name: 'number-id.txt', path: '/number-id.txt', lastUpdatedAt: 1 },
        { id: 'id:no-last-updated', name: 'dated-never.txt', path: '/dated-never.txt' },
        { id: 'id:float', name: 'float.txt', path: '/float.txt', lastUpdatedAt: 1735689600123.5 },
        { id: 'id:string', name: 'string.txt', path: '/string.txt', lastUpdatedAt: '1735689600123' },
        { id: 'id:negative', name: 'negative.txt', path: '/negative.txt', lastUpdatedAt: -1 },
        null,
        'string entry',
        { id: 'id:no-path', name: 'no-path.txt', path: '', lastUpdatedAt: 5 },
        { id: 'id:weird-path', name: 'weird.txt', path: 42, lastUpdatedAt: 6 },
        { id: 'id:never-checked', name: 'never-checked.txt', path: '/never-checked.txt', lastUpdatedAt: 0 },
        { id: 'id:also-ok', name: 'also-ok.txt', path: '/also-ok.txt', lastUpdatedAt: 7 },
        { id: 'id:with-modified', name: 'with-modified.txt', path: '/with-modified.txt', lastUpdatedAt: 8, modifiedAt: 1767225600000 },
        { id: 'id:bad-modified', name: 'bad-modified.txt', path: '/bad-modified.txt', lastUpdatedAt: 9, modifiedAt: 'yesterday' },
        { id: 'id:float-modified', name: 'float-modified.txt', path: '/float-modified.txt', lastUpdatedAt: 10, modifiedAt: 1767225600000.5 },
      ]),
    );
    expect(loadRecentFiles()).toEqual([
      { id: 'id:ok', name: 'ok.txt', path: '/ok.txt', lastUpdatedAt: 1735689600123 },
      { id: 'id:no-path', name: 'no-path.txt', lastUpdatedAt: 5 },
      { id: 'id:weird-path', name: 'weird.txt', lastUpdatedAt: 6 },
      { id: 'id:never-checked', name: 'never-checked.txt', path: '/never-checked.txt', lastUpdatedAt: 0 },
      { id: 'id:also-ok', name: 'also-ok.txt', path: '/also-ok.txt', lastUpdatedAt: 7 },
      { id: 'id:with-modified', name: 'with-modified.txt', path: '/with-modified.txt', lastUpdatedAt: 8, modifiedAt: 1767225600000 },
      { id: 'id:bad-modified', name: 'bad-modified.txt', path: '/bad-modified.txt', lastUpdatedAt: 9 },
      { id: 'id:float-modified', name: 'float-modified.txt', path: '/float-modified.txt', lastUpdatedAt: 10 },
    ]);
  });

  it('caps a hand-widened stored array at the limit', () => {
    localStorage.setItem(STORAGE_KEYS.openedFiles, JSON.stringify(files(MAX_RECENT_FILES + 5)));
    expect(loadRecentFiles()).toHaveLength(MAX_RECENT_FILES);
  });
});

describe('removeRecentFile(): take one entry off the list', () => {
  beforeEach(() => {
    stubStorage();
  });

  it('removes exactly the named file and keeps the rest in order', () => {
    recordOpenedFile(file('a.txt'));
    recordOpenedFile(file('b.txt'));
    recordOpenedFile(file('c.txt'));

    expect(removeRecentFile('id:b.txt')).toEqual([file('c.txt'), file('a.txt')]);
    expect(loadRecentFiles()).toEqual([file('c.txt'), file('a.txt')]);
    expect(stored()).toEqual([file('c.txt'), file('a.txt')]);
  });

  it('removes the first entry too, and the last one', () => {
    recordOpenedFile(file('a.txt'));
    recordOpenedFile(file('b.txt'));

    expect(removeRecentFile('id:b.txt')).toEqual([file('a.txt')]);
    expect(removeRecentFile('id:a.txt')).toEqual([]);
    expect(loadRecentFiles()).toEqual([]);
  });

  it('is a no-op for an id that is not in the list', () => {
    recordOpenedFile(file('a.txt'));
    expect(removeRecentFile('id:missing')).toEqual([file('a.txt')]);
    expect(loadRecentFiles()).toEqual([file('a.txt')]);
  });

  it('leaves the search history and other keys alone', () => {
    localStorage.setItem(STORAGE_KEYS.searchHistory, JSON.stringify(['a.txt']));
    recordOpenedFile(file('a.txt'));
    removeRecentFile('id:a.txt');
    expect(getItem('searchHistory')).toEqual(['a.txt']);
  });

  it('keeps a removed file out until it is opened again', () => {
    recordOpenedFile(file('a.txt'));
    recordOpenedFile(file('b.txt'));
    removeRecentFile('id:a.txt');
    expect(loadRecentFiles()).toEqual([file('b.txt')]);
    recordOpenedFile(file('a.txt'));
    expect(loadRecentFiles()).toEqual([file('a.txt'), file('b.txt')]);
  });
});
