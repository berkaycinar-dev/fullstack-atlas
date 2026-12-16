// Mülakat cevabı puanlama: kelime bazlı anahtar kavram eşleştirme. Yerel, bağımlılıksız.
// Her terimin keyPoints listesindeki her madde, varyantlarından biri cevapta geçiyorsa karşılanmış sayılır.
// Anlama bakmaz; yalnızca kelime/kök eşleşmesidir, bu yüzden arayüzde puan itiraz edilebilir bırakılır.

export const GRADE_WEAK = 40; // kapsama < %40: zayıf (1)
export const GRADE_GOOD = 75; // kapsama >= %75: iyi (3); aradaki: idare eder (2)
export const MIN_WORDS = 8; // bundan kısa cevapta kapsama kelime sayısı oranında düşer
export const GRADE_LABELS = { 1: 'Zayıf', 2: 'İdare eder', 3: 'İyi' };

const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

/** Küçük harf (tr-TR), Türkçe karakterleri ASCII'ye indir, noktalama ve simgeleri boşluğa çevir. */
export function normalize(text) {
  return String(text ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (ch) => FOLD[ch])
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const tokenize = (text) => { const n = normalize(text); return n ? n.split(' ') : []; };

// Ünsüz yumuşaması: önbellek -> önbelleğe (k->ğ), kitap -> kitabı (p->b), kanat -> kanadı (t->d).
// ç->c, ğ->g katlamayla zaten aynı sayılır.
const SOFT = { k: 'g', p: 'b', t: 'd' };

// Eş anlamlılar (TR/EN). Varyantta soldaki ifadelerden biri geçiyorsa aynı gruptakilerle de aranır.
// Yalnız tek anlamlı teknik çiftler: "durum/state" gibi gündelik kelimeler yanlış pozitif verdiği için yok.
const SYNONYMS = [
  ['onbellek', 'cache'],
  ['gecikme', 'latency'],
  ['sunucu', 'server'],
  ['istemci', 'client'],
  ['tarayici', 'browser'],
  ['veritabani', 'veri tabani', 'database'],
  ['sifreleme', 'encryption'],
  ['kimlik dogrulama', 'authentication'],
  ['yetkilendirme', 'authorization'],
  ['bagimlilik', 'dependency'],
  ['olceklenebilirlik', 'scalability'],
  ['kuyruk', 'queue'],
  ['bilesen', 'component'],
];

// Ünlü düşmesi: ek alınca kök daralır (şekil -> şekle, metin -> metni). Kurala bağlanamadığı için liste.
const DROPPED = { sekil: 'sekl', metin: 'metn', fikir: 'fikr', isim: 'ism', emir: 'emr', devir: 'devr', nakil: 'nakl' };

// "et" yardımcı fiili: "kontrol et" -> "kontrol eder / ediyor / edilen / etmek".
const AUX_ET = /^(et(|me|mek|meyi|mesi|meli|mez|ti|tik|tim|tigi|se|sin)|ed(er|erek|erim|eriz|erken|ip|en|ince|ecek|il[a-z]*|iyor[a-z]*))$/;

// Olumsuzluk eki anlamı tersine çevirir: "durum" varyantı "durumsuz"u, "state" varyantı "stateless"ı tutmaz.
const PRIVATIVE = /^(siz|suz|less)/;

function stemsOf(tok, last) {
  const out = [tok];
  if (!last) return out;
  const end = tok[tok.length - 1];
  if (tok.length >= 5 && SOFT[end]) out.push(tok.slice(0, -1) + SOFT[end]);
  // Şimdiki zamanda ünlü daralması: sakla -> saklıyor, yenile -> yeniliyor.
  // -ma/-me ile biten kökte daralmış biçim olumsuzdur (eşleşmiyor), o yüzden hariç.
  if (tok.length >= 5 && (end === 'a' || end === 'e') && !/m[ae]$/.test(tok)) out.push(`${tok.slice(0, -1)}iyor`, `${tok.slice(0, -1)}uyor`);
  if (DROPPED[tok]) out.push(...['i', 'e', 'u'].map((v) => DROPPED[tok] + v));
  return out;
}

// Kısa varyantlar (kısaltmalar) sıkı eşleşir: "ip" yalnız "ip" ya da "ip'nin", "iptal" değil.
function maxExtra(len) { return len <= 2 ? 0 : len <= 4 ? 3 : Infinity; }

function tokenMatches(textTok, stems) {
  if (stems[0] === 'et') return AUX_ET.test(textTok);
  for (const s of stems) {
    if (!textTok.startsWith(s)) continue;
    const rest = textTok.slice(s.length);
    if (rest.length <= maxExtra(s.length) && !PRIVATIVE.test(rest)) return true;
  }
  return false;
}

/** Varyantı eş anlamlılarıyla çoğaltır (kelime sınırında, grup başına bir yer değiştirme). */
function expand(variant) {
  const out = new Set([variant]);
  for (const group of SYNONYMS) {
    for (const v of [...out]) {
      const from = group.find((w) => ` ${v} `.includes(` ${w} `));
      if (from) for (const to of group) out.add(` ${v} `.replace(` ${from} `, ` ${to} `).trim());
    }
  }
  return [...out];
}

const toStems = (toks) => toks.map((t, i) => stemsOf(t, i === toks.length - 1));
const JOIN_MIN = 8; // bitişik/ayrı yazım toleransı yalnız bundan uzun ifadelerde ("veri tabanı" ~ "veritabanı")

const compiled = new WeakMap();
function compile(keyPoints) {
  let c = compiled.get(keyPoints);
  if (c) return c;
  c = keyPoints.map((kp) => {
    const phrases = [];
    for (const v of (kp.match || []).map(normalize).filter(Boolean).flatMap(expand)) {
      const toks = v.split(' ');
      phrases.push({ stems: toStems(toks), split: toks.length === 1 && v.length >= JOIN_MIN });
      // Bitişik yazım: son kelime kısaysa ("test süre") ek toleransı gevşeyeceği için yapılmaz.
      const joined = toks.join('');
      if (toks.length > 1 && joined.length >= JOIN_MIN && toks.at(-1).length >= 5) phrases.push({ stems: toStems([joined]), split: false });
    }
    return phrases;
  });
  compiled.set(keyPoints, c);
  return c;
}

/** İfadenin geçtiği [ilk, son] kelime indeksi; yoksa null. */
function findPhrase(tokens, { stems: phrase, split }) {
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < phrase.length; j++) {
      if (!tokenMatches(tokens[i + j], phrase[j])) { ok = false; break; }
    }
    if (ok) return [i, i + phrase.length - 1];
  }
  // Uzun tek kelime ayrı yazılmış olabilir: "onbellek" ~ "ön bellek". İkinci parça kökten en az 4 harf
  // taşımalı; yoksa "güvenli kılar" "güvenlik" sayılır.
  if (split) {
    const [stems] = phrase;
    for (let i = 0; i + 1 < tokens.length; i++) {
      if (tokens[i].length >= 2 && stems[0].length - tokens[i].length >= 4 && tokenMatches(tokens[i] + tokens[i + 1], stems)) return [i, i + 1];
    }
  }
  return null;
}

export function gradeOf(coverage) {
  return coverage >= GRADE_GOOD ? 3 : coverage >= GRADE_WEAK ? 2 : 1;
}

// Kelimeler ve cevaptaki konumları; normalize() ile aynı ayırma kuralı.
function words(text) {
  return [...text.matchAll(/[a-z0-9çğıİöşüâîû]+/giu)]
    .map((m) => ({ t: normalize(m[0]), start: m.index, end: m.index + m[0].length }))
    .filter((w) => w.t);
}

/**
 * @param {string} answer kullanıcının cevabı
 * @param {{label: string, match: string[]}[]} keyPoints terimin anahtar kavramları
 * @returns {{words:number, short:boolean, met:number[], missed:number[], hits:Object<number,string>, raw:number, coverage:number, grade:1|2|3}}
 *   met/missed: keyPoints indeksleri; hits: karşılanan maddede cevaptaki eşleşen parça;
 *   raw: ceza öncesi %; coverage: ceza sonrası %
 */
export function scoreAnswer(answer, keyPoints) {
  const text = String(answer ?? '').normalize('NFC');
  const found = words(text);
  const tokens = found.map((w) => w.t);
  const points = Array.isArray(keyPoints) ? keyPoints : [];
  const met = [];
  const missed = [];
  const hits = {};
  compile(points).forEach((phrases, i) => {
    for (const p of phrases) {
      const at = findPhrase(tokens, p);
      if (!at) continue;
      met.push(i);
      hits[i] = text.slice(found[at[0]].start, found[at[1]].end);
      return;
    }
    missed.push(i);
  });
  const raw = points.length ? Math.round((met.length / points.length) * 100) : 0;
  const short = tokens.length < MIN_WORDS;
  const coverage = short ? Math.round((raw * tokens.length) / MIN_WORDS) : raw;
  return { words: tokens.length, short, met, missed, hits, raw, coverage, grade: gradeOf(coverage) };
}
