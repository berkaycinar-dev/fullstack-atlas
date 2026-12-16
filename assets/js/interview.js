// Mülakat modu: rastgele terim, yazılı cevap, "göster" ile karşılaştırma, otomatik puan, oturum özeti.
// Puanı score.js verir (anahtar kavram kapsaması); kullanıcı itiraz edip değiştirebilir.
// Zayıf puanlı terimler Leitner kartlarına "Bilmiyorum" olarak beslenir (gradeCard).
import { esc, md, inline } from './md.js';
import { atlas, getCategory, getTerm, loadCategory, readyTerms, tint } from './data.js';
import { gradeCard, recordInterview, interviewHistory, lastInterviewScores } from './store.js';
import { scoreAnswer, GRADE_LABELS, GRADE_WEAK, GRADE_GOOD } from './score.js';
import { deckOptions, isTyping, shuffle, pad2 } from './ui.js';

const COUNTS = [5, 10, 15, 20];
const TIMES = [[0, 'Kapalı'], [60, '60 saniye'], [90, '90 saniye'], [120, '2 dakika'], [180, '3 dakika']];

export function interviewView(deck) {
  const cat = deck === 'hepsi' ? null : getCategory(deck);
  return `
  <section class="drill interview" ${cat ? `style="${tint(cat)}"` : ''}>
    <header class="drill-head">
      <h1 id="pageTitle" tabindex="-1">Mülakat</h1>
      <p class="drill-sub">Terimi sesli ya da yazıyla anlat, sonra kendi cevabınla karşılaştır.</p>
    </header>
    <div id="iv" class="iv"></div>
    <p class="sr-only" role="status" id="ivLive"></p>
  </section>`;
}

const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
// Dosyası henüz gelmemiş terim cevabı var sayılır (doğrulayıcı her terimde zorunlu tutar); soru sorulurken beklenir.
const hasAnswer = (t) => t.pending || (typeof t.interview === 'string' && t.interview.trim().length > 0 && t.keyPoints.length > 0);
const deckName = (deck) => (deck === 'hepsi' ? 'Tüm kategoriler' : getCategory(deck)?.title || deck);

export function mountInterview(root, initialDeck) {
  const box = root.querySelector('#iv');
  const live = root.querySelector('#ivLive');
  let deck = initialDeck;
  let count = 10;
  let seconds = 0;
  let phase = 'setup'; // setup | load | ask | reveal | done
  let queue = [];
  let at = 0;
  let answer = '';
  let items = []; // { id, s, c }
  let cur = null; // gösterilen sorunun sonucu: { res, grade }
  let fed = 0; // Leitner'a beslenen terim sayısı
  let tick = null;
  let alive = true;

  const stopTimer = () => { if (tick) { clearInterval(tick); tick = null; } };

  // ---------- Kurulum ----------
  function pool(forDeck) { return readyTerms(forDeck === 'hepsi' ? null : forDeck).filter(hasAnswer); }

  function weakIds() {
    const last = lastInterviewScores();
    return Object.keys(last).filter((id) => last[id] === 1 && getTerm(id)?.ready && hasAnswer(getTerm(id)));
  }

  function renderSetup() {
    stopTimer();
    phase = 'setup';
    const available = pool(deck).length;
    const weak = weakIds();
    const hist = interviewHistory().slice(-5).reverse();
    const dateFmt = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
    box.innerHTML = `
      <form class="iv-setup" id="ivForm">
        <div class="iv-fields">
          <label class="deck"><span>Kategori</span><select id="ivDeck">${deckOptions(atlas.categories, deck)}</select></label>
          <label class="deck"><span>Soru sayısı</span><select id="ivCount">${COUNTS.map((n) => `<option value="${n}"${n === count ? ' selected' : ''}>${n} soru</option>`).join('')}</select></label>
          <label class="deck"><span>Geri sayım</span><select id="ivTime">${TIMES.map(([v, l]) => `<option value="${v}"${v === seconds ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <p class="hint" id="ivAvail">${available ? `Bu seçimde ${available} terim var; ${Math.min(count, available)} soru sorulacak.` : 'Bu seçimde mülakat cevabı olan terim yok.'}</p>
        <div class="iv-actions">
          <button type="submit" class="btn btn-primary" ${available ? '' : 'disabled'}>Başla</button>
          ${weak.length ? `<button type="button" class="btn" data-act="weak">Zayıf terimleri çalış <span class="btn-count">${weak.length}</span></button>` : ''}
        </div>
      </form>
      <section class="iv-history" aria-labelledby="ivHistTitle">
        <h2 id="ivHistTitle">Son oturumlar</h2>
        ${hist.length ? `<ol class="iv-hist">${hist.map((h) => {
          const n = (v) => h.items.filter((i) => i.s === v).length;
          const cs = h.items.filter((i) => Number.isFinite(i.c));
          const avgC = cs.length ? `, ort. kapsama %${Math.round(cs.reduce((a, i) => a + i.c, 0) / cs.length)}` : '';
          return `<li><span class="iv-hist-date">${esc(dateFmt.format(new Date(h.at)))}</span><span class="iv-hist-deck">${esc(deckName(h.deck))}</span><span class="iv-hist-score">${h.items.length} soru: <b class="s1">${n(1)} zayıf</b>, ${n(2)} idare eder, <b class="s3">${n(3)} iyi</b>${avgC}</span></li>`;
        }).join('')}</ol>` : '<p class="hint">Henüz oturum yok. İlk oturumdan sonra geçmiş burada görünür.</p>'}
      </section>`;
    const form = box.querySelector('#ivForm');
    const sync = () => {
      deck = box.querySelector('#ivDeck').value;
      count = Number(box.querySelector('#ivCount').value);
      seconds = Number(box.querySelector('#ivTime').value);
      const n = pool(deck).length;
      box.querySelector('#ivAvail').textContent = n ? `Bu seçimde ${n} terim var; ${Math.min(count, n)} soru sorulacak.` : 'Bu seçimde mülakat cevabı olan terim yok.';
      form.querySelector('[type="submit"]').disabled = !n;
    };
    form.addEventListener('change', sync);
    form.addEventListener('submit', (e) => { e.preventDefault(); sync(); begin(shuffle(pool(deck)).slice(0, count)); });
  }

  function begin(terms) {
    if (!terms.length) return;
    queue = terms; at = 0; items = []; fed = 0; answer = ''; cur = null;
    renderAsk();
  }

  // ---------- Soru ----------
  function renderAsk() {
    stopTimer();
    const t = queue[at];
    if (t.pending) {
      phase = 'load';
      box.innerHTML = '<div class="stage-empty card stage-loading"><p class="boot">Soru yükleniyor…</p></div>';
      loadCategory(t.category).then(() => { if (alive && phase === 'load' && queue[at] === t) renderAsk(); });
      return;
    }
    if (!hasAnswer(t)) { // dosyası okunamadı: soru atlanır
      queue.splice(at, 1);
      if (at < queue.length) renderAsk(); else if (items.length) renderDone(); else renderSetup();
      return;
    }
    phase = 'ask';
    const c = getCategory(t.category);
    box.innerHTML = `
      <div class="stage-meta"><span>Soru <strong>${at + 1}</strong> / ${queue.length}</span>${seconds ? `<span class="iv-timer" role="timer" aria-label="Kalan süre"><span id="ivClock">${clock(seconds)}</span></span>` : '<span></span>'}</div>
      ${seconds ? '<span class="iv-bar" aria-hidden="true"><span id="ivFill"></span></span>' : ''}
      <div class="iv-q" style="${tint(c)}">
        <span class="flash-tab">${pad2(c.index)} ${esc(c.title)}</span>
        <h2 class="iv-term" id="ivTerm" tabindex="-1">${esc(t.term)}</h2>
        ${t.aka.length ? `<p class="flash-aka">${t.aka.map(esc).join(', ')}</p>` : ''}
        <p class="iv-ask"><strong>${esc(t.term)}</strong> terimini mülakatta nasıl anlatırsın?</p>
      </div>
      <form class="iv-answer" id="ivAnswer">
        <label for="ivText">Cevabın</label>
        <textarea id="ivText" rows="7" placeholder="Tanım, nasıl çalıştığı, neden önemli, bir artı ya da eksi. Boş da bırakabilirsin."></textarea>
        <div class="iv-actions">
          <button type="submit" class="btn btn-primary">Göster</button>
          <span class="hint iv-keyhint">Ctrl + Enter ile de gösterebilirsin. Cevabın anahtar kavramlara göre otomatik puanlanır.</span>
        </div>
      </form>`;
    live.textContent = '';
    const ta = box.querySelector('#ivText');
    ta.value = answer;
    ta.focus({ preventScroll: true });
    if (seconds) startTimer();
  }

  function startTimer() {
    let left = seconds;
    const clockEl = box.querySelector('#ivClock');
    const fill = box.querySelector('#ivFill');
    fill.style.width = '100%';
    tick = setInterval(() => {
      left--;
      if (left > 0) {
        clockEl.textContent = clock(left);
        fill.style.width = `${(left / seconds) * 100}%`;
        return;
      }
      stopTimer();
      clockEl.textContent = 'Süre doldu';
      clockEl.closest('.iv-timer').classList.add('is-over');
      fill.style.width = '0%';
      live.textContent = 'Süre doldu. İstersen yazmaya devam edebilirsin.';
    }, 1000);
  }

  // ---------- Karşılaştırma ve puan ----------
  function reveal() {
    if (phase !== 'ask') return;
    answer = box.querySelector('#ivText').value.trim();
    stopTimer();
    phase = 'reveal';
    const t = queue[at];
    const c = getCategory(t.category);
    const res = scoreAnswer(answer, t.keyPoints);
    cur = { res, grade: res.grade };
    const kp = t.keyPoints;
    const kpItem = (i, met) => {
      // Kaçırılanda yalnız etiket: match varyantlarının bir kısmı Türkçe karaktersiz yazılı, gösterilmez.
      const detail = met ? `<span class="kp-detail">Cevabında: “${esc(res.hits[i])}”</span>` : '';
      return `<li class="${met ? 'is-met' : 'is-missed'}"><span class="kp-mark" aria-hidden="true"></span><span class="kp-label">${esc(kp[i].label)}${detail}</span><span class="kp-state">${met ? 'Var' : 'Eksik'}</span></li>`;
    };
    const kpGroup = (id, title, list, met, empty) => `<h4 id="${id}">${title} <span class="kp-n">(${list.length})</span></h4>${list.length
      ? `<ul class="iv-kp" aria-labelledby="${id}">${list.map((i) => kpItem(i, met)).join('')}</ul>`
      : `<p class="hint">${empty}</p>`}`;
    const kpList = kpGroup('ivMet', 'Eşleşen kavramlar', res.met, true, 'Eşleşen kavram yok.')
      + kpGroup('ivMissed', 'Kaçırılan kavramlar', res.missed, false, 'Kaçırılan kavram yok.');
    box.innerHTML = `
      <div class="stage-meta"><span>Soru <strong>${at + 1}</strong> / ${queue.length}</span><a href="/terim/${esc(t.id)}" target="_blank" rel="noopener">Terim sayfası (yeni sekme)</a></div>
      <div class="iv-q iv-q-small" style="${tint(c)}">
        <span class="flash-tab">${pad2(c.index)} ${esc(c.title)}</span>
        <h2 class="iv-term" id="ivTerm" tabindex="-1">${esc(t.term)}</h2>
      </div>
      <section class="iv-result" aria-labelledby="ivResT">
        <h3 id="ivResT">Otomatik değerlendirme</h3>
        <div class="iv-result-head">
          <span class="iv-pct"><strong>%${res.coverage}</strong> kapsama</span>
          <span class="iv-grade g${res.grade}" id="ivGrade">${GRADE_LABELS[res.grade]}</span>
        </div>
        <div class="iv-meter g${res.grade}" id="ivMeter" role="img" aria-label="Kapsama yüzde ${res.coverage}. Zayıf eşiği yüzde ${GRADE_WEAK}, iyi eşiği yüzde ${GRADE_GOOD}.">
          <span style="width:${res.coverage}%"></span><i style="left:${GRADE_WEAK}%"></i><i style="left:${GRADE_GOOD}%"></i>
        </div>
        <p class="hint iv-res-note">${res.met.length} / ${kp.length} kavram karşılandı.${res.short ? ` Cevap çok kısa (${res.words} kelime, en az 8 beklenir); kapsama kelime sayısına göre düşürüldü.` : ''}</p>
        ${kpList}
      </section>
      <div class="iv-compare">
        <section class="iv-col" aria-labelledby="ivMineT">
          <h3 id="ivMineT">Senin cevabın</h3>
          <div class="iv-mine${answer ? '' : ' is-empty'}">${answer ? esc(answer) : 'Cevap yazmadın.'}</div>
        </section>
        <section class="iv-col iv-ref" aria-labelledby="ivRefT">
          <h3 id="ivRefT">Mülakatta böyle anlatırdım</h3>
          <blockquote class="spoken">${md(t.interview)}</blockquote>
        </section>
      </div>
      ${t.technical.length ? `<section class="iv-tech" aria-labelledby="ivTechT"><h3 id="ivTechT">Teknik detay</h3><ul class="techlist">${t.technical.map((x) => `<li>${inline(x)}</li>`).join('')}</ul></section>` : ''}
      <details class="iv-override">
        <summary>Puana itiraz et / değiştir</summary>
        <p class="hint">Eşleştirme kelime bazlıdır ve anlamı kaçırabilir. Sana göre doğru puanı seç.</p>
        <div class="grade-row" role="group" aria-label="Puanı değiştir">
          <button type="button" class="btn grade-1" data-score="1" aria-pressed="${res.grade === 1}">Zayıf</button>
          <button type="button" class="btn grade-2" data-score="2" aria-pressed="${res.grade === 2}">İdare eder</button>
          <button type="button" class="btn grade-3" data-score="3" aria-pressed="${res.grade === 3}">İyi</button>
        </div>
      </details>
      <div class="iv-actions iv-next">
        <button type="button" class="btn btn-primary" id="ivNext" data-act="next">${at + 1 < queue.length ? 'Sonraki soru' : 'Özeti gör'}</button>
        <span class="hint iv-keyhint"><kbd>N</kbd> ile de geçebilirsin.</span>
      </div>`;
    const names = (list) => list.map((i) => kp[i].label).join(', ') || 'yok';
    live.textContent = `Otomatik puan: ${GRADE_LABELS[res.grade]}, kapsama yüzde ${res.coverage}. Eşleşen kavramlar: ${names(res.met)}. Kaçırılan kavramlar: ${names(res.missed)}.`;
    box.querySelector('#ivTerm').focus({ preventScroll: false });
  }

  // Puana itiraz: yalnızca gösterimi ve geçerli puanı günceller; kayıt "sonraki"de yapılır.
  function override(g) {
    if (phase !== 'reveal' || !cur) return;
    cur.grade = g;
    const chip = box.querySelector('#ivGrade');
    chip.textContent = GRADE_LABELS[g];
    chip.className = `iv-grade g${g}`;
    box.querySelector('#ivMeter').className = `iv-meter g${g}`;
    box.querySelectorAll('[data-score]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.score) === g)));
    live.textContent = `Puan ${GRADE_LABELS[g]} olarak değiştirildi.`;
  }

  function next() {
    if (phase !== 'reveal' || !cur) return;
    const t = queue[at];
    items.push({ id: t.id, s: cur.grade, c: cur.res.coverage });
    if (cur.grade === 1) { gradeCard(t.id, 1); fed++; }
    answer = ''; cur = null;
    at++;
    if (at < queue.length) renderAsk(); else renderDone();
  }

  // ---------- Özet ----------
  function renderDone() {
    stopTimer();
    phase = 'done';
    recordInterview(deck, items);
    const n = (v) => items.filter((i) => i.s === v).length;
    const total = items.length;
    const weak = items.filter((i) => i.s === 1).map((i) => getTerm(i.id));
    const mid = items.filter((i) => i.s === 2).map((i) => getTerm(i.id));
    const avg = items.reduce((a, i) => a + i.s, 0) / total;
    const avgC = Math.round(items.reduce((a, i) => a + i.c, 0) / total);
    const seg = (v, cls) => (n(v) ? `<span class="${cls}" style="flex:${n(v)}"></span>` : '');
    box.innerHTML = `
      <div class="stage-empty iv-done">
        <h2 tabindex="-1" id="ivDone">${total} sorunun özeti</h2>
        <p class="iv-avg">Ortalama <strong>${avg.toFixed(1)}</strong> / 3, kapsama <strong>%${avgC}</strong> <span class="hint">(${esc(deckName(deck))})</span></p>
        <div class="iv-split" role="img" aria-label="${n(1)} zayıf, ${n(2)} idare eder, ${n(3)} iyi">${seg(1, 's1')}${seg(2, 's2')}${seg(3, 's3')}</div>
        <ul class="iv-legend"><li><b class="s1"></b>${n(1)} zayıf</li><li><b class="s2"></b>${n(2)} idare eder</li><li><b class="s3"></b>${n(3)} iyi</li></ul>
        ${weak.length ? `<h3>Zayıf terimler</h3><ul class="misses">${weak.map((t) => `<li><a href="/terim/${esc(t.id)}">${esc(t.term)}</a></li>`).join('')}</ul>
          <p class="hint">${fed} terim Leitner kartlarında "Bilmiyorum" olarak işaretlendi; <a href="/kartlar">kartlarda</a> bugün tekrar gelir.</p>` : '<p>Zayıf terim yok.</p>'}
        ${mid.length ? `<h3>İdare edenler</h3><ul class="misses">${mid.map((t) => `<li><a href="/terim/${esc(t.id)}">${esc(t.term)}</a></li>`).join('')}</ul>` : ''}
        <div class="iv-actions">
          ${weak.length ? '<button type="button" class="btn btn-primary" data-act="retry">Zayıf terimleri tekrar et</button>' : ''}
          <button type="button" class="btn${weak.length ? '' : ' btn-primary'}" data-act="setup">Yeni oturum</button>
        </div>
      </div>`;
    box.querySelector('#ivDone').focus();
  }

  // ---------- Olaylar ----------
  const onClick = (e) => {
    const sc = e.target.closest('[data-score]');
    if (sc) return override(Number(sc.dataset.score));
    const a = e.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'next') next();
    else if (a.dataset.act === 'setup') renderSetup();
    else if (a.dataset.act === 'retry') begin(shuffle(items.filter((i) => i.s === 1).map((i) => getTerm(i.id))));
    else if (a.dataset.act === 'weak') begin(shuffle(weakIds().map(getTerm)).slice(0, count));
  };
  const onSubmit = (e) => {
    if (e.target.id === 'ivAnswer') { e.preventDefault(); reveal(); }
  };
  const onTextKey = (e) => {
    if (e.target.id === 'ivText' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); reveal(); }
  };
  const onKey = (e) => {
    if (isTyping(e) || e.altKey || e.ctrlKey || e.metaKey) return;
    if (phase === 'reveal' && (e.key === 'n' || e.key === 'N') && !e.target.closest('summary')) { e.preventDefault(); next(); }
  };

  box.addEventListener('click', onClick);
  box.addEventListener('submit', onSubmit);
  box.addEventListener('keydown', onTextKey);
  document.addEventListener('keydown', onKey);
  renderSetup();
  return () => {
    alive = false;
    stopTimer();
    box.removeEventListener('click', onClick);
    box.removeEventListener('submit', onSubmit);
    box.removeEventListener('keydown', onTextKey);
    document.removeEventListener('keydown', onKey);
  };
}
