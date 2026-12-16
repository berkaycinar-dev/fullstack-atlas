// Parola saklama, oturum ve deneme sınırı. HTTP'den bağımsızdır.
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
// OWASP Password Storage Cheat Sheet'in önerdiği en düşük scrypt ayarı: N=2^17, r=8, p=1.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32, COST);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, COST);
  // Sabit süreli karşılaştırma: eşleşen bayt sayısı cevap süresinden anlaşılmaz.
  return timingSafeEqual(actual, expected);
}

const digest = (token) => createHash('sha256').update(token).digest('hex');

export function createSessions({ ttl = 30 * 60 * 1000, now = Date.now } = {}) {
  const rows = new Map(); // anahtar, token'ın özeti: depo sızarsa token'lar kullanılamaz
  return {
    create(user) {
      const token = randomBytes(32).toString('base64url');
      rows.set(digest(token), { user, expires: now() + ttl });
      return token;
    },
    user(token) {
      const row = token ? rows.get(digest(token)) : undefined;
      if (!row) return null;
      if (row.expires <= now()) {
        rows.delete(digest(token));
        return null;
      }
      return row.user;
    },
    destroy(token) {
      if (token) rows.delete(digest(token));
    },
  };
}

/** Sabit pencereli sayaç: pencere içinde `max` denemeden sonrası reddedilir. */
export function createLimiter({ max = 5, windowMs = 15 * 60 * 1000, now = Date.now } = {}) {
  const rows = new Map();
  return {
    /** Denemeyi sayar. İzin yoksa beklenecek saniyeyi, izin varsa 0 döndürür. */
    hit(key) {
      let row = rows.get(key);
      if (!row || row.reset <= now()) {
        row = { count: 0, reset: now() + windowMs };
        rows.set(key, row);
      }
      row.count++;
      return row.count > max ? Math.ceil((row.reset - now()) / 1000) : 0;
    },
    clear(key) {
      rows.delete(key);
    },
  };
}
