// Hata kaydı: window.onerror ve unhandledrejection yakalanır, son 20 hata yalnızca bu tarayıcıda
// (localStorage, `atlas.errors`) tutulur. Hiçbir yere gönderilmez; kişisel veri yazılmaz
// (mesaj, dosya yolu:satır, zaman, rota). Ayarlar sayfasında görünür.

export const ERRORS_KEY = 'atlas.errors';
export const MAX_ERRORS = 20;
const MAX_TEXT = 300;

function readRaw() { try { return localStorage.getItem(ERRORS_KEY); } catch { return null; } }
function writeRaw(v) { try { localStorage.setItem(ERRORS_KEY, v); return true; } catch { return false; } }

const clip = (s, n = MAX_TEXT) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Dosya adresinden alan adını ve sorgu/hash'i atar: "https://x.app/assets/js/a.js?v=1" -> "/assets/js/a.js" */
export function cleanSource(src) {
  const s = String(src ?? '');
  if (!s) return '';
  try { return new URL(s, 'https://x.invalid').pathname; } catch { return clip(s.split(/[?#]/)[0], 120); }
}

/** Rota: yalnızca hash'in rota kısmı (ör. "#t-api"); sorgu içermez. */
function currentRoute() {
  try { return clip(String(location.hash || '#').split('?')[0], 80); } catch { return '#'; }
}

function valid(e) {
  return e && typeof e === 'object' && typeof e.message === 'string' && Number.isFinite(e.at);
}

export function getErrors() {
  const raw = readRaw();
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? arr.filter(valid).map((e) => ({ message: clip(e.message), source: clip(e.source, 160), route: clip(e.route, 80), at: e.at })).slice(-MAX_ERRORS)
      : [];
  } catch { return []; }
}

/** { message, source, line, col } kaydeder; aynı mesaj+kaynak üst üste gelirse yeni satır açmaz. */
export function recordError({ message, source, line, col } = {}, now = Date.now()) {
  const msg = clip(message) || 'Bilinmeyen hata';
  const where = cleanSource(source);
  const src = where ? `${where}${Number.isFinite(line) && line > 0 ? `:${line}${Number.isFinite(col) && col > 0 ? `:${col}` : ''}` : ''}` : '';
  const list = getErrors();
  const last = list[list.length - 1];
  if (last && last.message === msg && last.source === src) return list;
  list.push({ message: msg, source: src, route: currentRoute(), at: now });
  const kept = list.slice(-MAX_ERRORS);
  writeRaw(JSON.stringify(kept));
  try { window.dispatchEvent(new Event('atlas:errors')); } catch { /* tarayıcı dışı */ }
  return kept;
}

export function clearErrors() {
  try { localStorage.removeItem(ERRORS_KEY); } catch { /* yok say */ }
  try { window.dispatchEvent(new Event('atlas:errors')); } catch { /* tarayıcı dışı */ }
}

/** Kopyalanacak düz metin. */
export function errorsText(list = getErrors()) {
  return list.map((e) => `${new Date(e.at).toISOString()} | ${e.route || '#'} | ${e.source || '-'} | ${e.message}`).join('\n');
}

let installed = false;
/** Genel yakalayıcıları bir kez kurar. */
export function installErrorCapture() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (e) => {
    if (!e.message) return; // kaynak yükleme hatası (img/script): ayrıntısı yok
    recordError({ message: e.message, source: e.filename, line: e.lineno, col: e.colno });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    const message = r && typeof r === 'object' && 'message' in r ? r.message : String(r);
    recordError({ message: `Yakalanmamış söz reddi: ${message}` });
  });
}
