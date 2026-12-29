#!/usr/bin/env node
// Generate the home-screen / favicon icons in src/public/icons from
// assets/quick-doc.png (1254x1254 master). Zero deps: a minimal PNG
// decoder/resampler/encoder on Node's zlib, so it runs anywhere the build runs.
//
// Usage: npm run icons
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'assets/quick-doc.png');
const outDir = join(root, 'src/public/icons');

// Chrome needs 192 + 512 for installability; iOS reads the 180 apple-touch-icon;
// the maskable icon keeps the artwork inside the 80% safe zone so Android's
// circle/squircle crop never cuts into it.
const targets = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'icon-maskable-512.png', size: 512, safeZone: true },
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'favicon-32.png', size: 32 },
];

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let pos = 8; pos < buffer.length; ) {
    const length = buffer.readUInt32BE(pos);
    const type = buffer.toString('latin1', pos + 4, pos + 8);
    const data = buffer.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit non-interlaced PNGs are supported');
      channels = CHANNELS[data[9]];
      if (!channels) throw new Error(`unsupported PNG color type ${data[9]}`);
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const offset = y * (stride + 1);
    const filter = raw[offset];
    const line = raw.subarray(offset + 1, offset + 1 + stride);
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? pixels.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let value = line[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) value += paeth(a, b, c);
      else if (filter !== 0) throw new Error(`bad PNG filter ${filter}`);
      out[x] = value & 0xff;
    }
  }

  return { width, height, channels, pixels };
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

// Fraction of each destination pixel covered by each source pixel.
function coverage(srcLen, dstLen) {
  const scale = srcLen / dstLen;
  const spans = [];
  for (let d = 0; d < dstLen; d++) {
    const start = d * scale;
    const end = start + scale;
    const taps = [];
    let total = 0;
    for (let s = Math.floor(start); s < Math.min(srcLen, Math.ceil(end)); s++) {
      const weight = Math.min(end, s + 1) - Math.max(start, s);
      if (weight <= 0) continue;
      taps.push([s, weight]);
      total += weight;
    }
    spans.push(taps.map(([s, weight]) => [s, weight / total]));
  }
  return spans;
}

// Area-average downscale to opaque RGB (alpha, if any, is dropped).
export function resample(image, dstWidth, dstHeight) {
  const { width, height, channels, pixels } = image;
  const xSpans = coverage(width, dstWidth);
  const ySpans = coverage(height, dstHeight);
  const horizontal = new Float64Array(dstWidth * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < dstWidth; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [sx, weight] of xSpans[x]) {
        const index = (y * width + sx) * channels;
        const gray = channels < 3;
        r += pixels[index] * weight;
        g += (gray ? pixels[index] : pixels[index + 1]) * weight;
        b += (gray ? pixels[index] : pixels[index + 2]) * weight;
      }
      const out = (y * dstWidth + x) * 3;
      horizontal[out] = r;
      horizontal[out + 1] = g;
      horizontal[out + 2] = b;
    }
  }

  const rgb = Buffer.alloc(dstWidth * dstHeight * 3);
  for (let y = 0; y < dstHeight; y++) {
    for (let x = 0; x < dstWidth; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [sy, weight] of ySpans[y]) {
        const index = (sy * dstWidth + x) * 3;
        r += horizontal[index] * weight;
        g += horizontal[index + 1] * weight;
        b += horizontal[index + 2] * weight;
      }
      const out = (y * dstWidth + x) * 3;
      rgb[out] = Math.round(r);
      rgb[out + 1] = Math.round(g);
      rgb[out + 2] = Math.round(b);
    }
  }
  return { width: dstWidth, height: dstHeight, channels: 3, pixels: rgb };
}

// Shrink the artwork into the maskable safe zone (the inner 80% of the canvas)
// and fill the border by extending the outer pixels, which continues the
// background gradient outward instead of leaving a seam.
export function toSafeZone(master, size) {
  const inner = Math.round(size * 0.8);
  const small = resample(master, inner, inner);
  const offset = Math.floor((size - inner) / 2);
  const pixels = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) {
    const sy = Math.min(inner - 1, Math.max(0, y - offset));
    for (let x = 0; x < size; x++) {
      const sx = Math.min(inner - 1, Math.max(0, x - offset));
      const from = (sy * inner + sx) * 3;
      const to = (y * size + x) * 3;
      pixels[to] = small.pixels[from];
      pixels[to + 1] = small.pixels[from + 1];
      pixels[to + 2] = small.pixels[from + 2];
    }
  }
  return { width: size, height: size, channels: 3, pixels };
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function encodePng({ width, height, pixels }) {
  const chunk = (type, data) => {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(data.length, 0);
    header.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([header.subarray(4, 8), data])), 0);
    return Buffer.concat([header, data, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB

  // One filter byte (0 = none) per scanline.
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);

  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function main() {
  const master = decodePng(readFileSync(source));
  mkdirSync(outDir, { recursive: true });
  for (const { file, size, safeZone } of targets) {
    const png = encodePng(safeZone ? toSafeZone(master, size) : resample(master, size, size));
    writeFileSync(join(outDir, file), png);
    console.log(`wrote src/public/icons/${file} (${size}x${size}, ${(png.length / 1024).toFixed(1)} kB)`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
