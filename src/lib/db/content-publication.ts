import { contentBlockDataSchemaFor, contentBlockKeySchema } from '../contracts/content-admin'
import { validateOpeningPeriod } from '../contracts/hours'
import { httpsUrlSchema, PUBLIC_CANONICAL_PATHS } from '../contracts/schemas'
import { buildPublishedSite, queryAll } from './read'
import type { D1Database } from './types'

export interface ContentPublicationReadiness {
  ok: boolean
  issues: string[]
  warnings: string[]
  captured: Array<{ type: string; id: string; version: number }>
}

interface DraftRow {
  entity_type: string
  entity_id: string
  version: number
}

interface BlockRow {
  id: string
  page_id: string
  block_key: string
  locale: string
  data_json: string
}

interface ReviewRow {
  id: string
  source_id: string
  locale: string
  status: string
  is_verified: number
}

interface MediaTranslationRow {
  asset_id: string
  locale: string
  alt_text: string
  translation_status: string
  needs_review: number
}

interface LinkRow {
  id: string
  url: string
}

interface HoursRow {
  id: string
  day_of_week: number
  period_index: number
  opens_minute: number | null
  closes_minute: number | null
  closes_next_day: number
  is_closed: number
  is_verified: number
}

interface SpecialHourRow {
  id: string
  date: string
  opens_minute: number | null
  closes_minute: number | null
  closes_next_day: number
  is_closed: number
  is_verified: number
}

interface FactRow {
  id: string
  field_name: string
  status: string
  current_value: string
  source: string
  verified_at: string | null
}

const TABLES: Record<string, string> = {
  menu_category: 'menu_categories',
  menu_item: 'menu_items',
  menu_variant: 'menu_item_variants',
  featured_item: 'featured_items',
  content_block: 'content_blocks',
  flavor: 'flavors',
  review: 'reviews',
  gallery_item: 'gallery_items',
  seo_page: 'seo_pages',
  restaurant_details: 'restaurant',
  restaurant_link: 'restaurant_links',
  opening_hour: 'opening_hours',
  special_hour: 'special_opening_hours',
  business_fact: 'business_fact_verifications',
  media_asset: 'media_assets',
}

export function collectReferencedMediaIds(
  value: unknown,
  ids = new Set<string>(),
  isRoot = true,
): Set<string> {
  if (Array.isArray(value)) {
    for (const child of value) collectReferencedMediaIds(child, ids, false)
    return ids
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (
      typeof record.id === 'string' &&
      record.id.startsWith('media-') &&
      'publicKey' in record &&
      'verificationStatus' in record
    ) {
      ids.add(record.id)
    }
    for (const [key, child] of Object.entries(record)) {
      // `media` is an inventory list, not a content reference. It is needed by
      // the private preview, but must never make an unreferenced staging asset
      // look published or "referenced" during a publication check.
      if (isRoot && key === 'media') continue
      collectReferencedMediaIds(child, ids, false)
    }
  }
  return ids
}

function parseJsonObject(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // An invalid stored value is handled by the schema check below.
  }
  return {}
}

function whereForEntity(entityType: string, entityId: string): { sql: string; params: string[] } {
  if (entityType === 'seo_page') {
    const separator = entityId.indexOf(':')
    const pageId = entityId.slice(0, separator)
    const locale = entityId.slice(separator + 1)
    if (!pageId || !locale) return { sql: '1 = 0', params: [] }
    return { sql: 'page_id = ? AND locale = ?', params: [pageId, locale] }
  }
  return { sql: 'id = ?', params: [entityId] }
}

function assertPeriod(row: HoursRow | SpecialHourRow, isSpecial: boolean): string | null {
  try {
    validateOpeningPeriod({
      id: row.id,
      dayOfWeek: (isSpecial ? 0 : (row as HoursRow).day_of_week) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
      periodIndex: isSpecial ? 0 : (row as HoursRow).period_index,
      opensMinute: row.opens_minute,
      closesMinute: row.closes_minute,
      closesNextDay: row.closes_next_day === 1,
      isClosed: row.is_closed === 1,
      isVerified: row.is_verified === 1,
    })
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Horaires invalides.'
  }
}

/**
 * Validates all non-menu draft state before it is captured in a publication
 * snapshot. Verification metadata is staged like other content so an explicit
 * publish is always required before a provenance change becomes public.
 */
export async function readContentPublicationReadiness(
  db: D1Database,
): Promise<ContentPublicationReadiness> {
  const issues: string[] = []
  const warnings: string[] = []
  const captured: Array<{ type: string; id: string; version: number }> = []

  let candidate: unknown = null
  try {
    candidate = await buildPublishedSite(db, undefined, true, false)
    buildPublishedSiteUnused(candidate)
  } catch (error) {
    issues.push(error instanceof Error ? error.message : 'Contenu du site invalide.')
  }

  const mediaIds = collectReferencedMediaIds(candidate)

  const [drafts, blocks, links, hours, specialHours, facts, duplicateDates, media, seoRows, reviews, mediaTranslations] = await Promise.all([
    queryAll<DraftRow>(db, `SELECT entity_type, entity_id, version FROM admin_draft_changes ORDER BY entity_type, entity_id`),
    queryAll<BlockRow>(db, `SELECT id, page_id, block_key, locale, data_json FROM content_blocks WHERE status <> 'archived'`),
    queryAll<LinkRow>(db, `SELECT id, url FROM restaurant_links WHERE status <> 'archived'`),
    queryAll<HoursRow>(db, `SELECT * FROM opening_hours WHERE status <> 'archived' ORDER BY day_of_week, period_index`),
    queryAll<SpecialHourRow>(db, `SELECT * FROM special_opening_hours WHERE status <> 'archived' ORDER BY date, id`),
    queryAll<FactRow>(db, `SELECT * FROM business_fact_verifications`),
    queryAll<{ date: string; count: number }>(
      db,
      `SELECT date, COUNT(*) AS count FROM special_opening_hours
        WHERE status <> 'archived' GROUP BY date HAVING COUNT(*) > 1`,
    ),
    queryAll<{ id: string; status: string; kind: string; is_decorative: number }>(
      db,
      `SELECT id, status, kind, is_decorative FROM media_assets WHERE status IN ('staging', 'published')`,
    ),
    queryAll<{
      page_id: string
      locale: string
      meta_title: string
      meta_description: string
      canonical_path: string
      robots: string
      social_image_asset_id: string | null
      status: string
    }>(
      db,
      `SELECT page_id, locale, meta_title, meta_description, canonical_path, robots,
              social_image_asset_id, status
         FROM seo_pages WHERE status <> 'archived'`,
    ),
    queryAll<ReviewRow>(db, `SELECT id, source_id, locale, status, is_verified FROM reviews WHERE status <> 'archived'`),
    queryAll<MediaTranslationRow>(
      db,
      `SELECT asset_id, locale, alt_text, translation_status, needs_review FROM media_asset_translations`,
    ),
  ])

  for (const block of blocks) {
    const key = contentBlockKeySchema.safeParse(block.block_key)
    if (!key.success) {
      issues.push(`Bloc inconnu: ${block.block_key}.`)
      continue
    }
    const parsed = contentBlockDataSchemaFor(key.data).safeParse(parseJsonObject(block.data_json))
    if (!parsed.success) {
      issues.push(`Bloc invalide: ${block.block_key} (${parsed.error.issues[0]?.message ?? 'données invalides'}).`)
    }
  }

  for (const link of links) {
    if (!httpsUrlSchema.safeParse(link.url).success) {
      issues.push(`Lien non sécurisé: ${link.id}.`)
    }
  }

  for (const hour of hours) {
    const message = assertPeriod(hour, false)
    if (message) issues.push(`Horaires invalides (${hour.id}): ${message}`)
  }
  if (hours.length !== 7) issues.push('Les sept jours d’ouverture doivent être renseignés.')
  for (const special of specialHours) {
    const message = assertPeriod(special, true)
    if (message) issues.push(`Horaires exceptionnels invalides (${special.date}): ${message}`)
  }
  if (duplicateDates.length > 0) issues.push('Chaque date exceptionnelle ne peut apparaître qu’une fois.')

  for (const fact of facts) {
    if (fact.status === 'verified' && (!fact.source.trim() || !fact.verified_at)) {
      issues.push(`Fait vérifié sans source: ${fact.field_name}.`)
    }
  }

  const canonicalByPath = new Map<string, string>()
  for (const seo of seoRows) {
    const label = `seo:${seo.page_id}:${seo.locale}`
    if (!PUBLIC_CANONICAL_PATHS.includes(seo.canonical_path as (typeof PUBLIC_CANONICAL_PATHS)[number])) {
      issues.push(`${label}: canonical autorisé uniquement pour / ou /menu.`)
    }
    const canonicalKey = `${seo.locale}:${seo.canonical_path}`
    const previousOwner = canonicalByPath.get(canonicalKey)
    if (previousOwner && previousOwner !== label) {
      issues.push(`${label}: canonical déjà utilisé par ${previousOwner}.`)
    }
    canonicalByPath.set(canonicalKey, label)
    if (seo.robots !== 'index, follow') {
      issues.push(`${label}: les pages publiques doivent rester indexables.`)
    }
    if (seo.meta_title.trim().length < 10 || seo.meta_description.trim().length < 40) {
      issues.push(`${label}: titre ou description SEO incomplet.`)
    }
  }

  // Enforce translation completeness and explicit admin review for every active non-default locale.
  const activeLocales = await queryAll<{ code: string; is_default: number; is_published: number }>(
    db,
    `SELECT code, is_default, is_published FROM locales WHERE is_published = 1 AND is_default = 0 ORDER BY sort_order`,
  )
  for (const loc of activeLocales) {
    const localeCode = loc.code
    const sourceBlockKeys = new Set(
      blocks.filter((block) => block.locale === 'fr').map((block) => `${block.page_id}:${block.block_key}`),
    )
    const localizedBlockKeys = new Set(
      blocks.filter((block) => block.locale === localeCode).map((block) => `${block.page_id}:${block.block_key}`),
    )
    const missingBlocks = [...sourceBlockKeys].filter((key) => !localizedBlockKeys.has(key))
    if (missingBlocks.length > 0) {
      issues.push(`locale:${localeCode}: ${missingBlocks.length} bloc(s) sans traduction (${missingBlocks.join(', ')}).`)
    }

    const sourceReviews = reviews.filter((review) => review.locale === 'fr' && review.is_verified === 1)
    const localizedReviewSources = new Set(
      reviews
        .filter((review) => review.locale === localeCode && review.is_verified === 1)
        .map((review) => review.source_id || review.id),
    )
    const missingReviews = sourceReviews.filter((review) => !localizedReviewSources.has(review.source_id || review.id))
    if (missingReviews.length > 0) {
      issues.push(`locale:${localeCode}: ${missingReviews.length} avis vérifié(s) sans traduction.`)
    }

    const referencedMedia = media.filter((asset) => mediaIds.has(asset.id) && asset.is_decorative === 0)
    const localizedMedia = new Map(
      mediaTranslations
        .filter((translation) => translation.locale === localeCode && mediaIds.has(translation.asset_id))
        .map((translation) => [translation.asset_id, translation]),
    )
    const missingMediaAlt = referencedMedia.filter((asset) => !localizedMedia.get(asset.id)?.alt_text?.trim())
    if (missingMediaAlt.length > 0) {
      issues.push(`locale:${localeCode}: ${missingMediaAlt.length} média(s) référencé(s) sans texte alternatif.`)
    }
    const unreviewedMedia = referencedMedia.filter((asset) => {
      const translation = localizedMedia.get(asset.id)
      return translation && (translation.needs_review === 1 || !['reviewed', 'verified'].includes(translation.translation_status))
    })
    if (unreviewedMedia.length > 0) {
      issues.push(`locale:${localeCode}: ${unreviewedMedia.length} texte(s) alternatif(s) média en attente de validation.`)
    }
    const [
      missingCat,
      missingItem,
      missingVar,
      missingFlavor,
      missingSeo,
      unreviewedCountRows,
    ] = await Promise.all([
      queryAll<{ id: string }>(
        db,
        `SELECT c.id FROM menu_categories c
           LEFT JOIN menu_category_translations t ON t.category_id = c.id AND t.locale = ?
          WHERE c.status <> 'archived' AND (t.category_id IS NULL OR trim(t.name) = '')`,
        [localeCode],
      ),
      queryAll<{ id: string }>(
        db,
        `SELECT i.id FROM menu_items i
           LEFT JOIN menu_item_translations t ON t.item_id = i.id AND t.locale = ?
          WHERE i.status <> 'archived' AND (t.item_id IS NULL OR trim(t.name) = '')`,
        [localeCode],
      ),
      queryAll<{ id: string }>(
        db,
        `SELECT v.id FROM menu_item_variants v
           JOIN menu_items i ON i.id = v.item_id
           LEFT JOIN menu_item_variant_translations t ON t.variant_id = v.id AND t.locale = ?
          WHERE v.status <> 'archived' AND i.status <> 'archived' AND (t.variant_id IS NULL OR trim(t.name) = '')`,
        [localeCode],
      ),
      queryAll<{ id: string }>(
        db,
        `SELECT f.id FROM flavors f
           LEFT JOIN flavor_translations t ON t.flavor_id = f.id AND t.locale = ?
          WHERE f.status <> 'archived' AND (t.flavor_id IS NULL OR trim(t.name) = '' OR trim(t.tagline) = '')`,
        [localeCode],
      ),
      queryAll<{ page_id: string }>(
        db,
        `SELECT p.id AS page_id FROM site_pages p
           LEFT JOIN seo_pages s ON s.page_id = p.id AND s.locale = ? AND s.status <> 'archived'
          WHERE p.status <> 'archived' AND (s.page_id IS NULL OR trim(s.meta_title) = '' OR trim(s.meta_description) = '')`,
        [localeCode],
      ),
      queryAll<{ total: number }>(
        db,
        `SELECT (
           (SELECT COUNT(*) FROM restaurant_translations WHERE locale = ? AND (translation_status NOT IN ('reviewed', 'verified') OR needs_review = 1)) +
           (SELECT COUNT(*) FROM menu_category_translations t JOIN menu_categories c ON c.id = t.category_id WHERE t.locale = ? AND c.status <> 'archived' AND (t.translation_status NOT IN ('reviewed', 'verified') OR t.needs_review = 1)) +
           (SELECT COUNT(*) FROM menu_item_translations t JOIN menu_items i ON i.id = t.item_id WHERE t.locale = ? AND i.status <> 'archived' AND (t.translation_status NOT IN ('reviewed', 'verified') OR t.needs_review = 1)) +
           (SELECT COUNT(*) FROM menu_item_variant_translations t JOIN menu_item_variants v ON v.id = t.variant_id WHERE t.locale = ? AND v.status <> 'archived' AND (t.translation_status NOT IN ('reviewed', 'verified') OR t.needs_review = 1)) +
           (SELECT COUNT(*) FROM flavor_translations t JOIN flavors f ON f.id = t.flavor_id WHERE t.locale = ? AND f.status <> 'archived' AND (t.translation_status NOT IN ('reviewed', 'verified') OR t.needs_review = 1)) +
           (SELECT COUNT(*) FROM gallery_item_translations t JOIN gallery_items g ON g.id = t.gallery_id WHERE t.locale = ? AND g.status <> 'archived' AND (t.translation_status NOT IN ('reviewed', 'verified') OR t.needs_review = 1)) +
           (SELECT COUNT(*) FROM content_blocks WHERE locale = ? AND status <> 'archived' AND (translation_status NOT IN ('reviewed', 'verified') OR needs_review = 1)) +
           (SELECT COUNT(*) FROM seo_pages WHERE locale = ? AND status <> 'archived' AND (translation_status NOT IN ('reviewed', 'verified') OR needs_review = 1))
         ) AS total`,
        [localeCode, localeCode, localeCode, localeCode, localeCode, localeCode, localeCode, localeCode],
      ),
    ])
    if (missingCat.length > 0) issues.push(`locale:${localeCode}: ${missingCat.length} catégorie(s) sans traduction.`)
    if (missingItem.length > 0) issues.push(`locale:${localeCode}: ${missingItem.length} plat(s) sans traduction.`)
    if (missingVar.length > 0) issues.push(`locale:${localeCode}: ${missingVar.length} variante(s) sans traduction.`)
    if (missingFlavor.length > 0) issues.push(`locale:${localeCode}: ${missingFlavor.length} sauce(s) sans traduction.`)
    if (missingSeo.length > 0) issues.push(`locale:${localeCode}: métadonnées SEO manquantes pour ${missingSeo.map((s) => s.page_id).join(', ')}.`)
    const unreviewed = (unreviewedCountRows[0]?.total ?? 0) + unreviewedMedia.length
    if (unreviewed > 0) {
      issues.push(`locale:${localeCode}: ${unreviewed} traduction(s) en attente de validation explicite avant publication.`)
    }
  }
  const missingAlt = await queryAll<{ id: string }>(
    db,
    `SELECT m.id FROM media_assets m
       LEFT JOIN media_asset_translations t ON t.asset_id = m.id AND t.locale = 'fr'
      WHERE m.status IN ('staging', 'published')
        AND m.is_decorative = 0
        AND (t.alt_text IS NULL OR TRIM(t.alt_text) = '')
      LIMIT 20`,
  )
  if (missingAlt.length > 0) {
    warnings.push(`${missingAlt.length} média(s) sans texte alternatif: ${missingAlt.map((row) => row.id).join(', ')}.`)
  }

  for (const mediaId of mediaIds) {
    const asset = media.find((entry) => entry.id === mediaId)
    if (!asset) {
      issues.push(`Média référencé introuvable ou archivé: ${mediaId}.`)
      continue
    }
    if (asset.status === 'staging') {
      warnings.push(`Le média ${mediaId} sera publié avec cette version.`)
    }
  }
  const heroBlock = blocks.find((block) => block.block_key === 'hero')
  if (heroBlock) {
    const data = contentBlockDataSchemaFor('hero').safeParse(parseJsonObject(heroBlock.data_json))
    const heroData = data.success ? (data.data as { imageAssetId?: string | null }) : null
    const assetId = heroData?.imageAssetId ?? null
    if (assetId && !media.some((asset) => asset.id === assetId)) {
      issues.push('L’image d’accueil référence un média introuvable ou archivé.')
    }
  }

  for (const draft of drafts) {
    if (draft.entity_type === 'locale' || draft.entity_type.endsWith('_translation')) {
      captured.push({ type: draft.entity_type, id: draft.entity_id, version: draft.version })
      continue
    }
    const table = TABLES[draft.entity_type]
    if (!table) {
      issues.push(`Type de modification non pris en charge: ${draft.entity_type}.`)
      continue
    }
    const where = whereForEntity(draft.entity_type, draft.entity_id)
    const rows = await queryAll<{ status: string; version: number }>(
      db,
      `SELECT status, version FROM ${table} WHERE ${where.sql} LIMIT 1`,
      where.params,
    )
    const row = rows[0]
    if (!row) {
      issues.push(`Modification orpheline: ${draft.entity_type}:${draft.entity_id}.`)
      continue
    }
    const allowedStatuses =
      draft.entity_type === 'media_asset'
        ? ['staging', 'published', 'archived']
        : ['draft', 'published', 'archived']
    if (Number(row.version) !== draft.version || !allowedStatuses.includes(row.status)) {
      issues.push(`Version de modification incohérente: ${draft.entity_type}:${draft.entity_id}.`)
      continue
    }
    captured.push({ type: draft.entity_type, id: draft.entity_id, version: draft.version })
  }

  const unverifiedHours = hours.filter((hour) => hour.is_verified !== 1).length
  if (unverifiedHours > 0) {
    warnings.push(`${unverifiedHours} horaire(s) non vérifié(s): ils seront masqués sur le site public.`)
  }
  const unverifiedFacts = facts.filter((fact) => fact.status !== 'verified').length
  if (unverifiedFacts > 0) {
    warnings.push(`${unverifiedFacts} fait(s) non vérifié(s): ils resteront exclus des données structurées.`)
  }

  return { ok: issues.length === 0, issues, warnings, captured }
}

function buildPublishedSiteUnused(_value: unknown): void {
  // The call above is made for its validation side effect; this no-op keeps the
  // intent explicit without retaining the full snapshot in memory.
}
