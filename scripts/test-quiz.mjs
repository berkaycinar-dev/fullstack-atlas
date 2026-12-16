#!/usr/bin/env node
// Test modunda soru sayısı ve zorluk seçimi. Kullanım: node scripts/test-quiz.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRound, byLevel, COUNTS, LEVELS } from '../assets/js/quiz.js';

const CONTENT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'content');
const terms = readdirSync(CONTENT)
  .filter((f) => f.endsWith('.json') && !['catalog.json', 'paths.json', 'projects.json'].includes(f) && !f.startsWith('_'))
  .flatMap((f) => { const d = JSON.parse(readFileSync(join(CONTENT, f), 'utf8')); return d.terms.map((t) => ({ ...t, category: d.category })); });

let pass = 0;
let fail = 0;
const check = (name, cond) => { if (cond) pass++; else { fail++; console.log(`  x ${name}`); } };

check('seçenekler', COUNTS.join() === '5,10,15,20' && LEVELS.map(([v]) => v).join() === 'tumu,temel,orta,ileri');
for (const [level] of LEVELS) {
  const pool = byLevel(terms, level);
  for (const n of COUNTS) {
    const round = makeRound(pool, n, terms);
    check(`${level}/${n}: sayı`, round.length === Math.min(n, pool.length));
    check(`${level}/${n}: zorluk`, level === 'tumu' || round.every((q) => q.term.level === level));
    check(`${level}/${n}: tekrarsız`, new Set(round.map((q) => q.term.id)).size === round.length);
  }
}
check('küçük havuz: olduğu kadar soru', makeRound(terms.slice(0, 3), 20, terms).length === 3);
check('boş havuz', makeRound([], 10, terms).length === 0);
// Yedek soru (quiz'i olmayan terim): yanlış şıklar zorluk süzgecine takılmadan tüm konudan gelir.
const bare = { id: 'a', category: 'k', level: 'ileri', card: 'A tanımı' };
const others = ['b', 'c', 'd'].map((id) => ({ id, category: 'k', level: 'temel', card: `${id} tanımı`, term: id }));
const [q] = makeRound([bare], 5, [bare, ...others]);
check('yedek soru 4 şıklı', q?.options.length === 4);

console.log(`Test seçimi: ${pass} geçti, ${fail} kaldı.`);
process.exit(fail ? 1 : 0);
