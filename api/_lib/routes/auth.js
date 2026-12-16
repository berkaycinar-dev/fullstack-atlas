// Giriş, sağlayıcıdan dönüş, bağlama ve çıkış.
//   GET  /api/auth/:provider/start?return=/ayarlar[&link=1&csrf=…]
//   GET  /api/auth/:provider/callback?code=…&state=…
//   POST /api/auth/logout
import { HttpError, redirect, noContent, parseCookies } from '../http.js';
import { csrfFor, safeEqual } from '../crypto.js';
import { AuthFailure, STATE_COOKIE } from '../services/auth.js';
import { RateLimited, clientIp } from '../services/ratelimit.js';
import { clearSessionCookie } from '../services/session.js';
import { providerSchema } from '../schemas.js';
import { checkOrigin } from '../guards.js';

const back = (returnTo, code) => `${returnTo}?hesap=${encodeURIComponent(code)}`;

// Giriş adımları sayfa geçişidir: sınır aşılınca JSON yerine Ayarlar'a açıklamayla dönülür.
async function limitAuth(ctx, request) {
  try {
    await ctx.limits.hit('auth', clientIp(request));
    return null;
  } catch (err) {
    if (err instanceof RateLimited) return back('/ayarlar', 'yavas');
    throw err;
  }
}

export function authRoutes(ctx) {
  const provider = (params) => {
    const p = providerSchema.safeParse(params.provider);
    if (!p.success || !ctx.providers[p.data]) throw new HttpError(404, 'provider', 'Bu giriş yöntemi kapalı.');
    return p.data;
  };

  return [
    ['GET', '/api/auth/:provider/start', async (request, params) => {
      const id = provider(params);
      const limited = await limitAuth(ctx, request);
      if (limited) return redirect(limited);
      const url = new URL(request.url);
      let linkUserId = null;
      if (url.searchParams.get('link') === '1') {
        // Bağlama durum değiştirir: oturum ve CSRF belirteci zorunlu (sorgu parametresiyle, çünkü bu bir sayfa geçişi).
        const session = await ctx.sessions.resolve(request);
        if (!session || !safeEqual(url.searchParams.get('csrf') || '', csrfFor(session.token))) return redirect(back('/ayarlar', 'oturum'));
        linkUserId = session.userId;
      }
      const out = await ctx.auth.start({ provider: id, returnTo: url.searchParams.get('return'), linkUserId });
      return redirect(out.url, { cookies: [out.cookie] });
    }],

    ['GET', '/api/auth/:provider/callback', async (request, params) => {
      const id = provider(params);
      const url = new URL(request.url);
      const q = (k) => url.searchParams.get(k);
      const clearState = ctx.auth.clearStateCookie();
      const limited = await limitAuth(ctx, request);
      if (limited) return redirect(limited, { cookies: [clearState] });
      try {
        const current = await ctx.sessions.resolve(request);
        const out = await ctx.auth.finish({
          provider: id, code: q('code'), state: q('state'), error: q('error'),
          cookieState: parseCookies(request.headers.get('cookie'))[STATE_COOKIE], current,
        });
        const cookies = [clearState];
        if (out.sessionCookie) cookies.push(out.sessionCookie);
        return redirect(back(out.returnTo, out.result === 'linked' ? 'baglandi' : 'giris'), { cookies });
      } catch (err) {
        if (err instanceof AuthFailure) return redirect(back(err.returnTo, err.code), { cookies: [clearState] });
        throw err;
      }
    }],

    ['POST', '/api/auth/logout', async (request) => {
      checkOrigin(ctx, request);
      const session = await ctx.sessions.resolve(request);
      if (session) {
        const token = request.headers.get('x-csrf-token');
        if (!safeEqual(token || '', csrfFor(session.token))) throw new HttpError(403, 'csrf', 'CSRF belirteci geçersiz.');
        await ctx.sessions.close(session.token);
      }
      return noContent({ cookies: [clearSessionCookie()] });
    }],
  ];
}
