// Vercel Functions girişi: her api/*.js dosyası buradaki `handle`ı dışa aktarır (Web standardı Request -> Response).
// Uygulama ilk istekte bir kez kurulur ve sıcak örnekte yeniden kullanılır. Hesap kapalıyken veritabanına bağlanılmaz.
// Hesap açıkken ilk istek şemayı kendiliğinden kurar/günceller (danışma kilidiyle, tekrar güvenli; bkz. db/migrate.js).
import { readConfig } from './config.js';
import { createApp } from './app.js';
import { createPgDb } from './db/client.js';

let app = null;

function getApp() {
  if (!app) {
    const config = readConfig(process.env);
    app = createApp({ config, db: config.enabled ? createPgDb(config.databaseUrl) : null, autoMigrate: true });
  }
  return app;
}

export const handle = (request) => getApp()(request);
