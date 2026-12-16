// Oturum: rastgele belirteç çerezde, SHA-256 özeti veritabanında. 30 gün geçerli; 15 günden az kalınca uzatılır.
import * as repo from '../db/repo.js';
import { randomToken, sha256 } from '../crypto.js';
import { cookie, clearCookie, parseCookies } from '../http.js';

export const SESSION_COOKIE = '__Host-atlas_session';
export const SESSION_TTL_MS = 30 * 86400000;
const RENEW_BELOW_MS = 15 * 86400000;

export const sessionCookie = (token) => cookie(SESSION_COOKIE, token, { maxAge: SESSION_TTL_MS / 1000 });
export const clearSessionCookie = () => clearCookie(SESSION_COOKIE);

export function createSessionService({ db, now }) {
  return {
    /** Yeni oturum açar; { token, cookie } (token yalnız çereze gider). */
    async open(userId, q = db) {
      const token = randomToken();
      const t = now();
      await repo.createSession(q, { tokenHash: sha256(token), userId, now: t, expiresAt: new Date(t.getTime() + SESSION_TTL_MS) });
      return { token, cookie: sessionCookie(token) };
    },

    /** İstekteki çerezden geçerli oturum: { token, userId, name, expiresAt } ya da null. */
    async resolve(request) {
      const token = parseCookies(request.headers.get('cookie'))[SESSION_COOKIE];
      if (!token || token.length > 100) return null;
      const row = await repo.findSession(db, sha256(token), now());
      return row ? { token, userId: row.user_id, name: row.name, expiresAt: new Date(row.expires_at) } : null;
    },

    /** Süresi yarıdan azalmışsa uzatır; yeni çerez satırını ya da null döndürür. */
    async renew(session) {
      const t = now().getTime();
      if (session.expiresAt.getTime() - t > RENEW_BELOW_MS) return null;
      await repo.extendSession(db, sha256(session.token), new Date(t + SESSION_TTL_MS));
      return sessionCookie(session.token);
    },

    async close(token) {
      if (token) await repo.deleteSession(db, sha256(token));
    },
  };
}
