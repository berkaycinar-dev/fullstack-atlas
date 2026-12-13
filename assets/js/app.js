// Giriş noktası: hash yönlendirme, tema, sekme dizini.
// Rotalar: #  #k-<kategori>  #t-<terim>  #kartlar[-<kategori>]  #test[-<kategori>]  #mulakat[-<kategori>]  #rotalar  #rota-<rota>  #arama
import { atlas, loadAtlas, getCategory, getTerm, getPath } from './data.js';
import { getTheme, setTheme, onChange } from './store.js';
import { homeView, categoryView, termView, mountTerm, notFoundView } from './views.js';
import { cardsView, mountCards } from './cards.js';
import { quizView, mountQuiz } from './quiz.js';
import { searchView, mountSearch } from './search.js';
import { interviewView, mountInterview } from './interview.js';
import { pathsView, pathView } from './paths.js';
import { pad2, isTyping } from './ui.js';
import { esc } from './md.js';

const main = document.getElementById('main');
const thumb = document.getElementById('thumbIndex');
let cleanup = null;
let currentCat = null;
let ready = false;

// ---------- Tema ----------
function systemDark() { return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; }
function effectiveTheme() { return getTheme() || (systemDark() ? 'dark' : 'light'); }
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
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  // Seçim sistemle aynıysa kaydı sil: sistem değişirse takip etsin.
  setTheme(next === (systemDark() ? 'dark' : 'light') ? null : next);
  applyTheme();
});
if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
applyTheme();

// ---------- Sekme dizini ----------
function renderThumb() {
  thumb.innerHTML = atlas.categories.map((c) =>
    `<a href="#k-${esc(c.id)}" style="--c:${c.color}" data-cat="${esc(c.id)}" title="${esc(c.title)}"><span class="ti-n">${pad2(c.index)}</span><span class="ti-t">${esc(c.title)}</span></a>`
  ).join('');
}
function markThumb(catId) {
  thumb.querySelectorAll('a').forEach((a) => {
    if (a.dataset.cat === catId) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
}

// ---------- Yönlendirme ----------
function parse(hash) {
  const h = decodeURIComponent((hash || '').replace(/^#/, ''));
  if (!h) return { name: 'home' };
  if (h.startsWith('t-')) return { name: 'term', id: h.slice(2) };
  if (h.startsWith('k-')) return { name: 'cat', id: h.slice(2) };
  if (h === 'kartlar') return { name: 'cards', id: 'hepsi' };
  if (h.startsWith('kartlar-')) return { name: 'cards', id: h.slice(8) };
  if (h === 'test') return { name: 'quiz', id: 'hepsi' };
  if (h.startsWith('test-')) return { name: 'quiz', id: h.slice(5) };
  if (h === 'arama') return { name: 'search' };
  if (h === 'mulakat') return { name: 'interview', id: 'hepsi' };
  if (h.startsWith('mulakat-')) return { name: 'interview', id: h.slice(8) };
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
    case 'home': html = homeView(); break;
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
    case 'search': html = searchView(); title = 'Ara | Fullstack Atlas'; break;
    default: html = notFoundView(); title = 'Bulunamadı | Fullstack Atlas';
  }

  main.innerHTML = html;
  document.getElementById('toast').classList.remove('show');
  main.dataset.view = r.name;
  document.title = title;
  markThumb(currentCat);
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = (r.name === 'cards' && a.dataset.nav === 'kartlar') || (r.name === 'quiz' && a.dataset.nav === 'test') || (r.name === 'interview' && a.dataset.nav === 'mulakat') || ((r.name === 'paths' || r.name === 'path') && a.dataset.nav === 'rotalar') || (r.name === 'search' && a.dataset.nav === 'arama');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  if (r.name === 'term') cleanup = mountTerm(main, r.id);
  else if (r.name === 'cards') cleanup = mountCards(main, r.id);
  else if (r.name === 'quiz') cleanup = mountQuiz(main, r.id);
  else if (r.name === 'interview') cleanup = mountInterview(main, r.id);
  else if (r.name === 'search') cleanup = mountSearch(main);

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
  if (e.key === '/' && !isTyping(e) && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    if (location.hash === '#arama') document.getElementById('q')?.focus();
    else location.hash = '#arama';
  }
});

// Öğrenilen sayısı değişince ana sayfa yeniden çizilir (başka sekmede değil, bu sekmede).
onChange(() => { if (main.dataset.view === 'home') route(); });

loadAtlas()
  .then(() => {
    renderThumb();
    ready = true;
    route();
  })
  .catch((err) => {
    console.error(err);
    main.innerHTML = `<section class="empty"><h1 id="pageTitle">Atlas yüklenemedi</h1>
      <p>İçerik dosyaları okunamadı. Sayfayı bir statik sunucu üzerinden açtığından emin ol (README'de nasıl yapılacağı yazıyor); dosyayı doğrudan çift tıklayarak açmak tarayıcıda içerik okumayı engeller.</p></section>`;
  });
