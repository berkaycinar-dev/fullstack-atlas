// İstek korumaları: oturum zorunluluğu ve CSRF.
// Durum değiştiren her istek (POST/DELETE) için: Origin başlığı sitenin kendi kökeni olmalı VE
// X-CSRF-Token başlığı oturumdan türetilen belirteçle eşleşmeli. Çerez SameSite=Lax; CORS izni verilmez.
import { HttpError } from './http.js';
import { csrfFor, safeEqual } from './crypto.js';

export async function requireSession(ctx, request) {
  const session = await ctx.sessions.resolve(request);
  if (!session) throw new HttpError(401, 'auth', 'Oturum yok ya da süresi doldu.');
  return session;
}

export function checkOrigin(ctx, request) {
  const origin = request.headers.get('origin');
  if (!origin || origin !== ctx.config.origin) throw new HttpError(403, 'origin', 'İstek bu siteden gelmiyor.');
}

export function checkCsrf(ctx, request, session) {
  checkOrigin(ctx, request);
  const token = request.headers.get('x-csrf-token');
  if (!safeEqual(token || '', csrfFor(session.token))) throw new HttpError(403, 'csrf', 'CSRF belirteci geçersiz.');
}
