-- Phase 5: private media library with immutable, versioned storage objects.
-- Existing media rows remain valid placeholders. Uploaded files start in
-- staging and are promoted to the public bucket only during publication.

PRAGMA foreign_keys = ON;

ALTER TABLE media_assets ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN is_decorative INTEGER NOT NULL DEFAULT 0 CHECK (is_decorative IN (0, 1));
ALTER TABLE media_assets ADD COLUMN provenance TEXT NOT NULL DEFAULT 'temporary-placeholder'
  CHECK (provenance IN (
    'illustration',
    'restaurant-photo-unverified',
    'restaurant-photo-owner-confirmed',
    'temporary-placeholder'
  ));
ALTER TABLE media_assets ADD COLUMN source_asset_id TEXT REFERENCES media_assets(id);
ALTER TABLE media_assets ADD COLUMN family_id TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN crop_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE media_assets ADD COLUMN original_byte_size INTEGER NOT NULL DEFAULT 0 CHECK (original_byte_size >= 0);
ALTER TABLE media_assets ADD COLUMN original_mime_type TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN uploaded_by TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN finalized_at TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN published_at TEXT NOT NULL DEFAULT '';
ALTER TABLE media_assets ADD COLUMN archived_from_status TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_media_assets_family ON media_assets(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_provenance ON media_assets(provenance, status);

CREATE TABLE IF NOT EXISTS media_asset_files (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video', 'poster')),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size >= 0),
  sha256 TEXT NOT NULL,
  staging_key TEXT NOT NULL DEFAULT '',
  public_key TEXT NOT NULL DEFAULT '',
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (asset_id, role)
);

CREATE INDEX IF NOT EXISTS idx_media_asset_files_asset ON media_asset_files(asset_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_media_asset_files_public_key ON media_asset_files(public_key);

ALTER TABLE upload_sessions ADD COLUMN actor_email TEXT NOT NULL DEFAULT '';
ALTER TABLE upload_sessions ADD COLUMN correlation_id TEXT NOT NULL DEFAULT '';
ALTER TABLE upload_sessions ADD COLUMN role TEXT NOT NULL DEFAULT 'primary';
ALTER TABLE upload_sessions ADD COLUMN family_id TEXT NOT NULL DEFAULT '';
ALTER TABLE upload_sessions ADD COLUMN file_name TEXT NOT NULL DEFAULT '';
ALTER TABLE upload_sessions ADD COLUMN width INTEGER CHECK (width IS NULL OR width > 0);
ALTER TABLE upload_sessions ADD COLUMN height INTEGER CHECK (height IS NULL OR height > 0);
ALTER TABLE upload_sessions ADD COLUMN duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0);
ALTER TABLE upload_sessions ADD COLUMN staging_key TEXT NOT NULL DEFAULT '';
ALTER TABLE upload_sessions ADD COLUMN verified_sha256 TEXT NOT NULL DEFAULT '';
ALTER TABLE upload_sessions ADD COLUMN verified_byte_size INTEGER NOT NULL DEFAULT 0 CHECK (verified_byte_size >= 0);

CREATE INDEX IF NOT EXISTS idx_upload_sessions_family ON upload_sessions(family_id, status);
