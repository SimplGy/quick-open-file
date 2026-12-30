import { describe, expect, it } from 'vitest';
import { appUrlFrom, hashForRoute, queryFromSearch, routeFromHash, urlFor } from './route';

describe('routeFromHash()', () => {
  it('reads an empty or root hash as home', () => {
    expect(routeFromHash('')).toEqual({ name: 'home' });
    expect(routeFromHash('#')).toEqual({ name: 'home' });
    expect(routeFromHash('#/')).toEqual({ name: 'home' });
  });

  it('reads #/options as options, with or without a trailing slash', () => {
    expect(routeFromHash('#/options')).toEqual({ name: 'options' });
    expect(routeFromHash('#/options/')).toEqual({ name: 'options' });
  });

  it('reads #/file/<id> as a file and adds the Dropbox id prefix', () => {
    expect(routeFromHash('#/file/a4ayc_80_OEAAAAAAAAAXw')).toEqual({
      name: 'file',
      fileId: 'id:a4ayc_80_OEAAAAAAAAAXw',
    });
    expect(routeFromHash('#/file/thai')).toEqual({ name: 'file', fileId: 'id:thai' });
  });

  it('accepts an id that already carries the prefix', () => {
    expect(routeFromHash('#/file/id:thai')).toEqual({ name: 'file', fileId: 'id:thai' });
  });

  it('decodes percent-encoded ids', () => {
    expect(routeFromHash('#/file/a%20b')).toEqual({ name: 'file', fileId: 'id:a b' });
  });

  it.each(['#/nope', '#/file', '#/file/', '#/options/extra', '#/file/a/b', '#/file/%'])(
    'returns undefined for the unknown hash %s',
    (hash) => {
      expect(routeFromHash(hash)).toBeUndefined();
    },
  );
});

describe('hashForRoute()', () => {
  it('writes no hash for home', () => {
    expect(hashForRoute({ name: 'home' })).toBe('');
  });

  it('writes #/options for options', () => {
    expect(hashForRoute({ name: 'options' })).toBe('#/options');
  });

  it('writes the bare file id without the Dropbox prefix', () => {
    expect(hashForRoute({ name: 'file', fileId: 'id:a4ayc_80_OEAAAAAAAAAXw' })).toBe('#/file/a4ayc_80_OEAAAAAAAAAXw');
    expect(hashForRoute({ name: 'file', fileId: 'id:thai' })).toBe('#/file/thai');
  });

  it('round-trips with routeFromHash()', () => {
    for (const route of [
      { name: 'home' as const },
      { name: 'options' as const },
      { name: 'file' as const, fileId: 'id:a4ayc_80_OEAAAAAAAAAXw' },
    ]) {
      expect(routeFromHash(hashForRoute(route))).toEqual(route);
    }
  });
});

describe('queryFromSearch()', () => {
  it('reads the s param and trims it', () => {
    expect(queryFromSearch('?s=meat')).toBe('meat');
    expect(queryFromSearch('?s=%20green%20curry%20')).toBe('green curry');
    expect(queryFromSearch('?s=green+curry')).toBe('green curry');
  });

  it('is empty when there is no s param', () => {
    expect(queryFromSearch('')).toBe('');
    expect(queryFromSearch('?shot=signedIn')).toBe('');
    expect(queryFromSearch('?s=')).toBe('');
  });
});

describe('appUrlFrom()', () => {
  it('combines the hash route and the s query', () => {
    expect(appUrlFrom({ search: '?s=meat', hash: '#/options' })).toEqual({
      route: { name: 'options' },
      query: 'meat',
    });
  });

  it('falls back to home for an unknown hash', () => {
    expect(appUrlFrom({ search: '', hash: '#/nope' })).toEqual({ route: { name: 'home' }, query: '' });
  });
});

describe('urlFor()', () => {
  const base = { pathname: '/quick-open-file/', search: '' };

  it('writes the bare path for home with no query', () => {
    expect(urlFor({ route: { name: 'home' }, query: '' }, base)).toBe('/quick-open-file/');
  });

  it('writes the s param for a query', () => {
    expect(urlFor({ route: { name: 'home' }, query: 'green curry' }, base)).toBe('/quick-open-file/?s=green+curry');
  });

  it('writes the hash route after the query', () => {
    expect(urlFor({ route: { name: 'options' }, query: '' }, base)).toBe('/quick-open-file/#/options');
    expect(urlFor({ route: { name: 'options' }, query: 'meat' }, base)).toBe('/quick-open-file/?s=meat#/options');
    expect(urlFor({ route: { name: 'file', fileId: 'id:thai' }, query: 'meat' }, base)).toBe(
      '/quick-open-file/?s=meat#/file/thai',
    );
  });

  it('keeps query params it does not own (e.g. the screenshot script\'s shot=)', () => {
    expect(urlFor({ route: { name: 'home' }, query: 'meat' }, { pathname: '/', search: '?shot=signedIn' })).toBe(
      '/?shot=signedIn&s=meat',
    );
  });

  it('drops the s param when the query is cleared', () => {
    expect(urlFor({ route: { name: 'home' }, query: '' }, { pathname: '/', search: '?shot=signedIn&s=meat' })).toBe(
      '/?shot=signedIn',
    );
  });
});
