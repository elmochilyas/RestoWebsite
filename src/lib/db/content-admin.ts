import { DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import {
  contentBlockDataSchemaFor,
  type ContentBlockUpdateInput,
  type GalleryItemArchiveInput,
  type FlavorUpdateInput,
  type GalleryItemUpdateInput,
  type ReviewUpdateInput,
  type SeoPageUpdateInput,
} from '../contracts/content-admin'
import { httpsUrlSchema, PUBLIC_CANONICAL_PATHS } from '../contracts/schemas'
import {
  auditStatement,
  changed,
  draftStatement,
  getRow,
  revisionStatement,
  type AdminActor,
} from './menu-admin'
import { MenuNotFoundError, MenuValidationError } from './menu-errors'
import { clearMediaReferences, prepareMediaReferences } from './media-references'
import { queryAll } from './read'
import { DataConflictError, type D1Database, type D1PreparedStatement } from './types'

interface ContentBlockRow {
  id: string
  block_key: string
  locale: string
  data_json: string
  status: string
  version: number
}

interface FlavorRow {
  id: string
  sort_order: number
  image_asset_id: string | null
  status: string
  version: number
}

interface TranslationRow {
  flavor_id?: string
  gallery_id?: string
  locale: string
  name?: string
  tagline?: string
  image_alt?: string
  alt_text?: string
  caption?: string
  title?: string
  subtitle?: string
}

interface ReviewRow {
  id: string
  quote: string
  reviewer: string
  source_url: string
  topic: string
  author_label: string
  rating: number
  is_verified: number
  status: string
  version: number
}

interface GalleryRow {
  id: string
  asset_id: string
  aspect: string
  layout_role: string
  object_position: string
  zoom: number
  kind: string
  sort_order: number
  status: string
  version: number
}

interface SeoRow {
  social_image_asset_id: string | null
  page_id: string
  locale: string
  meta_title: string
  meta_description: string
  canonical_path: string
  robots: string
  social_title: string
  social_description: string
  is_verified: number
  status: string
  version: number
}

export interface AdminContentState {
  locale: string
  blocks: Array<{
    id: string
    key: string
    data: Record<string, unknown>
    status: string
    version: number
    hasUnpublishedChanges: boolean
  }>
  flavors: Array<{
    id: string
    sortOrder: number
    imageAssetId: string | null
    name: string
    tagline: string
    imageAlt: string
    status: string
    version: number
    hasUnpublishedChanges: boolean
  }>
  reviews: Array<{
    id: string
    quote: string
    reviewer: string
    sourceUrl: string
    topic: string
    authorLabel: string
    rating: number
    isVerified: boolean
    status: string
    version: number
    hasUnpublishedChanges: boolean
  }>
  gallery: Array<{
    id: string
    assetId: string
    aspect: string
    layoutRole: string
    objectPosition: string
    zoom: number
    kind: string
    sortOrder: number
    alt: string
    caption: string
    title: string
    subtitle: string
    status: string
    version: number
    hasUnpublishedChanges: boolean
  }>
  seo: Array<{
    pageId: string
    locale: string
    metaTitle: string
    metaDescription: string
    canonicalPath: string
    robots: string
    socialTitle: string
    socialDescription: string
    isVerified: boolean
    socialImageAssetId: string | null
    status: string
    version: number
    hasUnpublishedChanges: boolean
  }>
  pendingFacts: Array<{ id: string; fieldName: string; reason: string; status: string }>
}

function parseData(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

const BLOCK_MEDIA_FIELDS = ['imageAssetId', 'posterAssetId', 'videoAssetId', 'assetId'] as const

function blockMediaReferences(blockKey: string, data: Record<string, unknown>) {
  return BLOCK_MEDIA_FIELDS.flatMap((field) => {
    const value = data[field]
    return typeof value === 'string' && value.startsWith('media-')
      ? [{ assetId: value, field, surface: blockKey }]
      : []
  })
}

function pickTranslation(rows: TranslationRow[] | undefined, locale: string, field: keyof TranslationRow): string {
  const row = rows?.find((candidate) => candidate.locale === locale)
    ?? rows?.find((candidate) => candidate.locale === DEFAULT_LOCALE)
    ?? rows?.[0]
  const value = row?.[field]
  return typeof value === 'string' ? value : ''
}

export async function readAdminContent(
  db: D1Database,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<AdminContentState> {
  const [blocks, flavors, flavorTranslations, reviews, gallery, galleryTranslations, seo, facts, drafts] =
    await Promise.all([
      queryAll<ContentBlockRow>(db, `SELECT * FROM content_blocks ORDER BY page_id, sort_order, id`),
      queryAll<FlavorRow>(db, `SELECT * FROM flavors ORDER BY sort_order, id`),
      queryAll<TranslationRow>(db, `SELECT * FROM flavor_translations ORDER BY locale`),
      queryAll<ReviewRow>(db, `SELECT * FROM reviews ORDER BY sort_order, id`),
      queryAll<GalleryRow>(db, `SELECT * FROM gallery_items ORDER BY sort_order, id`),
      queryAll<TranslationRow>(db, `SELECT * FROM gallery_item_translations ORDER BY locale`),
      queryAll<SeoRow>(db, `SELECT * FROM seo_pages ORDER BY page_id, locale`),
      queryAll<{ id: string; field_name: string; reason: string; status: string }>(
        db,
        `SELECT id, field_name, notes AS reason, status FROM business_fact_verifications
          WHERE status <> 'verified' ORDER BY entity_type, entity_id, field_name`,
      ),
      queryAll<{ entity_type: string; entity_id: string }>(db, `SELECT entity_type, entity_id FROM admin_draft_changes`),
    ])

  const draftKeys = new Set(drafts.map((row) => `${row.entity_type}:${row.entity_id}`))
  const flavorRows = flavorTranslations.filter((row) => row.flavor_id)
  const galleryRows = galleryTranslations.filter((row) => row.gallery_id)

  return {
    locale,
    blocks: blocks.map((block) => ({
      id: block.id,
      key: block.block_key,
      locale: block.locale,
      data: parseData(block.data_json),
      status: block.status,
      version: Number(block.version),
      hasUnpublishedChanges: draftKeys.has(`content_block:${block.id}`),
    })),
    flavors: flavors.map((flavor) => ({
      id: flavor.id,
      sortOrder: Number(flavor.sort_order),
      imageAssetId: flavor.image_asset_id,
      name: pickTranslation(flavorRows.filter((row) => row.flavor_id === flavor.id), locale, 'name'),
      tagline: pickTranslation(flavorRows.filter((row) => row.flavor_id === flavor.id), locale, 'tagline'),
      imageAlt: pickTranslation(flavorRows.filter((row) => row.flavor_id === flavor.id), locale, 'image_alt'),
      status: flavor.status,
      version: Number(flavor.version),
      hasUnpublishedChanges: draftKeys.has(`flavor:${flavor.id}`),
    })),
    reviews: reviews.map((review) => ({
      id: review.id,
      quote: review.quote,
      reviewer: review.reviewer,
      sourceUrl: review.source_url,
      topic: review.topic,
      authorLabel: review.author_label,
      rating: Number(review.rating),
      isVerified: review.is_verified === 1,
      status: review.status,
      version: Number(review.version),
      hasUnpublishedChanges: draftKeys.has(`review:${review.id}`),
    })),
    gallery: gallery.map((item) => ({
      id: item.id,
      assetId: item.asset_id,
      aspect: item.aspect,
      layoutRole: item.layout_role,
      objectPosition: item.object_position,
      zoom: Number(item.zoom),
      kind: item.kind,
      sortOrder: Number(item.sort_order),
      alt: pickTranslation(galleryRows.filter((row) => row.gallery_id === item.id), locale, 'alt_text'),
      caption: pickTranslation(galleryRows.filter((row) => row.gallery_id === item.id), locale, 'caption'),
      title: pickTranslation(galleryRows.filter((row) => row.gallery_id === item.id), locale, 'title'),
      subtitle: pickTranslation(galleryRows.filter((row) => row.gallery_id === item.id), locale, 'subtitle'),
      status: item.status,
      version: Number(item.version),
      hasUnpublishedChanges: draftKeys.has(`gallery_item:${item.id}`),
    })),
    seo: seo.map((row) => ({
      pageId: row.page_id,
      locale: row.locale,
      metaTitle: row.meta_title,
      metaDescription: row.meta_description,
      canonicalPath: row.canonical_path,
      robots: row.robots,
      socialTitle: row.social_title ?? '',
      socialDescription: row.social_description ?? '',
      isVerified: row.is_verified === 1,
      socialImageAssetId: row.social_image_asset_id,
      status: row.status,
      version: Number(row.version),
      hasUnpublishedChanges: draftKeys.has(`seo_page:${row.page_id}:${row.locale}`),
    })),
    pendingFacts: facts.map((fact) => ({
      id: fact.id,
      fieldName: fact.field_name,
      reason: fact.reason,
      status: fact.status,
    })),
  }
}

async function assertMediaReference(db: D1Database, assetId: string): Promise<void> {
  const media = await getRow<{ id: string; kind: string; status: string }>(
    db,
    `SELECT id, kind, status FROM media_assets WHERE id = ? LIMIT 1`,
    [assetId],
  )
  if (!media || media.status === 'archived' || media.kind !== 'image') {
    throw new MenuValidationError('Référence de média invalide.')
  }
}

function upsertTranslation(
  db: D1Database,
  table: string,
  foreignKey: string,
  id: string,
  locale: string,
  columns: Record<string, string>,
  now: string,
): D1PreparedStatement[] {
  const keys = Object.keys(columns)
  const updates = keys.map((key) => `${key} = excluded.${key}`).join(',\n')
  const status = locale === DEFAULT_LOCALE ? 'reviewed' : 'machine'
  const needsReview = locale === DEFAULT_LOCALE ? 0 : 1
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO ${table} (${foreignKey}, locale, ${keys.join(', ')}, translation_status, needs_review, version, updated_at)
         VALUES (?, ?, ${keys.map(() => '?').join(', ')}, ?, ?, 1, ?)
         ON CONFLICT(${foreignKey}, locale) DO UPDATE SET
           ${updates},
           translation_status = excluded.translation_status,
           needs_review = excluded.needs_review,
           version = ${table}.version + 1,
           updated_at = excluded.updated_at`,
      )
      .bind(id, locale, ...keys.map((key) => columns[key] ?? ''), status, needsReview, now),
  ]
  if (locale === DEFAULT_LOCALE) {
    statements.push(
      db
        .prepare(
          `UPDATE ${table}
              SET needs_review = 1, updated_at = ?
            WHERE ${foreignKey} = ? AND locale <> ?`,
        )
        .bind(now, id, DEFAULT_LOCALE),
    )
  }
  return statements
}

export async function updateContentBlock(
  db: D1Database,
  blockId: string,
  input: ContentBlockUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<ContentBlockRow>(
    db,
    `SELECT id, block_key, locale, data_json, status, version FROM content_blocks WHERE id = ? LIMIT 1`,
    [blockId],
  )
  if (!current) throw new MenuNotFoundError('Bloc introuvable.')
  if (current.block_key !== input.blockKey) throw new MenuValidationError('Type de bloc incohérent.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Le bloc a été modifié entre-temps. Rechargez la page.')
  }
  const parsed = contentBlockDataSchemaFor(input.blockKey).parse(input.data)
  const mediaStatements = await prepareMediaReferences(
    db,
    'content_block',
    blockId,
    blockMediaReferences(input.blockKey, parsed as Record<string, unknown>),
  )
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE content_blocks SET data_json = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(JSON.stringify(parsed), nextVersion, now, blockId, input.expectedVersion),
    ...mediaStatements,
    draftStatement(db, 'content_block', blockId, nextVersion, actor, 'content.block.update', now),
    revisionStatement(db, actor, 'content_block', blockId, current.locale, 'content.block.update', parseData(current.data_json), parsed, now),
    auditStatement(db, actor, 'content.block.update', 'content_block', blockId, 'success', { blockKey: current.block_key }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Le bloc a été modifié entre-temps.')
  return { id: blockId, version: nextVersion }
}

export async function updateFlavor(
  db: D1Database,
  id: string,
  input: FlavorUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<FlavorRow>(
    db,
    `SELECT id, sort_order, image_asset_id, status, version FROM flavors WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Sauce introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('La sauce a été modifiée entre-temps. Rechargez la page.')
  }
  if (input.imageAssetId) await assertMediaReference(db, input.imageAssetId)
  const mediaStatements = await prepareMediaReferences(
    db,
    'flavor',
    id,
    input.imageAssetId ? [{ assetId: input.imageAssetId, field: 'image', surface: 'sauces' }] : [],
    ['image'],
  )
  const translationRows = await queryAll<TranslationRow>(db, `SELECT * FROM flavor_translations WHERE flavor_id = ?`, [id])
  const before = Object.fromEntries(translationRows.map((row) => [row.locale, {
    name: row.name ?? '',
    tagline: row.tagline ?? '',
    imageAlt: row.image_alt ?? '',
  }]))
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE flavors SET sort_order = ?, image_asset_id = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(input.sortOrder, input.imageAssetId, nextVersion, now, id, input.expectedVersion),
    ...mediaStatements,
  ]
  for (const [locale, value] of Object.entries(input.translations)) {
    statements.push(...upsertTranslation(db, 'flavor_translations', 'flavor_id', id, locale, {
      name: value.name ?? '',
      tagline: value.tagline ?? '',
      image_alt: value.imageAlt ?? '',
    }, now))
  }
  statements.push(
    draftStatement(db, 'flavor', id, nextVersion, actor, 'content.flavor.update', now),
    revisionStatement(db, actor, 'flavor', id, '', 'content.flavor.update', before, input.translations, now),
    auditStatement(db, actor, 'content.flavor.update', 'flavor', id, 'success', {}, now),
  )
  const results = await db.batch(statements)
  if (!changed(results[0])) throw new DataConflictError('La sauce a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function updateReview(
  db: D1Database,
  id: string,
  input: ReviewUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<ReviewRow>(
    db,
    `SELECT id, quote, reviewer, source_url, topic, author_label, rating, is_verified, status, version FROM reviews WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Avis introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('L’avis a été modifié entre-temps. Rechargez la page.')
  }
  httpsUrlSchema.parse(input.sourceUrl)
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE reviews SET quote = ?, reviewer = ?, source_url = ?, topic = ?, author_label = ?, rating = ?, is_verified = ?,
                status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(input.quote, input.reviewer, input.sourceUrl, input.topic, input.authorLabel, input.rating, input.isVerified ? 1 : 0,
        nextVersion, now, id, input.expectedVersion),
    draftStatement(db, 'review', id, nextVersion, actor, 'content.review.update', now),
    revisionStatement(db, actor, 'review', id, '', 'content.review.update', {
      quote: current.quote, reviewer: current.reviewer, sourceUrl: current.source_url,
    }, { quote: input.quote, reviewer: input.reviewer, sourceUrl: input.sourceUrl }, now),
    auditStatement(db, actor, 'content.review.update', 'review', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('L’avis a été modifié entre-temps.')
  return { id, version: nextVersion }
}

export async function updateGalleryItem(
  db: D1Database,
  id: string,
  input: GalleryItemUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<GalleryRow>(
    db,
    `SELECT id, asset_id, aspect, layout_role, object_position, zoom, kind, sort_order, status, version
       FROM gallery_items WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Élément de galerie introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('La galerie a été modifiée entre-temps. Rechargez la page.')
  }
  const mediaStatements = await prepareMediaReferences(
    db,
    'gallery_item',
    id,
    [{ assetId: input.assetId, field: input.kind === 'video_poster' ? 'videoPoster' : 'image', surface: 'galerie' }],
  )
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE gallery_items SET asset_id = ?, aspect = ?, layout_role = ?, object_position = ?, zoom = ?,
                kind = ?, sort_order = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(input.assetId, input.aspect, input.layoutRole, input.objectPosition, input.zoom, input.kind,
        input.sortOrder, nextVersion, now, id, input.expectedVersion),
    ...mediaStatements,
  ]
  for (const [locale, value] of Object.entries(input.translations)) {
    statements.push(...upsertTranslation(db, 'gallery_item_translations', 'gallery_id', id, locale, {
      alt_text: value.altText ?? '',
      caption: value.caption ?? '',
      title: value.title ?? '',
      subtitle: value.subtitle ?? '',
    }, now))
  }
  statements.push(
    draftStatement(db, 'gallery_item', id, nextVersion, actor, 'content.gallery.update', now),
    revisionStatement(db, actor, 'gallery_item', id, '', 'content.gallery.update', current, input, now),
    auditStatement(db, actor, 'content.gallery.update', 'gallery_item', id, 'success', {}, now),
  )
  const results = await db.batch(statements)
  if (!changed(results[0])) throw new DataConflictError('La galerie a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function archiveGalleryItem(
  db: D1Database,
  id: string,
  input: GalleryItemArchiveInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{ id: string; status: string; version: number }>(
    db,
    `SELECT id, status, version FROM gallery_items WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Gallery item not found.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('The gallery changed. Refresh the page and try again.')
  }
  if (current.status === 'archived') return { id, version: current.version }
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(`UPDATE gallery_items SET status = 'archived', version = ?, updated_at = ? WHERE id = ? AND version = ?`)
      .bind(nextVersion, now, id, input.expectedVersion),
    clearMediaReferences(db, 'gallery_item', id),
    draftStatement(db, 'gallery_item', id, nextVersion, actor, 'content.gallery.archive', now),
    revisionStatement(db, actor, 'gallery_item', id, '', 'content.gallery.archive', current, { status: 'archived' }, now),
    auditStatement(db, actor, 'content.gallery.archive', 'gallery_item', id, 'success', {}, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('The gallery changed. Refresh the page and try again.')
  return { id, version: nextVersion }
}

export async function updateSeoPage(
  db: D1Database,
  input: SeoPageUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const id = `${input.pageId}:${input.locale}`
  const current = await getRow<SeoRow>(
    db,
    `SELECT page_id, locale, meta_title, meta_description, canonical_path, robots, is_verified,
            social_title, social_description, social_image_asset_id, status, version
       FROM seo_pages WHERE page_id = ? AND locale = ? LIMIT 1`,
    [input.pageId, input.locale],
  )
  if (!current) throw new MenuNotFoundError('Page SEO introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Les métadonnées ont été modifiées entre-temps.')
  }
  if (!PUBLIC_CANONICAL_PATHS.includes(input.canonicalPath as (typeof PUBLIC_CANONICAL_PATHS)[number])) {
    throw new MenuValidationError('Seules les pages publiques réelles peuvent être canonicalisées.')
  }
  const socialImageAssetId =
    input.socialImageAssetId !== undefined
      ? input.socialImageAssetId
      : current.social_image_asset_id
  const mediaStatements = await prepareMediaReferences(
    db,
    'seo_page',
    id,
    socialImageAssetId
      ? [{ assetId: socialImageAssetId, field: 'socialImage', surface: `seo:${input.pageId}` }]
      : [],
    ['image'],
  )
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE seo_pages SET meta_title = ?, meta_description = ?, canonical_path = ?, robots = ?,
                social_title = ?, social_description = ?, social_image_asset_id = ?,
                status = 'draft', version = ?, updated_at = ?
          WHERE page_id = ? AND locale = ? AND version = ?`,
      )
      .bind(input.metaTitle, input.metaDescription, input.canonicalPath, input.robots,
        input.socialTitle ?? '', input.socialDescription ?? '', socialImageAssetId,
        nextVersion, now, input.pageId, input.locale, input.expectedVersion),
    ...mediaStatements,
    draftStatement(db, 'seo_page', id, nextVersion, actor, 'content.seo.update', now),
    revisionStatement(db, actor, 'seo_page', id, input.locale, 'content.seo.update',
      { ...current, socialImageAssetId: current.social_image_asset_id },
      { ...input, socialImageAssetId }, now),
    auditStatement(db, actor, 'content.seo.update', 'seo_page', id, 'success', { pageId: input.pageId }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Les métadonnées ont été modifiées entre-temps.')
  return { id, version: nextVersion }
}
