// og.png (1200x630) üretir: bağımlılıksız PNG yazıcı. Kullanım: node scripts/make-og.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const W = 1200, H = 630;
const px = Buffer.alloc(W * H * 3);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const fill = (x0, y0, w, h, c) => {
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) px.set(c, (y * W + x) * 3);
};
const round = (x0, y0, w, h, r, c) => {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const dx = Math.max(x0 + r - x, 0, x - (x0 + w - 1 - r)), dy = Math.max(y0 + r - y, 0, y - (y0 + h - 1 - r));
    if (dx * dx + dy * dy <= r * r) px.set(c, (y * W + x) * 3);
  }
};
fill(0, 0, W, H, hex('#0f4c4a'));
// Üç raf çubuğu (marka işareti), ortada
const bars = [[0, 340, '#ff6a4d'], [1, 240, '#ffc53d'], [2, 140, '#7fd4c1']];
const bw = 130, gap = 40, total = 3 * bw + 2 * gap, left = (W - total) / 2, base = 520;
for (const [i, top, col] of bars) round(left + i * (bw + gap), top - 20 + 0, bw, base - top, 26, hex(col));

const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(new URL('../assets/img/og.png', import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('assets/img/og.png yazıldı');
