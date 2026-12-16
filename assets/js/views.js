// Bugün (ana sayfa), konular, konu ve terim sayfaları.
import { esc, md, inline, codeBlock } from './md.js';
import { atlas, getCategory, getTerm, readyTerms, tint } from './data.js';
import { isLearned, learnedCount, setLearned, isDue, cardState } from './store.js';
import { NEW_PER_SESSION } from './cards.js';
import { routeNavFor } from './paths.js';
import { shelf, heatmap, stats, DAILY_GOAL } from './today.js';
import { levelBadge, coord, pad2, learnedTick, toast, catBadge, fileName } from './ui.js';

const TOTAL = () => atlas.order.length;
const DAY = 86400000;

const weekdayFmt = new Intl.DateTimeFormat('tr-TR', { weekday: 'long' });
const dayMonthFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long' });
const shortFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
const cap = (s) => s.slice(0, 1).toLocaleUpperCase('tr') + s.slice(1);

/** Konudaki ilerleme: öğrenilen sayısı ve sıradaki (öğrenilmemiş, okunabilir) terim */
function catProgress(c) {
  const n = c.termIds.length;
  const l = learnedCount(c.termIds);
  const nextId = c.termIds.find((id) => !isLearned(id) && getTerm(id).ready) || null;
  return { n, l, pct: Math.round((l / n) * 100), next: nextId ? getTerm(nextId) : null };
}

function bar(pct, label) {
  return `<span class="plate-bar"${label ? ` role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"` : ' aria-hidden="true"'}><span style="width:${pct}%"></span></span>`;
}

/** İki ayrı ölçüt yan yana: elle konan "Öğrendim" işareti ve Leitner kutularındaki kartlar. */
function twoProgress(ready) {
  const total = TOTAL();
  const learned = learnedCount(atlas.order);
  const onShelf = ready.filter((t) => cardState(t.id)).length;
  const item = ({ cls, title, n, of, unit, text, href, link }) => `<div class="twin twin-${cls}">
      <h3>${title}</h3>
      <p class="twin-v"><strong>${n}</strong> / ${of} ${unit}</p>
      ${bar(of ? Math.round((n / of) * 100) : 0, title)}
      <p class="twin-d">${text}</p>
      <a class="btn" href="${href}">${link}</a>
    </div>`;
  return `<section class="progress2" aria-labelledby="progressTitle">
    <div class="sec-head"><h2 id="progressTitle">İki ayrı ilerleme</h2></div>
    <p class="hint">Biri diğerini değiştirmez: kartta "Biliyordum" demek terimi öğrenildi yapmaz.</p>
    <div class="twins">
      ${item({ cls: 'learned', title: 'Öğrendim işareti', n: learned, of: total, unit: 'terim öğrenildi', text: 'Terim sayfasında sen koyarsın. Konu ve rota ilerlemesi buna göre dolar.', href: '/konular', link: 'Konulara git' })}
      ${item({ cls: 'cards', title: 'Kart tekrarı', n: onShelf, of: ready.length, unit: 'kart rafta', text: 'Kart puanın yalnızca kartın Leitner kutusunu, yani ne zaman tekrar geleceğini belirler. Mülakatta zayıf kalan terimin kartı 1. kutuya döner.', href: '/kartlar', link: 'Kartlara git' })}
    </div>
  </section>`;
}

// ---------------- Bugün (ana sayfa) ----------------
export function homeView() {
  const now = Date.now();
  const ready = readyTerms();
  const reviews = ready.filter((t) => cardState(t.id) && isDue(t.id, now));
  const freshAll = ready.filter((t) => !cardState(t.id)).length;
  const fresh = Math.min(freshAll, NEW_PER_SESSION);
  const due = reviews.length + fresh;
  const minutes = Math.max(1, Math.round((due * 40) / 60));

  // Bugünkü karışım: vadesi gelen tekrarların konuları + yeni kartlar
  const byCat = new Map();
  for (const t of reviews) byCat.set(t.category, (byCat.get(t.category) || 0) + 1);
  const mix = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => {
    const c = getCategory(id);
    return `<li class="mix-chip" style="${tint(c)}"><span class="dot"></span>${esc(c.title)} · ${n}</li>`;
  });
  if (fresh) mix.push(`<li class="mix-chip mix-new"><span class="dot"></span>Yeni terim · ${fresh}</li>`);

  const dateLine = `${cap(weekdayFmt.format(now))}, ${dayMonthFmt.format(now)} · hedef: günde ${DAILY_GOAL} kart`;
  let title; let sub; let cta;
  if (!ready.length) {
    title = 'İçerik bekleniyor';
    sub = 'Henüz okunabilir terim yok. İçerik dosyaları eklenince kartlar burada görünür.';
    cta = '<a class="btn btn-primary btn-lg" href="/konular">Konulara bak</a>';
  } else if (!due) {
    const nextDue = ready.map((t) => cardState(t.id)).filter(Boolean).reduce((m, s) => Math.min(m, s.due), Infinity);
    title = 'Bugünlük tekrar bitti';
    sub = Number.isFinite(nextDue)
      ? `Vadesi gelen kart kalmadı. Sıradaki tekrar ${shortFmt.format(nextDue)}. İstersen bütün desteyi karıştırıp çalışabilirsin.`
      : 'Vadesi gelen kart kalmadı.';
    cta = '<a class="btn btn-primary btn-lg" href="/kartlar">Yine de çalış</a>';
  } else {
    title = `Bugün ${due} kart seni bekliyor`;
    sub = `Yaklaşık ${minutes} dakika. ${reviews.length} tekrar, ${fresh} yeni terim.`;
    cta = `<a class="btn btn-primary btn-lg" href="/kartlar">Tekrara başla<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>`;
  }

  // Kaldığın konular: başlanmış ama bitmemiş konular önce; hiç yoksa ilk okunabilir konular
  const avail = atlas.categories.filter((c) => c.available).map((c) => ({ c, p: catProgress(c) }));
  const started = avail.filter((x) => x.p.l > 0 && x.p.next).sort((a, b) => b.p.l / b.p.n - a.p.l / a.p.n);
  const resume = (started.length ? started : avail.filter((x) => x.p.next)).slice(0, 5);
  const resumeRows = resume.map(({ c, p }) => `<li class="resume-row" style="${tint(c)}">
      ${catBadge(c)}
      <div class="resume-main">
        <a class="resume-title" href="/konu/${esc(c.id)}">${esc(c.title)}</a>
        <p class="resume-meta">${p.l} / ${p.n} öğrenildi${p.next ? ` · sıradaki: ${esc(p.next.term)}` : ''}</p>
      </div>
      ${bar(p.pct, `${c.title} ilerlemesi`)}
      <a class="btn" href="/terim/${esc(p.next.id)}" aria-label="${esc(`${p.l ? 'Devam et' : 'Başla'}: ${c.title}, ${p.next.term}`)}">${p.l ? 'Devam et' : 'Başla'}</a>
    </li>`).join('');

  return `
  <section class="today bleed" aria-labelledby="pageTitle">
    <div class="today-main">
      <p class="today-date">${esc(dateLine)}</p>
      <h1 id="pageTitle" tabindex="-1">${esc(title)}</h1>
      ${mix.length ? `<ul class="mix" aria-label="Bugünkü kartların konuları">${mix.join('')}</ul>` : ''}
      <p class="today-sub">${esc(sub)}</p>
      <div class="today-actions">
        ${cta}
        <a class="btn btn-ghost btn-lg" href="/test">Hızlı test</a>
        <a class="btn btn-ghost btn-lg" href="/mulakat">Mülakat provası</a>
        <a class="today-link" href="/rotalar">Öğrenme rotaları</a>
      </div>
    </div>
    <div class="today-shelf">${shelf(ready.map((t) => t.id))}</div>
  </section>

  ${twoProgress(ready)}
  ${stats()}
  ${heatmap()}

  <section class="resume" aria-labelledby="resumeTitle">
    <div class="sec-head">
      <h2 id="resumeTitle">${started.length ? 'Kaldığın konular' : 'Başlamak için konular'}</h2>
      <a href="/konular">${atlas.categories.length} konunun hepsi</a>
    </div>
    ${started.length ? '' : '<p class="hint">Bir terimi okuyup "Öğrendim" dediğinde konu burada ilerler.</p>'}
    ${resumeRows ? `<ol class="resume-list">${resumeRows}</ol>` : '<p class="notice">Okunabilir konu yok.</p>'}
  </section>`;
}

// ---------------- Konular ----------------
export function topicsView() {
  const total = TOTAL();
  const learned = learnedCount(atlas.order);

  const survey = atlas.categories.map((c) => {
    const cells = c.termIds.map((id) => {
      const t = getTerm(id);
      const state = isLearned(id) ? 'on' : t.ready ? 'open' : 'soon';
      const label = `${t.term}${state === 'on' ? ', öğrenildi' : state === 'soon' ? ', yakında' : ''}`;
      return t.ready
        ? `<a class="cell ${state}" href="/terim/${esc(id)}" title="${esc(label)}" tabindex="-1" aria-hidden="true"></a>`
        : `<span class="cell ${state}" title="${esc(label)}" aria-hidden="true"></span>`;
    }).join('');
    return `<span class="survey-group" style="${tint(c)}">${cells}</span>`;
  }).join('');

  const plates = atlas.categories.map((c) => {
    const p = catProgress(c);
    return `<li class="plate${c.available ? '' : ' is-soon'}" style="${tint(c)}">
      <a href="/konu/${esc(c.id)}" class="plate-link">
        <span class="plate-top">${catBadge(c)}<span class="plate-n">${pad2(c.index)}</span></span>
        <span class="plate-title">${esc(c.title)}</span>
        <span class="plate-desc">${esc(c.desc)}</span>
        <span class="plate-meta">
          <span>${p.n} terim</span>
          ${c.available ? `<span>${p.l} / ${p.n} öğrenildi</span>` : '<span class="soon-label">Yakında</span>'}
        </span>
        ${bar(p.pct)}
      </a>
    </li>`;
  }).join('');

  return `
  <section class="page-head" aria-labelledby="pageTitle">
    <h1 id="pageTitle" tabindex="-1">Konular</h1>
    <p class="lede">${total} terim, ${atlas.categories.length} konu. Her terimde kısa tanım, bir benzetme, teknik detay, örnek kod ve mülakatta nasıl anlatacağın var.</p>
  </section>

  <section class="survey card" aria-labelledby="surveyTitle">
    <div class="sec-head">
      <h2 id="surveyTitle">Keşif haritası</h2>
      <p class="survey-count"><strong>${learned}</strong> / ${total} terim öğrenildi</p>
    </div>
    <div class="survey-grid" aria-hidden="true">${survey}</div>
    <p class="survey-legend"><span class="cell on" aria-hidden="true"></span> öğrenildi <span class="cell open" aria-hidden="true"></span> okunabilir <span class="cell soon" aria-hidden="true"></span> yakında</p>
  </section>

  <section class="index" aria-labelledby="indexTitle">
    <h2 id="indexTitle" class="sr-only">Bütün konular</h2>
    <ol class="plates">${plates}</ol>
  </section>`;
}

// ---------------- Konu ----------------
export function categoryView(id) {
  const c = getCategory(id);
  if (!c) return notFoundView();
  const p = catProgress(c);
  const ready = readyTerms(c.id);
  const due = ready.filter((t) => cardState(t.id) && isDue(t.id)).length;
  const rows = c.termIds.map((tid) => {
    const t = getTerm(tid);
    const on = isLearned(tid);
    return `<li class="entry${t.ready ? '' : ' is-soon'}${on ? ' is-learned' : ''}">
      <a href="/terim/${esc(tid)}">
        <span class="entry-coord">${coord(t)}</span>
        <span class="entry-term">${esc(t.term)}${t.aka && t.aka.length ? `<span class="entry-aka">${esc(t.aka[0])}</span>` : ''}</span>
        <span class="entry-meta">${t.ready ? levelBadge(t.level) : '<span class="soon-label">Yakında</span>'}${learnedTick(on)}</span>
      </a>
    </li>`;
  }).join('');

  return `
  <article class="cat" style="${tint(c)}">
    <p class="crumb"><a href="/konular">Konular</a> / ${pad2(c.index)}</p>
    <header class="cat-head">
      <div class="cat-head-top">${catBadge(c, 'cat-badge-lg')}<span class="chip chip-on">${c.termIds.length} terim</span>${due ? `<span class="chip chip-on">${due} tekrar bekliyor</span>` : ''}</div>
      <h1 id="pageTitle" tabindex="-1">${esc(c.title)}</h1>
      <p class="cat-desc">${esc(c.desc)}.</p>
      <div class="cat-progress">
        <span><strong>${p.l}</strong> / ${p.n} öğrenildi</span>
        ${bar(p.pct, `${c.title} ilerlemesi`)}
      </div>
    </header>
    ${c.available ? `<div class="cat-actions">
      ${p.next ? `<a class="btn btn-primary" href="/terim/${esc(p.next.id)}">${p.l ? 'Kaldığın yerden devam et' : 'İlk terimle başla'} <span class="btn-count">${esc(p.next.term)}</span></a>` : ''}
      <a class="btn" href="/kartlar/${esc(c.id)}">Bu konunun kartları</a>
      <a class="btn" href="/test/${esc(c.id)}">Bu konudan test</a>
      <a class="btn" href="/mulakat/${esc(c.id)}">Mülakat provası</a>
    </div>` : '<p class="notice">Bu konunun içeriği yazılıyor. Terim listesi şimdiden burada; yazılar eklenince sayfalar kendiliğinden açılır.</p>'}
    <ol class="entries">${rows}</ol>
  </article>`;
}

// ---------------- Terim ----------------
/** Kod editörü penceresi: üç nokta, dosya adı, kopyala düğmesi */
export function editor(example, { copy = true, name = fileName(example.lang) } = {}) {
  return `<figure class="example">
      <div class="example-bar"><span class="win-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="example-lang">${esc(name)}</span>${copy ? '<button type="button" class="copy" data-copy>Kopyala</button>' : ''}</div>
      ${codeBlock(example.code, example.lang)}
      ${example.note ? `<figcaption>${inline(example.note)}</figcaption>` : ''}
    </figure>`;
}

function reviewInfo(id) {
  const st = cardState(id);
  if (!st) return { chip: 'Yeni kart', line: 'Henüz kartlarda çalışılmadı' };
  const days = Math.ceil((st.due - Date.now()) / DAY);
  const when = days <= 0 ? 'bugün' : days === 1 ? 'yarın' : `${days} gün sonra`;
  return { chip: `Kutu ${st.box}`, line: `${st.seen} kez çalışıldı · sıradaki tekrar ${when}` };
}

export function termView(id) {
  const t = getTerm(id);
  if (!t) return notFoundView();
  const c = getCategory(t.category);
  const ids = c.termIds;
  const i = ids.indexOf(id);
  const prev = i > 0 ? getTerm(ids[i - 1]) : null;
  const next = i < ids.length - 1 ? getTerm(ids[i + 1]) : null;
  const learned = isLearned(id);
  const rv = reviewInfo(id);

  const head = `
    <header class="term-head">
      <div class="term-chips">
        <a class="chip chip-cat" href="/konu/${esc(c.id)}">${esc(c.title)}</a>
        ${t.ready ? `<span class="chip chip-on">${levelBadge(t.level)}</span><span class="chip chip-on">${esc(rv.chip)}</span>` : ''}
        <span class="term-coord">${coord(t)}</span>
      </div>
      <h1 id="pageTitle" tabindex="-1" class="term-title">${esc(t.term)}</h1>
      ${t.ready && t.aka.length ? `<p class="term-aka">Diğer adı: ${t.aka.map(esc).join(', ')}</p>` : ''}
      ${t.ready ? `<p class="term-seen">${esc(rv.line)}</p>` : ''}
    </header>`;

  const pager = `
    <nav class="pager" aria-label="Konu içinde gezinme">
      ${prev ? `<a class="pager-prev" href="/terim/${esc(prev.id)}" rel="prev"><span class="pager-dir">Önceki</span><span class="pager-name">${esc(prev.term)}</span></a>` : '<span></span>'}
      ${next ? `<a class="pager-next" href="/terim/${esc(next.id)}" rel="next"><span class="pager-dir">Sonraki</span><span class="pager-name">${esc(next.term)}</span></a>` : `<a class="pager-next" href="/konu/${esc(c.id)}"><span class="pager-dir">Konu sonu</span><span class="pager-name">${esc(c.title)}</span></a>`}
    </nav>`;

  const crumb = `<p class="crumb"><a href="/konular">Konular</a> / <a href="/konu/${esc(c.id)}">${esc(c.title)}</a></p>`;

  if (!t.ready) {
    return `<article class="term" style="${tint(c)}">${crumb}
      <div class="term-sheet">${head}
        <div class="term-body"><section class="sec"><p class="notice">Bu terimin sayfası henüz yazılmadı. Yakında burada kısa tanım, benzetme, teknik detay ve mülakat cevabı olacak.</p></section></div>
      </div>
      ${routeNavFor(id)}${pager}</article>`;
  }

  const sections = [];
  sections.push(`<section class="sec sec-card" aria-labelledby="h-card">
    <h2 id="h-card" class="sr-only">Kısa tanım</h2>
    <div class="defcard">${inline(t.card)}</div>
  </section>`);
  if (t.analogy) sections.push(`<aside class="sec sec-analogy" aria-labelledby="h-analogy">
    <div class="analogy"><h2 id="h-analogy">Benzetme</h2>${md(t.analogy)}</div>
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
    ${editor(t.example)}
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
  if (t.sources.length) sections.push(sourcesSection(t));
  const rel = t.related.map(getTerm).filter(Boolean);
  if (rel.length) sections.push(`<section class="sec sec-related" aria-labelledby="h-rel">
    <h2 id="h-rel">İlgili terimler</h2>
    <ul class="related">${rel.map((r) => {
      const rc = getCategory(r.category);
      return `<li><a href="/terim/${esc(r.id)}" style="${tint(rc)}"><span class="dot"></span>${esc(r.term)}<span class="related-coord">${coord(r)}</span></a></li>`;
    }).join('')}</ul>
  </section>`);

  return `<article class="term" style="${tint(c)}">${crumb}
    <div class="term-sheet">
      ${head}
      <div class="term-body">${sections.join('')}</div>
      <div class="term-foot">${learnButton(learned)}<a class="btn" href="/kartlar/${esc(c.id)}">Bu konunun kartları</a></div>
    </div>
    ${routeNavFor(id)}
    ${pager}
  </article>`;
}

function sourcesSection(t) {
  const date = t.reviewed
    ? `<p class="sources-note">Bağlantılar <time datetime="${esc(t.reviewed)}">${esc(new Date(`${t.reviewed}T00:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }))}</time> tarihinde doğrulandı. Bu tarih terim metninin baştan sona denetlendiği anlamına gelmez.</p>`
    : '';
  return `<section class="sec sec-sources" aria-labelledby="h-src">
    <h2 id="h-src">Resmi kaynaklar</h2>
    <ul class="sources">${t.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}<span class="sr-only"> (yeni sekmede açılır)</span></a><span class="sources-host">${esc(hostOf(s.url))}</span></li>`).join('')}</ul>
    ${date}
  </section>`;
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function learnButton(on) {
  return `<button type="button" class="learn" data-learn aria-pressed="${on}">
    <span class="learn-box" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M2 8.5 6 12.5 14 3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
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

export async function copyText(text) {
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
  return `<section class="empty-state" aria-labelledby="pageTitle">
    <svg class="empty-art" width="120" height="84" viewBox="0 0 120 84" aria-hidden="true"><rect x="6" y="74" width="108" height="6" rx="3" fill="currentColor"/><rect x="14" y="40" width="22" height="34" rx="4" style="fill:var(--box-1)"/><rect x="42" y="24" width="22" height="50" rx="4" style="fill:var(--box-2)"/><rect x="70" y="52" width="22" height="22" rx="4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 4"/></svg>
    <h1 id="pageTitle" tabindex="-1">Bu sayfa rafta yok</h1>
    <p>Bağlantı eski ya da yanlış yazılmış olabilir.</p>
    <div class="empty-actions"><a class="btn btn-primary" href="/">Bugüne dön</a> <a class="btn" href="/arama">Terim ara</a></div>
  </section>`;
}
