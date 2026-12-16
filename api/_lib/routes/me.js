// GET /api/me: hesap özelliği açık mı, hangi sağlayıcılar var, oturumdaki kullanıcı ve CSRF belirteci.
import { json } from '../http.js';
import { csrfFor } from '../crypto.js';

export function meRoutes(ctx) {
  return [
    ['GET', '/api/me', async (request) => {
      const providers = Object.values(ctx.providers).map((p) => ({ id: p.id, label: p.label }));
      const session = await ctx.sessions.resolve(request);
      if (!session) return json({ enabled: true, providers, user: null });
      const profile = await ctx.account.profile(session.userId);
      if (!profile) return json({ enabled: true, providers, user: null });
      const renewed = await ctx.sessions.renew(session);
      return json({ enabled: true, providers, user: profile, csrf: csrfFor(session.token) }, { cookies: renewed ? [renewed] : [] });
    }],
  ];
}
