-- Phase 4: provenance for verifiable business facts and structured site content.
-- Existing Phase 1 tables are reused; only explicit verification metadata,
-- publication status for previously unversioned rows, and three additional home
-- content blocks are needed.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS business_fact_verifications (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (status IN ('unverified', 'verified', 'needs_rechecking')),
  current_value TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  verified_at TEXT,
  verified_by TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (entity_type, entity_id, field_name)
);

CREATE INDEX IF NOT EXISTS idx_fact_verifications_status
  ON business_fact_verifications(status, entity_type, entity_id);

INSERT OR IGNORE INTO business_fact_verifications
  (id, entity_type, entity_id, field_name, status, current_value, source, verified_at, verified_by, notes, version, created_at, updated_at)
SELECT
  id,
  entity_type,
  entity_id,
  field_name,
  CASE status WHEN 'confirmed' THEN 'verified' ELSE 'unverified' END,
  current_value,
  '',
  CASE status WHEN 'confirmed' THEN updated_at ELSE NULL END,
  '',
  reason,
  1,
  created_at,
  updated_at
FROM unverified_facts;

ALTER TABLE restaurant_links ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived'));
ALTER TABLE opening_hours ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived'));
ALTER TABLE special_opening_hours ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived'));
ALTER TABLE seo_pages ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published', 'archived'));

-- A calendar day can have only one active exceptional schedule. Archived rows
-- remain in history and must not block reusing the date later.
CREATE UNIQUE INDEX IF NOT EXISTS idx_special_hours_unique_date
  ON special_opening_hours(date) WHERE status <> 'archived';

ALTER TABLE opening_hours ADD COLUMN verification_source TEXT NOT NULL DEFAULT '';
ALTER TABLE opening_hours ADD COLUMN verified_at TEXT;
ALTER TABLE opening_hours ADD COLUMN verified_by TEXT NOT NULL DEFAULT '';
ALTER TABLE opening_hours ADD COLUMN needs_rechecking INTEGER NOT NULL DEFAULT 0 CHECK (needs_rechecking IN (0, 1));

ALTER TABLE special_opening_hours ADD COLUMN verification_source TEXT NOT NULL DEFAULT '';
ALTER TABLE special_opening_hours ADD COLUMN verified_at TEXT;
ALTER TABLE special_opening_hours ADD COLUMN verified_by TEXT NOT NULL DEFAULT '';
ALTER TABLE special_opening_hours ADD COLUMN needs_rechecking INTEGER NOT NULL DEFAULT 0 CHECK (needs_rechecking IN (0, 1));

ALTER TABLE restaurant_links ADD COLUMN verification_source TEXT NOT NULL DEFAULT '';
ALTER TABLE restaurant_links ADD COLUMN verified_at TEXT;
ALTER TABLE restaurant_links ADD COLUMN verified_by TEXT NOT NULL DEFAULT '';
ALTER TABLE restaurant_links ADD COLUMN needs_rechecking INTEGER NOT NULL DEFAULT 0 CHECK (needs_rechecking IN (0, 1));

INSERT OR IGNORE INTO content_blocks
  (id, page_id, block_type, block_key, locale, sort_order, data_json, status, version, created_at, updated_at)
VALUES
  ('block-home-announcement', 'home', 'announcement', 'announcement', 'fr', '7',
   '{"enabled":false,"title":"","message":"","tone":"info"}',
   'published', '1', '2026-11-20T00:00:00.000Z', '2026-11-20T00:00:00.000Z');

INSERT OR IGNORE INTO content_blocks
  (id, page_id, block_type, block_key, locale, sort_order, data_json, status, version, created_at, updated_at)
VALUES
  ('block-home-footer', 'home', 'custom', 'footer', 'fr', '8',
   '{"tagline":"Du feu. Du goût. Du partage.","description":"Votre poulet braisé à la flamme, au cœur d’Agadir Bay.","contactDescription":"Gardons le contact","copyright":""}',
   'published', '1', '2026-11-20T00:00:00.000Z', '2026-11-20T00:00:00.000Z');

INSERT OR IGNORE INTO content_blocks
  (id, page_id, block_type, block_key, locale, sort_order, data_json, status, version, created_at, updated_at)
VALUES
  ('block-home-restaurant', 'home', 'text', 'restaurant', 'fr', '9',
   '{"services":[{"id":"service-dine-in","label":"Sur place"},{"id":"service-takeaway","label":"À emporter"}]}',
   'published', '1', '2026-11-20T00:00:00.000Z', '2026-11-20T00:00:00.000Z');
