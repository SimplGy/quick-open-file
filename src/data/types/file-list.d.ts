import type { FileMetadata } from './file';

export interface FileListOptions {
  /** Results for the active search; `null` when there is no search (no search-results section at all). */
  search: readonly FileMetadata[] | null;
  /** Recently opened files, newest first. Shown even while searching, minus any file already in the results. */
  recent: readonly FileMetadata[];
  /** Show the first-run intro when there is nothing to list (no recent files and no searches yet). */
  intro: boolean;
  /** Called with the file the user tapped. */
  onPick: (file: FileMetadata) => void;
  /** Called with a recent file the user removed in edit mode (drop it from the list). */
  onRemove: (file: FileMetadata) => void;
}
