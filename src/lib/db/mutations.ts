import {
  actorEmailSchema,
  priceUpdateInputSchema,
  publishInputSchema,
  type PriceUpdateInput,
  type PublishInput,
} from '../contracts/schemas'
import { sha256Hex } from './checksum'
import { MenuValidationError } from './menu-errors'
import { prepareMediaPublication } from './media-admin'
import { checkPublication } from './publication-admin'
import { buildPublishedSite, getPublicationStateRow, queryAll, validatePublishedSite } from './read'
import { requestPublicRevalidation } from './revalidation'
import {
  DataConflictError,
  type CloudflareEnv,
  type D1Database,
  type D1PreparedStatement,
  type PublicationPointer,
  type PublishResult,
} from './types'

interface VariantRow {
  id: string
  item_id: string
  price_mad_minor: number
  version: number
}

export interface PriceUpdateResult {
  variantId: string
  version: number
  priceMadMinor: number
}

export { sha256Hex } from './checksum'

export function snapshotKeyForVersion(version: number): string {
  return `site-v${version}.json`
}

/**
 * A rollback moves the pointer backwards but never reuses a historical version
 * number. Publishing after a rollback must therefore continue after the highest
 * version ever recorded, not merely after the currently active version.
 */
export function nextPublicationVersion(currentVersion: number, maxRecordedVersion: number): number {
  return Math.max(currentVersion, maxRecordedVersion) + 1
}

export function pointerFromPublishResult(result: PublishResult): PublicationPointer {
  return {
    version: result.version,
    snapshotKey: result.snapshotKey,
    checksumSha256: result.checksumSha256,
    publishedAt: result.publishedAt,
  }
}

/**
 * Optimistic-concurrency price update. A stale expectedVersion is rejected
 * before any write, and the revision/audit rows are written in the same batch.
 */
export async function updateVariantPrice(
  db: D1Database,
  input: PriceUpdateInput,
  verifiedActorEmail: string,
): Promise<PriceUpdateResult> {
  const parsedInput = priceUpdateInputSchema.parse(input)
  const actorEmail = actorEmailSchema.parse(verifiedActorEmail)

  const before = await queryAll<VariantRow>(
    db,
    `SELECT id, item_id, price_mad_minor, version FROM menu_item_variants WHERE id = ? LIMIT 1`,
    [parsedInput.variantId],
  )
  const current = before[0]
  if (!current) {
    throw new DataConflictError('Variante introuvable.')
  }
  if (current.version !== parsedInput.expectedVersion) {
    throw new DataConflictError('La fiche a été modifiée entre-temps. Rechargez la page.')
  }

  const now = new Date().toISOString()
  const results = await db.batch([
    db
      .prepare(
        `UPDATE menu_item_variants
            SET price_mad_minor = ?, status = 'draft', version = version + 1, updated_at = ?
          WHERE id = ? AND version = ?`,
      )
      .bind(parsedInput.priceMadMinor, now, parsedInput.variantId, parsedInput.expectedVersion),
    db
      .prepare(
        `INSERT INTO content_revisions
           (id, entity_type, entity_id, locale, action, before_json, after_json, actor_email, correlation_id, created_at)
         VALUES (?, 'menu_variant', ?, '', 'price_update', ?, ?, ?, ?, ?)`,
      )
      .bind(
        `rev-${parsedInput.correlationId}`,
        current.item_id,
        JSON.stringify({ priceMadMinor: current.price_mad_minor, version: current.version }),
        JSON.stringify({ priceMadMinor: parsedInput.priceMadMinor, version: current.version + 1 }),
        actorEmail,
        parsedInput.correlationId,
        now,
      ),
    db
      .prepare(
        `INSERT INTO admin_audit_events
           (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at)
         VALUES (?, ?, 'menu_variant.price_update', 'menu_variant', ?, 'success', ?, ?, ?)`,
      )
      .bind(
        `audit-${parsedInput.correlationId}`,
        actorEmail,
        parsedInput.variantId,
        parsedInput.correlationId,
        JSON.stringify({ from: current.price_mad_minor, to: parsedInput.priceMadMinor }),
        now,
      ),
  ])

  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    throw new DataConflictError('La fiche a été modifiée entre-temps. Rechargez la page.')
  }

  const after = await queryAll<VariantRow>(
    db,
    `SELECT id, item_id, price_mad_minor, version FROM menu_item_variants WHERE id = ? LIMIT 1`,
    [parsedInput.variantId],
  )
  const updated = after[0]
  if (!updated || updated.version !== current.version + 1) {
    throw new DataConflictError('La mise à jour n’a pas pu être confirmée.')
  }

  return {
    variantId: updated.id,
    version: updated.version,
    priceMadMinor: updated.price_mad_minor,
  }
}

interface PublicationVersionRow {
  version: number
  snapshot_key: string
  checksum_sha256: string
  publication_state: string
  published_at: string
}

async function findPublicationVersion(
  db: D1Database,
  version: number,
): Promise<PublicationVersionRow | null> {
  const rows = await queryAll<PublicationVersionRow>(
    db,
    `SELECT version, snapshot_key, checksum_sha256, publication_state, published_at
       FROM publication_versions WHERE version = ? LIMIT 1`,
    [version],
  )
  return rows[0] ?? null
}

async function cleanupOrphanSnapshot(
  env: CloudflareEnv,
  snapshotKey: string,
  version: number,
): Promise<void> {
  if (!env.DB || !env.CONTENT_SNAPSHOTS) return
  const recorded = await findPublicationVersion(env.DB, version).catch(() => null)
  if (recorded) return
  try {
    await env.CONTENT_SNAPSHOTS.delete(snapshotKey)
  } catch {
    // Best-effort cleanup only; a surviving unused object does not affect the
    // live pointer and can be reconciled by the next publication attempt.
  }
}

async function finishPublication(
  env: CloudflareEnv,
  currentVersion: number,
  currentLock: number,
  result: PublishResult,
  actorEmail: string,
  captured: Array<{ type: string; id: string; version: number }>,
): Promise<void> {
  if (!env.DB) throw new DataConflictError('Liaisons de publication indisponibles.')

  const tableByEntityType: Record<string, string> = {
    menu_category: 'menu_categories',
    menu_item: 'menu_items',
    menu_variant: 'menu_item_variants',
    featured_item: 'featured_items',
    content_block: 'content_blocks',
    flavor: 'flavors',
    review: 'reviews',
    gallery_item: 'gallery_items',
    seo_page: 'seo_pages',
    media_asset: 'media_assets',
    restaurant_details: 'restaurant',
    restaurant_link: 'restaurant_links',
    opening_hour: 'opening_hours',
    special_hour: 'special_opening_hours',
  }
  const promotionStatements = captured.flatMap((entity) => {
    const table = tableByEntityType[entity.type]
    const promotion: D1PreparedStatement[] = []
    if (table) {
      if (entity.type === 'seo_page') {
        const separator = entity.id.indexOf(':')
        promotion.push(
          env.DB!.prepare(
            `UPDATE ${table} SET status = 'published'
              WHERE page_id = ? AND locale = ? AND status = 'draft' AND version = ?`,
          ).bind(entity.id.slice(0, separator), entity.id.slice(separator + 1), entity.version),
        )
      } else if (entity.type === 'media_asset') {
        promotion.push(
          env.DB!.prepare(
            `UPDATE media_assets
                SET status = 'published', published_at = ?, updated_at = ?
              WHERE id = ? AND status = 'staging' AND version = ?`,
          ).bind(result.publishedAt, result.publishedAt, entity.id, entity.version),
        )
      } else {
        promotion.push(
          env.DB!.prepare(
            `UPDATE ${table} SET status = 'published'
              WHERE id = ? AND status = 'draft' AND version = ?`,
          ).bind(entity.id, entity.version),
        )
      }
    }
    // Verification-only changes have no status column, but their draft marker
    // must still be cleared after the snapshot that captured them goes live.
    promotion.push(
      env.DB!.prepare(
        `DELETE FROM admin_draft_changes
          WHERE entity_type = ? AND entity_id = ? AND version = ?`,
      ).bind(entity.type, entity.id, entity.version),
    )
    return promotion
  })

  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE publication_state
          SET version = ?, snapshot_key = ?, checksum_sha256 = ?, publication_state = 'published',
              published_at = ?, published_by = ?, version_lock = version_lock + 1
        WHERE id = 'current' AND version = ? AND version_lock = ?`,
    ).bind(
      result.version,
      result.snapshotKey,
      result.checksumSha256,
      result.publishedAt,
      actorEmail,
      currentVersion,
      currentLock,
    ),
    ...promotionStatements,
  ])

  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    throw new DataConflictError('Publication.conflict: l’état a changé entre-temps.')
  }

  const confirmed = await getPublicationStateRow(env.DB)
  if (
    confirmed.version !== result.version ||
    confirmed.snapshot_key !== result.snapshotKey ||
    confirmed.checksum_sha256 !== result.checksumSha256
  ) {
    throw new DataConflictError('Publication.conflict: l’état n’a pas été mis à jour.')
  }

  // KV is the public fast path and is intentionally updated last. If this write
  // fails, D1 remains authoritative and readPointer() reconciles the stale KV
  // value instead of masking the newer publication.
  if (env.PUBLICATION_STATE) {
    await env.PUBLICATION_STATE.put('current', JSON.stringify(pointerFromPublishResult(result)))
  }

  try {
    await requestPublicRevalidation(env, result.version)
  } catch {
    // A revalidation failure is non-fatal: the new snapshot is already live via
    // the pointer, and the public Worker can be invalidated manually.
  }
}

/**
 * Publishes a new immutable R2 snapshot before moving the public pointer.
 * A partially written snapshot is reconciled on retry, and the previous pointer
 * remains live if any intermediate step fails.
 */
export async function publishSite(
  env: CloudflareEnv,
  input: PublishInput,
  verifiedActorEmail: string,
): Promise<PublishResult> {
  const parsed = publishInputSchema.parse(input)
  const actorEmail = actorEmailSchema.parse(verifiedActorEmail)
  if (!env.DB || !env.CONTENT_SNAPSHOTS) {
    throw new DataConflictError('Liaisons de publication indisponibles.')
  }

  const check = await checkPublication(env)
  if (!check.ok) {
    throw new MenuValidationError(
      `Publication impossible: ${check.issues.map((issue) => issue.message).join(' ')}`.slice(0, 500),
    )
  }

  const currentState = await getPublicationStateRow(env.DB)
  const maxRows = await queryAll<{ max: number }>(
    env.DB,
    'SELECT COALESCE(MAX(version), 0) AS max FROM publication_versions',
  )
  const nextVersion = nextPublicationVersion(currentState.version, Number(maxRows[0]?.max ?? 0))
  const snapshotKey = snapshotKeyForVersion(nextVersion)
  const recordedVersion = await findPublicationVersion(env.DB, nextVersion)
  const existingObject = await env.CONTENT_SNAPSHOTS.get(snapshotKey)

  // Recovery path: D1 recorded the version but the pointer did not move.
  if (recordedVersion) {
    if (recordedVersion.publication_state !== 'published' || !existingObject) {
      throw new DataConflictError('Publication incomplète: snapshot indisponible.')
    }
    if (recordedVersion.snapshot_key !== snapshotKey) {
      throw new DataConflictError('Publication incomplète: clé de snapshot incohérente.')
    }
    const recordedText = await existingObject.text()
    if ((await sha256Hex(recordedText)) !== recordedVersion.checksum_sha256) {
      throw new DataConflictError('Publication incomplète: somme de contrôle invalide.')
    }
    const result: PublishResult = {
      version: nextVersion,
      snapshotKey,
      checksumSha256: recordedVersion.checksum_sha256,
      publishedAt: recordedVersion.published_at,
      immutable: true,
    }
    await finishPublication(
      env,
      currentState.version,
      currentState.version_lock,
      result,
      actorEmail,
      check.captured,
    )
    return result
  }

  // An object without a D1 version row is an orphan from a failed attempt.
  if (existingObject) {
    await env.CONTENT_SNAPSHOTS.delete(snapshotKey)
  }

  // The snapshot captures the working copy, including reviewed draft menu
  // rows. Drafts are promoted only after the pointer has moved successfully.
  // Publication snapshots always use immutable public media keys. Only the
  // protected preview uses the temporary admin byte endpoint.
  const draft = await buildPublishedSite(env.DB, undefined, true, false)
  const publishedAt = new Date().toISOString()
  const snapshot = validatePublishedSite({
    ...draft,
    version: nextVersion,
    generatedAt: publishedAt,
    publication: {
      version: nextVersion,
      status: 'published',
      snapshotKey,
      publishedAt,
    },
  })
  const serialized = `${JSON.stringify(snapshot, null, 2)}\n`
  const checksumSha256 = await sha256Hex(serialized)

  // Copy verified staged bytes first. The public Worker refuses the key until
  // the media row is promoted in the same batch that moves the pointer.
  await prepareMediaPublication(env, snapshot)

  await env.CONTENT_SNAPSHOTS.put(snapshotKey, serialized, {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    customMetadata: {
      checksumSha256,
      version: String(nextVersion),
      immutable: 'true',
    },
  })

  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO publication_versions
         (version, snapshot_key, checksum_sha256, publication_state, published_at, published_by, notes)
       VALUES (?, ?, ?, 'published', ?, ?, ?)`,
    ).bind(nextVersion, snapshotKey, checksumSha256, publishedAt, actorEmail, parsed.notes),
    env.DB.prepare(
      `INSERT OR IGNORE INTO admin_audit_events
         (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at)
       VALUES (?, ?, 'publication.publish', 'publication', ?, 'success', ?, ?, ?)`,
    ).bind(
      `audit-${parsed.correlationId}`,
      actorEmail,
      String(nextVersion),
      parsed.correlationId,
      JSON.stringify({ snapshotKey, checksumSha256 }),
      publishedAt,
    ),
  ])

  if ((results[0]?.meta?.changes ?? 0) !== 1) {
    await cleanupOrphanSnapshot(env, snapshotKey, nextVersion)
    throw new DataConflictError('Publication.conflict: la version n’a pas été enregistrée.')
  }

  const result: PublishResult = {
    version: nextVersion,
    snapshotKey,
    checksumSha256,
    publishedAt,
    immutable: true,
  }

  try {
    await finishPublication(
      env,
      currentState.version,
      currentState.version_lock,
      result,
      actorEmail,
      check.captured,
    )
  } catch (error) {
    await cleanupOrphanSnapshot(env, snapshotKey, nextVersion)
    throw error
  }

  return result
}
