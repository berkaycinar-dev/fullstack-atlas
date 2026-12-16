// Giriş noktası: hash yönlendirme, tema, sekme dizini.
// Rotalar: #  #konular  #k-<kategori>  #t-<terim>  #kartlar[-<kategori>]  #test[-<kategori>]  #mulakat[-<kategori>]  #rotalar  #rota-<rota>  #arama  #ayarlar  #gizlilik  #tanitim
import { installErrorCapture, recordError } from './errors.js';
import { atlas, loadAtlas, getCategory, getTerm, getPath, tint } from './data.js';
import { getTheme, setTheme, onChange, streakInfo } from './store.js';
import { homeView, topicsView, categoryView, termView, mountTerm, notFoundView } from './views.js';
import { cardsView, mountCards } from './cards.js';
import { quizView, mountQuiz } from './quiz.js';
import { searchView, mountSearch } from './search.js';
import { interviewView, mountInterview } from './interview.js';
import { pathsView, pathView } from './paths.js';
import { settingsView, mountSettings, initInstall, canInstall, promptInstall, INSTALL_EVENT, THEME_EVENT } from './settings.js';
import { pad2, isTyping, toast } from './ui.js';
import { initTour, maybeAutoTour } from './tour.js';
import { introView, mountIntro, shouldShowIntro } from './intro.js';
import { esc } from './md.js';
import { privacyView } from './privacy.js';

installErrorCapture();
initInstall();

const main = document.getElementById('main');
const thumb = document.getElementById('thumbIndex');
let cleanup = null;
let currentCat = null;
let ready = false;

// ---------- Tema ----------
// Raf tasarımı açık zeminlidir: kayıtlı seçim yoksa açık tema. Koyu tema düğmeyle seçilir ve saklanır.
function effectiveTheme() { return getTheme() || 'light'; }
function applyTheme() {
  const t = getTheme();
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  const btn = document.getElementById('themeToggle');
  const next = effectiveTheme() === 'dark' ? 'açık' : 'koyu';
  btn.setAttribute('aria-label', `Temayı değiştir (şimdi ${effectiveTheme() === 'dark' ? 'koyu' : 'açık'}, ${next} temaya geç)`);
  btn.title = `${next[0].toLocaleUpperCase('tr') + next.slice(1)} tema`;
}
document.getElementById('themeToggle').addEventListener('click', () => {
  setTheme(effectiveTheme() === 'dark' ? null : 'dark');
  applyTheme();
  window.dispatchEvent(new Event(THEME_EVENT));
});
window.addEventListener(THEME_EVENT, applyTheme);
applyTheme();

// ---------- Sekme dizini ----------
function renderThumb() {
  thumb.innerHTML = atlas.categories.map((c) =>
    `<a href="#k-${esc(c.id)}" style="${tint(c)}" data-cat="${esc(c.id)}" title="${esc(c.title)}"><span class="ti-n">${pad2(c.index)}</span><span class="ti-t">${esc(c.title)}</span></a>`
  ).join('');
}
function markThumb(catId) {
  thumb.querySelectorAll('a').forEach((a) => {
    if (a.dataset.cat === catId) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
}

// ---------- Seri rozeti (üst bant) ----------
const FLAME = '<svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="14" fill="#ffc53d"/><path d="M15 6c3 4 6 6.5 6 10.5a6 6 0 0 1-12 0c0-2.5 1.5-4 2.5-5 .3 2 1.3 3 2.3 3.3C13 12 13.5 9 15 6z" fill="#ff6a4d"/></svg>';
function renderStreak() {
  const pill = document.getElementById('streakPill');
  if (!pill) return;
  const s = streakInfo();
  pill.classList.toggle('is-cold', !s.current);
  pill.innerHTML = `${FLAME}<span>${s.current ? `${s.current} gün seri` : 'Seri yok'}</span>`;
  pill.title = s.current
    ? (s.today ? 'Bugün de çalıştın; seri sürüyor.' : 'Bugün bir kart çalışırsan seri devam eder.')
    : 'Bir kart, test sorusu ya da mülakat sorusu seriyi başlatır.';
}

// ---------- Yönlendirme ----------
function parse(hash) {
  const h = decodeURIComponent((hash || '').replace(/^#/, ''));
  if (!h) return { name: 'home' };
  if (h.startsWith('t-')) return { name: 'term', id: h.slice(2) };
  if (h.startsWith('k-')) return { name: 'cat', id: h.slice(2) };
  if (h === 'konular') return { name: 'topics' };
  if (h === 'kartlar') return { name: 'cards', id: 'hepsi' };
  if (h.startsWith('kartlar-')) return { name: 'cards', id: h.slice(8) };
  if (h === 'test') return { name: 'quiz', id: 'hepsi' };
  if (h.startsWith('test-')) return { name: 'quiz', id: h.slice(5) };
  if (h === 'arama') return { name: 'search' };
  if (h === 'mulakat') return { name: 'interview', id: 'hepsi' };
  if (h.startsWith('mulakat-')) return { name: 'interview', id: h.slice(8) };
  if (h === 'ayarlar') return { name: 'settings' };
  if (h === 'gizlilik') return { name: 'privacy' };
  if (h === 'tanitim') return { name: 'intro' };
  if (h === 'rotalar') return { name: 'paths' };
  if (h.startsWith('rota-')) return { name: 'path', id: h.slice(5) };
  if (h === 'main') return null; // "İçeriğe geç" bağlantısı
  return { name: 'missing' };
}

function route() {
  if (!ready) return;
  const r = parse(location.hash);
  if (!r) { main.focus(); return; }
  if (cleanup) { cleanup(); cleanup = null; }

  let html;
  let title = 'Fullstack Atlas';
  currentCat = null;
  switch (r.name) {
    case 'home': html = homeView(); title = 'Bugün | Fullstack Atlas'; break;
    case 'topics': html = topicsView(); title = 'Konular | Fullstack Atlas'; break;
    case 'cat': {
      const c = getCategory(r.id);
      html = categoryView(r.id);
      if (c) { currentCat = c.id; title = `${c.title} | Fullstack Atlas`; }
      break;
    }
    case 'term': {
      const t = getTerm(r.id);
      html = termView(r.id);
      if (t) { currentCat = t.category; title = `${t.term} | Fullstack Atlas`; }
      break;
    }
    case 'cards': {
      const id = getCategory(r.id) ? r.id : 'hepsi';
      html = cardsView(id); title = 'Kartlar | Fullstack Atlas';
      if (id !== 'hepsi') currentCat = id;
      r.id = id;
      break;
    }
    case 'quiz': {
      const id = getCategory(r.id) ? r.id : 'hepsi';
      html = quizView(id); title = 'Test | Fullstack Atlas';
      if (id !== 'hepsi') currentCat = id;
      r.id = id;
      break;
    }
    case 'interview': {
      const id = getCategory(r.id) ? r.id : 'hepsi';
      html = interviewView(id); title = 'Mülakat | Fullstack Atlas';
      if (id !== 'hepsi') currentCat = id;
      r.id = id;
      break;
    }
    case 'paths': html = pathsView(); title = 'Rotalar | Fullstack Atlas'; break;
    case 'path': {
      const p = getPath(r.id);
      html = pathView(r.id);
      if (p) title = `${p.title} | Fullstack Atlas`;
      break;
    }
    case 'intro': html = introView(); title = 'Tanıtım | Fullstack Atlas'; break;
    case 'settings': html = settingsView(); title = 'Ayarlar | Fullstack Atlas'; break;
    case 'privacy': html = privacyView(); title = 'Gizlilik | Fullstack Atlas'; break;
    case 'search': html = searchView(); title = 'Ara | Fullstack Atlas'; break;
    default: html = notFoundView(); title = 'Bulunamadı | Fullstack Atlas';
  }

  main.innerHTML = html;
  document.getElementById('toast').classList.remove('show');
  main.dataset.view = r.name;
  document.body.dataset.view = r.name;
  renderStreak();
  document.title = title;
  markThumb(currentCat);
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = (r.name === 'home' && a.dataset.nav === 'home') || ((r.name === 'topics' || r.name === 'cat' || r.name === 'term') && a.dataset.nav === 'konular') || (r.name === 'cards' && a.dataset.nav === 'kartlar') || (r.name === 'quiz' && a.dataset.nav === 'test') || (r.name === 'interview' && a.dataset.nav === 'mulakat') || ((r.name === 'paths' || r.name === 'path') && a.dataset.nav === 'rotalar') || (r.name === 'search' && a.dataset.nav === 'arama') || (r.name === 'settings' && a.dataset.nav === 'ayarlar');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  setPractice(false);
  const pb = document.getElementById('practiceBtn');
  if (pb) { if (r.name === 'quiz' || r.name === 'interview') pb.setAttribute('aria-current', 'page'); else pb.removeAttribute('aria-current'); }

  if (r.name === 'term') cleanup = mountTerm(main, r.id);
  else if (r.name === 'cards') cleanup = mountCards(main, r.id);
  else if (r.name === 'quiz') cleanup = mountQuiz(main, r.id);
  else if (r.name === 'interview') cleanup = mountInterview(main, r.id);
  else if (r.name === 'search') cleanup = mountSearch(main);
  else if (r.name === 'settings') cleanup = mountSettings(main);
  else if (r.name === 'intro') cleanup = mountIntro(main);

  window.scrollTo(0, 0);
  if (r.name !== 'search') {
    const h1 = main.querySelector('#pageTitle');
    if (h1 && routedOnce) h1.focus({ preventScroll: true });
  }
  routedOnce = true;
}
let routedOnce = false;

window.addEventListener('hashchange', route);

// "/" ile aramaya git
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !document.body.classList.contains('has-dialog') && !isTyping(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (location.hash === '#arama') document.getElementById('q')?.focus();
    else location.hash = '#arama';
  }
});

// Öğrenilen sayısı değişince ana sayfa yeniden çizilir (başka sekmede değil, bu sekmede).
onChange(() => { if (main.dataset.view === 'home') route(); else renderStreak(); });

loadAtlas()
  .then(() => {
    renderThumb();
    ready = true;
    // İlk ziyaretçi kök adreste önce tanıtımı görür; tur oradaki Başla ile açılır. Derin bağlantıda eski davranış: tur kendiliğinden açılır.
    const showIntro = shouldShowIntro();
    if (showIntro) history.replaceState(null, '', '#tanitim');
    route();
    initTour();
    if (!showIntro && location.hash && parse(location.hash)?.name !== 'intro') maybeAutoTour();
  })
  .catch((err) => {
    console.error(err);
    main.innerHTML = `<section class="empty-state"><h1 id="pageTitle">Atlas yüklenemedi</h1>
      <p>${navigator.onLine === false ? 'Çevrimdışısın ve içerik bu cihazda henüz önbelleğe alınmadı. İnternete bağlanıp sayfayı bir kez aç; sonrasında çevrimdışı da çalışır.' : 'İçerik dosyaları okunamadı. Sayfayı bir statik sunucu üzerinden açtığından emin ol (README’de nasıl yapılacağı yazıyor); dosyayı doğrudan çift tıklayarak açmak tarayıcıda içerik okumayı engeller.'}</p></section>`;
  });

// Mobil alt gezinme: Pratik (Test / Mülakat) seçici
function setPractice(open) {
  const sheet = document.getElementById('practiceSheet');
  const btn = document.getElementById('practiceBtn');
  if (!sheet || !btn) return;
  if (!open && sheet.contains(document.activeElement)) btn.focus();
  sheet.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}
document.getElementById('practiceBtn')?.addEventListener('click', () => {
  const sheet = document.getElementById('practiceSheet');
  setPractice(sheet.hidden);
  if (!sheet.hidden) sheet.querySelector('a').focus();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setPractice(false); });
document.addEventListener('click', (e) => {
  if (!e.target.closest('#practiceSheet, #practiceBtn')) setPractice(false);
});

// ---------- PWA: Ayarlar dışındaki "Yükle" önerisi ----------
// Akış içinde durur (sabit değil): alt menüyü ve klavye odağını örtmez. Tanıtım, Ayarlar ve Kartlar'da CSS gizler.
const INSTALL_OFF = 'atlas.install.off';
const strip = document.getElementById('installStrip');
let installOff = false;
try { installOff = localStorage.getItem(INSTALL_OFF) === '1'; } catch { /* özel mod */ }
function syncStrip() {
  const show = !installOff && canInstall();
  if (!show && strip.contains(document.activeElement)) main.focus({ preventScroll: true });
  strip.hidden = !show;
}
window.addEventListener(INSTALL_EVENT, syncStrip);
document.getElementById('installGo').addEventListener('click', promptInstall);
document.getElementById('installClose').addEventListener('click', () => {
  installOff = true;
  try { localStorage.setItem(INSTALL_OFF, '1'); } catch { /* özel mod */ }
  syncStrip();
  toast('Öneri kapatıldı. Yükleme Ayarlar’da duruyor.');
});
syncStrip();

// ---------- PWA: service worker ve "yeni sürüm" bildirimi ----------
let updateAsked = false; // "Yenile"ye basıldı: ilk ziyarette de sayfa yenilenmeli
function showUpdateBar(reg) {
  if (document.getElementById('updateBar')) return;
  const bar = document.createElement('div');
  bar.id = 'updateBar';
  bar.className = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span>Yeni sürüm hazır.</span><button type="button" class="update-btn">Yenile</button><button type="button" class="update-x" aria-label="Kapat">\u00d7</button>';
  bar.querySelector('.update-btn').addEventListener('click', () => {
    updateAsked = true;
    if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING'); else location.reload();
  });
  bar.querySelector('.update-x').addEventListener('click', () => bar.remove());
  document.body.appendChild(bar);
  toast('Yeni sürüm hazır.'); // sonradan eklenen status kutusu okunmayabilir; kalıcı canlı bölge duyurur
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || (!hadController && !updateAsked)) return; // ilk kurulumda kendiliğinden yenileme yok
      reloading = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg);
      const watch = (nw) => {
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBar(reg);
        });
      };
      watch(reg.installing); // updatefound, kayıt çözülmeden tetiklenmiş olabilir
      reg.addEventListener('updatefound', () => watch(reg.installing));
    }).catch((err) => recordError({ message: `Service worker kaydı: ${err && err.message ? err.message : err}`, source: 'sw.js' }));
  });
}
