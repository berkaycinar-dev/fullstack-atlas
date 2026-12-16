// Senkron birleştirme kuralları (progress-core.js → mergeProgress). Bağımlılıksız: node scripts/test-sync.mjs
import assert from 'node:assert/strict';
import { mergeProgress, migrate, emptyProgress, canonical, SCHEMA_VERSION, MAX_TOMBSTONES } from '../assets/js/progress-core.js';

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('  HATA ' + name + '\n' + e.message); process.exitCode = 1; } };

/** Kısmi veriden geçerli ilerleme nesnesi. */
const P = (x = {}) => {
  const r = migrate({ version: SCHEMA_VERSION, ...x });
  assert.equal(r.ok, true, r.error);
  return r.data;
};
const same = (a, b) => assert.equal(canonical(a), canonical(b));

test('değişmeli ve tekrar uygulanabilir', () => {
  const a = P({ learned: { x: 10, y: 20 }, srs: { k: { box: 2, due: 5, seen: 3, ts: 50 } }, removed: { learned: { z: 30 } }, days: { '2026-03-01': { c: 2, t: 40 } } });
  const b = P({ learned: { z: 25 }, srs: { k: { box: 4, due: 9, seen: 1, ts: 60 } }, interview: [{ at: 7, deck: 'd', items: [{ id: 'x', s: 3 }] }], days: { '2026-03-01': { c: 5, q: 1, t: 45 } } });
  const ab = mergeProgress(a, b);
  same(ab, mergeProgress(b, a));
  same(mergeProgress(ab, b), ab);
  same(mergeProgress(a, ab), ab);
  same(mergeProgress(ab, ab), ab);
});

test('kart başına en yeni puanlama kazanır (daha çok görülen değil)', () => {
  const a = P({ srs: { k: { box: 5, due: 999, seen: 40, ts: 100 } } });
  const b = P({ srs: { k: { box: 1, due: 200, seen: 2, ts: 200 } } });
  assert.deepEqual(mergeProgress(a, b).srs.k, { box: 1, due: 200, seen: 2, ts: 200 });
});

test('"öğrendim" kaldırma, eski işareti geri diriltmez; sonra yeniden işaretlemek kazanır', () => {
  const phone = P({ learned: { http: 100 } });
  const laptop = P({ removed: { learned: { http: 150 } } });
  const m = mergeProgress(phone, laptop);
  assert.equal(m.learned.http, undefined);
  assert.equal(m.removed.learned.http, 150);
  const again = mergeProgress(m, P({ learned: { http: 300 } }));
  assert.equal(again.learned.http, 300);
  assert.equal(again.removed.learned.http, undefined);
});

test('proje aşaması kaldırma da geri dirilmez', () => {
  const a = P({ projects: { p: { s1: 10, s2: 20 } } });
  const b = P({ projects: { p: { s1: 10 } }, removed: { projects: { p: { s2: 30 } } } });
  const m = mergeProgress(a, b);
  assert.deepEqual(m.projects, { p: { s1: 10 } });
  assert.deepEqual(m.removed.projects, { p: { s2: 30 } });
});

test('sıfırlama: sıfırlamayı görmemiş cihazın eski ilerlemesi geri gelmez, sonradan ürettiği kalır', () => {
  const stale = P({
    learned: { old: 100, fresh: 600 },
    srs: { a: { box: 3, due: 1, seen: 5, ts: 200 }, b: { box: 1, due: 1, seen: 1, ts: 700 } },
    interview: [{ at: 300, deck: 'd', items: [] }, { at: 800, deck: 'd', items: [] }],
    days: { '2026-01-01': { c: 4, t: 400 }, '2026-01-02': { c: 1, t: 900 } },
    projects: { p: { s: 100 } },
  });
  const wiped = { ...emptyProgress(), resetAt: 500 };
  const m = mergeProgress(stale, wiped);
  assert.deepEqual(Object.keys(m.learned), ['fresh']);
  assert.deepEqual(Object.keys(m.srs), ['b']);
  assert.deepEqual(m.interview.map((s) => s.at), [800]);
  assert.deepEqual(Object.keys(m.days), ['2026-01-02']);
  assert.deepEqual(m.projects, {});
  assert.equal(m.resetAt, 500);
  same(m, mergeProgress(wiped, stale));
});

test('sıfırlamadan sonra iki cihaz da sıfırlamayı biliyorsa hiçbir şey atılmaz', () => {
  const a = P({ resetAt: 500, learned: { x: 400 } }); // içe aktarma gibi: sıfırlama noktasında yerel ve eski zamanlı kayıt
  const b = P({ resetAt: 500, learned: { y: 600 } });
  assert.deepEqual(Object.keys(mergeProgress(a, b).learned).sort(), ['x', 'y']);
});

test('ilk giriş: boş sunucu ile birleşen yerel veri olduğu gibi kalır', () => {
  const local = P({ learned: { a: 1 }, srs: { a: { box: 1, due: 2, seen: 1, ts: 3 } }, days: { '2026-01-01': { c: 1, t: 5 } } });
  same(mergeProgress(local, emptyProgress()), local);
  same(mergeProgress(emptyProgress(), local), local);
});

test('günlük sayılar: alan başına büyük olan (toplam değil), zaman en yeni', () => {
  const m = mergeProgress(P({ days: { '2026-01-01': { c: 3, ck: 1, t: 10 } } }), P({ days: { '2026-01-01': { c: 2, q: 4, t: 20 } } }));
  assert.deepEqual(m.days['2026-01-01'], { c: 3, ck: 1, q: 4, t: 20 });
});

test('mülakat oturumları çoğalmaz ve son 50 ile sınırlıdır', () => {
  const s = (at) => ({ at, deck: 'd', items: [{ id: 'x', s: 2 }] });
  const a = P({ interview: Array.from({ length: 40 }, (_, i) => s(i + 1)) });
  const b = P({ interview: Array.from({ length: 40 }, (_, i) => s(i + 21)) });
  const m = mergeProgress(a, b);
  assert.equal(m.interview.length, 50);
  assert.equal(m.interview[0].at, 11);
});

test('v2 kaydı v3e göçer: kart ts 0, gün zamanı günün başı, boş mezar taşları', () => {
  const r = migrate({ version: 2, srs: { a: { box: 1, due: 2, seen: 1 } }, days: { '2026-05-05': { c: 1 } } });
  assert.equal(r.ok, true);
  assert.equal(r.from, 2);
  assert.equal(r.data.srs.a.ts, 0);
  assert.equal(r.data.days['2026-05-05'].t, Date.parse('2026-05-05T00:00:00Z'));
  assert.deepEqual(r.data.removed, { learned: {}, projects: {} });
  assert.equal(r.data.resetAt, 0);
});

test('mezar taşı sınırı: en eskiler atılır', () => {
  const learned = Object.fromEntries(Array.from({ length: MAX_TOMBSTONES + 10 }, (_, i) => [`t${i}`, i + 1]));
  const r = migrate({ version: SCHEMA_VERSION, removed: { learned } });
  assert.equal(Object.keys(r.data.removed.learned).length, MAX_TOMBSTONES);
  assert.equal(r.data.removed.learned.t0, undefined);
  assert.equal(r.data.removed.learned[`t${MAX_TOMBSTONES + 9}`], MAX_TOMBSTONES + 10);
});

test('çevrimdışı iki cihaz: her biri kendi değişikliğini korur, sonuç aynıdır', () => {
  const base = P({ learned: { a: 1 }, srs: { k: { box: 1, due: 1, seen: 1, ts: 1 } } });
  const phone = mergeProgress(base, P({ learned: { b: 10 }, srs: { k: { box: 2, due: 5, seen: 2, ts: 10 } } }));
  const laptop = mergeProgress(base, P({ removed: { learned: { a: 12 } }, srs: { j: { box: 1, due: 1, seen: 1, ts: 11 } } }));
  // Sunucu sırayla iki cihazı alır; cihazlar sonra sunucudakini çeker.
  const server = mergeProgress(mergeProgress(base, phone), laptop);
  same(mergeProgress(phone, server), mergeProgress(laptop, server));
  assert.deepEqual(Object.keys(server.learned), ['b']);
  assert.equal(server.srs.k.box, 2);
  assert.ok(server.srs.j);
});

console.log(`\n${passed} test geçti.`);
