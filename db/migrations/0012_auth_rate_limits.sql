-- Durable atomic login-attempt reservations for already migrated databases.
CREATE TABLE IF NOT EXISTS admin_auth_rate_limits (
  key_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('account', 'ip')),
  window_started_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  updated_at TEXT NOT NULL
);
