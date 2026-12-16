// Ekrandan bağımsız mantık: DOM kullanmaz, bu yüzden Node ile test edilir.

/** Türkçe büyük/küçük harf kuralıyla karşılaştırma anahtarı (İ -> i, I -> ı). */
export const norm = (text) => text.trim().toLocaleLowerCase('tr');

export function filterItems(items, { query = '', category = 'hepsi', onlyFavorites = false, favorites = new Set() } = {}) {
  const q = norm(query);
  return items.filter((item) => (category === 'hepsi' || item.category === category)
    && (!onlyFavorites || favorites.has(item.id))
    && norm(item.title).includes(q));
}

/** Yeni bir küme döndürür; eskisini değiştirmez. */
export function toggle(favorites, id) {
  const next = new Set(favorites);
  if (!next.delete(id)) next.add(id);
  return next;
}

export async function loadItems(url, fetchFn = fetch) {
  const res = await fetchFn(url);
  // fetch, 404 ya da 500'de hata atmaz; durumu kendimiz denetleriz.
  if (!res.ok) throw new Error(`İstek başarısız: ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Beklenen biçimde veri gelmedi');
  return data;
}

/** Depodaki metinden favorileri okur; bozuk kayıt uygulamayı çökertmez. */
export function parseFavorites(text) {
  try {
    const list = JSON.parse(text);
    return new Set(Array.isArray(list) ? list.filter(Number.isInteger) : []);
  } catch {
    return new Set();
  }
}
