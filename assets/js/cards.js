// Flash kartlar: Leitner kutularıyla basit aralıklı tekrar.
import { esc, inline } from './md.js';
import { atlas, getCategory, readyTerms } from './data.js';
import { cardState, gradeCard, isDue, boxCounts, MAX_BOX } from './store.js';
import { deckOptions, isTyping, shuffle, coord, pad2 } from './ui.js';

export const NEW_PER_SESSION = 15;

export function cardsView(deck) {
  const cat = deck === 'hepsi' ? null : getCategory(deck);
  return `
  <section class="drill" ${cat ? `style="--c:${cat.color}"` : ''}>
    <header class="drill-head">
      <h1 id="pageTitle" tabindex="-1">Kartlar</h1>
      <label class="deck">
        <span>Deste</span>
        <select id="deck">${deckOptions(atlas.categories, deck)}</select>
      </label>
    </header>
    <div id="stage" class="stage"></div>
    <p class="keys" aria-hidden="true"><kbd>Boşluk</kbd> çevir <kbd>1</kbd> bilmiyorum <kbd>2</kbd> zor <kbd>3</kbd> kolay <kbd>←</kbd> önceki <kbd>→</kbd> atla</p>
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

  select.addEventListener('change', () => {
    location.hash = select.value === 'hepsi' ? '#kartlar' : `#kartlar-${select.value}`;
  });

  function render(focusCard = false) {
    if (!terms.length) {
      stage.innerHTML = `<div class="stage-empty"><p>Bu destede henüz okunabilir terim yok.</p><p><a class="btn" href="#">Atlasa dön</a></p></div>`;
      return;
    }
    if (!queue.length) {
      const counts = boxCounts(terms.map((t) => t.id));
      const reviewed = tally[1] + tally[2] + tally[3];
      stage.innerHTML = `<div class="stage-empty">
        <h2>${reviewed ? 'Bu tur bitti' : 'Bugün tekrar edilecek kart yok'}</h2>
        ${reviewed ? `<p>${tally[3]} kolay, ${tally[2]} zor, ${tally[1]} bilmiyorum.</p>` : '<p>Vadesi gelen kart kalmadı. Yine de çalışmak istersen bütün desteyi karıştırabilirim.</p>'}
        <ol class="boxes" aria-label="Kutulara göre kart sayısı">${counts.map((n, b) =>
          `<li><span class="box-n">${n}</span><span class="box-l">${b === 0 ? 'Yeni' : `Kutu ${b}`}</span></li>`).join('')}</ol>
        <p class="hint">Kutu ${MAX_BOX}'e ulaşan kart 35 günde bir sorulur.</p>
        <p><button type="button" class="btn btn-primary" data-act="again">Desteyi karıştırıp çalış</button></p>
      </div>`;
      return;
    }
    const t = queue[0];
    const c = getCategory(t.category);
    const st = cardState(t.id);
    stage.innerHTML = `
      <div class="stage-meta">
        <span><strong>${queue.length}</strong> kart kaldı</span>
        <span>${st ? `Kutu ${st.box}` : 'Yeni kart'}</span>
      </div>
      <button type="button" class="flash${flipped ? ' is-flipped' : ''}" data-fb="${lastGrade}" data-act="flip" style="--c:${c.color}" aria-label="${flipped ? 'Kartın ön yüzüne dön' : 'Kartı çevir'}">
        <span class="flash-inner">
          <span class="flash-face flash-front" ${flipped ? 'aria-hidden="true"' : ''}>
            <span class="flash-tab">${pad2(c.index)} ${esc(c.title)}</span>
            <span class="flash-term">${esc(t.term)}</span>
            ${t.aka.length ? `<span class="flash-aka">${t.aka.map(esc).join(', ')}</span>` : ''}
            <span class="flash-hint">Çevirmek için dokun</span>
          </span>
          <span class="flash-face flash-back" ${flipped ? '' : 'aria-hidden="true"'}>
            <span class="flash-tab">${coord(t)} ${esc(t.term)}</span>
            <span class="flash-card">${inline(t.card)}</span>
            ${t.analogy ? `<span class="flash-analogy">${inline(t.analogy)}</span>` : ''}
          </span>
        </span>
      </button>
      <div class="grade" ${flipped ? '' : 'hidden'}>
        <button type="button" class="btn grade-1" data-grade="1"><kbd>1</kbd> Bilmiyorum</button>
        <button type="button" class="btn grade-2" data-grade="2"><kbd>2</kbd> Zor</button>
        <button type="button" class="btn grade-3" data-grade="3"><kbd>3</kbd> Kolay</button>
      </div>
      <div class="stage-foot">
        <button type="button" class="btn btn-quiet" data-act="prev" ${history.length ? '' : 'disabled'}>Önceki</button>
        <a class="btn btn-quiet" href="#t-${esc(t.id)}">Detaylı oku</a>
        <button type="button" class="btn btn-quiet" data-act="skip" ${queue.length > 1 ? '' : 'disabled'}>Atla</button>
      </div>`;
    if (focusCard) stage.querySelector('.flash').focus({ preventScroll: true });
  }

  function flip() {
    if (!queue.length) return;
    flipped = !flipped;
    const card = stage.querySelector('.flash');
    card.classList.toggle('is-flipped', flipped);
    card.setAttribute('aria-label', flipped ? 'Kartın ön yüzüne dön' : 'Kartı çevir');
    const [shown, hiddenFace] = flipped ? ['.flash-back', '.flash-front'] : ['.flash-front', '.flash-back'];
    card.querySelector(shown).removeAttribute('aria-hidden');
    card.querySelector(hiddenFace).setAttribute('aria-hidden', 'true');
    stage.querySelector('.grade').hidden = !flipped;
  }

  function grade(g) {
    if (!queue.length) return;
    if (!flipped) { flip(); return; }
    const t = queue.shift();
    gradeCard(t.id, g);
    tally[g]++;
    lastGrade = g;
    if (g === 1) queue.splice(Math.min(queue.length, 3), 0, t); // birkaç kart sonra tekrar
    history.push(t);
    flipped = false;
    render(true);
  }

  function skip() {
    if (queue.length < 2) return;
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
    else if (act === 'again') { queue = shuffle(terms); history = []; flipped = false; render(true); }
  };

  const onKey = (e) => {
    if (isTyping(e) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ' || e.key === 'Spacebar') {
      // Kart dışındaki bir butondayken boşluk o butonun işini yapsın.
      if (e.target.closest && e.target.closest('button:not(.flash), a')) return;
      e.preventDefault();
      flip();
    } else if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('flash')) {
      // buton kendi click olayını üretir
    } else if (['1', '2', '3'].includes(e.key)) { e.preventDefault(); grade(Number(e.key)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); skip(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (queue.length) { e.preventDefault(); flip(); } }
  };

  stage.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  render();
  return () => {
    stage.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
