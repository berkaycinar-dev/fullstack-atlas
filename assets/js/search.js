// Anlık arama: terim adı, diğer adlar ve kısa tanım içinde.
import { esc } from './md.js';
import { atlas, getCategory, tint } from './data.js';
import { fold, levelBadge, coord, tab } from './ui.js';
import { navigate } from './router.js';

let lastQuery = '';
let index = null;

function buildIndex() {
  index = atlas.order.map((id) => {
    const t = atlas.terms.get(id);
    return {
      t,
      name: fold(t.term),
      aka: fold((t.aka || []).join(' | ')),
      card: fold(t.card || ''),
    };
  });
}

function search(q) {
  const words = fold(q).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = [];
  for (const row of index) {
    let score = 0;
    let ok = true;
    for (const w of words) {
      let s = 0;
      if (row.name.startsWith(w)) s = 10;
      else if (row.name.includes(w)) s = 7;
      else if (row.aka.includes(w)) s = 5;
      else if (row.card.includes(w)) s = 2;
      if (!s) { ok = false; break; }
      score += s;
    }
    if (ok) hits.push({ row, score: score + (row.t.ready ? 1 : 0) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 40).map((h) => h.row.t);
}

/** Eşleşen kısmı vurgular; katlanmış metin ile asıl metin aynı uzunlukta olduğu sürece. */
function mark(text, q) {
  const words = fold(q).trim().split(/\s+/).filter((w) => w.length > 1);
  const f = fold(text);
  if (!words.length || f.length !== text.length) return esc(text);
  const ranges = [];
  for (const w of words) {
    let i = f.indexOf(w);
    while (i > -1) { ranges.push([i, i + w.length]); i = f.indexOf(w, i + w.length); }
  }
  if (!ranges.length) return esc(text);
  ranges.sort((a, b) => a[0] - b[0]);
  let out = '';
  let pos = 0;
  for (const [s, e] of ranges) {
    if (s < pos) continue;
    out += esc(text.slice(pos, s)) + `<mark>${esc(text.slice(s, e))}</mark>`;
    pos = e;
  }
  return out + esc(text.slice(pos));
}

export function searchView() {
  return `
  <section class="finder">
    <h1 id="pageTitle" tabindex="-1">Ara</h1>
    <div class="finder-box">
      <label for="q" class="sr-only">Terim, diğer ad ya da tanım ara</label>
      <input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="ör. closure, jwt, önbellek" value="${esc(lastQuery)}" aria-controls="results" aria-describedby="searchHelp">
    </div>
    <p id="searchHelp" class="hint">Yazdıkça sonuçlar gelir. Aşağı ok ile sonuçlara in, Enter ile aç.</p>
    <p id="resultCount" class="result-count" role="status" aria-live="polite"></p>
    <ol id="results" class="results"></ol>
  </section>`;
}

export function mountSearch(root) {
  if (!index) buildIndex();
  const input = root.querySelector('#q');
  const list = root.querySelector('#results');
  const count = root.querySelector('#resultCount');

  function render() {
    const q = input.value;
    lastQuery = q;
    if (!q.trim()) {
      list.innerHTML = '';
      count.textContent = `${atlas.order.length} terim içinde arayabilirsin.`;
      return;
    }
    const hits = search(q);
    count.textContent = hits.length ? `${hits.length} sonuç` : `"${q}" için sonuç yok. Daha kısa ya da İngilizce adını dene.`;
    list.innerHTML = hits.map((t) => {
      const c = getCategory(t.category);
      return `<li><a class="result" href="/terim/${esc(t.id)}" style="${tint(c)}">
        ${tab(c)}
        <span class="result-main">
          <span class="result-term">${mark(t.term, q)}${t.aka && t.aka.length ? ` <span class="result-aka">${mark(t.aka.join(', '), q)}</span>` : ''}</span>
          <span class="result-card">${t.ready ? mark(t.card, q) : 'Yakında'}</span>
        </span>
        <span class="result-side"><span class="entry-coord">${coord(t)}</span>${t.ready ? levelBadge(t.level) : ''}</span>
      </a></li>`;
    }).join('');
  }

  const onInput = () => render();
  const onKey = (e) => {
    const links = [...list.querySelectorAll('a.result')];
    const i = links.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      if (!links.length) return;
      e.preventDefault();
      links[Math.min(links.length - 1, i + 1)].focus();
    } else if (e.key === 'ArrowUp' && i > -1) {
      e.preventDefault();
      if (i === 0) input.focus(); else links[i - 1].focus();
    } else if (e.key === 'Enter' && document.activeElement === input && links[0]) {
      e.preventDefault();
      navigate(links[0].getAttribute('href'));
    } else if (e.key === 'Escape' && document.activeElement === input) {
      input.value = '';
      render();
    }
  };
  input.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  render();
  requestAnimationFrame(() => { input.focus(); input.select(); });
  return () => {
    input.removeEventListener('input', onInput);
    root.removeEventListener('keydown', onKey);
  };
}
