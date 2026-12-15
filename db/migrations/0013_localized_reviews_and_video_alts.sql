-- Localized review identities and the remaining public media translations.
-- Review ids remain immutable while source_id groups the FR source and its
-- localized rows for deterministic public rendering and admin editing.

ALTER TABLE reviews ADD COLUMN source_id TEXT NOT NULL DEFAULT '';
UPDATE reviews SET source_id = id WHERE TRIM(source_id) = '';
CREATE INDEX IF NOT EXISTS idx_reviews_source_locale ON reviews(source_id, locale, status, is_verified, sort_order);

INSERT OR IGNORE INTO reviews
  (id, source_id, locale, quote, rating, reviewer, source, date_label, source_url, topic, author_label,
   is_translated, is_verified, sort_order, status, version, created_at, updated_at)
SELECT 'jamal-jamal-en', 'jamal-jamal', 'en',
  'Very good restaurant. Excellent chicken and five sauce levels, from mild to very spicy. Great concept.',
  rating, reviewer, source, date_label, source_url,
  'Choose your heat', author_label, 1, 1, sort_order, 'published', 1,
  '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z'
FROM reviews WHERE id = 'jamal-jamal' AND locale = 'fr';
INSERT OR IGNORE INTO reviews
  (id, source_id, locale, quote, rating, reviewer, source, date_label, source_url, topic, author_label,
   is_translated, is_verified, sort_order, status, version, created_at, updated_at)
SELECT 'jamal-jamal-ar', 'jamal-jamal', 'ar',
  'مطعم رائع جداً. الدجاج ممتاز وخمسة مستويات من الصلصة، من الخفيف إلى الحار جداً. فكرة رائعة.',
  rating, reviewer, source, date_label, source_url,
  'لكل شخص ناره', author_label, 1, 1, sort_order, 'published', 1,
  '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z'
FROM reviews WHERE id = 'jamal-jamal' AND locale = 'fr';

INSERT OR IGNORE INTO reviews
  (id, source_id, locale, quote, rating, reviewer, source, date_label, source_url, topic, author_label,
   is_translated, is_verified, sort_order, status, version, created_at, updated_at)
SELECT 'karima-abouhay-en', 'karima-abouhay', 'en',
  'I recommend it for lovers of tender, juicy, well-spiced chicken. Friendly and respectful staff.',
  rating, reviewer, source, date_label, source_url,
  'Taste. Character.', author_label, 1, 1, sort_order, 'published', 1,
  '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z'
FROM reviews WHERE id = 'karima-abouhay' AND locale = 'fr';
INSERT OR IGNORE INTO reviews
  (id, source_id, locale, quote, rating, reviewer, source, date_label, source_url, topic, author_label,
   is_translated, is_verified, sort_order, status, version, created_at, updated_at)
SELECT 'karima-abouhay-ar', 'karima-abouhay', 'ar',
  'أنصح به لعشاق الدجاج الطري والعصير والمتبل جيداً. طاقم لطيف ومحترم.',
  rating, reviewer, source, date_label, source_url,
  'نكهة وشخصية', author_label, 1, 1, sort_order, 'published', 1,
  '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z'
FROM reviews WHERE id = 'karima-abouhay' AND locale = 'fr';

INSERT OR IGNORE INTO reviews
  (id, source_id, locale, quote, rating, reviewer, source, date_label, source_url, topic, author_label,
   is_translated, is_verified, sort_order, status, version, created_at, updated_at)
SELECT 'mel-dim-en', 'mel-dim', 'en',
  'The chicken is delicious, the kids'' meals are great. Generous portions! We ate very well, and we''ll come back.',
  rating, reviewer, source, date_label, source_url,
  'Made for sharing', author_label, 1, 1, sort_order, 'published', 1,
  '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z'
FROM reviews WHERE id = 'mel-dim' AND locale = 'fr';
INSERT OR IGNORE INTO reviews
  (id, source_id, locale, quote, rating, reviewer, source, date_label, source_url, topic, author_label,
   is_translated, is_verified, sort_order, status, version, created_at, updated_at)
SELECT 'mel-dim-ar', 'mel-dim', 'ar',
  'الدجاج لذيذ، ووجبات الأطفال رائعة. حصص سخية! أكلنا جيداً جداً وسنعود.',
  rating, reviewer, source, date_label, source_url,
  'للمشاركة مع العائلة', author_label, 1, 1, sort_order, 'published', 1,
  '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z'
FROM reviews WHERE id = 'mel-dim' AND locale = 'fr';

-- The video-poster rows previously had empty EN/AR alt text. These are the
-- owner-facing gallery descriptions and are also used as media fallbacks.
UPDATE gallery_item_translations SET alt_text = 'Flame-grilled chicken cooking over an open charcoal grill', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-flame' AND locale = 'en';
UPDATE gallery_item_translations SET alt_text = 'دجاج مشوي على اللهب يُطهى فوق شواية فحم مفتوحة', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-flame' AND locale = 'ar';
UPDATE gallery_item_translations SET alt_text = 'Chef turning flame-grilled chicken with metal tongs', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-grill' AND locale = 'en';
UPDATE gallery_item_translations SET alt_text = 'الطاهي يقلب الدجاج المشوي على اللهب باستخدام ملقط معدني', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-grill' AND locale = 'ar';
UPDATE gallery_item_translations SET alt_text = 'Close-up of caramelized flame-grilled chicken', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-chicken' AND locale = 'en';
UPDATE gallery_item_translations SET alt_text = 'لقطة مقربة لدجاج مشوي على اللهب بحواف مكرملة', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-chicken' AND locale = 'ar';
UPDATE gallery_item_translations SET alt_text = 'Peri-peri sauces served with grilled chicken', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-sauces' AND locale = 'en';
UPDATE gallery_item_translations SET alt_text = 'صلصات بيري بيري تقدم مع الدجاج المشوي', translation_status = 'reviewed', needs_review = 0, version = version + 1, updated_at = '2026-12-15T00:00:00.000Z' WHERE gallery_id = 'reel-reel-sauces' AND locale = 'ar';

-- Any uploaded video without a gallery translation still receives a valid
-- localized alt instead of leaking its French source description.
INSERT OR REPLACE INTO media_asset_translations
  (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT m.id, 'en', COALESCE(NULLIF((SELECT t.alt_text FROM gallery_items g JOIN gallery_item_translations t ON t.gallery_id = g.id AND t.locale = 'en' WHERE g.asset_id = m.id AND g.kind = 'video_poster' LIMIT 1), ''), 'Flame-grilled chicken moment'), '', 'reviewed', '', 0, 1, '2026-12-15T00:00:00.000Z'
FROM media_assets m WHERE m.kind = 'video' AND m.status IN ('staging', 'published');
INSERT OR REPLACE INTO media_asset_translations
  (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT m.id, 'ar', COALESCE(NULLIF((SELECT t.alt_text FROM gallery_items g JOIN gallery_item_translations t ON t.gallery_id = g.id AND t.locale = 'ar' WHERE g.asset_id = m.id AND g.kind = 'video_poster' LIMIT 1), ''), 'لحظة دجاج مشوي على اللهب'), '', 'reviewed', '', 0, 1, '2026-12-15T00:00:00.000Z'
FROM media_assets m WHERE m.kind = 'video' AND m.status IN ('staging', 'published');
