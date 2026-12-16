// Kabul testleri. server.mjs ile aynı klasörde: node --test test.mjs
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from './server.mjs';

let server;
let base;
beforeEach(async () => {
  server = createServer(); // her test boş veriyle başlar
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => { server.closeAllConnections(); server.close(); });

const call = (method, path, body, type = 'application/json') => fetch(base + path, {
  method,
  headers: body === undefined ? {} : { 'Content-Type': type },
  body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
});
const create = (title) => call('POST', '/tasks', { title });

test('POST 201, Location başlığı ve kırpılmış başlık döner', async () => {
  const res = await create('  süt al  ');
  assert.equal(res.status, 201);
  const task = await res.json();
  assert.equal(res.headers.get('location'), `/tasks/${task.id}`);
  assert.equal(task.title, 'süt al');
  assert.equal(task.done, false);
  assert.equal((await call('GET', `/tasks/${task.id}`)).status, 200);
});

test('geçersiz gövde 400 döner ve alan hatasını söyler', async () => {
  for (const body of [{}, { title: '' }, { title: 5 }, { title: 'a'.repeat(101) }, { title: 'a', done: 'evet' }, { title: 'a', admin: true }, [1]]) {
    const res = await call('POST', '/tasks', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok((await res.json()).details, 'alan ayrıntısı yok');
  }
});

test('bozuk JSON 400, yanlış tür 415, büyük gövde 413 döner', async () => {
  assert.equal((await call('POST', '/tasks', '{')).status, 400);
  assert.equal((await call('POST', '/tasks', 'title=a', 'text/plain')).status, 415);
  assert.equal((await call('POST', '/tasks', { title: 'a'.repeat(20000) })).status, 413);
});

test('olmayan kayıt ve yol 404, yanlış metod 405 döner', async () => {
  assert.equal((await call('GET', '/tasks/999')).status, 404);
  assert.equal((await call('PATCH', '/tasks/999', { done: true })).status, 404);
  assert.equal((await call('GET', '/yok')).status, 404);
  const res = await call('PUT', '/tasks', {});
  assert.equal(res.status, 405);
  assert.match(res.headers.get('allow'), /POST/);
});

test('liste sayfalanır ve toplamı söyler', async () => {
  for (let i = 1; i <= 12; i++) await create(`görev ${i}`);
  const first = await (await call('GET', '/tasks')).json();
  assert.equal(first.items.length, 10);
  assert.equal(first.total, 12);
  const second = await (await call('GET', '/tasks?page=2&limit=5')).json();
  assert.deepEqual(second.items.map((t) => t.title), ['görev 6', 'görev 7', 'görev 8', 'görev 9', 'görev 10']);
  for (const q of ['page=0', 'limit=1000', 'page=abc', 'limit=-1']) {
    assert.equal((await call('GET', `/tasks?${q}`)).status, 400, q);
  }
});

test('PATCH kısmi günceller, DELETE 204 döner', async () => {
  const { id } = await (await create('ödev')).json();
  const patched = await (await call('PATCH', `/tasks/${id}`, { done: true })).json();
  assert.deepEqual(patched, { id, title: 'ödev', done: true });
  assert.equal((await call('PATCH', `/tasks/${id}`, {})).status, 400);
  assert.equal((await call('DELETE', `/tasks/${id}`)).status, 204);
  assert.equal((await call('DELETE', `/tasks/${id}`)).status, 404);
});
