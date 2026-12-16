// Zod şemaları: sunucuya gelen her verinin biçimi ve boyut sınırları burada.
// Biçimi geçen ilerleme verisi ayrıca progress-core.js → migrate ile temizlenir (aynı kurallar tarayıcıda da geçerli).
import { z } from 'zod';
import { isId, isDayKey, isDeviceId, MAX_ID, MAX_TIME, MAX_BOX, MAX_DEVICES, SCHEMA_VERSION } from '../../assets/js/progress-core.js';
import { PROVIDER_IDS } from './config.js';

// Senkron isteğinin en büyük gövdesi. Gerçek veri (397 terim) bunun çok altında kalır.
export const MAX_SYNC_BYTES = 1024 * 1024;
export const LIMITS = { learned: 5000, srs: 5000, interview: 200, items: 200, days: 1000, projects: 200, stages: 100 };

const id = z.string().min(1).max(MAX_ID).refine(isId, 'geçersiz kimlik');
const time = z.number().min(0).max(MAX_TIME);
const count = z.number().int().min(0).max(1000000);
const maxKeys = (n) => (o) => Object.keys(o).length <= n;

const stamps = (max) => z.record(id, time).refine(maxKeys(max), `en fazla ${max} kayıt`);
const nested = z.record(id, stamps(LIMITS.stages)).refine(maxKeys(LIMITS.projects), `en fazla ${LIMITS.projects} proje`);

const card = z.object({
  box: z.number().int().min(0).max(MAX_BOX),
  due: time,
  seen: count,
  ts: time.optional(),
});
const session = z.object({
  at: time,
  deck: z.string().max(MAX_ID).optional(),
  items: z.array(z.object({ id, s: z.union([z.literal(1), z.literal(2), z.literal(3)]), c: z.number().min(0).max(100).optional() })).max(LIMITS.items),
});
const counts = { c: count.optional(), ck: count.optional(), q: count.optional(), qk: count.optional() };
const deviceId = z.string().refine(isDeviceId, 'geçersiz cihaz kimliği');
const day = z.object({
  ...counts,
  t: time.optional(),
  n: z.record(deviceId, z.object(counts)).refine(maxKeys(MAX_DEVICES), `günde en fazla ${MAX_DEVICES} cihaz`).optional(),
});
const dayKey = z.string().refine(isDayKey, 'geçersiz gün');

export const progressSchema = z.object({
  version: z.number().int().min(1).max(SCHEMA_VERSION).optional(),
  learned: stamps(LIMITS.learned).optional(),
  srs: z.record(id, card).refine(maxKeys(LIMITS.srs), `en fazla ${LIMITS.srs} kart`).optional(),
  interview: z.array(session).max(LIMITS.interview).optional(),
  days: z.record(dayKey, day).refine(maxKeys(LIMITS.days), `en fazla ${LIMITS.days} gün`).optional(),
  projects: nested.optional(),
  removed: z.object({ learned: stamps(LIMITS.learned).optional(), projects: nested.optional() }).optional(),
  resetAt: time.optional(),
});

export const syncRequestSchema = z.object({ data: progressSchema }).strict();

export const providerSchema = z.enum(PROVIDER_IDS);

// Sağlayıcı yanıtları: yalnız kullanılan alanlar okunur.
export const tokenResponseSchema = z.object({ access_token: z.string().min(1).max(4096) });
export const githubUserSchema = z.object({ id: z.number().int().positive(), login: z.string().min(1).max(100) });
export const googleUserSchema = z.object({ sub: z.string().min(1).max(255), name: z.string().max(200).optional() });

/** Zod hatasını kısa, kullanıcıya gösterilebilir metne çevirir. */
export function issuesText(error) {
  return error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'gövde'}: ${i.message}`).join('; ');
}
