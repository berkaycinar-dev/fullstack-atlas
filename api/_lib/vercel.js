// Vercel Functions girişi: her api/*.js dosyası buradaki `handle`ı dışa aktarır (Web standardı Request -> Response).
// Uygulama ilk istekte bir kez kurulur ve sıcak örnekte yeniden kullanılır. Hesap kapalıyken veritabanına bağlanılmaz.
import { readConfig } from './config.js';
import { createApp } from './app.js';
import { createPgDb } from './db/client.js';

let app = null;

function getApp() {
  if (!app) {
    const config = readConfig(process.env);
    app = createApp({ config, db: config.enabled ? createPgDb(config.databaseUrl) : null });
  }
  return app;
}

export const handle = (request) => getApp()(request);
