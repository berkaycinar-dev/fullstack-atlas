// Uygulama: katmanları birleştirir (routes → services → db) ve isteği yönlendirir.
// createApp bağımlılıkları dışarıdan alır: testte bellek içi Postgres ve sahte OAuth sağlayıcısı verilir.
import { json, errorResponse } from './http.js';
import { createProviders } from './providers.js';
import { createSessionService } from './services/session.js';
import { createAuthService } from './services/auth.js';
import { createSyncService } from './services/sync.js';
import { createAccountService } from './services/account.js';
import { createRateLimiter, DEFAULT_LIMITS } from './services/ratelimit.js';
import { createSchemaGate } from './db/migrate.js';
import { meRoutes } from './routes/me.js';
import { authRoutes } from './routes/auth.js';
import { syncRoutes } from './routes/sync.js';
import { accountRoutes } from './routes/account.js';

const compile = (pattern) => new RegExp(`^${pattern.replace(/:([a-z]+)/g, '(?<$1>[^/]+)')}$`);

/**
 * config: readConfig çıktısı. db: { query, exec, tx } (hesap kapalıyken gerekmez).
 * providerOverrides / fetchImpl: testte sağlayıcı uç noktaları. now: saat (Date döndürür).
 * limits: hız sınırları (varsayılan DEFAULT_LIMITS; testte küçültülür). autoMigrate: ilk istekte şemayı kur/güncelle.
 */
export function createApp({ config, db = null, providerOverrides = {}, fetchImpl = globalThis.fetch, now = () => new Date(), log = console, limits = DEFAULT_LIMITS, autoMigrate = false }) {
  if (!config.enabled) {
    // Ortam değişkenleri tanımlı değil: yalnız /api/me yanıt verir ve arayüz giriş bölümünü gizler.
    return async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === '/api/me' && request.method === 'GET') return json({ enabled: false });
      return json({ error: 'disabled', message: 'Hesap özelliği bu sunucuda kapalı.' }, { status: 404 });
    };
  }

  const ctx = { config, db, now };
  ctx.providers = createProviders(config, { overrides: providerOverrides, fetchImpl });
  ctx.sessions = createSessionService(ctx);
  ctx.auth = createAuthService(ctx);
  ctx.sync = createSyncService(ctx);
  ctx.account = createAccountService(ctx);
  ctx.limits = createRateLimiter({ db, now, limits });
  // Şema ilk istekte, örnek başına bir kez denetlenir; elle "npm run db:migrate" gerekmez.
  const ensureSchema = autoMigrate ? createSchemaGate(db, { log }) : null;

  const routes = [...meRoutes(ctx), ...authRoutes(ctx), ...syncRoutes(ctx), ...accountRoutes(ctx)]
    .map(([method, pattern, handler]) => ({ method, re: compile(pattern), handler }));

  return async function handle(request) {
    if (ensureSchema) {
      try { await ensureSchema(); } catch (err) {
        log.error('migration hatası:', err && err.message ? err.message : err);
        return json({ error: 'unavailable', message: 'Sunucu hazırlanıyor; biraz sonra tekrar dene.' }, { status: 503, headers: { 'Retry-After': '5' } });
      }
    }
    try {
      const { pathname } = new URL(request.url);
      const matches = routes.map((r) => ({ r, m: r.re.exec(pathname) })).filter((x) => x.m);
      if (!matches.length) return json({ error: 'not_found', message: 'Bulunamadı.' }, { status: 404 });
      const hit = matches.find((x) => x.r.method === request.method);
      if (!hit) return json({ error: 'method', message: 'Bu yöntem desteklenmiyor.' }, { status: 405, headers: { Allow: [...new Set(matches.map((x) => x.r.method))].join(', ') } });
      return await hit.r.handler(request, hit.m.groups || {});
    } catch (err) {
      if (!err || !err.status) log.error('api hatası:', err && err.message ? err.message : err);
      return errorResponse(err);
    }
  };
}
