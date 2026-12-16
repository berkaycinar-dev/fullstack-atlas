// İş kuralları: doğrulama ve sayfalama. HTTP isteğini ve cevabını görmez, tek başına test edilebilir.
export class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** partial: PATCH isteğinde alanlar isteğe bağlıdır ama en az biri gelmelidir. */
function validate(input, { partial = false } = {}) {
  if (!isObject(input)) throw new AppError(400, 'Gövde bir JSON nesnesi olmalı', { body: 'nesne değil' });
  const errors = {};
  const data = {};
  for (const key of Object.keys(input)) {
    if (key !== 'title' && key !== 'done') errors[key] = 'Bilinmeyen alan';
  }
  if (input.title !== undefined || !partial) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title || title.length > 100) errors.title = '1-100 karakterlik metin olmalı';
    else data.title = title;
  }
  if (input.done !== undefined) {
    if (typeof input.done !== 'boolean') errors.done = 'true ya da false olmalı';
    else data.done = input.done;
  }
  if (Object.keys(errors).length) throw new AppError(400, 'Doğrulama hatası', errors);
  if (partial && !Object.keys(data).length) throw new AppError(400, 'Güncellenecek alan yok');
  return data;
}

function positiveInt(value, fallback, max) {
  if (value === null) return fallback;
  const n = Number(value);
  if (!/^\d+$/.test(value) || n < 1 || n > max) throw new AppError(400, `Sayfalama değeri 1-${max} arası tam sayı olmalı`);
  return n;
}

export function createService(repo) {
  const must = (row) => {
    if (!row) throw new AppError(404, 'Görev bulunamadı');
    return row;
  };
  return {
    create: (input) => repo.insert({ done: false, ...validate(input) }),
    get: (id) => must(repo.find(id)),
    list(query) {
      const page = positiveInt(query.get('page'), 1, 100000);
      const limit = positiveInt(query.get('limit'), 10, 50);
      const rows = repo.all();
      return { items: rows.slice((page - 1) * limit, page * limit), page, limit, total: rows.length };
    },
    update(id, input) {
      must(repo.find(id)); // önce kayıt var mı: olmayan id için 404, gövde hatası değil
      return repo.update(id, validate(input, { partial: true }));
    },
    remove(id) {
      if (!repo.remove(id)) throw new AppError(404, 'Görev bulunamadı');
    },
  };
}
