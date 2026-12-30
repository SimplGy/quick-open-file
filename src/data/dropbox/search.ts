/**
 * Dropbox file search — `files/search_v2` (metadata search), filename-only.
 * https://docs.dropboxapi.com/dropbox-api/api-reference/user-endpoints/files/search-v-2
 *
 * Request:  POST /2/files/search_v2  { query, options: { filename_only: true, max_results, file_extensions } }
 * Response: { matches: [{ metadata: { metadata: Metadata } }], has_more, cursor }
 *           Metadata is tagged `".tag": "file" | "folder" | "deleted"`; a file
 *           carries id, name, path_lower, path_display, client_modified, rev, size, ...
 *
 * `options.filename_only: true` is the filename-only switch — the API decides
 * what matches, and whatever file matches it returns are returned as `FileRef`s
 * as-is, `client_modified` (ISO 8601) converted to `modifiedAt` (epoch ms).
 * `options.file_extensions` narrows the search to the app's file types (Markdown
 * and plain text by default), so non-text files are never returned.
 * Every returned file is stamped with `lastUpdatedAt = Date.now()` because this
 * response *is* the server check. The caller also gets Dropbox's raw response
 * (`raw`) alongside the mapped files.
 */
import type { FileRef } from '../types/file';
import type { SearchFilesResult } from '../types/search';
import { normalizeExtensions } from '../../utils/format';
import { rpc } from './api';

/** How many matches one search asks Dropbox for (Dropbox accepts up to 1000). */
export const MAX_SEARCH_RESULTS = 10;

/** The file types a search looks in unless the caller says otherwise. */
export const DEFAULT_SEARCH_EXTENSIONS = ['md', 'txt'];

/** The bits of `files.FileMetadata` the app reads out of a search match. */
interface RawFileMetadata {
  '.tag'?: string;
  id?: string;
  name?: string;
  path_display?: string | null;
  client_modified?: string;
}

/**
 * Dropbox timestamps are ISO 8601 (`2026-01-01T00:00:00Z`); the app keeps
 * integer epoch milliseconds. Missing or unparseable values become `undefined`.
 */
function epochMs(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const ms = Date.parse(value);
  return Number.isInteger(ms) ? ms : undefined;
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
 * `extensions` restricts the search to those file types (DEFAULT_SEARCH_EXTENSIONS
 * — Markdown and plain text — unless given); an empty list searches every type.
 * They are normalized for Dropbox first, so `'.MD'` and `'md'` both mean `md`.
 *
 * An empty/whitespace-only query returns no files and no raw response (`null`)
 * without a network call. One page only for now: `search/continue_v2` paging
 * via `has_more`/`cursor` is a TODO.
 */
export async function searchFiles(
  query: string,
  extensions: readonly string[] = DEFAULT_SEARCH_EXTENSIONS,
): Promise<SearchFilesResult> {
  const trimmed = query.trim();
  if (!trimmed) return { files: [], raw: null };

  const fileExtensions = normalizeExtensions(extensions);
  const result = await rpc<RawSearchV2Result>('files/search_v2', {
    query: trimmed,
    options: {
      filename_only: true,
      max_results: MAX_SEARCH_RESULTS,
      ...(fileExtensions.length > 0 ? { file_extensions: fileExtensions } : {}),
    },
  });

  const checkedAt = Date.now();
  const files: FileRef[] = [];
  for (const match of result.matches ?? []) {
    const metadata = match.metadata?.metadata;
    if (metadata?.['.tag'] !== 'file') continue;
    const id = typeof metadata.id === 'string' ? metadata.id : '';
    const name = typeof metadata.name === 'string' ? metadata.name : '';
    if (!id || !name) continue;
    const file: FileRef = { id, name, lastUpdatedAt: checkedAt };
    const path = typeof metadata.path_display === 'string' && metadata.path_display.trim() ? metadata.path_display : undefined;
    if (path) file.path = path;
    const modifiedAt = epochMs(metadata.client_modified);
    if (modifiedAt !== undefined) file.modifiedAt = modifiedAt;
    files.push(file);
  }
  return { files, raw: result };
}
