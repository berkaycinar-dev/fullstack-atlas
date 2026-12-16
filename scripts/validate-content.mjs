#!/usr/bin/env node
// İçerik doğrulayıcı (bağımlılıksız). content/SCHEMA.md kurallarını denetler.
// Kullanım:
//   node scripts/validate-content.mjs                 # content/ içindeki tüm kategori dosyaları
//   node scripts/validate-content.mjs content/dns.json # yalnızca verilen dosyalar
//   node scripts/validate-content.mjs --quiet          # yalnızca özet satırları
// Çıkış kodu: hata varsa 1, yalnızca uyarı varsa 0.

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = join(ROOT, 'content');
const args = process.argv.slice(2);
const quiet = args.includes('--quiet');
const fileArgs = args.filter((a) => !a.startsWith('--'));

const catalog = JSON.parse(readFileSync(join(CONTENT, 'catalog.json'), 'utf8'));
const catOf = new Map(); // terim id -> kategori id
const catTerms = new Map(); // kategori id -> terim id listesi
for (const c of catalog.categories) {
  catTerms.set(c.id, c.terms.map((t) => t.id));
  for (const t of c.terms) catOf.set(t.id, c.id);
}

const files = fileArgs.length
  ? fileArgs.map((f) => resolve(f))
  : readdirSync(CONTENT)
      .filter((f) => f.endsWith('.json') && f !== 'catalog.json' && f !== 'paths.json' && f !== 'projects.json' && !f.startsWith('_'))
      .sort()
      .map((f) => join(CONTENT, f));

const LEVELS = ['temel', 'orta', 'ileri'];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isStrArr = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

let totalErr = 0;
let totalWarn = 0;
let totalTerms = 0;

function checkText(t, field, value, warn) {
  if (typeof value !== 'string') return;
  if (EMOJI.test(value)) warn(`${t}.${field}: emoji var`);
  if (/^#{1,6} /m.test(value)) warn(`${t}.${field}: Markdown başlığı (#) kullanılmamalı`);
  // HTML her zaman düz metin gösterilir; backtick dışındaki etiketler `kod` olarak yazılırsa daha okunur.
  const tag = value.replace(/`[^`]*`/g, '').match(/<\/?(?:div|span|p|a|script|img|br|button|input|form|label|style|iframe|ul|li|h[1-6]|html|head|body|meta|link|nav|main|section|header|footer)\b[^>]*>/i);
  if (tag) warn(`${t}.${field}: backtick dışında HTML etiketi (${tag[0]}); \`kod\` içine almak önerilir`);
}

function validateTerm(term, i, fileCat, seen, err, warn) {
  const tag = term && isStr(term.id) ? term.id : `#${i}`;
  if (!term || typeof term !== 'object' || Array.isArray(term)) return err(`${tag}: terim nesne değil`);

  // id
  if (!isStr(term.id)) err(`${tag}: id eksik`);
  else {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(term.id)) err(`${tag}: id kebab-case değil`);
    if (!catOf.has(term.id)) err(`${tag}: id katalogda yok`);
    else if (fileCat && catOf.get(term.id) !== fileCat) err(`${tag}: katalogda "${catOf.get(term.id)}" kategorisinde, bu dosyada değil`);
    if (seen.has(term.id)) err(`${tag}: aynı id iki kez`);
    seen.add(term.id);
  }
  if (!isStr(term.term)) err(`${tag}: term eksik`);
  if (!isStrArr(term.aka)) err(`${tag}: aka string dizisi olmalı (yoksa [])`);
  if (!LEVELS.includes(term.level)) err(`${tag}: level "temel" | "orta" | "ileri" olmalı`);

  if (!isStr(term.card)) err(`${tag}: card eksik`);
  else if ([...term.card].length > 220) err(`${tag}: card ${[...term.card].length} karakter (en fazla 220)`);

  if (!isStr(term.analogy)) err(`${tag}: analogy eksik`);
  if (!isStr(term.explain)) err(`${tag}: explain eksik`);
  else {
    const paras = term.explain.split(/\n{2,}/).filter((p) => p.trim()).length;
    if (paras < 2 || paras > 4) warn(`${tag}: explain ${paras} paragraf (2-4 bekleniyor)`);
  }

  if (!isStrArr(term.technical) || !term.technical.length) err(`${tag}: technical string dizisi olmalı`);
  else if (term.technical.length < 5 || term.technical.length > 9) warn(`${tag}: technical ${term.technical.length} madde (5-9 bekleniyor)`);

  if (term.example === undefined) err(`${tag}: example alanı yok (yoksa null)`);
  else if (term.example !== null) {
    const ex = term.example;
    if (typeof ex !== 'object' || Array.isArray(ex)) err(`${tag}: example nesne ya da null olmalı`);
    else {
      if (!isStr(ex.lang)) err(`${tag}: example.lang eksik`);
      if (!isStr(ex.code)) err(`${tag}: example.code eksik`);
      else {
        const lines = ex.code.replace(/\n+$/, '').split('\n').length;
        if (lines > 25) err(`${tag}: example.code ${lines} satır (en fazla 25)`);
        if (/\t/.test(ex.code)) warn(`${tag}: example.code içinde tab karakteri var`);
      }
      if (!isStr(ex.note)) err(`${tag}: example.note eksik`);
    }
  }

  if (!isStr(term.interview)) err(`${tag}: interview eksik`);
  else {
    const sentences = term.interview.split(/[.!?](\s|$)/).filter((s) => s && s.trim().length > 3).length;
    if (sentences < 3 || sentences > 9) warn(`${tag}: interview yaklaşık ${sentences} cümle (4-7 bekleniyor)`);
  }

  if (!Array.isArray(term.keyPoints)) err(`${tag}: keyPoints dizi olmalı (4-6 madde)`);
  else {
    if (term.keyPoints.length < 4 || term.keyPoints.length > 6) err(`${tag}: keyPoints ${term.keyPoints.length} madde (4-6 olmalı)`);
    term.keyPoints.forEach((k, j) => {
      const at = `${tag}: keyPoints[${j}]`;
      if (!k || typeof k !== 'object' || Array.isArray(k)) return err(`${at} nesne değil`);
      if (!isStr(k.label)) err(`${at}.label boş`);
      if (!Array.isArray(k.match) || !k.match.length) return err(`${at}.match boş olmayan dizi olmalı`);
      if (k.match.some((m) => !isStr(m) || !/[\p{L}\p{N}]/u.test(m))) err(`${at}.match içinde boş ya da harfsiz varyant var`);
      else if (new Set(k.match.map((m) => m.trim().toLocaleLowerCase('tr-TR'))).size !== k.match.length) warn(`${at}.match içinde tekrar var`);
      checkText(tag, `keyPoints[${j}]`, `${k.label} ${k.match.join(' ')}`, warn);
    });
  }

  if (!Array.isArray(term.questions)) err(`${tag}: questions dizi olmalı`);
  else {
    if (term.questions.length < 2 || term.questions.length > 3) warn(`${tag}: ${term.questions.length} soru (2-3 bekleniyor)`);
    term.questions.forEach((q, k) => {
      if (!q || !isStr(q.q) || !isStr(q.a)) err(`${tag}: questions[${k}] { q, a } string olmalı`);
    });
  }

  if (term.quiz === undefined) warn(`${tag}: quiz alanı yok (test modu yedek soru üretir)`);
  else if (!Array.isArray(term.quiz)) err(`${tag}: quiz dizi olmalı`);
  else {
    if (term.quiz.length !== 3) warn(`${tag}: ${term.quiz.length} quiz sorusu (3 bekleniyor)`);
    term.quiz.forEach((q, k) => {
      const at = `${tag}: quiz[${k}]`;
      if (!q || typeof q !== 'object' || Array.isArray(q)) return err(`${at} nesne değil`);
      if (!isStr(q.q)) err(`${at}.q string olmalı`);
      if (!Array.isArray(q.options) || q.options.length !== 4 || !q.options.every(isStr)) err(`${at}.options 4 boş olmayan string olmalı`);
      else {
        if (new Set(q.options.map((o) => o.trim())).size !== 4) err(`${at}.options benzersiz olmalı`);
        if (q.options.some((o) => /^\s*(hepsi|hiçbiri|yukarıdakilerin)/i.test(o))) warn(`${at}: "hepsi/hiçbiri" şıkkı olmamalı`);
        checkText(tag, `quiz[${k}]`, q.options.join(' '), warn);
      }
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) err(`${at}.answer 0-3 arası tam sayı olmalı`);
      if (!isStr(q.why)) err(`${at}.why string olmalı`);
      checkText(tag, `quiz[${k}].q`, q.q, warn);
    });
  }

  if (!isStrArr(term.related)) err(`${tag}: related string dizisi olmalı`);
  else {
    if (term.related.length < 2 || term.related.length > 5) warn(`${tag}: related ${term.related.length} tane (2-5 bekleniyor)`);
    for (const r of term.related) {
      if (!catOf.has(r)) err(`${tag}: related "${r}" katalogda yok`);
      if (r === term.id) err(`${tag}: related kendini içeriyor`);
    }
    if (new Set(term.related).size !== term.related.length) warn(`${tag}: related içinde tekrar var`);
  }

  // sources + reviewed isteğe bağlı ama birlikte: reviewed "kaynak linkleri doğrulandı" tarihidir.
  if (term.sources !== undefined || term.reviewed !== undefined) {
    if (!Array.isArray(term.sources) || !term.sources.length) err(`${tag}: sources boş olmayan dizi olmalı (kaynak yoksa sources ve reviewed hiç yazılmaz)`);
    else {
      const urls = new Set();
      term.sources.forEach((s, k) => {
        const at = `${tag}: sources[${k}]`;
        if (!s || typeof s !== 'object' || Array.isArray(s)) return err(`${at} nesne değil`);
        if (!isStr(s.title)) err(`${at}.title boş`);
        let url = null;
        try { url = new URL(s.url); } catch { /* aşağıda raporlanır */ }
        if (!isStr(s.url) || !url || url.protocol !== 'https:') err(`${at}.url geçerli bir https adresi olmalı`);
        else if (urls.has(s.url)) err(`${at}.url tekrar ediyor`);
        else urls.add(s.url);
        const extraKeys = Object.keys(s).filter((x) => x !== 'title' && x !== 'url');
        if (extraKeys.length) warn(`${at}: bilinmeyen alan: ${extraKeys.join(', ')}`);
      });
    }
    const d = term.reviewed;
    const valid = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
    if (!valid) err(`${tag}: reviewed "YYYY-MM-DD" biçiminde geçerli bir tarih olmalı`);
  }

  for (const f of ['card', 'analogy', 'explain', 'interview']) checkText(tag, f, term[f], warn);
  if (Array.isArray(term.technical)) term.technical.forEach((x, k) => checkText(tag, `technical[${k}]`, x, warn));

  const known = new Set(['id', 'term', 'aka', 'level', 'card', 'analogy', 'explain', 'technical', 'example', 'interview', 'keyPoints', 'questions', 'quiz', 'related', 'sources', 'reviewed']);
  const extra = Object.keys(term).filter((k) => !known.has(k));
  if (extra.length) warn(`${tag}: şemada olmayan alan: ${extra.join(', ')}`);
}

for (const file of files) {
  const name = basename(file);
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);
  let count = 0;

  if (!existsSync(file)) {
    err('dosya bulunamadı');
  } else {
    let data;
    try {
      data = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''));
    } catch (e) {
      err(`geçersiz JSON: ${e.message}`);
    }
    if (data !== undefined) {
      const expected = name.replace(/\.json$/, '');
      const isSample = expected.startsWith('_');
      if (!data || typeof data !== 'object' || Array.isArray(data)) err('kök bir nesne olmalı');
      else {
        if (!isSample) {
          if (data.category !== expected) err(`category "${data.category}" dosya adıyla ("${expected}") aynı olmalı`);
          if (!catTerms.has(expected)) err(`"${expected}" katalogda bir kategori değil`);
        }
        if (!isStr(data.title)) err('title eksik');
        if (!Array.isArray(data.terms)) err('terms dizi olmalı');
        else {
          const seen = new Set();
          data.terms.forEach((t, i) => validateTerm(t, i, isSample ? null : expected, seen, err, warn));
          count = data.terms.length;
          if (!isSample && catTerms.has(expected)) {
            const want = catTerms.get(expected);
            const missing = want.filter((id) => !seen.has(id));
            if (missing.length) warn(`eksik terim (${missing.length}/${want.length}): ${missing.join(', ')}`);
            const order = data.terms.map((t) => t && t.id).filter((id) => want.includes(id));
            const expectedOrder = want.filter((id) => seen.has(id));
            if (order.join() !== expectedOrder.join()) warn('terim sırası katalogdan farklı (uygulama katalog sırasını kullanır)');
          }
        }
      }
    }
  }

  totalErr += errors.length;
  totalWarn += warnings.length;
  totalTerms += count;
  const status = errors.length ? 'HATA ' : warnings.length ? 'UYARI' : 'TAMAM';
  console.log(`${status} ${name.padEnd(28)} ${String(count).padStart(3)} terim  ${errors.length} hata, ${warnings.length} uyarı`);
  if (!quiet) {
    for (const m of errors) console.log(`   x ${m}`);
    for (const m of warnings) console.log(`   ! ${m}`);
  }
}

if (!fileArgs.length) {
  const present = new Set(files.map((f) => basename(f, '.json')));
  const absent = catalog.categories.map((c) => c.id).filter((id) => !present.has(id));
  if (absent.length) console.log(`Eksik kategori dosyası (${absent.length}): ${absent.join(', ')}`);
}
console.log(`\n${files.length} dosya, ${totalTerms} terim, ${totalErr} hata, ${totalWarn} uyarı.`);
process.exit(totalErr ? 1 : 0);
