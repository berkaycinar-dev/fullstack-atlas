// Hesap ve senkron uçtan uca testi: headless Chrome + yerel sunucu (scripts/serve.mjs) + bellek içi Postgres (PGlite)
// + sahte OAuth sağlayıcısı. Gerçek GitHub/Google hesabı, veritabanı ya da ağ gerekmez.
// 1) API yokken (env tanımsız/statik sunucu) Ayarlar'da hesap bölümü görünmez, uygulama hatasız çalışır.
// 2) API açıkken: iki ayrı tarayıcı profili ("telefon", "dizüstü") GitHub ile girer; ilk girişte yerel veri korunur,
//    cihazlar arası birleşir, işaret kaldırma geri dirilmez, çevrimdışı değişiklik bağlantı gelince gider,
//    service worker /api yönlendirmelerine karışmaz, çıkış yerel veriyi bırakır, hesap silinince sunucu boşalır.
// Kullanım: npm ci && node scripts/e2e-accounts.mjs   (Chrome: CHROME_PATH ya da yaygın yollar)
import { startServer } from './serve.mjs';
import { createApp } from '../api/_lib/app.js';
import { readConfig } from '../api/_lib/config.js';
import { runMigrations } from '../api/_lib/db/migrate.js';
import { createMemoryDb } from './lib/pglite-db.mjs';
import { startFakeOAuth, CLIENTS } from './lib/fake-oauth.mjs';
import { findChrome, launchChrome, openPage, sleep } from './lib/cdp.mjs';

const chrome = findChrome();
if (!chrome) { console.error('HATA: Chrome bulunamadı (CHROME_PATH).'); process.exit(1); }

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push([name, null]); console.log(`ok   ${name}`); } catch (e) { results.push([name, e.message]); console.log(`FAIL ${name}\n     - ${e.message}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

const SEED = (learned) => `localStorage.setItem('atlas.tour', '1'); localStorage.setItem('atlas.intro', '1');
  localStorage.setItem('atlas.v1', JSON.stringify({ version: 3, learned: ${JSON.stringify(learned)} })); true`;
const learnedKeys = "Object.keys(JSON.parse(localStorage.getItem('atlas.v1') || '{}').learned || {}).sort().join(',')";
const cardText = "(document.getElementById('accountCard') || {}).textContent || ''";

const fake = await startFakeOAuth();
const db = await createMemoryDb();
await runMigrations(db);
let handler = null;
const apiServer = await startServer({ api: (r) => handler(r) });
const staticServer = await startServer();
const apiBase = `http://localhost:${apiServer.address().port}`;
const staticBase = `http://localhost:${staticServer.address().port}`;
handler = createApp({
  config: readConfig({
    DATABASE_URL: 'pglite', APP_ORIGIN: apiBase,
    GITHUB_CLIENT_ID: CLIENTS.github.clientId, GITHUB_CLIENT_SECRET: CLIENTS.github.clientSecret,
    GOOGLE_CLIENT_ID: CLIENTS.google.clientId, GOOGLE_CLIENT_SECRET: CLIENTS.google.clientSecret,
  }),
  db,
  providerOverrides: fake.overrides,
});
const serverLearned = async () => {
  const rows = await db.query('SELECT data FROM progress');
  return rows.length ? Object.keys(rows[0].data.learned).sort().join(',') : null;
};

const cdp = await launchChrome(chrome);
try {
  // ---------- 1) env yok ----------
  await check('API yokken: Ayarlar açılır, hesap bölümü gizli, konsol temiz', async () => {
    const p = await openPage(cdp);
    await p.goto(`${staticBase}/ayarlar`);
    await p.ev(SEED({ a: 1 }));
    await p.goto(`${staticBase}/ayarlar`);
    await sleep(800);
    expect(await p.ev("document.getElementById('accountCard').hidden === true"), 'hesap kartı görünüyor');
    expect(!(await p.ev("document.body.textContent.includes('ile giriş yap')")), 'giriş düğmesi var');
    expect(await p.ev("document.querySelector('main').dataset.view") === 'settings', 'ayarlar çizilmedi');
    expect(await p.ev(learnedKeys) === 'a', 'yerel veri bozuldu');
    expect(p.errors.length === 0, `konsol hataları: ${p.errors.join(' | ')}`);
  });

  // ---------- 2) API açık ----------
  const phone = await openPage(cdp, { isolated: true });
  const laptop = await openPage(cdp, { isolated: true });

  await check('telefon: service worker etkinken GitHub girişi, yerel veri sunucuya gider', async () => {
    await phone.goto(`${apiBase}/ayarlar`);
    await phone.ev(SEED({ a: 1000, b: 2000 }));
    await phone.goto(`${apiBase}/ayarlar`);
    await phone.waitFor('!!navigator.serviceWorker.controller || (location.reload(), false)', 'service worker denetimi', 20000);
    await phone.ready('yeniden yükleme');
    await phone.waitFor(`${cardText}.includes('GitHub ile giriş yap')`, 'giriş düğmesi');
    await phone.ev("document.querySelector('a[href^=\"/api/auth/github/start\"]').click(); true");
    await phone.waitFor(`location.pathname === '/ayarlar' && !location.search && ${cardText}.includes('alice olarak giriş yaptın')`, 'giriş sonrası dönüş');
    await phone.waitFor("(document.getElementById('accStatus') || {}).textContent?.startsWith('Eşitlendi')", 'ilk eşitleme');
    expect(await serverLearned() === 'a,b', `sunucu: ${await serverLearned()}`);
    expect(await phone.ev(learnedKeys) === 'a,b', 'yerel veri değişti');
    const cookie = await phone.ev('document.cookie');
    expect(!cookie.includes('atlas_session'), 'oturum çerezi betikten okunabiliyor (HttpOnly değil)');
  });

  await check('dizüstü: ilk girişte kendi yerel verisi kaybolmaz, telefonunkiyle birleşir', async () => {
    await laptop.goto(`${apiBase}/ayarlar`);
    await laptop.ev(SEED({ c: 3000 }));
    await laptop.goto(`${apiBase}/ayarlar`);
    await laptop.waitFor(`${cardText}.includes('GitHub ile giriş yap')`, 'giriş düğmesi');
    await laptop.ev("document.querySelector('a[href^=\"/api/auth/github/start\"]').click(); true");
    await laptop.waitFor(`${learnedKeys} === 'a,b,c'`, 'dizüstüne birleşik veri');
    await laptop.waitFor("(document.getElementById('accStatus') || {}).textContent?.startsWith('Eşitlendi')", 'eşitleme');
    expect(await serverLearned() === 'a,b,c', `sunucu: ${await serverLearned()}`);
  });

  await check('işaret kaldırma diğer cihaza geçer ve geri dirilmez', async () => {
    await laptop.ev("import('/assets/js/store.js').then((s) => { s.setLearned('a', false); return true; })");
    await laptop.waitFor("(document.getElementById('accStatus') || {}).textContent?.startsWith('Eşitlendi')", 'eşitleme', 10000);
    for (let i = 0; i < 50 && (await serverLearned()) !== 'b,c'; i++) await sleep(100);
    expect(await serverLearned() === 'b,c', `sunucu: ${await serverLearned()}`);
    await phone.ev("document.getElementById('accSync').click(); true");
    await phone.waitFor(`${learnedKeys} === 'b,c'`, 'telefonda a kaldırıldı');
    await sleep(500);
    expect(await serverLearned() === 'b,c', 'a geri dirildi');
  });

  await check('çevrimdışı değişiklik yerelde kalır, bağlantı gelince eşitlenir', async () => {
    await phone.offline(true);
    await phone.ev("import('/assets/js/store.js').then((s) => { s.setLearned('d', true); return true; })");
    await phone.waitFor("(document.getElementById('accStatus') || {}).textContent?.startsWith('Çevrimdışı')", 'çevrimdışı durumu', 10000);
    expect(await phone.ev(learnedKeys) === 'b,c,d', 'yerel değişiklik yok');
    expect(await serverLearned() === 'b,c', 'çevrimdışıyken sunucuya gitti');
    await phone.offline(false);
    for (let i = 0; i < 100 && (await serverLearned()) !== 'b,c,d'; i++) await sleep(100);
    expect(await serverLearned() === 'b,c,d', `sunucu: ${await serverLearned()}`);
  });

  await check('çıkış: yerel ilerleme kalır, giriş düğmeleri döner', async () => {
    await laptop.ev("document.getElementById('accLogout').click(); true");
    await laptop.waitFor(`${cardText}.includes('GitHub ile giriş yap')`, 'çıkış sonrası kart');
    expect((await laptop.ev(learnedKeys)).startsWith('b,c'), 'yerel veri silindi');
    expect(await laptop.ev("localStorage.getItem('atlas.account') === null"), 'hesap önbelleği kaldı');
  });

  await check('hesabı sil: sunucuda kullanıcı ve ilerleme kalmaz, bu cihazdaki ilerleme kalır', async () => {
    await phone.ev("document.getElementById('accDelete').click(); true");
    await phone.waitFor("!document.getElementById('accDeleteConfirm').hidden", 'onay kutusu');
    await phone.ev("document.getElementById('accDeleteYes').click(); true");
    await phone.waitFor(`${cardText}.includes('GitHub ile giriş yap')`, 'silme sonrası kart');
    const [{ n }] = await db.query('SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM progress) + (SELECT count(*) FROM sessions) AS n');
    expect(Number(n) === 0, `sunucuda ${n} satır kaldı`);
    expect(await phone.ev(learnedKeys) === 'b,c,d', 'yerel veri silindi');
  });

  await check('iki cihazda da konsol hatası yok', async () => {
    const errs = [...phone.errors, ...laptop.errors];
    expect(errs.length === 0, errs.join(' | '));
  });
} finally {
  await cdp.close();
  await new Promise((r) => apiServer.close(r));
  await new Promise((r) => staticServer.close(r));
  await fake.close();
  await db.end();
}

const failed = results.filter(([, e]) => e);
console.log(`\n${results.length - failed.length}/${results.length} uçtan uca adım geçti.`);
if (failed.length) process.exit(1);
