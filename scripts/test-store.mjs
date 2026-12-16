// store.js testleri (bağımlılıksız). Çalıştırma: node scripts/test-store.mjs
import assert from 'node:assert/strict';

// Tarayıcı yokken localStorage taklidi
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};
const DAY = 86400000;
const legacy = {
  learned: { a: 1000 },
  srs: { a: { box: 2, due: 5000, seen: 3 }, bad: { box: 99, due: 1, seen: 1 } },
  interview: [{ at: 10, deck: 'd', items: [{ id: 'a', s: 3 }] }, { at: 'x' }],
  days: { '2026-01-02': { c: 4, ck: 2 }, nope: { c: 1 } },
};
mem.set('atlas.v1', JSON.stringify(legacy)); // sürüm alanı olmayan eski kayıt

const store = await import('../assets/js/store.js');
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('  HATA ' + name + '\n' + e.message); process.exitCode = 1; } };

test('eski kayıt yüklenir, geçersiz girdiler atılır ve sürümle yeniden yazılır', () => {
  assert.equal(store.isLearned('a'), true);
  assert.equal(store.cardState('a').box, 2);
  assert.equal(store.cardState('bad'), null);
  assert.equal(store.interviewHistory().length, 1);
  assert.equal(store.exportData().data.days.nope, undefined);
  assert.equal(JSON.parse(mem.get('atlas.v1')).version, store.SCHEMA_VERSION);
});

test('onboarding bayrağı: ilerlemesi olana tur gösterilmez, bayrak ayrı anahtarda ve yedeğe girmez', () => {
  assert.equal(store.tourSeen(), false);
  assert.equal(store.hasProgress(), true); // eski kayıttan yüklenen veri
  assert.equal(store.shouldAutoTour(), false);
  assert.equal(mem.get('atlas.tour'), '1');
  assert.equal(JSON.parse(mem.get('atlas.v1')).tour, undefined);
  assert.equal(JSON.parse(store.exportJSON()).data.tour, undefined);
  assert.equal(store.tourSeen(), true);
});

test('migrate: sürümsüz eski veri geçer, gelecek sürüm ve bozuk veri reddedilir', () => {
  assert.equal(store.migrate({ learned: {} }).ok, true);
  assert.equal(store.migrate({ learned: {} }).from, 1);
  assert.equal(store.migrate({ version: store.SCHEMA_VERSION + 1 }).ok, false);
  assert.equal(store.migrate({ version: 'x' }).ok, false);
  assert.equal(store.migrate([]).ok, false);
  assert.equal(store.migrate({ srs: [] }).ok, false);
  assert.equal(store.migrate(null).ok, false);
});

test('migrate: prototip kirletme anahtarları atılır', () => {
  const raw = JSON.parse('{"learned":{"__proto__":1,"ok":2},"srs":{"constructor":{"box":1,"due":1,"seen":1}}}');
  const r = store.migrate(raw);
  assert.deepEqual(Object.keys(r.data.learned), ['ok']);
  assert.deepEqual(Object.keys(r.data.srs), []);
  assert.equal({}.polluted, undefined);
});

test('exportJSON -> parseBackup gidiş dönüş', () => {
  const json = store.exportJSON(Date.UTC(2026, 0, 1));
  const parsed = JSON.parse(json);
  assert.equal(parsed.app, 'fullstack-atlas');
  assert.equal(parsed.version, store.SCHEMA_VERSION);
  assert.equal(parsed.exportedAt, '2026-01-01T00:00:00.000Z');
  const r = store.parseBackup(json);
  assert.equal(r.ok, true);
  assert.deepEqual(r.data, parsed.data);
  assert.equal(r.counts.cards, 1);
});

test('parseBackup: bozuk, yabancı ve gelecek sürüm dosyaları reddedilir', () => {
  assert.equal(store.parseBackup('{bozuk').ok, false);
  assert.equal(store.parseBackup('[]').ok, false);
  assert.equal(store.parseBackup('{"foo":1}').ok, false);
  assert.equal(store.parseBackup('{"app":"baska","data":{}}').ok, false);
  assert.equal(store.parseBackup('{"app":"fullstack-atlas","data":null}').ok, false);
  assert.equal(store.parseBackup({ app: 'fullstack-atlas', version: 99, data: {} }).ok, false);
  assert.equal(store.parseBackup(legacy).ok, true); // çıplak eski kayıt kabul
});

test('importData merge: ilerleme kaybolmaz, daha ileri kayıt kazanır', () => {
  store.resetAll();
  store.setLearned('x', true);
  store.gradeCard('c1', 3, 1000); // kutu 2, seen 1
  const incoming = { app: 'fullstack-atlas', version: 2, data: {
    learned: { y: 5 },
    srs: { c1: { box: 1, due: 7, seen: 4 }, c2: { box: 3, due: 9, seen: 1 } },
    interview: [{ at: 1, deck: 'd', items: [{ id: 'c1', s: 2 }] }],
    days: { '2026-02-01': { c: 3 } },
  } };
  const r = store.importData(incoming, 'merge');
  assert.equal(r.ok, true);
  assert.equal(store.isLearned('x') && store.isLearned('y'), true);
  assert.equal(store.cardState('c1').seen, 1); // kart başına en yeni puanlama kazanır (yedekteki eski kartta ts yok)
  assert.equal(store.cardState('c2').box, 3);
  assert.equal(store.interviewHistory().length, 1);
  assert.equal(store.exportData().data.days['2026-02-01'].c, 3);
  store.importData(incoming, 'merge'); // iki kez içe aktarmak çoğaltmaz
  assert.equal(store.interviewHistory().length, 1);
});

test('importData replace: mevcut veri silinip yedekle değişir', () => {
  store.setLearned('only-local', true);
  const r = store.importData({ app: 'fullstack-atlas', version: 2, data: { learned: { z: 1 } } }, 'replace');
  assert.equal(r.ok, true);
  assert.equal(store.isLearned('only-local'), false);
  assert.equal(store.isLearned('z'), true);
  assert.equal(JSON.parse(mem.get('atlas.v1')).learned.z, 1);
});

test('importData: hatalı girdi mevcut veriyi bozmaz, geçersiz mod reddedilir', () => {
  const before = store.exportJSON(0);
  assert.equal(store.importData('{bozuk', 'replace').ok, false);
  assert.equal(store.importData({ app: 'fullstack-atlas', version: 9, data: {} }, 'replace').ok, false);
  assert.equal(store.importData({ app: 'fullstack-atlas', version: 2, data: {} }, 'yanlis').ok, false);
  assert.equal(store.exportJSON(0), before);
});

test('importData: değişiklik dinleyicilerine haber verir', () => {
  let n = 0;
  const off = store.onChange(() => n++);
  store.importData({ app: 'fullstack-atlas', version: 2, data: {} }, 'merge');
  off();
  assert.equal(n, 1);
});

test('mevcut davranış: Leitner geçişi ve sıfırlama', () => {
  store.resetAll();
  const s = store.gradeCard('k', 3, 0);
  assert.equal(s.box, 2);
  assert.equal(s.due, store.BOX_DAYS[2] * DAY);
  assert.equal(store.gradeCard('k', 1, 0).box, 1);
  store.resetAll();
  assert.equal(store.cardState('k'), null);
});

const errs = await import('../assets/js/errors.js');

test('hata kaydı: kaydeder, kişisel olmayan kaynak yolu tutar, son 20 ile sınırlar', () => {
  errs.clearErrors();
  assert.deepEqual(errs.getErrors(), []);
  errs.recordError({ message: 'x  is not\n a function', source: 'https://site.app/assets/js/a.js?v=1#h', line: 3, col: 9 }, 1000);
  const [e] = errs.getErrors();
  assert.equal(e.message, 'x is not a function');
  assert.equal(e.source, '/assets/js/a.js:3:9');
  assert.equal(e.at, 1000);
  for (let i = 0; i < 30; i++) errs.recordError({ message: 'hata ' + i }, 2000 + i);
  const list = errs.getErrors();
  assert.equal(list.length, errs.MAX_ERRORS);
  assert.equal(list[list.length - 1].message, 'hata 29');
});

test('hata kaydı: art arda aynı hata tekrarlanmaz, bozuk kayıt boş sayılır, temizlenir', () => {
  errs.clearErrors();
  errs.recordError({ message: 'aynı' }, 1); errs.recordError({ message: 'aynı' }, 2);
  assert.equal(errs.getErrors().length, 1);
  assert.match(errs.errorsText(), /\| aynı$/);
  mem.set('atlas.errors', '{bozuk');
  assert.deepEqual(errs.getErrors(), []);
  errs.clearErrors();
  assert.equal(mem.has('atlas.errors'), false);
  assert.equal(JSON.parse(mem.get('atlas.v1')).errors, undefined);
});


test('proje aşamaları: işaretlenir, yedeğe girer, birleşir, sıfırlanır', () => {
  store.resetAll();
  store.setStage('p1', 's1', true, 100);
  store.setStage('p1', 's2', true, 200);
  store.setStage('p1', 's2', false);
  store.setStage('__proto__', 's1', true);
  assert.equal(store.isStageDone('p1', 's1'), true);
  assert.equal(store.stageCount('p1', ['s1', 's2']), 1);
  assert.equal(store.hasProgress(), true);
  assert.deepEqual(store.exportData().data.projects, { p1: { s1: 100 } });
  const backup = JSON.stringify({ app: 'fullstack-atlas', version: store.SCHEMA_VERSION, data: { projects: { p1: { s2: 300 }, p2: { a: 5 }, bos: {}, bozuk: { x: 'y' } } } });
  const preview = store.previewImport(backup, 'merge');
  assert.equal(preview.counts.stages, 2);
  assert.equal(preview.after.stages, 2);
  assert.equal(preview.skipped.entries, 1);
  assert.equal(store.importData(backup, 'merge').ok, true);
  // s2 bu cihazda yedekten sonra kaldırıldı: kaldırma kazanır, eski yedek onu geri getirmez.
  assert.deepEqual(store.exportData().data.projects, { p1: { s1: 100 }, p2: { a: 5 } });
  // Proje alanı olmayan eski yedek "üzerine yaz" ile aşamaları boşaltır.
  assert.equal(store.importData({ learned: { a: 1 } }, 'replace').ok, true);
  assert.deepEqual(store.exportData().data.projects, {});
  assert.equal(store.importData({ projects: [] }, 'merge').ok, false);
  store.setStage('p1', 's1', true);
  store.resetAll();
  assert.equal(store.isStageDone('p1', 's1'), false);
});

test('günlük etkinlik cihaz sayacına da yazılır; cihaz kimliği kalıcıdır ve sıfırlamadan etkilenmez', () => {
  const at = Date.UTC(2026, 11, 20, 12);
  const k = store.dayKey(at);
  const dev = store.deviceId();
  assert.match(dev, /^[0-9a-f]{24}$/);
  assert.equal(mem.get('atlas.device'), dev);
  store.logActivity('card', true, at);
  store.logActivity('quiz', false, at + 1);
  const day = store.exportData().data.days[k];
  assert.equal(day.c, 1); assert.equal(day.ck, 1); assert.equal(day.q, 1); assert.equal(day.qk, undefined);
  assert.deepEqual(day.n, { [dev]: { c: 1, ck: 1, q: 1 } });
  // Başka cihazdan aynı gün gelen kayıt toplanır; aynısı tekrar gelince değişmez
  const other = { version: store.SCHEMA_VERSION, days: { [k]: { c: 2, t: at + 5, n: { baskacihaz01: { c: 2 } } } } };
  store.applyRemote(other);
  store.applyRemote(other);
  assert.equal(store.activity()[k].cards, 3);
  store.resetAll(at + 10);
  assert.equal(store.deviceId(), dev);
  assert.equal(mem.get('atlas.device'), dev);
});

test('eski (v3) gün kaydına yerel artış: eski sayı korunur, yalnız yeni artış cihaza yazılır', () => {
  const at = Date.UTC(2026, 11, 21, 12);
  const k = store.dayKey(at);
  store.importData({ app: 'fullstack-atlas', version: 3, data: { days: { [k]: { c: 5, t: at } } } }, 'merge');
  store.logActivity('card', false, at + 1);
  const day = store.exportData().data.days[k];
  assert.equal(day.c, 6);
  assert.deepEqual(day.n, { [store.deviceId()]: { c: 1 } });
  // Aynı eski kayıt (başka cihazdan, cihazsız) tekrar gelse de 6 kalır
  store.applyRemote({ version: 3, days: { [k]: { c: 5, t: at } } });
  assert.equal(store.exportData().data.days[k].c, 6);
});

console.log(`\n${passed} test geçti.`);
