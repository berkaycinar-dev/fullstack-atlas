// Migration çalıştırıcı: migrations/*.sql dosyalarını ad sırasıyla, her birini tek işlemde ve yalnız bir kez uygular.
// Uygulananlar schema_migrations tablosunda tutulur. Komut: npm run db:migrate (scripts/db-migrate.mjs).
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export function listMigrations(dir = MIGRATIONS_DIR) {
  return readdirSync(dir).filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
}

/** Uygulanan yeni migration adlarını döndürür. */
export async function runMigrations(db, { dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).map((r) => r.name));
  const applied = [];
  for (const m of listMigrations(dir)) {
    if (done.has(m.name)) continue;
    await db.tx(async (q) => {
      await q.exec(m.sql);
      await q.query('INSERT INTO schema_migrations (name) VALUES ($1)', [m.name]);
    });
    applied.push(m.name);
    log(`uygulandı: ${m.name}`);
  }
  return applied;
}
