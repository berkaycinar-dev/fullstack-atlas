// HTTP yardımcıları (Web standardı Request/Response): JSON yanıt, çerez, sınırlı gövde okuma, hata türü.

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

/** JSON yanıt. cookies: Set-Cookie satırları. */
export function json(body, { status = 200, cookies = [], headers = {} } = {}) {
  const h = new Headers({ ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...headers });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: h });
}

export function noContent({ cookies = [] } = {}) {
  const h = new Headers(BASE_HEADERS);
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 204, headers: h });
}

/** Yönlendirme (302). Hedef her zaman uygulamanın kendi yolu ya da sağlayıcının yetkilendirme adresidir. */
export function redirect(location, { cookies = [] } = {}) {
  const h = new Headers({ ...BASE_HEADERS, Location: location });
  for (const c of cookies) h.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers: h });
}

export function errorResponse(err) {
  if (err instanceof HttpError) return json({ error: err.code, message: err.message }, { status: err.status, headers: err.headers || {} });
  return json({ error: 'server', message: 'Sunucu hatası.' }, { status: 500 });
}

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k || k in out) continue;
    try { out[k] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* bozuk değer yok sayılır */ }
  }
  return out;
}

/**
 * __Host- önekli çerez: yalnız Secure, Path=/ ve Domain'siz olabilir (alt alan adları üzerine yazamaz).
 * maxAge 0 çerezi siler.
 */
export function cookie(name, value, { maxAge, sameSite = 'Lax' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'Secure', `SameSite=${sameSite}`];
  if (maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  return parts.join('; ');
}
export const clearCookie = (name) => cookie(name, '', { maxAge: 0 });

/** Gövdeyi en fazla `limit` bayt okur; aşarsa 413. */
export async function readText(request, limit) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new HttpError(413, 'too_large', 'İstek gövdesi çok büyük.');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel().catch(() => null); throw new HttpError(413, 'too_large', 'İstek gövdesi çok büyük.'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength))).toString('utf8');
}

export async function readJson(request, limit) {
  const type = request.headers.get('content-type') || '';
  if (!/^application\/json\b/i.test(type)) throw new HttpError(415, 'content_type', 'İçerik türü application/json olmalı.');
  const text = await readText(request, limit);
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'bad_json', 'Gövde geçerli JSON değil.'); }
}
