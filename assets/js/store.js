// Kalıcı durum: öğrenilenler, aralıklı tekrar kutuları, proje aşamaları, tema.
// localStorage yoksa (gizli mod, artifact kısıtı) bellekte çalışır.
// Veri biçimi, göç ve birleştirme progress-core.js'tedir (sunucu da aynısını kullanır).

import {
  DAY, BOX_DAYS, MAX_BOX, SCHEMA_VERSION, MAX_SESSIONS, MAX_DAYS, MAX_TIME,
  isObj, isId, isDeviceId, migrate, mergeProgress, emptyProgress, countsOf, stageTotal, canonical, bumpDay,
} from './progress-core.js';

export { BOX_DAYS, MAX_BOX, SCHEMA_VERSION, migrate };

const KEY = 'atlas.v1';
const THEME_KEY = 'atlas.theme';
// Bu tarayıcının rastgele kimliği: günlük sayaçlar cihaz başına tutulur ki senkronda toplansın (progress-core.js).
// Ayrı anahtar: sıfırlamadan etkilenmez, yedeğe girmez; kişisel bilgi içermez.
const DEVICE_KEY = 'atlas.device';
const EXPORT_APP = 'fullstack-atlas';

let memory = emptyProgress();
let device = null;

function readRaw(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeRaw(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

function newDeviceId() {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
/** Bu cihazın kimliği; ilk çağrıda üretilir. Depo yoksa oturum boyunca bellekte kalır. */
export function deviceId() {
  if (device) return device;
  const saved = readRaw(DEVICE_KEY);
  device = isDeviceId(saved) ? saved : newDeviceId();
  if (saved !== device) writeRaw(DEVICE_KEY, device);
  return device;
}

// Yalnızca içe aktarmada: bunları aşan dosya bütünüyle reddedilir.
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;
const IMPORT_LIMITS = { learned: 10000, srs: 10000, interview: 1000, days: 4000, items: 500, projects: 100, stages: 100 };
const isTime = (t) => Number.isFinite(t) && t >= 0 && t <= MAX_TIME;

function load() {
  const raw = readRaw(KEY);
  if (!raw) return;
  try {
    const res = migrate(JSON.parse(raw));
    if (res.ok) {
      memory = res.data;
      if (res.from < SCHEMA_VERSION) save(false); // göçmüş veriyi yeni sürümle kalıcı yaz
    }
  } catch { /* bozuk kayıt: sıfırdan başla */ }
}

// Yerel değişiklik sayacı: senkron (account.js) neyin henüz gönderilmediğini buradan anlar.
// Sunucudan gelen veriyle birleştirme sayacı artırmaz.
let localRev = 0;
const localListeners = new Set();
function save(local = true) {
  const ok = writeRaw(KEY, JSON.stringify({ version: SCHEMA_VERSION, ...memory }));
  if (local) { localRev++; localListeners.forEach((fn) => fn()); }
  return ok;
}
load();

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
// İşaret kaldırılınca silinme anı saklanır (mezar taşı): başka cihazdaki eski işaret senkronla geri gelmesin.
export function setLearned(id, value, at = Date.now()) {
  if (!isId(id)) return;
  if (value) { memory.learned[id] = at; delete memory.removed.learned[id]; }
  else if (memory.learned[id]) { delete memory.learned[id]; memory.removed.learned[id] = at; }
  save();
  emit();
}

// ---------- Mini proje aşamaları ----------
export function isStageDone(project, stage) { return Boolean(memory.projects[project]?.[stage]); }
export function stageCount(project, stages) { return stages.filter((s) => isStageDone(project, s)).length; }
export function setStage(project, stage, value, at = Date.now()) {
  if (!isId(project) || !isId(stage)) return;
  const row = memory.projects[project] || {};
  const tomb = memory.removed.projects[project] || {};
  if (value) { row[stage] = at; delete tomb[stage]; }
  else if (row[stage]) { delete row[stage]; tomb[stage] = at; }
  if (Object.keys(row).length) memory.projects[project] = row;
  else delete memory.projects[project];
  if (Object.keys(tomb).length) memory.removed.projects[project] = tomb;
  else delete memory.removed.projects[project];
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
  const next = { box, due, seen: prev.seen + 1, ts: now };
  memory.srs[id] = next;
  save();
  return next;
}

// Mülakat modu: oturum geçmişi. s: 1 = Zayıf, 2 = İdare eder, 3 = İyi (otomatik puan, itirazla değişmiş olabilir);
// c: otomatik kapsama yüzdesi (0-100, eski kayıtlarda yok).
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

// Günlük etkinlik kaydı: { 'YYYY-MM-DD': { c, ck, q, qk, t, n } } (n: cihaz başına sayaç, bkz. progress-core.js)
// c: tekrar edilen kart, ck: bunlardan "zorlandım" ya da "biliyordum" denenler,
// q: cevaplanan test sorusu, qk: doğru cevaplanan, t: o günün son etkinlik anı (senkron için).
// Mülakat ve "öğrendim" işaretleri kendi kayıtlarından okunur, burada tekrar tutulmaz.
/** kind: 'card' (ok: zorlandım/biliyordum) ya da 'quiz' (ok: doğru). */
export function logActivity(kind, ok, at = Date.now()) {
  const k = dayKey(at);
  const day = memory.days[k] || (memory.days[k] = {});
  const [n, nk] = kind === 'quiz' ? ['q', 'qk'] : ['c', 'ck'];
  bumpDay(day, deviceId(), ok ? { [n]: 1, [nk]: 1 } : { [n]: 1 }, at);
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

/** Bütün ilerlemeyi siler. Sıfırlama anı saklanır: senkronda başka cihazdaki eski ilerleme geri gelmez. */
export function resetAll(at = Date.now()) {
  memory = emptyProgress();
  memory.resetAt = at;
  save();
  emit();
}

// ---------- Senkron (account.js) ----------
/** Sunucuya gönderilecek tam kopya (sürüm alanıyla). */
export function progressSnapshot() { return { version: SCHEMA_VERSION, ...JSON.parse(JSON.stringify(memory)) }; }
export function localRevision() { return localRev; }
export function onLocalChange(fn) { localListeners.add(fn); return () => localListeners.delete(fn); }
/**
 * Sunucudan gelen veriyi yerelle birleştirir (yerel hiçbir değişiklik kaybolmaz; kural mergeProgress'te).
 * { ok, changed } | { ok: false, error }. Yerel değişiklik sayacını artırmaz.
 */
export function applyRemote(raw) {
  const res = migrate(raw);
  if (!res.ok) return res;
  const merged = mergeProgress(memory, res.data);
  if (canonical(merged) === canonical(memory)) return { ok: true, changed: false };
  memory = merged;
  save(false);
  emit();
  return { ok: true, changed: true };
}

// ---------- Dışa / içe aktarma ----------
/** Yedek nesnesi: { app, version, exportedAt, data }. Tema dahil değildir. */
export function exportData(now = Date.now()) {
  return { app: EXPORT_APP, version: SCHEMA_VERSION, exportedAt: new Date(now).toISOString(), data: JSON.parse(JSON.stringify(memory)) };
}
export function exportJSON(now = Date.now()) { return JSON.stringify(exportData(now), null, 2); }

/**
 * İki veriyi birleştirir; kural progress-core.js → mergeProgress (kart başına en yeni kayıt,
 * kaldırılan işaret ve sıfırlama geri dirilmez).
 */
export function mergeData(a, b) { return mergeProgress(a, b); }

const ENVELOPE_KEYS = ['app', 'version', 'exportedAt', 'data'];
const PAYLOAD_KEYS = ['version', 'learned', 'srs', 'interview', 'days', 'projects', 'removed', 'resetAt'];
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
  if (isObj(p.removed) && (sizeOf(p.removed.learned) > IMPORT_LIMITS.learned || sizeOf(p.removed.projects) > IMPORT_LIMITS.projects)) return 'Yedekte çok fazla silinmiş işaret kaydı var.';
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
    const str = input.replace(/^﻿/, '').trim();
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
  const counts = countsOf(d);
  const entries = sizeOf(payload.learned) - counts.learned + sizeOf(payload.srs) - counts.cards
    + sizeOf(payload.interview) - counts.interview + sizeOf(payload.days) - counts.days
    + stageTotal(payload.projects) - counts.stages;
  if ((entries || fields) && !Object.values(counts).some(Boolean)) return fail('Dosyada geçerli hiçbir kayıt yok.');
  const at = typeof obj.exportedAt === 'string' ? Date.parse(obj.exportedAt) : NaN;
  return { ok: true, data: d, counts, skipped: { entries, fields }, exportedAt: isTime(at) ? at : null };
}

const checkMode = (mode) => (mode === 'merge' || mode === 'replace' ? null : fail('Geçersiz içe aktarma modu.'));
/**
 * merge: yedekteki kayıtlar eklenir; bu cihazda sonradan kaldırılan işaret kaldırılmış kalır, yedeğin kendi
 * sıfırlama ve silme kayıtları uygulanmaz (yedek, şimdiki sıfırlama noktasından sonra üretilmiş sayılır).
 * replace: yalnız yedektekiler kalır; senkronda bu bir sıfırlama gibi davranır (diğer cihazlardaki eski ilerleme geri gelmez).
 */
function resultOf(data, mode, now = Date.now()) {
  if (mode === 'replace') return { ...data, resetAt: Math.max(now, data.resetAt) };
  return mergeProgress(memory, { ...data, removed: { learned: {}, projects: {} }, resetAt: memory.resetAt });
}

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
