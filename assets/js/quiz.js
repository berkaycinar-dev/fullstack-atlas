// Test modu: terimlere özel quiz soruları (yoksa card tabanlı yedek), 10 soruluk tur.
import { esc, inline } from './md.js';
import { atlas, getCategory, readyTerms, tint } from './data.js';
import { logActivity } from './store.js';
import { deckOptions, isTyping, keepFocus, shuffle, LEVEL_LABEL } from './ui.js';
import { navigate, to } from './router.js';

const ROUND = 10;

export function quizView(deck) {
  const cat = deck === 'hepsi' ? null : getCategory(deck);
  return `
  <section class="drill drill-wide" ${cat ? `style="${tint(cat)}"` : ''}>
    <header class="drill-head">
      <h1 id="pageTitle" tabindex="-1">Test</h1>
      <label class="deck">
        <span>Konu</span>
        <select id="deck">${deckOptions(atlas.categories, deck)}</select>
      </label>
    </header>
    <div id="quiz" class="quiz"></div>
    <p class="sr-only" role="status" id="quizLive"></p>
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
  const marks = []; // her soru için true/false

  const live = root.querySelector('#quizLive');

  select.addEventListener('change', () => {
    keepFocus('#deck');
    navigate(to.quiz(select.value));
  });

  function start() {
    questions = makeRound(pool);
    at = 0; score = 0; answered = false; misses.length = 0; marks.length = 0;
    render();
  }

  const LETTERS = 'ABCD';
  const runOf = () => { let n = 0; for (let i = marks.length - 1; i >= 0 && marks[i]; i--) n++; return n; };
  const dotsHtml = () => questions.map((_, i) => `<span class="${i < marks.length ? (marks[i] ? 'is-ok' : 'is-miss') : i === at ? 'is-now' : ''}"></span>`).join('');

  function side() {
    const mix = new Map();
    for (const q of questions) mix.set(q.term.category, (mix.get(q.term.category) || 0) + 1);
    const rows = [...mix.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => {
      const c = getCategory(id);
      return `<li style="${tint(c)}"><span class="dot"></span><span class="side-t">${esc(c.title)}</span><b>${n} soru</b></li>`;
    }).join('');
    return `<div class="score-card">
        <p class="score-k">Şu ana kadar</p>
        <p class="score-v">${score} / ${marks.length}</p>
        <span class="score-dots" aria-hidden="true">${dotsHtml()}</span>
      </div>
      <div class="side-card card">
        <h2>Bu testteki konular</h2>
        <ul class="side-mix">${rows}</ul>
      </div>
      <p class="keys" aria-hidden="true">Kısayol: <kbd>1</kbd>–<kbd>4</kbd> şık seçer, <kbd>→</kbd> sonraki soru</p>`;
  }

  function render(focus = false) {
    live.textContent = '';
    if (!questions.length) {
      box.innerHTML = `<div class="stage-empty card"><h2>Test için yeterli okunabilir terim yok</h2><p>Bu seçimde soru üretilecek kadar okunabilir terim yok. Başka bir konu seç ya da tüm konulardan dene.</p><div class="empty-actions"><a class="btn btn-primary" href="/test">Tüm konulardan test</a><a class="btn" href="/">Bugüne dön</a></div></div>`;
      return;
    }
    if (at >= questions.length) {
      const pct = Math.round((score / questions.length) * 100);
      box.innerHTML = `<div class="stage-empty card result-card">
        <p class="result-k">Test bitti</p>
        <h2 tabindex="-1" id="quizDone">${score} / ${questions.length} doğru</h2>
        <span class="score-dots score-dots-lg" aria-hidden="true">${dotsHtml()}</span>
        <p>${pct >= 80 ? 'Çok iyi. Bu konuları kartlarda seyrek görmen yeterli.' : pct >= 50 ? 'Fena değil. Yanlışları bir kez okuyup kartlarda tekrar et.' : 'Bu konular biraz daha tekrar istiyor; aşağıdaki terimlerden başla.'}</p>
        ${misses.length ? `<h3>Tekrar okumaya değer</h3><ul class="misses">${misses.map((t) => `<li style="${tint(getCategory(t.category))}"><span class="dot"></span><a href="/terim/${esc(t.id)}">${esc(t.term)}</a></li>`).join('')}</ul>` : '<p><strong>Hepsi doğru.</strong></p>'}
        <div class="empty-actions"><button type="button" class="btn btn-primary" data-act="restart">Yeni tur</button><a class="btn" href="/kartlar">Kartlara geç</a></div>
      </div>`;
      box.querySelector('#quizDone').focus();
      return;
    }
    const q = questions[at];
    const c = getCategory(q.term.category);
    const run = runOf();
    box.innerHTML = `
      <div class="quiz-layout">
        <section class="quiz-card card" style="${tint(c)}" aria-label="Soru ${at + 1} / ${questions.length}">
          <div class="quiz-chips">
            <span class="chip chip-fill">${esc(c.title)}</span>
            <span class="chip">${esc(q.term.term)} · ${esc((LEVEL_LABEL[q.term.level] || '').toLocaleLowerCase('tr'))}</span>
            <span class="quiz-count">Soru <strong>${at + 1}</strong> / ${questions.length}</span>
            ${run >= 2 ? `<span class="chip chip-amber quiz-run">${run} doğru üst üste</span>` : ''}
          </div>
          <fieldset class="question">
            <legend><span class="question-ask">${inline(q.ask)}</span></legend>
            <ol class="options">${q.options.map((o, k) => `<li><button type="button" class="option" data-opt="${k}"><span class="opt-k" aria-hidden="true">${LETTERS[k]}</span><span class="opt-t"><span class="sr-only">${LETTERS[k]}) </span>${inline(o.text)}</span><span class="opt-v"></span></button></li>`).join('')}</ol>
          </fieldset>
          <div class="quiz-foot" hidden><div class="verdict-wrap"><p class="verdict"></p><p class="why"></p></div><div class="quiz-next"><button type="button" class="btn btn-primary btn-lg" data-act="next">${at + 1 < questions.length ? 'Sonraki soru' : 'Sonucu gör'}</button></div></div>
        </section>
        <aside class="quiz-side" aria-label="Test özeti">${side()}</aside>
      </div>`;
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
    marks.push(right);
    logActivity('quiz', right);
    box.querySelectorAll('.option').forEach((b, i) => {
      b.disabled = true;
      if (q.options[i].right) { b.classList.add('is-right'); b.querySelector('.opt-v').textContent = 'Doğru'; }
      else if (i === k) { b.classList.add('is-wrong'); b.querySelector('.opt-v').textContent = 'Senin seçimin'; }
    });
    const sideEl = box.querySelector('.quiz-side');
    if (sideEl) sideEl.innerHTML = side();
    const foot = box.querySelector('.quiz-foot');
    foot.hidden = false;
    const link = `<a href="/terim/${esc(q.term.id)}">Kartı aç: ${esc(q.term.term)}</a>`;
    foot.querySelector('.verdict').innerHTML = right
      ? 'Doğru.'
      : `Yanlış.${pick.of ? ` Seçtiğin tanım <strong>${esc(pick.of)}</strong> terimine ait.` : ''}`;
    foot.querySelector('.why').innerHTML = `${q.why ? `<b>Neden:</b> ${inline(q.why)} ` : ''}${link}`;
    live.textContent = `${foot.querySelector('.verdict').textContent} Doğru şık: ${box.querySelector('.option.is-right .opt-t').textContent} ${q.why ? `Neden: ${q.why.replace(/[`*]/g, '')}` : ''}`;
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
