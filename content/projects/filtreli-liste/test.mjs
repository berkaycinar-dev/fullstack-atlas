// Mantık testleri. logic.mjs ve data.json ile aynı klasörde: node --test test.mjs
// Ekran davranışı (klavye, odak, durum mesajları) tarayıcıda elle denetlenir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterItems, toggle, loadItems, parseFavorites } from './logic.mjs';

const items = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8'));
const titles = (list) => list.map((x) => x.title);

test('arama Türkçe büyük/küçük harfe duyarsızdır ve boşlukları kırpar', () => {
  assert.deepEqual(titles(filterItems(items, { query: '  ince ' })), ['İnce Memed']);
  assert.deepEqual(titles(filterItems(items, { query: 'İNSAN' })), ['Memleketimden İnsan Manzaraları']);
});

test('boş arama hepsini, eşleşmeyen arama boş liste döndürür', () => {
  assert.equal(filterItems(items).length, items.length);
  assert.deepEqual(filterItems(items, { query: 'zzz' }), []);
});

test('tür, arama ve favori süzgeçleri birlikte çalışır', () => {
  assert.equal(filterItems(items, { category: 'şiir' }).length, 2);
  assert.deepEqual(titles(filterItems(items, { category: 'roman', onlyFavorites: true, favorites: new Set([2, 5]) })), ['Tutunamayanlar']);
});

test('toggle eski kümeyi değiştirmez', () => {
  const before = new Set([1]);
  const after = toggle(before, 2);
  assert.deepEqual([...after], [1, 2]);
  assert.deepEqual([...before], [1]);
  assert.deepEqual([...toggle(after, 1)], [2]);
});

test('başarısız HTTP cevabı ve beklenmeyen veri hata atar', async () => {
  const fake = (ok, body) => async () => ({ ok, status: ok ? 200 : 500, json: async () => body });
  await assert.rejects(loadItems('x', fake(false, [])), /500/);
  await assert.rejects(loadItems('x', fake(true, { a: 1 })));
  assert.deepEqual(await loadItems('x', fake(true, items)), items);
});

test('bozuk favori kaydı boş küme olur', () => {
  for (const text of [null, '', '{', '{"a":1}']) assert.equal(parseFavorites(text).size, 0);
  assert.deepEqual([...parseFavorites('[1,"2",3]')], [1, 3]);
});
