// Uygulamalı mini projeler (content/projects.json). Her proje bir rotaya bağlıdır.
// Kilit yoktur: rotadaki ilerleme yalnızca "hazır mısın" önerisini belirler. Aşama işaretleri bu tarayıcıda saklanır.
import { esc, inline } from './md.js';
import { atlas, getPath, getProject, getTerm, tint } from './data.js';
import { isLearned, learnedCount, isStageDone, setStage, stageCount } from './store.js';
import { levelBadge, learnedTick } from './ui.js';
import { editor, copyText, notFoundView } from './views.js';

const FILES = '/content/projects/';

/** Proje durumu: aşama ilerlemesi ve önerilen hazırlık terimlerinden. */
export function projectStatus(p) {
  const total = p.stages.length;
  const done = stageCount(p.id, p.stages.map((s) => s.id));
  const missing = p.prereq.filter((id) => !isLearned(id));
  if (done === total) return { key: 'done', label: 'Tamamlandı', done, total, missing };
  if (done) return { key: 'going', label: `Devam ediyor (${done}/${total})`, done, total, missing };
  if (!missing.length) return { key: 'ready', label: 'Hazırsın', done, total, missing };
  return { key: 'early', label: `Önce ${missing.length} terim önerilir`, done, total, missing };
}

const badge = (st) => `<span class="proj-state is-${st.key}">${esc(st.label)}</span>`;

function card(p, heading) {
  const st = projectStatus(p);
  const route = getPath(p.path);
  return `<li class="proj" style="${tint(route)}">
    <a class="proj-link" href="/proje/${esc(p.id)}">
      <span class="proj-top"><span class="proj-route">R${route.index} · ${esc(route.title)}</span>${badge(st)}</span>
      <${heading} class="proj-title">${esc(p.title)}</${heading}>
      <span class="proj-desc">${inline(p.summary)}</span>
    </a>
  </li>`;
}

/** Rota listesi ve rota sayfasındaki proje bölümü; proje yoksa boş döner. */
export function projectSection(list, { title = 'Uygulamalı projeler', more = false } = {}) {
  if (!list.length) return '';
  return `<section class="projs" aria-labelledby="projsTitle">
    <h2 id="projsTitle">${esc(title)}</h2>
    <p class="hint">Öğrendiklerini kodla dene. Hiçbiri kilitli değil; durum etiketi yalnızca öneridir.</p>
    <ul class="proj-list">${list.map((p) => card(p, 'h3')).join('')}</ul>
    ${more ? '<p class="projs-more"><a href="/projeler">Bütün projeler</a></p>' : ''}
  </section>`;
}

// ---------------- Proje listesi ----------------
export function projectsView() {
  const list = atlas.projects;
  return `<section class="paths" aria-labelledby="pageTitle">
    <header class="paths-head">
      <p class="crumb"><a href="/rotalar">Rotalar</a> / Projeler</p>
      <h1 id="pageTitle" tabindex="-1">Projeler</h1>
      <p class="paths-lede">Her proje bir rotaya bağlı küçük bir uygulama: hedef, aşamalar, kabul testleri ve çalışan bir örnek çözüm. Kodu kendi bilgisayarında yazarsın; burada yalnızca aşamaları işaretlersin.</p>
    </header>
    ${list.length
      ? `<ul class="proj-list">${list.map((p) => card(p, 'h2')).join('')}</ul>`
      : '<div class="empty-state"><p>Projeler şu an yüklenemedi.</p><div class="empty-actions"><a class="btn" href="/rotalar">Rotalara dön</a></div></div>'}
  </section>`;
}

// ---------------- Proje sayfası ----------------
function fileBlock(p, f) {
  return `<details class="pfile" data-file="${esc(f.name)}" data-lang="${esc(f.lang)}">
    <summary><code>${esc(f.name)}</code></summary>
    <div class="pfile-body"><p class="hint" role="status">Yükleniyor…</p></div>
    <p class="pfile-dl"><a href="${FILES}${esc(p.id)}/${esc(f.name)}" download="${esc(f.name)}">${esc(f.name)} dosyasını indir</a></p>
  </details>`;
}

function statusLine(st) {
  if (st.key === 'done') return 'Bütün aşamaları işaretledin.';
  return `${st.done} / ${st.total} aşama işaretlendi.`;
}

export function projectView(id) {
  const p = getProject(id);
  if (!p) return notFoundView();
  const route = getPath(p.path);
  const st = projectStatus(p);
  const ready = p.prereq.length - st.missing.length;

  const terms = p.prereq.map((tid) => `<li><a href="/terim/${esc(tid)}">${esc(getTerm(tid).term)}</a>${learnedTick(isLearned(tid))}</li>`).join('');
  const stages = p.stages.map((s, i) => `<li class="stage">
      <label><input type="checkbox" data-stage="${esc(s.id)}"${isStageDone(p.id, s.id) ? ' checked' : ''}><span class="stage-title">${i + 1}. ${esc(s.title)}</span></label>
      <p class="stage-text">${inline(s.text)}</p>
    </li>`).join('');
  const files = (role) => p.files.filter((f) => f.role === role).map((f) => fileBlock(p, f)).join('');

  return `<article class="route-page proj-page" data-project="${esc(p.id)}" style="${tint(route)}">
    <p class="crumb"><a href="/projeler">Projeler</a> / <a href="/rota/${esc(route.id)}">${esc(route.title)}</a></p>
    <header class="cat-head">
      <div class="cat-head-top">${levelBadge(p.level)}<span class="chip chip-on">${p.stages.length} aşama</span><span id="projState">${badge(st)}</span></div>
      <h1 id="pageTitle" tabindex="-1">${esc(p.title)}</h1>
      <p class="cat-desc">${inline(p.summary)}</p>
    </header>

    <section class="proj-card" aria-labelledby="h-prereq">
      <h2 id="h-prereq">Önerilen hazırlık</h2>
      <p>${ready === p.prereq.length
        ? 'Önerilen terimlerin hepsini öğrendin.'
        : `Önerilen ${p.prereq.length} terimden ${learnedCount(p.prereq)} tanesini öğrendin. İstersen yine de hemen başlayabilirsin.`}</p>
      <ul class="proj-terms">${terms}</ul>
    </section>

    <section class="proj-card" aria-labelledby="h-goal">
      <h2 id="h-goal">Hedef</h2>
      <p>${inline(p.goal)}</p>
      <h3>Nasıl çalışırsın</h3>
      <p>${inline(p.run)}</p>
    </section>

    <section class="proj-card" aria-labelledby="h-stages">
      <h2 id="h-stages">Aşamalar</h2>
      <p class="hint" id="stageCount" role="status">${statusLine(st)}</p>
      <span class="plate-bar" aria-hidden="true"><span id="stageBar" style="width:${Math.round((st.done / st.total) * 100)}%"></span></span>
      <ol class="stages">${stages}</ol>
    </section>

    <section class="proj-card" aria-labelledby="h-tests">
      <h2 id="h-tests">Kabul testleri</h2>
      <ul class="proj-checks">${p.checks.map((c) => `<li>${inline(c)}</li>`).join('')}</ul>
      ${files('test')}
    </section>

    <section class="proj-card" aria-labelledby="h-solution">
      <h2 id="h-solution">Örnek çözüm</h2>
      <p class="hint">Önce kendin dene. Takıldığında dosyayı açıp karşılaştır.</p>
      ${files('solution')}
      ${p.notes ? `<details class="pfile"><summary>Çözüm neden böyle?</summary><p class="pfile-notes">${inline(p.notes)}</p></details>` : ''}
    </section>
  </article>`;
}

export function mountProject(root, id) {
  const p = getProject(id);
  if (!p) return null;

  const sync = () => {
    const st = projectStatus(p);
    root.querySelector('#projState').innerHTML = badge(st);
    root.querySelector('#stageCount').textContent = statusLine(st);
    root.querySelector('#stageBar').style.width = `${Math.round((st.done / st.total) * 100)}%`;
  };

  const onChange = (e) => {
    const stage = e.target.dataset.stage;
    if (!stage) return;
    setStage(p.id, stage, e.target.checked);
    sync();
  };

  // Dosya yalnızca açıldığında istenir. "toggle" olayı kabarcıklanmaz: yakalama aşamasında dinlenir.
  const onToggle = async (e) => {
    const box = e.target;
    if (!box.open || !box.dataset.file || box.dataset.loaded) return;
    box.dataset.loaded = '1';
    const body = box.querySelector('.pfile-body');
    try {
      const res = await fetch(`${FILES}${p.id}/${box.dataset.file}`, { cache: 'no-cache' });
      if (!res.ok) throw new Error(String(res.status));
      const code = (await res.text()).replace(/\r\n/g, '\n').replace(/\n$/, '');
      body.innerHTML = editor({ code, lang: box.dataset.lang }, { name: box.dataset.file });
      body.querySelector('pre').tabIndex = 0; // yatay kaydırma klavyeyle de yapılabilsin
    } catch {
      delete box.dataset.loaded; // kapatıp açınca yeniden denenir
      body.innerHTML = '<p class="hint" role="status">Dosya alınamadı. Bağlantını denetleyip kutuyu kapatıp yeniden aç.</p>';
    }
  };

  const onClick = async (e) => {
    const btn = e.target.closest('[data-copy]');
    if (!btn) return;
    const ok = await copyText(btn.closest('figure').querySelector('pre').innerText);
    btn.textContent = ok ? 'Kopyalandı' : 'Kopyalanamadı';
    setTimeout(() => { btn.textContent = 'Kopyala'; }, 1600);
  };

  root.addEventListener('change', onChange);
  root.addEventListener('toggle', onToggle, true);
  root.addEventListener('click', onClick);
  return () => {
    root.removeEventListener('change', onChange);
    root.removeEventListener('toggle', onToggle, true);
    root.removeEventListener('click', onClick);
  };
}
