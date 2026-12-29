import type { FileRef } from './file';

/** What `searchFiles()` returns: the app's files plus Dropbox's untouched response. */
export interface SearchFilesResult {
  /** The file matches mapped to the app's `FileRef` (folders/deleted skipped, `lastUpdatedAt` stamped). */
  files: FileRef[];
  /** Dropbox's raw `files/search_v2` JSON response, exactly as returned; `null` when no request was made. */
  raw: unknown;
}
