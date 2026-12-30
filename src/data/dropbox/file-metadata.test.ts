import { describe, expect, it } from 'vitest';
import { fileMetadataFromHeader, fileMetadataFrom } from './file-metadata';

const CHECKED_AT = 1_767_225_600_000;

const metadata = (overrides: Record<string, unknown> = {}) => ({
  '.tag': 'file',
  id: 'id:a4ayc_80_OEAAAAAAAAAXw',
  name: 'todo.txt',
  path_display: '/notes/todo.txt',
  client_modified: '2026-01-01T00:00:00Z',
  server_modified: '2026-01-02T00:00:00Z',
  rev: '0123456789abcdef',
  size: 42,
  ...overrides,
});

describe('fileMetadataFrom()', () => {
  it('maps Dropbox file metadata to a FileMetadata stamped with the check time', () => {
    expect(fileMetadataFrom(metadata(), CHECKED_AT)).toEqual({
      id: 'id:a4ayc_80_OEAAAAAAAAAXw',
      name: 'todo.txt',
      path: '/notes/todo.txt',
      modifiedAt: Date.parse('2026-01-01T00:00:00Z'),
      lastUpdatedAt: CHECKED_AT,
    });
  });

  it('converts client_modified (ISO 8601) into modifiedAt epoch milliseconds', () => {
    const offset = metadata({ client_modified: '2026-03-04T07:06:07+02:00' });
    expect(fileMetadataFrom(offset, CHECKED_AT)?.modifiedAt).toBe(Date.parse('2026-03-04T05:06:07Z'));
  });

  it.each([
    ['missing', undefined],
    ['blank', '   '],
    ['garbage', 'not a date'],
    ['a number', 1767225600000],
    ['null', null],
  ])('leaves modifiedAt out when client_modified is %s', (_label, client_modified) => {
    const file = fileMetadataFrom(metadata({ client_modified }), CHECKED_AT);
    expect(file).toBeDefined();
    expect('modifiedAt' in file!).toBe(false);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['blank', '   '],
    ['a number', 42],
  ])('leaves path out when path_display is %s', (_label, path_display) => {
    const file = fileMetadataFrom(metadata({ path_display }), CHECKED_AT);
    expect(file).toBeDefined();
    expect('path' in file!).toBe(false);
  });

  it('drops metadata without a usable id or name, or that is not an object', () => {
    expect(fileMetadataFrom(metadata({ id: undefined }), CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFrom(metadata({ id: '' }), CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFrom(metadata({ name: undefined }), CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFrom(metadata({ name: 42 }), CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFrom(null, CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFrom('id:a', CHECKED_AT)).toBeUndefined();
  });
});

describe('fileMetadataFromHeader()', () => {
  it('parses the Dropbox-API-Result header JSON', () => {
    expect(fileMetadataFromHeader(JSON.stringify(metadata()), CHECKED_AT)).toEqual({
      id: 'id:a4ayc_80_OEAAAAAAAAAXw',
      name: 'todo.txt',
      path: '/notes/todo.txt',
      modifiedAt: Date.parse('2026-01-01T00:00:00Z'),
      lastUpdatedAt: CHECKED_AT,
    });
  });

  it('returns undefined for a missing or unparseable header', () => {
    expect(fileMetadataFromHeader(null, CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFromHeader('', CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFromHeader('{not json', CHECKED_AT)).toBeUndefined();
    expect(fileMetadataFromHeader(JSON.stringify({ name: 'no-id.txt' }), CHECKED_AT)).toBeUndefined();
  });
});
