// PWA ikonlarını üretir (bağımlılıksız PNG yazıcı): raf işareti (3 çubuk), og.png ile aynı renkler.
// Kullanım: node scripts/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const PINE = hex('#0f4c4a');
// favicon ile aynı 28x28 koordinatları: x, y, genişlik, yükseklik, renk
const BARS = [[4, 13, 5.5, 11, '#ff6a4d'], [11.25, 9, 5.5, 15, '#ffc53d'], [18.5, 5, 5.5, 19, '#7fd4c1']].map(([x, y, w, h, c]) => ({ x, y, w, h, c: hex(c) }));

const inRound = (px, py, x, y, w, h, r) => {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const dx = Math.max(x + r - px, 0, px - (x + w - r)), dy = Math.max(y + r - py, 0, py - (y + h - r));
  return dx * dx + dy * dy <= r * r;
};

// opts.round: zemin köşesi (28 birimde; 0 = tam kaplar), opts.scale: işaret ölçeği
function render(size, { round, scale }) {
  const SS = 3, buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = ((px + (sx + 0.5) / SS) / size) * 28, Y = ((py + (sy + 0.5) / SS) / size) * 28;
      if (round && !inRound(X, Y, 0, 0, 28, 28, round)) continue;
      let c = PINE;
      const u = (X - 14) / scale + 14, v = (Y - 14) / scale + 14.5;
      for (const bar of BARS) if (inRound(u, v, bar.x, bar.y, bar.w, bar.h, 1.5)) { c = bar.c; break; }
      r += c[0]; g += c[1]; b += c[2]; a++;
    }
    const n = SS * SS, i = (py * size + px) * 4;
    if (a) { buf[i] = Math.round(r / a); buf[i + 1] = Math.round(g / a); buf[i + 2] = Math.round(b / a); }
    buf[i + 3] = Math.round((a / n) * 255);
  }
  return buf;
}

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const OUT = [
  ['icon-192.png', 192, { round: 6, scale: 1 }],
  ['icon-512.png', 512, { round: 6, scale: 1 }],
  ['icon-maskable-512.png', 512, { round: 0, scale: 0.7 }], // güvenli alan: işaret ortadaki %70'te
  ['apple-touch-icon.png', 180, { round: 0, scale: 0.85 }], // iOS köşeyi kendisi yuvarlar
];
for (const [name, size, o] of OUT) {
  writeFileSync(new URL(`../assets/img/${name}`, import.meta.url), png(size, render(size, o)));
  console.log(`assets/img/${name} yazıldı`);
}
