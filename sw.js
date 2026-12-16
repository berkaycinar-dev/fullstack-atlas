// Fullstack Atlas service worker: kabuk önbellekte, içerik stale-while-revalidate.
// Kabuktaki herhangi bir dosya değişince VERSION'ı artır (tek yer); eski önbellekler activate'te silinir.
// /api istekleri (hesap, senkron, giriş yönlendirmeleri) hiçbir zaman önbelleğe alınmaz ve service worker'dan geçmez.
const VERSION = 'v20';
const SHELL_CACHE = `atlas-shell-${VERSION}`;
const CONTENT_CACHE = `atlas-content-${VERSION}`;

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/css/tokens.css',
  'assets/css/base.css',
  'assets/css/views.css',
  'assets/css/motion.css',
  'assets/js/account.js',
  'assets/js/app.js',
  'assets/js/cards.js',
  'assets/js/data.js',
  'assets/js/errors.js',
  'assets/js/interview.js',
  'assets/js/intro.js',
  'assets/js/md.js',
  'assets/js/paths.js',
  'assets/js/privacy.js',
  'assets/js/progress-core.js',
  'assets/js/projects.js',
  'assets/js/quiz.js',
  'assets/js/router.js',
  'assets/js/score.js',
  'assets/js/search.js',
  'assets/js/settings.js',
  'assets/js/store.js',
  'assets/js/today.js',
  'assets/js/tour.js',
  'assets/js/ui.js',
  'assets/js/views.js',
  'assets/fonts/figtree-latin-ext.woff2',
  'assets/fonts/figtree-latin.woff2',
  'assets/img/icon-192.png',
  'assets/img/icon-512.png',
  'assets/img/icon-maskable-512.png',
  'assets/img/apple-touch-icon.png',
];

const abs = (p) => new URL(p, self.registration.scope).href;

function isAppPath(pathname) {
  if (/^\/(assets|content|docs|api|_vercel)(\/|$)/.test(pathname)) return false;
  return !/\.[a-z0-9]+$/i.test(pathname) || pathname === '/index.html';
}

// İçeriği de ilk kurulumda best-effort ısıt: çevrimdışı ilk dönüş çalışsın; hata kurulumu bozmaz.
async function warmContent() {
  try {
    const cache = await caches.open(CONTENT_CACHE);
    const catalogUrl = abs('content/catalog.json');
    const res = await fetch(catalogUrl);
    if (!res.ok) return;
    await cache.put(catalogUrl, res.clone());
    const catalog = await res.json();
    const urls = [abs('content/paths.json'), ...catalog.categories.map((c) => abs(`content/${c.id}.json`))];
    // Mini projeler: tanım dosyası ve örnek dosyaları da çevrimdışı açılsın.
    const projectsUrl = abs('content/projects.json');
    const projects = await fetch(projectsUrl).then((r) => (r.ok ? r.clone().json().then((data) => cache.put(projectsUrl, r).then(() => data)) : null)).catch(() => null);
    for (const p of (projects && projects.projects) || []) for (const f of p.files) urls.push(abs(`content/projects/${p.id}/${f.name}`));
    await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? cache.put(u, r) : null)).catch(() => null)));
  } catch { /* yok say */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map(abs))).then(warmContent)
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('atlas-') && k !== SHELL_CACHE && k !== CONTENT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

const OFFLINE_HTML = '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Çevrimdışı</title><body style="font-family:system-ui,sans-serif;padding:2rem;max-width:36rem;margin:auto"><h1>Çevrimdışısın</h1><p>Fullstack Atlas bu cihazda henüz önbelleğe alınmadı. İnternete bağlanıp sayfayı bir kez aç; sonrasında çevrimdışı da çalışır.</p></body></html>';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_vercel/')) return;
  // Hesap/senkron API'si ve OAuth yönlendirmeleri doğrudan ağa gider (kabuk ya da önbellek yanıtı verilmez).
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  // Sayfa adresleri (/, /konular, /terim/x …) uygulama kabuğunu alır; gerçek dosyalar (uzantılı yollar, varlık klasörleri) ağa gider.
  // Kural router.js'teki isAppPath ile aynıdır; tanınmayan yol için uygulama kendi 'bulunamadı' sayfasını gösterir.
  if (req.mode === 'navigate' && isAppPath(url.pathname)) {
    e.respondWith(
      caches.match(abs('index.html'), { cacheName: SHELL_CACHE })
        .then((hit) => hit || fetch(req))
        .catch(() => new Response(OFFLINE_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    );
    return;
  }

  if (url.pathname.startsWith('/content/')) {
    e.respondWith(
      caches.open(CONTENT_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
        if (hit) { net.catch(() => null); return hit; }
        return net;
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req, { cacheName: SHELL_CACHE, ignoreSearch: true }).then((hit) => hit || fetch(req))
  );
});
