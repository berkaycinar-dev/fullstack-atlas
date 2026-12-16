// sw.js kabuk listesi gerçek dosyalarla eşleşiyor mu? Kullanım: node scripts/validate-sw.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const sw = readFileSync(join(root, 'sw.js'), 'utf8');

const m = sw.match(/const SHELL = \[([\s\S]*?)\];/);
if (!m) { console.error('sw.js: SHELL listesi bulunamadı'); process.exit(1); }
const shell = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
if (!/const VERSION = '[^']+';/.test(sw)) errors.push("sw.js: tek 'const VERSION' sabiti yok");
if ((sw.match(/VERSION\s*=/g) || []).length !== 1) errors.push('sw.js: VERSION birden çok yerde tanımlı');

// Hesap/senkron API'si önbelleğe alınmamalı ve sayfa geçişi gibi kabuğa çevrilmemeli.
if (!sw.includes("url.pathname.startsWith('/api/')")) errors.push('sw.js: /api istekleri service worker dışında bırakılmıyor');
if (!/\(assets\|content\|docs\|api\|_vercel\)/.test(sw)) errors.push('sw.js: isAppPath /api yolunu dışlamıyor');
if (shell.some((p) => p.startsWith('api/'))) errors.push('sw.js: SHELL listesinde api/ dosyası olmamalı');

const dup = shell.filter((p, i) => shell.indexOf(p) !== i);
for (const d of dup) errors.push(`SHELL'de tekrar: ${d}`);
for (const p of shell) if (p !== './' && !existsSync(join(root, p))) errors.push(`SHELL'de olan dosya yok: ${p}`);

// Kabukta olması gerekenler: js/css/font klasörleri, ikonlar, index, manifest
const need = ['index.html', 'manifest.webmanifest'];
for (const dir of ['assets/js', 'assets/css', 'assets/fonts']) for (const f of readdirSync(join(root, dir))) need.push(`${dir}/${f}`);
for (const f of readdirSync(join(root, 'assets/img'))) if (f !== 'og.png') need.push(`assets/img/${f}`);
for (const p of need) if (!shell.includes(p)) errors.push(`Kabukta eksik: ${p}`);

// manifest ikonları ve index.html bağlantıları
const manifest = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
for (const ic of manifest.icons || []) if (!existsSync(join(root, ic.src))) errors.push(`manifest ikonu yok: ${ic.src}`);
if (!existsSync(join(root, manifest.start_url === './' ? 'index.html' : manifest.start_url))) errors.push('manifest start_url çözülemiyor');
const html = readFileSync(join(root, 'index.html'), 'utf8');
for (const needle of ['rel="manifest"', 'rel="apple-touch-icon"', 'name="theme-color"']) if (!html.includes(needle)) errors.push(`index.html'de yok: ${needle}`);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`validate-sw: ${shell.length} kabuk dosyası tamam`);
