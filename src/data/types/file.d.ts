/**
 * A file the app knows about — a small, storage-friendly subset of Dropbox's
 * `files.FileMetadata` (the shape inside a `files/search_v2` match and returned
 * by `files/get_metadata`):
 *
 *   Dropbox FileMetadata            ->  FileRef
 *   id            ("id:...")        ->  id             durable identity, survives renames
 *   name                            ->  name           last path component, pretty-cased
 *   path_display  (nullable)        ->  path?          display path, only when Dropbox has one
 *   client_modified (ISO 8601)      ->  modifiedAt?    when the file's contents last changed
 *   (app-generated)                 ->  lastUpdatedAt  when Dropbox last confirmed this file
 *
 * `client_modified` is used for display, not `server_modified`: both are bumped
 * when the contents change, but `server_modified` also moves on server-side
 * metadata changes (a move or rename), while `client_modified` is the time the
 * user's edit is stamped with.
 *
 * Deliberately dropped until something needs them: rev, size, content_hash,
 * server_modified, sharing_info, ... The file's contents are never stored here either.
 */
export interface FileMetadata {
  /** Dropbox file id, e.g. `id:a4ayc_80_OEAAAAAAAAAXw`. Same id = same file. */
  id: string;
  /** Pretty file name — the last path component, e.g. `todo.txt`. Never contains a slash. */
  name: string;
  /** Display path from Dropbox's `path_display`, e.g. `/notes/todo.txt`. Optional: Dropbox leaves it null when the file is not mounted. */
  path?: string;
  /**
   * When the file's contents were last modified, from Dropbox's `client_modified`:
   * integer milliseconds since the Unix epoch, e.g. `1767225600000`. Optional —
   * absent when Dropbox sent no usable timestamp and on entries stored before
   * this field existed.
   */
  modifiedAt?: number;
  /**
   * When this file was last checked with the Dropbox server: integer milliseconds
   * since the Unix epoch (`Date.now()`), e.g. `1767225600000`. Not a Dropbox
   * field — the app stamps it whenever it re-reads the file's metadata. Planned
   * use: if it is too old, fetch the file from Dropbox again before trusting it.
   * `0` means "never checked".
   */
  lastUpdatedAt: number;
}

export interface FullFile {
  meta: FileMetadata;
  text: string;
}

