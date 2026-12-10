-- Phase 3: track which working-copy versions produced the live publication.
-- Edits remain isolated behind the immutable R2 snapshot until publication.
-- Rows are removed only when the exact captured version is published.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS admin_draft_changes (
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  action TEXT NOT NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  changed_at TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_draft_changes_changed_at
  ON admin_draft_changes(changed_at DESC);
