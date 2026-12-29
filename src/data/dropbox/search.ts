/**
 * Dropbox file search — `files/search_v2` (metadata search), filename-only.
 * https://docs.dropboxapi.com/dropbox-api/api-reference/user-endpoints/files/search-v-2
 *
 * Request:  POST /2/files/search_v2  { query, options: { filename_only: true, max_results } }
 * Response: { matches: [{ metadata: { metadata: Metadata } }], has_more, cursor }
 *           Metadata is tagged `".tag": "file" | "folder" | "deleted"`; a file
 *           carries id, name, path_lower, path_display, rev, size, ...
 *
 * `options.filename_only: true` is the filename-only switch — the API decides
 * what matches, and whatever file matches it returns are returned as `FileRef`s
 * as-is. Every returned file is stamped with `lastUpdatedAt = Date.now()`
 * because this response *is* the server check. The caller also gets Dropbox's
 * raw response (`raw`) alongside the mapped files.
 */
import type { FileRef } from '../types/file';
import type { SearchFilesResult } from '../types/search';
import { rpc } from './api';

/** How many matches one search asks Dropbox for (Dropbox accepts up to 1000). */
export const MAX_SEARCH_RESULTS = 10;

/** The bits of `files.FileMetadata` the app reads out of a search match. */
interface RawFileMetadata {
  '.tag'?: string;
  id?: string;
  name?: string;
  path_display?: string | null;
}

interface RawSearchV2Result {
  matches?: { metadata?: { metadata?: RawFileMetadata } }[];
  has_more?: boolean;
  cursor?: string | null;
}

/**
 * Search Dropbox for files whose name matches `query`, returning both the
 * matches mapped to `FileRef`s and Dropbox's raw response.
 *
 * An empty/whitespace-only query returns no files and no raw response (`null`)
 * without a network call. One page only for now: `search/continue_v2` paging
 * via `has_more`/`cursor` is a TODO.
 */
export async function searchFiles(query: string): Promise<SearchFilesResult> {
  const trimmed = query.trim();
  if (!trimmed) return { files: [], raw: null };

  const result = await rpc<RawSearchV2Result>('files/search_v2', {
    query: trimmed,
    options: { filename_only: true, max_results: MAX_SEARCH_RESULTS },
  });

  const checkedAt = Date.now();
  const files: FileRef[] = [];
  for (const match of result.matches ?? []) {
    const metadata = match.metadata?.metadata;
    if (metadata?.['.tag'] !== 'file') continue;
    const id = typeof metadata.id === 'string' ? metadata.id : '';
    const name = typeof metadata.name === 'string' ? metadata.name : '';
    if (!id || !name) continue;
    const path = typeof metadata.path_display === 'string' && metadata.path_display.trim() ? metadata.path_display : undefined;
    files.push(path ? { id, name, path, lastUpdatedAt: checkedAt } : { id, name, lastUpdatedAt: checkedAt });
  }
  return { files, raw: result };
}
