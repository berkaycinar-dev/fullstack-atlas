// Kalıcı durum: öğrenilenler, aralıklı tekrar kutuları, tema.
// localStorage yoksa (gizli mod, artifact kısıtı) bellekte çalışır.

const KEY = 'atlas.v1';
const THEME_KEY = 'atlas.theme';
const DAY = 86400000;
// Leitner kutuları: kutu n'deki kart bu kadar gün sonra tekrar gelir.
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
export const MAX_BOX = BOX_DAYS.length - 1;

let memory = { learned: {}, srs: {}, interview: [] };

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

function load() {
  const raw = readRaw(KEY);
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    memory = {
      learned: data && typeof data.learned === 'object' && data.learned ? data.learned : {},
      srs: data && typeof data.srs === 'object' && data.srs ? data.srs : {},
      interview: data && Array.isArray(data.interview) ? data.interview.filter(isSession) : [],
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
}
/** Her terim için en son mülakat puanı: { id: 1|2|3 } */
export function lastInterviewScores() {
  const out = {};
  for (const s of memory.interview) for (const i of s.items) out[i.id] = i.s;
  return out;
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
  memory = { learned: {}, srs: {}, interview: [] };
  save();
  emit();
}
