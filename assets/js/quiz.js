// Test modu: terimlere özel quiz soruları (yoksa card tabanlı yedek), 10 soruluk tur.
import { esc, inline } from './md.js';
import { atlas, getCategory, readyTerms } from './data.js';
import { deckOptions, isTyping, shuffle, pad2 } from './ui.js';

const ROUND = 10;

export function quizView(deck) {
  const cat = deck === 'hepsi' ? null : getCategory(deck);
  return `
  <section class="drill" ${cat ? `style="--c:${cat.color}"` : ''}>
    <header class="drill-head">
      <h1 id="pageTitle" tabindex="-1">Test</h1>
      <label class="deck">
        <span>Bölge</span>
        <select id="deck">${deckOptions(atlas.categories, deck)}</select>
      </label>
    </header>
    <div id="quiz" class="quiz"></div>
  </section>`;
}

/**
 * Bir terim için soru üretir. Terimin `quiz` sorularından biri rastgele seçilir,
 * şıklar karıştırılır; `right` doğru şıkkı işaretler. Quiz yoksa yedek: terimin
 * `card` tanımı + yalnız aynı kategoriden diğer terimlerin tanımları.
 */
export function makeQuestion(t, pool) {
  const own = Array.isArray(t.quiz) ? t.quiz : [];
  if (own.length) {
    const src = shuffle(own)[0];
    return {
      term: t, ask: src.q, why: src.why || '', fallback: false,
      options: shuffle(src.options.map((text, i) => ({ text, right: i === src.answer }))),
    };
  }
  const wrong = shuffle(pool.filter((x) => x.id !== t.id && x.category === t.category && x.card)).slice(0, 3);
  if (!wrong.length) return null;
  return {
    term: t, ask: 'Bu terimin doğru tanımı hangisidir?', why: t.card, fallback: true,
    options: shuffle([{ text: t.card, right: true }, ...wrong.map((x) => ({ text: x.card, right: false, of: x.term }))]),
  };
}

export function makeRound(pool, n = ROUND) {
  const out = [];
  for (const t of shuffle(pool)) {
    const q = makeQuestion(t, pool);
    if (q) out.push(q);
    if (out.length >= n) break;
  }
  return out;
}

export function mountQuiz(root, deck) {
  const box = root.querySelector('#quiz');
  const select = root.querySelector('#deck');
  const pool = readyTerms(deck === 'hepsi' ? null : deck);
  let questions = [];
  let at = 0;
  let score = 0;
  let answered = false;
  const misses = [];

  select.addEventListener('change', () => {
    location.hash = select.value === 'hepsi' ? '#test' : `#test-${select.value}`;
  });

  function start() {
    questions = makeRound(pool);
    at = 0; score = 0; answered = false; misses.length = 0;
    render();
  }

  function render(focus = false) {
    if (!questions.length) {
      box.innerHTML = `<div class="stage-empty"><p>Test için yeterli okunabilir terim yok.</p><p><a class="btn" href="#">Atlasa dön</a></p></div>`;
      return;
    }
    if (at >= questions.length) {
      box.innerHTML = `<div class="stage-empty">
        <h2 tabindex="-1" id="quizDone">${score} / ${questions.length} doğru</h2>
        ${misses.length ? `<p>Tekrar okumaya değer:</p><ul class="misses">${misses.map((t) => `<li><a href="#t-${esc(t.id)}">${esc(t.term)}</a></li>`).join('')}</ul>` : '<p>Hepsi doğru.</p>'}
        <p><button type="button" class="btn btn-primary" data-act="restart">Yeni tur</button></p>
      </div>`;
      box.querySelector('#quizDone').focus();
      return;
    }
    const q = questions[at];
    const c = getCategory(q.term.category);
    box.innerHTML = `
      <div class="stage-meta"><span>Soru <strong>${at + 1}</strong> / ${questions.length}</span><span>${score} doğru</span></div>
      <fieldset class="question" style="--c:${c.color}">
        <legend><span class="flash-tab">${pad2(c.index)} ${esc(c.title)}</span><span class="question-term">${esc(q.term.term)}</span><span class="question-ask">${inline(q.ask)}</span></legend>
        <ol class="options">${q.options.map((o, k) => `<li><button type="button" class="option" data-opt="${k}"><kbd>${k + 1}</kbd><span>${inline(o.text)}</span></button></li>`).join('')}</ol>
      </fieldset>
      <div class="quiz-foot" hidden><div class="verdict-wrap"><p class="verdict" role="status"></p><p class="why"></p></div><button type="button" class="btn btn-primary" data-act="next">Sonraki soru</button></div>`;
    if (focus) box.querySelector('.option').focus({ preventScroll: true });
  }

  function choose(k) {
    if (answered || at >= questions.length) return;
    const q = questions[at];
    const pick = q.options[k];
    if (!pick) return;
    answered = true;
    const right = pick.right;
    if (right) score++; else misses.push(q.term);
    box.querySelectorAll('.option').forEach((b, i) => {
      b.disabled = true;
      if (q.options[i].right) b.classList.add('is-right');
      else if (i === k) b.classList.add('is-wrong');
    });
    const foot = box.querySelector('.quiz-foot');
    foot.hidden = false;
    const link = `<a href="#t-${esc(q.term.id)}">${esc(q.term.term)} sayfasına git</a>`;
    foot.querySelector('.verdict').innerHTML = right
      ? 'Doğru.'
      : `Yanlış.${pick.of ? ` Seçtiğin tanım <strong>${esc(pick.of)}</strong> terimine ait.` : ''}`;
    foot.querySelector('.why').innerHTML = `${q.why ? `${inline(q.why)} ` : ''}${link}`;
    foot.querySelector('[data-act="next"]').focus({ preventScroll: true });
  }

  function next() { at++; answered = false; render(true); }

  const onClick = (e) => {
    const o = e.target.closest('[data-opt]');
    if (o) return choose(Number(o.dataset.opt));
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'next') next();
    if (a.dataset.act === 'restart') start();
  };
  const onKey = (e) => {
    if (isTyping(e) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[1-4]$/.test(e.key)) { e.preventDefault(); choose(Number(e.key) - 1); }
    else if (e.key === 'ArrowRight' && answered) { e.preventDefault(); next(); }
  };
  box.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  start();
  return () => {
    box.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
