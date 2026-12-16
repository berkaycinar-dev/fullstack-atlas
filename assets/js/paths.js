// Öğrenme rotaları: sıralı terim listeleri (content/paths.json). İlerleme "öğrenildi" verisinden gelir.
import { esc } from './md.js';
import { atlas, getCategory, getTerm, getPath, pathsOfTerm, projectsOfPath, tint } from './data.js';
import { isLearned, learnedCount } from './store.js';
import { levelBadge, coord, learnedTick, pad2 } from './ui.js';
import { notFoundView } from './views.js';
import { projectSection } from './projects.js';

function stats(path) {
  const ids = path.steps.map((s) => s.id);
  const done = learnedCount(ids);
  const nextAt = path.steps.findIndex((s) => !isLearned(s.id));
  return { total: ids.length, done, nextAt, pct: Math.round((done / ids.length) * 100) };
}

/** Rotanın ilerleme şeridi: her adım bir hücre, öğrenilen terim kendi bölge renginde dolar. */
function strip(path, withNext = true) {
  const { nextAt } = stats(path);
  return `<span class="route-strip" aria-hidden="true">${path.steps.map((s, i) => {
    const t = getTerm(s.id);
    const c = getCategory(t.category);
    const cls = isLearned(s.id) ? 'on' : withNext && i === nextAt ? 'next' : 'open';
    return `<span class="cell ${cls}" style="${tint(c)}"></span>`;
  }).join('')}</span>`;
}

// ---------------- Rota listesi ----------------
export function pathsView() {
  if (!atlas.paths.length) {
    return `<section class="empty-state"><h1 id="pageTitle" tabindex="-1">Rotalar</h1>
      <p>Öğrenme rotaları şu an yüklenemedi. Terimlere konular üzerinden ulaşabilirsin.</p><div class="empty-actions"><a class="btn btn-primary" href="/konular">Konulara git</a><a class="btn" href="/">Bugüne dön</a></div></section>`;
  }
  const rows = atlas.paths.map((p) => {
    const st = stats(p);
    return `<li class="route" style="${tint(p)}">
      <a class="route-link" href="/rota/${esc(p.id)}">
        <span class="route-tab" aria-hidden="true">R${p.index}</span>
        <span class="route-main">
          <span class="route-title">${esc(p.title)}</span>
          <span class="route-desc">${esc(p.desc)}</span>
          ${strip(p, false)}
        </span>
        <span class="route-meta"><strong>${st.done}</strong> / ${st.total}<span class="route-meta-l">öğrenildi</span></span>
      </a>
    </li>`;
  }).join('');
  return `
  <section class="paths" aria-labelledby="pageTitle">
    <header class="paths-head">
      <h1 id="pageTitle" tabindex="-1">Rotalar</h1>
      <p class="paths-lede">Terimleri bölgelere göre değil, öğrenme sırasına göre gezmek için hazır yollar. Her rota, bir hedefe giden terimleri mantıklı bir sırayla dizer; ilerlemen "öğrendim" işaretlerinden hesaplanır.</p>
    </header>
    <ol class="routes">${rows}</ol>
    ${projectSection(atlas.projects, { more: true })}
  </section>`;
}

// ---------------- Rota sayfası ----------------
export function pathView(id) {
  const p = getPath(id);
  if (!p) return notFoundView();
  const st = stats(p);
  const finished = st.done === st.total;
  const nextTerm = st.nextAt > -1 ? getTerm(p.steps[st.nextAt].id) : null;

  const steps = p.steps.map((s, i) => {
    const t = getTerm(s.id);
    const c = getCategory(t.category);
    const on = isLearned(s.id);
    const isNext = i === st.nextAt;
    return `<li class="wp${on ? ' is-learned' : ''}${isNext ? ' is-next' : ''}${t.ready ? '' : ' is-soon'}" style="${tint(c)}">
      <span class="wp-n" aria-hidden="true">${pad2(i + 1)}</span>
      <div class="wp-body">
        <a class="wp-link" href="/terim/${esc(s.id)}"${isNext ? ' aria-current="step"' : ''}>
          <span class="wp-coord">${coord(t)}</span>
          <span class="wp-term">${esc(t.term)}</span>
          <span class="wp-meta">${isNext ? '<span class="wp-flag">Sıradaki</span>' : ''}${t.ready ? levelBadge(t.level) : '<span class="soon-label">Yakında</span>'}${learnedTick(on)}</span>
        </a>
        ${s.note ? `<p class="wp-note">${esc(s.note)}</p>` : ''}
      </div>
    </li>`;
  }).join('');

  return `
  <article class="route-page" style="${tint(p)}">
    <p class="crumb"><a href="/rotalar">Rotalar</a> / R${p.index}</p>
    <header class="cat-head">
      <div class="cat-head-top"><span class="cat-badge cat-badge-lg route-tab-lg" aria-hidden="true">R${p.index}</span><span class="chip chip-on">${st.total} adım</span></div>
      <h1 id="pageTitle" tabindex="-1">${esc(p.title)}</h1>
      <p class="cat-desc">${esc(p.desc)}</p>
    </header>
    <div class="route-progress">
      <p class="route-count"><strong>${st.done}</strong> / ${st.total} terim öğrenildi</p>
      <span class="plate-bar" role="progressbar" aria-label="Rota ilerlemesi" aria-valuemin="0" aria-valuemax="${st.total}" aria-valuenow="${st.done}"><span style="width:${st.pct}%"></span></span>
      ${strip(p)}
      <div class="cat-actions">
        ${nextTerm
          ? `<a class="btn btn-primary" href="/terim/${esc(nextTerm.id)}">${st.done ? 'Sıradaki terime git' : 'Rotaya başla'} <span class="btn-count">${esc(nextTerm.term)}</span></a>`
          : `<p class="notice route-done">Bu rotadaki bütün terimleri öğrendin. <a href="/rotalar">Başka bir rota seç</a> ya da <a href="/mulakat">mülakat provası yap</a>.</p>`}
      </div>
    </div>
    ${projectSection(projectsOfPath(p.id), { title: 'Bu rotanın projesi', more: true })}
    <ol class="waypoints" aria-label="${esc(p.title)} adımları">${steps}</ol>
    ${finished ? '' : '<p class="hint route-hint">Bir terimi okuyunca "Öğrendim olarak işaretle" de; sıradaki adım buna göre ilerler.</p>'}
  </article>`;
}

// ---------------- Terim sayfasında "bu rotada önceki/sonraki" ----------------
export function routeNavFor(termId) {
  const hits = pathsOfTerm(termId);
  if (!hits.length) return '';
  const blocks = hits.map(({ path, i }) => {
    const prev = i > 0 ? getTerm(path.steps[i - 1].id) : null;
    const next = i < path.steps.length - 1 ? getTerm(path.steps[i + 1].id) : null;
    return `<div class="route-nav-item" style="${tint(path)}">
      <p class="route-nav-title"><span class="route-nav-tab" aria-hidden="true">R${path.index}</span><a href="/rota/${esc(path.id)}">${esc(path.title)}</a> <span class="route-nav-pos">adım ${i + 1} / ${path.steps.length}</span></p>
      <div class="route-nav-links">
        ${prev ? `<a class="route-nav-prev" href="/terim/${esc(prev.id)}"><span class="pager-dir">Rotada önceki</span><span class="pager-name">${esc(prev.term)}</span></a>` : '<span></span>'}
        ${next ? `<a class="route-nav-next" href="/terim/${esc(next.id)}"><span class="pager-dir">Rotada sonraki</span><span class="pager-name">${esc(next.term)}</span></a>` : `<a class="route-nav-next" href="/rota/${esc(path.id)}"><span class="pager-dir">Rota sonu</span><span class="pager-name">${esc(path.title)}</span></a>`}
      </div>
    </div>`;
  }).join('');
  return `<nav class="route-nav" aria-label="Rota içinde gezinme">${blocks}</nav>`;
}
