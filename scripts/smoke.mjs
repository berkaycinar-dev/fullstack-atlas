// Tarayıcı duman testi: siteyi yerel statik sunucuda headless Chrome ile açar, her rotanın DOM'unu ve konsol çıktısını denetler.
// Kullanım: node scripts/smoke.mjs   (Chrome: CHROME_PATH ya da yaygın yollar)
// Bağımlılık yok; yalnız Node yerleşikleri.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME_TIMEOUT_MS = 90000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

// stderr'de görülse de hata sayılmayan satırlar.
const HARMLESS = [/beforeinstallprompt/i];

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function decode(s) {
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

// ---------- Sunucu ----------
function startServer() {
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); res.end('bad request'); return; }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// ---------- Chrome ----------
function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env) return fs.existsSync(env) ? env : null;
  const candidates = [];
  if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      candidates.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      for (const n of names) candidates.push(path.join(dir, n));
    }
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium');
  }
  return candidates.find((c) => { try { return fs.statSync(c).isFile(); } catch { return false; } }) || null;
}

function runChrome(chrome, url) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-smoke-'));
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    '--virtual-time-budget=15000',
    '--enable-logging=stderr', '--v=0',
    '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`,
    '--dump-dom', url,
  ];
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let timedOut = false;
    let child;
    const cleanup = () => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* geçici dizin, önemsiz */ } };
    try {
      child = spawn(chrome, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { cleanup(); resolve({ out, err: String(e), code: -1, timedOut }); return; }
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, CHROME_TIMEOUT_MS);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); cleanup(); resolve({ out, err: err + String(e), code: -1, timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); cleanup(); resolve({ out, err, code, timedOut }); });
  });
}

// ---------- Rotalar ve beklentiler ----------
// view: <main data-view> değeri (dizi ise biri); h1: #pageTitle metninde aranan desen.
function buildRoutes() {
  const catalog = readJson('content/catalog.json');
  const cat = catalog.categories[0];
  const term = cat.terms[0];
  const first = readJson('content/paths.json').paths[0];
  return [
    { url: '/', view: ['home', 'intro'] },
    { url: '/#tanitim', view: 'intro', h1: /terim/i },
    { url: '/#ayarlar', view: 'settings', h1: /^Ayarlar$/ },
    { url: '/#gizlilik', view: 'privacy', h1: /^Gizlilik$/ },
    { url: '/#konular', view: 'topics', h1: /^Konular$/ },
    { url: `/#k-${cat.id}`, view: 'cat', h1: new RegExp(escapeRe(cat.title)) },
    { url: `/#t-${term.id}`, view: 'term', h1: new RegExp(escapeRe(term.term)) },
    { url: '/#kartlar', view: 'cards', h1: /^Kartlar/ },
    { url: '/#test', view: 'quiz', h1: /^Test$/ },
    { url: '/#mulakat', view: 'interview', h1: /^Mülakat$/ },
    { url: '/#arama', view: 'search', h1: /^Ara$/ },
    { url: '/#rotalar', view: 'paths', h1: /^Rotalar$/ },
    { url: `/#rota-${first.id}`, view: 'path', h1: new RegExp(escapeRe(first.title)) },
    { url: '/#yok-boyle-bir-sayfa', view: 'missing', h1: /rafta yok/i },
  ];
}
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function checkRoute(route, res) {
  const problems = [];
  if (res.timedOut) problems.push(`Chrome ${CHROME_TIMEOUT_MS / 1000} sn içinde bitmedi`);
  else if (res.code !== 0) problems.push(`Chrome çıkış kodu ${res.code}`);

  // Konsol: Uncaught ya da CONSOLE seviyesinde ERROR (zararsızlar hariç).
  for (const line of res.err.split(/\r?\n/)) {
    if (!line || HARMLESS.some((re) => re.test(line))) continue;
    if (/Uncaught/.test(line) || (line.includes('CONSOLE') && /\b(ERROR|FATAL)\b/.test(line.split('CONSOLE')[0]))) {
      problems.push(`konsol: ${line.trim().slice(0, 240)}`);
    }
  }

  const dom = res.out;
  if (!dom.trim()) { problems.push('DOM boş'); return problems; }
  // <noscript> metni ve gövde dışı kısımlar sayılmasın: yalnız <main> içi.
  const mainMatch = dom.match(/<main\b[^>]*>([\s\S]*?)<\/main>/);
  const mainHtml = mainMatch ? mainMatch[1] : dom;
  if (/Atlas açılıyor/.test(mainHtml)) problems.push('"Atlas açılıyor" yükleme metni hâlâ duruyor');
  if (/Atlas yüklenemedi/.test(dom)) problems.push('"Atlas yüklenemedi" görünüyor');

  const viewMatch = dom.match(/<main\b[^>]*\sdata-view="([^"]*)"/);
  const view = viewMatch ? viewMatch[1] : null;
  const wanted = [].concat(route.view);
  if (!wanted.includes(view)) problems.push(`beklenen görünüm ${wanted.join('|')}, bulunan ${view ?? 'yok'}`);
  if (route.h1) {
    const h1 = mainHtml.match(/<h1\b[^>]*id="pageTitle"[^>]*>([\s\S]*?)<\/h1>/);
    const text = h1 ? decode(h1[1]) : null;
    if (text === null) problems.push('#pageTitle başlığı yok');
    else if (!route.h1.test(text)) problems.push(`başlık ${route.h1} ile eşleşmedi: "${text.slice(0, 80)}"`);
  }
  return problems;
}

// ---------- Ana akış ----------
async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('HATA: Chrome bulunamadı. CHROME_PATH ortam değişkenini chrome/chromium çalıştırılabilirine ayarla (ör. /usr/bin/google-chrome).');
    process.exit(1);
  }
  const routes = buildRoutes();
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  console.log(`Chrome: ${chrome}\nSunucu: ${base}\n`);

  let failed = 0;
  try {
    for (const route of routes) {
      const res = await runChrome(chrome, base + route.url);
      const problems = checkRoute(route, res);
      if (problems.length) {
        failed++;
        console.log(`FAIL ${route.url}`);
        for (const p of problems) console.log(`     - ${p}`);
      } else {
        console.log(`ok   ${route.url}`);
      }
    }
  } finally {
    server.close();
    server.closeAllConnections?.();
  }
  console.log(`\n${routes.length - failed}/${routes.length} rota geçti.`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error('HATA:', e); process.exit(1); });
