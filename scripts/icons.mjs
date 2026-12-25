// Regenerates the PWA icons and favicon.ico with zero dependencies:
// a black tile, white frame, red bar, white rook silhouette.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

function png(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const INK = [10, 11, 13, 255];
const WHITE = [244, 242, 237, 255];
const RED = [250, 5, 17, 255];
const CLEAR = [0, 0, 0, 0];

function sample(x, y, size) {
  const m = size * 0.05;
  if (x < m || x > size - m || y < m || y > size - m) return CLEAR;
  const W = size - 2 * m;
  const u = (x - m) / W;
  const v = (y - m) / W;
  const border = 0.055;
  if (u < border || u > 1 - border || v < border || v > 1 - border) return WHITE;
  if (v >= 0.11 && v <= 0.17) return RED;

  // rook silhouette
  if (v >= 0.28 && v <= 0.36) {
    if ((u >= 0.30 && u < 0.375) || (u >= 0.455 && u <= 0.545) || (u > 0.625 && u <= 0.70)) return WHITE;
  }
  if (v > 0.36 && v <= 0.42 && u >= 0.30 && u <= 0.70) return WHITE;
  if (v > 0.42 && v <= 0.63 && u >= 0.36 && u <= 0.64) return WHITE;
  if (v > 0.63 && v <= 0.74 && u >= 0.275 && u <= 0.725) return WHITE;
  if (v > 0.74 && v <= 0.79 && u >= 0.32 && u <= 0.68) return RED;
  return INK;
}

function pixels(size) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const s = sample(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss, size);
          r += s[0]; g += s[1]; b += s[2]; a += s[3];
        }
      }
      const n = ss * ss;
      const i = (y * size + x) * 4;
      buf[i] = Math.round(r / n);
      buf[i + 1] = Math.round(g / n);
      buf[i + 2] = Math.round(b / n);
      buf[i + 3] = Math.round(a / n);
    }
  }
  return buf;
}

for (const size of [32, 180, 192, 512]) {
  const file = path.join(OUT, `icon-${size}.png`);
  fs.writeFileSync(file, png(size, size, pixels(size)));
  console.log(`wrote ${path.relative(ROOT, file)} (${size}x${size})`);
}

// favicon.ico at the site root: uncompressed 32-bit BMP entries, not
// PNG-in-ICO, so Safari-like browsers show the icon instead of a letter tile.
function bmpEntry(size) {
  const rgba = pixels(size);
  const hdr = Buffer.alloc(40);
  hdr.writeUInt32LE(40, 0);
  hdr.writeInt32LE(size, 4);
  hdr.writeInt32LE(size * 2, 8);
  hdr.writeUInt16LE(1, 12);
  hdr.writeUInt16LE(32, 14);
  hdr.writeUInt32LE(size * size * 4, 20);
  const xor = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    const sy = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const si = (sy * size + x) * 4;
      const di = (y * size + x) * 4;
      xor[di] = rgba[si + 2];
      xor[di + 1] = rgba[si + 1];
      xor[di + 2] = rgba[si];
      xor[di + 3] = rgba[si + 3];
    }
  }
  const and = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
  for (let y = 0; y < size; y++) {
    const sy = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const a = rgba[(sy * size + x) * 4 + 3];
      if (a < 128) and[y * Math.ceil(size / 32) * 4 + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return Buffer.concat([hdr, xor, and]);
}

const entries = [16, 32].map((s) => ({ size: s, data: bmpEntry(s) }));
const dir = Buffer.alloc(6 + 16 * entries.length);
dir.writeUInt16LE(0, 0);
dir.writeUInt16LE(1, 2);
dir.writeUInt16LE(entries.length, 4);
let offset = dir.length;
entries.forEach((entry, i) => {
  const base = 6 + i * 16;
  dir[base] = entry.size >= 256 ? 0 : entry.size;
  dir[base + 1] = entry.size >= 256 ? 0 : entry.size;
  dir[base + 2] = 0;
  dir[base + 3] = 0;
  dir.writeUInt16LE(1, base + 4);
  dir.writeUInt16LE(32, base + 6);
  dir.writeUInt32LE(entry.data.length, base + 8);
  dir.writeUInt32LE(offset, base + 12);
  offset += entry.data.length;
});
const ico = Buffer.concat([dir, ...entries.map((e) => e.data)]);
fs.writeFileSync(path.join(ROOT, 'public', 'favicon.ico'), ico);
console.log('wrote public/favicon.ico (16x16 + 32x32, 32bpp BMP)');
