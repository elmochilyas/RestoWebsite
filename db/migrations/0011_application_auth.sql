-- Application authentication is intentionally isolated from publication data.
-- No table in this migration is read by the public Worker or included in an
-- R2 publication snapshot.

CREATE TABLE IF NOT EXISTS admin_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  role TEXT NOT NULL CHECK (role IN ('restaurant_owner', 'technical_admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  password_hash TEXT,
  password_version INTEGER NOT NULL DEFAULT 1 CHECK (password_version >= 1),
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  password_changed_at TEXT,
  last_login_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  remember_me INTEGER NOT NULL DEFAULT 0 CHECK (remember_me IN (0, 1)),
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  absolute_expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_account ON admin_sessions(account_id, revoked_at, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at, absolute_expires_at);

CREATE TABLE IF NOT EXISTS admin_auth_tokens (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('setup', 'recovery')),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_auth_tokens_lookup ON admin_auth_tokens(token_hash, kind, expires_at, used_at);

-- One row per failed attempt keeps abuse accounting durable and avoids relying
-- on Worker-local memory or eventually-consistent KV counters.
CREATE TABLE IF NOT EXISTS admin_auth_attempts (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('account', 'ip')),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_auth_attempts_window ON admin_auth_attempts(key_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_auth_rate_limits (
  key_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('account', 'ip')),
  window_started_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  updated_at TEXT NOT NULL
);
