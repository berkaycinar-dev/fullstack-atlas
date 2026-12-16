-- Hesaplar, sağlayıcı kimlikleri, oturumlar, OAuth durumları ve senkron edilen ilerleme.
-- E-posta saklanmaz; hesap yalnız (sağlayıcı, sağlayıcıdaki kullanıcı no) ile bulunur.

CREATE TABLE users (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identities (
  provider         text NOT NULL CHECK (provider IN ('github', 'google')),
  provider_user_id text NOT NULL CHECK (char_length(provider_user_id) BETWEEN 1 AND 255),
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_user_id),
  UNIQUE (user_id, provider)
);

-- token_hash: oturum belirtecinin SHA-256 özeti (base64url). Belirtecin kendisi yalnız kullanıcının çerezinde durur.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY CHECK (char_length(token_hash) = 43),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- Tek kullanımlık OAuth durumu (state özeti) ve PKCE doğrulayıcısı; 10 dakika geçerli.
CREATE TABLE oauth_states (
  state_hash   text PRIMARY KEY CHECK (char_length(state_hash) = 43),
  provider     text NOT NULL CHECK (provider IN ('github', 'google')),
  verifier     text NOT NULL,
  return_to    text NOT NULL,
  link_user_id uuid REFERENCES users (id) ON DELETE CASCADE,
  expires_at   timestamptz NOT NULL
);
CREATE INDEX oauth_states_expires_idx ON oauth_states (expires_at);

-- Kullanıcı başına tek satır: atlas.v1 verisinin birleştirilmiş hâli.
CREATE TABLE progress (
  user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  data       jsonb NOT NULL,
  rev        integer NOT NULL DEFAULT 0 CHECK (rev >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
