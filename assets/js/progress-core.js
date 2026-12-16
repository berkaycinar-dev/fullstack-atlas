// İlerleme verisinin (atlas.v1) saf çekirdeği: şema, temizleme, sürüm göçü ve birleştirme.
// Tarayıcıya (store.js) ve sunucuya (api/_lib) ortaktır; localStorage, DOM ya da ağ kullanmaz.
//
// Biçim (sürüm 3):
//   learned:  { terimId: zaman }                   "öğrendim" işaretinin konduğu an
//   srs:      { terimId: { box, due, seen, ts } }  Leitner kutusu; ts: son puanlama anı (eski kayıtta 0)
//   interview:[ { at, deck, items:[{ id, s, c? }] } ]
//   days:     { 'YYYY-MM-DD': { c, ck, q, qk, t } } t: o günün son etkinlik anı
//   projects: { projeId: { aşamaId: zaman } }
//   removed:  { learned: { terimId: zaman }, projects: { projeId: { aşamaId: zaman } } }
//             kaldırılan işaretlerin silinme anı (mezar taşı): başka cihazdaki eski işaret geri dirilmesin
//   resetAt:  ilerlemenin en son sıfırlandığı an (0: hiç). Daha eski kayıtlar birleştirmede atılır.

export const DAY = 86400000;
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
export const MAX_BOX = BOX_DAYS.length - 1;
// 1: sürüm alanı yok, 2: `version` alanı, 3: srs.ts, days.t, removed, resetAt (senkron için).
export const SCHEMA_VERSION = 3;

export const MAX_ID = 100;
export const MAX_TIME = Date.UTC(2100, 0, 1);
const MAX_COUNT = 1000000;
export const MAX_SESSIONS = 50;
export const MAX_DAYS = 400;
// Mezar taşı sınırı: en eskileri atılır (çok eski bir silmenin geri dirilmesi kabul edilebilir).
export const MAX_TOMBSTONES = 5000;
export const DAY_FIELDS = ['c', 'ck', 'q', 'qk'];

export const isObj = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
// Object.prototype adları (__proto__, constructor, toString…) kimlik olamaz: düz nesne aramalarını bozar.
export const isId = (id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_ID && id !== 'prototype' && !(id in Object.prototype);
export const isTime = (t) => Number.isFinite(t) && t >= 0 && t <= MAX_TIME;
const isCount = (n) => Number.isFinite(n) && n >= 0 && n <= MAX_COUNT;

export const isDayKey = (k) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const d = new Date(`${k}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(k);
};
// Eski (zamansız) gün kaydı için zaman: günün başı (UTC). Sıfırlamadan sonra kalan eski gün atılsın diye erken seçilir.
const dayStart = (k) => Date.parse(`${k}T00:00:00Z`);

export const emptyProgress = () => ({ learned: {}, srs: {}, interview: [], days: {}, projects: {}, removed: { learned: {}, projects: {} }, resetAt: 0 });

export function isSession(x) {
  return isObj(x) && isTime(x.at) && Array.isArray(x.items)
    && x.items.every((i) => i && isId(i.id) && [1, 2, 3].includes(i.s) && (i.c === undefined || (Number.isFinite(i.c) && i.c >= 0 && i.c <= 100)));
}
// Yalnızca bilinen alanlar kopyalanır.
export const cleanSession = (x) => ({
  at: x.at,
  ...(typeof x.deck === 'string' && x.deck.length <= MAX_ID ? { deck: x.deck } : {}),
  items: x.items.map((i) => (i.c === undefined ? { id: i.id, s: i.s } : { id: i.id, s: i.s, c: i.c })),
});

function cleanDays(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isDayKey(k) || !isObj(v)) continue;
    const day = {};
    for (const f of DAY_FIELDS) if (isCount(v[f]) && v[f] > 0) day[f] = Math.floor(v[f]);
    day.t = isTime(v.t) && v.t > 0 ? v.t : dayStart(k);
    out[k] = day;
  }
  return out;
}

/** { id: zaman } (zaman > 0) biçimli kayıt: learned, proje aşamaları ve mezar taşları. */
export function cleanStamps(raw) {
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
    out[id] = { box: s.box, due: s.due, seen: Math.floor(s.seen), ts: isTime(s.ts) ? s.ts : 0 };
  }
  return out;
}
// { projeId: { aşamaId: zaman } }. Boş proje kaydı tutulmaz.
function cleanNested(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [id, stages] of Object.entries(raw)) {
    if (!isId(id)) continue;
    const clean = cleanStamps(stages);
    if (Object.keys(clean).length) out[id] = clean;
  }
  return out;
}
export const stageTotal = (projects) => (isObj(projects) ? Object.values(projects).reduce((n, x) => n + (isObj(x) ? Object.keys(x).length : 1), 0) : 0);

/** Sürümler arası göç: kayıtlı eski biçimi bir sonraki sürüme çevirir. */
const MIGRATIONS = {
  // 1 -> 2: yalnızca `version` alanı eklenir.
  1: (d) => d,
  // 2 -> 3: yeni alanlar boş başlar; srs.ts ve days.t temizlemede varsayılanını alır.
  2: (d) => ({ ...d, removed: { learned: {}, projects: {} }, resetAt: 0 }),
};

/**
 * Ham veriyi (JSON.parse çıktısı) doğrulayıp geçerli biçime çevirir.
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
  for (const k of ['learned', 'srs', 'days', 'projects', 'removed']) if (d[k] !== undefined && !isObj(d[k])) return { ok: false, error: `"${k}" alanı geçersiz.` };
  if (d.interview !== undefined && !Array.isArray(d.interview)) return { ok: false, error: '"interview" alanı geçersiz.' };
  const removed = isObj(d.removed) ? d.removed : {};
  const data = {
    learned: cleanStamps(d.learned),
    srs: cleanSrs(d.srs),
    interview: (d.interview || []).filter(isSession).map(cleanSession),
    days: cleanDays(d.days),
    projects: cleanNested(d.projects),
    removed: { learned: cleanStamps(removed.learned), projects: cleanNested(removed.projects) },
    resetAt: isTime(d.resetAt) ? d.resetAt : 0,
  };
  return { ok: true, from, data: trim(data) };
}

/** Saklama sınırları: son 50 mülakat, son 400 gün, en yeni 5000 mezar taşı. Yerinde değiştirir. */
function trim(d) {
  if (d.interview.length > MAX_SESSIONS) d.interview = d.interview.sort((a, b) => a.at - b.at).slice(-MAX_SESSIONS);
  const dk = Object.keys(d.days).sort();
  if (dk.length > MAX_DAYS) dk.slice(0, dk.length - MAX_DAYS).forEach((x) => delete d.days[x]);
  const tombs = [];
  for (const [id, t] of Object.entries(d.removed.learned)) tombs.push([t, () => delete d.removed.learned[id]]);
  for (const [p, row] of Object.entries(d.removed.projects)) {
    for (const [s, t] of Object.entries(row)) tombs.push([t, () => { delete row[s]; if (!Object.keys(row).length) delete d.removed.projects[p]; }]);
  }
  if (tombs.length > MAX_TOMBSTONES) tombs.sort((a, b) => a[0] - b[0]).slice(0, tombs.length - MAX_TOMBSTONES).forEach(([, drop]) => drop());
  return d;
}

// ---------- Birleştirme ----------

/** Sıfırlamayı görmemiş taraf: yalnızca sıfırlamadan (R) sonra üretilmiş kayıtları kalır. */
function after(d, R) {
  const keep = (rec) => Object.fromEntries(Object.entries(rec).filter(([, t]) => t > R));
  const keepNested = (rec) => {
    const out = {};
    for (const [p, row] of Object.entries(rec)) { const k = keep(row); if (Object.keys(k).length) out[p] = k; }
    return out;
  };
  return {
    learned: keep(d.learned),
    srs: Object.fromEntries(Object.entries(d.srs).filter(([, s]) => s.ts > R)),
    interview: d.interview.filter((s) => s.at > R),
    days: Object.fromEntries(Object.entries(d.days).filter(([, x]) => x.t > R)),
    projects: keepNested(d.projects),
    removed: { learned: keep(d.removed.learned), projects: keepNested(d.removed.projects) },
    resetAt: d.resetAt,
  };
}

/** İşaret + mezar taşı: her kimlikte en son olay kazanır; eşitlikte kaldırma kazanır. */
function mergeMarks(srcs, outSet, outDel) {
  const ids = new Set();
  for (const [set, del] of srcs) { Object.keys(set).forEach((x) => ids.add(x)); Object.keys(del).forEach((x) => ids.add(x)); }
  for (const id of ids) {
    let s = 0; let r = 0;
    for (const [set, del] of srcs) { s = Math.max(s, set[id] || 0); r = Math.max(r, del[id] || 0); }
    if (s > r) outSet[id] = s;
    else if (r) outDel[id] = r;
  }
}

const sessionKey = (s) => `${s.at}|${s.deck}`;

/**
 * İki ilerleme verisini birleştirir (ikisi de migrate çıktısı biçiminde). Değişmeli ve tekrar uygulanabilir:
 * merge(a, b) = merge(b, a), merge(a, merge(a, b)) = merge(a, b).
 * - Sıfırlama: en yeni resetAt geçerlidir; onu görmemiş taraftan yalnız sonradan üretilen kayıtlar alınır.
 * - "Öğrendim" ve proje aşamaları: kimlik başına en son olay (işaret ya da kaldırma) kazanır.
 * - Kartlar: kart başına en yeni puanlama (ts); eşitlikte daha çok görülen, sonra daha yüksek kutu.
 * - Mülakat: oturumlar birleşir (aynı an + deste bir kez). Günlük sayılar: alan başına büyük olan (toplam değil).
 */
export function mergeProgress(a, b) {
  const R = Math.max(a.resetAt || 0, b.resetAt || 0);
  const srcs = [a, b].map((d) => ((d.resetAt || 0) < R ? after(d, R) : d));
  const out = emptyProgress();
  out.resetAt = R;

  mergeMarks(srcs.map((d) => [d.learned, d.removed.learned]), out.learned, out.removed.learned);

  const pids = new Set();
  for (const d of srcs) { Object.keys(d.projects).forEach((x) => pids.add(x)); Object.keys(d.removed.projects).forEach((x) => pids.add(x)); }
  for (const p of pids) {
    const set = {}; const del = {};
    mergeMarks(srcs.map((d) => [d.projects[p] || {}, d.removed.projects[p] || {}]), set, del);
    if (Object.keys(set).length) out.projects[p] = set;
    if (Object.keys(del).length) out.removed.projects[p] = del;
  }

  for (const d of srcs) {
    for (const [id, s] of Object.entries(d.srs)) {
      const cur = out.srs[id];
      const newer = !cur || s.ts > cur.ts || (s.ts === cur.ts && (s.seen > cur.seen || (s.seen === cur.seen && (s.box > cur.box || (s.box === cur.box && s.due > cur.due)))));
      if (newer) out.srs[id] = { ...s };
    }
  }

  const seen = new Map();
  for (const d of srcs) for (const s of d.interview) if (!seen.has(sessionKey(s))) seen.set(sessionKey(s), s);
  out.interview = [...seen.values()].sort((x, y) => x.at - y.at || sessionKey(x).localeCompare(sessionKey(y))).map((s) => JSON.parse(JSON.stringify(s)));

  for (const d of srcs) {
    for (const [k, day] of Object.entries(d.days)) {
      const cur = out.days[k] || (out.days[k] = { t: 0 });
      for (const f of DAY_FIELDS) if (day[f]) cur[f] = Math.max(cur[f] || 0, day[f]);
      cur.t = Math.max(cur.t, day.t || 0);
    }
  }
  return trim(out);
}

/** Kayıt sayıları (önizleme ve özetler için). */
export const countsOf = (d) => ({ learned: Object.keys(d.learned).length, cards: Object.keys(d.srs).length, interview: d.interview.length, days: Object.keys(d.days).length, stages: stageTotal(d.projects) });

/** Sıralı, karşılaştırılabilir JSON (anahtar sırasından bağımsız eşitlik için). */
export function canonical(x) {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (isObj(x)) return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  return JSON.stringify(x);
}
