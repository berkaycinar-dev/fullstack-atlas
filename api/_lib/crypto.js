// Rastgele belirteçler, özetler ve PKCE. Oturum belirtecinin kendisi saklanmaz; veritabanında yalnız SHA-256 özeti durur.
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

/** 32 bayt (256 bit) rastgele, base64url. PKCE doğrulayıcısı olarak da geçerli (43 karakter). */
export const randomToken = () => randomBytes(32).toString('base64url');

export const sha256 = (text) => createHash('sha256').update(text).digest('base64url');

/** PKCE S256: code_challenge = BASE64URL(SHA256(code_verifier)) (RFC 7636). */
export const pkceChallenge = (verifier) => sha256(verifier);

/** CSRF belirteci oturum belirtecinden türetilir: sunucuda saklama gerekmez, çerez HttpOnly olduğu için sayfa betikleri onu bilemez. */
export const csrfFor = (sessionToken) => sha256(`csrf:${sessionToken}`);

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
