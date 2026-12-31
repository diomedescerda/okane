// Writes the app icons from the seal bitmap (src/lib/seal.ts) as PNGs with
// exact, unsmoothed pixels. Run: node scripts/generate-pixel-icons.ts
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

import { SEAL_COLORS, SEAL_SIZE, sealPixels } from "../src/lib/seal.ts";

const pub = join(dirname(dirname(fileURLToPath(import.meta.url))), "public");

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size: number, pixel: (x: number, y: number) => [number, number, number, number]): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const [r, g, b, a] = pixel(x, y);
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const grid = new Map(sealPixels().map(([x, y, c]) => [`${x},${y}`, rgb(SEAL_COLORS[c])]));
const field = rgb(SEAL_COLORS.red);

/**
 * Seal scaled by the largest whole factor that fits `fill` of the canvas,
 * centered on a red field (home-screen icons are full-bleed; the OS rounds
 * the corners). Transparent background for the favicon.
 */
function icon(size: number, fill: number, transparent = false): Buffer {
  const scale = Math.max(1, Math.floor((size * fill) / SEAL_SIZE));
  const offset = Math.floor((size - SEAL_SIZE * scale) / 2);
  return png(size, (x, y) => {
    const gx = Math.floor((x - offset) / scale);
    const gy = Math.floor((y - offset) / scale);
    const inside = x >= offset && y >= offset && gx < SEAL_SIZE && gy < SEAL_SIZE;
    const c = inside ? grid.get(`${gx},${gy}`) : undefined;
    if (c) return [...c, 255];
    if (transparent) return [0, 0, 0, 0];
    return [...field, 255];
  });
}

const outputs: Record<string, Buffer> = {
  "favicon-66.png": icon(66, 1, true),
  "apple-touch-icon.png": icon(180, 0.92),
  "icons/seal-192.png": icon(192, 0.9),
  "icons/seal-512.png": icon(512, 0.9),
  // Maskable: keep the seal inside the 80% safe zone.
  "icons/seal-maskable-512.png": icon(512, 0.75),
};
for (const [file, data] of Object.entries(outputs)) {
  writeFileSync(join(pub, file), data);
  console.log(`wrote public/${file} (${data.length} bytes)`);
}
