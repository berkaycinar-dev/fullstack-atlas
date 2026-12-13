// "Bugün" parçaları: Leitner rafı, 4 haftalık takvim, mini istatistikler.
// Hepsi store.js'teki gerçek ilerleme verisinden çizilir; veri yoksa boş durum gösterir.
import { esc } from './md.js';
import { boxCounts, BOX_DAYS, MAX_BOX, activity, streakInfo, dayKeyAgo, interviewHistory } from './store.js';
import { GRADE_LABELS, GRADE_WEAK, GRADE_GOOD } from './score.js';

/** Günlük hedef: bir kart turundaki yeni kart sayısıyla aynı (cards.js NEW_PER_SESSION). */
export const DAILY_GOAL = 15;

/** Kutu n'deki kartın ne sıklıkla sorulduğu */
export function boxFreq(b) {
  const d = BOX_DAYS[b];
  if (d <= 1) return 'her gün';
  if (d === 7) return 'haftada';
  if (d % 7 === 0) return `${d / 7} haftada`;
  return `${d} günde`;
}

/** Bir sonraki tekrar ne zaman: 0 -> "bu turda", 1 -> "yarın", n -> "n gün sonra" */
export function whenLabel(days) {
  if (days <= 0) return 'bu turda tekrar';
  if (days === 1) return 'yarın';
  return `${days} gün sonra`;
}

// ---------------- Leitner rafı ----------------
export function shelf(ids, { headingId = 'shelfTitle', title = 'Leitner rafın', compact = false } = {}) {
  const counts = boxCounts(ids);
  const fresh = counts[0];
  const boxes = counts.slice(1);
  const onShelf = boxes.reduce((a, n) => a + n, 0);
  const max = Math.max(1, ...boxes);
  const label = boxes.map((n, i) => `Kutu ${i + 1}: ${n} kart`).join(', ');
  const cols = boxes.map((n, i) => {
    const h = n ? Math.max(8, Math.round((n / max) * 100)) : 0;
    return `<div class="shelf-col">
      <span class="shelf-n">${n}</span>
      <span class="shelf-stack${n ? '' : ' is-empty'}" style="--h:${h}%;--bx:var(--box-${i + 1})"></span>
    </div>`;
  }).join('');
  const labels = boxes.map((_, i) => `<span><b>Kutu ${i + 1}</b>${boxFreq(i + 1)}</span>`).join('');
  return `<section class="shelf${compact ? ' shelf-compact' : ''}" aria-labelledby="${headingId}">
    <div class="shelf-head"><h2 id="${headingId}">${esc(title)}</h2><span class="shelf-sum">${onShelf} kart rafta · ${fresh} yeni</span></div>
    <div class="shelf-row" role="img" aria-label="${esc(label)}. ${fresh} kart henüz hiç çalışılmadı.">${cols}</div>
    <div class="shelf-labels" aria-hidden="true">${labels}</div>
    ${onShelf ? '' : `<p class="shelf-empty">Raf henüz boş. İlk tekrardan sonra kartlar bildiğin kadar sağdaki kutulara dizilir; Kutu ${MAX_BOX}'teki kart ${BOX_DAYS[MAX_BOX]} günde bir sorulur.</p>`}
  </section>`;
}

// ---------------- 4 haftalık takvim ----------------
const dayFmt = new Intl.DateTimeFormat('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
function level(n) {
  if (!n) return 0;
  if (n < 5) return 1;
  if (n < 10) return 2;
  if (n < DAILY_GOAL) return 3;
  return 4;
}

export function heatmap({ days = 28, headingId = 'heatTitle' } = {}) {
  const act = activity();
  const now = Date.now();
  let activeDays = 0;
  let sum = 0;
  const cells = [];
  for (let i = days - 1; i >= 0; i--) {
    const k = dayKeyAgo(i, now);
    const n = act[k] ? act[k].total : 0;
    if (n) { activeDays++; sum += n; }
    const date = dayFmt.format(new Date(`${k}T12:00:00`));
    const what = n ? `${n} etkinlik` : 'boş';
    cells.push(`<span class="heat-cell${i === 0 ? ' is-today' : ''}" style="--lv:var(--heat-${level(n)})" title="${esc(`${date}: ${what}`)}"></span>`);
  }
  const today = act[dayKeyAgo(0, now)];
  const todayN = today ? today.total : 0;
  const note = !sum
    ? 'Henüz çalışma kaydı yok. Bir kart, test ya da mülakat sorusu çalıştığında o günün karesi dolar.'
    : `En koyu kare = o gün ${DAILY_GOAL}+ etkinlik (kart, test, mülakat sorusu ya da öğrenilen terim). ${todayN ? `Bugün ${todayN}.` : 'Bugün henüz boş.'}`;
  return `<section class="heat" aria-labelledby="${headingId}">
    <div class="heat-head"><h2 id="${headingId}">Son 4 hafta</h2><span class="hint">${activeDays} / ${days} gün çalıştın</span></div>
    <div class="heat-grid${sum ? '' : ' is-empty'}" role="img" aria-label="${esc(`Son ${days} günde ${activeDays} gün çalıştın, toplam ${sum} etkinlik.`)}">${cells.join('')}</div>
    <div class="heat-foot">
      <p class="hint">${esc(note)}</p>
      <span class="heat-legend" aria-hidden="true">az ${[0, 1, 2, 3, 4].map((l) => `<span class="heat-cell" style="--lv:var(--heat-${l})"></span>`).join('')} çok</span>
    </div>
  </section>`;
}

// ---------------- Mini istatistikler ----------------
const monthFmt = new Intl.DateTimeFormat('tr-TR', { month: 'long' });
function sumDays(act, from, to) {
  const s = { cards: 0, cardsOk: 0, quiz: 0, quizOk: 0 };
  for (let i = from; i < to; i++) {
    const a = act[dayKeyAgo(i)];
    if (!a) continue;
    s.cards += a.cards; s.cardsOk += a.cardsOk; s.quiz += a.quiz; s.quizOk += a.quizOk;
  }
  return s;
}

export function stats() {
  const act = activity();
  const week = sumDays(act, 0, 7);
  const prev = sumDays(act, 7, 14);
  const answered = week.cards + week.quiz;
  const ok = week.cardsOk + week.quizOk;

  const sessions = interviewHistory().slice(-5);
  const cov = sessions.flatMap((s) => s.items.filter((i) => Number.isFinite(i.c)).map((i) => i.c));
  const avgCov = cov.length ? Math.round(cov.reduce((a, b) => a + b, 0) / cov.length) : null;
  const covGrade = avgCov === null ? 0 : avgCov < GRADE_WEAK ? 1 : avgCov < GRADE_GOOD ? 2 : 3;

  const st = streakInfo();
  const longestWhen = st.longestEnd ? monthFmt.format(new Date(`${st.longestEnd}T12:00:00`)) : '';

  const items = [
    {
      k: 'Doğruluk', tone: 'ok',
      v: answered ? `%${Math.round((ok / answered) * 100)}` : '–',
      d: answered ? `son 7 gün · ${answered} cevap` : 'son 7 günde cevap yok',
    },
    {
      k: 'Bu hafta', tone: 'amber',
      v: `${week.cards} kart`,
      d: prev.cards || week.cards ? `geçen hafta ${prev.cards}` : 'bu hafta henüz tekrar yok',
    },
    {
      k: 'Mülakat ortalaması', tone: 'warn',
      v: avgCov === null ? '–' : `%${avgCov}`,
      d: avgCov === null ? 'henüz oturum yok' : `${GRADE_LABELS[covGrade].toLocaleLowerCase('tr')} · son ${sessions.length} oturum`,
    },
    {
      k: 'En uzun seri', tone: 'blue',
      v: st.longest ? `${st.longest} gün` : '–',
      d: st.longest ? (st.longest === st.current ? 'şu anki serin' : longestWhen) : 'henüz seri yok',
    },
  ];
  return `<section class="stats" aria-label="Kısa istatistik">
    ${items.map((s) => `<div class="stat stat-${s.tone}"><p class="stat-k">${esc(s.k)}</p><p class="stat-v">${esc(s.v)}</p><p class="stat-d">${esc(s.d)}</p></div>`).join('')}
  </section>`;
}
