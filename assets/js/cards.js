// Flash kartlar: Leitner kutularıyla basit aralıklı tekrar.
import { esc, inline, codeBlock } from './md.js';
import { atlas, getCategory, loadCategory, readyTerms, tint } from './data.js';
import { cardState, gradeCard, isDue, logActivity, streakInfo, BOX_DAYS, MAX_BOX } from './store.js';
import { deckOptions, isTyping, keepFocus, shuffle, coord, levelBadge, fileName } from './ui.js';
import { navigate, to } from './router.js';
import { shelf, whenLabel } from './today.js';

export const NEW_PER_SESSION = 15;

export function cardsView(deck) {
  const cat = deck === 'hepsi' ? null : getCategory(deck);
  return `
  <section class="drill focus" ${cat ? `style="${tint(cat)}"` : ''}>
    <header class="focus-head">
      <a class="btn btn-ghost focus-exit" href="/"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>Bitir</a>
      <div class="focus-progress" id="cardProgress"></div>
      <label class="deck deck-band">
        <span>Deste</span>
        <select id="deck">${deckOptions(atlas.categories, deck)}</select>
      </label>
    </header>
    <h1 id="pageTitle" tabindex="-1" class="sr-only">Kartlar${cat ? `: ${esc(cat.title)}` : ''}</h1>
    <div id="stage" class="stage"></div>
    <p class="sr-only" role="status" id="cardLive"></p>
    <p class="keys" aria-hidden="true"><kbd>Boşluk</kbd> çevir <kbd>1</kbd> bilmiyordum <kbd>2</kbd> zorlandım <kbd>3</kbd> biliyordum <kbd>←</kbd> önceki <kbd>→</kbd> atla</p>
  </section>`;
}

function buildQueue(terms) {
  const now = Date.now();
  const review = terms.filter((t) => cardState(t.id) && isDue(t.id, now))
    .sort((a, b) => cardState(a.id).due - cardState(b.id).due);
  const fresh = shuffle(terms.filter((t) => !cardState(t.id))).slice(0, NEW_PER_SESSION);
  return review.concat(fresh);
}

export function mountCards(root, deck) {
  const stage = root.querySelector('#stage');
  const select = root.querySelector('#deck');
  const terms = readyTerms(deck === 'hepsi' ? null : deck);
  let queue = buildQueue(terms);
  let history = [];
  let flipped = false;
  let lastGrade = 0; // giriş animasyonunu son cevaba göre seçer
  const tally = { 1: 0, 2: 0, 3: 0 };
  const results = []; // bu turdaki cevaplar (ilerleme noktaları için)
  const progress = root.querySelector('#cardProgress');
  const live = root.querySelector('#cardLive');
  const DOT = { 1: 'var(--box-1)', 2: 'var(--box-2)', 3: 'var(--box-3)' };
  let alive = true;
  /** Sıradaki kartın konu dosyası henüz gelmediyse cevaplama ve gezinme bekler. */
  const idle = () => !queue.length || queue[0].pending;

  function renderProgress() {
    const done = results.length;
    const total = done + queue.length;
    const streak = streakInfo().current;
    const parts = [`${tally[3]} biliyordum`, `${tally[2]} zorlandım`, `${tally[1]} bilmiyordum`].filter((x) => !x.startsWith('0 '));
    const left = `${queue.length ? `${done + 1} / ${total}` : `${done} kart`}${parts.length ? ` · ${parts.join(', ')}` : ''}`;
    const dots = total && total <= 40
      ? `<span class="focus-dots" aria-hidden="true">${results.map((g) => `<span style="--d:${DOT[g]}"></span>`).join('')}${queue.map((_, i) => `<span class="${i === 0 ? 'is-now' : ''}"></span>`).join('')}</span>`
      : `<span class="focus-bar" aria-hidden="true"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></span>`;
    progress.innerHTML = `<div class="focus-line"><span>${left}</span><span>${streak ? `${streak} gün seri` : 'Seri yok'}</span></div>${dots}`;
  }

  /** Cevap düğmesinin alt satırı: kart hangi kutuya gider, ne zaman döner */
  function outcome(id, g) {
    const prev = cardState(id) || { box: 0 };
    if (g === 1) return `Kutu 1 · ${whenLabel(0)}`;
    if (g === 2) return `Kutu ${Math.max(1, prev.box)} · ${whenLabel(1)}`;
    const box = Math.min(MAX_BOX, Math.max(1, prev.box) + 1);
    return `Kutu ${box} · ${whenLabel(BOX_DAYS[box])}`;
  }

  select.addEventListener('change', () => {
    keepFocus('#deck');
    navigate(to.cards(select.value));
  });

  function render(focusCard = false) {
    live.textContent = '';
    renderProgress();
    if (!terms.some((t) => t.ready)) {
      stage.innerHTML = `<div class="stage-empty card"><h2>Bu destede henüz okunabilir terim yok</h2><p>İçerik eklenince kartlar burada görünür.</p><div class="empty-actions"><a class="btn btn-primary" href="/">Bugüne dön</a></div></div>`;
      return;
    }
    if (!queue.length) {
      const reviewed = tally[1] + tally[2] + tally[3];
      stage.innerHTML = `<div class="stage-empty card">
        <h2 tabindex="-1" id="cardsDone">${reviewed ? 'Bu tur bitti' : 'Bugün tekrar edilecek kart yok'}</h2>
        ${reviewed ? `<p>${tally[3]} biliyordum, ${tally[2]} zorlandım, ${tally[1]} bilmiyordum.</p>` : '<p>Vadesi gelen kart kalmadı. Yine de çalışmak istersen bütün desteyi karıştırabilirim.</p>'}
        ${shelf(terms.map((t) => t.id), { headingId: 'deckShelf', title: 'Bu destenin rafı', compact: true })}
        <div class="empty-actions">
          <button type="button" class="btn btn-primary" data-act="again">Desteyi karıştırıp çalış</button>
          <a class="btn" href="/">Bugüne dön</a>
        </div>
      </div>`;
      if (focusCard) stage.querySelector('#cardsDone').focus({ preventScroll: true });
      return;
    }
    const t = queue[0];
    if (t.pending) {
      stage.innerHTML = '<div class="stage-empty card stage-loading"><p class="boot">Kart yükleniyor…</p></div>';
      loadCategory(t.category).then(() => {
        if (!alive || queue[0] !== t) return;
        queue = queue.filter((x) => x.ready);
        render(focusCard);
      });
      return;
    }
    const c = getCategory(t.category);
    const st = cardState(t.id);
    const chips = `<span class="chip chip-cat">${esc(c.title)}</span><span class="chip chip-on">${levelBadge(t.level)}</span><span class="chip chip-on">${st ? `Kutu ${st.box}` : 'Yeni kart'}</span>`;
    const ex = t.example && t.example.code.split('\n').length <= 10 ? t.example : null;
    stage.innerHTML = `
      <div class="flash${flipped ? ' is-flipped' : ''}" data-fb="${lastGrade}" data-act="flip" style="${tint(c)}">
        <span class="flash-inner">
          <span class="flash-face flash-front" ${flipped ? 'aria-hidden="true"' : ''}>
            <span class="flash-head">
              <span class="flash-chips">${chips}</span>
              <span class="flash-term" id="cardTerm">${esc(t.term)}</span>
              ${t.aka.length ? `<span class="flash-aka">Diğer adı: ${t.aka.map(esc).join(', ')}</span>` : ''}
            </span>
            <span class="flash-body flash-prompt">
              <span class="flash-q">Bu terimi kendi cümlelerinle anlatabilir misin?</span>
              <span class="flash-hint">Cevabı görmek için kartı çevir: dokun ya da <kbd>Boşluk</kbd></span>
            </span>
          </span>
          <span class="flash-face flash-back" ${flipped ? '' : 'aria-hidden="true"'}>
            <span class="flash-head flash-head-sm">
              <span class="flash-chips">${chips}<span class="flash-coord">${coord(t)}</span></span>
              <span class="flash-term">${esc(t.term)}</span>
            </span>
            <span class="flash-body">
              <span class="flash-card">${inline(t.card)}</span>
              ${t.analogy ? `<span class="flash-analogy"><b>Benzetme:</b> ${inline(t.analogy)}</span>` : ''}
              ${ex ? `<span class="example example-mini"><span class="example-bar"><span class="win-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="example-lang">${esc(fileName(ex.lang))}</span></span>${codeBlock(ex.code, ex.lang).replace(/^<pre/, '<span').replace(/<\/pre>$/, '</span>')}</span>` : ''}
            </span>
          </span>
        </span>
      </div>
      <div class="flip-row"><button type="button" class="btn btn-ghost" data-act="flip" id="flipBtn" aria-describedby="cardTerm">${flipped ? 'Ön yüze dön' : 'Kartı çevir'}</button></div>
      <section class="grade" aria-labelledby="gradeTitle" ${flipped ? '' : 'hidden'}>
        <h2 id="gradeTitle" class="grade-title">Ne kadar hatırladın?</h2>
        <div class="grade-row">
          <button type="button" class="rate grade-1" data-grade="1"><span class="rate-l"><kbd>1</kbd> Bilmiyordum</span><span class="rate-s">${outcome(t.id, 1)}</span></button>
          <button type="button" class="rate grade-2" data-grade="2"><span class="rate-l"><kbd>2</kbd> Zorlandım</span><span class="rate-s">${outcome(t.id, 2)}</span></button>
          <button type="button" class="rate grade-3" data-grade="3"><span class="rate-l"><kbd>3</kbd> Biliyordum</span><span class="rate-s">${outcome(t.id, 3)}</span></button>
        </div>
      </section>
      <div class="stage-foot">
        <button type="button" class="btn btn-quiet" data-act="prev" ${history.length ? '' : 'disabled'}>Önceki</button>
        <a class="btn btn-quiet" href="/terim/${esc(t.id)}">Terimin tam sayfası</a>
        <button type="button" class="btn btn-quiet" data-act="skip" ${queue.length > 1 ? '' : 'disabled'}>Atla</button>
      </div>`;
    if (focusCard) stage.querySelector('#flipBtn').focus({ preventScroll: true });
  }

  function flip() {
    if (idle()) return;
    flipped = !flipped;
    const card = stage.querySelector('.flash');
    card.classList.toggle('is-flipped', flipped);
    stage.querySelector('#flipBtn').textContent = flipped ? 'Ön yüze dön' : 'Kartı çevir';
    const [shown, hiddenFace] = flipped ? ['.flash-back', '.flash-front'] : ['.flash-front', '.flash-back'];
    card.querySelector(shown).removeAttribute('aria-hidden');
    card.querySelector(hiddenFace).setAttribute('aria-hidden', 'true');
    stage.querySelector('.grade').hidden = !flipped;
    const back = card.querySelector('.flash-back');
    if (flipped && document.activeElement?.id === 'flipBtn') document.activeElement.scrollIntoView({ block: 'nearest' });
    live.textContent = flipped
      ? `Cevap: ${['.flash-card', '.flash-analogy'].map((s) => back.querySelector(s)?.textContent).filter(Boolean).join(' ')}`
      : 'Kartın ön yüzü.';
  }

  function grade(g) {
    if (idle()) return;
    if (!flipped) { flip(); return; }
    const t = queue.shift();
    gradeCard(t.id, g);
    logActivity('card', g >= 2);
    tally[g]++;
    results.push(g);
    lastGrade = g;
    if (g === 1) queue.splice(Math.min(queue.length, 3), 0, t); // birkaç kart sonra tekrar
    history.push(t);
    flipped = false;
    render(true);
  }

  function skip() {
    if (idle() || queue.length < 2) return;
    queue.push(queue.shift());
    lastGrade = 0;
    flipped = false;
    render(true);
  }

  function prev() {
    if (!history.length) return;
    const t = history.pop();
    const at = queue.indexOf(t);
    if (at > -1) queue.splice(at, 1);
    queue.unshift(t);
    lastGrade = 0;
    flipped = false;
    render(true);
  }

  const onClick = (e) => {
    const g = e.target.closest('[data-grade]');
    if (g) return grade(Number(g.dataset.grade));
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'flip') flip();
    else if (act === 'skip') skip();
    else if (act === 'prev') prev();
    else if (act === 'again') { queue = shuffle(terms); history = []; results.length = 0; tally[1] = 0; tally[2] = 0; tally[3] = 0; flipped = false; render(true); }
  };

  const onKey = (e) => {
    if (isTyping(e) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' || e.key === 'Spacebar') {
      // Kart dışındaki bir butondayken boşluk o butonun işini yapsın.
      if (e.target.closest && e.target.closest('button, a')) return;
      e.preventDefault();
      flip();
    } else if (['1', '2', '3'].includes(e.key)) { e.preventDefault(); grade(Number(e.key)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); skip(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (queue.length) { e.preventDefault(); flip(); } }
  };

  stage.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  render();
  return () => {
    alive = false;
    stage.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
