import { DEFAULT_LOCALE, isSupportedLocale, type LocaleCode } from '../contracts/locales'
import { sha256Hex } from './checksum'
import { auditStatement, draftStatement, type AdminActor } from './menu-admin'
import { MenuNotFoundError, MenuValidationError } from './menu-errors'
import { queryAll } from './read'
import type { D1Database, D1PreparedStatement } from './types'

export type TranslationEntityType =
  | 'restaurant'
  | 'menu_category'
  | 'menu_item'
  | 'menu_item_variant'
  | 'flavor'
  | 'gallery_item'
  | 'media_asset'
  | 'content_block'
  | 'seo_page'

export type TranslationReviewStatus = 'missing' | 'machine' | 'reviewed' | 'verified'

export interface LocaleTranslationSummary {
  locale: LocaleCode
  isDefault: boolean
  isPublished: boolean
  total: number
  missing: number
  machine: number
  reviewed: number
  verified: number
  needsReview: number
  readyToPublish: boolean
}

export interface TranslationChecklistItem {
  entityType: TranslationEntityType
  entityId: string
  locale: LocaleCode
  label: string
  frenchPreview: string
  translatedPreview: string
  translationStatus: TranslationReviewStatus
  needsReview: boolean
}

export async function computeSourceHash(parts: Array<string | null | undefined>): Promise<string> {
  const normalized = parts.map((p) => (p ?? '').trim()).join('\u241f')
  return sha256Hex(normalized)
}

const ENTITY_TABLE_CONFIG: Record<
  TranslationEntityType,
  { table: string; idColumn: string; hasCompositeBlockId?: boolean }
> = {
  restaurant: { table: 'restaurant_translations', idColumn: 'restaurant_id' },
  menu_category: { table: 'menu_category_translations', idColumn: 'category_id' },
  menu_item: { table: 'menu_item_translations', idColumn: 'item_id' },
  menu_item_variant: { table: 'menu_item_variant_translations', idColumn: 'variant_id' },
  flavor: { table: 'flavor_translations', idColumn: 'flavor_id' },
  gallery_item: { table: 'gallery_item_translations', idColumn: 'gallery_id' },
  media_asset: { table: 'media_asset_translations', idColumn: 'asset_id' },
  content_block: { table: 'content_blocks', idColumn: 'block_key', hasCompositeBlockId: true },
  seo_page: { table: 'seo_pages', idColumn: 'page_id' },
}

/**
 * When French source text changes, mark non-default translations as needing review
 * without touching prices, availability, or other language-independent fields.
 */
export function markTranslationsNeedingReviewStatements(
  entityType: TranslationEntityType,
  entityId: string,
  sourceHash: string,
  now: string,
): D1PreparedStatement[] {
  // Handled via batch SQL in caller using db.prepare(...)
  void entityType
  void entityId
  void sourceHash
  void now
  return []
}

export async function markTranslationsNeedingReview(
  db: D1Database,
  entityType: TranslationEntityType,
  entityId: string,
  sourceHash: string,
): Promise<void> {
  const cfg = ENTITY_TABLE_CONFIG[entityType]
  const now = new Date().toISOString()
  await db
    .prepare(
      `UPDATE ${cfg.table}
          SET needs_review = 1,
              source_hash = ?,
              updated_at = ?
        WHERE ${cfg.idColumn} = ?
          AND locale <> ?
          AND source_hash <> ?`,
    )
    .bind(sourceHash, now, entityId, DEFAULT_LOCALE, sourceHash)
    .run()
}

export async function readTranslationOverview(db: D1Database): Promise<{
  locales: LocaleTranslationSummary[]
  items: TranslationChecklistItem[]
}> {
  const localeRows = await queryAll<{ code: string; is_default: number; is_published: number }>(
    db,
    `SELECT code, is_default, is_published FROM locales ORDER BY sort_order`,
  )

  const [
    restaurantRows,
    catRows,
    itemRows,
    varRows,
    flavorRows,
    galleryRows,
    mediaRows,
    seoRows,
    blockRows,
  ] = await Promise.all([
    queryAll<{ id: string; locale: string; name: string; tagline: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT restaurant_id AS id, locale, name, tagline, translation_status, needs_review FROM restaurant_translations`,
    ),
    queryAll<{ id: string; locale: string; name: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT c.id, t.locale, t.name, t.translation_status, t.needs_review
         FROM menu_categories c
         JOIN menu_category_translations t ON t.category_id = c.id
        WHERE c.status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; name: string; description: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT i.id, t.locale, t.name, t.description, t.translation_status, t.needs_review
         FROM menu_items i
         JOIN menu_item_translations t ON t.item_id = i.id
        WHERE i.status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; name: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT v.id, t.locale, t.name, t.translation_status, t.needs_review
         FROM menu_item_variants v
         JOIN menu_items i ON i.id = v.item_id
         JOIN menu_item_variant_translations t ON t.variant_id = v.id
        WHERE v.status <> 'archived' AND i.status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; name: string; tagline: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT f.id, t.locale, t.name, t.tagline, t.translation_status, t.needs_review
         FROM flavors f
         JOIN flavor_translations t ON t.flavor_id = f.id
        WHERE f.status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; title: string; caption: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT g.id, t.locale, t.title, t.caption, t.translation_status, t.needs_review
         FROM gallery_items g
         JOIN gallery_item_translations t ON t.gallery_id = g.id
        WHERE g.status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; alt_text: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT m.id, t.locale, t.alt_text, t.translation_status, t.needs_review
         FROM media_assets m
         JOIN media_asset_translations t ON t.asset_id = m.id
        WHERE m.status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; meta_title: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT page_id AS id, locale, meta_title, translation_status, needs_review
         FROM seo_pages WHERE status <> 'archived'`,
    ),
    queryAll<{ id: string; locale: string; data_json: string; translation_status: string; needs_review: number }>(
      db,
      `SELECT block_key AS id, locale, data_json, translation_status, needs_review
         FROM content_blocks WHERE status <> 'archived'`,
    ),
  ])

  const items: TranslationChecklistItem[] = []
  const pushSet = <T extends { id: string; locale: string; translation_status: string; needs_review: number }>(
    entityType: TranslationEntityType,
    labelPrefix: string,
    rows: T[],
    previewFn: (row: T) => string,
  ) => {
    const byId = new Map<string, Map<string, T>>()
    for (const r of rows) {
      let m = byId.get(r.id)
      if (!m) {
        m = new Map()
        byId.set(r.id, m)
      }
      m.set(r.locale, r)
    }
    for (const [id, localeMap] of byId) {
      const fr = localeMap.get('fr')
      const frPreview = fr ? previewFn(fr) : id
      for (const locRow of localeRows) {
        if (!isSupportedLocale(locRow.code)) continue
        const loc = locRow.code
        const row = localeMap.get(loc)
        const preview = row ? previewFn(row) : ''
        const status: TranslationReviewStatus = !row || !preview.trim()
          ? 'missing'
          : row.translation_status === 'verified'
            ? 'verified'
            : row.translation_status === 'reviewed'
              ? 'reviewed'
              : 'machine'
        items.push({
          entityType,
          entityId: id,
          locale: loc,
          label: `${labelPrefix}: ${id}`,
          frenchPreview: frPreview,
          translatedPreview: preview,
          translationStatus: status,
          needsReview: row ? row.needs_review === 1 : true,
        })
      }
    }
  }

  pushSet('restaurant', 'Restaurant', restaurantRows, (r) => `${r.name} — ${r.tagline}`)
  pushSet('menu_category', 'Catégorie', catRows, (r) => r.name)
  pushSet('menu_item', 'Plat', itemRows, (r) => r.name)
  pushSet('menu_item_variant', 'Variante', varRows, (r) => r.name)
  pushSet('flavor', 'Sauce', flavorRows, (r) => `${r.name} (${r.tagline})`)
  pushSet('gallery_item', 'Galerie', galleryRows, (r) => r.title || r.caption || r.id)
  pushSet('media_asset', 'Média', mediaRows, (r) => r.alt_text || r.id)
  pushSet('seo_page', 'SEO', seoRows, (r) => r.meta_title)
  pushSet('content_block', 'Bloc', blockRows, (r) => {
    try {
      const parsed = JSON.parse(r.data_json) as Record<string, unknown>
      return String(parsed.eyebrow ?? parsed.statement ?? r.id)
    } catch {
      return r.id
    }
  })

  const locales: LocaleTranslationSummary[] = localeRows
    .filter((l) => isSupportedLocale(l.code))
    .map((l) => {
      const loc = l.code as LocaleCode
      const locItems = items.filter((item) => item.locale === loc)
      const missing = locItems.filter((i) => i.translationStatus === 'missing').length
      const machine = locItems.filter((i) => i.translationStatus === 'machine').length
      const reviewed = locItems.filter((i) => i.translationStatus === 'reviewed').length
      const verified = locItems.filter((i) => i.translationStatus === 'verified').length
      const needsReview = locItems.filter((i) => i.needsReview).length
      return {
        locale: loc,
        isDefault: l.is_default === 1,
        isPublished: l.is_published === 1,
        total: locItems.length,
        missing,
        machine,
        reviewed,
        verified,
        needsReview,
        readyToPublish: l.is_default === 1 || (missing === 0 && machine === 0 && needsReview === 0),
      }
    })

  return { locales, items }
}

export async function approveTranslations(
  db: D1Database,
  actor: AdminActor,
  input: {
    locale: LocaleCode
    items: Array<{ entityType: TranslationEntityType; entityId: string }>
    status?: 'reviewed' | 'verified'
    correlationId: string
  },
): Promise<{ updated: number }> {
  if (!isSupportedLocale(input.locale)) {
    throw new MenuValidationError('Langue non prise en charge.')
  }
  if (input.items.length === 0 || input.items.length > 500) {
    throw new MenuValidationError('Sélection de traductions invalide.')
  }
  const targetStatus = input.status === 'verified' ? 'verified' : 'reviewed'
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = []

  for (const item of input.items) {
    const cfg = ENTITY_TABLE_CONFIG[item.entityType]
    if (!cfg) throw new MenuValidationError(`Type inconnu: ${item.entityType}`)
    statements.push(
      db
        .prepare(
          `UPDATE ${cfg.table}
              SET translation_status = ?,
                  needs_review = 0,
                  updated_at = ?
            WHERE ${cfg.idColumn} = ?
              AND locale = ?`,
        )
        .bind(targetStatus, now, item.entityId, input.locale),
    )
    statements.push(
      draftStatement(
        db,
        `${item.entityType}_translation`,
        `${item.entityId}:${input.locale}`,
        1,
        actor,
        'translations.approve',
        now,
      ),
    )
  }

  statements.push(
    auditStatement(
      db,
      actor,
      'translations.approve',
      'locale',
      input.locale,
      'success',
      { count: input.items.length, status: targetStatus, correlationId: input.correlationId },
      now,
    ),
  )

  await db.batch(statements)
  return { updated: input.items.length }
}

export async function setLocalePublished(
  db: D1Database,
  actor: AdminActor,
  input: {
    locale: LocaleCode
    isPublished: boolean
    correlationId: string
  },
): Promise<{ locale: LocaleCode; isPublished: boolean }> {
  if (!isSupportedLocale(input.locale)) {
    throw new MenuValidationError('Langue non prise en charge.')
  }
  if (input.locale === DEFAULT_LOCALE && !input.isPublished) {
    throw new MenuValidationError('La langue par défaut ne peut pas être désactivée.')
  }
  const existing = await queryAll<{ code: string; is_published: number }>(
    db,
    `SELECT code, is_published FROM locales WHERE code = ? LIMIT 1`,
    [input.locale],
  )
  if (!existing[0]) {
    throw new MenuNotFoundError(`Langue introuvable: ${input.locale}`)
  }

  const now = new Date().toISOString()
  await db.batch([
    db
      .prepare(`UPDATE locales SET is_published = ?, updated_at = ? WHERE code = ?`)
      .bind(input.isPublished ? 1 : 0, now, input.locale),
    draftStatement(
      db,
      'locale',
      input.locale,
      1,
      actor,
      input.isPublished ? 'locale.activate' : 'locale.deactivate',
      now,
    ),
    auditStatement(
      db,
      actor,
      input.isPublished ? 'locale.activate' : 'locale.deactivate',
      'locale',
      input.locale,
      'success',
      { isPublished: input.isPublished, correlationId: input.correlationId },
      now,
    ),
  ])

  return { locale: input.locale, isPublished: input.isPublished }
}
