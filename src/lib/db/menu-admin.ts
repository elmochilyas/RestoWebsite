import { DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import {
  type CategoryArchiveInput,
  type CategoryCreateInput,
  type CategoryUpdateInput,
  type DishCreateInput,
  type DishUpdateInput,
  type FeaturedSelectionInput,
  type MenuListQuery,
  type VariantCreateInput,
  type VariantUpdateInput,
} from '../contracts/menu-admin'
import { readContentPublicationReadiness } from './content-publication'
import { prepareMediaReferences } from './media-references'
import { getPublicationStateRow, queryAll } from './read'
import { DataConflictError, type D1Database, type D1PreparedStatement } from './types'
import { MenuNotFoundError, MenuValidationError } from './menu-errors'

export interface AdminActor {
  email: string
  correlationId: string
}

interface CategoryRow {
  id: string
  sort_order: number
  status: string
  version: number
  updated_at: string
  name: string | null
  display_name: string | null
  description: string | null
  dish_count: number | null
}

interface CategoryTranslationRow {
  category_id: string
  locale: LocaleCode
  name: string
  display_name: string
  description: string
}

interface DishRow {
  id: string
  category_id: string
  sort_order: number
  status: string
  is_available: number
  serves_code: string
  portion_count: number | null
  image_asset_id: string | null
  price_needs_confirmation: number
  version: number
  updated_at: string
  name: string | null
  description: string | null
  badge: string | null
  serves_label: string | null
  category_name: string | null
}

interface VariantRow {
  id: string
  item_id: string
  sort_order: number
  price_mad_minor: number
  status: string
  is_available: number
  price_needs_confirmation: number
  version: number
  name: string | null
}

interface TranslationRow {
  locale: string
  item_id?: string
  category_id?: string
  variant_id?: string
  name: string
  description?: string
  display_name?: string
  serves_label?: string
  badge?: string
}

interface MediaRow {
  id: string
  kind: string
  public_key: string
  placeholder_key: string
  mime_type: string
  verification_status: string
  status: string
  alt_text?: string | null
}

interface DraftChangeRow {
  entity_type: string
  entity_id: string
  version: number
}

export interface AdminVariantSummary {
  id: string
  itemId: string
  name: string
  priceMadMinor: number
  sortOrder: number
  status: string
  isAvailable: boolean
  version: number
  hasUnpublishedChanges: boolean
}

export interface AdminDishSummary {
  id: string
  categoryId: string
  categoryName: string
  name: string
  description: string
  badge: string
  servesLabel: string
  sortOrder: number
  status: string
  isAvailable: boolean
  portionCount: number | null
  imageAssetId: string | null
  version: number
  updatedAt: string
  variants: AdminVariantSummary[]
  hasUnpublishedChanges: boolean
}

export interface AdminCategorySummary {
  id: string
  name: string
  displayName: string
  description: string
  names: Record<string, string>
  displayNames: Record<string, string>
  descriptions: Record<string, string>
  sortOrder: number
  status: string
  version: number
  updatedAt: string
  dishCount: number
  hasUnpublishedChanges: boolean
}

export interface AdminMenuPage {
  items: AdminDishSummary[]
  categories: AdminCategorySummary[]
  pagination: { page: number; perPage: number; total: number; totalPages: number }
  publication: {
    version: number
    status: string
    publishedAt: string
    pendingChanges: number
  }
}

export interface AdminDishDetail {
  item: AdminDishSummary
  names: Record<string, string>
  descriptions: Record<string, string>
  servesLabels: Record<string, string>
  badges: Record<string, string>
  variants: AdminVariantSummary[]
  variantNames: Record<string, Record<string, string>>
  mediaAssets: Array<{
    id: string
    label: string
    status: string
    kind: string
    placeholder: string
    verificationStatus: string
  }>
  revisions: Array<{
    id: string
    action: string
    before: unknown
    after: unknown
    actorEmail: string
    createdAt: string
  }>
}

export interface FeaturedCandidate {
  id: string
  name: string
  categoryName: string
  priceMadMinor: number | null
  isAvailable: boolean
  eligible: boolean
  reason: string | null
  imageAssetId: string | null
}

export interface AdminFeaturedState {
  selectedIds: string[]
  candidates: FeaturedCandidate[]
  eligibilityIssueCount: number
}

interface PublicationReadiness {
  ok: boolean
  issues: string[]
  warnings: string[]
  captured: Array<{ type: string; id: string; version: number }>
}

export interface PendingChangeSummary {
  total: number
  categories: number
  dishes: number
  variants: number
  featured: number
  content: number
  restaurant: number
  media: number
}

function text(value: string | null | undefined): string {
  return typeof value === 'string' ? value : ''
}

function bool(value: number | boolean | null | undefined): boolean {
  return value === 1 || value === true
}

export function suffix(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 10)
}

export function recordId(prefix: string): string {
  return `${prefix}-${suffix()}`
}

export function auditStatement(
  db: D1Database,
  actor: AdminActor,
  action: string,
  targetType: string,
  targetId: string,
  outcome: 'success' | 'denied' | 'conflict' | 'error',
  metadata: Record<string, unknown>,
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO admin_audit_events
         (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      recordId('audit'),
      actor.email,
      action,
      targetType,
      targetId,
      outcome,
      actor.correlationId,
      JSON.stringify(metadata),
      now,
    )
}

export function revisionStatement(
  db: D1Database,
  actor: AdminActor,
  entityType: string,
  entityId: string,
  locale: string,
  action: string,
  before: unknown,
  after: unknown,
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO content_revisions
         (id, entity_type, entity_id, locale, action, before_json, after_json, actor_email, correlation_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      recordId('rev'),
      entityType,
      entityId,
      locale,
      action,
      JSON.stringify(before ?? {}),
      JSON.stringify(after ?? {}),
      actor.email,
      actor.correlationId,
      now,
    )
}

export function draftStatement(
  db: D1Database,
  entityType: string,
  entityId: string,
  version: number,
  actor: AdminActor,
  action: string,
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO admin_draft_changes
         (entity_type, entity_id, version, action, actor_email, changed_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(entity_type, entity_id) DO UPDATE SET
         version = excluded.version,
         action = excluded.action,
         actor_email = excluded.actor_email,
         changed_at = excluded.changed_at`,
    )
    .bind(entityType, entityId, version, action, actor.email, now)
}

export function changed(result: { meta?: { changes?: number } } | undefined): boolean {
  return (result?.meta?.changes ?? 0) === 1
}

async function assertUniqueId(db: D1Database, table: string, id: string): Promise<void> {
  const rows = await queryAll<{ id: string }>(
    db,
    `SELECT id FROM ${table} WHERE id = ? LIMIT 1`,
    [id],
  )
  if (rows.length > 0) {
    throw new MenuValidationError('Cet identifiant existe déjà.')
  }
}

export async function getRow<T>(db: D1Database, sql: string, params: readonly (string | number | null)[]): Promise<T | null> {
  const rows = await queryAll<T>(db, sql, params)
  return rows[0] ?? null
}

function uniqueIds(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length
}

function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

async function validateActiveCategory(db: D1Database, categoryId: string): Promise<CategoryRow> {
  const category = await getRow<CategoryRow>(
    db,
    `SELECT id, sort_order, status, version, updated_at FROM menu_categories WHERE id = ? LIMIT 1`,
    [categoryId],
  )
  if (!category) throw new MenuValidationError('Catégorie introuvable.')
  if (category.status === 'archived') throw new MenuValidationError('Cette catégorie est archivée.')
  return category
}

async function validateMediaReference(db: D1Database, assetId: string | null): Promise<void> {
  if (!assetId) return
  const asset = await getRow<MediaRow>(
    db,
    `SELECT id, kind, public_key, placeholder_key, status FROM media_assets WHERE id = ? LIMIT 1`,
    [assetId],
  )
  if (!asset || asset.status === 'archived' || asset.kind !== 'image') {
    throw new MenuValidationError('Référence d’image invalide.')
  }
  if (!asset.public_key && !/^\/media\/[a-z0-9._-]+$/i.test(asset.placeholder_key)) {
    throw new MenuValidationError('Référence d’image invalide.')
  }
}

function assertVariantShape(
  variants: Array<{ id?: string; names: Record<string, string>; sortOrder?: number }>,
): string[] {
  const ids = variants.map((variant) => variant.id ?? recordId('variant'))
  if (!uniqueIds(ids)) throw new MenuValidationError('Identifiants de prix en double.')
  const orders = variants.map((variant, index) => variant.sortOrder ?? index)
  if (!uniqueIds(orders.map(String))) {
    throw new MenuValidationError('Deux prix ne peuvent pas avoir le même ordre d’affichage.')
  }
  return ids
}

export async function countPendingChanges(db: D1Database): Promise<PendingChangeSummary> {
  const rows = await queryAll<{ entity_type: string; count: number }>(
    db,
    `SELECT entity_type, COUNT(*) AS count FROM admin_draft_changes GROUP BY entity_type`,
  )
  const summary: PendingChangeSummary = {
    total: 0,
    categories: 0,
    dishes: 0,
    variants: 0,
    featured: 0,
    content: 0,
    restaurant: 0,
    media: 0,
  }
  const contentTypes = new Set(['content_block', 'flavor', 'review', 'gallery_item', 'seo_page'])
  const restaurantTypes = new Set([
    'restaurant_details',
    'restaurant_link',
    'opening_hour',
    'special_hour',
    'business_fact',
  ])
  for (const row of rows) {
    const count = Number(row.count ?? 0)
    summary.total += count
    if (row.entity_type === 'menu_category') summary.categories = count
    if (row.entity_type === 'menu_item') summary.dishes = count
    if (row.entity_type === 'menu_variant') summary.variants = count
    if (row.entity_type === 'featured_item') summary.featured = count
    if (contentTypes.has(row.entity_type)) summary.content += count
    if (restaurantTypes.has(row.entity_type)) summary.restaurant += count
    if (row.entity_type === 'media_asset') summary.media += count
  }
  return summary
}

export async function readAdminMenu(
  db: D1Database,
  query: MenuListQuery,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<AdminMenuPage> {
  const where: string[] = []
  const filterParams: (string | number)[] = []

  if (query.q) {
    where.push(`(LOWER(COALESCE(it.name, '')) LIKE LOWER(?) ESCAPE '\\'
      OR LOWER(COALESCE(it.description, '')) LIKE LOWER(?) ESCAPE '\\')`)
    filterParams.push(`%${escapeLike(query.q)}%`, `%${escapeLike(query.q)}%`)
  }
  if (query.category !== 'all') {
    where.push(`i.category_id = ?`)
    filterParams.push(query.category)
  }
  if (query.availability !== 'all') {
    where.push(`i.is_available = ?`)
    filterParams.push(query.availability === 'available' ? 1 : 0)
  }
  if (query.status !== 'all') {
    where.push(`i.status = ?`)
    filterParams.push(query.status)
  }

  const clause = where.length > 0 ? `AND ${where.join(' AND ')}` : ''
  const offset = (query.page - 1) * query.perPage

  const [categoryRows, categoryTranslationRows, itemRows, countRows, publication, pending] = await Promise.all([
    queryAll<CategoryRow>(
      db,
      `SELECT c.id, c.sort_order, c.status, c.version, c.updated_at,
              fr.name, fr.display_name, fr.description,
              (SELECT COUNT(*) FROM menu_items i
                WHERE i.category_id = c.id AND i.status <> 'archived') AS dish_count
         FROM menu_categories c
         LEFT JOIN menu_category_translations fr
           ON fr.category_id = c.id AND fr.locale = ?
        ORDER BY c.sort_order, c.id`,
      [locale],
    ),
    queryAll<CategoryTranslationRow>(
      db,
      `SELECT category_id, locale, name, display_name, description
         FROM menu_category_translations`,
    ),
    queryAll<DishRow>(
      db,
      `SELECT i.id, i.category_id, i.sort_order, i.status, i.is_available, i.serves_code,
              i.portion_count, i.image_asset_id, i.price_needs_confirmation, i.version, i.updated_at,
              fr.name, fr.description, fr.badge, fr.serves_label,
              cf.name AS category_name
         FROM menu_items i
         LEFT JOIN menu_item_translations fr ON fr.item_id = i.id AND fr.locale = ?
         LEFT JOIN menu_category_translations cf ON cf.category_id = i.category_id AND cf.locale = ?
         LEFT JOIN menu_item_translations it ON it.item_id = i.id AND it.locale = ?
        WHERE 1 = 1 ${clause}
        ORDER BY i.sort_order, i.id
        LIMIT ? OFFSET ?`,
      [locale, locale, locale, ...filterParams, query.perPage, offset],
    ),
    queryAll<{ count: number }>(
      db,
      `SELECT COUNT(*) AS count
         FROM menu_items i
         LEFT JOIN menu_item_translations it ON it.item_id = i.id AND it.locale = ?
        WHERE 1 = 1 ${clause}`,
      [locale, ...filterParams],
    ),
    getPublicationStateRow(db),
    countPendingChanges(db),
  ])

  const itemIds = itemRows.map((row) => row.id)
  const variantRows = itemIds.length > 0
    ? await queryAll<VariantRow>(
        db,
        `SELECT v.id, v.item_id, v.sort_order, v.price_mad_minor, v.status, v.is_available,
                v.price_needs_confirmation, v.version, tr.name
           FROM menu_item_variants v
           LEFT JOIN menu_item_variant_translations tr
             ON tr.variant_id = v.id AND tr.locale = ?
          WHERE v.item_id IN (${itemIds.map(() => '?').join(',')}) AND v.status <> 'archived'
          ORDER BY v.item_id, v.sort_order, v.id`,
        [locale, ...itemIds],
      )
    : []
  const draftRows = await queryAll<DraftChangeRow>(
    db,
    `SELECT entity_type, entity_id, version FROM admin_draft_changes`,
  )
  const draftKeys = new Set(draftRows.map((row) => `${row.entity_type}:${row.entity_id}`))

  const variantsByItem = new Map<string, AdminVariantSummary[]>()
  for (const row of variantRows) {
    const list = variantsByItem.get(row.item_id) ?? []
    list.push({
      id: row.id,
      itemId: row.item_id,
      name: text(row.name) || 'Prix',
      priceMadMinor: Number(row.price_mad_minor),
      sortOrder: Number(row.sort_order),
      status: row.status,
      isAvailable: bool(row.is_available),
      version: Number(row.version),
      hasUnpublishedChanges: draftKeys.has(`menu_variant:${row.id}`),
    })
    variantsByItem.set(row.item_id, list)
  }

  const items = itemRows.map<AdminDishSummary>((row) => ({
    id: row.id,
    categoryId: row.category_id,
    categoryName: text(row.category_name) || text(row.id),
    name: text(row.name) || 'Sans nom',
    description: text(row.description),
    badge: text(row.badge),
    servesLabel: text(row.serves_label),
    sortOrder: Number(row.sort_order),
    status: row.status,
    isAvailable: bool(row.is_available),
    portionCount: row.portion_count === null ? null : Number(row.portion_count),
    imageAssetId: row.image_asset_id,
    version: Number(row.version),
    updatedAt: row.updated_at,
    variants: variantsByItem.get(row.id) ?? [],
    hasUnpublishedChanges:
      draftKeys.has(`menu_item:${row.id}`) ||
      (variantsByItem.get(row.id) ?? []).some((variant) => variant.hasUnpublishedChanges),
  }))

  const categoryTranslations = new Map<string, {
    names: Record<string, string>
    displayNames: Record<string, string>
    descriptions: Record<string, string>
  }>()
  for (const translation of categoryTranslationRows) {
    const localized = categoryTranslations.get(translation.category_id) ?? {
      names: {},
      displayNames: {},
      descriptions: {},
    }
    localized.names[translation.locale] = translation.name
    localized.displayNames[translation.locale] = translation.display_name
    localized.descriptions[translation.locale] = translation.description
    categoryTranslations.set(translation.category_id, localized)
  }

  const categories = categoryRows.map<AdminCategorySummary>((row) => {
    const localized = categoryTranslations.get(row.id) ?? {
      names: {},
      displayNames: {},
      descriptions: {},
    }
    const frName = text(row.name) || row.id
    const frDisplayName = text(row.display_name) || frName
    const frDescription = text(row.description)
    localized.names.fr ??= frName
    localized.displayNames.fr ??= frDisplayName
    localized.descriptions.fr ??= frDescription
    return {
      id: row.id,
      name: frName,
      displayName: frDisplayName,
      description: frDescription,
      names: localized.names,
      displayNames: localized.displayNames,
      descriptions: localized.descriptions,
      sortOrder: Number(row.sort_order),
      status: row.status,
      version: Number(row.version),
      updatedAt: row.updated_at,
      dishCount: Number(row.dish_count ?? 0),
      hasUnpublishedChanges: draftKeys.has(`menu_category:${row.id}`),
    }
  })

  const total = Number(countRows[0]?.count ?? 0)

  return {
    items,
    categories,
    pagination: {
      page: query.page,
      perPage: query.perPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.perPage)),
    },
    publication: {
      version: Number(publication.version),
      status: publication.publication_state,
      publishedAt: publication.published_at,
      pendingChanges: pending.total,
    },
  }
}

export async function readAdminDish(
  db: D1Database,
  id: string,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<AdminDishDetail | null> {
  const item = await getRow<DishRow>(
    db,
    `SELECT i.id, i.category_id, i.sort_order, i.status, i.is_available, i.serves_code,
            i.portion_count, i.image_asset_id, i.price_needs_confirmation, i.version, i.updated_at,
            fr.name, fr.description, fr.badge, fr.serves_label,
            cf.name AS category_name
       FROM menu_items i
       LEFT JOIN menu_item_translations fr ON fr.item_id = i.id AND fr.locale = ?
       LEFT JOIN menu_category_translations cf ON cf.category_id = i.category_id AND cf.locale = ?
      WHERE i.id = ? LIMIT 1`,
    [locale, locale, id],
  )
  if (!item) return null

  const [itemTranslations, variantRows, variantTranslations, mediaRows, revisions] = await Promise.all([
    queryAll<TranslationRow>(
      db,
      `SELECT locale, name, description, serves_label, badge FROM menu_item_translations WHERE item_id = ?`,
      [id],
    ),
    queryAll<VariantRow>(
      db,
      `SELECT id, item_id, sort_order, price_mad_minor, status, is_available,
              price_needs_confirmation, version
         FROM menu_item_variants WHERE item_id = ? AND status <> 'archived'
        ORDER BY sort_order, id`,
      [id],
    ),
    queryAll<TranslationRow & { variant_id: string }>(
      db,
      `SELECT tr.variant_id, tr.locale, tr.name
         FROM menu_item_variant_translations tr
         JOIN menu_item_variants v ON v.id = tr.variant_id
        WHERE v.item_id = ? AND v.status <> 'archived'`,
      [id],
    ),
    queryAll<MediaRow>(
      db,
      `SELECT m.id, m.kind, m.public_key, m.placeholder_key, m.status, m.verification_status, tr.alt_text
         FROM media_assets m
         LEFT JOIN media_asset_translations tr ON tr.asset_id = m.id AND tr.locale = ?
        WHERE m.status <> 'archived' AND m.kind = 'image'
        ORDER BY m.id`,
      [locale],
    ),
    queryAll<{
      id: string
      action: string
      before_json: string
      after_json: string
      actor_email: string
      created_at: string
    }>(
      db,
      `SELECT id, action, before_json, after_json, actor_email, created_at
         FROM content_revisions
        WHERE entity_type = 'menu_item' AND entity_id = ?
        ORDER BY created_at DESC LIMIT 10`,
      [id],
    ),
  ])

  const draftRows = await queryAll<DraftChangeRow>(
    db,
    `SELECT entity_type, entity_id, version, changed_at FROM admin_draft_changes`,
  )
  const draftMap = new Map(draftRows.map((row) => [`${row.entity_type}:${row.entity_id}`, row]))

  const names: Record<string, string> = {}
  const descriptions: Record<string, string> = {}
  const servesLabels: Record<string, string> = {}
  const badges: Record<string, string> = {}
  for (const row of itemTranslations) {
    names[row.locale] = row.name
    descriptions[row.locale] = row.description ?? ''
    servesLabels[row.locale] = row.serves_label ?? ''
    badges[row.locale] = row.badge ?? ''
  }

  const variantNames: Record<string, Record<string, string>> = {}
  for (const row of variantTranslations) {
    variantNames[row.variant_id] ??= {}
    variantNames[row.variant_id][row.locale] = row.name
  }

  const variants = variantRows.map<AdminVariantSummary>((row) => ({
    id: row.id,
    itemId: row.item_id,
    name: variantNames[row.id]?.[locale] ?? variantNames[row.id]?.fr ?? 'Prix',
    priceMadMinor: Number(row.price_mad_minor),
    sortOrder: Number(row.sort_order),
    status: row.status,
    isAvailable: bool(row.is_available),
    version: Number(row.version),
    hasUnpublishedChanges: draftMap.has(`menu_variant:${row.id}`),
  }))

  const summary: AdminDishSummary = {
    id: item.id,
    categoryId: item.category_id,
    categoryName: text(item.category_name) || item.category_id,
    name: text(item.name) || 'Sans nom',
    description: text(item.description),
    badge: text(item.badge),
    servesLabel: text(item.serves_label),
    sortOrder: Number(item.sort_order),
    status: item.status,
    isAvailable: bool(item.is_available),
    portionCount: item.portion_count === null ? null : Number(item.portion_count),
    imageAssetId: item.image_asset_id,
    version: Number(item.version),
    updatedAt: item.updated_at,
    variants,
    hasUnpublishedChanges:
      draftMap.has(`menu_item:${item.id}`) || variants.some((variant) => variant.hasUnpublishedChanges),
  }

  return {
    item: summary,
    names,
    descriptions,
    servesLabels,
    badges,
    variants,
    variantNames,
    mediaAssets: mediaRows.map((row) => ({
      id: row.id,
      label: text(row.alt_text) || row.id,
      status: row.status,
      kind: row.kind,
      placeholder: row.public_key || row.placeholder_key,
      verificationStatus: row.verification_status,
    })),
    revisions: revisions.map((row) => ({
      id: row.id,
      action: row.action,
      before: safeParse(row.before_json),
      after: safeParse(row.after_json),
      actorEmail: row.actor_email,
      createdAt: row.created_at,
    })),
  }
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    return {}
  }
}

export async function readAdminFeatured(
  db: D1Database,
  locale: LocaleCode = DEFAULT_LOCALE,
): Promise<AdminFeaturedState> {
  const [selected, items, variants, categories] = await Promise.all([
    queryAll<{ item_id: string }>(
      db,
      `SELECT item_id FROM featured_items
        WHERE surface = 'homepage' AND status <> 'archived'
        ORDER BY sort_order, id`,
    ),
    queryAll<DishRow>(
      db,
      `SELECT i.id, i.category_id, i.is_available, i.status, i.image_asset_id,
              fr.name, cf.name AS category_name
         FROM menu_items i
         LEFT JOIN menu_item_translations fr ON fr.item_id = i.id AND fr.locale = ?
         LEFT JOIN menu_category_translations cf ON cf.category_id = i.category_id AND cf.locale = ?
        WHERE i.status <> 'archived'
        ORDER BY i.sort_order, i.id`,
      [locale, locale],
    ),
    queryAll<{
      item_id: string
      price_mad_minor: number
      sort_order: number
      is_available: number
      status: string
    }>(
      db,
      `SELECT item_id, price_mad_minor, sort_order, is_available, status
         FROM menu_item_variants
        WHERE status <> 'archived'
        ORDER BY item_id, sort_order, id`,
    ),
    queryAll<{ id: string; status: string }>(
      db,
      `SELECT id, status FROM menu_categories WHERE status <> 'archived'`,
    ),
  ])

  const categoryStatus = new Map(categories.map((row) => [row.id, row.status]))
  const availableVariants = new Map<string, number>()
  const firstAvailablePrice = new Map<string, number>()
  for (const row of variants) {
    if (row.status !== 'published' && row.status !== 'draft') continue
    if (row.is_available !== 1) continue
    availableVariants.set(row.item_id, (availableVariants.get(row.item_id) ?? 0) + 1)
    if (!firstAvailablePrice.has(row.item_id)) {
      firstAvailablePrice.set(row.item_id, row.price_mad_minor)
    }
  }

  const candidates = items.map<FeaturedCandidate>((row) => {
    const reasons: string[] = []
    if (row.status !== 'published' && row.status !== 'draft') reasons.push('Le plat est archivé.')
    if (!bool(row.is_available)) reasons.push('Le plat est indisponible.')
    if (categoryStatus.get(row.category_id) !== 'published' && categoryStatus.get(row.category_id) !== 'draft') {
      reasons.push('La catégorie est indisponible.')
    }
    if ((availableVariants.get(row.id) ?? 0) === 0) reasons.push('Aucun prix disponible.')
    return {
      id: row.id,
      name: text(row.name) || row.id,
      categoryName: text(row.category_name) || row.category_id,
      priceMadMinor: firstAvailablePrice.get(row.id) ?? null,
      isAvailable: bool(row.is_available),
      eligible: reasons.length === 0,
      reason: reasons.length > 0 ? reasons.join(' ') : null,
      imageAssetId: row.image_asset_id ?? null,
    }
  })

  const selectedIds = selected.map((row) => row.item_id)
  return {
    selectedIds,
    candidates,
    eligibilityIssueCount: selectedIds.filter((id) => !candidates.find((item) => item.id === id)?.eligible).length,
  }
}

export async function readPublicationReadiness(db: D1Database): Promise<PublicationReadiness> {
  const [
    categories,
    items,
    variants,
    categoryTranslations,
    itemTranslations,
    variantTranslations,
    featured,
    media,
    contentReadiness,
  ] = await Promise.all([
      queryAll<{ id: string; status: string; version: number }>(
        db,
        `SELECT id, status, version FROM menu_categories WHERE status <> 'archived' ORDER BY sort_order, id`,
      ),
      queryAll<DishRow>(
        db,
        `SELECT i.id, i.category_id, i.status, i.is_available, i.image_asset_id, i.version,
                fr.name, fr.description
           FROM menu_items i
           LEFT JOIN menu_item_translations fr ON fr.item_id = i.id AND fr.locale = ?
          WHERE i.status <> 'archived'
          ORDER BY i.sort_order, i.id`,
        [DEFAULT_LOCALE],
      ),
      queryAll<VariantRow>(
        db,
        `SELECT id, item_id, sort_order, price_mad_minor, status, is_available, version
           FROM menu_item_variants WHERE status <> 'archived' ORDER BY item_id, sort_order, id`,
      ),
      queryAll<{ category_id: string; name: string }>(
        db,
        `SELECT category_id, name FROM menu_category_translations WHERE locale = ?`,
        [DEFAULT_LOCALE],
      ),
      queryAll<TranslationRow>(
        db,
        `SELECT item_id, name, description FROM menu_item_translations WHERE locale = ?`,
        [DEFAULT_LOCALE],
      ),
      queryAll<{ variant_id: string; name: string }>(
        db,
        `SELECT variant_id, name FROM menu_item_variant_translations WHERE locale = ?`,
        [DEFAULT_LOCALE],
      ),
      queryAll<{ id: string; item_id: string; status: string; version: number }>(
        db,
        `SELECT id, item_id, status, version FROM featured_items
          WHERE surface = 'homepage' AND status <> 'archived' ORDER BY sort_order, id`,
      ),
      queryAll<{ id: string; status: string; kind: string; public_key: string; placeholder_key: string }>(
        db,
        `SELECT id, status, kind, public_key, placeholder_key FROM media_assets`,
      ),
      readContentPublicationReadiness(db),
    ])

  const issues: string[] = []
  const warnings: string[] = []
  const captured: PublicationReadiness['captured'] = []
  const categoryIds = new Set(categories.map((row) => row.id))
  const categoryNames = new Map(categoryTranslations.map((row) => [row.category_id, row.name]))
  const itemNames = new Map(itemTranslations.map((row) => [row.item_id, row.name]))
  const itemDescriptions = new Map(itemTranslations.map((row) => [row.item_id, row.description]))
  const variantNames = new Map(variantTranslations.map((row) => [row.variant_id, row.name]))
  const variantsByItem = new Map<string, VariantRow[]>()
  for (const row of variants) {
    const list = variantsByItem.get(row.item_id) ?? []
    list.push(row)
    variantsByItem.set(row.item_id, list)
  }
  const mediaById = new Map(media.map((row) => [row.id, row]))

  for (const category of categories) {
    captured.push({ type: 'menu_category', id: category.id, version: Number(category.version) })
    if (!categoryNames.get(category.id)?.trim()) {
      issues.push(`La catégorie ${category.id} n’a pas de nom français.`)
    }
  }

  const activeItemIds = new Set(items.map((row) => row.id))
  for (const item of items) {
    captured.push({ type: 'menu_item', id: item.id, version: Number(item.version) })
    if (!categoryIds.has(item.category_id)) {
      issues.push(`Le plat ${itemNames.get(item.id) || item.id} appartient à une catégorie introuvable.`)
    }
    if (!itemNames.get(item.id)?.trim()) {
      issues.push(`Le plat ${item.id} n’a pas de nom français.`)
    }
    if (!itemDescriptions.get(item.id)?.trim()) {
      issues.push(`Le plat ${itemNames.get(item.id) || item.id} n’a pas de description française.`)
    }
    if (item.image_asset_id) {
      const asset = mediaById.get(item.image_asset_id)
      if (!asset || asset.status === 'archived' || asset.kind !== 'image') {
        warnings.push(`L’image du plat ${itemNames.get(item.id) || item.id} sera remplacée par un visuel de secours.`)
      }
    }
    const itemVariants = variantsByItem.get(item.id) ?? []
    for (const variant of itemVariants) {
      captured.push({ type: 'menu_variant', id: variant.id, version: Number(variant.version) })
      if (!variantNames.get(variant.id)?.trim()) {
        issues.push(`Un prix du plat ${itemNames.get(item.id) || item.id} n’a pas de libellé.`)
      }
      if (!Number.isSafeInteger(variant.price_mad_minor) || variant.price_mad_minor < 0) {
        issues.push(`Le prix du plat ${itemNames.get(item.id) || item.id} est invalide.`)
      }
    }
    if (itemVariants.length === 0) {
      issues.push(`Le plat ${itemNames.get(item.id) || item.id} n’a aucun prix.`)
    }
    const orders = itemVariants.map((variant) => String(variant.sort_order))
    if (!uniqueIds(orders)) {
      issues.push(`Les prix du plat ${itemNames.get(item.id) || item.id} ont un ordre en double.`)
    }
    const availableVariants = itemVariants.filter((row) => row.is_available === 1)
    if (bool(item.is_available) && availableVariants.length === 0) {
      issues.push(`Le plat ${itemNames.get(item.id) || item.id} est disponible mais aucun prix n’est disponible.`)
    }
  }

  const selectedItemIds = featured.map((row) => row.item_id)
  if (selectedItemIds.length !== 4 || !uniqueIds(selectedItemIds)) {
    issues.push('La page d’accueil doit sélectionner exactement quatre plats distincts.')
  }
  for (const row of featured) {
    captured.push({ type: 'featured_item', id: row.id, version: Number(row.version) })
    const item = items.find((candidate) => candidate.id === row.item_id)
    if (!activeItemIds.has(row.item_id) || !item) {
      issues.push('Un plat à la une n’existe plus dans le menu actif.')
      continue
    }
    if (!bool(item.is_available)) {
      issues.push(`Le plat à la une ${itemNames.get(item.id) || item.id} est indisponible.`)
    }
    if (!categoryIds.has(item.category_id)) {
      issues.push(`La catégorie d’un plat à la une est introuvable.`)
    }
    if ((variantsByItem.get(item.id) ?? []).every((variant) => variant.is_available !== 1)) {
      issues.push(`Le plat à la une ${itemNames.get(item.id) || item.id} n’a aucun prix disponible.`)
    }
  }

  issues.push(...contentReadiness.issues)
  warnings.push(...contentReadiness.warnings)
  captured.push(...contentReadiness.captured)

  return { ok: issues.length === 0, issues, warnings, captured }
}

export { readPublicationReadiness as validateMenuForPublication }
export type { PublicationReadiness }

export async function createCategory(
  db: D1Database,
  input: CategoryCreateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const id = input.id ?? `category-${suffix()}`
  await assertUniqueId(db, 'menu_categories', id)
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO menu_categories (id, sort_order, status, version, created_at, updated_at)
         VALUES (?, ?, 'draft', 1, ?, ?)`,
      )
      .bind(id, input.sortOrder, now, now),
    ...categoryTranslationStatements(db, id, input, now),
    draftStatement(db, 'menu_category', id, 1, actor, 'category.create', now),
    revisionStatement(db, actor, 'menu_category', id, '', 'category.create', {}, { id, sortOrder: input.sortOrder }, now),
    auditStatement(db, actor, 'category.create', 'menu_category', id, 'success', { id }, now),
  ]
  const results = await db.batch(statements)
  if (!changed(results[0])) throw new DataConflictError('La catégorie n’a pas pu être créée.')
  return { id, version: 1 }
}

function categoryTranslationStatements(
  db: D1Database,
  id: string,
  input: Pick<CategoryCreateInput, 'names' | 'displayNames' | 'descriptions'>,
  now: string,
): D1PreparedStatement[] {
  const locales = new Set<LocaleCode>([
    ...(Object.keys(input.names) as LocaleCode[]),
    ...(Object.keys(input.displayNames) as LocaleCode[]),
    ...(Object.keys(input.descriptions) as LocaleCode[]),
  ])
  const statements: D1PreparedStatement[] = []
  for (const locale of locales) {
    const status = locale === DEFAULT_LOCALE ? 'reviewed' : 'machine'
    const needsReview = locale === DEFAULT_LOCALE ? 0 : 1
    statements.push(
      db
        .prepare(
          `INSERT INTO menu_category_translations
             (category_id, locale, name, display_name, description, translation_status, needs_review, version, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(category_id, locale) DO UPDATE SET
             name = excluded.name,
             display_name = excluded.display_name,
             description = excluded.description,
             translation_status = excluded.translation_status,
             needs_review = excluded.needs_review,
             version = menu_category_translations.version + 1,
             updated_at = excluded.updated_at`,
        )
        .bind(
          id,
          locale,
          input.names[locale] ?? '',
          input.displayNames[locale] ?? '',
          input.descriptions[locale] ?? '',
          status,
          needsReview,
          now,
        ),
    )
  }
  if (locales.has(DEFAULT_LOCALE)) {
    statements.push(
      db
        .prepare(
          `UPDATE menu_category_translations
              SET needs_review = 1, updated_at = ?
            WHERE category_id = ? AND locale <> ?`,
        )
        .bind(now, id, DEFAULT_LOCALE),
    )
  }
  return statements
}

export async function updateCategory(
  db: D1Database,
  id: string,
  input: CategoryUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{ id: string; version: number; sort_order: number }>(
    db,
    `SELECT id, version, sort_order FROM menu_categories WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Catégorie introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('La catégorie a été modifiée entre-temps. Rechargez la page.')
  }
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_categories SET sort_order = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(input.sortOrder, nextVersion, now, id, input.expectedVersion),
    ...categoryTranslationStatements(db, id, input, now),
    draftStatement(db, 'menu_category', id, nextVersion, actor, 'category.update', now),
    revisionStatement(
      db,
      actor,
      'menu_category',
      id,
      '',
      'category.update',
      { sortOrder: current.sort_order, version: current.version },
      { sortOrder: input.sortOrder, version: nextVersion },
      now,
    ),
    auditStatement(db, actor, 'category.update', 'menu_category', id, 'success', { version: nextVersion }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('La catégorie a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function archiveCategory(
  db: D1Database,
  id: string,
  input: CategoryArchiveInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{ id: string; version: number }>(
    db,
    `SELECT id, version FROM menu_categories WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Catégorie introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('La catégorie a été modifiée entre-temps. Rechargez la page.')
  }
  const dishRows = await queryAll<{ id: string; version: number }>(
    db,
    `SELECT id, version FROM menu_items WHERE category_id = ? AND status <> 'archived'`,
    [id],
  )
  if (dishRows.length > 0 && !input.reassignCategoryId) {
    throw new MenuValidationError('Cette catégorie contient des plats. Déplacez-les ou archivez-les d’abord.')
  }
  if (input.reassignCategoryId) {
    if (input.reassignCategoryId === id) {
      throw new MenuValidationError('Choisissez une autre catégorie de destination.')
    }
    await validateActiveCategory(db, input.reassignCategoryId)
  }
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE menu_categories SET status = 'archived', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(nextVersion, now, id, input.expectedVersion),
    draftStatement(db, 'menu_category', id, nextVersion, actor, 'category.archive', now),
    revisionStatement(db, actor, 'menu_category', id, '', 'category.archive', { status: 'published' }, { status: 'archived' }, now),
    auditStatement(db, actor, 'category.archive', 'menu_category', id, 'success', {
      movedDishCount: dishRows.length,
      reassignCategoryId: input.reassignCategoryId,
    }, now),
  ]
  if (input.reassignCategoryId && dishRows.length > 0) {
    for (const row of dishRows) {
      statements.push(
        db
          .prepare(
            `UPDATE menu_items SET category_id = ?, version = version + 1, updated_at = ?
              WHERE id = ? AND status <> 'archived'`,
          )
          .bind(input.reassignCategoryId, now, row.id),
        draftStatement(db, 'menu_item', row.id, Number(row.version) + 1, actor, 'dish.category_move', now),
      )
    }
  }
  const results = await db.batch(statements)
  if (!changed(results[0])) throw new DataConflictError('La catégorie a été modifiée entre-temps.')
  return { id, version: nextVersion }
}

export async function restoreCategory(
  db: D1Database,
  id: string,
  expectedVersion: number,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{ id: string; version: number; status: string }>(
    db,
    `SELECT id, version, status FROM menu_categories WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Catégorie introuvable.')
  if (current.status !== 'archived') throw new MenuValidationError('Cette catégorie est déjà active.')
  if (current.version !== expectedVersion) throw new DataConflictError('La catégorie a changé entre-temps.')
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_categories SET status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(nextVersion, now, id, expectedVersion),
    draftStatement(db, 'menu_category', id, nextVersion, actor, 'category.restore', now),
    auditStatement(db, actor, 'category.restore', 'menu_category', id, 'success', { version: nextVersion }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('La catégorie a changé entre-temps.')
  return { id, version: nextVersion }
}

export async function reorderCategories(
  db: D1Database,
  ids: string[],
  actor: AdminActor,
): Promise<void> {
  if (!uniqueIds(ids)) throw new MenuValidationError('Ordre de catégories invalide.')
  const rows = await queryAll<{ id: string; version: number }>(
    db,
    `SELECT id, version FROM menu_categories WHERE status <> 'archived'`,
  )
  const byId = new Map(rows.map((row) => [row.id, row]))
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = []
  ids.forEach((id, index) => {
    const row = byId.get(id)
    if (!row) throw new MenuNotFoundError('Catégorie introuvable.')
    const nextVersion = Number(row.version) + 1
    statements.push(
      db
        .prepare(
          `UPDATE menu_categories SET sort_order = ?, status = 'draft', version = ?, updated_at = ?
            WHERE id = ? AND version = ? AND status <> 'archived'`,
        )
        .bind(index + 1, nextVersion, now, id, row.version),
      draftStatement(db, 'menu_category', id, nextVersion, actor, 'category.reorder', now),
    )
  })
  statements.push(
    auditStatement(db, actor, 'category.reorder', 'menu_category', 'menu', 'success', { count: ids.length }, now),
  )
  const results = await db.batch(statements)
  if (results.slice(0, ids.length).some((result) => !changed(result))) {
    throw new DataConflictError('L’ordre a changé entre-temps. Rechargez la page.')
  }
}

function dishTranslationStatements(
  db: D1Database,
  id: string,
  input: Pick<DishCreateInput, 'names' | 'descriptions' | 'servesLabels' | 'badges'>,
  now: string,
): D1PreparedStatement[] {
  const locales = new Set<LocaleCode>([
    ...(Object.keys(input.names) as LocaleCode[]),
    ...(Object.keys(input.descriptions) as LocaleCode[]),
    ...(Object.keys(input.servesLabels) as LocaleCode[]),
    ...(Object.keys(input.badges) as LocaleCode[]),
  ])
  const statements: D1PreparedStatement[] = []
  for (const locale of locales) {
    const status = locale === DEFAULT_LOCALE ? 'reviewed' : 'machine'
    const needsReview = locale === DEFAULT_LOCALE ? 0 : 1
    statements.push(
      db
        .prepare(
          `INSERT INTO menu_item_translations
             (item_id, locale, name, description, serves_label, badge, translation_status, needs_review, version, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(item_id, locale) DO UPDATE SET
             name = excluded.name,
             description = excluded.description,
             serves_label = excluded.serves_label,
             badge = excluded.badge,
             translation_status = excluded.translation_status,
             needs_review = excluded.needs_review,
             version = menu_item_translations.version + 1,
             updated_at = excluded.updated_at`,
        )
        .bind(
          id,
          locale,
          input.names[locale] ?? '',
          input.descriptions[locale] ?? '',
          input.servesLabels[locale] ?? '',
          input.badges[locale] ?? '',
          status,
          needsReview,
          now,
        ),
    )
  }
  if (locales.has(DEFAULT_LOCALE)) {
    statements.push(
      db
        .prepare(
          `UPDATE menu_item_translations
              SET needs_review = 1, updated_at = ?
            WHERE item_id = ? AND locale <> ?`,
        )
        .bind(now, id, DEFAULT_LOCALE),
    )
  }
  return statements
}

function variantTranslationStatements(
  db: D1Database,
  id: string,
  names: Record<string, string>,
  now: string,
): D1PreparedStatement[] {
  const statements = Object.entries(names).map(([locale, name]) => {
    const status = locale === DEFAULT_LOCALE ? 'reviewed' : 'machine'
    const needsReview = locale === DEFAULT_LOCALE ? 0 : 1
    return db
      .prepare(
        `INSERT INTO menu_item_variant_translations
           (variant_id, locale, name, translation_status, needs_review, version, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(variant_id, locale) DO UPDATE SET
           name = excluded.name,
           translation_status = excluded.translation_status,
           needs_review = excluded.needs_review,
           version = menu_item_variant_translations.version + 1,
           updated_at = excluded.updated_at`,
      )
      .bind(id, locale, name, status, needsReview, now)
  })
  if (DEFAULT_LOCALE in names) {
    statements.push(
      db
        .prepare(
          `UPDATE menu_item_variant_translations
              SET needs_review = 1, updated_at = ?
            WHERE variant_id = ? AND locale <> ?`,
        )
        .bind(now, id, DEFAULT_LOCALE),
    )
  }
  return statements
}

export async function createDish(
  db: D1Database,
  input: DishCreateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const id = input.id ?? `dish-${suffix()}`
  await assertUniqueId(db, 'menu_items', id)
  await validateActiveCategory(db, input.categoryId)
  await validateMediaReference(db, input.imageAssetId)
  const mediaStatements = await prepareMediaReferences(
    db,
    'menu_item',
    id,
    input.imageAssetId ? [{ assetId: input.imageAssetId, field: 'image', surface: 'menu' }] : [],
    ['image'],
  )
  const variantIds = assertVariantShape(input.variants)
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO menu_items
           (id, category_id, sort_order, status, is_available, portion_count, image_asset_id,
            price_needs_confirmation, version, created_at, updated_at)
         VALUES (?, ?, ?, 'draft', ?, ?, ?, 0, 1, ?, ?)`,
      )
      .bind(
        id,
        input.categoryId,
        input.sortOrder,
        input.isAvailable ? 1 : 0,
        input.portionCount,
        input.imageAssetId,
        now,
        now,
      ),
    ...dishTranslationStatements(db, id, input, now),
    ...mediaStatements,
  ]
  input.variants.forEach((variant, index) => {
    const variantId = variantIds[index]
    statements.push(
      db
        .prepare(
          `INSERT INTO menu_item_variants
             (id, item_id, sort_order, price_mad_minor, status, is_available,
              price_needs_confirmation, version, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'draft', ?, 0, 1, ?, ?)`,
        )
        .bind(
          variantId,
          id,
          variant.sortOrder ?? index,
          variant.priceMad,
          variant.isAvailable ? 1 : 0,
          now,
          now,
        ),
      ...variantTranslationStatements(db, variantId, variant.names, now),
      draftStatement(db, 'menu_variant', variantId, 1, actor, 'variant.create', now),
    )
  })
  statements.push(
    draftStatement(db, 'menu_item', id, 1, actor, 'dish.create', now),
    revisionStatement(
      db,
      actor,
      'menu_item',
      id,
      '',
      'dish.create',
      {},
      { categoryId: input.categoryId, name: input.names.fr, variants: input.variants.length },
      now,
    ),
    auditStatement(db, actor, 'dish.create', 'menu_item', id, 'success', {
      categoryId: input.categoryId,
      variants: input.variants.length,
    }, now),
  )
  const results = await db.batch(statements)
  if (!changed(results[0])) throw new DataConflictError('Le plat n’a pas pu être créé.')
  return { id, version: 1 }
}

export async function updateDish(
  db: D1Database,
  id: string,
  input: DishUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{
    id: string
    version: number
    category_id: string
    sort_order: number
    is_available: number
    image_asset_id: string | null
  }>(
    db,
    `SELECT id, version, category_id, sort_order, is_available, image_asset_id
       FROM menu_items WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Plat introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Ce plat a été modifié entre-temps. Rechargez la page.')
  }
  await validateActiveCategory(db, input.categoryId)
  await validateMediaReference(db, input.imageAssetId)
  const mediaStatements = await prepareMediaReferences(
    db,
    'menu_item',
    id,
    input.imageAssetId ? [{ assetId: input.imageAssetId, field: 'image', surface: 'menu' }] : [],
    ['image'],
  )
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_items
            SET category_id = ?, sort_order = ?, is_available = ?, portion_count = ?,
                image_asset_id = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(
        input.categoryId,
        input.sortOrder,
        input.isAvailable ? 1 : 0,
        input.portionCount,
        input.imageAssetId,
        nextVersion,
        now,
        id,
        input.expectedVersion,
      ),
    ...dishTranslationStatements(db, id, input, now),
    ...mediaStatements,
    draftStatement(db, 'menu_item', id, nextVersion, actor, 'dish.update', now),
    revisionStatement(
      db,
      actor,
      'menu_item',
      id,
      '',
      'dish.update',
      {
        categoryId: current.category_id,
        sortOrder: current.sort_order,
        isAvailable: bool(current.is_available),
        imageAssetId: current.image_asset_id,
        version: current.version,
      },
      {
        categoryId: input.categoryId,
        sortOrder: input.sortOrder,
        isAvailable: input.isAvailable,
        imageAssetId: input.imageAssetId,
        version: nextVersion,
      },
      now,
    ),
    auditStatement(db, actor, 'dish.update', 'menu_item', id, 'success', { version: nextVersion }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce plat a été modifié entre-temps.')
  return { id, version: nextVersion }
}

export async function archiveDish(
  db: D1Database,
  id: string,
  expectedVersion: number,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{ id: string; version: number; status: string }>(
    db,
    `SELECT id, version, status FROM menu_items WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Plat introuvable.')
  if (current.status === 'archived') throw new MenuValidationError('Ce plat est déjà archivé.')
  if (current.version !== expectedVersion) throw new DataConflictError('Ce plat a changé entre-temps.')
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_items SET status = 'archived', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(nextVersion, now, id, expectedVersion),
    db
      .prepare(
        `UPDATE featured_items SET status = 'archived', version = version + 1, updated_at = ?
          WHERE surface = 'homepage' AND item_id = ? AND status <> 'archived'`,
      )
      .bind(now, id),
    draftStatement(db, 'menu_item', id, nextVersion, actor, 'dish.archive', now),
    revisionStatement(db, actor, 'menu_item', id, '', 'dish.archive', { status: current.status }, { status: 'archived' }, now),
    auditStatement(db, actor, 'dish.archive', 'menu_item', id, 'success', { version: nextVersion }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce plat a changé entre-temps.')
  return { id, version: nextVersion }
}

export async function restoreDish(
  db: D1Database,
  id: string,
  expectedVersion: number,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{ id: string; version: number; status: string }>(
    db,
    `SELECT id, version, status FROM menu_items WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Plat introuvable.')
  if (current.status !== 'archived') throw new MenuValidationError('Ce plat est déjà actif.')
  if (current.version !== expectedVersion) throw new DataConflictError('Ce plat a changé entre-temps.')
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_items SET status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(nextVersion, now, id, expectedVersion),
    draftStatement(db, 'menu_item', id, nextVersion, actor, 'dish.restore', now),
    auditStatement(db, actor, 'dish.restore', 'menu_item', id, 'success', { version: nextVersion }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce plat a changé entre-temps.')
  return { id, version: nextVersion }
}

export async function reorderDishes(
  db: D1Database,
  categoryId: string,
  ids: string[],
  actor: AdminActor,
): Promise<void> {
  if (!uniqueIds(ids)) throw new MenuValidationError('Ordre de plats invalide.')
  const rows = await queryAll<{ id: string; version: number }>(
    db,
    `SELECT id, version FROM menu_items WHERE category_id = ? AND status <> 'archived'`,
    [categoryId],
  )
  const byId = new Map(rows.map((row) => [row.id, row]))
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = []
  ids.forEach((id, index) => {
    const row = byId.get(id)
    if (!row) throw new MenuNotFoundError('Plat introuvable dans cette catégorie.')
    const nextVersion = Number(row.version) + 1
    statements.push(
      db
        .prepare(
          `UPDATE menu_items SET sort_order = ?, status = 'draft', version = ?, updated_at = ?
            WHERE id = ? AND version = ? AND category_id = ?`,
        )
        .bind(index + 1, nextVersion, now, id, row.version, categoryId),
      draftStatement(db, 'menu_item', id, nextVersion, actor, 'dish.reorder', now),
    )
  })
  statements.push(auditStatement(db, actor, 'dish.reorder', 'menu_item', categoryId, 'success', { count: ids.length }, now))
  const results = await db.batch(statements)
  if (results.slice(0, ids.length).some((result) => !changed(result))) {
    throw new DataConflictError('L’ordre a changé entre-temps. Rechargez la page.')
  }
}

export async function createVariant(
  db: D1Database,
  input: VariantCreateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const id = input.id ?? `variant-${suffix()}`
  await assertUniqueId(db, 'menu_item_variants', id)
  const item = await getRow<{ id: string; status: string }>(
    db,
    `SELECT id, status FROM menu_items WHERE id = ? LIMIT 1`,
    [input.itemId],
  )
  if (!item || item.status === 'archived') throw new MenuValidationError('Plat introuvable.')
  const existingByOrder = new Set(
    (await queryAll<{ sort_order: number }>(
      db,
      `SELECT sort_order FROM menu_item_variants WHERE item_id = ? AND status <> 'archived'`,
      [input.itemId],
    )).map((row) => Number(row.sort_order)),
  )
  if (existingByOrder.has(input.sortOrder)) {
    throw new MenuValidationError('Cet ordre d’affichage est déjà utilisé.')
  }
  const now = new Date().toISOString()
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO menu_item_variants
           (id, item_id, sort_order, price_mad_minor, status, is_available,
            price_needs_confirmation, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'draft', ?, 0, 1, ?, ?)`,
      )
      .bind(id, input.itemId, input.sortOrder, input.priceMad, input.isAvailable ? 1 : 0, now, now),
    ...variantTranslationStatements(db, id, input.names, now),
    draftStatement(db, 'menu_variant', id, 1, actor, 'variant.create', now),
    revisionStatement(db, actor, 'menu_variant', id, '', 'variant.create', {}, {
      priceMadMinor: input.priceMad,
      isAvailable: input.isAvailable,
    }, now),
    auditStatement(db, actor, 'variant.create', 'menu_variant', id, 'success', {
      itemId: input.itemId,
      priceMadMinor: input.priceMad,
    }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Le prix n’a pas pu être créé.')
  return { id, version: 1 }
}

export async function updateVariant(
  db: D1Database,
  id: string,
  input: VariantUpdateInput,
  actor: AdminActor,
): Promise<{ id: string; version: number; priceMadMinor: number }> {
  const current = await getRow<{
    id: string
    item_id: string
    version: number
    price_mad_minor: number
    sort_order: number
    is_available: number
  }>(
    db,
    `SELECT id, item_id, version, price_mad_minor, sort_order, is_available
       FROM menu_item_variants WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Prix introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new DataConflictError('Ce prix a été modifié entre-temps. Rechargez la page.')
  }
  const conflicts = await queryAll<{ id: string }>(
    db,
    `SELECT id FROM menu_item_variants
      WHERE item_id = ? AND id <> ? AND status <> 'archived' AND sort_order = ?`,
    [current.item_id, id, input.sortOrder],
  )
  if (conflicts.length > 0) throw new MenuValidationError('Cet ordre d’affichage est déjà utilisé.')
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_item_variants
            SET price_mad_minor = ?, sort_order = ?, is_available = ?, status = 'draft', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(input.priceMad, input.sortOrder, input.isAvailable ? 1 : 0, nextVersion, now, id, input.expectedVersion),
    ...variantTranslationStatements(db, id, input.names, now),
    draftStatement(db, 'menu_variant', id, nextVersion, actor, 'variant.update', now),
    revisionStatement(
      db,
      actor,
      'menu_variant',
      id,
      '',
      'variant.update',
      {
        priceMadMinor: Number(current.price_mad_minor),
        sortOrder: Number(current.sort_order),
        isAvailable: bool(current.is_available),
        version: Number(current.version),
      },
      {
        priceMadMinor: input.priceMad,
        sortOrder: input.sortOrder,
        isAvailable: input.isAvailable,
        version: nextVersion,
      },
      now,
    ),
    auditStatement(db, actor, 'variant.update', 'menu_variant', id, 'success', {
      from: Number(current.price_mad_minor),
      to: input.priceMad,
    }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce prix a été modifié entre-temps.')
  return { id, version: nextVersion, priceMadMinor: input.priceMad }
}

export async function archiveVariant(
  db: D1Database,
  id: string,
  expectedVersion: number,
  actor: AdminActor,
): Promise<{ id: string; version: number }> {
  const current = await getRow<{
    id: string
    item_id: string
    version: number
    status: string
  }>(
    db,
    `SELECT id, item_id, version, status FROM menu_item_variants WHERE id = ? LIMIT 1`,
    [id],
  )
  if (!current) throw new MenuNotFoundError('Prix introuvable.')
  if (current.status === 'archived') throw new MenuValidationError('Ce prix est déjà archivé.')
  if (current.version !== expectedVersion) throw new DataConflictError('Ce prix a changé entre-temps.')
  const activeVariants = await queryAll<{ id: string }>(
    db,
    `SELECT id FROM menu_item_variants
      WHERE item_id = ? AND status <> 'archived' AND id <> ?`,
    [current.item_id, id],
  )
  if (activeVariants.length === 0) {
    throw new MenuValidationError('Un plat doit conserver au moins un prix. Ajoutez-en un autre avant de retirer celui-ci.')
  }
  const now = new Date().toISOString()
  const nextVersion = current.version + 1
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_item_variants SET status = 'archived', version = ?, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(nextVersion, now, id, expectedVersion),
    draftStatement(db, 'menu_variant', id, nextVersion, actor, 'variant.archive', now),
    auditStatement(db, actor, 'variant.archive', 'menu_variant', id, 'success', { version: nextVersion }, now),
  ])
  if (!changed(results[0])) throw new DataConflictError('Ce prix a changé entre-temps.')
  return { id, version: nextVersion }
}

export async function reorderVariants(
  db: D1Database,
  itemId: string,
  ids: string[],
  actor: AdminActor,
): Promise<void> {
  if (!uniqueIds(ids)) throw new MenuValidationError('Ordre de prix invalide.')
  const rows = await queryAll<{ id: string; version: number }>(
    db,
    `SELECT id, version FROM menu_item_variants WHERE item_id = ? AND status <> 'archived'`,
    [itemId],
  )
  const byId = new Map(rows.map((row) => [row.id, row]))
  const now = new Date().toISOString()
  const statements: D1PreparedStatement[] = []
  ids.forEach((id, index) => {
    const row = byId.get(id)
    if (!row) throw new MenuNotFoundError('Prix introuvable dans ce plat.')
    const nextVersion = Number(row.version) + 1
    statements.push(
      db
        .prepare(
          `UPDATE menu_item_variants SET sort_order = ?, status = 'draft', version = ?, updated_at = ?
            WHERE id = ? AND version = ? AND item_id = ?`,
        )
        .bind(index + 1, nextVersion, now, id, row.version, itemId),
      draftStatement(db, 'menu_variant', id, nextVersion, actor, 'variant.reorder', now),
    )
  })
  statements.push(auditStatement(db, actor, 'variant.reorder', 'menu_variant', itemId, 'success', { count: ids.length }, now))
  const results = await db.batch(statements)
  if (results.slice(0, ids.length).some((result) => !changed(result))) {
    throw new DataConflictError('L’ordre a changé entre-temps. Rechargez la page.')
  }
}

export async function setFeaturedSelection(
  db: D1Database,
  input: FeaturedSelectionInput,
  actor: AdminActor,
): Promise<{ selectedIds: string[]; warningCount: number }> {
  const state = await readAdminFeatured(db)
  const selected = new Set(input.itemIds)
  const invalid = input.itemIds.filter((id) => !state.candidates.find((item) => item.id === id)?.eligible)
  if (invalid.length > 0) {
    throw new MenuValidationError('Un ou plusieurs plats sélectionnés ne peuvent pas apparaître sur l’accueil.')
  }
  const dishImages = input.itemIds.length > 0
    ? await queryAll<{ id: string; image_asset_id: string | null }>(
        db,
        `SELECT id, image_asset_id FROM menu_items WHERE id IN (${input.itemIds.map(() => '?').join(', ')})`,
        input.itemIds,
      )
    : []
  const featuredReferences = await prepareMediaReferences(
    db,
    'featured_item',
    'homepage',
    dishImages.flatMap((dish) =>
      dish.image_asset_id ? [{ assetId: dish.image_asset_id, field: 'image', surface: 'accueil' }] : [],
    ),
    ['image'],
  )
  const now = new Date().toISOString()
  const existingFeatured = await queryAll<{ item_id: string; version: number }>(
    db,
    `SELECT item_id, version FROM featured_items WHERE surface = 'homepage'`,
  )
  const featuredVersionById = new Map(existingFeatured.map((row) => [row.item_id, Number(row.version)]))
  const statements: D1PreparedStatement[] = []
  for (const candidate of state.candidates) {
    if (selected.has(candidate.id)) continue
    const archived = await getRow<{ id: string }>(
      db,
      `SELECT id FROM featured_items
        WHERE surface = 'homepage' AND item_id = ? AND status <> 'archived'`,
      [candidate.id],
    )
    if (archived) {
      statements.push(
        db
          .prepare(
            `UPDATE featured_items SET status = 'archived', version = version + 1, updated_at = ?
              WHERE surface = 'homepage' AND item_id = ? AND status <> 'archived'`,
          )
          .bind(now, candidate.id),
      )
    }
  }
  input.itemIds.forEach((itemId, index) => {
    statements.push(
      db
        .prepare(
          `INSERT INTO featured_items
             (id, surface, item_id, sort_order, status, version, created_at, updated_at)
           VALUES (?, 'homepage', ?, ?, 'draft', 1, ?, ?)
           ON CONFLICT(surface, item_id) DO UPDATE SET
             sort_order = excluded.sort_order,
             status = 'draft',
             version = featured_items.version + 1,
             updated_at = excluded.updated_at`,
        )
        .bind(`featured-home-${itemId}`.slice(0, 64), itemId, index + 1, now, now),
      draftStatement(
        db,
        'featured_item',
        `featured-home-${itemId}`.slice(0, 64),
        (featuredVersionById.get(itemId) ?? 0) + 1,
        actor,
        'featured.update',
        now,
      ),
    )
  })
  statements.push(
    ...featuredReferences,
    auditStatement(db, actor, 'featured.update', 'featured_item', 'homepage', 'success', {
      itemIds: input.itemIds,
    }, now),
  )
  await db.batch(statements)
  return { selectedIds: input.itemIds, warningCount: state.eligibilityIssueCount }
}

export async function readHistory(
  db: D1Database,
  limit: number,
): Promise<Array<{
  id: string
  action: string
  targetType: string
  targetId: string
  actorEmail: string
  outcome: string
  createdAt: string
}>> {
  const rows = await queryAll<{
    id: string
    action: string
    target_type: string
    target_id: string
    actor_email: string
    outcome: string
    created_at: string
  }>(
    db,
    `SELECT id, action, target_type, target_id, actor_email, outcome, created_at
       FROM admin_audit_events
      ORDER BY created_at DESC, id DESC
      LIMIT ?`,
    [limit],
  )
  return rows.map((row) => ({
    id: row.id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    actorEmail: row.actor_email,
    outcome: row.outcome,
    createdAt: row.created_at,
  }))
}
