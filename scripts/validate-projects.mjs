#!/usr/bin/env node
// Mini proje doğrulayıcı (bağımlılıksız): content/projects.json yapısı, rota ve terim bağları, örnek dosyalar.
// Kullanım: node scripts/validate-projects.mjs
// Çıkış kodu: hata varsa 1.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONTENT = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'content');
const read = (f) => JSON.parse(readFileSync(join(CONTENT, f), 'utf8'));
const paths = new Map(read('paths.json').paths.map((p) => [p.id, p]));
const { projects } = read('projects.json');

const errors = [];
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isKebab = (v) => isStr(v) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(v);
const ids = new Set();

if (!Array.isArray(projects) || !projects.length) errors.push('projects dizisi yok ya da boş');

for (const p of projects || []) {
  const tag = p.id || '(id yok)';
  if (!isKebab(p.id)) errors.push(`${tag}: id kebab-case değil`);
  if (ids.has(p.id)) errors.push(`${tag}: yinelenen proje id`);
  ids.add(p.id);
  for (const k of ['title', 'summary', 'goal', 'run', 'notes']) if (!isStr(p[k])) errors.push(`${tag}: ${k} eksik`);
  if (!['temel', 'orta', 'ileri'].includes(p.level)) errors.push(`${tag}: level geçersiz`);

  const route = paths.get(p.path);
  if (!route) errors.push(`${tag}: path rotalarda yok (${p.path})`);
  const steps = new Set((route?.steps || []).map((s) => s.id));
  if (!p.prereq?.length) errors.push(`${tag}: prereq boş`);
  for (const id of p.prereq || []) if (!steps.has(id)) errors.push(`${tag}: prereq rotada yok: ${id}`);

  const stageIds = new Set();
  if (!p.stages?.length) errors.push(`${tag}: stages boş`);
  for (const s of p.stages || []) {
    if (!isKebab(s.id) || !isStr(s.title) || !isStr(s.text)) errors.push(`${tag}: aşama alanı eksik (${s.id})`);
    if (stageIds.has(s.id)) errors.push(`${tag}: yinelenen aşama id: ${s.id}`);
    stageIds.add(s.id);
  }
  if (!p.checks?.length || !p.checks.every(isStr)) errors.push(`${tag}: checks boş`);

  const names = new Set();
  for (const f of p.files || []) {
    if (!/^[\w-]+\.[a-z]+$/.test(f.name)) errors.push(`${tag}: dosya adı geçersiz: ${f.name}`);
    if (!['test', 'solution'].includes(f.role) || !isStr(f.lang)) errors.push(`${tag}/${f.name}: role ya da lang geçersiz`);
    if (!existsSync(join(CONTENT, 'projects', p.id, f.name))) errors.push(`${tag}: dosya yok: ${f.name}`);
    names.add(f.name);
  }
  if (!names.has('test.mjs')) errors.push(`${tag}: test.mjs listede yok`);
  const dir = join(CONTENT, 'projects', p.id);
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (!names.has(f)) errors.push(`${tag}: listede olmayan dosya: ${f}`);
  console.log(`${String(p.id).padEnd(22)} ${p.stages?.length} aşama, ${p.files?.length} dosya`);
}

for (const m of errors) console.log(`x ${m}`);
console.log(`\n${(projects || []).length} proje, ${errors.length} hata.`);
process.exit(errors.length ? 1 : 0);
