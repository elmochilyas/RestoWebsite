import { sha256Hex } from './checksum'
import {
  verifyMediaObjectsForPublication,
  verifyPublishedMediaObjects,
} from './media-admin'
import type { PublishedSite } from '../contracts/schemas'
import { buildPublishedSite, getPublicationStateRow, queryAll, validatePublishedSite } from './read'
import { requestPublicRevalidation } from './revalidation'
import {
  countPendingChanges,
  readPublicationReadiness,
  type AdminActor,
  type PendingChangeSummary,
} from './menu-admin'
import { MenuValidationError } from './menu-errors'
import { DataConflictError, type CloudflareEnv, type D1PreparedStatement } from './types'

export interface PublicationIssue {
  level: 'error' | 'warning'
  message: string
}

export interface PublicationCheck {
  ok: boolean
  issues: PublicationIssue[]
  notes: string[]
  pending: PendingChangeSummary
  captured: Array<{ type: string; id: string; version: number }>
}

export interface PublicationHistoryItem {
  version: number
  snapshotKey: string
  state: string
  publishedAt: string
  publishedBy: string
  notes: string
}

const QA_FIXTURE_PATTERN = /media-p7-|mf_p7|p7-(?:qa|source|optimized|expired|video)|phase 7 qa/i

function isStrictReleaseEnvironment(env: CloudflareEnv): boolean {
  const value = (env.APP_ENV ?? 'production').trim().toLowerCase()
  return value !== 'local' && value !== 'dev' && value !== 'development'
}

function findQaFixtureMarkers(candidate: unknown): string[] {
  try {
    const text = JSON.stringify(candidate)
    const found = text.match(QA_FIXTURE_PATTERN)
    return found ? [found[0]] : []
  } catch {
    return []
  }
}

function findInvalidGalleryMedia(candidate: PublishedSite): string[] {
  return candidate.gallery.flatMap((item) => {
    const asset = item.asset
    const video = asset.kind === 'video' &&
      asset.variants.some((variant) => variant.kind === 'video' && variant.publicKey.trim()) &&
      Boolean(asset.posterKey?.trim())
    if (item.kind === 'video_poster' && !video) {
      return [`${item.id}: un moment vidéo doit avoir une vidéo et une affiche valides.`]
    }
    if (item.kind === 'photo' && asset.kind === 'video') {
      return [`${item.id}: un emplacement photo ne peut pas référencer une vidéo.`]
    }
    return []
  })
}

export async function checkPublication(
  source: CloudflareEnv | NonNullable<CloudflareEnv['DB']>,
  candidate?: PublishedSite,
): Promise<PublicationCheck> {
  const env: CloudflareEnv = 'prepare' in source ? { DB: source } : (source as CloudflareEnv)
  const db = env.DB
  const [readiness, pending] = await Promise.all([readPublicationReadiness(db!), countPendingChanges(db!)])
  const issues: PublicationIssue[] = [
    ...readiness.issues.map((message) => ({ level: 'error' as const, message })),
    ...readiness.warnings.map((message) => ({ level: 'warning' as const, message })),
  ]

  let publicationCandidate: PublishedSite | null = candidate ?? null
  if (db) {
    try {
      publicationCandidate ??= await buildPublishedSite(db, undefined, true, false)
      if (isStrictReleaseEnvironment(env) && findQaFixtureMarkers(publicationCandidate).length > 0) {
        issues.push({
          level: 'error',
          message: 'Des données de test ont été détectées. Retirez-les avant toute publication client.',
        })
      }
      if (env.APP_ENV && isStrictReleaseEnvironment(env)) {
        for (const message of findInvalidGalleryMedia(publicationCandidate)) {
          issues.push({ level: 'error', message })
        }
      }
      if (readiness.ok) await verifyMediaObjectsForPublication(env, publicationCandidate, true)
    } catch (error) {
      issues.push({
        level: 'error',
        message: error instanceof Error ? error.message : 'Médias de publication invalides.',
      })
    }
  }

  return {
    ok: readiness.ok && issues.every((issue) => issue.level !== 'error'),
    captured: readiness.captured,
    issues,
    pending,
    notes: ['Les modifications en attente restent privées jusqu’à la publication.'],
  }
}

export async function readDraftPreview(env: CloudflareEnv): Promise<Record<string, unknown>> {
  if (!env.DB) throw new DataConflictError('Données indisponibles.')
  const [catalog, publication] = await Promise.all([
    buildPublishedSite(env.DB, undefined, true),
    getPublicationStateRow(env.DB),
  ])
  const check = await checkPublication(env, catalog)
  return {
    isPreview: true,
    draftOfVersion: publication.version + 1,
    canPublish: check.ok,
    issues: check.issues,
    notes: check.notes,
    catalog,
  }
}

export async function readPublicationHistory(db: NonNullable<CloudflareEnv['DB']>): Promise<PublicationHistoryItem[]> {
  const rows = await queryAll<{
    version: number
    snapshot_key: string
    publication_state: string
    published_at: string
    published_by: string
    notes: string
  }>(
    db,
    `SELECT version, snapshot_key, publication_state, published_at, published_by, notes
       FROM publication_versions
      ORDER BY version DESC
      LIMIT 30`,
  )
  return rows.map((row) => ({
    version: Number(row.version),
    snapshotKey: row.snapshot_key,
    state: row.publication_state,
    publishedAt: row.published_at,
    publishedBy: row.published_by,
    notes: row.notes,
  }))
}

function auditStatement(
  db: NonNullable<CloudflareEnv['DB']>,
  actor: AdminActor,
  action: string,
  targetId: string,
  outcome: 'success' | 'denied' | 'conflict' | 'error',
  metadata: Record<string, unknown>,
  now: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO admin_audit_events
         (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at)
       VALUES (?, ?, ?, 'publication', ?, ?, ?, ?, ?)`,
    )
    .bind(
      `audit-${actor.correlationId}-${action}`.slice(0, 64),
      actor.email,
      action,
      targetId,
      outcome,
      actor.correlationId,
      JSON.stringify(metadata),
      now,
    )
}

/**
 * Restores a previously valid immutable snapshot. D1 remains authoritative and
 * the KV pointer is updated last, so an interrupted rollback never makes an
 * invalid or partial version public.
 */
export async function rollbackPublication(
  env: CloudflareEnv,
  version: number,
  expectedCurrentVersion: number,
  actor: AdminActor,
): Promise<{ version: number; snapshotKey: string; rolledBackFrom: number }> {
  if (!env.DB || !env.CONTENT_SNAPSHOTS) {
    throw new DataConflictError('Liaisons de publication indisponibles.')
  }
  const db = env.DB
  const current = await getPublicationStateRow(db)
  if (expectedCurrentVersion !== current.version) {
    await db.batch([
      auditStatement(
        db,
        actor,
        'publication.rollback',
        String(version),
        'conflict',
        { expectedCurrentVersion, actualCurrentVersion: current.version },
        new Date().toISOString(),
      ),
    ])
    throw new DataConflictError('La publication a changé entre-temps. Rechargez la page.')
  }
  if (version === current.version) {
    throw new MenuValidationError('Cette version est déjà la version active.')
  }

  const targetRows = await queryAll<{
    version: number
    snapshot_key: string
    checksum_sha256: string
    publication_state: string
    published_at: string
  }>(
    db,
    `SELECT version, snapshot_key, checksum_sha256, publication_state, published_at
       FROM publication_versions WHERE version = ? LIMIT 1`,
    [version],
  )
  const target = targetRows[0]
  if (!target || !['published', 'superseded', 'rolled-back'].includes(target.publication_state)) {
    throw new MenuValidationError('Version publiée introuvable.')
  }

  const object = await env.CONTENT_SNAPSHOTS.get(target.snapshot_key)
  if (!object) throw new MenuValidationError('Le snapshot de cette version n’est plus disponible.')
  const text = await object.text()
  if ((await sha256Hex(text)) !== target.checksum_sha256) {
    throw new MenuValidationError('La somme de contrôle de cette version est invalide.')
  }
  const snapshot = validatePublishedSite(JSON.parse(text) as unknown)
  if (snapshot.version !== version) {
    throw new MenuValidationError('Le snapshot ne correspond pas à cette version.')
  }
  try {
    await verifyPublishedMediaObjects(env, snapshot)
  } catch (error) {
    throw new MenuValidationError(
      error instanceof Error ? error.message : 'Les médias de cette version sont indisponibles.',
    )
  }

  const now = new Date().toISOString()
  const results = await db.batch([
    db
      .prepare(
        `UPDATE publication_state
            SET version = ?, snapshot_key = ?, checksum_sha256 = ?, publication_state = 'rolled-back',
                published_at = ?, published_by = ?, version_lock = version_lock + 1
          WHERE id = 'current' AND version = ? AND version_lock = ?`,
      )
      .bind(
        version,
        target.snapshot_key,
        target.checksum_sha256,
        target.published_at,
        actor.email,
        current.version,
        current.version_lock,
      ),
    db
      .prepare(
        `UPDATE publication_versions SET publication_state = 'superseded'
          WHERE version = ? AND publication_state = 'published'`,
      )
      .bind(current.version),
    db
      .prepare(
        `UPDATE publication_versions SET publication_state = 'rolled-back' WHERE version = ?`,
      )
      .bind(version),
    auditStatement(
      db,
      actor,
      'publication.rollback',
      String(version),
      'success',
      { from: current.version, to: version, snapshotKey: target.snapshot_key },
      now,
    ),
  ])
  if (!results.every((result, index) => index === 1 || index === 2 || (result.meta?.changes ?? 0) === 1)) {
    throw new DataConflictError('Le retour arrière n’a pas pu être enregistré.')
  }

  const confirmed = await getPublicationStateRow(db)
  if (confirmed.version !== version || confirmed.snapshot_key !== target.snapshot_key) {
    throw new DataConflictError('Le retour arrière n’a pas pu être confirmé.')
  }

  if (env.PUBLICATION_STATE) {
    await env.PUBLICATION_STATE.put(
      'current',
      JSON.stringify({
        version,
        snapshotKey: target.snapshot_key,
        checksumSha256: target.checksum_sha256,
        publishedAt: target.published_at,
      }),
    )
  }

  try {
    await requestPublicRevalidation(env, version)
  } catch {
    // The authoritative pointer is already updated; cache invalidation is
    // best-effort and must not make a verified rollback fail.
  }

  return { version, snapshotKey: target.snapshot_key, rolledBackFrom: current.version }
}
