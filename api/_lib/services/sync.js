// Senkron: istemcinin verisi sunucudakiyle progress-core.js → mergeProgress ile birleştirilir (tarayıcıyla aynı kural).
// Birleştirme değişmeli ve tekrar uygulanabilir: aynı veri iki kez gelirse sonuç değişmez, sıra önemsizdir.
import * as repo from '../db/repo.js';
import { migrate, mergeProgress, emptyProgress, canonical, SCHEMA_VERSION } from '../../../assets/js/progress-core.js';
import { HttpError } from '../http.js';

const withVersion = (data) => ({ version: SCHEMA_VERSION, ...data });

export function createSyncService({ db, now }) {
  return {
    async get(userId) {
      const row = await repo.getProgress(db, userId);
      if (!row) return { data: withVersion(emptyProgress()), rev: 0 };
      const res = migrate(row.data);
      return { data: withVersion(res.ok ? res.data : emptyProgress()), rev: row.rev };
    },

    /** incoming: Zod'dan geçmiş ham veri. Birleşik sonucu ve sürüm numarasını döndürür. */
    async push(userId, incoming) {
      const clean = migrate(incoming);
      if (!clean.ok) throw new HttpError(400, 'invalid', clean.error);
      return db.tx(async (q) => {
        const row = await repo.lockProgress(q, userId, withVersion(emptyProgress()));
        const stored = migrate(row.data);
        const current = stored.ok ? stored.data : emptyProgress();
        const merged = mergeProgress(current, clean.data);
        if (row.rev > 0 && canonical(merged) === canonical(current)) return { data: withVersion(current), rev: row.rev };
        const rev = row.rev + 1;
        await repo.writeProgress(q, userId, withVersion(merged), rev, now());
        return { data: withVersion(merged), rev };
      });
    },
  };
}
