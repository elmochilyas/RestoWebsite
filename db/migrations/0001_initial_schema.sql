-- Phase 1: authoritative admin schema for the Peri Peri Grill dashboard.
-- D1/SQLite compatible. All media bytes live in R2; this database stores only
-- metadata, text, revisions, audit events, and publication bookkeeping.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS locales (
  code TEXT PRIMARY KEY CHECK (code IN ('fr', 'en', 'ar')),
  native_name TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('ltr', 'rtl')),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurant (
  id TEXT PRIMARY KEY CHECK (id = 'primary'),
  phone_display TEXT NOT NULL DEFAULT '',
  phone_normalized TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'Africa/Casablanca',
  default_locale TEXT NOT NULL REFERENCES locales(code),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS restaurant_translations (
  restaurant_id TEXT NOT NULL REFERENCES restaurant(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  name TEXT NOT NULL DEFAULT '',
  location_name TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  translation_status TEXT NOT NULL DEFAULT 'missing' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (restaurant_id, locale)
);

CREATE TABLE IF NOT EXISTS restaurant_links (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('maps', 'google_reviews', 'instagram', 'facebook', 'website', 'glovo', 'whatsapp', 'other')),
  url TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurant_links_kind ON restaurant_links(kind);

CREATE TABLE IF NOT EXISTS opening_hours (
  id TEXT PRIMARY KEY,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  period_index INTEGER NOT NULL DEFAULT 0 CHECK (period_index >= 0),
  opens_minute INTEGER CHECK (opens_minute IS NULL OR opens_minute BETWEEN 0 AND 1439),
  closes_minute INTEGER CHECK (closes_minute IS NULL OR closes_minute BETWEEN 0 AND 1439),
  closes_next_day INTEGER NOT NULL DEFAULT 0 CHECK (closes_next_day IN (0, 1)),
  is_closed INTEGER NOT NULL DEFAULT 0 CHECK (is_closed IN (0, 1)),
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (day_of_week, period_index)
);

CREATE TABLE IF NOT EXISTS special_opening_hours (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  opens_minute INTEGER CHECK (opens_minute IS NULL OR opens_minute BETWEEN 0 AND 1439),
  closes_minute INTEGER CHECK (closes_minute IS NULL OR closes_minute BETWEEN 0 AND 1439),
  closes_next_day INTEGER NOT NULL DEFAULT 0 CHECK (closes_next_day IN (0, 1)),
  is_closed INTEGER NOT NULL DEFAULT 0 CHECK (is_closed IN (0, 1)),
  reason TEXT NOT NULL DEFAULT '',
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_special_hours_date ON special_opening_hours(date);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  public_key TEXT NOT NULL DEFAULT '',
  staging_key TEXT NOT NULL DEFAULT '',
  legacy_key TEXT NOT NULL DEFAULT '',
  placeholder_key TEXT NOT NULL DEFAULT '/media/placeholder.svg',
  sha256 TEXT NOT NULL DEFAULT '',
  mime_type TEXT NOT NULL DEFAULT '',
  byte_size INTEGER NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
  width INTEGER CHECK (width IS NULL OR width > 0),
  height INTEGER CHECK (height IS NULL OR height > 0),
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'generated-placeholder', 'verified')),
  status TEXT NOT NULL DEFAULT 'staging' CHECK (status IN ('staging', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_status_kind ON media_assets(status, kind, id);
CREATE INDEX IF NOT EXISTS idx_media_assets_sha256 ON media_assets(sha256);

CREATE TABLE IF NOT EXISTS menu_categories (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_categories_published_order ON menu_categories(status, sort_order, id);

CREATE TABLE IF NOT EXISTS menu_category_translations (
  category_id TEXT NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  name TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  translation_status TEXT NOT NULL DEFAULT 'missing' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (category_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_menu_category_translations_locale ON menu_category_translations(locale, category_id);

CREATE TABLE IF NOT EXISTS menu_items (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES menu_categories(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
  serves_code TEXT NOT NULL DEFAULT '',
  portion_count INTEGER CHECK (portion_count IS NULL OR portion_count BETWEEN 1 AND 4),
  image_asset_id TEXT REFERENCES media_assets(id),
  price_needs_confirmation INTEGER NOT NULL DEFAULT 0 CHECK (price_needs_confirmation IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_items_category_published ON menu_items(category_id, status, is_available, sort_order, id);
CREATE INDEX IF NOT EXISTS idx_menu_items_published_order ON menu_items(status, sort_order, id);

CREATE TABLE IF NOT EXISTS menu_item_translations (
  item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  serves_label TEXT NOT NULL DEFAULT '',
  badge TEXT NOT NULL DEFAULT '',
  translation_status TEXT NOT NULL DEFAULT 'missing' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (item_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_menu_item_translations_locale ON menu_item_translations(locale, item_id);

CREATE TABLE IF NOT EXISTS menu_item_variants (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  price_mad_minor INTEGER NOT NULL CHECK (price_mad_minor >= 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
  price_needs_confirmation INTEGER NOT NULL DEFAULT 0 CHECK (price_needs_confirmation IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_menu_variants_item_published ON menu_item_variants(item_id, status, is_available, sort_order, id);

CREATE TABLE IF NOT EXISTS menu_item_variant_translations (
  variant_id TEXT NOT NULL REFERENCES menu_item_variants(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  name TEXT NOT NULL DEFAULT '',
  translation_status TEXT NOT NULL DEFAULT 'missing' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (variant_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_menu_variant_translations_locale ON menu_item_variant_translations(locale, variant_id);

CREATE TABLE IF NOT EXISTS featured_items (
  id TEXT PRIMARY KEY,
  surface TEXT NOT NULL DEFAULT 'homepage' CHECK (surface IN ('homepage', 'menu')),
  item_id TEXT NOT NULL REFERENCES menu_items(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (surface, item_id)
);

CREATE INDEX IF NOT EXISTS idx_featured_items_surface_order ON featured_items(surface, status, sort_order, id);

CREATE TABLE IF NOT EXISTS site_pages (
  id TEXT PRIMARY KEY CHECK (id IN ('home', 'menu')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS content_blocks (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  block_type TEXT NOT NULL CHECK (block_type IN ('hero', 'heading', 'text', 'story', 'flavor_section', 'gallery_section', 'reviews_section', 'visit_section', 'announcement', 'custom')),
  block_key TEXT NOT NULL,
  locale TEXT NOT NULL REFERENCES locales(code),
  sort_order INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, block_key, locale)
);

CREATE INDEX IF NOT EXISTS idx_content_blocks_page_locale ON content_blocks(page_id, locale, status, sort_order, id);

CREATE TABLE IF NOT EXISTS flavors (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 0,
  theme_json TEXT NOT NULL DEFAULT '{}',
  image_asset_id TEXT REFERENCES media_assets(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_flavors_published_order ON flavors(status, sort_order, id);

CREATE TABLE IF NOT EXISTS flavor_translations (
  flavor_id TEXT NOT NULL REFERENCES flavors(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  name TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT '',
  image_alt TEXT NOT NULL DEFAULT '',
  translation_status TEXT NOT NULL DEFAULT 'missing' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (flavor_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_flavor_translations_locale ON flavor_translations(locale, flavor_id);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  locale TEXT NOT NULL REFERENCES locales(code),
  quote TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  reviewer TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('Google', 'Tripadvisor')),
  date_label TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  author_label TEXT NOT NULL DEFAULT '',
  is_translated INTEGER NOT NULL DEFAULT 0 CHECK (is_translated IN (0, 1)),
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reviews_published_locale_order ON reviews(locale, status, sort_order, id);

CREATE TABLE IF NOT EXISTS media_asset_translations (
  asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  alt_text TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (asset_id, locale)
);

CREATE TABLE IF NOT EXISTS media_references (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES media_assets(id),
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  field_name TEXT NOT NULL DEFAULT '',
  surface TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_references_asset ON media_references(asset_id);
CREATE INDEX IF NOT EXISTS idx_media_references_target ON media_references(reference_type, reference_id);

CREATE TABLE IF NOT EXISTS upload_sessions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  expected_byte_size INTEGER NOT NULL CHECK (expected_byte_size > 0),
  expected_mime_type TEXT NOT NULL,
  expected_sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'uploaded', 'finalized', 'expired', 'cancelled')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_upload_sessions_expires ON upload_sessions(expires_at, status);

CREATE TABLE IF NOT EXISTS gallery_items (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL REFERENCES media_assets(id),
  aspect TEXT NOT NULL DEFAULT 'landscape' CHECK (aspect IN ('square', 'portrait', 'landscape')),
  layout_role TEXT NOT NULL DEFAULT '' CHECK (layout_role IN ('', 'anchor', 'portrait', 'action', 'wide', 'detail', 'support')),
  object_position TEXT NOT NULL DEFAULT 'center',
  zoom REAL NOT NULL DEFAULT 1 CHECK (zoom > 0),
  kind TEXT NOT NULL DEFAULT 'photo' CHECK (kind IN ('photo', 'video_poster')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gallery_published_order ON gallery_items(status, sort_order, id);

CREATE TABLE IF NOT EXISTS gallery_item_translations (
  gallery_id TEXT NOT NULL REFERENCES gallery_items(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  alt_text TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  translation_status TEXT NOT NULL DEFAULT 'missing' CHECK (translation_status IN ('missing', 'machine', 'reviewed', 'verified')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (gallery_id, locale)
);

CREATE INDEX IF NOT EXISTS idx_gallery_translations_locale ON gallery_item_translations(locale, gallery_id);

CREATE TABLE IF NOT EXISTS seo_pages (
  page_id TEXT NOT NULL REFERENCES site_pages(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  meta_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  canonical_path TEXT NOT NULL DEFAULT '/',
  robots TEXT NOT NULL DEFAULT 'index, follow',
  social_image_asset_id TEXT REFERENCES media_assets(id),
  structured_data_json TEXT NOT NULL DEFAULT '{}',
  is_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_verified IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (page_id, locale)
);

CREATE TABLE IF NOT EXISTS unverified_facts (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field_name TEXT NOT NULL,
  current_value TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'removed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_unverified_facts_status ON unverified_facts(status, entity_type, entity_id);

CREATE TABLE IF NOT EXISTS content_revisions (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  after_json TEXT NOT NULL DEFAULT '{}',
  actor_email TEXT NOT NULL DEFAULT '',
  correlation_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_revisions_entity ON content_revisions(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_revisions_actor ON content_revisions(actor_email, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_events (
  id TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'conflict', 'error')),
  correlation_id TEXT NOT NULL DEFAULT '',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON admin_audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON admin_audit_events(actor_email, created_at DESC);

CREATE TABLE IF NOT EXISTS publication_versions (
  version INTEGER PRIMARY KEY CHECK (version >= 0),
  snapshot_key TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL DEFAULT '',
  publication_state TEXT NOT NULL CHECK (publication_state IN ('bootstrapping', 'published', 'superseded', 'rolled-back')),
  published_at TEXT NOT NULL,
  published_by TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS publication_state (
  id TEXT PRIMARY KEY CHECK (id = 'current'),
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  snapshot_key TEXT NOT NULL DEFAULT '',
  checksum_sha256 TEXT NOT NULL DEFAULT '',
  publication_state TEXT NOT NULL DEFAULT 'bootstrapping' CHECK (publication_state IN ('bootstrapping', 'published', 'rolled-back')),
  published_at TEXT NOT NULL DEFAULT '',
  published_by TEXT NOT NULL DEFAULT '',
  version_lock INTEGER NOT NULL DEFAULT 1 CHECK (version_lock >= 1)
);

CREATE TABLE IF NOT EXISTS admin_idempotency (
  key TEXT PRIMARY KEY,
  actor_email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  request_hash TEXT NOT NULL DEFAULT '',
  response_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON admin_idempotency(expires_at);

CREATE TABLE IF NOT EXISTS admin_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1)
);
