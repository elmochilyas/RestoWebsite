import { DEFAULT_LOCALE } from '../contracts/locales'
import { queryAll, getPublicationStateRow } from '../db/read'
import type { CloudflareEnv, D1Database } from '../db/types'

export interface AdminSummaryMetrics {
  dishes: { total: number; published: number; unavailable: number }
  categories: { total: number }
  featured: { total: number }
  media: { total: number }
  unverifiedFacts: { total: number }
}

export interface AdminActivityItem {
  id: string
  action: string
  actorEmail: string
  targetType: string
  createdAt: string
}

export interface AdminPendingFact {
  id: string
  fieldName: string
  reason: string
}

export interface AdminOverviewData {
  generatedAt: string
  restaurantName: string
  publication: {
    version: number
    status: string
    publishedAt: string | null
  }
  metrics: AdminSummaryMetrics
  recentActivity: AdminActivityItem[]
  pendingFacts: AdminPendingFact[]
  modules: {
    menuEditing: 'available' | 'planned'
    mediaUploads: 'planned'
    contentEditing: 'available' | 'planned'
    seoEditing: 'available' | 'planned'
  }
}

interface DishCountRow {
  total: number | null
  published: number | null
  unavailable: number | null
}

interface CountRow {
  count: number | null
}

interface RestaurantNameRow {
  name: string | null
}

interface AuditRow {
  id: string
  action: string
  actor_email: string
  target_type: string
  created_at: string
}

interface FactRow {
  id: string
  field_name: string
  reason: string
}

function numberValue(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function textValue(value: string | null | undefined): string {
  return typeof value === 'string' ? value : ''
}

/**
 * Overview reads use a fixed set of aggregate/list queries. No client input is
 * interpolated into SQL, and no N+1 access pattern is used.
 */
export async function readAdminOverview(db: D1Database, locale = DEFAULT_LOCALE): Promise<AdminOverviewData> {
  const [dishRows, categoryRows, featuredRows, mediaRows, factRows, nameRows, auditRows, pendingFactRows, publication] =
    await Promise.all([
      queryAll<DishCountRow>(
        db,
        `SELECT
           SUM(CASE WHEN status <> 'archived' THEN 1 ELSE 0 END) AS total,
           SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
           SUM(CASE WHEN status <> 'archived' AND is_available = 0 THEN 1 ELSE 0 END) AS unavailable
         FROM menu_items`,
      ),
      queryAll<CountRow>(
        db,
        `SELECT COUNT(*) AS count FROM menu_categories WHERE status <> 'archived'`,
      ),
      queryAll<CountRow>(
        db,
        `SELECT COUNT(*) AS count FROM featured_items
          WHERE status = 'published' AND surface = 'homepage'`,
      ),
      queryAll<CountRow>(db, `SELECT COUNT(*) AS count FROM media_assets WHERE status <> 'archived'`),
      queryAll<CountRow>(db, `SELECT COUNT(*) AS count FROM unverified_facts WHERE status = 'pending'`),
      queryAll<RestaurantNameRow>(
        db,
        `SELECT name FROM restaurant_translations
          WHERE restaurant_id = 'primary' AND locale IN (?, ?)
          ORDER BY CASE WHEN locale = ? THEN 0 ELSE 1 END
          LIMIT 1`,
        [locale, DEFAULT_LOCALE, locale],
      ),
      queryAll<AuditRow>(
        db,
        `SELECT id, action, actor_email, target_type, created_at
           FROM admin_audit_events
          ORDER BY created_at DESC
          LIMIT 5`,
      ),
      queryAll<FactRow>(
        db,
        `SELECT id, field_name, reason FROM unverified_facts
          WHERE status = 'pending'
          ORDER BY id
          LIMIT 5`,
      ),
      getPublicationStateRow(db),
    ])

  const dishes = dishRows[0]

  return {
    generatedAt: new Date().toISOString(),
    restaurantName: textValue(nameRows[0]?.name) || 'Peri Peri Grill',
    publication: {
      version: numberValue(publication.version),
      status: textValue(publication.publication_state) || 'bootstrapping',
      publishedAt: textValue(publication.published_at) || null,
    },
    metrics: {
      dishes: {
        total: numberValue(dishes?.total),
        published: numberValue(dishes?.published),
        unavailable: numberValue(dishes?.unavailable),
      },
      categories: { total: numberValue(categoryRows[0]?.count) },
      featured: { total: numberValue(featuredRows[0]?.count) },
      media: { total: numberValue(mediaRows[0]?.count) },
      unverifiedFacts: { total: numberValue(factRows[0]?.count) },
    },
    recentActivity: auditRows.map((row) => ({
      id: textValue(row.id),
      action: textValue(row.action),
      actorEmail: textValue(row.actor_email),
      targetType: textValue(row.target_type),
      createdAt: textValue(row.created_at),
    })),
    pendingFacts: pendingFactRows.map((row) => ({
      id: textValue(row.id),
      fieldName: textValue(row.field_name),
      reason: textValue(row.reason),
    })),
    modules: {
      menuEditing: 'available',
      mediaUploads: 'planned',
      contentEditing: 'available',
      seoEditing: 'available',
    },
  }
}

export async function readOverviewFromEnv(env: CloudflareEnv): Promise<AdminOverviewData> {
  if (!env.DB) throw new Error('Base de données indisponible.')
  return readAdminOverview(env.DB)
}
