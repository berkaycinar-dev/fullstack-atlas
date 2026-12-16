// Kabul testleri. server.mjs ile aynı klasörde: node --test test.mjs
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from './server.mjs';

let server;
let base;
beforeEach(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => { server.closeAllConnections(); server.close(); });

const post = (path, body, headers = {}) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});
const me = (cookie) => fetch(`${base}/ben`, { headers: cookie ? { Cookie: cookie } : {} });
const user = { username: 'ada', password: 'uzun-bir-parola' };
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];

test('kayıt 201 döner, parola cevapta görünmez, aynı ad 409', async () => {
  const res = await post('/kayit', user);
  assert.equal(res.status, 201);
  assert.doesNotMatch(await res.text(), /uzun-bir-parola|scrypt/);
  assert.equal((await post('/kayit', user)).status, 409);
  assert.equal((await post('/kayit', { username: 'bob', password: 'kisa' })).status, 400);
});

test('giriş HttpOnly, Secure, SameSite çerezi verir ve korumalı sayfa açılır', async () => {
  await post('/kayit', user);
  assert.equal((await me()).status, 401);
  const res = await post('/giris', user);
  assert.equal(res.status, 200);
  const flags = res.headers.get('set-cookie');
  for (const flag of [/HttpOnly/i, /Secure/i, /SameSite=(Lax|Strict)/i]) assert.match(flags, flag);
  assert.deepEqual(await (await me(cookieOf(res))).json(), { username: 'ada' });
});

test('yanlış parola ve olmayan kullanıcı aynı cevabı alır', async () => {
  await post('/kayit', user);
  const wrong = await post('/giris', { ...user, password: 'yanlis-parola' });
  const unknown = await post('/giris', { username: 'yok', password: 'yanlis-parola' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(await wrong.text(), await unknown.text());
});

test('art arda hatalı denemeler 429 ve Retry-After döner', async () => {
  await post('/kayit', user);
  for (let i = 0; i < 5; i++) assert.equal((await post('/giris', { ...user, password: `yanlis-${i}` })).status, 401);
  const blocked = await post('/giris', user);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
});

test('çıkıştan sonra eski çerez geçersizdir', async () => {
  await post('/kayit', user);
  const cookie = cookieOf(await post('/giris', user));
  const out = await post('/cikis', {}, { Cookie: cookie });
  assert.equal(out.status, 204);
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await me(cookie)).status, 401);
});

test('yeni giriş eski oturum kimliğini kullanmaz', async () => {
  await post('/kayit', user);
  const first = cookieOf(await post('/giris', user));
  const second = cookieOf(await post('/giris', user, { Cookie: first }));
  assert.notEqual(first, second);
  assert.equal((await me(first)).status, 401);
});

test('başka kaynaktan gelen istek 403 alır', async () => {
  const res = await post('/kayit', user, { Origin: 'https://kotu.example' });
  assert.equal(res.status, 403);
});
