// İlerleme verisinin (atlas.v1) saf çekirdeği: şema, temizleme, sürüm göçü ve birleştirme.
// Tarayıcıya (store.js) ve sunucuya (api/_lib) ortaktır; localStorage, DOM ya da ağ kullanmaz.
//
// Biçim (sürüm 4):
//   learned:  { terimId: zaman }                   "öğrendim" işaretinin konduğu an
//   srs:      { terimId: { box, due, seen, ts } }  Leitner kutusu; ts: son puanlama anı (eski kayıtta 0)
//   interview:[ { at, deck, items:[{ id, s, c? }] } ]
//   days:     { 'YYYY-MM-DD': { c, ck, q, qk, t, n? } } c..qk: o günün toplamı, t: o günün son etkinlik anı,
//             n: { cihazId: { c, ck, q, qk } } her cihazın o gün kendi saydığı (yalnız artar). Toplamın n'ye düşmeyen
//             kısmı eski sürümlerden kalan sayımdır ("eski pay"); birleştirmede eski pay büyük olan, cihaz payları
//             cihaz başına büyük olan alınıp toplanır: iki cihaz aynı gün çalışınca sayılar toplanır, çift sayılmaz.
//   projects: { projeId: { aşamaId: zaman } }
//   removed:  { learned: { terimId: zaman }, projects: { projeId: { aşamaId: zaman } } }
//             kaldırılan işaretlerin silinme anı (mezar taşı): başka cihazdaki eski işaret geri dirilmesin
//   resetAt:  ilerlemenin en son sıfırlandığı an (0: hiç). Daha eski kayıtlar birleştirmede atılır.

export const DAY = 86400000;
export const BOX_DAYS = [0, 1, 3, 7, 16, 35];
export const MAX_BOX = BOX_DAYS.length - 1;
// 1: sürüm alanı yok, 2: `version` alanı, 3: srs.ts, days.t, removed, resetAt (senkron için),
// 4: days.n (cihaz başına günlük sayaç). v3 okuyan eski kod v4'ü reddeder: n'yi atıp toplamı geri gönderemez.
export const SCHEMA_VERSION = 4;

export const MAX_ID = 100;
export const MAX_TIME = Date.UTC(2100, 0, 1);
const MAX_COUNT = 1000000;
export const MAX_SESSIONS = 50;
export const MAX_DAYS = 400;
// Mezar taşı sınırı: en eskileri atılır (çok eski bir silmenin geri dirilmesi kabul edilebilir).
export const MAX_TOMBSTONES = 5000;
export const DAY_FIELDS = ['c', 'ck', 'q', 'qk'];
// Bir günde sayacı tutulan en fazla cihaz. Aşılırsa fazlası eski paya katlanır (toplam değişmez).
export const MAX_DEVICES = 32;
// Cihaz kimliği: tarayıcının ürettiği rastgele, kişisel olmayan dize (store.js → atlas.device).
export const isDeviceId = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(x);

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

/** { c, ck, q, qk } sayaçları: yalnız pozitif tamsayılar kalır. */
function cleanCounts(v) {
  const out = {};
  if (!isObj(v)) return out;
  for (const f of DAY_FIELDS) if (isCount(v[f]) && v[f] > 0) out[f] = Math.floor(v[f]);
  return out;
}
/** Cihaz sayaçlarının alan başına toplamı. */
const sumDevices = (n) => {
  const s = {};
  for (const f of DAY_FIELDS) s[f] = 0;
  if (n) for (const row of Object.values(n)) for (const f of DAY_FIELDS) s[f] += row[f] || 0;
  return s;
};
/** Toplamın cihazlara düşmeyen kısmı (eski sürümlerden kalan sayım). */
const legacyOf = (day) => {
  const s = sumDevices(day.n);
  const out = {};
  for (const f of DAY_FIELDS) out[f] = Math.max(0, (day[f] || 0) - s[f]);
  return out;
};
/** Eski pay + cihaz payları -> gün kaydı (yalnız pozitif alanlar; n boşsa yazılmaz). */
function buildDay(legacy, n, t) {
  const day = {};
  const s = sumDevices(n);
  for (const f of DAY_FIELDS) { const v = (legacy[f] || 0) + s[f]; if (v > 0) day[f] = v; }
  day.t = t;
  if (Object.keys(n).length) day.n = n;
  return day;
}

function cleanDays(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isDayKey(k) || !isObj(v)) continue;
    const total = cleanCounts(v);
    const n = {};
    if (isObj(v.n)) {
      for (const [dev, row] of Object.entries(v.n)) {
        if (!isDeviceId(dev)) continue;
        const c = cleanCounts(row);
        if (Object.keys(c).length) n[dev] = c;
      }
    }
    // Cihaz sınırını aşan sayaçlar eski paya katlanır: toplam korunur.
    const devs = Object.keys(n).sort();
    devs.slice(MAX_DEVICES).forEach((dev) => delete n[dev]);
    // Toplam cihaz paylarından küçük olamaz (bozuk/elle yazılmış kayıt).
    const s = sumDevices(n);
    const legacy = {};
    for (const f of DAY_FIELDS) legacy[f] = Math.max(0, Math.max(total[f] || 0, s[f]) - s[f]);
    out[k] = buildDay(legacy, n, isTime(v.t) && v.t > 0 ? v.t : dayStart(k));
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
  // 3 -> 4: günlük sayılar olduğu gibi kalır ve tamamı "eski pay" sayılır (cihaz sayacı yok).
  3: (d) => d,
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
 * - Mülakat: oturumlar birleşir (aynı an + deste bir kez).
 * - Günlük sayılar: cihaz başına sayaçların büyüğü alınıp cihazlar toplanır (iki cihazın aynı günü toplanır,
 *   aynı kayıt iki kez gelse de bir kez sayılır); cihazı bilinmeyen eski pay için büyük olan alınır.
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

  const acc = {};
  for (const d of srcs) {
    for (const [k, day] of Object.entries(d.days)) {
      const cur = acc[k] || (acc[k] = { legacy: {}, n: {}, t: 0 });
      const legacy = legacyOf(day);
      for (const f of DAY_FIELDS) cur.legacy[f] = Math.max(cur.legacy[f] || 0, legacy[f]);
      for (const [dev, row] of Object.entries(day.n || {})) {
        const c = cur.n[dev] || (cur.n[dev] = {});
        for (const f of DAY_FIELDS) if (row[f]) c[f] = Math.max(c[f] || 0, row[f]);
      }
      cur.t = Math.max(cur.t, day.t || 0);
    }
  }
  for (const [k, x] of Object.entries(acc)) {
    // Sıralı anahtar: sonuç kaynak sırasından bağımsız aynı nesne olsun.
    const n = {};
    for (const dev of Object.keys(x.n).sort().slice(0, MAX_DEVICES)) n[dev] = x.n[dev];
    // Sınır dışına düşen cihazlar eski paya katlanır.
    for (const dev of Object.keys(x.n).sort().slice(MAX_DEVICES)) for (const f of DAY_FIELDS) x.legacy[f] = (x.legacy[f] || 0) + (x.n[dev][f] || 0);
    out.days[k] = buildDay(x.legacy, n, x.t);
  }
  return trim(out);
}

/**
 * Bir günün sayacını bu cihaz adına artırır (yerinde). Toplam ve cihaz payı birlikte artar; eski pay değişmez.
 * day: gün kaydı (yoksa boş nesne), fields: { c: 1, ck: 1 } gibi artışlar.
 */
export function bumpDay(day, device, fields, at) {
  if (isDeviceId(device)) {
    const n = day.n || (day.n = {});
    if (n[device] || Object.keys(n).length < MAX_DEVICES) {
      const row = n[device] || (n[device] = {});
      for (const [f, v] of Object.entries(fields)) row[f] = (row[f] || 0) + v;
    }
  }
  for (const [f, v] of Object.entries(fields)) day[f] = (day[f] || 0) + v;
  day.t = Math.max(day.t || 0, at);
  return day;
}

/** Kayıt sayıları (önizleme ve özetler için). */
export const countsOf = (d) => ({ learned: Object.keys(d.learned).length, cards: Object.keys(d.srs).length, interview: d.interview.length, days: Object.keys(d.days).length, stages: stageTotal(d.projects) });

/** Sıralı, karşılaştırılabilir JSON (anahtar sırasından bağımsız eşitlik için). */
export function canonical(x) {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (isObj(x)) return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  return JSON.stringify(x);
}
