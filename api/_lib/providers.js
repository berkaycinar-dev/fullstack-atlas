// OAuth sağlayıcıları: yetkilendirme adresi, kod değişimi (PKCE ile) ve kimlik okuma.
// Kimlik (sağlayıcı, sağlayıcıdaki kullanıcı no) ile eşlenir; e-posta istenmez ve hesap eşleştirmede kullanılmaz.
import { HttpError } from './http.js';
import { tokenResponseSchema, githubUserSchema, googleUserSchema } from './schemas.js';

const TIMEOUT_MS = 8000;

export const PROVIDER_DEFS = {
  github: {
    label: 'GitHub',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    profileUrl: 'https://api.github.com/user',
    // Kapsam boş: yalnız herkese açık profil (kullanıcı no ve kullanıcı adı) okunur.
    scope: '',
    extraAuthParams: { allow_signup: 'true' },
    profile: (body) => {
      const u = githubUserSchema.parse(body);
      return { id: String(u.id), name: u.login };
    },
  },
  google: {
    label: 'Google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    profileUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    // openid: değişmez kullanıcı no (sub); profile: görünen ad. E-posta kapsamı istenmez.
    scope: 'openid profile',
    extraAuthParams: { prompt: 'select_account' },
    profile: (body) => {
      const u = googleUserSchema.parse(body);
      return { id: u.sub, name: u.name || 'Google kullanıcısı' };
    },
  },
};

/**
 * Yapılandırılmış sağlayıcılar. overrides: testte uç noktaları sahte sağlayıcıya çevirmek için
 * ({ github: { authorizeUrl, tokenUrl, profileUrl } }).
 */
export function createProviders(config, { overrides = {}, fetchImpl = globalThis.fetch } = {}) {
  const out = {};
  for (const [id, creds] of Object.entries(config.providers)) {
    const def = { ...PROVIDER_DEFS[id], ...(overrides[id] || {}) };
    const redirectUri = `${config.origin}/api/auth/${id}/callback`;
    out[id] = {
      id,
      label: def.label,
      redirectUri,
      authorizeUrl({ state, challenge }) {
        const u = new URL(def.authorizeUrl);
        const params = {
          client_id: creds.clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          state,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          ...(def.scope ? { scope: def.scope } : {}),
          ...def.extraAuthParams,
        };
        for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
        return u.href;
      },
      /** Kodu erişim belirtecine çevirip kimliği döndürür: { id, name }. Belirteç saklanmaz. */
      async identify({ code, verifier }) {
        const tokenRes = await fetchImpl(def.tokenUrl, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: creds.clientId,
            client_secret: creds.clientSecret,
            code,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            code_verifier: verifier,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const tokenBody = await tokenRes.json().catch(() => null);
        // GitHub hatayı 200 ile { error } olarak da döndürebilir: belirteç yoksa başarısız sayılır.
        const token = tokenResponseSchema.safeParse(tokenBody);
        if (!tokenRes.ok || !token.success) throw new HttpError(502, 'token', 'Sağlayıcı girişi doğrulamadı.');
        const profRes = await fetchImpl(def.profileUrl, {
          headers: { Accept: 'application/json', Authorization: `Bearer ${token.data.access_token}`, 'User-Agent': 'fullstack-atlas' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!profRes.ok) throw new HttpError(502, 'profile', 'Sağlayıcıdan kimlik okunamadı.');
        try { return def.profile(await profRes.json()); } catch { throw new HttpError(502, 'profile', 'Sağlayıcının kimlik yanıtı beklenen biçimde değil.'); }
      },
    };
  }
  return out;
}
