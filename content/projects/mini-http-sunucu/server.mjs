// Küçük HTTP sunucusu: yönlendirme, durum kodları, ETag ve çerez. Bağımlılık yok.
// Çalıştırma: node server.mjs  (sonra http://localhost:3000)
import http from 'node:http';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const PAGE = '<!doctype html><html lang="tr"><meta charset="utf-8"><title>Atlas</title><h1>Merhaba</h1></html>';

function send(req, res, status, headers, body = '') {
  res.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...headers });
  // HEAD isteği aynı başlıkları alır ama gövde almaz.
  res.end(req.method === 'HEAD' ? undefined : body);
}

const etagOf = (body) => `"${createHash('sha256').update(body).digest('base64url').slice(0, 16)}"`;

/** If-None-Match birden çok etiket ya da * taşıyabilir; zayıf (W/) ön eki karşılaştırmada yok sayılır. */
function matches(header, etag) {
  if (!header) return false;
  return header.split(',').map((x) => x.trim().replace(/^W\//, '')).some((x) => x === etag || x === '*');
}

/** Gövdeyi ETag ile gönderir; istemcideki kopya güncelse gövdesiz 304 döner. */
function cacheable(req, res, type, body) {
  const headers = { 'Content-Type': type, ETag: etagOf(body), 'Cache-Control': 'no-cache' };
  if (matches(req.headers['if-none-match'], headers.ETag)) {
    res.writeHead(304, { ETag: headers.ETag, 'Cache-Control': headers['Cache-Control'] });
    res.end();
    return;
  }
  send(req, res, 200, headers, body);
}

const routes = {
  '/': (req, res) => cacheable(req, res, 'text/html; charset=utf-8', PAGE),
  '/api/durum': (req, res) => send(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify({ durum: 'iyi' })),
  '/eski': (req, res) => send(req, res, 308, { Location: '/' }),
  '/ziyaret': (req, res) => {
    const found = /(?:^|;\s*)ziyaret=(\d{1,6})(?:;|$)/.exec(req.headers.cookie || '');
    const count = (found ? Number(found[1]) : 0) + 1;
    send(req, res, 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': `ziyaret=${count}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax`,
    }, JSON.stringify({ ziyaret: count }));
  },
};

export function createServer() {
  return http.createServer((req, res) => {
    // Sorgu dizesi yol eşleşmesine girmez.
    const path = req.url.split('?')[0];
    // hasOwn: "/constructor" gibi yollar nesnenin kalıtılan alanlarıyla eşleşmesin.
    if (!Object.hasOwn(routes, path)) {
      send(req, res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bulunamadı');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(req, res, 405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' }, 'Bu metoda izin yok');
      return;
    }
    routes[path](req, res);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  createServer().listen(3000, () => console.log('http://localhost:3000'));
}
