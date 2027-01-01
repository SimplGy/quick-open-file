import type { FileMetadata, FullFile } from '../data/types/file';

const JOINER_CODE_POINT = 8205;
const JOINER_CHAR = String.fromCodePoint(JOINER_CODE_POINT);
const EMOJI_SCAN_CHARS = 24;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function firstEmoji(text: string, scanChars = EMOJI_SCAN_CHARS): string | undefined {
  const window = Array.from(graphemes.segment(text), (part) => part.segment).slice(0, scanChars).join('');
  return extractEmoji(window);
}

export function emojiFor(file: FileMetadata, cached: Readonly<Record<string, FullFile>>): string | undefined {
  const fullFile = cached[file.id];
  return fullFile == null ? undefined : firstEmoji(fullFile.text);
}

function extractEmoji(text: string): string | undefined {
  const chars = Array.from(text);
  const found: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (found.length > 0 && isEmoji(char) && chars[i - 1] !== JOINER_CHAR) continue;
    if (isEmoji(char) || char === JOINER_CHAR) found.push(char);
  }
  return found.length > 0 ? found.join('') : undefined;
}

function isEmoji(str: string): boolean {
  const trimmed = str.trim();
  if (trimmed.length === 0) return false;
  const points = Array.from(trimmed, (char) => char.codePointAt(0) ?? 0);
  if (points.length === 1 && points[0] === JOINER_CODE_POINT) return false;
  return points.every(isCodePointEmojiRelated);
}

function isCodePointEmojiRelated(point: number): boolean {
  return point >= 8500 || point === JOINER_CODE_POINT;
}
