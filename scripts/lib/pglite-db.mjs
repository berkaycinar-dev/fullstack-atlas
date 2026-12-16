// Testler için bellek içi Postgres (PGlite, WebAssembly). api/_lib/db/client.js ile aynı arayüz.
import { PGlite } from '@electric-sql/pglite';

export async function createMemoryDb() {
  const pg = new PGlite();
  await pg.waitReady;
  const wrap = (q) => ({
    query: (text, params) => q.query(text, params).then((r) => r.rows),
    exec: (text) => q.exec(text).then(() => undefined),
  });
  return {
    ...wrap(pg),
    tx: (fn) => pg.transaction((t) => fn(wrap(t))),
    end: () => pg.close(),
  };
}
