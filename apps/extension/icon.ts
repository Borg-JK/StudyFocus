/** Writes the extension icons as PNGs from a 16×16 pixel design (no binary assets in git). */
import { deflateSync } from 'node:zlib';

// A small sprout in a pot on a warm paper background.
const DESIGN = [
  '................',
  '.......gg.......',
  '......gGGg......',
  '...gg.gGGg......',
  '..gGGgg.g...gg..',
  '..gGGGGgg.ggGGg.',
  '...gGGg.g.gGGGg.',
  '....gg..g.gGGg..',
  '........ggg.gg..',
  '........g.......',
  '....pppppppp....',
  '....PPPPPPPP....',
  '.....pppppp.....',
  '.....pppppp.....',
  '......pppp......',
  '................',
];

const PALETTE: Record<string, [number, number, number, number]> = {
  '.': [0, 0, 0, 0],
  g: [61, 107, 69, 255],
  G: [121, 168, 98, 255],
  p: [176, 98, 63, 255],
  P: [214, 140, 96, 255],
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function iconPng(size: number): Buffer {
  const scale = size / 16;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const ch = DESIGN[Math.floor(y / scale)]![Math.floor(x / scale)]!;
      const [r, g, b, a] = PALETTE[ch] ?? PALETTE['.']!;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
