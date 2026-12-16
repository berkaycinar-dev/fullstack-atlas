// Güvenli giriş akışı: kayıt, giriş, korumalı sayfa, çıkış.
// Çalıştırma: node server.mjs  (http://localhost:3000; canlıda mutlaka HTTPS arkasında)
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { hashPassword, verifyPassword, createSessions, createLimiter } from './auth.mjs';

const COOKIE = 'oturum';
const FLAGS = 'Path=/; HttpOnly; Secure; SameSite=Lax';
const MAX_BODY = 4 * 1024;
const TAKEN = { error: 'Bu kullanıcı adı alınmış' };

function reply(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(data === undefined ? undefined : JSON.stringify(data));
}

async function readCredentials(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) return null;
  try {
    const { username, password } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof username !== 'string' || typeof password !== 'string') return null;
    return { username: username.trim().toLowerCase(), password };
  } catch {
    return null;
  }
}

function cookieToken(req) {
  const found = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.cookie || '');
  return found ? found[1] : null;
}

/** Başka bir siteden gelen durum değiştiren istek reddedilir (SameSite'a ek savunma). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // tarayıcı dışı istemciler Origin göndermez
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export function createServer({ sessions = createSessions(), limiter = createLimiter() } = {}) {
  const users = new Map(); // kullanıcı adı -> parola özeti
  // Olmayan kullanıcıda da aynı maliyette doğrulama yapılır; süre farkı hesap varlığını ele vermesin.
  const dummy = hashPassword('kimsenin-parolasi-degil');

  async function handle(req, res) {
    const route = `${req.method} ${req.url.split('?')[0]}`;

    if (route === 'GET /ben') {
      const user = sessions.user(cookieToken(req));
      return user ? reply(res, 200, { username: user }) : reply(res, 401, { error: 'Giriş gerekli' });
    }
    if (!['POST /kayit', 'POST /giris', 'POST /cikis'].includes(route)) return reply(res, 404, { error: 'Yol bulunamadı' });
    if (!sameOrigin(req)) return reply(res, 403, { error: 'İstek başka bir kaynaktan geldi' });

    if (route === 'POST /cikis') {
      sessions.destroy(cookieToken(req));
      res.writeHead(204, { 'Set-Cookie': `${COOKIE}=; ${FLAGS}; Max-Age=0` });
      return res.end();
    }

    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return reply(res, 415, { error: 'JSON gönder' });
    const input = await readCredentials(req);
    if (!input) return reply(res, 400, { error: 'username ve password gerekli' });
    const { username, password } = input;

    if (route === 'POST /kayit') {
      if (!/^[a-z0-9_]{3,30}$/.test(username)) return reply(res, 400, { error: 'Kullanıcı adı 3-30 karakter: harf, rakam, alt çizgi' });
      if (password.length < 8 || password.length > 128) return reply(res, 400, { error: 'Parola 8-128 karakter olmalı' });
      if (users.has(username)) return reply(res, 409, TAKEN);
      const hash = await hashPassword(password);
      // Özet hesaplanırken aynı ad alınmış olabilir.
      if (users.has(username)) return reply(res, 409, TAKEN);
      users.set(username, hash);
      return reply(res, 201, { username });
    }

    // Sınır, doğrulamadan önce sayılır: aynı anda gönderilen denemeler de sınıra takılır.
    const key = `${req.socket.remoteAddress}|${username}`;
    const wait = limiter.hit(key);
    if (wait) return reply(res, 429, { error: 'Çok fazla deneme, biraz bekle' }, { 'Retry-After': String(wait) });

    const stored = users.get(username);
    const ok = await verifyPassword(password, stored ?? await dummy);
    if (!stored || !ok) return reply(res, 401, { error: 'Kullanıcı adı ya da parola hatalı' });

    limiter.clear(key);
    sessions.destroy(cookieToken(req)); // girişte her zaman yeni oturum kimliği (session fixation)
    return reply(res, 200, { username }, { 'Set-Cookie': `${COOKIE}=${sessions.create(username)}; ${FLAGS}; Max-Age=1800` });
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error(err);
      reply(res, 500, { error: 'Sunucu hatası' });
    });
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  createServer().listen(3000, () => console.log('http://localhost:3000'));
}
