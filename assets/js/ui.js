// Ortak görünüm yardımcıları.
import { esc } from './md.js';
import { getCategory, tint } from './data.js';
import { afterNextRoute } from './router.js';

export const LEVEL_LABEL = { temel: 'Temel', orta: 'Orta', ileri: 'İleri' };

export function levelBadge(level) {
  if (!level) return '';
  return `<span class="level level-${esc(level)}" title="Zorluk: ${esc(LEVEL_LABEL[level])}">${esc(LEVEL_LABEL[level])}<span class="level-pips" aria-hidden="true"><i></i><i></i><i></i></span></span>`;
}

export const pad2 = (n) => String(n).padStart(2, '0');

/** Atlas koordinatı: kategori sırası . terim sırası (ör. 03.07) */
export function coord(term) {
  const cat = getCategory(term.category);
  return `${pad2(cat.index)}.${pad2(term.pos)}`;
}

export function tab(cat, extra = '') {
  return `<span class="tab ${extra}" style="${tint(cat)}" aria-hidden="true">${esc(abbr(cat))}</span>`;
}

/** Konu kısaltması: bilinen başlıklar tablodan, diğerleri ilk ve son kelimenin baş harfi ("Web temelleri" -> "WT"). */
const ABBR = {
  javascript: 'JS', typescript: 'TS', 'veritabanları': 'VT', performans: 'PF', test: 'TE',
  'react ve frontend': 'RE', 'devops ve deploy': 'DO', 'kimlik doğrulama ve güvenlik': 'GV',
  'gerçek zamanlı iletişim': 'GZ', 'html ve css': 'HC', 'api tasarımı': 'API',
};
export function abbr(cat) {
  const known = ABBR[String(cat.title).toLocaleLowerCase('tr')];
  if (known) return known;
  const words = String(cat.title).split(/\s+/).filter((w) => w && !['ve', 've/'].includes(w.toLocaleLowerCase('tr')));
  if (words[0] && /^[A-ZÇĞİÖŞÜ]{2,4}$/.test(words[0])) return words[0];
  const up = (w) => w.slice(0, 1).toLocaleUpperCase('tr');
  if (words.length === 1) {
    const w = words[0];
    return up(w) + w.slice(1, 2).toLocaleUpperCase('tr');
  }
  return up(words[0]) + up(words[words.length - 1]);
}

/** Konu rozeti (renkli kutu içinde kısaltma) */
export function catBadge(cat, extra = '') {
  return `<span class="cat-badge ${extra}" style="${tint(cat)}" aria-hidden="true">${esc(abbr(cat))}</span>`;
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

export const KEYS_OFF = 'atlas.keys';
export function charKeysOff() { try { return localStorage.getItem(KEYS_OFF) === 'off'; } catch { return false; } }

/** Seçim kutusu rotayı değiştirince odak başlığa sıçramasın (WCAG 3.2.2): yeni sayfadaki aynı kutuda kalır. */
export function keepFocus(selector) {
  afterNextRoute(() => document.querySelector(`#main ${selector}`)?.focus());
}

/** Klavye kısayolu yok sayılsın mı: yazı alanı ya da kapatılmış tek tuş kısayolu (WCAG 2.1.4) */
export function isTyping(e) {
  const t = e.target;
  if (e.key && e.key.length === 1 && e.key !== ' ' && charKeysOff()) return true;
  return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

export function deckOptions(categories, selected) {
  return [`<option value="hepsi"${selected === 'hepsi' ? ' selected' : ''}>Tüm kategoriler</option>`]
    .concat(categories.map((c) =>
      `<option value="${esc(c.id)}"${selected === c.id ? ' selected' : ''}${c.available ? '' : ' disabled'}>${pad2(c.index)} ${esc(c.title)}${c.available ? ` (${c.readyCount})` : ' (yakında)'}</option>`))
    .join('');
}

/** Kod örneğinin editör penceresindeki dosya adı */
const EXT = { js: 'js', javascript: 'js', ts: 'ts', typescript: 'ts', jsx: 'jsx', tsx: 'tsx', json: 'json', yaml: 'yml', yml: 'yml', bash: 'sh', sh: 'sh', shell: 'sh', html: 'html', css: 'css', sql: 'sql', graphql: 'graphql', proto: 'proto', nginx: 'conf', hcl: 'tf', gherkin: 'feature', http: 'http', python: 'py', py: 'py', go: 'go' };
export function fileName(lang) {
  const l = String(lang || '').toLowerCase();
  if (l === 'dockerfile') return 'Dockerfile';
  return `ornek.${EXT[l] || l || 'txt'}`;
}
