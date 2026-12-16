// Veri erişimi: bütün SQL burada. Her fonksiyonun ilk parametresi bir sorgu yüzeyi (db ya da tx içindeki q).
// Zamanlar servisten gelir (now): testte saat ilerletilebilsin.

// ---------- Kullanıcı ve kimlik ----------
export async function findIdentity(q, provider, providerUserId) {
  const rows = await q.query('SELECT user_id FROM identities WHERE provider = $1 AND provider_user_id = $2', [provider, providerUserId]);
  return rows[0] ? rows[0].user_id : null;
}

export async function createUser(q, name) {
  const rows = await q.query('INSERT INTO users (name) VALUES ($1) RETURNING id', [name]);
  return rows[0].id;
}

/** Kimliği kullanıcıya bağlar. Kimlik başkasına aitse ya da kullanıcının o sağlayıcıda zaten kimliği varsa false. */
export async function addIdentity(q, userId, provider, providerUserId) {
  const rows = await q.query(
    'INSERT INTO identities (provider, provider_user_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id',
    [provider, providerUserId, userId],
  );
  return rows.length === 1;
}

export async function getUser(q, userId) {
  const rows = await q.query('SELECT id, name, created_at FROM users WHERE id = $1', [userId]);
  return rows[0] || null;
}

export async function listProviders(q, userId) {
  const rows = await q.query('SELECT provider FROM identities WHERE user_id = $1 ORDER BY provider', [userId]);
  return rows.map((r) => r.provider);
}

/** Kullanıcıyı siler; kimlikler, oturumlar, OAuth durumları ve ilerleme ON DELETE CASCADE ile gider. */
export async function deleteUser(q, userId) {
  await q.query('DELETE FROM users WHERE id = $1', [userId]);
}

// ---------- Oturum ----------
export async function createSession(q, { tokenHash, userId, now, expiresAt }) {
  await q.query('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES ($1, $2, $3, $4)', [tokenHash, userId, now, expiresAt]);
}

export async function findSession(q, tokenHash, now) {
  const rows = await q.query(
    `SELECT s.user_id, s.expires_at, u.name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > $2`,
    [tokenHash, now],
  );
  return rows[0] || null;
}

export async function extendSession(q, tokenHash, expiresAt) {
  await q.query('UPDATE sessions SET expires_at = $2 WHERE token_hash = $1', [tokenHash, expiresAt]);
}

export async function deleteSession(q, tokenHash) {
  await q.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
}

export async function deleteExpired(q, now) {
  await q.query('DELETE FROM sessions WHERE expires_at <= $1', [now]);
  await q.query('DELETE FROM oauth_states WHERE expires_at <= $1', [now]);
}

// ---------- OAuth durumu ----------
export async function saveState(q, { stateHash, provider, verifier, returnTo, linkUserId, expiresAt }) {
  await q.query(
    'INSERT INTO oauth_states (state_hash, provider, verifier, return_to, link_user_id, expires_at) VALUES ($1, $2, $3, $4, $5, $6)',
    [stateHash, provider, verifier, returnTo, linkUserId, expiresAt],
  );
}

/** Durumu tek kullanımlık okur: satır silinerek döner (ikinci deneme null alır). */
export async function consumeState(q, stateHash) {
  const rows = await q.query('DELETE FROM oauth_states WHERE state_hash = $1 RETURNING provider, verifier, return_to, link_user_id, expires_at', [stateHash]);
  return rows[0] || null;
}

// ---------- İlerleme ----------
export async function getProgress(q, userId) {
  const rows = await q.query('SELECT data, rev, updated_at FROM progress WHERE user_id = $1', [userId]);
  return rows[0] || null;
}

/** Satırı (yoksa boş oluşturup) işlem sonuna kadar kilitler: eşzamanlı iki senkron sırayla birleşir. */
export async function lockProgress(q, userId, emptyData) {
  await q.query('INSERT INTO progress (user_id, data, rev) VALUES ($1, $2, 0) ON CONFLICT (user_id) DO NOTHING', [userId, JSON.stringify(emptyData)]);
  const rows = await q.query('SELECT data, rev FROM progress WHERE user_id = $1 FOR UPDATE', [userId]);
  return rows[0];
}

export async function writeProgress(q, userId, data, rev, now) {
  await q.query('UPDATE progress SET data = $2, rev = $3, updated_at = $4 WHERE user_id = $1', [userId, JSON.stringify(data), rev, now]);
}

// ---------- Hız sınırı ----------
/** Penceredeki sayacı tek deyimde artırır (eşzamanlı isteklerde de doğru) ve yeni değeri döndürür. */
export async function hitRateLimit(q, { bucket, keyHash, windowStart, expiresAt }) {
  const rows = await q.query(
    `INSERT INTO rate_limits (bucket, key_hash, window_start, hits, expires_at) VALUES ($1, $2, $3, 1, $4)
     ON CONFLICT (bucket, key_hash, window_start) DO UPDATE SET hits = rate_limits.hits + 1
     RETURNING hits`,
    [bucket, keyHash, windowStart, expiresAt],
  );
  return Number(rows[0].hits);
}

export async function deleteExpiredRateLimits(q, now) {
  await q.query('DELETE FROM rate_limits WHERE expires_at <= $1', [now]);
}
