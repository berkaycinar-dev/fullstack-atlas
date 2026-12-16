// Postgres bağlantısı (node-postgres). Diğer katmanlar yalnız bu arayüzü görür:
//   query(sql, params) -> satırlar, exec(sql) -> çok deyimli SQL, tx(fn) -> fn({ query, exec }) tek işlemde.
// Testlerde aynı arayüzü bellek içi Postgres (PGlite) sağlar: scripts/lib/pglite-db.mjs.
import pg from 'pg';

export function createPgDb(connectionString) {
  // Sunucusuz ortamda bir örnek birkaç bağlantıdan fazlasını tutmaz; Neon'un havuzlu (-pooler) adresi önerilir.
  const pool = new pg.Pool({ connectionString, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000 });
  pool.on('error', () => { /* boştaki bağlantı koptu: havuz yenisini açar */ });
  return {
    query: (text, params) => pool.query(text, params).then((r) => r.rows),
    exec: (text) => pool.query(text).then(() => undefined),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn({
          query: (text, params) => client.query(text, params).then((r) => r.rows),
          exec: (text) => client.query(text).then(() => undefined),
        });
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => null);
        throw err;
      } finally {
        client.release();
      }
    },
    end: () => pool.end(),
  };
}
