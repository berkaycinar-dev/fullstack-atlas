// Kalıcı durum: öğrenilenler, aralıklı tekrar kutuları, proje aşamaları, tema.
// localStorage yoksa (gizli mod, artifact kısıtı) bellekte çalışır.

const KEY = 'atlas.v1';
const THEME_KEY = 'atlas.theme';
const DAY = 86400000;
// Leitner kutuları: kutu n'deki kart bu kadar gün sonra tekrar gelir.
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
export const MAX_BOX = BOX_DAYS.length - 1;
// Veri şeması sürümü. 1: sürüm alanı yok (eski kayıtlar), 2: `version` alanı var.
export const SCHEMA_VERSION = 2;
const EXPORT_APP = 'fullstack-atlas';

let memory = { learned: {}, srs: {}, interview: [], days: {}, projects: {} };


function readRaw(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeRaw(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

// Değer sınırları: uygulamanın ürettiği veri bunların çok altında kalır.
const MAX_ID = 100;
const MAX_TIME = Date.UTC(2100, 0, 1);
const MAX_COUNT = 1000000;
// Yalnızca içe aktarmada: bunları aşan dosya bütünüyle reddedilir.
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const IMPORT_LIMITS = { learned: 10000, srs: 10000, interview: 1000, days: 4000, items: 500, projects: 100, stages: 100 };

const isObj = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
// Object.prototype adları (__proto__, constructor, toString…) kimlik olamaz: düz nesne aramalarını bozar.
const isId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID && id !== 'prototype' && !(id in Object.prototype);
const isTime = (t) => Number.isFinite(t) && t >= 0 && t <= MAX_TIME;
const isCount = (n) => Number.isFinite(n) && n >= 0 && n <= MAX_COUNT;

function isSession(x) {
  return isObj(x) && isTime(x.at) && Array.isArray(x.items)
    && x.items.every((i) => i && isId(i.id) && [1, 2, 3].includes(i.s) && (i.c === undefined || (Number.isFinite(i.c) && i.c >= 0 && i.c <= 100)));
}
// Yalnızca bilinen alanlar kopyalanır.
const cleanSession = (x) => ({
  at: x.at,
  ...(typeof x.deck === 'string' && x.deck.length <= MAX_ID ? { deck: x.deck } : {}),
  items: x.items.map((i) => (i.c === undefined ? { id: i.id, s: i.s } : { id: i.id, s: i.s, c: i.c })),
});
const isDayKey = (k) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const d = new Date(`${k}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(k);
};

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
    if (!isDayKey(k) || !isObj(v)) continue;
    const day = {};
    for (const f of DAY_FIELDS) if (isCount(v[f]) && v[f] > 0) day[f] = Math.floor(v[f]);
    out[k] = day;
  }
  return out;
}

const emptyMemory = () => ({ learned: {}, srs: {}, interview: [], days: {}, projects: {} });

function cleanLearned(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, t] of Object.entries(raw)) if (isId(id) && isTime(t) && t > 0) out[id] = t;
  return out;
}
function cleanSrs(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, s] of Object.entries(raw)) {
    if (!isId(id) || !isObj(s)) continue;
    if (!Number.isInteger(s.box) || s.box < 0 || s.box > MAX_BOX || !isTime(s.due) || !isCount(s.seen)) continue;
    out[id] = { box: s.box, due: s.due, seen: Math.floor(s.seen) };
  }
  return out;
}

// Mini proje aşama işaretleri: { projeId: { aşamaId: zaman } }. Boş proje kaydı tutulmaz.
function cleanProjects(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, stages] of Object.entries(raw)) {
    if (!isId(id)) continue;
    const clean = cleanLearned(stages);
    if (Object.keys(clean).length) out[id] = clean;
  }
  return out;
}
const stageTotal = (projects) => (isObj(projects) ? Object.values(projects).reduce((n, x) => n + (isObj(x) ? Object.keys(x).length : 1), 0) : 0);

/** Sürümler arası göç: kayıtlı eski biçimi geçerli biçime çevirir. Her adım bir sürüm yükseltir. */
const MIGRATIONS = {
  // 1 -> 2: yalnızca `version` alanı eklenir; veri alanları aynı kalır.
  1: (d) => d,
};

/**
 * Ham veriyi (JSON.parse çıktısı) doğrulayıp geçerli bellek biçimine çevirir.
 * { ok: true, data, from } ya da { ok: false, error }. Geçersiz tek tek girdiler atılır.
 */
export function migrate(raw) {
  if (!isObj(raw)) return { ok: false, error: 'Veri bir nesne değil.' };
  let version = raw.version === undefined ? 1 : raw.version;
  if (!Number.isInteger(version) || version < 1) return { ok: false, error: 'Geçersiz sürüm alanı.' };
  if (version > SCHEMA_VERSION) return { ok: false, error: `Bu veri daha yeni bir sürümden (v${version}); bu uygulama v${SCHEMA_VERSION} sürümüne kadar okur.` };
  const from = version;
  let d = raw;
  while (version < SCHEMA_VERSION) { d = MIGRATIONS[version](d); version++; }
  for (const k of ['learned', 'srs', 'days', 'projects']) if (d[k] !== undefined && !isObj(d[k])) return { ok: false, error: `"${k}" alanı geçersiz.` };
  if (d.interview !== undefined && !Array.isArray(d.interview)) return { ok: false, error: '"interview" alanı geçersiz.' };
  return {
    ok: true,
    from,
    data: {
      learned: cleanLearned(d.learned),
      srs: cleanSrs(d.srs),
      interview: (d.interview || []).filter(isSession).map(cleanSession),
      days: cleanDays(d.days),
      projects: cleanProjects(d.projects),
    },
  };
}

function load() {
  const raw = readRaw(KEY);
  if (!raw) return;
  try {
    const res = migrate(JSON.parse(raw));
    if (res.ok) {
      memory = res.data;
      if (res.from < SCHEMA_VERSION) save(); // göçmüş veriyi yeni sürümle kalıcı yaz
    }
  } catch { /* bozuk kayıt: sıfırdan başla */ }
}
load();

function save() { return writeRaw(KEY, JSON.stringify({ version: SCHEMA_VERSION, ...memory })); }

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

// ---------- Mini proje aşamaları ----------
export function isStageDone(project, stage) { return Boolean(memory.projects[project]?.[stage]); }
export function stageCount(project, stages) { return stages.filter((s) => isStageDone(project, s)).length; }
export function setStage(project, stage, value, at = Date.now()) {
  if (!isId(project) || !isId(stage)) return;
  const row = memory.projects[project] || {};
  if (value) row[stage] = at;
  else delete row[stage];
  if (Object.keys(row).length) memory.projects[project] = row;
  else delete memory.projects[project];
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

// ---------- Tanıtım turu bayrağı ----------
// Ayrı anahtar (tema gibi): atlas.v1 şemasına ve yedeğe girmez, sıfırlamadan etkilenmez.
// Kayıtlı ilerlemesi olan (turdan önceki sürümlerin) kullanıcıya tur gösterilmez.
const TOUR_KEY = 'atlas.tour';
let tourMem = false;
export function tourSeen() { return tourMem || readRaw(TOUR_KEY) === '1'; }
export function markTourSeen() { tourMem = true; writeRaw(TOUR_KEY, '1'); }
export function hasProgress() {
  return Object.keys(memory.learned).length > 0 || Object.keys(memory.srs).length > 0 || memory.interview.length > 0 || Object.keys(memory.days).length > 0 || Object.keys(memory.projects).length > 0;
}
/** İlk ziyaret mi: bayrak yok ve ilerleme yok. İlerlemesi olana bayrağı sessizce koyar. */
export function shouldAutoTour() {
  if (tourSeen()) return false;
  if (hasProgress()) { markTourSeen(); return false; }
  return true;
}

export function resetAll() {
  memory = emptyMemory();
  save();
  emit();
}

// ---------- Dışa / içe aktarma ----------
/** Yedek nesnesi: { app, version, exportedAt, data }. Tema dahil değildir. */
export function exportData(now = Date.now()) {
  return { app: EXPORT_APP, version: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(), data: JSON.parse(JSON.stringify(memory)) };
}
export function exportJSON(now = Date.now()) { return JSON.stringify(exportData(now), null, 2); }

const sessionKey = (s) => `${s.at}|${s.deck}`;
/** İki veriyi birleştirir; çakışmada her alanda "daha ilerideki" kayıt kazanır. */
export function mergeData(a, b) {
  const out = emptyMemory();
  for (const src of [a, b]) for (const [id, t] of Object.entries(src.learned)) out.learned[id] = Math.max(out.learned[id] || 0, t);
  for (const src of [a, b]) {
    for (const [id, s] of Object.entries(src.srs)) {
      const cur = out.srs[id];
      if (!cur || s.seen > cur.seen || (s.seen === cur.seen && s.box > cur.box)) out.srs[id] = { ...s };
    }
  }
  const seen = new Map();
  for (const s of [...a.interview, ...b.interview]) if (!seen.has(sessionKey(s))) seen.set(sessionKey(s), s);
  out.interview = [...seen.values()].sort((x, y) => x.at - y.at).slice(-MAX_SESSIONS);
  for (const src of [a, b]) {
    for (const [k, d] of Object.entries(src.days)) {
      const cur = out.days[k] || (out.days[k] = {});
      for (const f of DAY_FIELDS) if (d[f]) cur[f] = Math.max(cur[f] || 0, d[f]);
    }
  }
  const dk = Object.keys(out.days).sort();
  if (dk.length > MAX_DAYS) dk.slice(0, dk.length - MAX_DAYS).forEach((x) => delete out.days[x]);
  for (const src of [a, b]) {
    for (const [id, stages] of Object.entries(src.projects)) {
      const cur = out.projects[id] || (out.projects[id] = {});
      for (const [s, t] of Object.entries(stages)) cur[s] = Math.max(cur[s] || 0, t);
    }
  }
  return out;
}

const countsOf = (d) => ({ learned: Object.keys(d.learned).length, cards: Object.keys(d.srs).length, interview: d.interview.length, days: Object.keys(d.days).length, stages: stageTotal(d.projects) });
const ENVELOPE_KEYS = ['app', 'version', 'exportedAt', 'data'];
const PAYLOAD_KEYS = ['version', 'learned', 'srs', 'interview', 'days', 'projects'];
const unknownKeys = (obj, known) => Object.keys(obj).filter((k) => !known.includes(k)).length;
const sizeOf = (x) => (Array.isArray(x) ? x.length : isObj(x) ? Object.keys(x).length : 0);
const fail = (error) => ({ ok: false, error });

function tooMany(p) {
  const names = { learned: 'öğrenilen terim', srs: 'kart', interview: 'mülakat oturumu', days: 'gün', projects: 'proje' };
  for (const [k, label] of Object.entries(names)) {
    if (sizeOf(p[k]) > IMPORT_LIMITS[k]) return `Yedekte çok fazla ${label} var (en fazla ${IMPORT_LIMITS[k]}).`;
  }
  if (isObj(p.projects) && Object.values(p.projects).some((x) => sizeOf(x) > IMPORT_LIMITS.stages)) return `Bir projede çok fazla aşama var (en fazla ${IMPORT_LIMITS.stages}).`;
  if (Array.isArray(p.interview) && p.interview.some((s) => sizeOf(s && s.items) > IMPORT_LIMITS.items)) return `Bir mülakat oturumunda çok fazla soru var (en fazla ${IMPORT_LIMITS.items}).`;
  return null;
}

/**
 * Yedek metnini ya da nesnesini doğrular (uygulamaya yazmaz).
 * { ok, data, counts, skipped: { entries, fields }, exportedAt } | { ok:false, error }
 * entries: geçersiz olduğu ya da saklama sınırını aştığı için alınmayan kayıt; fields: tanınmayan alan.
 */
export function parseBackup(input) {
  let obj = input;
  if (typeof input === 'string') {
    if (input.length > MAX_BACKUP_BYTES) return fail('Dosya çok büyük (en fazla 5 MB).');
    const str = input.replace(/^\uFEFF/, '').trim();
    if (!str) return fail('Dosya boş.');
    try { obj = JSON.parse(str); } catch { return fail('Dosya geçerli JSON değil (bozuk ya da yarım inmiş olabilir).'); }
  }
  if (!isObj(obj)) return fail('Dosya bir yedek gibi görünmüyor.');
  // Zarflı yedek (exportData çıktısı) ya da çıplak eski kayıt kabul edilir.
  let payload = obj;
  let fields = 0;
  if (obj.app !== undefined || obj.data !== undefined) {
    if (obj.app !== EXPORT_APP) return fail('Bu dosya Fullstack Atlas yedeği değil.');
    if (!isObj(obj.data)) return fail('Yedekte "data" alanı yok.');
    fields += unknownKeys(obj, ENVELOPE_KEYS);
    payload = { ...obj.data, version: obj.version };
  } else if (!('learned' in obj || 'srs' in obj || 'interview' in obj || 'days' in obj || 'projects' in obj)) {
    return fail('Bu dosya Fullstack Atlas yedeği değil.');
  }
  const limit = tooMany(payload);
  if (limit) return fail(limit);
  const res = migrate(payload);
  if (!res.ok) return res;
  fields += unknownKeys(payload, PAYLOAD_KEYS);
  const d = res.data;
  if (d.interview.length > MAX_SESSIONS) d.interview = d.interview.sort((a, b) => a.at - b.at).slice(-MAX_SESSIONS);
  const dk = Object.keys(d.days).sort();
  if (dk.length > MAX_DAYS) dk.slice(0, dk.length - MAX_DAYS).forEach((x) => delete d.days[x]);
  const counts = countsOf(d);
  const entries = sizeOf(payload.learned) - counts.learned + sizeOf(payload.srs) - counts.cards
    + sizeOf(payload.interview) - counts.interview + sizeOf(payload.days) - counts.days
    + stageTotal(payload.projects) - counts.stages;
  if ((entries || fields) && !Object.values(counts).some(Boolean)) return fail('Dosyada geçerli hiçbir kayıt yok.');
  const at = typeof obj.exportedAt === 'string' ? Date.parse(obj.exportedAt) : NaN;
  return { ok: true, data: d, counts, skipped: { entries, fields }, exportedAt: isTime(at) ? at : null };
}

const checkMode = (mode) => (mode === 'merge' || mode === 'replace' ? null : fail('Geçersiz içe aktarma modu.'));
const resultOf = (data, mode) => (mode === 'replace' ? data : mergeData(memory, data));

/** İçe aktarmanın sonucunu uygulamadan hesaplar: { ok, counts, skipped, exportedAt, current, after } */
export function previewImport(input, mode = 'merge') {
  const bad = checkMode(mode);
  if (bad) return bad;
  const res = parseBackup(input);
  if (!res.ok) return res;
  const { data, ...info } = res;
  return { ...info, mode, current: countsOf(memory), after: countsOf(resultOf(data, mode)) };
}

/** mode: 'merge' (mevcutla birleştir) ya da 'replace' (üzerine yaz). */
export function importData(input, mode = 'merge') {
  const bad = checkMode(mode);
  if (bad) return bad;
  const res = parseBackup(input);
  if (!res.ok) return res;
  const previous = memory;
  memory = resultOf(res.data, mode);
  // Depo okunuyor ama yazılamıyorsa (kota dolu) eski veride kal; depo hiç yoksa bellekte devam edilir.
  if (!save() && readRaw(KEY) !== null) {
    memory = previous;
    return fail('Tarayıcı depolaması yazılamadı (dolu olabilir).');
  }
  emit();
  return { ok: true, mode, counts: res.counts, skipped: res.skipped };
}
