import type { FullFile } from './types/file';
import { getItem, setItem } from './localstore';
import { cleanFileMetadata } from './recent-files';

export const MAX_LOADED_FILES = 20;

function cleanFullFile(entry: unknown): FullFile | undefined {
  if (typeof entry !== 'object' || entry == null) return undefined;
  const { meta, text } = entry as Record<string, unknown>;
  const cleanMeta = cleanFileMetadata(meta);
  if (!cleanMeta || typeof text !== 'string') return undefined;
  return { meta: cleanMeta, text };
}

function cleanLoadedFiles(raw: unknown): Record<string, FullFile> {
  const files: Record<string, FullFile> = {};
  if (typeof raw !== 'object' || raw == null || Array.isArray(raw)) return files;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const id = key.trim();
    const file = cleanFullFile(value);
    if (!id || !file || file.meta.id !== id) continue;
    files[id] = file;
  }
  return files;
}

export function pushLoadedFile(
  files: Readonly<Record<string, FullFile>>,
  file: FullFile,
  limit = MAX_LOADED_FILES,
): Record<string, FullFile> {
  const entry = cleanFullFile(file);
  if (!entry) return { ...files };
  const entries: [string, FullFile][] = [
    [entry.meta.id, entry],
    ...Object.entries(files).filter(([key]) => key !== entry.meta.id),
  ];
  return Object.fromEntries(entries.slice(0, limit));
}

export function loadLoadedFiles(): Record<string, FullFile> {
  return Object.fromEntries(Object.entries(cleanLoadedFiles(getItem('loadedFiles'))).slice(0, MAX_LOADED_FILES));
}

export function cachedFile(fileId: string): FullFile | undefined {
  return loadLoadedFiles()[fileId];
}

export function sameFileContents(a: FullFile, b: FullFile): boolean {
  return (
    a.meta.id === b.meta.id &&
    a.meta.name === b.meta.name &&
    a.meta.path === b.meta.path &&
    a.meta.modifiedAt === b.meta.modifiedAt &&
    a.text === b.text
  );
}

export function cacheLoadedFile(file: FullFile): Record<string, FullFile> {
  if (!cleanFullFile(file)) return loadLoadedFiles();
  const files = pushLoadedFile(loadLoadedFiles(), file);
  setItem('loadedFiles', files);
  return files;
}
