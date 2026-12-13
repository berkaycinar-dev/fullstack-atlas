// Ana sayfa, kategori ve terim sayfaları.
import { esc, md, inline, codeBlock } from './md.js';
import { atlas, getCategory, getTerm, readyTerms } from './data.js';
import { isLearned, learnedCount, setLearned, isDue, cardState } from './store.js';
import { NEW_PER_SESSION } from './cards.js';
import { routeNavFor } from './paths.js';
import { levelBadge, coord, tab, pad2, learnedTick, toast } from './ui.js';

const TOTAL = () => atlas.order.length;

// ---------------- Ana sayfa ----------------
export function homeView() {
  const total = TOTAL();
  const learned = learnedCount(atlas.order);
  const ready = readyTerms();
  // Bugünkü tur: vadesi gelen tekrarlar + en fazla NEW_PER_SESSION yeni kart
  const reviewDue = ready.filter((t) => cardState(t.id) && isDue(t.id)).length;
  const fresh = ready.filter((t) => !cardState(t.id)).length;
  const due = reviewDue + Math.min(fresh, NEW_PER_SESSION);
  const readyCats = atlas.categories.filter((c) => c.available).length;

  const survey = atlas.categories.map((c) => {
    const cells = c.termIds.map((id) => {
      const t = getTerm(id);
      const state = isLearned(id) ? 'on' : t.ready ? 'open' : 'soon';
      const label = `${t.term}${state === 'on' ? ', öğrenildi' : state === 'soon' ? ', yakında' : ''}`;
      return t.ready
        ? `<a class="cell ${state}" href="#t-${esc(id)}" title="${esc(label)}" tabindex="-1" aria-hidden="true"></a>`
        : `<span class="cell ${state}" title="${esc(label)}" aria-hidden="true"></span>`;
    }).join('');
    return `<span class="survey-group" style="--c:${c.color}">${cells}</span>`;
  }).join('');

  const plates = atlas.categories.map((c) => {
    const n = c.termIds.length;
    const l = learnedCount(c.termIds);
    const pct = Math.round((l / n) * 100);
    return `<li class="plate${c.available ? '' : ' is-soon'}" style="--c:${c.color}">
      <a href="#k-${esc(c.id)}" class="plate-link">
        <span class="plate-tab" aria-hidden="true">${pad2(c.index)}</span>
        <span class="plate-title">${esc(c.title)}</span>
        <span class="plate-desc">${esc(c.desc)}</span>
        <span class="plate-meta">
          <span>${n} terim</span>
          ${c.available ? `<span>${l}/${n} öğrenildi</span>` : '<span class="soon-label">Yakında</span>'}
        </span>
        <span class="plate-bar" aria-hidden="true"><span style="width:${pct}%"></span></span>
      </a>
    </li>`;
  }).join('');

  return `
  <section class="hero" aria-labelledby="pageTitle">
    <h1 id="pageTitle" tabindex="-1" class="hero-title"><span>Fullstack</span> <span>Atlas</span></h1>
    <div class="hero-body">
      <p class="hero-lede">Full stack temellerinin Türkçe saha rehberi. ${total} terim, ${atlas.categories.length} bölge. Her terimde kısa tanım, bir benzetme, teknik detay, örnek kod ve mülakatta nasıl anlatacağın var.</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#kartlar">Bugünün kartları <span class="btn-count">${ready.length ? `${due} kart` : 'içerik bekleniyor'}</span></a>
        <a class="btn" href="#rotalar">Öğrenme rotaları</a>
        <a class="btn" href="#mulakat">Mülakat provası</a>
        <a class="btn" href="#test">Kendini test et</a>
      </div>
    </div>
  </section>

  <section class="survey" aria-labelledby="surveyTitle">
    <div class="survey-head">
      <h2 id="surveyTitle">Keşif haritası</h2>
      <p class="survey-count"><strong>${learned}</strong> / ${total} terim öğrenildi</p>
    </div>
    <div class="survey-grid" role="img" aria-label="${learned} / ${total} terim öğrenildi; ${readyCats} kategori yayında">${survey}</div>
    <p class="survey-legend"><span class="cell on" aria-hidden="true"></span> öğrenildi <span class="cell open" aria-hidden="true"></span> okunabilir <span class="cell soon" aria-hidden="true"></span> yakında</p>
  </section>

  <section class="index" aria-labelledby="indexTitle">
    <h2 id="indexTitle">Bölgeler</h2>
    <ol class="plates">${plates}</ol>
  </section>`;
}

// ---------------- Kategori ----------------
export function categoryView(id) {
  const c = getCategory(id);
  if (!c) return notFoundView();
  const n = c.termIds.length;
  const l = learnedCount(c.termIds);
  const rows = c.termIds.map((tid) => {
    const t = getTerm(tid);
    const on = isLearned(tid);
    return `<li class="entry${t.ready ? '' : ' is-soon'}${on ? ' is-learned' : ''}">
      <a href="#t-${esc(tid)}">
        <span class="entry-coord">${coord(t)}</span>
        <span class="entry-term">${esc(t.term)}${t.aka && t.aka.length ? `<span class="entry-aka">${esc(t.aka[0])}</span>` : ''}</span>
        <span class="entry-meta">${t.ready ? levelBadge(t.level) : '<span class="soon-label">Yakında</span>'}${learnedTick(on)}</span>
      </a>
    </li>`;
  }).join('');

  return `
  <article class="cat" style="--c:${c.color}">
    <header class="cat-head">
      <span class="cat-tab" aria-hidden="true">${pad2(c.index)}</span>
      <div>
        <p class="crumb"><a href="#">Atlas</a> / Bölge ${pad2(c.index)}</p>
        <h1 id="pageTitle" tabindex="-1">${esc(c.title)}</h1>
        <p class="cat-desc">${esc(c.desc)}. ${n} terim, ${l} tanesini öğrendin.</p>
      </div>
    </header>
    ${c.available ? `<div class="cat-actions">
      <a class="btn btn-primary" href="#kartlar-${esc(c.id)}">Bu bölgenin kartları</a>
      <a class="btn" href="#test-${esc(c.id)}">Bu bölgeden test</a>
    </div>` : `<p class="notice">Bu bölgenin içeriği yazılıyor. Terim listesi şimdiden burada; yazılar eklenince sayfalar kendiliğinden açılır.</p>`}
    <ol class="entries">${rows}</ol>
  </article>`;
}

// ---------------- Terim ----------------
export function termView(id) {
  const t = getTerm(id);
  if (!t) return notFoundView();
  const c = getCategory(t.category);
  const ids = c.termIds;
  const i = ids.indexOf(id);
  const prev = i > 0 ? getTerm(ids[i - 1]) : null;
  const next = i < ids.length - 1 ? getTerm(ids[i + 1]) : null;
  const learned = isLearned(id);

  const head = `
    <header class="term-head">
      <p class="crumb"><a href="#">Atlas</a> / <a href="#k-${esc(c.id)}">${esc(c.title)}</a></p>
      <div class="term-plate">${tab(c, 'tab-lg')}<span class="term-coord">${coord(t)}</span>${t.ready ? levelBadge(t.level) : ''}</div>
      <h1 id="pageTitle" tabindex="-1" class="term-title">${esc(t.term)}</h1>
      ${t.ready && t.aka.length ? `<p class="term-aka">${t.aka.map(esc).join(', ')}</p>` : ''}
      ${t.ready ? learnButton(learned) : ''}
    </header>`;

  const pager = `
    <nav class="pager" aria-label="Bölge içinde gezinme">
      ${prev ? `<a class="pager-prev" href="#t-${esc(prev.id)}" rel="prev"><span class="pager-dir">Önceki</span><span class="pager-name">${esc(prev.term)}</span></a>` : '<span></span>'}
      ${next ? `<a class="pager-next" href="#t-${esc(next.id)}" rel="next"><span class="pager-dir">Sonraki</span><span class="pager-name">${esc(next.term)}</span></a>` : `<a class="pager-next" href="#k-${esc(c.id)}"><span class="pager-dir">Bölge sonu</span><span class="pager-name">${esc(c.title)}</span></a>`}
    </nav>`;

  if (!t.ready) {
    return `<article class="term" style="--c:${c.color}">${head}
      <div class="term-body"><section class="sec"><p class="notice">Bu terimin sayfası henüz yazılmadı. Yakında burada kısa tanım, benzetme, teknik detay ve mülakat cevabı olacak.</p></section></div>
      ${routeNavFor(id)}${pager}</article>`;
  }

  const sections = [];
  sections.push(`<section class="sec sec-card" aria-labelledby="h-card">
    <h2 id="h-card">Kısa tanım</h2>
    <div class="defcard">${inline(t.card)}</div>
  </section>`);
  if (t.analogy) sections.push(`<aside class="sec sec-analogy" aria-labelledby="h-analogy">
    <h2 id="h-analogy">Benzetme</h2>
    <div class="analogy">${md(t.analogy)}</div>
  </aside>`);
  if (t.explain) sections.push(`<section class="sec sec-explain" aria-labelledby="h-explain">
    <h2 id="h-explain">Basit anlatım</h2>
    <div class="prose">${md(t.explain)}</div>
  </section>`);
  if (t.technical.length) sections.push(`<section class="sec sec-tech" aria-labelledby="h-tech">
    <h2 id="h-tech">Teknik detay</h2>
    <ul class="techlist">${t.technical.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>
  </section>`);
  if (t.example) sections.push(`<section class="sec sec-example" aria-labelledby="h-example">
    <h2 id="h-example">Örnek</h2>
    <figure class="example">
      <div class="example-bar"><span class="example-lang">${esc(t.example.lang || 'kod')}</span><button type="button" class="copy" data-copy>Kopyala</button></div>
      ${codeBlock(t.example.code, t.example.lang)}
      ${t.example.note ? `<figcaption>${inline(t.example.note)}</figcaption>` : ''}
    </figure>
  </section>`);
  if (t.interview) sections.push(`<section class="sec sec-interview" aria-labelledby="h-interview">
    <h2 id="h-interview">Mülakatta böyle anlatırdım</h2>
    <blockquote class="spoken">${md(t.interview)}</blockquote>
  </section>`);
  if (t.questions.length) sections.push(`<section class="sec sec-questions" aria-labelledby="h-q">
    <h2 id="h-q">Mülakat soruları</h2>
    <div class="qa">${t.questions.map((q, k) => `<details>
      <summary><span class="qa-n">S${k + 1}</span><span class="qa-q">${inline(q.q)}</span></summary>
      <div class="qa-a">${md(q.a)}</div>
    </details>`).join('')}</div>
  </section>`);
  const rel = t.related.map(getTerm).filter(Boolean);
  if (rel.length) sections.push(`<section class="sec sec-related" aria-labelledby="h-rel">
    <h2 id="h-rel">İlgili terimler</h2>
    <ul class="related">${rel.map((r) => {
      const rc = getCategory(r.category);
      return `<li><a href="#t-${esc(r.id)}" style="--c:${rc.color}"><span class="related-coord">${coord(r)}</span>${esc(r.term)}</a></li>`;
    }).join('')}</ul>
  </section>`);

  return `<article class="term" style="--c:${c.color}">${head}
    <div class="term-body">${sections.join('')}</div>
    <div class="term-foot">${learnButton(learned)}</div>
    ${routeNavFor(id)}
    ${pager}
  </article>`;
}

function learnButton(on) {
  return `<button type="button" class="learn" data-learn aria-pressed="${on}">
    <span class="learn-box" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M2 8.5 6 12.5 14 3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square"/></svg></span>
    <span class="learn-label">${on ? 'Öğrendim' : 'Öğrendim olarak işaretle'}</span>
  </button>`;
}

export function mountTerm(root, id) {
  const onClick = async (e) => {
    const learnBtn = e.target.closest('[data-learn]');
    if (learnBtn) {
      const next = !isLearned(id);
      setLearned(id, next);
      root.querySelectorAll('[data-learn]').forEach((b) => {
        b.setAttribute('aria-pressed', String(next));
        b.querySelector('.learn-label').textContent = next ? 'Öğrendim' : 'Öğrendim olarak işaretle';
      });
      toast(next ? 'Öğrenildi olarak işaretlendi' : 'İşaret kaldırıldı');
      return;
    }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      const code = copyBtn.closest('figure').querySelector('pre').innerText;
      const ok = await copyText(code);
      copyBtn.textContent = ok ? 'Kopyalandı' : 'Kopyalanamadı';
      setTimeout(() => { copyBtn.textContent = 'Kopyala'; }, 1600);
    }
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Pano API'si yoksa (ör. iframe izni) eski yöntem.
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch { return false; }
  }
}

export function notFoundView() {
  return `<section class="empty">
    <h1 id="pageTitle" tabindex="-1">Bu sayfa haritada yok</h1>
    <p>Bağlantı eski ya da yanlış yazılmış olabilir.</p>
    <p><a class="btn" href="#">Atlasa dön</a> <a class="btn" href="#arama">Terim ara</a></p>
  </section>`;
}
