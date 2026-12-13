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

function stemsOf(tok, last) {
  const out = [tok];
  const end = tok[tok.length - 1];
  if (last && tok.length >= 5 && SOFT[end]) out.push(tok.slice(0, -1) + SOFT[end]);
  return out;
}

// Kısa varyantlar (kısaltmalar) sıkı eşleşir: "ip" yalnız "ip" ya da "ip'nin", "iptal" değil.
function maxExtra(len) { return len <= 2 ? 0 : len <= 4 ? 3 : Infinity; }

function tokenMatches(textTok, stems) {
  for (const s of stems) {
    if (textTok.startsWith(s) && textTok.length - s.length <= maxExtra(s.length)) return true;
  }
  return false;
}

const compiled = new WeakMap();
function compile(keyPoints) {
  let c = compiled.get(keyPoints);
  if (c) return c;
  c = keyPoints.map((kp) => (kp.match || [])
    .map((v) => tokenize(v))
    .filter((toks) => toks.length)
    .map((toks) => toks.map((t, i) => stemsOf(t, i === toks.length - 1))));
  compiled.set(keyPoints, c);
  return c;
}

function hasPhrase(tokens, phrase) {
  for (let i = 0; i + phrase.length <= tokens.length; i++) {
    let ok = true;
    for (let j = 0; j < phrase.length; j++) {
      if (!tokenMatches(tokens[i + j], phrase[j])) { ok = false; break; }
    }
    if (ok) return true;
  }
  return false;
}

export function gradeOf(coverage) {
  return coverage >= GRADE_GOOD ? 3 : coverage >= GRADE_WEAK ? 2 : 1;
}

/**
 * @param {string} answer kullanıcının cevabı
 * @param {{label: string, match: string[]}[]} keyPoints terimin anahtar kavramları
 * @returns {{words:number, short:boolean, met:number[], missed:number[], raw:number, coverage:number, grade:1|2|3}}
 *   met/missed: keyPoints indeksleri; raw: ceza öncesi %; coverage: ceza sonrası %
 */
export function scoreAnswer(answer, keyPoints) {
  const tokens = tokenize(answer);
  const points = Array.isArray(keyPoints) ? keyPoints : [];
  const phrases = compile(points);
  const met = [];
  const missed = [];
  phrases.forEach((variants, i) => (variants.some((p) => hasPhrase(tokens, p)) ? met : missed).push(i));
  const raw = points.length ? Math.round((met.length / points.length) * 100) : 0;
  const short = tokens.length < MIN_WORDS;
  const coverage = short ? Math.round((raw * tokens.length) / MIN_WORDS) : raw;
  return { words: tokens.length, short, met, missed, raw, coverage, grade: gradeOf(coverage) };
}
