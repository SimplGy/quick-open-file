import type { FileMetadata } from '../types/file';

export interface RawFileMetadata {
  '.tag'?: string;
  id?: string;
  name?: string;
  path_display?: string | null;
  client_modified?: string;
}

function epochMs(value: unknown): number | undefined {
  if (typeof value !== 'string') return undefined;
  const ms = Date.parse(value);
  return Number.isInteger(ms) ? ms : undefined;
}

export function fileMetadataFrom(raw: unknown, checkedAt: number): FileMetadata | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const metadata = raw as RawFileMetadata;
  const id = typeof metadata.id === 'string' ? metadata.id : '';
  const name = typeof metadata.name === 'string' ? metadata.name : '';
  if (!id || !name) return undefined;
  const file: FileMetadata = { id, name, lastUpdatedAt: checkedAt };
  const path = typeof metadata.path_display === 'string' && metadata.path_display.trim() ? metadata.path_display : undefined;
  if (path) file.path = path;
  const modifiedAt = epochMs(metadata.client_modified);
  if (modifiedAt !== undefined) file.modifiedAt = modifiedAt;
  return file;
}

export function fileMetadataFromHeader(header: string | null, checkedAt: number): FileMetadata | undefined {
  if (!header) return undefined;
  try {
    return fileMetadataFrom(JSON.parse(header), checkedAt);
  } catch {
    return undefined;
  }
}
