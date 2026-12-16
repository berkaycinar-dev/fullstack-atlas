-- Hız sınırı sayaçları (sabit pencere). Anahtarın kendisi değil SHA-256 özeti saklanır
-- (giriş için IP adresi, senkron ve silme için hesap numarası). Satırlar pencere bitince silinir.
CREATE TABLE rate_limits (
  bucket       text NOT NULL CHECK (char_length(bucket) BETWEEN 1 AND 40),
  key_hash     text NOT NULL CHECK (char_length(key_hash) = 43),
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL DEFAULT 1 CHECK (hits > 0),
  expires_at   timestamptz NOT NULL,
  PRIMARY KEY (bucket, key_hash, window_start)
);
CREATE INDEX rate_limits_expires_idx ON rate_limits (expires_at);
