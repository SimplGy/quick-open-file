import type { FileMetadata } from './types/file';
import { errorMessage } from '../utils/error';
import { searchFiles } from './dropbox/search';
import { loadSettings } from './settings';

let cache: { query: string; files: FileMetadata[] } | undefined;
let inFlight: string | undefined;

export function cachedResults(query: string): FileMetadata[] | undefined {
  return cache?.query === query ? cache.files : undefined;
}

export async function loadSearch(query: string): Promise<void> {
  if (inFlight === query) return;
  inFlight = query;
  try {
    // The extensions option decides which file types the search looks in.
    const { files, raw } = await searchFiles(query, loadSettings().searchExtensions);
    console.log(`search "${query}": ${files.length} file(s)`, files);
    console.log(`search "${query}": Dropbox raw response`, raw);
    cache = { query, files };
  } catch (error) {
    console.error(`search "${query}" failed:`, errorMessage(error));
  } finally {
    if (inFlight === query) inFlight = undefined;
  }
}
