/**
 * A file the app knows about — a small, storage-friendly subset of Dropbox's
 * `files.FileMetadata` (the shape inside a `files/search_v2` match and returned
 * by `files/get_metadata`):
 *
 *   Dropbox FileMetadata        ->  FileRef
 *   id            ("id:...")    ->  id      durable identity, survives renames
 *   name                        ->  name    last path component, pretty-cased
 *   path_display  (nullable)    ->  path?   display path, only when Dropbox has one
 *
 * Deliberately dropped until something needs them: rev, size, content_hash,
 * client_modified / server_modified, sharing_info, ... The file's contents are
 * never stored here either.
 */
export interface FileRef {
  /** Dropbox file id, e.g. `id:a4ayc_80_OEAAAAAAAAAXw`. Same id = same file. */
  id: string;
  /** Pretty file name — the last path component, e.g. `todo.txt`. Never contains a slash. */
  name: string;
  /** Display path from Dropbox's `path_display`, e.g. `/notes/todo.txt`. Optional: Dropbox leaves it null when the file is not mounted. */
  path?: string;
}
