// Tarayıcı duman testi: siteyi yerel sunucuda (scripts/serve.mjs, Vercel kurallarıyla) headless Chrome ile açar.
// 1) Her yolun DOM'u ve konsol çıktısı; eski # adreslerinin yeni yola çevrilmesi.
// 2) Sunucu yanıtları: derin bağlantı 200, bilinmeyen yol ve eksik dosya 404, sondaki / yönlendirmesi.
// 3) DevTools protokolüyle: uygulama içi gezinme, geri/ileri, kaydırma, odak, sayfa içi çapa, tanıtım turu;
//    ardından sunucu kapatılıp çevrimdışı derin bağlantılar (service worker kabuğu).
// Kullanım: node scripts/smoke.mjs   (Chrome: CHROME_PATH ya da yaygın yollar)
// Bağımlılık yok; yalnız Node yerleşikleri (Node 22+: yerleşik WebSocket).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, startServer } from './serve.mjs';

const SITE = 'https://fullstack-atlas.vercel.app';
const CHROME_TIMEOUT_MS = 90000;

// stderr'de görülse de hata sayılmayan satırlar.
const HARMLESS = [/beforeinstallprompt/i];

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function decode(s) {
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

// ---------- Chrome ----------
function findChrome() {
  const env = process.env.CHROME_PATH;
  if (env) return fs.existsSync(env) ? env : null;
  const candidates = [];
  if (process.platform === 'win32') {
    for (const base of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
      if (!base) continue;
      candidates.push(path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(path.join(base, 'Chromium', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome'];
    for (const dir of (process.env.PATH || '').split(path.delimiter)) {
      for (const n of names) candidates.push(path.join(dir, n));
    }
    candidates.push('/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium');
  }
  return candidates.find((c) => { try { return fs.statSync(c).isFile(); } catch { return false; } }) || null;
}

function runChrome(chrome, url) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-smoke-'));
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox',
    '--virtual-time-budget=15000',
    '--enable-logging=stderr', '--v=0',
    '--no-first-run', '--no-default-browser-check',
    `--user-data-dir=${profile}`,
    '--dump-dom', url,
  ];
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let timedOut = false;
    let child;
    const cleanup = () => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* geçici dizin, önemsiz */ } };
    try {
      child = spawn(chrome, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { cleanup(); resolve({ out, err: String(e), code: -1, timedOut }); return; }
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, CHROME_TIMEOUT_MS);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); cleanup(); resolve({ out, err: err + String(e), code: -1, timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); cleanup(); resolve({ out, err, code, timedOut }); });
  });
}

// ---------- Yollar ve beklentiler ----------
// view: <main data-view> değeri (dizi ise biri); h1: #pageTitle metninde aranan desen; canon: canonical bağlantının yolu.
function fixtures() {
  const catalog = readJson('content/catalog.json');
  const paths = readJson('content/paths.json').paths;
  const [cat, cat2] = catalog.categories;
  const { projects } = readJson('content/projects.json');
  return { cat, cat2, term: cat.terms[0], term2: cat2.terms[cat2.terms.length - 1], first: paths[0], last: paths[paths.length - 1], catalog, projects };
}

function buildRoutes() {
  const { cat, term, first, projects } = fixtures();
  const T = (s) => new RegExp(escapeRe(s));
  return [
    { url: '/', view: ['home', 'intro'] },
    { url: '/tanitim', view: 'intro', h1: /terim/i, canon: '/tanitim' },
    { url: '/ayarlar', view: 'settings', h1: /^Ayarlar$/, canon: '/ayarlar' },
    { url: '/gizlilik', view: 'privacy', h1: /^Gizlilik$/, canon: '/gizlilik' },
    { url: '/konular', view: 'topics', h1: /^Konular$/, canon: '/konular' },
    { url: `/konu/${cat.id}`, view: 'cat', h1: T(cat.title), canon: `/konu/${cat.id}` },
    { url: `/terim/${term.id}`, view: 'term', h1: T(term.term), canon: `/terim/${term.id}` },
    { url: '/kartlar', view: 'cards', h1: /^Kartlar/, canon: '/kartlar' },
    { url: `/kartlar/${cat.id}`, view: 'cards', h1: /^Kartlar/, canon: `/kartlar/${cat.id}` },
    { url: '/test', view: 'quiz', h1: /^Test$/, canon: '/test' },
    { url: `/test/${cat.id}`, view: 'quiz', h1: /^Test$/, canon: `/test/${cat.id}` },
    { url: '/mulakat', view: 'interview', h1: /^Mülakat$/, canon: '/mulakat' },
    { url: `/mulakat/${cat.id}`, view: 'interview', h1: /^Mülakat$/, canon: `/mulakat/${cat.id}` },
    { url: '/arama', view: 'search', h1: /^Ara$/, canon: '/arama' },
    { url: '/rotalar', view: 'paths', h1: /^Rotalar$/, canon: '/rotalar' },
    { url: `/rota/${first.id}`, view: 'path', h1: T(first.title), canon: `/rota/${first.id}` },
    { url: '/projeler', view: 'projects', h1: /^Projeler$/, canon: '/projeler' },
    ...projects.map((p) => ({ url: `/proje/${p.id}`, view: 'project', h1: T(p.title), canon: `/proje/${p.id}` })),
    { url: '/proje/yok-boyle-bir-proje', view: 'missing', h1: /rafta yok/i },
    { url: '/terim/yok-boyle-bir-terim', view: 'missing', h1: /rafta yok/i },
    { url: '/konular#main', view: 'topics', h1: /^Konular$/, canon: '/konular' },
    // Eski hash adresleri yeni yola çevrilir.
    { url: '/#konular', view: 'topics', h1: /^Konular$/, canon: '/konular' },
    { url: `/#k-${cat.id}`, view: 'cat', h1: T(cat.title), canon: `/konu/${cat.id}` },
    { url: `/#t-${term.id}`, view: 'term', h1: T(term.term), canon: `/terim/${term.id}` },
    { url: `/#kartlar-${cat.id}`, view: 'cards', canon: `/kartlar/${cat.id}` },
    { url: `/#test-${cat.id}`, view: 'quiz', canon: `/test/${cat.id}` },
    { url: `/#mulakat-${cat.id}`, view: 'interview', canon: `/mulakat/${cat.id}` },
    { url: `/#rota-${first.id}`, view: 'path', canon: `/rota/${first.id}` },
    { url: '/#rotalar', view: 'paths', canon: '/rotalar' },
    { url: '/#gizlilik', view: 'privacy', canon: '/gizlilik' },
    { url: '/#tanitim', view: 'intro', canon: '/tanitim' },
    { url: '/index.html#ayarlar', view: 'settings', canon: '/ayarlar' },
  ];
}
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function checkRoute(route, res) {
  const problems = [];
  if (res.timedOut) problems.push(`Chrome ${CHROME_TIMEOUT_MS / 1000} sn içinde bitmedi`);
  else if (res.code !== 0) problems.push(`Chrome çıkış kodu ${res.code}`);

  // Konsol: Uncaught ya da CONSOLE seviyesinde ERROR (zararsızlar hariç).
  for (const line of res.err.split(/\r?\n/)) {
    if (!line || HARMLESS.some((re) => re.test(line))) continue;
    if (/Uncaught/.test(line) || (line.includes('CONSOLE') && /\b(ERROR|FATAL)\b/.test(line.split('CONSOLE')[0]))) {
      problems.push(`konsol: ${line.trim().slice(0, 240)}`);
    }
  }

  const dom = res.out;
  if (!dom.trim()) { problems.push('DOM boş'); return problems; }
  // <noscript> metni ve gövde dışı kısımlar sayılmasın: yalnız <main> içi.
  const mainMatch = dom.match(/<main\b[^>]*>([\s\S]*?)<\/main>/);
  const mainHtml = mainMatch ? mainMatch[1] : dom;
  if (/Atlas açılıyor/.test(mainHtml)) problems.push('"Atlas açılıyor" yükleme metni hâlâ duruyor');
  if (/Atlas yüklenemedi/.test(dom)) problems.push('"Atlas yüklenemedi" görünüyor');

  const viewMatch = dom.match(/<main\b[^>]*\sdata-view="([^"]*)"/);
  const view = viewMatch ? viewMatch[1] : null;
  const wanted = [].concat(route.view);
  if (!wanted.includes(view)) problems.push(`beklenen görünüm ${wanted.join('|')}, bulunan ${view ?? 'yok'}`);
  if (route.h1) {
    const h1 = mainHtml.match(/<h1\b[^>]*id="pageTitle"[^>]*>([\s\S]*?)<\/h1>/);
    const text = h1 ? decode(h1[1]) : null;
    if (text === null) problems.push('#pageTitle başlığı yok');
    else if (!route.h1.test(text)) problems.push(`başlık ${route.h1} ile eşleşmedi: "${text.slice(0, 80)}"`);
  }
  if (route.canon) {
    const m = dom.match(/<link rel="canonical" href="([^"]*)"/);
    if (!m || m[1] !== SITE + route.canon) problems.push(`adres ${route.canon} olmalıydı (canonical: ${m ? m[1] : 'yok'})`);
  }
  // Uygulama içi bağlantılar # ile değil yol ile yazılmalı ("İçeriğe geç" çapası hariç).
  const hashLinks = [...dom.matchAll(/<a\b[^>]*\shref="(#[^"]*)"/g)].map((x) => x[1]).filter((h) => h !== '#main');
  if (hashLinks.length) problems.push(`# bağlantı kaldı: ${[...new Set(hashLinks)].slice(0, 5).join(', ')}`);
  return problems;
}

// ---------- Sunucu yanıtları ----------
async function checkHttp(base) {
  const { term } = fixtures();
  const cases = [
    { url: `/terim/${term.id}`, status: 200, body: /<main id="main"/ },
    { url: '/konular', status: 200, body: /<main id="main"/ },
    { url: '/test', status: 200, body: /<main id="main"/ },
    { url: '/projeler', status: 200, body: /<main id="main"/ },
    { url: '/proje/gorev-api', status: 200, body: /<main id="main"/ },
    { url: '/content/projects/gorev-api/server.mjs', status: 200, type: /javascript/ },
    { url: '/yok-boyle-bir-sayfa', status: 404, body: /rafta yok/ },
    { url: '/konu/a/b', status: 404, body: /rafta yok/ },
    { url: '/assets/js/yok.js', status: 404 },
    { url: '/content/yok.json', status: 404 },
    { url: '/konular/', status: 308, location: '/konular' },
    { url: '/content/catalog.json', status: 200, type: /json/ },
    { url: '/sw.js', status: 200, type: /javascript/ },
  ];
  const failures = [];
  for (const c of cases) {
    const res = await fetch(base + c.url, { redirect: 'manual' });
    const text = await res.text();
    const bad = [];
    if (res.status !== c.status) bad.push(`durum ${res.status}, beklenen ${c.status}`);
    if (c.body && !c.body.test(text)) bad.push(`gövdede ${c.body} yok`);
    if (c.type && !c.type.test(res.headers.get('content-type') || '')) bad.push(`tür ${res.headers.get('content-type')}`);
    if (c.location && res.headers.get('location') !== c.location) bad.push(`yönlendirme ${res.headers.get('location')}`);
    console.log(`${bad.length ? 'FAIL' : 'ok  '} HTTP ${c.url} -> ${res.status}`);
    for (const b of bad) console.log(`     - ${b}`);
    if (bad.length) failures.push(c.url);
  }
  return failures.length;
}

// ---------- DevTools protokolü ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchDebugChrome(chrome) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-cdp-'));
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('DevTools adresi 30 sn içinde gelmedi')), 30000);
    child.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); resolve(m[1]); }
    });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Chrome kapandı (${code})`)); });
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('DevTools bağlantısı açılamadı')); });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
    } else for (const l of listeners) l(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const close = async () => {
    try { await send('Browser.close'); } catch { /* zaten kapalı */ }
    try { ws.close(); } catch { /* önemsiz */ }
    await new Promise((r) => { if (child.exitCode !== null) r(); else { child.once('exit', r); setTimeout(() => { child.kill('SIGKILL'); r(); }, 5000); } });
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* geçici dizin */ }
  };
  return { send, listeners, close };
}

async function openPage(cdp) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const errors = [];
  cdp.listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push((d.exception && d.exception.description) || d.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  });
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.enable', {}, sessionId);
  const ev = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  };
  const waitFor = async (expression, what, ms = 15000) => {
    const end = Date.now() + ms;
    let last;
    while (Date.now() < end) {
      try { last = await ev(expression); if (last) return last; } catch (e) { last = e.message; }
      await sleep(100);
    }
    throw new Error(`${what} gerçekleşmedi (son değer: ${JSON.stringify(last)})`);
  };
  const goto = async (url) => {
    const r = await cdp.send('Page.navigate', { url }, sessionId);
    if (r.errorText) throw new Error(`${url} açılamadı: ${r.errorText}`);
    await waitFor("document.readyState === 'complete' && !!document.querySelector('main[data-view]')", `${url} yüklenmesi`);
  };
  const state = () => ev(`({ path: location.pathname, hash: location.hash, view: document.querySelector('main').dataset.view,
    title: document.title, h1: (document.getElementById('pageTitle') || {}).textContent || '', active: document.activeElement && document.activeElement.id,
    y: Math.round(scrollY), mark: window.__mark || 0, dialog: document.body.classList.contains('has-dialog'),
    canon: document.querySelector('link[rel=canonical]').getAttribute('href') })`);
  return { ev, waitFor, goto, state, errors };
}

/** Uygulama içi gezinme, geçmiş, kaydırma, odak, çapa, tur; ardından çevrimdışı derin bağlantılar. */
async function interactive(chrome, base, server) {
  const { cat, cat2, term2, last, catalog, projects } = fixtures();
  const proj = projects[0];
  const fileCount = projects.reduce((n, x) => n + x.files.length, 0);
  const version = (fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1];
  const results = [];
  const cdp = await launchDebugChrome(chrome);
  const check = async (name, fn) => {
    try { await fn(); results.push([name, null]); console.log(`ok   ${name}`); }
    catch (e) { results.push([name, e.message]); console.log(`FAIL ${name}\n     - ${e.message}`); }
  };
  const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
  try {
    const p = await openPage(cdp);
    const click = (sel) => p.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('öğe yok: ' + ${JSON.stringify(sel)}); el.click(); return true; })()`);

    await check('ilk ziyaret: kök adres tanıtıma gider, Başla turu açar, tur rotaya götürür', async () => {
      await p.goto(base + '/');
      let s = await p.state();
      expect(s.view === 'intro' && s.path === '/tanitim', `tanıtım beklendi: ${s.view} ${s.path}`);
      await click('[data-intro="start"]');
      await p.waitFor("location.pathname === '/' && document.querySelector('main').dataset.view === 'home' && document.body.classList.contains('has-dialog')", 'Bugün + tur');
      await p.waitFor("(() => { const n = document.querySelector('[data-tour=next]'); if (n) { n.click(); return false; } return !!document.querySelector('[data-tour=start]'); })()", 'turun son adımı');
      await click('[data-tour="start"]');
      await p.waitFor("document.querySelector('main').dataset.view === 'path'", 'rota sayfası');
      s = await p.state();
      expect(s.path === '/rota/web-temelleri' && !s.dialog && s.active === 'pageTitle', `rota/odak: ${JSON.stringify(s)}`);
    });

    await check('bağlantı tıklaması sayfayı yenilemeden açar; başlık, adres, odak ve kaydırma doğru', async () => {
      await p.goto(base + '/konular');
      await p.ev('window.__mark = 1; scrollTo(0, 400); true');
      const y = (await p.state()).y;
      await click(`main a[href="/konu/${cat.id}"]`);
      await p.waitFor("document.querySelector('main').dataset.view === 'cat'", 'konu sayfası');
      const s = await p.state();
      expect(s.mark === 1, 'sayfa yeniden yüklendi');
      expect(s.path === `/konu/${cat.id}`, `adres ${s.path}`);
      expect(s.title === `${cat.title} | Fullstack Atlas`, `başlık "${s.title}"`);
      expect(s.canon === `${SITE}/konu/${cat.id}`, `canonical ${s.canon}`);
      expect(s.active === 'pageTitle', `odak ${s.active}`);
      expect(s.y === 0, `kaydırma ${s.y}`);
      await p.ev('history.back(); true');
      await p.waitFor("document.querySelector('main').dataset.view === 'topics'", 'geri: Konular');
      const b = await p.state();
      expect(b.path === '/konular' && b.mark === 1 && b.title === 'Konular | Fullstack Atlas', `geri: ${JSON.stringify(b)}`);
      expect(Math.abs(b.y - y) <= 2, `geri dönüşte kaydırma ${b.y}, beklenen ${y}`);
      await p.ev('history.forward(); true');
      await p.waitFor(`location.pathname === '/konu/${cat.id}' && document.querySelector('main').dataset.view === 'cat'`, 'ileri: konu');
    });

    await check('"İçeriğe geç" çapası sayfayı yeniden çizmeden ana içeriğe odaklanır', async () => {
      await p.ev("document.getElementById('pageTitle').dataset.same = '1'; true");
      await click('a.skip');
      await p.waitFor("location.hash === '#main' && document.activeElement.id === 'main'", 'odak #main');
      const s = await p.state();
      expect(s.path === `/konu/${cat.id}` && s.mark === 1, `çapa: ${JSON.stringify(s)}`);
      expect(await p.ev("document.getElementById('pageTitle').dataset.same === '1'"), 'sayfa yeniden çizildi');
    });

    await check('oturum içinde eski # adresi yeni yola çevrilir', async () => {
      await p.goto(base + '/');
      await p.ev("location.hash = '#rotalar'; true");
      await p.waitFor("location.pathname === '/rotalar' && document.querySelector('main').dataset.view === 'paths'", '/rotalar');
      expect((await p.state()).hash === '', 'hash kalmadı olmalı');
    });

    await check('"/" kısayolu aramayı açar; destede seçim adresi değiştirir ve odak seçim kutusunda kalır', async () => {
      await p.ev("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })); true");
      await p.waitFor("location.pathname === '/arama' && document.querySelector('main').dataset.view === 'search'", '/arama');
      await p.goto(base + '/kartlar');
      await p.ev(`(() => { const s = document.getElementById('deck'); s.focus(); s.value = ${JSON.stringify(cat2.id)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await p.waitFor(`location.pathname === '/kartlar/${cat2.id}' && document.activeElement.id === 'deck'`, `/kartlar/${cat2.id} + odak`);
    });

    await check('testte soru sayısı ve zorluk seçilir; odak seçimde kalır, ok tuşu soru atlatmaz', async () => {
      await p.goto(base + '/test');
      await p.waitFor("!!document.querySelector('.option')", 'ilk soru');
      const count = () => p.ev("(document.querySelector('.quiz-count') || {}).textContent || ''");
      expect((await count()).trim().endsWith('/ 10'), `varsayılan: ${await count()}`);
      await p.ev("(() => { const i = document.querySelector('input[name=qCount][value=\"5\"]'); i.focus(); i.click(); return true; })()");
      expect((await count()).trim().endsWith('/ 5'), `5 soru: ${await count()}`);
      await click('input[name=qLevel][value="ileri"]');
      await p.waitFor("!!document.querySelector('.option')", 'ileri seviye soru');
      expect(await p.ev("document.querySelector('.quiz-chips').textContent.includes('· ileri')"), 'soru ileri seviye değil');
      expect(await p.ev("document.getElementById('quizLive').textContent.includes('zorluk İleri')"), 'duyuru yok');
      await click('[data-opt="0"]');
      await p.ev("(() => { const i = document.querySelector('input[name=qLevel]:checked'); i.focus(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return true; })()");
      expect((await count()).includes('1 / 5'), `ok tuşu soru atlattı: ${await count()}`);
    });

    await check('mülakat puanı eşleşen ve kaçırılan kavramları ayrı listeler', async () => {
      await p.goto(base + '/mulakat');
      await click('#ivForm [type="submit"]');
      await p.waitFor("!!document.getElementById('ivText')", 'mülakat sorusu');
      await p.ev("document.getElementById('ivText').value = 'kısa bir cevap'; document.getElementById('ivAnswer').requestSubmit(); true");
      const text = await p.ev("document.querySelector('.iv-result').textContent");
      expect(/Eşleşen kavramlar/.test(text) && /Kaçırılan kavramlar/.test(text), text.slice(0, 200));
      expect(await p.ev("document.getElementById('ivLive').textContent.includes('Kaçırılan kavramlar:')"), 'duyuruda kaçırılanlar yok');
    });

    await check('proje aşaması işaretlenir, yenilemede kalır, yedeğe girer; örnek dosya açılır', async () => {
      await p.goto(base + `/proje/${proj.id}`);
      const stage = `input[data-stage="${proj.stages[0].id}"]`;
      await click(stage);
      expect(await p.ev(`document.getElementById('stageCount').textContent.startsWith('1 / ${proj.stages.length}')`), 'aşama sayacı güncellenmedi');
      expect(await p.ev("document.getElementById('projState').textContent.includes('Devam ediyor')"), 'durum etiketi güncellenmedi');
      await p.goto(base + `/proje/${proj.id}`);
      expect(await p.ev(`document.querySelector(${JSON.stringify(stage)}).checked`), 'işaret yenilemede kayboldu');
      expect(await p.ev(`import('/assets/js/store.js').then((m) => !!m.exportData().data.projects[${JSON.stringify(proj.id)}]?.[${JSON.stringify(proj.stages[0].id)}])`), 'yedekte aşama yok');
      await click('details[data-file="server.mjs"] > summary');
      await p.waitFor("(document.querySelector('details[data-file=\"server.mjs\"] pre') || {}).textContent?.includes('createServer')", 'örnek çözüm');
    });

    await check(`service worker (${version}) kabuğu ve içeriği önbelleğe aldı`, async () => {
      const need = catalog.categories.length + 3 + fileCount;
      await p.waitFor(`navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)`, 'service worker denetimi', 30000);
      await p.waitFor(`caches.open('atlas-content-${version}').then((c) => c.keys()).then((k) => k.length >= ${need})`, 'içerik önbelleği', 30000);
    });

    // Sunucu kapanır: bundan sonraki her açılış yalnız service worker'dan gelir.
    await new Promise((r) => { server.close(r); server.closeAllConnections?.(); });
    let offline = false;
    try { await fetch(base + '/'); } catch { offline = true; }

    const offlineCases = [
      [`/terim/${term2.id}`, 'term', term2.term, `/terim/${term2.id}`],
      [`/konu/${cat2.id}`, 'cat', cat2.title, `/konu/${cat2.id}`],
      [`/rota/${last.id}`, 'path', last.title, `/rota/${last.id}`],
      [`/test/${cat2.id}`, 'quiz', 'Test', `/test/${cat2.id}`],
      [`/proje/${proj.id}`, 'project', proj.title, `/proje/${proj.id}`],
      [`/#k-${cat2.id}`, 'cat', cat2.title, `/konu/${cat2.id}`],
      ['/yok/boyle/bir/yol', 'missing', 'rafta yok', '/yok/boyle/bir/yol'],
    ];
    for (const [url, view, h1, finalPath] of offlineCases) {
      await check(`çevrimdışı ${url}`, async () => {
        expect(offline, 'sunucu hâlâ yanıt veriyor');
        await p.goto(base + url);
        const s = await p.state();
        expect(s.view === view && s.path === finalPath && s.h1.includes(h1), JSON.stringify(s));
      });
    }

    await check('çevrimdışı örnek çözüm dosyası açılır', async () => {
      await p.goto(base + `/proje/${proj.id}`);
      await click('details[data-file="test.mjs"] > summary');
      await p.waitFor("!!document.querySelector('details[data-file=\"test.mjs\"] pre')", 'test dosyası');
    });

    await check('tarayıcı konsolunda hata yok', async () => {
      expect(!p.errors.length, p.errors.slice(0, 3).join(' | '));
    });
  } finally {
    await cdp.close();
  }
  return results.filter(([, e]) => e).length;
}

// ---------- Ana akış ----------
async function main() {
  const chrome = findChrome();
  if (!chrome) {
    console.error('HATA: Chrome bulunamadı. CHROME_PATH ortam değişkenini chrome/chromium çalıştırılabilirine ayarla (ör. /usr/bin/google-chrome).');
    process.exit(1);
  }
  const routes = buildRoutes();
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  console.log(`Chrome: ${chrome}\nSunucu: ${base}\n`);

  let failed = 0;
  let httpFailed = 0;
  let cdpFailed = 0;
  try {
    for (const route of routes) {
      const res = await runChrome(chrome, base + route.url);
      const problems = checkRoute(route, res);
      if (problems.length) {
        failed++;
        console.log(`FAIL ${route.url}`);
        for (const p of problems) console.log(`     - ${p}`);
      } else {
        console.log(`ok   ${route.url}`);
      }
    }
    console.log('');
    httpFailed = await checkHttp(base);
    console.log('');
    cdpFailed = await interactive(chrome, base, server); // sunucuyu çevrimdışı adımı için kendisi kapatır
  } finally {
    server.close();
    server.closeAllConnections?.();
  }
  console.log(`\n${routes.length - failed}/${routes.length} yol geçti; HTTP ${httpFailed ? `${httpFailed} hata` : 'tamam'}; etkileşim ve çevrimdışı ${cdpFailed ? `${cdpFailed} hata` : 'tamam'}.`);
  process.exit(failed || httpFailed || cdpFailed ? 1 : 0);
}

main().catch((e) => { console.error('HATA:', e); process.exit(1); });
