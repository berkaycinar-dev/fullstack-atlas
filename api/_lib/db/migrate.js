// Migration çalıştırıcı: migrations/*.sql dosyalarını ad sırasıyla, her birini tek işlemde ve yalnız bir kez uygular.
// Uygulananlar schema_migrations tablosunda tutulur. İki yerden çalışır:
//   - npm run db:migrate (scripts/db-migrate.mjs): elle, isteğe bağlı.
//   - ensureSchema: API'nin ilk isteğinde kendiliğinden (api/_lib/app.js). Sıcak örnek sonraki isteklerde atlar.
// Aynı anda başlayan birkaç sunucusuz örnek ya da elle çalıştırma çakışmasın diye her işlem önce işlem düzeyinde
// danışma kilidi (pg_advisory_xact_lock) alır ve kilidin içinde "uygulandı mı" diye yeniden bakar. İşlem düzeyindeki
// kilit, Neon'un havuzlu (PgBouncer, transaction modu) adresinde de çalışır; işlem bitince kendiliğinden bırakılır.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));
// Uygulamaya özgü sabit kilit numarası (pg_advisory_xact_lock(bigint)).
export const MIGRATION_LOCK_ID = 727301;

export function listMigrations(dir = MIGRATIONS_DIR) {
  return readdirSync(dir).filter((f) => /^\d{3}_[a-z0-9_]+\.sql$/.test(f)).sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
}

const lock = (q) => q.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);

/** Uygulanmış migration adları; tablo henüz yoksa null. */
async function appliedNames(db) {
  try {
    return new Set((await db.query('SELECT name FROM schema_migrations')).map((r) => r.name));
  } catch (err) {
    if (err && err.code === '42P01') return null; // undefined_table
    throw err;
  }
}

/** Uygulanan yeni migration adlarını döndürür. Tekrar ve eşzamanlı çalıştırmak güvenlidir. */
export async function runMigrations(db, { dir = MIGRATIONS_DIR, log = () => {} } = {}) {
  const all = listMigrations(dir);
  let done = await appliedNames(db);
  // Hızlı yol: hepsi uygulanmışsa kilit alınmaz (her soğuk başlangıçta tek sorgu).
  if (done && all.every((m) => done.has(m.name))) return [];
  if (!done) {
    // Eşzamanlı "CREATE TABLE IF NOT EXISTS" Postgres'te çakışabilir: tablo da kilit altında kurulur.
    await db.tx(async (q) => {
      await lock(q);
      await q.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    });
    done = await appliedNames(db);
  }
  const applied = [];
  for (const m of all) {
    if (done.has(m.name)) continue;
    const ran = await db.tx(async (q) => {
      await lock(q);
      // Kilidi beklerken başka bir örnek uygulamış olabilir.
      if ((await q.query('SELECT 1 FROM schema_migrations WHERE name = $1', [m.name])).length) return false;
      await q.exec(m.sql);
      await q.query('INSERT INTO schema_migrations (name) VALUES ($1)', [m.name]);
      return true;
    });
    if (ran) { applied.push(m.name); log(`uygulandı: ${m.name}`); }
  }
  return applied;
}

/**
 * Örnek başına bir kez şemayı günceller. Başarıda sonraki çağrılar beklemeden döner;
 * hata olursa hatırlanmaz (sonraki istek yeniden dener).
 */
export function createSchemaGate(db, { log = console } = {}) {
  let ready = null;
  return function ensureSchema() {
    if (!ready) {
      ready = runMigrations(db, { log: (m) => log.info ? log.info(`migration ${m}`) : null }).then(() => true, (err) => {
        ready = null;
        throw err;
      });
    }
    return ready;
  };
}
