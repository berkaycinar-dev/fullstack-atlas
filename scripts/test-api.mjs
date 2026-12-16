// Hesap ve senkron API testleri: bellek içi Postgres (PGlite) + sahte OAuth sağlayıcısı. Gerçek hesap ya da ağ gerekmez.
// Çalıştırma: npm ci && node scripts/test-api.mjs
import assert from 'node:assert/strict';
import { createApp } from '../api/_lib/app.js';
import { readConfig } from '../api/_lib/config.js';
import { runMigrations, listMigrations } from '../api/_lib/db/migrate.js';
import { DEFAULT_LIMITS } from '../api/_lib/services/ratelimit.js';
import { sha256, csrfFor } from '../api/_lib/crypto.js';
import { SESSION_COOKIE } from '../api/_lib/services/session.js';
import { MAX_SYNC_BYTES } from '../api/_lib/schemas.js';
import { SCHEMA_VERSION } from '../assets/js/progress-core.js';
import { createMemoryDb } from './lib/pglite-db.mjs';
import { startFakeOAuth, CLIENTS } from './lib/fake-oauth.mjs';

const ORIGIN = 'https://atlas.test';
const DAY = 86400000;
let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---------- Kurulum ----------
const fake = await startFakeOAuth();
const db = await createMemoryDb();
let clock = Date.UTC(2026, 11, 16, 12);
const config = readConfig({
  DATABASE_URL: 'postgres://bellek', APP_ORIGIN: ORIGIN,
  GITHUB_CLIENT_ID: CLIENTS.github.clientId, GITHUB_CLIENT_SECRET: CLIENTS.github.clientSecret,
  GOOGLE_CLIENT_ID: CLIENTS.google.clientId, GOOGLE_CLIENT_SECRET: CLIENTS.google.clientSecret,
});
const quiet = { error: () => {} };
// Ana testler aynı "IP"den çok sayıda giriş yapar: sınırlar geniş tutulur (yol yine çalışır). Sınırların kendisi ayrı testte.
const RELAXED = Object.fromEntries(Object.entries(DEFAULT_LIMITS).map(([k, v]) => [k, { ...v, max: 100000 }]));
const app = createApp({ config, db, providerOverrides: fake.overrides, now: () => new Date(clock), log: quiet, limits: RELAXED });

// ---------- Yardımcılar ----------
/** Basit çerez kavanozu: Set-Cookie satırlarını uygular (Max-Age=0 siler). */
class Jar {
  constructor() { this.map = new Map(); }
  take(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      if (/Max-Age=0\b/.test(line)) this.map.delete(name); else this.map.set(name, decodeURIComponent(pair.slice(i + 1)));
    }
    return res;
  }
  header() { return [...this.map].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; '); }
  get(name) { return this.map.get(name); }
}

async function call(jar, method, path, { body, headers = {}, origin = ORIGIN, csrf, via = app } = {}) {
  const h = { ...headers };
  if (jar && jar.header()) h.cookie = jar.header();
  if (origin && method !== 'GET') h.origin = origin;
  if (csrf) h['x-csrf-token'] = csrf;
  if (body !== undefined && typeof body !== 'string') { h['content-type'] = 'application/json'; body = JSON.stringify(body); }
  const res = await via(new Request(ORIGIN + path, { method, headers: h, body }));
  return jar ? jar.take(res) : res;
}

/** Tam giriş akışı: start -> sahte sağlayıcı -> callback. Callback'in Location'ını döndürür. */
async function login(jar, provider, { ret = '/ayarlar', link = false, csrf, tamper, via = app, headers = {} } = {}) {
  const qs = new URLSearchParams({ return: ret });
  if (link) { qs.set('link', '1'); if (csrf) qs.set('csrf', csrf); }
  const start = await call(jar, 'GET', `/api/auth/${provider}/start?${qs}`, { via, headers });
  assert.equal(start.status, 302);
  const auth = new URL(start.headers.get('location'), ORIGIN);
  if (auth.origin === ORIGIN) return auth.pathname + auth.search; // akış başlamadan reddedildi
  const fromProvider = await fetch(auth, { redirect: 'manual' });
  let back = new URL(fromProvider.headers.get('location'));
  if (tamper) back = tamper(back);
  const cb = await call(jar, 'GET', back.pathname + back.search, { via, headers });
  assert.equal(cb.status, 302);
  return cb.headers.get('location');
}

async function me(jar) { return (await call(jar, 'GET', '/api/me')).json(); }
const count = async (table, where = '', params = []) => Number((await db.query(`SELECT count(*)::int AS n FROM ${table} ${where}`, params))[0].n);
const progress = (x) => ({ version: SCHEMA_VERSION, ...x });

// ---------- Testler ----------
test('env yokken hesap kapalı: /api/me enabled:false, diğer uçlar 404, veritabanı gerekmez', async () => {
  const off = createApp({ config: readConfig({}) });
  assert.deepEqual(await (await off(new Request(`${ORIGIN}/api/me`))).json(), { enabled: false });
  assert.equal((await off(new Request(`${ORIGIN}/api/sync`))).status, 404);
  assert.equal((await off(new Request(`${ORIGIN}/api/auth/github/start`))).status, 404);
  // Eksik tek değişken de kapalı tutar; http kökeni yalnız localhost'ta kabul edilir.
  assert.equal(readConfig({ DATABASE_URL: 'x', APP_ORIGIN: ORIGIN }).enabled, false);
  assert.equal(readConfig({ DATABASE_URL: 'x', APP_ORIGIN: 'http://ornek.com', GITHUB_CLIENT_ID: 'a', GITHUB_CLIENT_SECRET: 'b' }).enabled, false);
  assert.equal(readConfig({ DATABASE_URL: 'x', APP_ORIGIN: 'http://localhost:8000', GITHUB_CLIENT_ID: 'a', GITHUB_CLIENT_SECRET: 'b' }).enabled, true);
});

test('migration bir kez uygulanır, ikinci çalıştırma bir şey yapmaz', async () => {
  assert.deepEqual(await runMigrations(db), []); // kurulumda uygulandı
  assert.equal(await count('schema_migrations'), listMigrations().length);
});

test('yetkilendirme adresi: state, PKCE S256, doğru redirect_uri, e-posta kapsamı yok', async () => {
  const jar = new Jar();
  const start = await call(jar, 'GET', '/api/auth/google/start');
  const u = new URL(start.headers.get('location'));
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.match(u.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  assert.match(u.searchParams.get('state'), /^[A-Za-z0-9_-]{43}$/);
  assert.equal(u.searchParams.get('redirect_uri'), `${ORIGIN}/api/auth/google/callback`);
  assert.equal(u.searchParams.get('scope'), 'openid profile');
  const cookie = start.headers.getSetCookie().find((c) => c.startsWith('__Host-atlas_oauth='));
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Lax/); assert.match(cookie, /Path=\//);
  assert.equal(jar.get('__Host-atlas_oauth'), u.searchParams.get('state'));
  // Veritabanında state'in kendisi değil özeti durur.
  assert.equal(await count('oauth_states', 'WHERE state_hash = $1', [sha256(u.searchParams.get('state'))]), 1);
  assert.equal(await count('oauth_states', 'WHERE state_hash = $1', [u.searchParams.get('state')]), 0);
});

let alice; // GitHub ile giriş yapmış ilk tarayıcı
test('GitHub girişi: hesap açılır, oturum çerezi HttpOnly+Secure+SameSite, sunucuda yalnız özet', async () => {
  alice = new Jar();
  const usersBefore = await count('users');
  const loc = await login(alice, 'github');
  assert.equal(loc, '/ayarlar?hesap=giris');
  assert.equal(await count('users'), usersBefore + 1);
  const token = alice.get(SESSION_COOKIE);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(alice.get('__Host-atlas_oauth'), undefined); // state çerezi temizlendi
  assert.equal(await count('sessions', 'WHERE token_hash = $1', [sha256(token)]), 1);
  assert.equal(await count('sessions', 'WHERE token_hash = $1', [token]), 0);
  assert.equal(fake.state.tokenLog.at(-1).pkceOk, true);
  const m = await me(alice);
  assert.equal(m.user.name, 'alice');
  assert.deepEqual(m.user.providers, ['github']);
  assert.equal(m.csrf, csrfFor(token));
  assert.equal(JSON.stringify(m).includes('ornek.com'), false); // e-posta ne saklanır ne döner
});

test('oturum çerezinin öznitelikleri', async () => {
  const jar = new Jar();
  const start = await call(jar, 'GET', '/api/auth/github/start');
  const back = new URL((await fetch(start.headers.get('location'), { redirect: 'manual' })).headers.get('location'));
  const cb = await call(jar, 'GET', back.pathname + back.search);
  const line = cb.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', `Max-Age=${30 * 86400}`]) assert.ok(line.includes(attr), `${attr} yok: ${line}`);
  assert.equal(/Domain=/i.test(line), false);
});

test('state: çerez yoksa, değiştirilmişse, tekrar kullanılırsa ya da süresi geçtiyse giriş reddedilir', async () => {
  // Başka tarayıcıda başlatılmış akışın dönüşü (giriş CSRF'i): state çerezi yok.
  const attacker = new Jar();
  const start = await call(attacker, 'GET', '/api/auth/github/start');
  const back = new URL((await fetch(start.headers.get('location'), { redirect: 'manual' })).headers.get('location'));
  const victim = new Jar();
  const r1 = await call(victim, 'GET', back.pathname + back.search);
  assert.equal(r1.headers.get('location'), '/ayarlar?hesap=durum');
  assert.equal(victim.get(SESSION_COOKIE), undefined);
  // Değiştirilmiş state
  const loc = await login(new Jar(), 'github', { tamper: (u) => { u.searchParams.set('state', 'x'.repeat(43)); return u; } });
  assert.equal(loc, '/ayarlar?hesap=durum');
  // Tekrar kullanım: aynı dönüş adresi ikinci kez
  const jar = new Jar();
  const s2 = await call(jar, 'GET', '/api/auth/github/start');
  const b2 = new URL((await fetch(s2.headers.get('location'), { redirect: 'manual' })).headers.get('location'));
  const stateCookie = jar.get('__Host-atlas_oauth');
  assert.equal((await call(jar, 'GET', b2.pathname + b2.search)).headers.get('location'), '/ayarlar?hesap=giris');
  const replay = new Jar(); replay.map.set('__Host-atlas_oauth', stateCookie);
  assert.equal((await call(replay, 'GET', b2.pathname + b2.search)).headers.get('location'), '/ayarlar?hesap=durum');
  // Süresi geçmiş state (10 dk)
  const late = new Jar();
  const s3 = await call(late, 'GET', '/api/auth/github/start');
  const b3 = new URL((await fetch(s3.headers.get('location'), { redirect: 'manual' })).headers.get('location'));
  clock += 11 * 60000;
  assert.equal((await call(late, 'GET', b3.pathname + b3.search)).headers.get('location'), '/ayarlar?hesap=durum');
});

test('PKCE: yanlış doğrulayıcı ile kod belirtece çevrilemez', async () => {
  const jar = new Jar();
  const start = await call(jar, 'GET', '/api/auth/github/start');
  const auth = new URL(start.headers.get('location'));
  auth.searchParams.set('code_challenge', 'A'.repeat(43)); // saldırganın araya girip challenge'ı değiştirmesi
  const back = new URL((await fetch(auth, { redirect: 'manual' })).headers.get('location'));
  assert.equal((await call(jar, 'GET', back.pathname + back.search)).headers.get('location'), '/ayarlar?hesap=hata');
  assert.equal(fake.state.tokenLog.at(-1).pkceOk, false);
  assert.equal(jar.get(SESSION_COOKIE), undefined);
});

test('sağlayıcıda iptal: hesap=iptal, oturum açılmaz', async () => {
  fake.state.deny = true;
  try {
    const jar = new Jar();
    assert.equal(await login(jar, 'google'), '/ayarlar?hesap=iptal');
    assert.equal(jar.get(SESSION_COOKIE), undefined);
  } finally { fake.state.deny = false; }
});

test('açık yönlendirme yok: dönüş yolu yalnız sitenin kendi sayfası', async () => {
  for (const bad of ['//kotu.com', 'https://kotu.com', '/api/me', '/\\kotu.com', '/ayarlar?x=1']) {
    assert.equal(await login(new Jar(), 'github', { ret: bad }), '/ayarlar?hesap=giris', bad);
  }
  assert.equal(await login(new Jar(), 'github', { ret: '/konular' }), '/konular?hesap=giris');
});

test('aynı e-postalı Google girişi ayrı hesap açar (sessiz birleştirme yok)', async () => {
  const jar = new Jar();
  assert.equal(await login(jar, 'google'), '/ayarlar?hesap=giris');
  const g = await me(jar);
  assert.deepEqual(g.user.providers, ['google']);
  assert.equal(g.user.name, 'Alice G');
  assert.notEqual(g.csrf, (await me(alice)).csrf);
  const ids = await db.query("SELECT provider, user_id FROM identities WHERE provider_user_id IN ('1001', 'g-2002')");
  assert.equal(new Set(ids.map((r) => r.user_id)).size, 2);
});

test('CSRF: Origin ya da belirteç yoksa/yanlışsa durum değiştiren istek reddedilir', async () => {
  const { csrf } = await me(alice);
  const body = { data: progress({ learned: { x: clock } }) };
  assert.equal((await call(alice, 'POST', '/api/sync', { body })).status, 403);
  assert.equal((await call(alice, 'POST', '/api/sync', { body, csrf: 'yanlis' })).status, 403);
  assert.equal((await call(alice, 'POST', '/api/sync', { body, csrf, origin: 'https://kotu.com' })).status, 403);
  assert.equal((await call(alice, 'POST', '/api/sync', { body, csrf, origin: null })).status, 403);
  assert.equal((await call(alice, 'DELETE', '/api/account', { csrf: 'yanlis' })).status, 403);
  assert.equal((await call(alice, 'POST', '/api/auth/logout', { origin: null })).status, 403);
  // Başka kullanıcının belirteci işe yaramaz
  const other = new Jar(); await login(other, 'github');
  assert.equal((await call(alice, 'POST', '/api/sync', { body, csrf: (await me(other)).csrf })).status, 403);
  assert.equal((await call(new Jar(), 'POST', '/api/sync', { body, csrf })).status, 401);
});

test('senkron: ilk gönderim yereli korur, ikinci cihaz birleşir, mezar taşı ve sıfırlama uygulanır', async () => {
  const { csrf } = await me(alice);
  const t = clock;
  const phone = progress({ learned: { http: t - 5000, dns: t - 4000 }, srs: { http: { box: 2, due: t + DAY, seen: 2, ts: t - 5000 } }, days: { '2026-12-16': { c: 3, t: t - 4000 } } });
  const r1 = await (await call(alice, 'POST', '/api/sync', { body: { data: phone }, csrf })).json();
  assert.equal(r1.rev, 1);
  assert.deepEqual(Object.keys(r1.data.learned).sort(), ['dns', 'http']);
  // Aynı veri tekrar: değişiklik yok, sürüm artmaz
  assert.equal((await (await call(alice, 'POST', '/api/sync', { body: { data: phone }, csrf })).json()).rev, 1);
  // İkinci cihaz (aynı GitHub hesabı): dns işaretini kaldırmış, http kartını daha yeni puanlamış
  const laptop = new Jar(); await login(laptop, 'github');
  const lcsrf = (await me(laptop)).csrf;
  const pc = progress({ removed: { learned: { dns: t - 1000 } }, srs: { http: { box: 1, due: t, seen: 1, ts: t - 500 } }, learned: { css: t - 800 } });
  const r2 = await (await call(laptop, 'POST', '/api/sync', { body: { data: pc }, csrf: lcsrf })).json();
  assert.equal(r2.rev, 2);
  assert.deepEqual(Object.keys(r2.data.learned).sort(), ['css', 'http']);
  assert.equal(r2.data.srs.http.ts, t - 500);
  // Telefon eski verisini tekrar gönderse de dns geri gelmez
  const r3 = await (await call(alice, 'POST', '/api/sync', { body: { data: phone }, csrf })).json();
  assert.equal(r3.data.learned.dns, undefined);
  // Sıfırlama: laptop sıfırlar; telefonun eski ilerlemesi geri gelmez
  const r4 = await (await call(laptop, 'POST', '/api/sync', { body: { data: progress({ resetAt: t }) }, csrf: lcsrf })).json();
  assert.deepEqual(r4.data.learned, {});
  const r5 = await (await call(alice, 'POST', '/api/sync', { body: { data: phone }, csrf })).json();
  assert.deepEqual(r5.data.learned, {});
  assert.deepEqual(r5.data.days, {});
  const g = await (await call(alice, 'GET', '/api/sync')).json();
  assert.equal(g.rev, r4.rev);
  assert.equal(g.data.resetAt, t);
});

test('doğrulama: boyut sınırı, içerik türü, bozuk JSON, şema dışı veri, eski sürüm göçü', async () => {
  const { csrf } = await me(alice);
  const big = JSON.stringify({ data: { learned: {} }, pad: 'x'.repeat(MAX_SYNC_BYTES) });
  assert.equal((await call(alice, 'POST', '/api/sync', { body: big, csrf, headers: { 'content-type': 'application/json' } })).status, 413);
  assert.equal((await call(alice, 'POST', '/api/sync', { body: '{}', csrf, headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await call(alice, 'POST', '/api/sync', { body: '{bozuk', csrf, headers: { 'content-type': 'application/json' } })).status, 400);
  const bad = [
    { data: { learned: { a: 'x' } } },
    { data: { srs: { a: { box: 99, due: 1, seen: 1 } } } },
    { data: { version: SCHEMA_VERSION + 1 } },
    { data: { days: { '2026-02-30': { c: 1 } } } },
    { data: { learned: { constructor: 5 } } },
    { data: {}, fazladan: 1 },
    { data: { learned: Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`k${i}`, 1])) } },
  ];
  for (const body of bad) {
    const res = await call(alice, 'POST', '/api/sync', { body, csrf });
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal((await res.json()).error, 'invalid');
  }
  // Sürümsüz (v1) veri kabul edilir ve göçer
  const ok = await call(alice, 'POST', '/api/sync', { body: { data: { learned: { eski: clock + 1 } } }, csrf });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).data.version, SCHEMA_VERSION);
});

test('bağlama: yalnız oturum + CSRF ile, açık istekle; başkasına ait kimlik bağlanmaz', async () => {
  const jar = new Jar();
  fake.state.as.github = { id: 3003, login: 'bora', email: 'bora@ornek.com' };
  fake.state.as.google = { sub: 'g-3003', name: 'Bora', email: 'bora@ornek.com' };
  await login(jar, 'github');
  const { csrf } = await me(jar);
  assert.equal(await login(jar, 'google', { link: true }), '/ayarlar?hesap=oturum'); // CSRF yok
  assert.equal(await login(new Jar(), 'google', { link: true, csrf }), '/ayarlar?hesap=oturum'); // oturum yok
  assert.equal(await login(jar, 'google', { link: true, csrf }), '/ayarlar?hesap=baglandi');
  assert.deepEqual((await me(jar)).user.providers, ['github', 'google']);
  // Google ile ayrı tarayıcıda giriş aynı hesabı açar
  const g = new Jar(); await login(g, 'google');
  assert.equal((await me(g)).user.name, 'bora');
  // Alice'in Google kimliği (g-2002) zaten ayrı bir hesapta: Bora'ya bağlanamaz
  fake.state.as.google = { sub: 'g-2002', name: 'Alice G', email: 'ayni@ornek.com' };
  const bora = new Jar(); fake.state.as.github = { id: 4004, login: 'can' }; await login(bora, 'github');
  assert.equal(await login(bora, 'google', { link: true, csrf: (await me(bora)).csrf }), '/ayarlar?hesap=baska-hesap');
  fake.state.as.github = { id: 1001, login: 'alice', email: 'ayni@ornek.com' };
});

test('oturum süresi: 15 günden az kalınca /api/me uzatır, 30 gün sonra geçersiz', async () => {
  const jar = new Jar();
  await login(jar, 'github');
  clock += 10 * DAY;
  assert.equal((await call(jar, 'GET', '/api/me')).headers.getSetCookie().length, 0);
  clock += 6 * DAY; // 14 gün kaldı
  const renewed = await call(jar, 'GET', '/api/me');
  assert.equal(renewed.headers.getSetCookie().length, 1);
  clock += 29 * DAY; // uzatmadan 29 gün sonra hâlâ geçerli
  assert.ok((await me(jar)).user);
  clock += 31 * DAY;
  assert.equal((await me(jar)).user, null);
  assert.equal((await call(jar, 'GET', '/api/sync')).status, 401);
});

test('çıkış: oturum satırı silinir, çerez temizlenir', async () => {
  const jar = new Jar();
  await login(jar, 'github');
  const token = jar.get(SESSION_COOKIE);
  const { csrf } = await me(jar);
  const res = await call(jar, 'POST', '/api/auth/logout', { csrf });
  assert.equal(res.status, 204);
  assert.equal(jar.get(SESSION_COOKIE), undefined);
  assert.equal(await count('sessions', 'WHERE token_hash = $1', [sha256(token)]), 0);
  // Çalınmış eski çerez de artık işe yaramaz
  const stolen = new Jar(); stolen.map.set(SESSION_COOKIE, token);
  assert.equal((await me(stolen)).user, null);
});

test('hesabı sil: kullanıcı, kimlikler, oturumlar ve sunucudaki ilerleme gider', async () => {
  fake.state.as.github = { id: 5005, login: 'deniz' };
  const a = new Jar(); await login(a, 'github');
  const b = new Jar(); await login(b, 'github'); // ikinci cihaz
  const { csrf } = await me(a);
  await call(a, 'POST', '/api/sync', { body: { data: progress({ learned: { x: clock } }) }, csrf });
  const [{ user_id: uid }] = await db.query("SELECT user_id FROM identities WHERE provider = 'github' AND provider_user_id = '5005'");
  assert.equal(await count('progress', 'WHERE user_id = $1', [uid]), 1);
  const res = await call(a, 'DELETE', '/api/account', { csrf });
  assert.equal(res.status, 204);
  assert.equal(a.get(SESSION_COOKIE), undefined);
  for (const table of ['users', 'identities', 'sessions', 'progress']) {
    assert.equal(await count(table, table === 'users' ? 'WHERE id = $1' : 'WHERE user_id = $1', [uid]), 0, table);
  }
  assert.equal((await me(b)).user, null); // diğer cihazın oturumu da kapandı
  // Aynı GitHub kimliğiyle yeniden giriş yeni, boş bir hesap açar
  const c = new Jar(); await login(c, 'github');
  assert.equal((await (await call(c, 'GET', '/api/sync')).json()).rev, 0);
  fake.state.as.github = { id: 1001, login: 'alice', email: 'ayni@ornek.com' };
});

test('yönlendirme: bilinmeyen yol 404, yanlış yöntem 405, kapalı sağlayıcı 404', async () => {
  assert.equal((await call(null, 'GET', '/api/yok')).status, 404);
  const r = await call(null, 'PUT', '/api/sync');
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET, POST');
  assert.equal((await call(null, 'GET', '/api/auth/twitter/start')).status, 404);
  const onlyGh = createApp({ config: readConfig({ DATABASE_URL: 'x', APP_ORIGIN: ORIGIN, GITHUB_CLIENT_ID: 'a', GITHUB_CLIENT_SECRET: 'b' }), db, log: quiet });
  assert.equal((await onlyGh(new Request(`${ORIGIN}/api/auth/google/start`))).status, 404);
  assert.deepEqual((await (await onlyGh(new Request(`${ORIGIN}/api/me`))).json()).providers, [{ id: 'github', label: 'GitHub' }]);
  // Her API yanıtı önbelleğe alınmaz
  assert.equal((await call(null, 'GET', '/api/me')).headers.get('cache-control'), 'no-store');
});


test('hız sınırı: giriş IP başına, aşınca Ayarlar açıklamayla döner; başka IP ve yeni pencere etkilenmez; IP saklanmaz', async () => {
  const limited = createApp({ config, db, providerOverrides: fake.overrides, now: () => new Date(clock), log: quiet,
    limits: { auth: { max: 4, windowMs: 10 * 60000 } } });
  const ip = { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' };
  clock = Math.ceil(clock / (10 * 60000)) * 10 * 60000 + 1000; // pencere başı: test pencere sınırına denk gelmesin
  // Bir giriş = start + callback = 2 istek; 4 istek hakkı iki girişe yeter.
  assert.equal(await login(new Jar(), 'github', { via: limited, headers: ip }), '/ayarlar?hesap=giris');
  assert.equal(await login(new Jar(), 'github', { via: limited, headers: ip }), '/ayarlar?hesap=giris');
  const blocked = await call(new Jar(), 'GET', '/api/auth/github/start', { via: limited, headers: ip });
  assert.equal(blocked.status, 302);
  assert.equal(blocked.headers.get('location'), '/ayarlar?hesap=yavas');
  // Başka IP etkilenmez
  assert.equal(await login(new Jar(), 'github', { via: limited, headers: { 'x-forwarded-for': '198.51.100.2' } }), '/ayarlar?hesap=giris');
  // Veritabanında IP'nin kendisi yok, yalnız özet
  const rows = await db.query('SELECT key_hash FROM rate_limits');
  assert.ok(rows.length > 0);
  assert.equal(rows.some((r) => r.key_hash.includes('203.0.113.7')), false);
  // Pencere geçince yeniden açılır; eski pencere satırları temizlenir
  clock += 10 * 60000;
  assert.equal(await login(new Jar(), 'github', { via: limited, headers: ip }), '/ayarlar?hesap=giris');
  assert.equal(await count('rate_limits', 'WHERE expires_at <= $1', [new Date(clock)]), 0);
});

test('hız sınırı: senkron ve hesap silme hesap başına, 429 + Retry-After; başka hesap etkilenmez', async () => {
  const limited = createApp({ config, db, providerOverrides: fake.overrides, now: () => new Date(clock), log: quiet,
    limits: { sync: { max: 3, windowMs: 60000 }, account: { max: 1, windowMs: 3600000 } } });
  clock = Math.ceil(clock / 3600000) * 3600000 + 1000;
  const jar = new Jar(); await login(jar, 'github');
  const { csrf } = await me(jar);
  const body = { data: progress({ learned: { hiz: clock } }) };
  assert.equal((await call(jar, 'GET', '/api/sync', { via: limited })).status, 200);
  assert.equal((await call(jar, 'POST', '/api/sync', { body, csrf, via: limited })).status, 200);
  assert.equal((await call(jar, 'POST', '/api/sync', { body, csrf, via: limited })).status, 200);
  const r = await call(jar, 'POST', '/api/sync', { body, csrf, via: limited });
  assert.equal(r.status, 429);
  assert.equal((await r.json()).error, 'rate_limited');
  const ra = Number(r.headers.get('retry-after'));
  assert.ok(ra >= 1 && ra <= 60, `Retry-After: ${ra}`);
  // Başka hesap kendi kotasını kullanır
  fake.state.as.github = { id: 6006, login: 'ece' };
  const other = new Jar(); await login(other, 'github');
  assert.equal((await call(other, 'GET', '/api/sync', { via: limited })).status, 200);
  fake.state.as.github = { id: 1001, login: 'alice', email: 'ayni@ornek.com' };
  // Hesap silme: sınır CSRF denetiminden önce sayılır (yanlış belirteçle deneme de kotadan düşer)
  assert.equal((await call(other, 'DELETE', '/api/account', { csrf: 'yanlis', via: limited })).status, 403);
  assert.equal((await call(other, 'DELETE', '/api/account', { csrf: (await me(other)).csrf, via: limited })).status, 429);
  assert.ok((await me(other)).user, 'hesap silinmemeli');
  // Pencere geçince açılır
  clock += 3600000;
  assert.equal((await call(other, 'DELETE', '/api/account', { csrf: (await me(other)).csrf, via: limited })).status, 204);
});

test('günlük sayılar: iki cihaz aynı gün toplanır, aynı veri tekrar gelince çift sayılmaz, eski (v3) sayı korunur', async () => {
  fake.state.as.github = { id: 7007, login: 'fatma' };
  const jar = new Jar(); await login(jar, 'github');
  fake.state.as.github = { id: 1001, login: 'alice', email: 'ayni@ornek.com' };
  const { csrf } = await me(jar);
  const push = async (data) => (await (await call(jar, 'POST', '/api/sync', { body: { data }, csrf })).json()).data;
  const k = '2026-12-20';
  // Eski sürümden kalan kayıt: cihazı belli değil (v3), 4 kart
  await push({ version: 3, days: { [k]: { c: 4, ck: 2, t: clock } } });
  // Telefon: eski 4 karta ek 3 kart; bilgisayar: 5 kart (eski veriyi görmemiş)
  const phone = progress({ days: { [k]: { c: 7, ck: 3, t: clock + 10, n: { telefon0001: { c: 3, ck: 1 } } } } });
  const laptop = progress({ days: { [k]: { c: 5, q: 2, qk: 1, t: clock + 20, n: { bilgisayar01: { c: 5, q: 2, qk: 1 } } } } });
  await push(phone);
  let d = (await push(laptop)).days[k];
  assert.equal(d.c, 4 + 3 + 5);
  assert.equal(d.ck, 2 + 1);
  assert.equal(d.q, 2);
  // Aynı veriler tekrar: değişmez
  await push(phone); await push(laptop);
  d = (await push(phone)).days[k];
  assert.equal(d.c, 12);
  assert.deepEqual(Object.keys(d.n).sort(), ['bilgisayar01', 'telefon0001']);
  // Telefon aynı gün 1 kart daha: yalnız 1 artar
  d = (await push(progress({ days: { [k]: { c: 8, ck: 3, t: clock + 30, n: { telefon0001: { c: 4, ck: 1 } } } } }))).days[k];
  assert.equal(d.c, 13);
  // Bozuk cihaz kimliği ve çok fazla cihaz reddedilir
  for (const bad of [{ [k]: { c: 1, n: { 'kısa': { c: 1 } } } }, { [k]: { n: Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`cihaz${String(i).padStart(5, '0')}`, { c: 1 }])) } }]) {
    assert.equal((await call(jar, 'POST', '/api/sync', { body: { data: progress({ days: bad }) }, csrf })).status, 400);
  }
});

test('otomatik migration: env açıkken ilk istek şemayı kurar, eşzamanlı istekler tek kez uygular, sonraki istek atlar', async () => {
  const fresh = await createMemoryDb();
  let queries = 0;
  const counted = { ...fresh, query: (t, p) => { queries++; return fresh.query(t, p); } };
  const a1 = createApp({ config, db: counted, log: quiet, autoMigrate: true });
  const a2 = createApp({ config, db: counted, log: quiet, autoMigrate: true });
  const reqs = [a1, a2, a1, a2].map((h) => h(new Request(`${ORIGIN}/api/me`)));
  const res = await Promise.all(reqs);
  for (const r of res) assert.equal(r.status, 200);
  const names = (await fresh.query('SELECT name FROM schema_migrations ORDER BY name')).map((r) => r.name);
  assert.deepEqual(names, listMigrations().map((m) => m.name));
  // İkinci örnek ve elle çalıştırma da bir şey yapmaz
  assert.deepEqual(await Promise.all([runMigrations(fresh), runMigrations(fresh)]), [[], []]);
  // Sıcak örnek: sonraki istekte migration sorgusu yok
  const before = queries;
  await a1(new Request(`${ORIGIN}/api/me`));
  assert.equal(queries - before, 0, `ek sorgu: ${queries - before}`); // çerezsiz /api/me veritabanına gitmez; migration da gitmemeli
  await fresh.end();
});

test('otomatik migration hatası: 503 + Retry-After, sonraki istek yeniden dener; env yokken hiç çalışmaz', async () => {
  const fresh = await createMemoryDb();
  let fail = true;
  const flaky = { ...fresh, tx: (fn) => (fail ? Promise.reject(new Error('bağlantı yok')) : fresh.tx(fn)) };
  const h = createApp({ config, db: flaky, log: quiet, autoMigrate: true });
  const r1 = await h(new Request(`${ORIGIN}/api/me`));
  assert.equal(r1.status, 503);
  assert.equal(r1.headers.get('retry-after'), '5');
  fail = false;
  assert.equal((await h(new Request(`${ORIGIN}/api/me`))).status, 200);
  assert.equal(Number((await fresh.query('SELECT count(*)::int AS n FROM schema_migrations'))[0].n), listMigrations().length);
  await fresh.end();
  // Env yok: veritabanı verilmez, migration denenmez, davranış aynı
  const off = createApp({ config: readConfig({}), autoMigrate: true });
  assert.deepEqual(await (await off(new Request(`${ORIGIN}/api/me`))).json(), { enabled: false });
});

// ---------- Çalıştır ----------
await runMigrations(db);
for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.error('  HATA ' + name + '\n' + (e.stack || e.message)); process.exitCode = 1; }
}
await fake.close();
await db.end();
console.log(`\n${passed}/${tests.length} test geçti.`);
