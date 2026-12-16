// Hız sınırı: Postgres'te sabit pencereli sayaç (sunucusuz örnekler arasında ortak; bellek içi sayaç işe yaramaz).
// Her kova için anahtar başına pencerede en fazla `max` istek; aşınca 429 + Retry-After.
// Anahtarın kendisi saklanmaz, kova adıyla birlikte SHA-256 özeti saklanır; satır pencere bitince silinir.
import * as repo from '../db/repo.js';
import { sha256 } from '../crypto.js';
import { HttpError } from '../http.js';

const MIN = 60000;
// Varsayılan sınırlar. Normal kullanım bunların çok altında kalır:
//   auth:    giriş başlatma + sağlayıcıdan dönüş, IP başına (bir giriş = 2 istek)
//   sync:    senkron okuma/gönderme, hesap başına (istemci değişiklikten 2 sn sonra gönderir)
//   account: hesap silme, hesap başına
export const DEFAULT_LIMITS = {
  auth: { max: 30, windowMs: 10 * MIN },
  sync: { max: 60, windowMs: MIN },
  account: { max: 5, windowMs: 60 * MIN },
};

export class RateLimited extends HttpError {
  constructor(retryAfter) {
    super(429, 'rate_limited', 'Çok fazla istek. Biraz sonra tekrar dene.');
    this.retryAfter = retryAfter;
    this.headers = { 'Retry-After': String(retryAfter) };
  }
}

/**
 * İstemci IP'si: Vercel gerçek adresi x-vercel-forwarded-for / x-real-ip / x-forwarded-for'a yazar
 * (istemcinin gönderdiği x-forwarded-for'u ezer). Başlık yoksa (yerel sunucu) herkes tek kovaya düşer.
 */
export function clientIp(request) {
  const h = request.headers;
  const first = (v) => (v ? v.split(',')[0].trim() : '');
  return first(h.get('x-vercel-forwarded-for')) || first(h.get('x-real-ip')) || first(h.get('x-forwarded-for')) || 'unknown';
}

export function createRateLimiter({ db, now, limits = DEFAULT_LIMITS }) {
  return {
    /** Sayacı artırır; sınır aşıldıysa RateLimited fırlatır. Kova tanımlı değilse (testte kapatılmış) bir şey yapmaz. */
    async hit(bucket, key) {
      const rule = limits && limits[bucket];
      if (!rule) return;
      const t = now().getTime();
      const start = Math.floor(t / rule.windowMs) * rule.windowMs;
      const end = start + rule.windowMs;
      const hits = await repo.hitRateLimit(db, {
        bucket, keyHash: sha256(`${bucket}:${key}`), windowStart: new Date(start), expiresAt: new Date(end),
      });
      // Pencerenin ilk isteği eski pencereleri temizler (indeksli, nadir).
      if (hits === 1) await repo.deleteExpiredRateLimits(db, new Date(t));
      if (hits > rule.max) throw new RateLimited(Math.max(1, Math.ceil((end - t) / 1000)));
    },
  };
}
