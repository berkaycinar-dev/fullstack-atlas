// Yedek içe aktarma: bozuk, kötü niyetli ve aşırı büyük girdiler. Çalıştırma: node scripts/test-import.mjs
import assert from 'node:assert/strict';

const mem = new Map();
let full = false; // kota dolu taklidi
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const store = await import('../assets/js/store.js');
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('  HATA ' + name + '\n' + e.message); process.exitCode = 1; } };

store.setLearned('yerel', true);
store.gradeCard('yerel', 3, 1000);
const snapshot = () => [store.exportJSON(0), mem.get('atlas.v1')];
const wrap = (data, extra = {}) => JSON.stringify({ app: 'fullstack-atlas', version: 2, data, ...extra });
const many = (n, make) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, make(i)]));

const REJECTED = {
  'boş dosya': ['', /boş/],
  'yalnız boşluk': ['  \n ', /boş/],
  'yarım inmiş JSON': ['{"app":"fullstack-atlas","data":{', /geçerli JSON/],
  'ikili çöp': ['\u0000\u0001PNG', /geçerli JSON/],
  'JSON null': ['null', /yedek gibi/],
  'JSON dizi': ['[1,2]', /yedek gibi/],
  'JSON metin': ['"learned"', /yedek gibi/],
  'yabancı nesne': ['{"name":"x"}', /yedeği değil/],
  'yabancı uygulama': ['{"app":"baska","data":{}}', /yedeği değil/],
  'data dizi': ['{"app":"fullstack-atlas","data":[]}', /data/],
  'gelecek sürüm': [wrap({}, { version: store.SCHEMA_VERSION + 1 }), /daha yeni/],
  'metin sürüm': [wrap({}, { version: '2' }), /sürüm/],
  'kesirli sürüm': [wrap({}, { version: 1.5 }), /sürüm/],
  'sıfır sürüm': [wrap({}, { version: 0 }), /sürüm/],
  'learned yanlış tür': [wrap({ learned: [] }), /learned/],
  'interview yanlış tür': [wrap({ interview: {} }), /interview/],
  'aşırı büyük metin': [' '.repeat(store.MAX_BACKUP_BYTES + 1), /çok büyük/],
  'çok fazla terim': [wrap({ learned: many(10001, () => 1) }), /çok fazla/],
  'çok fazla kart': [wrap({ srs: many(10001, () => ({ box: 1, due: 1, seen: 1 })) }), /çok fazla/],
  'çok fazla oturum': [wrap({ interview: Array(1001).fill({ at: 1, items: [] }) }), /çok fazla/],
  'çok fazla soru': [wrap({ interview: [{ at: 1, items: Array(501).fill({ id: 'a', s: 1 }) }] }), /çok fazla soru/],
  'çok fazla gün': [wrap({ days: many(4001, () => ({ c: 1 })) }), /çok fazla/],
  'tamamı geçersiz': [wrap({ learned: { a: 'x' }, srs: { b: null } }), /geçerli hiçbir kayıt/],
  'yalnız tanınmayan alan': [wrap({ baska: 1 }), /geçerli hiçbir kayıt/],
};

for (const [name, [input, pattern]] of Object.entries(REJECTED)) {
  test(`reddedilir, veri değişmez: ${name}`, () => {
    const before = snapshot();
    for (const mode of ['merge', 'replace']) {
      for (const r of [store.previewImport(input, mode), store.importData(input, mode)]) {
        assert.equal(r.ok, false);
        assert.match(r.error, pattern);
      }
    }
    assert.deepEqual(snapshot(), before);
  });
}

test('tehlikeli anahtarlar atılır, prototip kirlenmez', () => {
  const input = '{"app":"fullstack-atlas","version":2,"__proto__":{"kirli":1},"data":{'
    + '"__proto__":{"kirli":1},'
    + '"learned":{"__proto__":{"kirli":1},"constructor":5,"toString":5,"hasOwnProperty":5,"prototype":5,"iyi":5},'
    + '"srs":{"valueOf":{"box":1,"due":1,"seen":1}},'
    + '"interview":[{"at":1,"deck":{"x":1},"__proto__":{"kirli":1},"items":[{"id":"iyi","s":1,"fazla":"y"}]},{"at":2,"items":[{"id":"__proto__","s":1}]}],'
    + '"days":{"__proto__":{"c":1}}}}';
  const r = store.parseBackup(input);
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.data.learned), ['iyi']);
  assert.deepEqual(r.data.srs, {});
  assert.deepEqual(r.data.interview, [{ at: 1, items: [{ id: 'iyi', s: 1 }] }]);
  assert.deepEqual(Object.keys(r.data.days), []);
  assert.deepEqual(r.skipped, { entries: 8, fields: 2 });
  assert.equal({}.kirli, undefined);
});

test('aralık ve uzunluk dışı kayıtlar atılır ve sayılır', () => {
  const card = (o) => ({ box: 1, due: 1, seen: 1, ...o });
  const r = store.parseBackup(wrap({
    learned: { ok: 5, sifir: 0, eksi: -1, dev: 1e300, metin: '5', ['u'.repeat(101)]: 5 },
    srs: { ok: card(), k1: card({ box: 6 }), k2: card({ box: 1.5 }), k3: card({ due: 1e300 }), k4: card({ seen: -1 }), k5: card({ seen: 1e12 }) },
    interview: [{ at: 1, items: [] }, { at: 1e300, items: [] }, { at: 1, items: [{ id: 'a', s: 4 }] }, { at: 1, items: [{ id: 'a', s: 1, c: 101 }] }],
    days: { '2026-02-28': { c: 1, q: 1e12, ek: 3 }, '2026-02-30': { c: 1 }, '2026-99-99': { c: 1 }, dun: { c: 1 } },
  }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.counts, { learned: 1, cards: 1, interview: 1, days: 1, stages: 0 });
  assert.deepEqual(r.data.days['2026-02-28'], { c: 1, t: Date.parse('2026-02-28T00:00:00Z') }); // eski gün kaydına günün başı zaman olarak verilir
  assert.equal(r.skipped.entries, 5 + 5 + 3 + 3);
});

test('saklama sınırını aşan geçmiş kırpılır (üzerine yazmada da)', () => {
  const r = store.parseBackup(wrap({
    interview: Array.from({ length: 60 }, (_, i) => ({ at: 60 - i, items: [] })),
    days: many(0, () => null),
  }));
  assert.equal(r.counts.interview, 50);
  assert.equal(r.data.interview[0].at, 11);
  assert.equal(r.skipped.entries, 10);
});

test('eski geçerli yedekler çalışır: sürümsüz çıplak kayıt, v1 zarf, BOM, deck’siz oturum', () => {
  const bare = { learned: { a: 1000 }, srs: { a: { box: 2, due: 5000, seen: 3 } }, interview: [{ at: 10, deck: 'hepsi', items: [{ id: 'a', s: 3, c: 80 }] }] };
  for (const input of [JSON.stringify(bare), '\uFEFF' + JSON.stringify(bare), JSON.stringify({ app: 'fullstack-atlas', data: bare }), wrap(bare, { version: 1 })]) {
    const r = store.parseBackup(input);
    assert.equal(r.ok, true, r.error);
    assert.deepEqual(r.counts, { learned: 1, cards: 1, interview: 1, days: 0, stages: 0 });
    assert.deepEqual(r.skipped, { entries: 0, fields: 0 });
    assert.deepEqual(r.data.interview, bare.interview);
  }
  assert.equal(store.parseBackup(wrap({})).ok, true);
});

test('kendi dışa aktarımı kayıpsız ve uyarısız geri okunur', () => {
  const r = store.parseBackup(store.exportJSON(5000));
  assert.deepEqual(r.data, store.exportData().data);
  assert.deepEqual(r.skipped, { entries: 0, fields: 0 });
  assert.equal(r.exportedAt, 5000);
});

test('önizleme sonucu gösterir ama uygulamaz', () => {
  const before = snapshot();
  const input = wrap({ learned: { gelen: 5, ikinci: 6 } });
  const m = store.previewImport(input, 'merge');
  assert.equal(m.current.learned, 1);
  assert.equal(m.after.learned, 3);
  assert.equal(store.previewImport(input, 'replace').after.learned, 2);
  assert.equal(store.previewImport(input, 'x').ok, false);
  assert.deepEqual(snapshot(), before);
});

test('depolama doluysa içe aktarma geri alınır', () => {
  const before = snapshot();
  let calls = 0;
  const off = store.onChange(() => calls++);
  full = true;
  const r = store.importData(wrap({ learned: { gelen: 5 } }), 'replace');
  full = false;
  off();
  assert.equal(r.ok, false);
  assert.match(r.error, /depolaması/);
  assert.equal(calls, 0);
  assert.deepEqual(snapshot(), before);
});

console.log(`\n${passed} test geçti.`);
