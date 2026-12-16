// Yönlendirme: temiz yollar (History API). Eski hash adresleri (#t-x, #konular…) açılışta yeni yola çevrilir.
// Yollar:  /  /konular  /konu/<kategori>  /terim/<terim>  /kartlar[/<kategori>]  /test[/<kategori>]
//          /mulakat[/<kategori>]  /rotalar  /rota/<rota>  /projeler  /proje/<proje>  /arama  /ayarlar  /gizlilik  /tanitim
// Sunucu tarafı karşılığı vercel.json "rewrites" içindedir (yerelde scripts/serve.mjs aynı kuralları okur).

export const ROUTE_EVENT = 'atlas:route';

const SINGLE = { konular: 'topics', kartlar: 'cards', test: 'quiz', mulakat: 'interview', rotalar: 'paths', projeler: 'projects', arama: 'search', ayarlar: 'settings', gizlilik: 'privacy', tanitim: 'intro' };
const NESTED = { konu: 'cat', terim: 'term', kartlar: 'cards', test: 'quiz', mulakat: 'interview', rota: 'path', proje: 'project' };
const DECKS = new Set(['cards', 'quiz', 'interview']);

const seg = (s) => encodeURIComponent(s);

/** Yol oluşturucular: kod içinden gezinmede kullanılır (şablonlardaki bağlantılar aynı biçimi düz yazar). */
export const to = {
  home: () => '/',
  cards: (id) => (id && id !== 'hepsi' ? `/kartlar/${seg(id)}` : '/kartlar'),
  quiz: (id) => (id && id !== 'hepsi' ? `/test/${seg(id)}` : '/test'),
  interview: (id) => (id && id !== 'hepsi' ? `/mulakat/${seg(id)}` : '/mulakat'),
  path: (id) => `/rota/${seg(id)}`,
  search: () => '/arama',
};

/** Yol -> { name, id }. Tanınmayan yol { name: 'missing' }. */
export function parsePath(pathname) {
  let p = pathname || '/';
  try { p = decodeURIComponent(p); } catch { return { name: 'missing' }; }
  if (p.length > 1) p = p.replace(/\/+$/, '');
  if (p === '/' || p === '/index.html') return { name: 'home' };
  const parts = p.slice(1).split('/');
  if (parts.length === 1 && SINGLE[parts[0]]) {
    const name = SINGLE[parts[0]];
    return DECKS.has(name) ? { name, id: 'hepsi' } : { name };
  }
  if (parts.length === 2 && NESTED[parts[0]] && parts[1]) return { name: NESTED[parts[0]], id: parts[1] };
  return { name: 'missing' };
}

/** Eski hash adresi -> yeni yol; eski bir rota değilse null ("#main" gibi sayfa içi çapalar dokunulmaz). */
export function legacyPath(hash) {
  let h = String(hash || '').replace(/^#/, '');
  try { h = decodeURIComponent(h); } catch { return null; }
  if (!h) return null;
  if (SINGLE[h]) return `/${h}`;
  const pairs = [['t-', 'terim'], ['k-', 'konu'], ['kartlar-', 'kartlar'], ['test-', 'test'], ['mulakat-', 'mulakat'], ['rota-', 'rota']];
  for (const [prefix, base] of pairs) {
    if (h.startsWith(prefix) && h.length > prefix.length) return `/${base}/${seg(h.slice(prefix.length))}`;
  }
  return null;
}

/** Uygulamanın kendi sayfası mı (gerçek dosya değil)? Uzantılı yollar, varlık klasörleri ve /api sunucuya bırakılır. */
export function isAppPath(pathname) {
  if (/^\/(assets|content|docs|api|_vercel)(\/|$)/.test(pathname)) return false;
  return !/\.[a-z0-9]+$/i.test(pathname) || pathname === '/index.html';
}

let handler = () => {};
/** app.js yönlendiricisini bağlar: handler({ pop }) sayfayı çizer. */
export function setRouteHandler(fn) { handler = fn; }

/** Uygulama içi gezinme: aynı adrese tekrar gidilmez (eski hash davranışı gibi). */
export function navigate(url, { replace = false } = {}) {
  const next = new URL(url, location.href);
  if (next.origin !== location.origin) { location.assign(next.href); return; }
  const target = next.pathname + next.search + next.hash;
  if (target === location.pathname + location.search + location.hash) return;
  // Geri gelindiğinde kaydırma yerine dönülebilsin diye çıkılan sayfanın konumu saklanır.
  history.replaceState({ ...(history.state || {}), y: window.scrollY }, '');
  if (replace) history.replaceState({ y: 0 }, '', target);
  else history.pushState({ y: 0 }, '', target);
  handler({ pop: false });
}

/** Rota çizildikten sonra bir kez çalışır (odak taşıma, tur açma gibi). */
export function afterNextRoute(fn) {
  window.addEventListener(ROUTE_EVENT, fn, { once: true });
}
