// Ekran: durum tek yerde tutulur, her değişiklikte liste durumdan yeniden çizilir.
import { filterItems, toggle, loadItems, parseFavorites } from './logic.mjs';

const KEY = 'kitaplik.favoriler';
const $ = (id) => document.getElementById(id);

const state = {
  status: 'loading',
  items: [],
  query: '',
  category: 'hepsi',
  onlyFavorites: false,
  favorites: readFavorites(),
};

function readFavorites() {
  try { return parseFavorites(localStorage.getItem(KEY)); } catch { return new Set(); }
}
function saveFavorites() {
  try { localStorage.setItem(KEY, JSON.stringify([...state.favorites])); } catch { /* depo kapalı */ }
}

function row(item) {
  const li = document.createElement('li');
  const title = document.createElement('span');
  title.textContent = `${item.title} (${item.category})`; // textContent: veri HTML olarak yorumlanmaz
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.id = item.id;
  button.setAttribute('aria-pressed', String(state.favorites.has(item.id)));
  button.setAttribute('aria-label', `Favori: ${item.title}`);
  button.textContent = state.favorites.has(item.id) ? '★' : '☆';
  li.append(title, button);
  return li;
}

function render() {
  const visible = state.status === 'ready' ? filterItems(state.items, state) : [];
  $('list').replaceChildren(...visible.map(row));
  $('retry').hidden = state.status !== 'error';
  $('status').textContent = {
    loading: 'Yükleniyor…',
    error: 'Liste alınamadı.',
    ready: visible.length ? `${visible.length} kayıt` : 'Eşleşen kayıt yok.',
  }[state.status];
}

async function load() {
  state.status = 'loading';
  render();
  try {
    state.items = await loadItems('data.json');
    state.status = 'ready';
    const categories = [...new Set(state.items.map((item) => item.category))].sort((a, b) => a.localeCompare(b, 'tr'));
    $('category').replaceChildren(new Option('Hepsi', 'hepsi'), ...categories.map((c) => new Option(c, c)));
    $('category').value = state.category;
  } catch {
    state.status = 'error';
  }
  render();
}

$('search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
$('category').addEventListener('change', (e) => { state.category = e.target.value; render(); });
$('onlyFavorites').addEventListener('change', (e) => { state.onlyFavorites = e.target.checked; render(); });
$('retry').addEventListener('click', load);

// Tek dinleyici (event delegation): satırlar yeniden çizilse de çalışmaya devam eder.
$('list').addEventListener('click', (e) => {
  const button = e.target.closest('button[data-id]');
  if (!button) return;
  const id = Number(button.dataset.id);
  state.favorites = toggle(state.favorites, id);
  saveFavorites();
  render();
  // Yeniden çizim odağı düşürür; klavye kullanıcısı aynı düğmede kalsın.
  ($('list').querySelector(`button[data-id="${id}"]`) ?? $('onlyFavorites')).focus();
});

load();
