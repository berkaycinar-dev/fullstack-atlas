// GET /api/sync: sunucudaki ilerleme. POST /api/sync { data }: birleştir, birleşik sonucu döndür.
// Hesap başına hız sınırı (services/ratelimit.js → sync).
import { json, readJson, HttpError } from '../http.js';
import { syncRequestSchema, issuesText, MAX_SYNC_BYTES } from '../schemas.js';
import { requireSession, checkCsrf } from '../guards.js';

export function syncRoutes(ctx) {
  return [
    ['GET', '/api/sync', async (request) => {
      const session = await requireSession(ctx, request);
      await ctx.limits.hit('sync', session.userId);
      return json(await ctx.sync.get(session.userId));
    }],
    ['POST', '/api/sync', async (request) => {
      const session = await requireSession(ctx, request);
      await ctx.limits.hit('sync', session.userId);
      checkCsrf(ctx, request, session);
      const body = syncRequestSchema.safeParse(await readJson(request, MAX_SYNC_BYTES));
      if (!body.success) throw new HttpError(400, 'invalid', `Geçersiz veri: ${issuesText(body.error)}`);
      return json(await ctx.sync.push(session.userId, body.data.data));
    }],
  ];
}
