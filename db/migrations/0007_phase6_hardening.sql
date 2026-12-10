-- Phase 6: SEO metadata, atomic upload finalization and explicit media revocation.
-- All statements are additive and safe for an existing Phase 5 database.

ALTER TABLE seo_pages ADD COLUMN social_title TEXT NOT NULL DEFAULT '';
ALTER TABLE seo_pages ADD COLUMN social_description TEXT NOT NULL DEFAULT '';

ALTER TABLE media_assets ADD COLUMN revoked_at TEXT;
ALTER TABLE media_assets ADD COLUMN revocation_reason TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS media_finalize_locks (
  session_id TEXT PRIMARY KEY REFERENCES upload_sessions(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_revoked ON media_assets(revoked_at);
