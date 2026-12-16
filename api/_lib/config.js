// Ortam değişkenlerinden yapılandırma. Hesap özelliği yalnız hepsi tanımlıysa açılır:
// DATABASE_URL, APP_ORIGIN ve en az bir sağlayıcının (GitHub ya da Google) istemci kimliği + gizli anahtarı.
// Eksikse /api/me { enabled: false } döner ve arayüz giriş bölümünü göstermez; site localStorage ile çalışır.

export const PROVIDER_IDS = ['github', 'google'];

/** "https://ornek.app/" -> "https://ornek.app"; geçersizse null. http yalnız localhost için kabul edilir. */
export function normalizeOrigin(value) {
  if (!value) return null;
  try {
    const u = new URL(value);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
    return u.origin;
  } catch { return null; }
}

export function readConfig(env = {}) {
  const origin = normalizeOrigin(env.APP_ORIGIN);
  const providers = {};
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) providers.github = { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET };
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) providers.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
  const databaseUrl = env.DATABASE_URL || null;
  const enabled = Boolean(databaseUrl && origin && Object.keys(providers).length);
  return { enabled, origin, databaseUrl, providers };
}
