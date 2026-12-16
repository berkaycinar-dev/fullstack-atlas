// DELETE /api/account: hesabı ve sunucudaki bütün verisini siler, oturum çerezini temizler. Hesap başına hız sınırı.
import { noContent } from '../http.js';
import { requireSession, checkCsrf } from '../guards.js';
import { clearSessionCookie } from '../services/session.js';

export function accountRoutes(ctx) {
  return [
    ['DELETE', '/api/account', async (request) => {
      const session = await requireSession(ctx, request);
      await ctx.limits.hit('account', session.userId);
      checkCsrf(ctx, request, session);
      await ctx.account.remove(session.userId);
      return noContent({ cookies: [clearSessionCookie()] });
    }],
  ];
}
