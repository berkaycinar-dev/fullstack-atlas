#!/usr/bin/env node
// Her mini projenin örnek çözümünü kendi kabul testiyle çalıştırır. Kullanım: node scripts/test-projects.mjs
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const content = fileURLToPath(new URL('../content/', import.meta.url));
const { projects } = JSON.parse(readFileSync(join(content, 'projects.json'), 'utf8'));
let failed = 0;

for (const p of projects) {
  const res = spawnSync(process.execPath, ['--test', 'test.mjs'], { cwd: join(content, 'projects', p.id), encoding: 'utf8', timeout: 120000 });
  if (res.status === 0) console.log(`ok   ${p.id}`);
  else {
    failed++;
    console.log(`FAIL ${p.id}\n${res.stdout}${res.stderr}`);
  }
}

console.log(`\n${projects.length - failed}/${projects.length} örnek çözüm kabul testlerini geçti.`);
process.exit(failed ? 1 : 0);
