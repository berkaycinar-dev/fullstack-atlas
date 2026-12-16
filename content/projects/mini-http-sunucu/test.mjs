// Kabul testleri. server.mjs ile aynı klasörde: node --test test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from './server.mjs';

let server;
let base;
before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const get = (path, options = {}) => fetch(base + path, { redirect: 'manual', ...options });

test('ana sayfa 200 ve HTML döner', async () => {
  const res = await get('/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^text\/html/);
  assert.match(await res.text(), /<h1>/);
});

test('API yolu JSON döner, sorgu dizesi yolu bozmaz', async () => {
  const res = await get('/api/durum?x=1');
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.deepEqual(await res.json(), { durum: 'iyi' });
});

test('bilinmeyen yol 404 döner', async () => {
  assert.equal((await get('/yok')).status, 404);
  assert.equal((await get('/constructor')).status, 404);
});

test('izin verilmeyen metod 405 ve Allow başlığı döner', async () => {
  const res = await get('/', { method: 'DELETE' });
  assert.equal(res.status, 405);
  assert.match(res.headers.get('allow'), /GET/);
});

test('HEAD aynı durumu gövdesiz döner', async () => {
  const res = await get('/', { method: 'HEAD' });
  assert.equal(res.status, 200);
  assert.ok(Number(res.headers.get('content-length')) > 0);
  assert.equal(await res.text(), '');
});

test('eski adres kalıcı olarak yönlendirilir', async () => {
  const res = await get('/eski');
  assert.ok([301, 308].includes(res.status), `durum ${res.status}`);
  assert.equal(res.headers.get('location'), '/');
});

test('ETag eşleşince 304 ve boş gövde döner', async () => {
  const first = await get('/');
  const etag = first.headers.get('etag');
  assert.ok(etag, 'ETag başlığı yok');
  const second = await get('/', { headers: { 'If-None-Match': etag } });
  assert.equal(second.status, 304);
  assert.equal(await second.text(), '');
  const third = await get('/', { headers: { 'If-None-Match': '"baska"' } });
  assert.equal(third.status, 200);
});

test('ziyaret çerezi sayar ve HttpOnly, SameSite taşır', async () => {
  const first = await get('/ziyaret');
  const cookie = first.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=(Lax|Strict)/i);
  assert.deepEqual(await first.json(), { ziyaret: 1 });
  const second = await get('/ziyaret', { headers: { Cookie: cookie.split(';')[0] } });
  assert.deepEqual(await second.json(), { ziyaret: 2 });
});
