// Veritabanı şemasını kurar/günceller: api/_lib/db/migrations/*.sql (yalnız henüz uygulanmamış olanlar).
// Kullanım: DATABASE_URL="postgres://…" npm run db:migrate
//           (PowerShell: $env:DATABASE_URL="postgres://…"; npm run db:migrate)
import { createPgDb } from '../api/_lib/db/client.js';
import { runMigrations } from '../api/_lib/db/migrate.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('HATA: DATABASE_URL tanımlı değil. Neon panelindeki bağlantı adresini ortam değişkeni olarak ver.');
  process.exit(1);
}

const db = createPgDb(url);
try {
  const applied = await runMigrations(db, { log: (m) => console.log(m) });
  console.log(applied.length ? `${applied.length} migration uygulandı.` : 'Şema güncel; uygulanacak migration yok.');
} catch (err) {
  console.error('HATA:', err.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
