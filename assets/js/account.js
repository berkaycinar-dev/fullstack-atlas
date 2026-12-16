// İsteğe bağlı hesap ve cihazlar arası senkron.
// - Açılışta /api/me sorulur; sunucu "enabled: true" demedikçe (ortam değişkenleri yok, yerel statik sunucu,
//   ağ hatası) hiçbir hesap arayüzü görünmez ve uygulama yalnız localStorage ile çalışır.
// - Giriş yapılınca ilerleme sunucuya gönderilir; sunucu kendi kopyasıyla birleştirip (progress-core.js) sonucu
//   döndürür, sonuç yerelle yeniden birleştirilir. Bu yüzden ilk girişte de, çevrimdışı dönüşte de yerel veri kaybolmaz.
// - Çevrimdışıyken değişiklikler yalnız yerelde birikir; bağlantı gelince, sekme gizlenince ya da sonraki değişiklikte gönderilir.
import { progressSnapshot, applyRemote, localRevision, onLocalChange } from './store.js';
import { esc } from './md.js';
import { toast } from './ui.js';

export const ACCOUNT_EVENT = 'atlas:account';
// Çevrimdışı açılışta "kimle giriş yapılmış" bilgisini gösterebilmek için yalnız ad ve sağlayıcılar saklanır.
const CACHE_KEY = 'atlas.account';
const DEBOUNCE_MS = 2000;
const RETRY_MS = 30000;
const TIMEOUT_MS = 10000;
const KEEPALIVE_MAX = 60000; // tarayıcıların keepalive gövde sınırının (64 KB) altında

const state = { enabled: false, providers: [], user: null, csrf: null, status: 'idle', lastSync: null };
let syncedRev = -1;
let inflight = null;
let again = false;
let timer = null;
let notice = null;
let retryAt = 0; // sunucu 429 dediyse bu andan önce yeniden denenmez

const emit = () => window.dispatchEvent(new Event(ACCOUNT_EVENT));
export const accountState = () => ({ ...state });

function readCache() {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY)); return c && typeof c.name === 'string' ? c : null; } catch { return null; }
}
function writeCache() {
  try {
    if (state.user) localStorage.setItem(CACHE_KEY, JSON.stringify({ name: state.user.name, providers: state.user.providers, lastSync: state.lastSync }));
    else localStorage.removeItem(CACHE_KEY);
  } catch { /* özel mod */ }
}

async function api(path, { method = 'GET', body, keepalive = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && state.csrf) headers['X-CSRF-Token'] = state.csrf;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(path, { method, headers, body, credentials: 'same-origin', cache: 'no-store', keepalive, signal: ctrl.signal });
  } finally { clearTimeout(t); }
}

// ---------- Sağlayıcı dönüşü: ?hesap=<kod> ----------
const NOTICES = {
  giris: ['Giriş yapıldı. Bu cihazdaki ilerleme hesabındakiyle birleştiriliyor.', false],
  baglandi: ['Hesap bağlandı. Artık iki yöntemle de aynı hesaba girebilirsin.', false],
  iptal: ['Giriş iptal edildi. İlerlemen bu cihazda duruyor.', true],
  durum: ['Giriş doğrulanamadı (süre doldu ya da başka bir sekmede başlatıldı). Tekrar dene.', true],
  hata: ['Giriş tamamlanamadı. Biraz sonra tekrar dene.', true],
  oturum: ['Bu işlem için önce giriş yapmalısın.', true],
  'baska-hesap': ['Bu kimlik başka bir Atlas hesabına bağlı; otomatik birleştirilmez. O hesapla giriş yapıp kullanabilir ya da silebilirsin.', true],
  'zaten-bagli': ['Hesabında bu sağlayıcıdan zaten bir kimlik var.', true],
  yavas: ['Kısa sürede çok fazla giriş denemesi yapıldı. Birkaç dakika sonra tekrar dene.', true],
};
function takeNotice() {
  const params = new URLSearchParams(location.search);
  const code = params.get('hesap');
  if (!code) return;
  params.delete('hesap');
  const qs = params.toString();
  history.replaceState(history.state, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
  if (NOTICES[code]) notice = { text: NOTICES[code][0], bad: NOTICES[code][1] };
}

/** Açılışta bir kez: sunucu hesap özelliğini destekliyor mu, oturum var mı? */
export async function initAccount() {
  takeNotice();
  onLocalChange(() => schedule(DEBOUNCE_MS));
  window.addEventListener('online', () => { if (!state.csrf && readCache()) refresh(); else schedule(0); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  await refresh();
  if (notice) toast(notice.text);
}

async function refresh() {
  let body = null;
  try {
    const res = await api('/api/me');
    if (res.ok && /json/.test(res.headers.get('content-type') || '')) body = await res.json();
    else if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
  } catch {
    // Ağ yok: daha önce giriş yapılmışsa durumu göster, bağlantı gelince yeniden sorulur.
    const cached = readCache();
    if (cached) {
      Object.assign(state, { enabled: true, user: { name: cached.name, providers: cached.providers || [] }, csrf: null, status: 'offline', lastSync: cached.lastSync || null });
      emit();
    }
    return;
  }
  if (!body || body.enabled !== true) {
    Object.assign(state, { enabled: false, providers: [], user: null, csrf: null, status: 'idle' });
    emit();
    return;
  }
  const cached = readCache();
  Object.assign(state, {
    enabled: true,
    providers: Array.isArray(body.providers) ? body.providers : [],
    user: body.user || null,
    csrf: body.csrf || null,
    lastSync: cached && body.user ? cached.lastSync || null : null,
    status: 'idle',
  });
  writeCache();
  emit();
  if (state.user) syncNow();
}

function schedule(ms) {
  if (!state.user) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, Math.max(ms, retryAt - Date.now()));
}

/** Yerel veriyi gönderir, birleşik sonucu yerelle birleştirir. Aynı anda tek istek; arada gelen değişiklik bir sonrakine kalır. */
export function syncNow() {
  if (!state.user || !state.csrf) return Promise.resolve(false);
  if (inflight) { again = true; return inflight; }
  clearTimeout(timer);
  const rev = localRevision();
  state.status = 'syncing';
  emit();
  inflight = (async () => {
    let ok = false;
    try {
      const res = await api('/api/sync', { method: 'POST', body: JSON.stringify({ data: progressSnapshot() }) });
      if (res.status === 401) { signedOut('Oturumun sona erdi. İlerlemen bu cihazda duruyor; eşitlemek için yeniden giriş yap.'); return false; }
      if (res.status === 429) {
        // Hız sınırı: sunucunun söylediği süre kadar bekle (en az RETRY_MS).
        const wait = Math.min(Number(res.headers.get('retry-after')) || 0, 3600) * 1000;
        retryAt = Date.now() + Math.max(RETRY_MS, wait);
        throw new Error('HTTP 429');
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      const applied = applyRemote(body.data);
      if (!applied.ok) throw new Error(applied.error);
      syncedRev = rev;
      state.lastSync = Date.now();
      state.status = 'ok';
      writeCache();
      ok = true;
    } catch {
      state.status = navigator.onLine === false ? 'offline' : 'error';
    } finally {
      inflight = null;
      emit();
    }
    if (again || (ok && localRevision() !== syncedRev)) { again = false; schedule(DEBOUNCE_MS); }
    else if (!ok && state.status === 'error') schedule(Math.max(RETRY_MS, retryAt - Date.now()));
    return ok;
  })();
  return inflight;
}

/** Sekme kapanırken/gizlenirken gönderilmemiş değişiklik varsa son bir deneme (yanıt beklenmez; sonraki açılışta zaten birleşir). */
function flush() {
  if (!state.user || !state.csrf || inflight || localRevision() === syncedRev) return;
  const body = JSON.stringify({ data: progressSnapshot() });
  if (body.length > KEEPALIVE_MAX) return;
  api('/api/sync', { method: 'POST', body, keepalive: true }).catch(() => null);
}

function signedOut(message) {
  clearTimeout(timer);
  Object.assign(state, { user: null, csrf: null, status: 'idle', lastSync: null });
  syncedRev = -1;
  writeCache();
  emit();
  if (message) toast(message);
}

export async function logout() {
  try {
    const res = await api('/api/auth/logout', { method: 'POST' });
    if (!res.ok && res.status !== 401) throw new Error();
  } catch { return false; }
  signedOut();
  return true;
}

export async function deleteAccount() {
  try {
    const res = await api('/api/account', { method: 'DELETE' });
    if (!res.ok) return false;
  } catch { return false; }
  signedOut();
  return true;
}

// ---------- Ayarlar kartı ----------
const startUrl = (id, link = false) => {
  const q = new URLSearchParams({ return: '/ayarlar' });
  if (link) { q.set('link', '1'); q.set('csrf', state.csrf || ''); }
  return `/api/auth/${encodeURIComponent(id)}/start?${q}`;
};
const labelOf = (id) => (state.providers.find((p) => p.id === id) || { label: id }).label;
const fmt = (t) => {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
};

function statusText() {
  if (state.status === 'syncing') return 'Eşitleniyor…';
  if (state.status === 'offline') return 'Çevrimdışı: değişiklikler bu cihazda tutuluyor, bağlantı gelince eşitlenecek.';
  if (state.status === 'error') return 'Eşitlenemedi; biraz sonra kendiliğinden yeniden denenecek. İlerlemen bu cihazda güvende.';
  if (state.lastSync) return `Eşitlendi (son: ${fmt(state.lastSync)}).`;
  return 'Henüz eşitlenmedi.';
}

function cardBody() {
  const intro = '<h2>Hesap ve senkron</h2>';
  if (!state.user) {
    return `${intro}
      <p class="hint">İsteğe bağlı. Giriş yaparsan ilerlemen hesabına kaydedilir ve diğer cihazlarınla eşitlenir; bu cihazdaki ilerleme kaybolmaz, hesabındakiyle birleştirilir. Parola yok: giriş GitHub ya da Google ile. Giriş yapmazsan her şey eskisi gibi yalnız bu tarayıcıda kalır.</p>
      <div class="set-row">${state.providers.map((p) => `<a class="btn btn-primary" href="${esc(startUrl(p.id))}">${esc(p.label)} ile giriş yap</a>`).join('')}</div>
      <p class="hint">Neyin saklandığı: <a href="/gizlilik">Gizlilik</a>.</p>`;
  }
  const linked = state.user.providers || [];
  const linkable = state.csrf ? state.providers.filter((p) => !linked.includes(p.id)) : [];
  return `${intro}
    <p class="hint"><strong>${esc(state.user.name)}</strong> olarak giriş yaptın (${linked.map((id) => esc(labelOf(id))).join(', ') || '—'}). İlerlemen bu cihaz ile hesabın arasında eşitlenir; "öğrendim" işaretini kaldırmak ve sıfırlamak diğer cihazlara da geçer.</p>
    <p class="set-msg${state.status === 'error' || state.status === 'offline' ? ' is-bad' : ''}" id="accStatus" role="status">${esc(statusText())}</p>
    <div class="set-row">
      <button type="button" class="btn btn-primary" id="accSync"${state.csrf ? '' : ' disabled'}>Şimdi eşitle</button>
      <button type="button" class="btn" id="accLogout"${state.csrf ? '' : ' disabled'}>Çıkış yap</button>
      ${linkable.map((p) => `<a class="btn" href="${esc(startUrl(p.id, true))}">${esc(p.label)} hesabını da bağla</a>`).join('')}
    </div>
    <p class="hint">Çıkış yapınca ilerleme bu cihazda kalır. Bir kimlik başka bir hesaba aitse hesaplar kendiliğinden birleştirilmez.</p>
    <hr class="set-sep">
    <h3>Hesabı sil</h3>
    <p class="hint">Hesabın, bağlı kimliklerin, oturumların ve sunucudaki ilerlemen kalıcı olarak silinir. Bu cihazdaki ilerleme silinmez (istersen "İlerlemeyi sıfırla" ile silebilirsin).</p>
    <div class="set-row"><button type="button" class="btn btn-danger" id="accDelete" aria-expanded="false" aria-controls="accDeleteConfirm"${state.csrf ? '' : ' disabled'}>Hesabı sil…</button></div>
    <div class="confirm" id="accDeleteConfirm" role="alertdialog" aria-labelledby="accDeleteAsk" hidden>
      <p id="accDeleteAsk"><strong>Hesap silinsin mi?</strong> Sunucudaki her şey kalıcı olarak silinir; geri alınamaz.</p>
      <div class="set-row">
        <button type="button" class="btn btn-danger btn-solid" id="accDeleteYes">Evet, hesabımı sil</button>
        <button type="button" class="btn" id="accDeleteNo">Vazgeç</button>
      </div>
    </div>`;
}

/** Ayarlar sayfasındaki yer tutucu: hesap özelliği açık değilse gizli kalır. */
export const accountSection = () => `<div class="set-card card" id="accountCard"${state.enabled ? '' : ' hidden'}>${state.enabled ? cardBody() : ''}</div>`;

export function mountAccount(root) {
  const card = root.querySelector('#accountCard');
  if (!card) return () => {};
  let userKey = null;
  const render = () => {
    const key = `${state.enabled}|${state.user ? state.user.name : ''}|${state.csrf ? 1 : 0}|${state.user ? (state.user.providers || []).join() : ''}|${state.providers.length}`;
    if (key === userKey) {
      const s = card.querySelector('#accStatus');
      if (s) { s.textContent = statusText(); s.classList.toggle('is-bad', state.status === 'error' || state.status === 'offline'); }
      return;
    }
    const hadFocus = card.contains(document.activeElement);
    userKey = key;
    card.hidden = !state.enabled;
    card.innerHTML = state.enabled ? cardBody() : '';
    if (hadFocus) (card.querySelector('button:not([disabled]), a') || root.querySelector('#pageTitle'))?.focus({ preventScroll: true });
  };
  render();

  const onClick = async (e) => {
    const t = e.target.closest('button');
    if (!t || !card.contains(t)) return;
    if (t.id === 'accSync') {
      const ok = await syncNow();
      toast(ok ? 'Eşitlendi' : 'Eşitlenemedi');
    } else if (t.id === 'accLogout') {
      toast((await logout()) ? 'Çıkış yapıldı. İlerlemen bu cihazda duruyor.' : 'Çıkış yapılamadı. Bağlantını kontrol et.');
    } else if (t.id === 'accDelete') {
      card.querySelector('#accDeleteConfirm').hidden = false;
      t.setAttribute('aria-expanded', 'true');
      card.querySelector('#accDeleteNo').focus();
    } else if (t.id === 'accDeleteNo') {
      card.querySelector('#accDeleteConfirm').hidden = true;
      card.querySelector('#accDelete').setAttribute('aria-expanded', 'false');
      card.querySelector('#accDelete').focus();
    } else if (t.id === 'accDeleteYes') {
      t.disabled = true;
      toast((await deleteAccount()) ? 'Hesap ve sunucudaki veriler silindi.' : 'Hesap silinemedi. Bağlantını kontrol edip tekrar dene.');
      t.disabled = false;
    }
  };
  card.addEventListener('click', onClick);
  window.addEventListener(ACCOUNT_EVENT, render);
  return () => {
    card.removeEventListener('click', onClick);
    window.removeEventListener(ACCOUNT_EVENT, render);
  };
}
