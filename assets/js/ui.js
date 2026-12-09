// Ortak görünüm yardımcıları.
import { esc } from './md.js';
import { getCategory } from './data.js';

export const LEVEL_LABEL = { temel: 'Temel', orta: 'Orta', ileri: 'İleri' };

export function levelBadge(level) {
  if (!level) return '';
  return `<span class="level level-${esc(level)}" title="Zorluk: ${esc(LEVEL_LABEL[level])}"><span class="level-pips" aria-hidden="true"><i></i><i></i><i></i></span>${esc(LEVEL_LABEL[level])}</span>`;
}

export const pad2 = (n) => String(n).padStart(2, '0');

/** Atlas koordinatı: kategori sırası . terim sırası (ör. 03.07) */
export function coord(term) {
  const cat = getCategory(term.category);
  return `${pad2(cat.index)}.${pad2(term.pos)}`;
}

export function tab(cat, extra = '') {
  return `<span class="tab ${extra}" style="--c:${cat.color}" aria-hidden="true">${pad2(cat.index)}</span>`;
}

export function learnedTick(on) {
  return on
    ? `<span class="tick" title="Öğrenildi"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 8.5 6 12.5 14 3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/></svg><span class="sr-only">Öğrenildi</span></span>`
    : '';
}

/** Türkçe duyarsız arama anahtarı */
const FOLD = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
export function fold(s) {
  return String(s)
    .toLocaleLowerCase('tr')
    .replace(/[çğıöşüâîû]/g, (ch) => FOLD[ch])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/** Klavye kısayolunu yazı alanlarında devre dışı bırakmak için */
export function isTyping(e) {
  const t = e.target;
  return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

export function deckOptions(categories, selected) {
  return [`<option value="hepsi"${selected === 'hepsi' ? ' selected' : ''}>Tüm kategoriler</option>`]
    .concat(categories.map((c) =>
      `<option value="${esc(c.id)}"${selected === c.id ? ' selected' : ''}${c.available ? '' : ' disabled'}>${pad2(c.index)} ${esc(c.title)}${c.available ? ` (${c.readyCount})` : ' (yakında)'}</option>`))
    .join('');
}
