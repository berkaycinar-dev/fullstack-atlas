// Yerel geliştirme sunucusu: Vercel'deki davranışı taklit eder (bağımlılık yok).
// Sıra: gerçek dosya > vercel.json "rewrites" (uygulama yolları index.html'e) > 404.html (durum 404).
// "trailingSlash": false ise /konular/ -> /konular yönlendirilir.
// Kullanım: node scripts/serve.mjs [port]   (varsayılan 8000; sonra http://localhost:8000)
// Hesap API'siyle: node scripts/serve.mjs 8000 --api  (önce npm install; ortam değişkenleri docs/hesap-kurulum.md'de).
// --api yoksa /api/* Vercel'deki gibi fonksiyon olarak çalışmaz, 404 döner; arayüz hesap bölümünü gizler.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
};

/** vercel.json kaynak desenini (yalnız "/(a|b)" ve "/:ad" biçimleri) düzenli ifadeye çevirir. */
export function sourceToRegExp(source) {
  if (/[*+?{}\\]/.test(source)) throw new Error(`vercel.json: desteklenmeyen desen ${source}`);
  return new RegExp('^' + source.replace(/\./g, '\\.').replace(/:[A-Za-z_]\w*/g, '([^/]+)') + '$');
}

export function loadConfig(root = ROOT) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  return {
    trailingSlash: cfg.trailingSlash,
    rewrites: (cfg.rewrites || []).map((r) => ({ re: sourceToRegExp(r.source), destination: r.destination })),
  };
}

function fileFor(root, pathname) {
  const file = path.normalize(path.join(root, pathname));
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  try { return fs.statSync(file).isFile() ? file : null; } catch { return null; }
}

/** Node isteğini Web Request'e çevirip API işleyicisine verir, yanıtı geri yazar (Set-Cookie satırları ayrı kalır). */
async function serveApi(api, req, res) {
  try {
    const host = req.headers.host || 'localhost';
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const request = new Request(`http://${host}${req.url}`, {
      method: req.method,
      headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'),
      ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
    });
    const response = await api(request);
    const headers = {};
    response.headers.forEach((v, k) => { if (k !== 'set-cookie') headers[k] = v; });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies;
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`api error: ${e.message}`);
  }
}

/** api: (Request) => Response; verilirse /api/* ona gider (Vercel Functions gibi). */
export function startServer({ root = ROOT, port = 0, host = '127.0.0.1', api = null } = {}) {
  const cfg = loadConfig(root);
  const server = http.createServer((req, res) => {
    let url;
    let pathname;
    try { url = new URL(req.url, 'http://x'); pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400); res.end('bad request'); return; }
    if (api && pathname.startsWith('/api/')) { serveApi(api, req, res); return; }
    if (cfg.trailingSlash === false && pathname.length > 1 && pathname.endsWith('/')) {
      res.writeHead(308, { Location: url.pathname.replace(/\/+$/, '') + url.search });
      res.end();
      return;
    }
    let status = 200;
    let file = pathname === '/' ? fileFor(root, '/index.html') : fileFor(root, pathname);
    if (!file) {
      const hit = cfg.rewrites.find((r) => r.re.test(pathname));
      if (hit) file = fileFor(root, hit.destination);
    }
    if (!file) { status = 404; file = fileFor(root, '/404.html'); }
    if (!file) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('not found'); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(500); res.end('read error'); return; }
      const headers = { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' };
      if (path.basename(file) === 'sw.js') headers['Service-Worker-Allowed'] = '/';
      res.writeHead(status, headers);
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.argv[2]) || 8000;
  const withApi = process.argv.includes('--api');
  const api = withApi ? (await import('../api/_lib/vercel.js')).handle : null;
  startServer({ port, host: 'localhost', api }).then(() => {
    console.log(`Fullstack Atlas: http://localhost:${port}${withApi ? '  (+ /api)' : ''}  (durdurmak için Ctrl+C)`);
  }, (e) => { console.error('HATA:', e.message); process.exit(1); });
}
