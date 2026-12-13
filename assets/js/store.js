// Kalıcı durum: öğrenilenler, aralıklı tekrar kutuları, tema.
// localStorage yoksa (gizli mod, artifact kısıtı) bellekte çalışır.

const KEY = 'atlas.v1';
const THEME_KEY = 'atlas.theme';
const DAY = 86400000;
// Leitner kutuları: kutu n'deki kart bu kadar gün sonra tekrar gelir.
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
export const MAX_BOX = BOX_DAYS.length - 1;

let memory = { learned: {}, srs: {}, interview: [], days: {} };

function readRaw(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeRaw(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

function isSession(x) {
  return x && typeof x.at === 'number' && Array.isArray(x.items)
    && x.items.every((i) => i && typeof i.id === 'string' && [1, 2, 3].includes(i.s) && (i.c === undefined || (Number.isFinite(i.c) && i.c >= 0 && i.c <= 100)));
}

// Günlük etkinlik kaydı: { 'YYYY-MM-DD': { c, ck, q, qk } }
// c: tekrar edilen kart, ck: bunlardan "zorlandım" ya da "biliyordum" denenler,
// q: cevaplanan test sorusu, qk: doğru cevaplanan. Mülakat ve "öğrendim" işaretleri
// kendi kayıtlarından okunur, burada tekrar tutulmaz.
const MAX_DAYS = 400;
const DAY_FIELDS = ['c', 'ck', 'q', 'qk'];
function cleanDays(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
    const day = {};
    for (const f of DAY_FIELDS) if (Number.isFinite(v[f]) && v[f] > 0) day[f] = Math.floor(v[f]);
    out[k] = day;
  }
  return out;
}

function load() {
  const raw = readRaw(KEY);
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    memory = {
      learned: data && typeof data.learned === 'object' && data.learned ? data.learned : {},
      srs: data && typeof data.srs === 'object' && data.srs ? data.srs : {},
      interview: data && Array.isArray(data.interview) ? data.interview.filter(isSession) : [],
      days: cleanDays(data && data.days),
    };
  } catch { /* bozuk kayıt: sıfırdan başla */ }
}
load();

function save() { writeRaw(KEY, JSON.stringify(memory)); }

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn()); }

export function isLearned(id) { return Boolean(memory.learned[id]); }
export function learnedCount(ids) {
  if (!ids) return Object.keys(memory.learned).length;
  let n = 0;
  for (const id of ids) if (memory.learned[id]) n++;
  return n;
}
export function setLearned(id, value) {
  if (value) memory.learned[id] = Date.now();
  else delete memory.learned[id];
  save();
  emit();
}

export function cardState(id) { return memory.srs[id] || null; }
export function isDue(id, now = Date.now()) {
  const s = memory.srs[id];
  return !s || s.due <= now;
}

/** grade: 1 = Bilmiyorum, 2 = Zor, 3 = Kolay. Yeni durumu döndürür. */
export function gradeCard(id, grade, now = Date.now()) {
  const prev = memory.srs[id] || { box: 0, due: 0, seen: 0 };
  let box = prev.box;
  let due;
  if (grade === 1) { box = 1; due = now; }
  else if (grade === 2) { box = Math.max(1, box); due = now + DAY; }
  else { box = Math.min(MAX_BOX, Math.max(1, box) + 1); due = now + BOX_DAYS[box] * DAY; }
  const next = { box, due, seen: prev.seen + 1 };
  memory.srs[id] = next;
  save();
  return next;
}

// Mülakat modu: oturum geçmişi. s: 1 = Zayıf, 2 = İdare eder, 3 = İyi (otomatik puan, itirazla değişmiş olabilir);
// c: otomatik kapsama yüzdesi (0-100, eski kayıtlarda yok).
const MAX_SESSIONS = 50;
export function interviewHistory() { return memory.interview.slice(); }
export function recordInterview(deck, items, at = Date.now()) {
  memory.interview.push({ at, deck, items: items.map((i) => (Number.isFinite(i.c) ? { id: i.id, s: i.s, c: Math.round(i.c) } : { id: i.id, s: i.s })) });
  if (memory.interview.length > MAX_SESSIONS) memory.interview.splice(0, memory.interview.length - MAX_SESSIONS);
  save();
  emit();
}
/** Her terim için en son mülakat puanı: { id: 1|2|3 } */
export function lastInterviewScores() {
  const out = {};
  for (const s of memory.interview) for (const i of s.items) out[i.id] = i.s;
  return out;
}

// ---------- Günlük etkinlik, seri ve takvim ----------
const p2 = (n) => String(n).padStart(2, '0');
/** Yerel saate göre gün anahtarı: YYYY-MM-DD */
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
/** Bugünden `n` gün önceki günün anahtarı (yaz saati kaymalarına dayanıklı). */
export function dayKeyAgo(n, now = Date.now()) {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return dayKey(d.getTime());
}

/** kind: 'card' (ok: zorlandım/biliyordum) ya da 'quiz' (ok: doğru). */
export function logActivity(kind, ok, at = Date.now()) {
  const k = dayKey(at);
  const day = memory.days[k] || (memory.days[k] = {});
  const [n, nk] = kind === 'quiz' ? ['q', 'qk'] : ['c', 'ck'];
  day[n] = (day[n] || 0) + 1;
  if (ok) day[nk] = (day[nk] || 0) + 1;
  const keys = Object.keys(memory.days);
  if (keys.length > MAX_DAYS) keys.sort().slice(0, keys.length - MAX_DAYS).forEach((x) => delete memory.days[x]);
  save();
  emit();
}

/**
 * Gün gün birleşik etkinlik: { key: { cards, cardsOk, quiz, quizOk, interview, learned, total } }
 * Kaynaklar: etkinlik kaydı + mülakat oturumları + "öğrendim" zaman damgaları.
 */
export function activity() {
  const out = {};
  const get = (k) => out[k] || (out[k] = { cards: 0, cardsOk: 0, quiz: 0, quizOk: 0, interview: 0, learned: 0, total: 0 });
  for (const [k, d] of Object.entries(memory.days)) {
    const a = get(k);
    a.cards += d.c || 0; a.cardsOk += d.ck || 0; a.quiz += d.q || 0; a.quizOk += d.qk || 0;
  }
  for (const s of memory.interview) get(dayKey(s.at)).interview += s.items.length;
  for (const t of Object.values(memory.learned)) if (Number.isFinite(t)) get(dayKey(t)).learned++;
  for (const a of Object.values(out)) a.total = a.cards + a.quiz + a.interview + a.learned;
  return out;
}

/**
 * Seri: bugün (bugün henüz boşsa dünden) geriye doğru kesintisiz etkin gün sayısı.
 * longest: kayıttaki en uzun seri ve bittiği gün.
 */
export function streakInfo(now = Date.now()) {
  const act = activity();
  const on = (k) => Boolean(act[k] && act[k].total > 0);
  const today = on(dayKeyAgo(0, now));
  let current = 0;
  for (let i = today ? 0 : 1; on(dayKeyAgo(i, now)); i++) current++;
  const keys = Object.keys(act).filter(on).sort();
  let longest = 0; let longestEnd = null; let run = 0; let prev = null;
  for (const k of keys) {
    const d = new Date(`${k}T12:00:00`);
    run = prev && Math.round((d - prev) / DAY) === 1 ? run + 1 : 1;
    if (run >= longest) { longest = run; longestEnd = k; }
    prev = d;
  }
  return { current, today, longest, longestEnd, activeDays: keys.length };
}

export function boxCounts(ids) {
  const counts = new Array(MAX_BOX + 1).fill(0);
  for (const id of ids) counts[(memory.srs[id] || { box: 0 }).box]++;
  return counts;
}

export function getTheme() {
  const t = readRaw(THEME_KEY);
  return t === 'light' || t === 'dark' ? t : null;
}
export function setTheme(t) {
  if (t) writeRaw(THEME_KEY, t);
  else { try { localStorage.removeItem(THEME_KEY); } catch { /* yok say */ } }
}

export function resetAll() {
  memory = { learned: {}, srs: {}, interview: [], days: {} };
  save();
  emit();
}
