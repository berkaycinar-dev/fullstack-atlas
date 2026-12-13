#!/usr/bin/env node
// Öğrenme rotası doğrulayıcı (bağımlılıksız): content/paths.json içindeki
// terim id'lerinin katalogda var olduğunu ve rota yapısını denetler.
// Kullanım: node scripts/validate-paths.mjs
// Çıkış kodu: hata varsa 1.

import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONTENT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'content');
const catalog = JSON.parse(readFileSync(join(CONTENT, 'catalog.json'), 'utf8'));
const data = JSON.parse(readFileSync(join(CONTENT, 'paths.json'), 'utf8'));

const termIds = new Set();
const catIds = new Set();
for (const c of catalog.categories) {
  catIds.add(c.id);
  for (const t of c.terms) termIds.add(t.id);
}

const errors = [];
const warnings = [];
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const pathIds = new Set();

if (!Array.isArray(data.paths) || !data.paths.length) errors.push('paths dizisi yok ya da boş');

for (const p of data.paths || []) {
  const tag = isStr(p.id) ? p.id : '(id yok)';
  if (!isStr(p.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id)) errors.push(`${tag}: id kebab-case değil`);
  if (pathIds.has(p.id)) errors.push(`${tag}: yinelenen rota id`);
  pathIds.add(p.id);
  if (!isStr(p.title)) errors.push(`${tag}: title eksik`);
  if (!isStr(p.desc)) errors.push(`${tag}: desc eksik`);
  if (!catIds.has(p.category)) errors.push(`${tag}: category katalogda yok (${p.category})`);
  if (!Array.isArray(p.steps)) { errors.push(`${tag}: steps dizi değil`); continue; }
  if (p.steps.length < 15 || p.steps.length > 30) warnings.push(`${tag}: ${p.steps.length} adım (hedef 15-30)`);
  const seen = new Set();
  p.steps.forEach((s, i) => {
    if (!s || !isStr(s.id)) return errors.push(`${tag}[${i}]: id eksik`);
    if (!termIds.has(s.id)) errors.push(`${tag}[${i}]: katalogda olmayan terim id: ${s.id}`);
    if (seen.has(s.id)) errors.push(`${tag}[${i}]: rotada yinelenen terim: ${s.id}`);
    seen.add(s.id);
    if (s.note !== undefined && !isStr(s.note)) errors.push(`${tag}[${i}]: note boş ya da metin değil`);
  });
  console.log(`${p.id.padEnd(22)} ${String(p.steps.length).padStart(3)} adım, ${p.steps.filter((s) => s.note).length} not`);
}

for (const m of errors) console.log(`x ${m}`);
for (const m of warnings) console.log(`! ${m}`);
console.log(`\n${(data.paths || []).length} rota, ${errors.length} hata, ${warnings.length} uyarı.`);
process.exit(errors.length ? 1 : 0);
