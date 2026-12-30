export type Route = { name: 'home' } | { name: 'options' } | { name: 'file'; fileId: string };

export interface AppUrl {
  route: Route;
  query: string;
}

const FILE_ID_PREFIX = 'id:';

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return '';
  }
}

export function routeFromHash(hash: string): Route | undefined {
  const path = hash.replace(/^#/, '').replace(/^\/+|\/+$/g, '');
  if (path === '') return { name: 'home' };
  const segments = path.split('/');
  if (segments.length === 1 && segments[0] === 'options') return { name: 'options' };
  if (segments.length === 2 && segments[0] === 'file') {
    const id = decodeSegment(segments[1]);
    if (!id) return undefined;
    return { name: 'file', fileId: id.startsWith(FILE_ID_PREFIX) ? id : `${FILE_ID_PREFIX}${id}` };
  }
  return undefined;
}

export function hashForRoute(route: Route): string {
  if (route.name === 'options') return '#/options';
  if (route.name === 'file') {
    const id = route.fileId.startsWith(FILE_ID_PREFIX) ? route.fileId.slice(FILE_ID_PREFIX.length) : route.fileId;
    return `#/file/${encodeURIComponent(id)}`;
  }
  return '';
}

export function queryFromSearch(search: string): string {
  return (new URLSearchParams(search).get('s') ?? '').trim();
}

export function appUrlFrom(doc: { search: string; hash: string }): AppUrl {
  return { route: routeFromHash(doc.hash) ?? { name: 'home' }, query: queryFromSearch(doc.search) };
}

export function urlFor(url: AppUrl, base: { pathname: string; search: string }): string {
  const params = new URLSearchParams(base.search);
  if (url.query) params.set('s', url.query);
  else params.delete('s');
  const search = params.toString();
  return `${base.pathname}${search ? `?${search}` : ''}${hashForRoute(url.route)}`;
}
