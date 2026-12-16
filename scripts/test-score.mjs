#!/usr/bin/env node
// assets/js/score.js testleri + tüm terimlerde "örnek cevap yapıştırılınca iyi çıkmalı" doğrulaması.
// Kullanım:
//   node scripts/test-score.mjs                      # birim testler + tüm kategoriler
//   node scripts/test-score.mjs web-temelleri        # yalnız verilen kategori(ler)
//   node scripts/test-score.mjs --quiet              # yalnız özet
// Çıkış kodu: test ya da terim başarısızsa 1.

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreAnswer, normalize, GRADE_GOOD, GRADE_WEAK } from '../assets/js/score.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = join(ROOT, 'content');
const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const only = args.filter((a) => !a.startsWith('--'));

// ---------- Birim testler ----------
let pass = 0;
let fail = 0;
function check(name, cond, extra = '') {
  if (cond) pass++; else { fail++; console.log(`  x ${name} ${extra}`); }
}
const kp = (label, ...match) => ({ label, match });
const CACHE = [
  kp('Önbellek', 'önbellek', 'cache', 'cache\'leme'),
  kp('TTL', 'ttl', 'geçerlilik süresi', 'time to live'),
  kp('Geçersiz kılma', 'invalidation', 'geçersiz kıl', 'invalidate'),
  kp('Hız', 'hız', 'latency', 'gecikme'),
];

// normalize
check('normalize: İ/I', normalize('IŞIK İSTANBUL') === 'isik istanbul', normalize('IŞIK İSTANBUL'));
check('normalize: noktalama', normalize('Node.js, (API)!') === 'node js api');
check('normalize: boş/null', normalize(null) === '' && normalize('   ') === '');

// ekli Türkçe kelime
let r = scoreAnswer('Sık okunan veriyi önbelleğe alırız ve gecikmeyi azaltırız bu sayede', CACHE);
check('ek: önbelleğe -> önbellek', r.met.includes(0), JSON.stringify(r));
check('ek: gecikmeyi -> gecikme', r.met.includes(3));
r = scoreAnswer('kitaplar ve önbellekler hakkında uzun bir konuşma yaptık dün akşam', [kp('K', 'kitap')]);
check('ek: kitaplar -> kitap', r.met.length === 1);
r = scoreAnswer('bu kitabı okuyup bitirdim dün akşam eve dönerken', [kp('K', 'kitap')]);
check('yumuşama: kitabı -> kitap', r.met.length === 1);
r = scoreAnswer('ÖNBELLEĞE ALINIR VE ÇOK HIZLI ÇALIŞIR BU YÜZDEN', CACHE);
check('büyük harf + ğ yumuşaması', r.met.includes(0) && r.met.includes(3), JSON.stringify(r));
r = scoreAnswer('onbellege alinir ve cok hizli calisir bu yuzden', CACHE);
check('Türkçe karaktersiz yazım', r.met.includes(0) && r.met.includes(3), JSON.stringify(r));

// eşanlamlı / İngilizce / çok kelimeli / kısaltma
r = scoreAnswer('Cache kullanınca latency düşer ve time to live süresi dolunca veri atılır', CACHE);
check('eşanlamlı: cache, latency, time to live', r.met.join() === '0,1,3', JSON.stringify(r));
r = scoreAnswer('Cache invalidation en zor problemlerden biridir derler', CACHE);
check('invalidation', r.met.includes(2));
r = scoreAnswer('iptal edilen siparişler için ipucu verdim ve ttl diye bir şey yok burada', [kp('IP', 'ip')]);
check('kısa kısaltma yanlış pozitif vermez (iptal/ipucu)', r.met.length === 0, JSON.stringify(r));
r = scoreAnswer('bu isteğin ip adresi sunucuya iletilir ve kayıt tutulur', [kp('IP', 'ip')]);
check('kısa kısaltma tam eşleşir', r.met.length === 1);
r = scoreAnswer('cache li bir yapı kurduk, geçerlilik süresi kısa tutuldu tabii ki', CACHE);
check('çok kelimeli varyant', r.met.includes(1) && r.met.includes(0), JSON.stringify(r));
r = scoreAnswer('geçerlilik bitti ama süresi belli değil böyle gidiyor ya da', CACHE);
check('çok kelimeli varyant bitişik olmalı', !r.met.includes(1));

// boş / kısa
r = scoreAnswer('', CACHE);
check('boş: 0 kapsama, zayıf', r.coverage === 0 && r.grade === 1 && r.words === 0 && r.missed.length === 4);
r = scoreAnswer('   ...  ', CACHE);
check('yalnız noktalama: zayıf', r.grade === 1 && r.words === 0);
r = scoreAnswer('cache ttl hız invalidation', CACHE);
check('kısa cevap ceza alır', r.short && r.raw === 100 && r.coverage < r.raw && r.grade < 3, JSON.stringify(r));
r = scoreAnswer('cache ttl hız invalidation ve daha fazlası şimdi', CACHE);
check('8 kelime ceza almaz', !r.short && r.coverage === 100 && r.grade === 3, JSON.stringify(r));
check('keyPoints yoksa çökmez', scoreAnswer('merhaba dünya bu bir deneme cevabı olarak yazıldı', []).coverage === 0);

// eşikler
const four = [kp('a', 'alfa'), kp('b', 'beta'), kp('c', 'gama'), kp('d', 'delta')];
const filler = 've bu yüzden çok önemli bir konudur';
check('eşik: 1/4 = %25 zayıf', scoreAnswer(`alfa ${filler}`, four).grade === 1);
check('eşik: 2/4 = %50 idare eder', scoreAnswer(`alfa beta ${filler}`, four).grade === 2);
check('eşik: 3/4 = %75 iyi', scoreAnswer(`alfa beta gama ${filler}`, four).grade === 3);
check('eşik sabitleri', GRADE_WEAK === 40 && GRADE_GOOD === 75);

// tam cevap
const full = 'Önbellek sık okunan veriyi hızlı katmanda tutar, gecikmeyi azaltır. TTL dolunca ya da invalidation ile geçersiz kılınır.';
r = scoreAnswer(full, CACHE);
check('tam cevap: %100 iyi', r.coverage === 100 && r.grade === 3 && r.missed.length === 0, JSON.stringify(r));

// cevaptaki eşleşen parça
r = scoreAnswer('Veriyi önbelleğe alıp TEKRAR okumayı önlüyoruz, gayet basit bir fikir', CACHE);
check('hits: cevaptaki özgün yazım döner', r.hits[0] === 'önbelleğe' && r.hits[1] === undefined, JSON.stringify(r.hits));
check('hits: ayrık (NFD) yazım', scoreAnswer('önbellek'.normalize('NFD'), CACHE).hits[0] === 'önbellek');

// tolerans: her satır [ad, varyant, cevap, eşleşmeli mi]
const CASES = [
  ['daralma: sakla -> saklıyor', 'sakla', 'veriyi burada saklıyor', true],
  ['daralma: yenile -> yeniliyor', 'yenile', 'ekran kendini yeniliyor', true],
  ['daralma kısa kökte yok', 'veri', 'viyor bir şey', false],
  ['et: ediyor', 'kontrol et', 'sunucu kontrol ediyor', true],
  ['et: edilmeli', 'kontrol et', 'girdi kontrol edilmeli', true],
  ['et: etmek', 'kontrol et', 'kontrol etmek gerekir', true],
  ['et: etiket tutmaz', 'kontrol et', 'kontrol etiketi ekledik', false],
  ['et: edebiyat tutmaz', 'kontrol et', 'kontrol edebiyatı', false],
  ['ünlü düşmesi: metin -> metni', 'metin', 'metni okur', true],
  ['bitişik: veri tabanı -> veritabanı', 'veri tabanı', 'veritabanına yazar', true],
  ['ayrı: önbellek -> ön bellek', 'önbellek', 'ön belleğe alır', true],
  ['ayrı: kısa varyant birleşmez', 'nesne', 'nes ne oldu', false],
  ['eş anlamlı: sunucu -> server', 'sunucu', 'server tarafında çalışır', true],
  ['eş anlamlı: latency -> gecikme', 'latency', 'gecikmeyi düşürür', true],
  ['eş anlamlı ifade içinde', 'istemci state', 'client state tutulur', true],
  ['eş anlamlı: database -> veri tabanı', 'database', 'veri tabanında durur', true],
  ['olumsuz: durumsuz tutmaz', 'durum', 'protokol durumsuz çalışır', false],
  ['olumsuz: stateless tutmaz', 'state', 'stateless bir yapı', false],
  ['olumsuz: güvensiz tutmaz', 'güven', 'güvensiz bir kanal', false],
  ['olumsuz hâl varyantsa tutar', 'sunucusuz', 'sunucusuz mimari', true],
  ['büyük İ ile başlayan kelime', 'istemci', 'İstemci bunu yapar', true],
  ['ayrı: ek yeni kelime sayılmaz', 'güvenlik', 'güvenli kılar', false],
  ['ayrı: dondurma külahı', 'dondurmak', 'dondurma külahı', false],
  ['daralma: olumsuz -miyor tutmaz', 'eşleşme', 'hiçbir kural eşleşmiyor', false],
  ['bitişik: kısa son kelime gevşemez', 'test süre', 'test sürecinde', false],
  ['çoğul hâlâ tutar', 'durum', 'durumlar değişir', true],
];
for (const [name, variant, answer, expected] of CASES) {
  const got = scoreAnswer(answer, [kp('x', variant)]).met.length === 1;
  check(name, got === expected, `(beklenen ${expected}: "${variant}" / "${answer}")`);
}

console.log(`Birim testler: ${pass} geçti, ${fail} kaldı.`);

// ---------- Tüm terimlerde örnek cevap kontrolü ----------
const files = readdirSync(CONTENT)
  .filter((f) => f.endsWith('.json') && !['catalog.json', 'paths.json', 'projects.json'].includes(f) && !f.startsWith('_'))
  .filter((f) => !only.length || only.includes(f.replace(/\.json$/, '')))
  .sort();

let total = 0;
let good = 0;
let missingKp = 0;
const bad = [];
for (const f of files) {
  const data = JSON.parse(readFileSync(join(CONTENT, f), 'utf8'));
  let catGood = 0;
  for (const t of data.terms) {
    total++;
    if (!Array.isArray(t.keyPoints) || !t.keyPoints.length) { missingKp++; bad.push(`${data.category}/${t.id}: keyPoints yok`); continue; }
    const s = scoreAnswer(t.interview, t.keyPoints);
    if (s.grade === 3) { good++; catGood++; } else {
      const miss = s.missed.map((i) => t.keyPoints[i].label).join(', ');
      bad.push(`${data.category}/${t.id}: kapsama %${s.coverage}, ${s.met.length}/${t.keyPoints.length}; eksik: ${miss}`);
    }
  }
  if (!quiet) console.log(`  ${f.replace(/\.json$/, '').padEnd(24)} ${catGood}/${data.terms.length} iyi`);
}
console.log(`Örnek cevap "iyi" çıkan terim: ${good} / ${total}` + (missingKp ? ` (keyPoints eksik: ${missingKp})` : ''));
if (!quiet) for (const b of bad) console.log(`   ! ${b}`);
process.exit(fail || good !== total ? 1 : 0);
