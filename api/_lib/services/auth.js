// OAuth girişi: state (CSRF'e karşı, tarayıcıya bağlı ve tek kullanımlık) + PKCE (S256).
// Hesap yalnız (sağlayıcı, sağlayıcıdaki kullanıcı no) ile bulunur. E-postaya bakılmaz; iki sağlayıcı ancak
// oturum açıkken "bağla" ile, kullanıcının açık isteğiyle aynı hesaba eklenir.
import * as repo from '../db/repo.js';
import { randomToken, sha256, pkceChallenge, safeEqual } from '../crypto.js';
import { cookie, clearCookie } from '../http.js';

export const STATE_COOKIE = '__Host-atlas_oauth';
const STATE_TTL_MS = 10 * 60000;
export const DEFAULT_RETURN = '/ayarlar';

/** Geri dönüş yolu yalnız sitenin kendi sayfası olabilir (açık yönlendirme yok). */
export function safeReturn(value) {
  if (typeof value !== 'string' || value.length > 200) return DEFAULT_RETURN;
  if (!/^\/[a-z0-9\-/]*$/i.test(value) || value.startsWith('//') || value.startsWith('/api/')) return DEFAULT_RETURN;
  return value;
}

/** Giriş akışında beklenen hata; kullanıcıya ?hesap=<code> ile gösterilir. */
export class AuthFailure extends Error {
  constructor(code, returnTo = DEFAULT_RETURN) {
    super(code);
    this.code = code;
    this.returnTo = returnTo;
  }
}

export function createAuthService({ db, providers, sessions, now }) {
  return {
    /** Sağlayıcıya yönlendirme adresi ve tarayıcıya bağlayan state çerezi. linkUserId: oturumdaki hesaba bağlama. */
    async start({ provider, returnTo, linkUserId = null }) {
      const p = providers[provider];
      const state = randomToken();
      const verifier = randomToken();
      const t = now();
      await repo.deleteExpired(db, t);
      await repo.saveState(db, {
        stateHash: sha256(state), provider, verifier, returnTo: safeReturn(returnTo), linkUserId, expiresAt: new Date(t.getTime() + STATE_TTL_MS),
      });
      return {
        url: p.authorizeUrl({ state, challenge: pkceChallenge(verifier) }),
        cookie: cookie(STATE_COOKIE, state, { maxAge: STATE_TTL_MS / 1000 }),
      };
    },

    /**
     * Sağlayıcıdan dönüş. { result: 'login' | 'linked', returnTo, sessionCookie? } ya da AuthFailure.
     * current: istekteki mevcut oturum (bağlama için gerekli; girişte yenisiyle değiştirilir).
     */
    async finish({ provider, code, state, error, cookieState, current }) {
      if (!state || !cookieState || !safeEqual(state, cookieState)) throw new AuthFailure('durum');
      const saved = await repo.consumeState(db, sha256(state));
      if (!saved || saved.provider !== provider || new Date(saved.expires_at) <= now()) throw new AuthFailure('durum');
      const returnTo = saved.return_to;
      if (error) throw new AuthFailure(error === 'access_denied' ? 'iptal' : 'hata', returnTo);
      if (!code || code.length > 2048) throw new AuthFailure('hata', returnTo);

      let who;
      try { who = await providers[provider].identify({ code, verifier: saved.verifier }); } catch { throw new AuthFailure('hata', returnTo); }

      if (saved.link_user_id) {
        if (!current || current.userId !== saved.link_user_id) throw new AuthFailure('oturum', returnTo);
        const owner = await repo.findIdentity(db, provider, who.id);
        if (owner === current.userId) return { result: 'linked', returnTo };
        if (owner) throw new AuthFailure('baska-hesap', returnTo);
        if (!(await repo.addIdentity(db, current.userId, provider, who.id))) throw new AuthFailure('zaten-bagli', returnTo);
        return { result: 'linked', returnTo };
      }

      const opened = await db.tx(async (q) => {
        let userId = await repo.findIdentity(q, provider, who.id);
        if (!userId) {
          userId = await repo.createUser(q, who.name);
          if (!(await repo.addIdentity(q, userId, provider, who.id))) throw new AuthFailure('hata', returnTo);
        }
        return sessions.open(userId, q);
      });
      if (current) await sessions.close(current.token); // aynı tarayıcıdaki eski oturum kapanır
      return { result: 'login', returnTo, sessionCookie: opened.cookie };
    },

    clearStateCookie: () => clearCookie(STATE_COOKIE),
  };
}
