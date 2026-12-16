// Veri katmanı: yalnızca saklar ve getirir. Gerçek projede burada veritabanı sorguları olur.
export function createRepo() {
  const rows = new Map();
  let nextId = 1;
  return {
    insert(data) {
      const row = { id: nextId++, ...data };
      rows.set(row.id, row);
      return { ...row };
    },
    find(id) {
      const row = rows.get(id);
      return row ? { ...row } : null;
    },
    all() {
      return [...rows.values()].map((row) => ({ ...row }));
    },
    update(id, data) {
      const row = rows.get(id);
      if (!row) return null;
      Object.assign(row, data);
      return { ...row };
    },
    remove(id) {
      return rows.delete(id);
    },
  };
}
