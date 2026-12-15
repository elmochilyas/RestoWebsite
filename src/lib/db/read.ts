import { publishedSiteSchema, type PublishedSite } from '../contracts/schemas'
import { contentBlockDataSchemaFor, contentBlockKeySchema } from '../contracts/content-admin'
import { DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import { sha256Hex } from './checksum'
import type {
  CloudflareEnv,
  D1Database,
  PublicationPointer,
  R2Bucket,
  R2ObjectMetadata,
} from './types'
import { SnapshotValidationError } from './types'

interface BaseRow {
  id: string
  status: string
  version: number
  created_at: string
  updated_at: string
}

interface LocaleRow {
  code: string
  is_published: number
  sort_order: number
}

interface LocalizedRow {
  locale: string
  version: number
  updated_at: string
}

interface RestaurantRow extends BaseRow {
  phone_display: string
  phone_normalized: string
  timezone: string
  default_locale: string
}

interface RestaurantTranslationRow extends LocalizedRow {
  restaurant_id: string
  name: string
  location_name: string
  city: string
  tagline: string
  address: string
  description: string
}

interface LinkRow extends BaseRow {
  kind: string
  url: string
  label: string
  is_verified: number
  verification_source: string
  verified_at: string | null
  needs_rechecking: number
}

interface HoursRow extends BaseRow {
  day_of_week: number
  period_index: number
  opens_minute: number | null
  closes_minute: number | null
  closes_next_day: number
  is_closed: number
  is_verified: number
  verification_source: string
  verified_at: string | null
  needs_rechecking: number
}

interface SpecialHoursRow extends BaseRow {
  date: string
  opens_minute: number | null
  closes_minute: number | null
  closes_next_day: number
  is_closed: number
  reason: string
  is_verified: number
  verification_source: string
  verified_at: string | null
  needs_rechecking: number
}

interface VerifiedFactRow {
  id: string
  entity_type: string
  entity_id: string
  field_name: string
  current_value: string
  source: string
  verified_at: string | null
  status: string
}

interface CategoryRow extends BaseRow {
  sort_order: number
}

interface CategoryTranslationRow extends LocalizedRow {
  category_id: string
  name: string
  display_name: string
  description: string
}

interface ItemRow extends BaseRow {
  category_id: string
  sort_order: number
  is_available: number
  serves_code: string
  portion_count: number | null
  image_asset_id: string | null
  price_needs_confirmation: number
}

interface ItemTranslationRow extends LocalizedRow {
  item_id: string
  name: string
  description: string
  serves_label: string
  badge: string
}

interface VariantRow extends BaseRow {
  item_id: string
  sort_order: number
  price_mad_minor: number
  is_available: number
  price_needs_confirmation: number
}

interface VariantTranslationRow extends LocalizedRow {
  variant_id: string
  name: string
}

interface FeaturedRow extends BaseRow {
  surface: string
  item_id: string
  sort_order: number
}

interface BlockRow extends BaseRow {
  page_id: string
  block_type: string
  block_key: string
  locale: string
  sort_order: number
  data_json: string
}

interface MediaRow extends BaseRow {
  kind: string
  public_key: string
  staging_key: string
  legacy_key: string
  placeholder_key: string
  sha256: string
  mime_type: string
  byte_size: number
  width: number | null
  height: number | null
  duration_ms: number | null
  verification_status: string
  provenance: string
  crop_json: string
}

interface MediaFileRow {
  id: string
  asset_id: string
  role: string
  kind: string
  width: number | null
  height: number | null
  mime_type: string
  byte_size: number
  sha256: string
  public_key: string
  is_primary: number
  sort_order: number
}

interface MediaTranslationRow extends LocalizedRow {
  asset_id: string
  alt_text: string
  caption: string
}

interface FlavorRow extends BaseRow {
  sort_order: number
  theme_json: string
  image_asset_id: string | null
}

interface FlavorTranslationRow extends LocalizedRow {
  flavor_id: string
  name: string
  tagline: string
  image_alt: string
}

interface ReviewRow extends BaseRow {
  source_id: string
  locale: string
  quote: string
  rating: number
  reviewer: string
  source: string
  date_label: string
  source_url: string
  topic: string
  author_label: string
  is_translated: number
  is_verified: number
  sort_order: number
}

interface GalleryRow extends BaseRow {
  asset_id: string
  aspect: string
  layout_role: string
  object_position: string
  zoom: number
  kind: string
  sort_order: number
}

interface GalleryTranslationRow extends LocalizedRow {
  gallery_id: string
  alt_text: string
  caption: string
  title: string
  subtitle: string
}

interface SeoRow extends LocalizedRow {
  page_id: string
  meta_title: string
  meta_description: string
  canonical_path: string
  robots: string
  social_title: string
  social_description: string
  social_image_asset_id: string | null
  structured_data_json: string
  is_verified: number
}

interface PublicationStateRow {
  id: string
  version: number
  snapshot_key: string
  checksum_sha256: string
  publication_state: string
  published_at: string
  published_by: string
  version_lock: number
}

export async function queryAll<T>(
  db: D1Database,
  sql: string,
  params: readonly (string | number | null)[] = [],
): Promise<T[]> {
  const result = await db.prepare(sql).bind(...params).all<T>()
  return result.results ?? []
}

function toBoolean(value: number | boolean | null | undefined): boolean {
  return value === 1 || value === true
}

function parseJsonObject(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // Invalid stored JSON must not become valid published content.
  }
  return {}
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const groupKey = key(row)
    const existing = map.get(groupKey)
    if (existing) existing.push(row)
    else map.set(groupKey, [row])
  }
  return map
}

function translationMap<T extends LocalizedRow>(
  rows: T[] | undefined,
  value: (row: T) => string,
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const row of rows ?? []) {
    result[row.locale] = value(row)
  }
  return result
}

export function validatePublishedSite(value: unknown): PublishedSite {
  const result = publishedSiteSchema.safeParse(value)
  if (!result.success) {
    const details = result.error.issues
      .slice(0, 12)
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ')
    throw new SnapshotValidationError(`Snapshot publié invalide: ${details}`)
  }
  return result.data
}

/**
 * Reads all published content with a fixed number of grouped D1 queries.
 * No N+1 query pattern is used, which keeps Workers Free CPU usage predictable.
 */
export async function buildPublishedSite(
  db: D1Database,
  locale: LocaleCode = DEFAULT_LOCALE,
  includeWorking = false,
  useStagingMediaPreview = includeWorking,
): Promise<PublishedSite> {
  const statusClause = includeWorking
    ? `status IN ('published', 'draft')`
    : `status = 'published'`
  const [
    localeRows,
    restaurantRows,
    restaurantTranslations,
    links,
    hours,
    specialHours,
    verifiedFacts,
    categories,
    categoryTranslations,
    items,
    itemTranslations,
    variants,
    variantTranslations,
    featured,
    blocks,
    media,
    mediaFiles,
    mediaTranslations,
    flavors,
    flavorTranslations,
    reviews,
    gallery,
    galleryTranslations,
    seo,
    publicationState,
  ] = await Promise.all([
    queryAll<LocaleRow>(db, `SELECT * FROM locales WHERE is_published = 1 ORDER BY sort_order, code`),
    queryAll<RestaurantRow>(db, `SELECT * FROM restaurant WHERE ${statusClause} LIMIT 1`),
    queryAll<RestaurantTranslationRow>(db, `SELECT * FROM restaurant_translations ORDER BY locale`),
    queryAll<LinkRow>(db, `SELECT * FROM restaurant_links WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<HoursRow>(db, `SELECT * FROM opening_hours WHERE ${statusClause} ORDER BY day_of_week, period_index`),
    queryAll<SpecialHoursRow>(db, `SELECT * FROM special_opening_hours WHERE ${statusClause} ORDER BY date, id`),
    queryAll<VerifiedFactRow>(
      db,
      `SELECT id, entity_type, entity_id, field_name, current_value, source, verified_at, status
         FROM business_fact_verifications
        WHERE status = 'verified' AND source <> '' AND verified_at IS NOT NULL
        ORDER BY entity_type, entity_id, field_name`,
    ),
    queryAll<CategoryRow>(db, `SELECT * FROM menu_categories WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<CategoryTranslationRow>(db, `SELECT * FROM menu_category_translations ORDER BY locale`),
    queryAll<ItemRow>(db, `SELECT * FROM menu_items WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<ItemTranslationRow>(db, `SELECT * FROM menu_item_translations ORDER BY locale`),
    queryAll<VariantRow>(db, `SELECT * FROM menu_item_variants WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<VariantTranslationRow>(db, `SELECT * FROM menu_item_variant_translations ORDER BY locale`),
    queryAll<FeaturedRow>(db, `SELECT * FROM featured_items WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<BlockRow>(db, `SELECT * FROM content_blocks WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<MediaRow>(
      db,
      `SELECT * FROM media_assets
        WHERE status IN (${includeWorking ? `'published', 'staging'` : `'published'`})
        ORDER BY id`,
    ),
    queryAll<MediaFileRow>(db, `SELECT * FROM media_asset_files ORDER BY asset_id, sort_order, role`),
    queryAll<MediaTranslationRow>(db, `SELECT * FROM media_asset_translations ORDER BY locale`),
    queryAll<FlavorRow>(db, `SELECT * FROM flavors WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<FlavorTranslationRow>(db, `SELECT * FROM flavor_translations ORDER BY locale`),
    queryAll<ReviewRow>(db, `SELECT * FROM reviews WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<GalleryRow>(db, `SELECT * FROM gallery_items WHERE ${statusClause} ORDER BY sort_order, id`),
    queryAll<GalleryTranslationRow>(db, `SELECT * FROM gallery_item_translations ORDER BY locale`),
    queryAll<SeoRow>(db, `SELECT * FROM seo_pages WHERE ${statusClause} ORDER BY page_id, locale`),
    queryAll<PublicationStateRow>(db, `SELECT * FROM publication_state WHERE id = 'current' LIMIT 1`),
  ])

  const primaryRestaurant = restaurantRows[0]
  if (!primaryRestaurant) {
    throw new SnapshotValidationError('Aucun restaurant publié trouvé.')
  }
  const currentPublication = publicationState[0]
  if (!currentPublication) {
    throw new SnapshotValidationError('État de publication introuvable.')
  }

  const restaurantTranslation =
    restaurantTranslations.find(
      (row) => row.restaurant_id === primaryRestaurant.id && row.locale === locale,
    ) ??
    restaurantTranslations.find((row) => row.restaurant_id === primaryRestaurant.id)

  if (!restaurantTranslation) {
    throw new SnapshotValidationError('Traduction du restaurant introuvable.')
  }

  const mediaById = new Map(media.map((row) => [row.id, row]))
  const mediaFilesByAsset = groupBy(mediaFiles, (row) => row.asset_id)
  const mediaTranslationsByAsset = groupBy(mediaTranslations, (row) => row.asset_id)
  const altByAsset = new Map<string, string>()
  for (const [assetId, rows] of mediaTranslationsByAsset) {
    altByAsset.set(
      assetId,
      rows.find((row) => row.locale === locale)?.alt_text ?? rows[0]?.alt_text ?? '',
    )
  }

  const mediaRef = (assetId: string | null | undefined) => {
    if (!assetId) return null
    const asset = mediaById.get(assetId)
    if (!asset) return null
    const files = (mediaFilesByAsset.get(asset.id) ?? [])
      .filter((file) => (includeWorking ? true : file.public_key !== ''))
      .sort((a, b) => b.sort_order - a.sort_order || a.role.localeCompare(b.role))
    const objectUrl = (file: MediaFileRow): string => {
      if (useStagingMediaPreview && asset.status === 'staging') {
        return `/api/media/${asset.id}/bytes?role=${encodeURIComponent(file.role)}`
      }
      return file.public_key.startsWith('public/') ? `/media/${file.public_key}` : file.public_key
    }
    const primary = files.find((file) => file.is_primary === 1) ?? files[0]
    const poster = files.find((file) => file.kind === 'poster')
    const crop = parseJsonObject(asset.crop_json)
    const assetTranslations = mediaTranslationsByAsset.get(asset.id) ?? []
    return {
      id: asset.id,
      kind: asset.kind === 'video' ? 'video' : 'image',
      publicKey: primary
        ? objectUrl(primary)
        : asset.public_key.startsWith('public/')
          ? `/media/${asset.public_key}`
          : asset.public_key,
      placeholderKey: asset.placeholder_key,
      altText: altByAsset.get(asset.id) ?? '',
      altTexts: translationMap(assetTranslations, (row) => row.alt_text),
      verificationStatus:
        asset.verification_status === 'verified'
          ? 'verified'
          : asset.verification_status === 'generated-placeholder'
            ? 'generated-placeholder'
            : 'unverified',
      width: asset.width,
      height: asset.height,
      durationMs: asset.duration_ms,
      mimeType: asset.mime_type,
      byteSize: asset.byte_size,
      provenance:
        asset.provenance === 'illustration' ||
        asset.provenance === 'restaurant-photo-unverified' ||
        asset.provenance === 'restaurant-photo-owner-confirmed'
          ? asset.provenance
          : 'temporary-placeholder',
      cropPreset: typeof crop.preset === 'string' ? crop.preset : 'original',
      variants: files.map((file) => ({
        role: file.role,
        publicKey: objectUrl(file),
        mimeType: file.mime_type,
        kind: file.kind === 'poster' ? 'poster' : file.kind === 'video' ? 'video' : 'image',
        width: file.width,
        height: file.height,
        byteSize: file.byte_size,
        sha256: file.sha256,
      })),
      posterKey: poster ? objectUrl(poster) : null,
    }
  }

  const categoryTranslationsByCategory = groupBy(categoryTranslations, (row) => row.category_id)
  const itemTranslationsByItem = groupBy(itemTranslations, (row) => row.item_id)
  const itemsByCategory = groupBy(items, (row) => row.category_id)
  const variantsByItem = groupBy(variants, (row) => row.item_id)
  const variantTranslationsByVariant = groupBy(variantTranslations, (row) => row.variant_id)

  const menuCategories = categories.map((category) => {
    const categoryRows = categoryTranslationsByCategory.get(category.id) ?? []
    const categoryItems = itemsByCategory.get(category.id) ?? []
    return {
      id: category.id,
      names: translationMap(categoryRows, (row) => row.name),
      displayNames: translationMap(categoryRows, (row) => row.display_name),
      descriptions: translationMap(categoryRows, (row) => row.description),
      sortOrder: category.sort_order,
      items: categoryItems.map((item) => {
        const translations = itemTranslationsByItem.get(item.id) ?? []
        const itemVariants = variantsByItem.get(item.id) ?? []
        return {
          id: item.id,
          categoryId: item.category_id,
          names: translationMap(translations, (row) => row.name),
          descriptions: translationMap(translations, (row) => row.description),
          servesLabels: translationMap(translations, (row) => row.serves_label),
          badges: translationMap(translations, (row) => row.badge),
          sortOrder: item.sort_order,
          isAvailable: toBoolean(item.is_available),
          portionCount: item.portion_count,
          image: mediaRef(item.image_asset_id),
          variants: itemVariants.map((variant) => ({
            id: variant.id,
            names: translationMap(
              variantTranslationsByVariant.get(variant.id),
              (row) => row.name,
            ),
            priceMadMinor: variant.price_mad_minor,
            sortOrder: variant.sort_order,
            isAvailable: toBoolean(variant.is_available),
            priceNeedsConfirmation: toBoolean(variant.price_needs_confirmation),
          })),
        }
      }),
    }
  })

  const flavorTranslationsByFlavor = groupBy(flavorTranslations, (row) => row.flavor_id)
  const galleryTranslationsByGallery = groupBy(galleryTranslations, (row) => row.gallery_id)

  const blockByKeyAndLocale = new Map<string, BlockRow>()
  for (const block of blocks) {
    const composite = `${block.block_key}:${block.locale}`
    if (!blockByKeyAndLocale.has(composite)) blockByKeyAndLocale.set(composite, block)
  }
  const blockDataFor = (key: string, blockLocale: string = locale): Record<string, unknown> => {
    const block =
      blockByKeyAndLocale.get(`${key}:${blockLocale}`) ??
      blockByKeyAndLocale.get(`${key}:${locale}`)
    if (!block) return {}
    const blockKey = contentBlockKeySchema.safeParse(key)
    if (!blockKey.success) return {}
    const result = contentBlockDataSchemaFor(blockKey.data).safeParse(parseJsonObject(block.data_json))
    return result.success ? (result.data as Record<string, unknown>) : {}
  }
  const restaurantServices = Array.isArray(blockDataFor('restaurant').services)
    ? blockDataFor('restaurant').services
    : []

  const restaurantTranslationsMap: Record<string, { name: string; locationName: string; city: string; tagline: string; address: string }> = {}
  for (const row of restaurantTranslations.filter((item) => item.restaurant_id === primaryRestaurant.id)) {
    restaurantTranslationsMap[row.locale] = {
      name: row.name,
      locationName: row.location_name,
      city: row.city,
      tagline: row.tagline,
      address: row.address,
    }
  }

  return validatePublishedSite({
    version: currentPublication.version,
    generatedAt: new Date().toISOString(),
    defaultLocale: primaryRestaurant.default_locale,
    supportedLocales:
      localeRows.length > 0 ? localeRows.map((row) => row.code) : [primaryRestaurant.default_locale],
    restaurant: {
      id: primaryRestaurant.id,
      name: restaurantTranslation.name,
      locationName: restaurantTranslation.location_name,
      city: restaurantTranslation.city,
      tagline: restaurantTranslation.tagline,
      address: restaurantTranslation.address,
      translations: restaurantTranslationsMap,
      phoneDisplay: primaryRestaurant.phone_display,
      phoneNormalized: primaryRestaurant.phone_normalized,
      timezone: primaryRestaurant.timezone,
      defaultLocale: primaryRestaurant.default_locale,
      links: links.map((link) => ({
        id: link.id,
        kind: link.kind,
        url: link.url,
        label: link.label,
        isVerified: toBoolean(link.is_verified),
        verificationSource: link.verification_source ?? '',
        verifiedAt: link.verified_at ?? null,
        needsRechecking: toBoolean(link.needs_rechecking),
      })),
      openingHours: hours.map((hour) => ({
        id: hour.id,
        dayOfWeek: hour.day_of_week,
        periodIndex: hour.period_index,
        opensMinute: hour.opens_minute,
        closesMinute: hour.closes_minute,
        closesNextDay: toBoolean(hour.closes_next_day),
        isClosed: toBoolean(hour.is_closed),
        isVerified: toBoolean(hour.is_verified),
        verificationSource: hour.verification_source ?? '',
        verifiedAt: hour.verified_at ?? null,
        needsRechecking: toBoolean(hour.needs_rechecking),
      })),
      specialHours: specialHours.map((hour) => ({
        id: hour.id,
        date: hour.date,
        opensMinute: hour.opens_minute,
        closesMinute: hour.closes_minute,
        closesNextDay: toBoolean(hour.closes_next_day),
        isClosed: toBoolean(hour.is_closed),
        reason: hour.reason,
        isVerified: toBoolean(hour.is_verified),
        verificationSource: hour.verification_source ?? '',
        verifiedAt: hour.verified_at ?? null,
        needsRechecking: toBoolean(hour.needs_rechecking),
      })),
      services: restaurantServices,
      verifiedFacts: verifiedFacts.map((fact) => ({
        fieldName: fact.field_name,
        value: fact.current_value,
        source: fact.source,
        verifiedAt: fact.verified_at ?? '',
      })),
    },
    menu: {
      categories: menuCategories,
      featuredItemIds: featured
        .filter((row) => row.surface === 'homepage')
        .map((row) => row.item_id),
    },
    contentBlocks: blocks.map((block) => ({
      id: block.id,
      pageId: block.page_id,
      blockType: block.block_type,
      blockKey: block.block_key,
      locale: block.locale,
      sortOrder: block.sort_order,
      data: blockDataFor(block.block_key, block.locale),
    })),
    flavors: flavors.map((flavor) => {
      const translations = flavorTranslationsByFlavor.get(flavor.id) ?? []
      return {
        id: flavor.id,
        names: translationMap(translations, (row) => row.name),
        taglines: translationMap(translations, (row) => row.tagline),
        imageAlts: translationMap(translations, (row) => row.image_alt),
        theme: parseJsonObject(flavor.theme_json),
        image: mediaRef(flavor.image_asset_id),
        sortOrder: flavor.sort_order,
      }
    }),
    reviews: reviews.map((review) => ({
      id: review.id,
      sourceId: review.source_id || review.id,
      locale: review.locale,
      quote: review.quote,
      rating: review.rating,
      reviewer: review.reviewer,
      source: review.source,
      sourceUrl: review.source_url,
      topic: review.topic,
      authorLabel: review.author_label,
      isTranslated: toBoolean(review.is_translated),
      isVerified: toBoolean(review.is_verified),
      sortOrder: review.sort_order,
    })),
    gallery: gallery
      .map((item) => {
        const asset = mediaRef(item.asset_id)
        if (!asset) return null
        const translations = galleryTranslationsByGallery.get(item.id) ?? []
        return {
          id: item.id,
          asset,
          aspect: item.aspect,
          layoutRole: item.layout_role,
          objectPosition: item.object_position,
          zoom: item.zoom,
          kind: item.kind,
          alts: translationMap(translations, (row) => row.alt_text),
          captions: translationMap(translations, (row) => row.caption),
          titles: translationMap(translations, (row) => row.title),
          subtitles: translationMap(translations, (row) => row.subtitle),
          sortOrder: item.sort_order,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null),
    // The publish snapshot must contain only public media in its inventory.
    // Staging rows stay available to mediaRef() for genuine content references,
    // but an unreferenced staging asset must never become a public media key.
    media: (useStagingMediaPreview ? media : media.filter((row) => row.status === 'published'))
      .map((row) => mediaRef(row.id))
      .filter((ref): ref is NonNullable<typeof ref> => ref !== null),
    seo: seo.map((row) => ({
      pageId: row.page_id,
      locale: row.locale,
      metaTitle: row.meta_title,
      metaDescription: row.meta_description,
      canonicalPath: row.canonical_path,
      robots: row.robots,
      structuredDataJson: row.structured_data_json,
      isVerified: toBoolean(row.is_verified),
      socialTitle: row.social_title ?? '',
      socialDescription: row.social_description ?? '',
      socialImage: mediaRef(row.social_image_asset_id),
    })),
    publication: {
      version: currentPublication.version,
      status: currentPublication.publication_state,
      snapshotKey: currentPublication.snapshot_key,
      publishedAt: currentPublication.published_at,
    },
  })
}

export async function getPublicationStateRow(db: D1Database): Promise<PublicationStateRow> {
  const rows = await queryAll<PublicationStateRow>(
    db,
    `SELECT * FROM publication_state WHERE id = 'current' LIMIT 1`,
  )
  const row = rows[0]
  if (!row) {
    throw new SnapshotValidationError('État de publication introuvable.')
  }
  return row
}

export function parsePublicationPointer(value: string | null): PublicationPointer | null {
  if (!value) return null
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object') return null
    const candidate = parsed as Partial<PublicationPointer>
    if (
      !Number.isInteger(candidate.version) ||
      typeof candidate.snapshotKey !== 'string' ||
      typeof candidate.checksumSha256 !== 'string' ||
      typeof candidate.publishedAt !== 'string'
    ) {
      return null
    }
    return candidate as PublicationPointer
  } catch {
    return null
  }
}

export async function readPointer(env: CloudflareEnv): Promise<PublicationPointer | null> {
  const kvPointer = env.PUBLICATION_STATE
    ? parsePublicationPointer(await env.PUBLICATION_STATE.get('current'))
    : null

  if (!env.DB) return kvPointer

  // D1 is authoritative for publication state. A stale KV pointer must never
  // mask a newer successful publication; a newer KV pointer is still attempted
  // first so a just-published snapshot is not briefly hidden by a lagging DB read.
  const state = await getPublicationStateRow(env.DB).catch(() => null)
  const dbPointer =
    state && state.snapshot_key && state.version >= 1
      ? {
          version: state.version,
          snapshotKey: state.snapshot_key,
          checksumSha256: state.checksum_sha256,
          publishedAt: state.published_at,
        }
      : null

  if (!kvPointer) return dbPointer
  if (!dbPointer) return kvPointer
  return dbPointer.version >= kvPointer.version ? dbPointer : kvPointer
}

// A validated immutable snapshot can be reused inside a Worker isolate. The
// cache key includes the pointer version, object key, expected checksum and
// stored object metadata, so a new publication, rollback or tampered object can
// never reuse previous content. The bound also keeps memory predictable on
// Workers Free.
const SNAPSHOT_CACHE_LIMIT = 3
const snapshotCache = new Map<string, PublishedSite>()

function snapshotCacheKey(
  pointer: PublicationPointer,
  object: R2ObjectMetadata,
): string {
  // The object metadata is part of the key so a tampered or replaced object is
  // never served from memory solely because the D1/KV pointer still matches.
  const storedChecksum = object.customMetadata?.checksumSha256 ?? ''
  return `${pointer.version}:${pointer.snapshotKey}:${pointer.checksumSha256}:${storedChecksum}:${object.size}`
}

async function readSnapshot(
  bucket: R2Bucket,
  pointer: PublicationPointer,
): Promise<PublishedSite> {
  const metadata = await bucket.head(pointer.snapshotKey)
  if (metadata) {
    const metadataKey = snapshotCacheKey(pointer, metadata)
    const metadataHit = snapshotCache.get(metadataKey)
    if (metadataHit) return metadataHit
  }

  const object = await bucket.get(pointer.snapshotKey)
  if (!object) {
    throw new SnapshotValidationError(`Snapshot introuvable: ${pointer.snapshotKey}`)
  }
  const cacheKey = snapshotCacheKey(pointer, object)
  const cached = snapshotCache.get(cacheKey)
  if (cached) return cached

  const text = await object.text()
  if ((await sha256Hex(text)) !== pointer.checksumSha256) {
    throw new SnapshotValidationError('La somme de contrôle du snapshot est invalide.')
  }
  const parsed: unknown = JSON.parse(text)
  const snapshot = validatePublishedSite(parsed)
  if (snapshot.version !== pointer.version) {
    throw new SnapshotValidationError('La version du snapshot ne correspond pas au pointeur.')
  }
  snapshotCache.set(cacheKey, snapshot)
  while (snapshotCache.size > SNAPSHOT_CACHE_LIMIT) {
    const oldest = snapshotCache.keys().next().value
    if (oldest === undefined) break
    snapshotCache.delete(oldest)
  }
  return snapshot
}

/**
 * Public read path: prefer the KV pointer, then fall back to previous published
 * versions stored in D1. A bad or missing snapshot never becomes live.
 */
export async function readCurrentPublishedSite(
  env: CloudflareEnv,
): Promise<PublishedSite | null> {
  if (!env.CONTENT_SNAPSHOTS) return null
  const bucket = env.CONTENT_SNAPSHOTS

  const pointer = await readPointer(env)
  if (pointer) {
    try {
      return await readSnapshot(bucket, pointer)
    } catch {
      // Continue to the version history below.
    }
  }

  if (!env.DB) return null
  const versions = await queryAll<{
    version: number
    snapshot_key: string
    checksum_sha256: string
    published_at: string
  }>(
    env.DB,
    `SELECT version, snapshot_key, checksum_sha256, published_at
       FROM publication_versions
      WHERE publication_state IN ('published', 'rolled-back')
      ORDER BY version DESC
      LIMIT 5`,
  )

  for (const row of versions) {
    try {
      return await readSnapshot(bucket, {
        version: row.version,
        snapshotKey: row.snapshot_key,
        checksumSha256: row.checksum_sha256,
        publishedAt: row.published_at,
      })
    } catch {
      // Try the next recent published version.
    }
  }
  return null
}
