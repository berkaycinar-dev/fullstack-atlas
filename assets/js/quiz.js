// Test modu: terimlere özel quiz soruları (yoksa card tabanlı yedek); soru sayısı ve zorluk seçilebilir.
import { esc, inline } from './md.js';
import { atlas, getCategory, loadAtlas, loadCategory, readyTerms, tint } from './data.js';
import { logActivity } from './store.js';
import { deckOptions, isTyping, keepFocus, shuffle, LEVEL_LABEL } from './ui.js';
import { navigate, to } from './router.js';

export const COUNTS = [5, 10, 15, 20];
export const LEVELS = [['tumu', 'Tümü'], ...Object.entries(LEVEL_LABEL)];
// Seçim sayfa yenilenene kadar hatırlanır (konu değiştirince korunur); cihaza yazılmaz.
const chosen = { count: 10, level: 'tumu' };

export const byLevel = (terms, level) => (level === 'tumu' ? terms : terms.filter((t) => t.level === level));

const pills = (name, legend, list, current) => `<fieldset class="pills"><legend>${legend}</legend><div class="pills-row">${list.map(([v, l]) =>
  `<label class="pill"><input type="radio" name="${name}" value="${v}"${v === current ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`;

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
    <div class="quiz-opts">
      ${pills('qCount', 'Soru sayısı', COUNTS.map((n) => [n, n]), chosen.count)}
      ${pills('qLevel', 'Zorluk', LEVELS, chosen.level)}
    </div>
    <p class="hint quiz-avail" id="quizAvail"></p>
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

/** `pool` soru sorulacak terimler; `all` yedek sorunun yanlış şıkları için (zorluk süzgecinden bağımsız). */
export function makeRound(pool, n = 10, all = pool) {
  const out = [];
  for (const t of shuffle(pool)) {
    const q = makeQuestion(t, all);
    if (q) out.push(q);
    if (out.length >= n) break;
  }
  return out;
}

export function mountQuiz(root, deck) {
  const box = root.querySelector('#quiz');
  const select = root.querySelector('#deck');
  const all = readyTerms(deck === 'hepsi' ? null : deck);
  const opts = root.querySelector('.quiz-opts');
  const avail = root.querySelector('#quizAvail');
  let questions = [];
  let at = 0;
  let score = 0;
  let answered = false;
  const misses = [];
  const marks = []; // her soru için true/false
  let alive = true;
  let turn = 0; // beklerken yeni tur seçildiyse eski yükleme sonucu yok sayılır
  const loading = '<div class="stage-empty card stage-loading"><p class="boot">Sorular yükleniyor…</p></div>';

  const live = root.querySelector('#quizLive');

  select.addEventListener('change', () => {
    keepFocus('#deck');
    navigate(to.quiz(select.value));
  });

  function start(then) {
    const mine = ++turn;
    at = 0; score = 0; answered = false; misses.length = 0; marks.length = 0;
    const partial = all.some((t) => t.pending);
    // Zorluk bilgisi konu dosyalarındadır: süzmek için hepsi gerekir.
    if (partial && chosen.level !== 'tumu') {
      questions = [];
      avail.textContent = '';
      box.innerHTML = loading;
      loadAtlas().then(() => { if (alive && mine === turn) start(then); });
      return;
    }
    // Dosyalar henüz gelmediyse terimler seçilir, her soru sırası gelince kendi dosyasından üretilir.
    questions = partial ? shuffle(all).slice(0, chosen.count).map((term) => ({ term })) : makeRound(byLevel(all, chosen.level), chosen.count, all);
    avail.textContent = questions.length && questions.length < chosen.count ? `Bu seçimde yalnız ${questions.length} soru var.` : '';
    render();
    then?.();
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
      box.innerHTML = `<div class="stage-empty card"><h2>Test için yeterli okunabilir terim yok</h2><p>Bu seçimde soru üretilecek kadar okunabilir terim yok. Başka bir zorluk ya da konu seç.</p><div class="empty-actions"><a class="btn btn-primary" href="/test">Tüm konulardan test</a><a class="btn" href="/">Bugüne dön</a></div></div>`;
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
    if (!q.options) {
      if (q.term.pending) {
        const mine = turn;
        box.innerHTML = loading;
        loadCategory(q.term.category).then(() => { if (alive && mine === turn && questions[at] === q) render(focus); });
        return;
      }
      const made = q.term.ready && makeQuestion(q.term, all);
      if (!made) { questions.splice(at, 1); render(focus); return; }
      Object.assign(q, made);
    }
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
    if (answered || !questions[at]?.options) return;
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
  // Seçim değişince yeni tur; odak seçili düğmede kalır (ok tuşlarıyla gezilebilsin).
  const onPick = (e) => {
    if (e.target.name === 'qCount') chosen.count = Number(e.target.value);
    else if (e.target.name === 'qLevel') chosen.level = e.target.value;
    else return;
    start(() => {
      const level = LEVELS.find(([v]) => v === chosen.level)[1];
      live.textContent = questions.length ? `Yeni tur: ${questions.length} soru, zorluk ${level}.` : `Zorluk ${level}: bu seçimde soru yok.`;
    });
  };
  opts.addEventListener('change', onPick);
  box.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  start();
  return () => {
    alive = false;
    opts.removeEventListener('change', onPick);
    box.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
