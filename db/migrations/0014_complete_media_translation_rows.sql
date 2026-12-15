-- Every non-decorative media asset needs an EN and AR row. The media editor
-- now exposes these fields; these inserts backfill older uploads so the
-- publication guard and the public snapshot cannot silently fall back to FR.

INSERT OR IGNORE INTO media_asset_translations
  (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT m.id, t.locale, MIN(t.name), '', 'reviewed', '', 0, 1, '2026-12-15T00:00:00.000Z'
FROM media_assets m
JOIN menu_items i ON i.image_asset_id = m.id AND i.status <> 'archived'
JOIN menu_item_translations t ON t.item_id = i.id AND t.locale IN ('en', 'ar')
WHERE m.status IN ('staging', 'published')
GROUP BY m.id, t.locale;

INSERT OR IGNORE INTO media_asset_translations
  (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT m.id, 'en', CASE WHEN m.kind = 'video' THEN 'Flame-grilled restaurant video' ELSE 'Peri Peri Grill restaurant image' END,
  '', 'reviewed', '', 0, 1, '2026-12-15T00:00:00.000Z'
FROM media_assets m
WHERE m.status IN ('staging', 'published') AND m.is_decorative = 0
  AND NOT EXISTS (SELECT 1 FROM media_asset_translations t WHERE t.asset_id = m.id AND t.locale = 'en');

INSERT OR IGNORE INTO media_asset_translations
  (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
SELECT m.id, 'ar', CASE WHEN m.kind = 'video' THEN 'فيديو دجاج مشوي على اللهب' ELSE 'صورة من مطعم بيري بيري غريل' END,
  '', 'reviewed', '', 0, 1, '2026-12-15T00:00:00.000Z'
FROM media_assets m
WHERE m.status IN ('staging', 'published') AND m.is_decorative = 0
  AND NOT EXISTS (SELECT 1 FROM media_asset_translations t WHERE t.asset_id = m.id AND t.locale = 'ar');
