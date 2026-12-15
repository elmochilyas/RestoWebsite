import type {
  MediaAssetRowLike,
  MediaFileRow,
  MediaLibraryItem,
  MediaSessionRow,
} from './media-types'
import { changed, recordId, auditStatement, draftStatement, revisionStatement } from './menu-admin'
import { sha256Bytes } from './checksum'
import { requestMediaRevocation } from './revalidation'
import { queryAll } from './read'
import type { AdminActor } from './menu-admin'
import type { CloudflareEnv, D1Database, R2Bucket } from './types'
import {
  matchesMediaSignature,
  MEDIA_SESSION_TTL_MS,
  mediaActionSchema,
  mediaFinalizeSchema,
  mediaListQuerySchema,
  mediaUpdateSchema,
  mediaUploadCreateSchema,
} from '../contracts/media-admin'
import type { z } from 'zod'

type UploadCreateInput = z.infer<typeof mediaUploadCreateSchema>
type FinalizeInput = z.infer<typeof mediaFinalizeSchema>
type ListQuery = z.infer<typeof mediaListQuerySchema>
type UpdateInput = z.infer<typeof mediaUpdateSchema>
type ActionInput = z.infer<typeof mediaActionSchema>

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MediaValidationError'
  }
}

export class MediaConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MediaConflictError'
  }
}

function nowIso(): string {
  return new Date().toISOString()
}

function extensionForMime(mimeType: string): string {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/avif': 'avif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
  }
  return map[mimeType] ?? 'bin'
}

function roleKind(role: string): 'image' | 'video' | 'poster' {
  if (role.startsWith('video-')) return 'video'
  if (role.startsWith('poster-')) return 'poster'
  return 'image'
}

function roleWidth(role: string): number {
  const match = /(\d+)$/.exec(role)
  return match ? Number(match[1]) : 0
}

function primaryRole(roles: readonly string[]): string {
  const video = roles.filter((role) => role.startsWith('video-'))
  if (video.length > 0) return video.includes('video-1080') ? 'video-1080' : video[0]!
  const images = roles.filter((role) => role.startsWith('image-'))
  return [...images].sort((a, b) => roleWidth(b) - roleWidth(a) || a.localeCompare(b))[0] ?? roles[0]!
}

function encodeCursor(offset: number): string {
  return btoa(JSON.stringify({ o: offset }))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function decodeCursor(cursor: string): number {
  if (!cursor) return 0
  try {
    const normalized = cursor.replaceAll('-', '+').replaceAll('_', '/')
    const parsed = JSON.parse(atob(normalized)) as { o?: number }
    return Number.isSafeInteger(parsed.o) && parsed.o! >= 0 ? parsed.o! : 0
  } catch {
    return 0
  }
}

function escapeLike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

function requireBindings(env: CloudflareEnv): { db: D1Database; staging: R2Bucket } {
  if (!env.DB || !env.MEDIA_STAGING) {
    throw new MediaValidationError('La médiathèque est indisponible.')
  }
  return { db: env.DB, staging: env.MEDIA_STAGING }
}

export async function getUploadSessionMime(db: D1Database, id: string): Promise<string | null> {
  const session = await getSession(db, id)
  return session?.expected_mime_type ?? null
}

async function getSession(db: D1Database, id: string): Promise<MediaSessionRow | null> {
  const rows = await queryAll<MediaSessionRow>(
    db,
    `SELECT * FROM upload_sessions WHERE id = ? LIMIT 1`,
    [id],
  )
  return rows[0] ?? null
}

async function getAsset(db: D1Database, id: string): Promise<MediaAssetRowLike | null> {
  const rows = await queryAll<MediaAssetRowLike>(
    db,
    `SELECT m.*,
            (SELECT COUNT(*) FROM media_references r WHERE r.asset_id = m.id) AS reference_count
       FROM media_assets m WHERE m.id = ? LIMIT 1`,
    [id],
  )
  return rows[0] ?? null
}

async function cleanupExpiredSessions(env: CloudflareEnv): Promise<void> {
  if (!env.DB || !env.MEDIA_STAGING) return
  const expired = await queryAll<MediaSessionRow>(
    env.DB,
    `SELECT * FROM upload_sessions
      WHERE status IN ('pending', 'uploaded') AND expires_at < ?
      LIMIT 50`,
    [nowIso()],
  )
  for (const session of expired) {
    if (session.staging_key) {
      try {
        await env.MEDIA_STAGING.delete(session.staging_key)
      } catch {
        // Cleanup is best effort; an orphaned staging object is not reachable.
      }
    }
    await env.DB.prepare(
      `UPDATE upload_sessions SET status = 'expired', updated_at = ? WHERE id = ? AND status IN ('pending', 'uploaded')`,
    )
      .bind(nowIso(), session.id)
      .run()
  }
}

export interface UploadSessionView {
  sessionId: string
  familyId: string
  uploadPath: string
  expiresAt: string
  maxBytes: number
}

const UPLOAD_RATE_WINDOW_MS = 10 * 60 * 1000
const MAX_UPLOAD_SESSIONS_PER_WINDOW = 60
const MAX_MEDIA_ASSETS_PER_DAY = 200

export async function createUploadSession(
  env: CloudflareEnv,
  input: UploadCreateInput,
  actor: AdminActor,
): Promise<UploadSessionView> {
  const { db } = requireBindings(env)
  await cleanupExpiredSessions(env)
  const windowStart = new Date(Date.now() - UPLOAD_RATE_WINDOW_MS).toISOString()
  const [recentSessions, dailyAssets] = await Promise.all([
    queryAll<{ count: number }>(
      db,
      `SELECT COUNT(*) AS count FROM upload_sessions
        WHERE actor_email = ? AND created_at >= ?`,
      [actor.email, windowStart],
    ),
    queryAll<{ count: number }>(
      db,
      `SELECT COUNT(*) AS count FROM media_assets
        WHERE uploaded_by = ? AND created_at >= ?`,
      [actor.email, `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`],
    ),
  ])
  if (Number(recentSessions[0]?.count ?? 0) >= MAX_UPLOAD_SESSIONS_PER_WINDOW) {
    throw new MediaValidationError('Trop d’envois récents. Réessayez dans quelques minutes.')
  }
  if (Number(dailyAssets[0]?.count ?? 0) >= MAX_MEDIA_ASSETS_PER_DAY) {
    throw new MediaValidationError('Quota quotidien de médias atteint.')
  }
  const sessionId = `upl-${crypto.randomUUID()}`
  const familyId = input.familyId ?? `mf-${crypto.randomUUID()}`
  const createdAt = nowIso()
  const expiresAt = new Date(Date.now() + MEDIA_SESSION_TTL_MS).toISOString()
  await db
    .prepare(
      `INSERT INTO upload_sessions
         (id, kind, expected_byte_size, expected_mime_type, expected_sha256, status,
          expires_at, created_at, updated_at, actor_email, correlation_id, role,
          family_id, file_name, width, height, duration_ms, staging_key,
          verified_sha256, verified_byte_size)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', 0)`,
    )
    .bind(
      sessionId,
      input.kind,
      input.byteSize,
      input.contentType,
      input.sha256,
      expiresAt,
      createdAt,
      createdAt,
      actor.email,
      actor.correlationId,
      input.role,
      familyId,
      input.fileName,
      input.width,
      input.height,
      input.durationMs,
    )
    .run()
  await db.batch([
    auditStatement(
      db,
      actor,
      'media.upload.started',
      'media_upload',
      sessionId,
      'success',
      { kind: input.kind, role: input.role, familyId },
      createdAt,
    ),
  ])
  return {
    sessionId,
    familyId,
    uploadPath: `/api/media-uploads/${sessionId}`,
    expiresAt,
    maxBytes: input.byteSize,
  }
}

export interface UploadedObjectView {
  sessionId: string
  familyId: string
  status: 'uploaded'
  byteSize: number
  sha256: string
}

export async function storeUploadedObject(
  env: CloudflareEnv,
  sessionId: string,
  bytes: Uint8Array,
  actor: AdminActor,
): Promise<UploadedObjectView> {
  const { db, staging } = requireBindings(env)
  const session = await getSession(db, sessionId)
  if (!session) throw new MediaValidationError('Session d’envoi introuvable.')
  if (session.actor_email !== actor.email) throw new MediaValidationError('Session d’envoi invalide.')
  if (session.status === 'finalized') {
    throw new MediaConflictError('Ce fichier a déjà été ajouté à la médiathèque.')
  }
  if (session.status === 'cancelled' || session.status === 'expired' || session.expires_at < nowIso()) {
    throw new MediaConflictError('La session d’envoi a expiré.')
  }
  if (bytes.byteLength !== session.expected_byte_size) {
    throw new MediaValidationError('La taille du fichier ne correspond pas à la session.')
  }
  if (!matchesMediaSignature(session.expected_mime_type, bytes)) {
    throw new MediaValidationError('Le contenu du fichier ne correspond pas à son type annoncé.')
  }
  const sha256 = await sha256Bytes(bytes)
  if (sha256 !== session.expected_sha256) {
    throw new MediaValidationError('L’empreinte du fichier ne correspond pas à la session.')
  }

  if (session.status === 'uploaded' && session.staging_key) {
    const existing = await staging.head(session.staging_key)
    if (existing?.size === bytes.byteLength) {
      return {
        sessionId: session.id,
        familyId: session.family_id,
        status: 'uploaded',
        byteSize: bytes.byteLength,
        sha256,
      }
    }
    throw new MediaConflictError('Le fichier de cette session est indisponible. Recommencez l’envoi.')
  }

  const stagingKey = `staging/${session.id}/${recordId('object')}.${extensionForMime(session.expected_mime_type)}`
  await staging.put(stagingKey, bytes, {
    httpMetadata: { contentType: session.expected_mime_type },
    customMetadata: {
      sessionId: session.id,
      familyId: session.family_id,
      sha256,
      verified: 'true',
    },
  })
  const stored = await staging.head(stagingKey)
  if (!stored || stored.size !== bytes.byteLength) {
    throw new MediaValidationError('Le stockage temporaire n’a pas confirmé le fichier.')
  }
  await db
    .prepare(
      `UPDATE upload_sessions
         SET status = 'uploaded', staging_key = ?, verified_sha256 = ?, verified_byte_size = ?, updated_at = ?
       WHERE id = ? AND status = 'pending'`,
    )
    .bind(stagingKey, sha256, bytes.byteLength, nowIso(), session.id)
    .run()
  return {
    sessionId: session.id,
    familyId: session.family_id,
    status: 'uploaded',
    byteSize: bytes.byteLength,
    sha256,
  }
}

async function verifyStagedObject(
  staging: R2Bucket,
  session: MediaSessionRow,
): Promise<{ size: number; sha256: string }> {
  if (!session.staging_key) throw new MediaValidationError('Fichier temporaire manquant.')
  const object = await staging.head(session.staging_key)
  if (!object || object.size !== session.verified_byte_size) {
    throw new MediaValidationError('Un fichier temporaire est introuvable. Recommencez l’envoi.')
  }
  const storedHash = object.customMetadata?.sha256 ?? session.verified_sha256
  if (!storedHash || storedHash !== session.expected_sha256) {
    throw new MediaValidationError('L’intégrité d’un fichier temporaire n’est pas confirmée.')
  }
  return { size: object.size, sha256: storedHash }
}

export interface MediaAssetView extends MediaLibraryItem {
  translations: Partial<Record<'fr' | 'en' | 'ar', {
    altText: string
    caption: string
    translationStatus: string
    needsReview: boolean
  }>>
  files: Array<{
    id: string
    role: string
    kind: string
    width: number | null
    height: number | null
    mimeType: string
    byteSize: number
    isPrimary: boolean
    previewPath: string
  }>
  references: Array<{
    type: string
    id: string
    field: string
    surface: string
  }>
  revisions: Array<{
    id: string
    action: string
    actorEmail: string
    createdAt: string
  }>
}

function toLibraryItem(row: MediaAssetRowLike): MediaLibraryItem {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    altText: row.alt_text ?? '',
    caption: row.caption ?? '',
    familyId: row.family_id ?? '',
    sourceAssetId: row.source_asset_id ?? null,
    decorative: row.is_decorative === 1,
    provenance: row.provenance,
    verificationStatus: row.verification_status,
    status: row.status,
    version: row.version,
    mimeType: row.mime_type,
    byteSize: row.byte_size,
    originalByteSize: row.original_byte_size,
    width: row.width,
    height: row.height,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    revokedAt: row.revoked_at ?? null,
    referenceCount: Number(row.reference_count ?? 0),
    // Legacy seeded rows are visible placeholders with no upload bytes. They
    // must not advertise a private-bytes endpoint that can only return 404.
    previewPath:
      row.public_key || row.staging_key
        ? `/api/media/${row.id}/bytes`
        : row.placeholder_key || '/media/placeholder.svg',
  }
}

export async function finalizeMediaAsset(
  env: CloudflareEnv,
  input: FinalizeInput,
  actor: AdminActor,
): Promise<MediaAssetView> {
  const { db, staging } = requireBindings(env)
  const sessions: MediaSessionRow[] = []
  for (const sessionId of input.sessionIds) {
    const session = await getSession(db, sessionId)
    if (!session) throw new MediaValidationError('Session d’envoi introuvable.')
    if (session.family_id !== input.familyId) {
      throw new MediaValidationError('Les fichiers n’appartiennent pas au même ajout.')
    }
    if (session.actor_email !== actor.email) throw new MediaValidationError('Session d’envoi invalide.')
    if (session.status !== 'uploaded') {
      throw new MediaConflictError('Tous les fichiers doivent être envoyés avant l’ajout.')
    }
    sessions.push(session)
  }

  const roles = sessions.map((session) => session.role)
  if (new Set(roles).size !== roles.length) {
    throw new MediaValidationError('Deux fichiers ne peuvent pas utiliser le même rôle.')
  }
  const kinds = new Set(sessions.map((session) => session.kind))
  if (kinds.size !== 1) throw new MediaValidationError('Les fichiers doivent être du même type.')
  const kind = sessions[0]!.kind
  if (kind === 'video') {
    if (!roles.some((role) => role.startsWith('video-')) || !roles.some((role) => role.startsWith('poster-'))) {
      throw new MediaValidationError('Une vidéo nécessite un fichier vidéo et une affiche.')
    }
  } else if (roles.some((role) => role.startsWith('video-') || role.startsWith('poster-'))) {
    throw new MediaValidationError('Rôle de fichier invalide pour une image.')
  }

  for (const session of sessions) {
    await verifyStagedObject(staging, session)
  }

  let assetId = input.assetId
  if (assetId) {
    const existing = await getAsset(db, assetId)
    if (existing) throw new MediaConflictError('Cet identifiant de média existe déjà.')
  } else {
    assetId = `media-${crypto.randomUUID()}`
  }

  const previous = await queryAll<MediaAssetRowLike>(
    db,
    `SELECT * FROM media_assets WHERE family_id = ? ORDER BY version DESC, created_at DESC LIMIT 1`,
    [input.familyId],
  )
  const source = previous[0]
  const version = source ? source.version + 1 : 1
  const primary = primaryRole(roles)
  const primarySession = sessions.find((session) => session.role === primary)!
  const createdAt = nowIso()
  const primaryPublicKey = `public/media/${assetId}/v${version}/${primary}.${extensionForMime(primarySession.expected_mime_type)}`

  const statements = [
    db
      .prepare(
        `INSERT INTO media_assets
           (id, kind, public_key, staging_key, legacy_key, placeholder_key, sha256, mime_type,
            byte_size, width, height, duration_ms, verification_status, status, version,
            created_at, updated_at, title, is_decorative, provenance, source_asset_id,
            family_id, crop_json, original_byte_size, original_mime_type, uploaded_by,
            finalized_at, published_at, archived_from_status)
         VALUES (?, ?, ?, ?, '', '/media/placeholder.svg', ?, ?, ?, ?, ?, ?, 'unverified',
                 'staging', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '')`,
      )
      .bind(
        assetId,
        kind,
        primaryPublicKey,
        primarySession.staging_key,
        primarySession.verified_sha256,
        primarySession.expected_mime_type,
        primarySession.verified_byte_size,
        primarySession.width,
        primarySession.height,
        primarySession.duration_ms,
        version,
        createdAt,
        createdAt,
        input.title,
        input.decorative ? 1 : 0,
        input.provenance,
        source?.id ?? null,
        input.familyId,
        JSON.stringify(input.crop),
        Math.max(...sessions.map((session) => session.verified_byte_size), input.originalByteSize ?? 0),
        input.originalMimeType || primarySession.expected_mime_type,
        actor.email,
        createdAt,
      ),
    db
      .prepare(
        `INSERT INTO media_asset_translations
           (asset_id, locale, alt_text, caption, version, updated_at)
         VALUES (?, 'fr', ?, ?, 1, ?)
         ON CONFLICT(asset_id, locale) DO UPDATE SET
           alt_text = excluded.alt_text,
           caption = excluded.caption,
           version = media_asset_translations.version + 1,
           updated_at = excluded.updated_at`,
      )
      .bind(assetId, input.decorative ? '' : input.altText, input.caption, createdAt),
    ...(['en', 'ar'] as const).map((locale) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO media_asset_translations
             (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
           VALUES (?, ?, '', '', 'missing', '', 1, 1, ?)`,
        )
        .bind(assetId, locale, createdAt),
    ),
    draftStatement(db, 'media_asset', assetId, version, actor, 'media.finalize', createdAt),
    auditStatement(
      db,
      actor,
      'media.finalize',
      'media_asset',
      assetId,
      'success',
      { familyId: input.familyId, kind, byteSize: primarySession.verified_byte_size },
      createdAt,
    ),
  ]

  const roleOrder = [...roles].sort(
    (a, b) => roleWidth(b) - roleWidth(a) || a.localeCompare(b),
  )
  for (const [index, role] of roleOrder.entries()) {
    const session = sessions.find((entry) => entry.role === role)!
    const publicKey = `public/media/${assetId}/v${version}/${role}.${extensionForMime(session.expected_mime_type)}`
    statements.push(
      db
        .prepare(
          `INSERT INTO media_asset_files
             (id, asset_id, role, kind, width, height, mime_type, byte_size, sha256,
              staging_key, public_key, is_primary, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          recordId('file'),
          assetId,
          role,
          roleKind(role),
          session.width,
          session.height,
          session.expected_mime_type,
          session.verified_byte_size,
          session.verified_sha256,
          session.staging_key,
          publicKey,
          role === primary ? 1 : 0,
          index,
          createdAt,
        ),
    )
  }
  for (const session of sessions) {
    // Unique lock makes concurrent finalization atomic even though D1 does not
    // abort a batch when an UPDATE affects zero rows.
    statements.push(
      db
        .prepare(`INSERT INTO media_finalize_locks (session_id, created_at) VALUES (?, ?)`)
        .bind(session.id, createdAt),
    )
  }
  const sessionStatementStart = statements.length
  for (const session of sessions) {
    statements.push(
      db
        .prepare(`UPDATE upload_sessions SET status = 'finalized', updated_at = ? WHERE id = ? AND status = 'uploaded'`)
        .bind(createdAt, session.id),
    )
  }
  if (source) {
    statements.push(...(await repointDraftReferences(db, source.id, assetId, actor, createdAt)))
  }
  let results: Awaited<ReturnType<D1Database['batch']>>
  try {
    results = await db.batch(statements)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/UNIQUE|constraint/i.test(message)) {
      throw new MediaConflictError('Ce fichier a déjà été ajouté à la médiathèque.')
    }
    throw error
  }
  for (let index = 0; index < sessions.length; index += 1) {
    if (!changed(results[sessionStatementStart + index])) {
      throw new MediaConflictError('Ce fichier a déjà été ajouté à la médiathèque.')
    }
  }
  const detail = await readMediaAsset(db, assetId)
  if (!detail) throw new MediaValidationError('Le média n’a pas pu être relu.')
  return detail
}

export async function listMediaAssets(db: D1Database, query: ListQuery): Promise<{
  items: MediaLibraryItem[]
  nextCursor: string | null
  total: number
  limit: number
}> {
  const clauses: string[] = []
  const params: (string | number)[] = []
  if (query.q) {
    clauses.push(
      `(m.id LIKE ? ESCAPE '\\' OR COALESCE(t.alt_text, '') LIKE ? ESCAPE '\\' OR m.title LIKE ? ESCAPE '\\')`,
    )
    const term = `%${escapeLike(query.q)}%`
    params.push(term, term, term)
  }
  if (query.kind !== 'all') {
    clauses.push('m.kind = ?')
    params.push(query.kind)
  }
  if (query.status !== 'all') {
    clauses.push('m.status = ?')
    params.push(query.status)
  }
  if (query.provenance !== 'all') {
    clauses.push('m.provenance = ?')
    params.push(query.provenance)
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
  const countRows = await queryAll<{ count: number }>(
    db,
    `SELECT COUNT(*) AS count FROM media_assets m
       LEFT JOIN media_asset_translations t ON t.asset_id = m.id AND t.locale = 'fr' ${where}`,
    params,
  )
  const order =
    query.sort === 'oldest'
      ? 'm.created_at ASC, m.id ASC'
      : query.sort === 'name'
        ? 'm.title ASC, m.id ASC'
        : query.sort === 'size'
          ? 'm.byte_size DESC, m.id ASC'
          : 'm.created_at DESC, m.id DESC'
  const offset = decodeCursor(query.cursor)
  const rows = await queryAll<MediaAssetRowLike>(
    db,
    `SELECT m.*, COALESCE(t.alt_text, '') AS alt_text, COALESCE(t.caption, '') AS caption,
            (SELECT COUNT(*) FROM media_references r WHERE r.asset_id = m.id) AS reference_count
       FROM media_assets m
       LEFT JOIN media_asset_translations t ON t.asset_id = m.id AND t.locale = 'fr'
       ${where}
       ORDER BY ${order}
       LIMIT ? OFFSET ?`,
    [...params, query.limit + 1, offset],
  )
  const hasMore = rows.length > query.limit
  const items = rows.slice(0, query.limit).map(toLibraryItem)
  return {
    items,
    nextCursor: hasMore ? encodeCursor(offset + query.limit) : null,
    total: Number(countRows[0]?.count ?? 0),
    limit: query.limit,
  }
}

export async function readMediaAsset(db: D1Database, id: string): Promise<MediaAssetView | null> {
  const row = await queryAll<MediaAssetRowLike>(
    db,
    `SELECT m.*, COALESCE(t.alt_text, '') AS alt_text, COALESCE(t.caption, '') AS caption,
            (SELECT COUNT(*) FROM media_references r WHERE r.asset_id = m.id) AS reference_count
       FROM media_assets m
       LEFT JOIN media_asset_translations t ON t.asset_id = m.id AND t.locale = 'fr'
      WHERE m.id = ? LIMIT 1`,
    [id],
  )
  const asset = row[0]
  if (!asset) return null
  const [files, references, revisions, translations] = await Promise.all([
    queryAll<MediaFileRow>(
      db,
      `SELECT * FROM media_asset_files WHERE asset_id = ? ORDER BY sort_order, role`,
      [id],
    ),
    queryAll<{ reference_type: string; reference_id: string; field_name: string; surface: string }>(
      db,
      `SELECT reference_type, reference_id, field_name, surface
         FROM media_references WHERE asset_id = ? ORDER BY reference_type, reference_id`,
      [id],
    ),
    queryAll<{ id: string; action: string; actor_email: string; created_at: string }>(
      db,
      `SELECT id, action, actor_email, created_at FROM content_revisions
        WHERE entity_type = 'media_asset' AND entity_id = ?
        ORDER BY created_at DESC LIMIT 10`,
      [id],
    ),
    queryAll<{
      locale: 'fr' | 'en' | 'ar'
      alt_text: string
      caption: string
      translation_status: string
      needs_review: number
    }>(
      db,
      `SELECT locale, alt_text, caption, translation_status, needs_review
         FROM media_asset_translations WHERE asset_id = ? ORDER BY locale`,
      [id],
    ),
  ])
  return {
    ...toLibraryItem(asset),
    translations: Object.fromEntries(
      translations.map((translation) => [translation.locale, {
        altText: translation.alt_text,
        caption: translation.caption,
        translationStatus: translation.translation_status,
        needsReview: translation.needs_review === 1,
      }]),
    ),
    files: files.map((file) => ({
      id: file.id,
      role: file.role,
      kind: file.kind,
      width: file.width,
      height: file.height,
      mimeType: file.mime_type,
      byteSize: file.byte_size,
      isPrimary: file.is_primary === 1,
      previewPath: `/api/media/${id}/bytes?role=${encodeURIComponent(file.role)}`,
    })),
    references: references.map((reference) => ({
      type: reference.reference_type,
      id: reference.reference_id,
      field: reference.field_name,
      surface: reference.surface,
    })),
    revisions: revisions.map((revision) => ({
      id: revision.id,
      action: revision.action,
      actorEmail: revision.actor_email,
      createdAt: revision.created_at,
    })),
  }
}

export async function updateMediaAsset(
  db: D1Database,
  id: string,
  input: UpdateInput,
  actor: AdminActor,
): Promise<MediaAssetView> {
  const current = await getAsset(db, id)
  if (!current) throw new MediaValidationError('Média introuvable.')
  if (current.version !== input.expectedVersion) {
    throw new MediaConflictError('Le média a changé entre-temps. Rechargez la page.')
  }
  if (current.status === 'archived') throw new MediaValidationError('Ce média est archivé.')
  const translation = await queryAll<{ alt_text: string; caption: string }>(
    db,
    `SELECT alt_text, caption FROM media_asset_translations WHERE asset_id = ? AND locale = 'fr' LIMIT 1`,
    [id],
  )
  const decorative = input.decorative ?? current.is_decorative === 1
  const altText = input.altText ?? translation[0]?.alt_text ?? ''
  if (!decorative && altText.trim().length === 0) {
    throw new MediaValidationError('Saisissez un texte alternatif ou marquez le média comme décoratif.')
  }
  if (
    input.provenance === 'restaurant-photo-owner-confirmed' &&
    input.ownerConfirmed !== true
  ) {
    throw new MediaValidationError('La confirmation explicite du propriétaire est requise.')
  }
  const createdAt = nowIso()
  const after = {
    title: input.title ?? current.title,
    provenance: input.provenance ?? current.provenance,
    verificationStatus:
      (input.provenance ?? current.provenance) === 'restaurant-photo-owner-confirmed'
        ? 'verified'
        : (input.provenance ?? current.provenance) === 'temporary-placeholder'
          ? 'generated-placeholder'
          : 'unverified',
    crop: input.crop ?? JSON.parse(current.crop_json || '{}'),
    decorative,
    altText: decorative ? '' : altText,
    caption: input.caption ?? translation[0]?.caption ?? '',
  }
  const localizedTranslationStatements = Object.entries(input.translations ?? {})
    .filter(([locale]) => locale !== 'fr')
    .map(([locale, value]) =>
      db
        .prepare(
          `INSERT INTO media_asset_translations
             (asset_id, locale, alt_text, caption, translation_status, source_hash, needs_review, version, updated_at)
           VALUES (?, ?, ?, ?, 'machine', '', 1, 1, ?)
           ON CONFLICT(asset_id, locale) DO UPDATE SET
             alt_text = excluded.alt_text,
             caption = excluded.caption,
             translation_status = 'machine',
             needs_review = 1,
             version = media_asset_translations.version + 1,
             updated_at = excluded.updated_at`,
        )
        .bind(id, locale, value.altText, value.caption, createdAt),
    )
  const updateResults = await db.batch([
    db
      .prepare(
        `UPDATE media_assets
            SET title = ?, provenance = ?, verification_status = ?, is_decorative = ?, crop_json = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND status <> 'archived'`,
      )
      .bind(
        after.title,
        after.provenance,
        after.verificationStatus,
        decorative ? 1 : 0,
        JSON.stringify(after.crop),
        createdAt,
        id,
        input.expectedVersion,
      ),
    db
      .prepare(
        `UPDATE media_asset_translations
            SET alt_text = ?, caption = ?, version = version + 1, updated_at = ?
          WHERE asset_id = ? AND locale = 'fr'`,
      )
      .bind(after.altText, after.caption, createdAt, id),
    ...localizedTranslationStatements,
    draftStatement(db, 'media_asset', id, input.expectedVersion + 1, actor, 'media.update', createdAt),
    revisionStatement(
      db,
      actor,
      'media_asset',
      id,
      'fr',
      'media.update',
      {
        title: current.title,
        provenance: current.provenance,
        verificationStatus: current.verification_status,
        crop: current.crop_json,
        altText: translation[0]?.alt_text ?? '',
        caption: translation[0]?.caption ?? '',
      },
      after,
      createdAt,
    ),
    auditStatement(db, actor, 'media.update', 'media_asset', id, 'success', { version: after.title ? input.expectedVersion + 1 : 0 }, createdAt),
  ])
  if (!changed(updateResults[0])) {
    throw new MediaConflictError('Le média a changé entre-temps. Rechargez la page.')
  }
  const detail = await readMediaAsset(db, id)
  if (!detail) throw new MediaValidationError('Le média n’a pas pu être relu.')
  return detail
}

/**
 * A replacement uploads a new immutable version in the same family. Draft
 * references follow the new version immediately; published rows and retained
 * snapshots keep the old version until an explicit publication moves them.
 */
async function repointDraftReferences(
  db: D1Database,
  sourceId: string,
  nextId: string,
  actor: AdminActor,
  createdAt: string,
): Promise<import('./types').D1PreparedStatement[]> {
  const statements: import('./types').D1PreparedStatement[] = []
  const simpleTables = [
    { type: 'menu_item', table: 'menu_items', column: 'image_asset_id' },
    { type: 'flavor', table: 'flavors', column: 'image_asset_id' },
    { type: 'gallery_item', table: 'gallery_items', column: 'asset_id' },
  ] as const
  for (const spec of simpleTables) {
    const rows = await queryAll<{ id: string; version: number }>(
      db,
      `SELECT id, version FROM ${spec.table} WHERE ${spec.column} = ? AND status = 'draft'`,
      [sourceId],
    )
    for (const row of rows) {
      statements.push(
        db
          .prepare(
            `UPDATE ${spec.table} SET ${spec.column} = ?, version = version + 1, updated_at = ?
              WHERE id = ? AND version = ? AND status = 'draft'`,
          )
          .bind(nextId, createdAt, row.id, row.version),
        draftStatement(db, spec.type, row.id, row.version + 1, actor, 'media.replace', createdAt),
        db
          .prepare(`UPDATE media_references SET asset_id = ? WHERE reference_type = ? AND reference_id = ?`)
          .bind(nextId, spec.type, row.id),
      )
    }
  }

  const seoRows = await queryAll<{ page_id: string; locale: string; version: number }>(
    db,
    `SELECT page_id, locale, version FROM seo_pages WHERE social_image_asset_id = ? AND status = 'draft'`,
    [sourceId],
  )
  for (const row of seoRows) {
    const entityId = `${row.page_id}:${row.locale}`
    statements.push(
      db
        .prepare(
          `UPDATE seo_pages SET social_image_asset_id = ?, version = version + 1, updated_at = ?
            WHERE page_id = ? AND locale = ? AND version = ? AND status = 'draft'`,
        )
        .bind(nextId, createdAt, row.page_id, row.locale, row.version),
      draftStatement(db, 'seo_page', entityId, row.version + 1, actor, 'media.replace', createdAt),
      db
        .prepare(`UPDATE media_references SET asset_id = ? WHERE reference_type = 'seo_page' AND reference_id = ?`)
        .bind(nextId, entityId),
    )
  }

  const blockRows = await queryAll<{ id: string; version: number; data_json: string }>(
    db,
    `SELECT id, version, data_json FROM content_blocks
      WHERE status = 'draft' AND data_json LIKE ?`,
    [`%"${sourceId}"%`],
  )
  for (const row of blockRows) {
    if (!row.data_json.includes(`"${sourceId}"`)) continue
    statements.push(
      db
        .prepare(
          `UPDATE content_blocks
              SET data_json = replace(data_json, ?, ?), version = version + 1, updated_at = ?
            WHERE id = ? AND version = ? AND status = 'draft'`,
        )
        .bind(`"${sourceId}"`, `"${nextId}"`, createdAt, row.id, row.version),
      draftStatement(db, 'content_block', row.id, row.version + 1, actor, 'media.replace', createdAt),
      db
        .prepare(`UPDATE media_references SET asset_id = ? WHERE reference_type = 'content_block' AND reference_id = ?`)
        .bind(nextId, row.id),
    )
  }
  return statements
}

async function referencedByPublishedSnapshots(env: CloudflareEnv, assetId: string): Promise<boolean> {
  if (!env.DB || !env.CONTENT_SNAPSHOTS) return false
  const versions = await queryAll<{ snapshot_key: string }>(
    env.DB,
    `SELECT snapshot_key FROM publication_versions ORDER BY version DESC`,
  )
  const files = await queryAll<{ public_key: string }>(
    env.DB,
    `SELECT public_key FROM media_asset_files WHERE asset_id = ?`,
    [assetId],
  )
  const keys = new Set(files.map((file) => file.public_key).filter(Boolean))
  if (keys.size === 0) return false
  for (const version of versions) {
    const object = await env.CONTENT_SNAPSHOTS.get(version.snapshot_key)
    if (!object) continue
    const text = await object.text()
    for (const key of keys) {
      if (text.includes(key)) return true
    }
  }
  return false
}

export async function archiveMediaAsset(
  env: CloudflareEnv,
  id: string,
  input: ActionInput,
  actor: AdminActor,
): Promise<MediaAssetView> {
  const { db } = requireBindings(env)
  const asset = await getAsset(db, id)
  if (!asset) throw new MediaValidationError('Média introuvable.')
  if (asset.status === 'archived') throw new MediaConflictError('Ce média est déjà archivé.')
  if (asset.status === 'published' || Number(asset.reference_count ?? 0) > 0) {
    throw new MediaValidationError('Ce média est utilisé; il ne peut pas être archivé.')
  }
  if (await referencedByPublishedSnapshots(env, id)) {
    throw new MediaValidationError('Ce média appartient à une version publiée conservée.')
  }
  const createdAt = nowIso()
  const archiveResults = await db.batch([
    db
      .prepare(
        `UPDATE media_assets
            SET status = 'archived', archived_from_status = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND status = 'staging'`,
      )
      .bind(asset.status, createdAt, id, input.expectedVersion),
    db
      .prepare(`DELETE FROM admin_draft_changes WHERE entity_type = 'media_asset' AND entity_id = ?`)
      .bind(id),
    auditStatement(db, actor, 'media.archive', 'media_asset', id, 'success', { reason: input.reason }, createdAt),
  ])
  if (!changed(archiveResults[0])) {
    throw new MediaConflictError('Le média a changé entre-temps. Rechargez la page.')
  }
  const detail = await readMediaAsset(db, id)
  if (!detail) throw new MediaValidationError('Le média n’a pas pu être relu.')
  return detail
}

export async function restoreMediaAsset(
  env: CloudflareEnv,
  id: string,
  input: ActionInput,
  actor: AdminActor,
): Promise<MediaAssetView> {
  const { db } = requireBindings(env)
  const asset = await getAsset(db, id)
  if (!asset) throw new MediaValidationError('Média introuvable.')
  if (asset.status !== 'archived') throw new MediaConflictError('Ce média n’est pas archivé.')
  const restoredStatus = asset.archived_from_status === 'published' ? 'published' : 'staging'
  const createdAt = nowIso()
  const restoreResults = await db.batch([
    db
      .prepare(
        `UPDATE media_assets
            SET status = ?, archived_from_status = '', version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND status = 'archived'`,
      )
      .bind(restoredStatus, createdAt, id, input.expectedVersion),
    draftStatement(db, 'media_asset', id, input.expectedVersion + 1, actor, 'media.restore', createdAt),
    auditStatement(db, actor, 'media.restore', 'media_asset', id, 'success', { reason: input.reason }, createdAt),
  ])
  if (!changed(restoreResults[0])) {
    throw new MediaConflictError('Le média a changé entre-temps. Rechargez la page.')
  }
  const detail = await readMediaAsset(db, id)
  if (!detail) throw new MediaValidationError('Le média n’a pas pu être relu.')
  return detail
}

export async function deleteMediaAsset(
  env: CloudflareEnv,
  id: string,
  input: ActionInput,
  actor: AdminActor,
): Promise<{ id: string; deleted: true }> {
  const { db, staging } = requireBindings(env)
  const asset = await getAsset(db, id)
  if (!asset) throw new MediaValidationError('Média introuvable.')
  if (asset.status === 'published') {
    throw new MediaValidationError('Un média publié ne peut pas être supprimé; archivez-le d’abord.')
  }
  if (asset.reference_count && Number(asset.reference_count) > 0) {
    throw new MediaValidationError('Ce média est utilisé et ne peut pas être supprimé.')
  }
  if (await referencedByPublishedSnapshots(env, id)) {
    throw new MediaValidationError('Ce média appartient à une version publiée conservée.')
  }
  const files = await queryAll<MediaFileRow>(
    db,
    `SELECT * FROM media_asset_files WHERE asset_id = ?`,
    [id],
  )
  const createdAt = nowIso()
  const deleteResults = await db.batch([
    db.prepare(`DELETE FROM media_assets WHERE id = ? AND version = ? AND status <> 'published' RETURNING id`).bind(id, input.expectedVersion),
    db.prepare(`DELETE FROM admin_draft_changes WHERE entity_type = 'media_asset' AND entity_id = ?`).bind(id),
    auditStatement(db, actor, 'media.delete', 'media_asset', id, 'success', { reason: input.reason }, createdAt),
  ])
  if (!deleteResults[0]?.results?.length) {
    throw new MediaConflictError('Le média a changé entre-temps. Rechargez la page.')
  }
  // Object deletion happens only after the database commit, so a failed or
  // stale delete can never leave a usable row pointing at removed bytes.
  for (const file of files) {
    if (file.staging_key) await staging.delete(file.staging_key)
    if (file.public_key && env.MEDIA_PUBLIC) await env.MEDIA_PUBLIC.delete(file.public_key)
  }
  return { id, deleted: true }
}

/**
 * Ordinary removal only unlinks an asset. Revocation is a separate, deliberate
 * action: it removes all public objects and asks the public Worker to purge the
 * exact immutable URLs. Already downloaded copies cannot be recalled.
 */
export async function revokeMediaAsset(
  env: CloudflareEnv,
  id: string,
  input: ActionInput,
  actor: AdminActor,
): Promise<MediaAssetView> {
  const { db, staging } = requireBindings(env)
  const asset = await getAsset(db, id)
  if (!asset) throw new MediaValidationError('Média introuvable.')
  if (!input.reason.trim()) throw new MediaValidationError('Indiquez le motif de la révocation.')
  if (asset.status === 'published' || Number(asset.reference_count ?? 0) > 0) {
    throw new MediaValidationError('Désaffectez et archivez d’abord ce média avant de le révoquer.')
  }
  if (await referencedByPublishedSnapshots(env, id)) {
    throw new MediaValidationError('Ce média appartient à une version publiée conservée.')
  }
  if (asset.revoked_at) return readMediaAssetOrThrow(db, id)

  const files = await queryAll<MediaFileRow>(
    db,
    `SELECT * FROM media_asset_files WHERE asset_id = ?`,
    [id],
  )
  const publicKeys = files.map((file) => file.public_key).filter(Boolean)
  const createdAt = nowIso()
  const results = await db.batch([
    db
      .prepare(
        `UPDATE media_assets
            SET status = 'archived', revoked_at = ?, revocation_reason = ?,
                version = version + 1, updated_at = ?
          WHERE id = ? AND version = ? AND status = 'archived'`,
      )
      .bind(createdAt, input.reason.trim(), createdAt, id, input.expectedVersion),
    auditStatement(db, actor, 'media.revoke', 'media_asset', id, 'success', { reason: input.reason }, createdAt),
  ])
  if (!changed(results[0])) {
    throw new MediaConflictError('Le média a changé entre-temps. Rechargez la page.')
  }

  for (const file of files) {
    if (file.staging_key) await staging.delete(file.staging_key)
    if (file.public_key && env.MEDIA_PUBLIC) await env.MEDIA_PUBLIC.delete(file.public_key)
  }
  await requestMediaRevocation(env, publicKeys)
  return readMediaAssetOrThrow(db, id)
}

async function readMediaAssetOrThrow(db: D1Database, id: string): Promise<MediaAssetView> {
  const detail = await readMediaAsset(db, id)
  if (!detail) throw new MediaValidationError('Le média n’a pas pu être relu.')
  return detail
}

export async function readMediaBytes(
  env: CloudflareEnv,
  id: string,
  role: string | undefined,
): Promise<{ bytes: Uint8Array; contentType: string; fileName: string } | null> {
  const { db } = requireBindings(env)
  const asset = await getAsset(db, id)
  if (!asset || asset.status === 'archived') return null
  const files = await queryAll<MediaFileRow>(
    db,
    `SELECT * FROM media_asset_files WHERE asset_id = ? ${role ? 'AND role = ?' : ''}
      ORDER BY is_primary DESC, sort_order LIMIT 1`,
    role ? [id, role] : [id],
  )
  const file = files[0]
  if (!file) return null
  const usePublic = asset.status === 'published'
  const bucket = usePublic ? env.MEDIA_PUBLIC : env.MEDIA_STAGING
  const key = usePublic ? file.public_key : file.staging_key
  if (!bucket || !key) return null
  const object = await bucket.get(key)
  if (!object) return null
  const bytes = new Uint8Array(await object.arrayBuffer())
  return {
    bytes,
    contentType: file.mime_type || object.httpMetadata?.contentType || 'application/octet-stream',
    fileName: `${asset.id}-${file.role}.${extensionForMime(file.mime_type)}`,
  }
}

/** Public Worker reads only keys recorded for a published media object. */
export async function readPublishedMediaObject(
  env: CloudflareEnv,
  publicKey: string,
): Promise<{ bytes: Uint8Array; contentType: string; sha256: string } | null> {
  if (!env.DB || !env.MEDIA_PUBLIC) return null
  if (!/^public\/media\/[a-z0-9-]+\/v\d+\/[a-z0-9-]+\.[a-z0-9]+$/.test(publicKey)) return null
  const files = await queryAll<MediaFileRow>(
    env.DB,
    `SELECT f.* FROM media_asset_files f
       JOIN media_assets m ON m.id = f.asset_id
      WHERE f.public_key = ? AND m.status = 'published' LIMIT 1`,
    [publicKey],
  )
  const file = files[0]
  if (!file) return null
  const object = await env.MEDIA_PUBLIC.get(publicKey)
  if (!object || object.size !== file.byte_size) return null
  const bytes = new Uint8Array(await object.arrayBuffer())
  return {
    bytes,
    contentType: file.mime_type || object.httpMetadata?.contentType || 'application/octet-stream',
    sha256: file.sha256,
  }
}

export function collectPublishedMediaKeys(value: unknown): Set<string> {
  const keys = new Set<string>()
  const walk = (node: unknown, isRoot = false): void => {
    if (typeof node === 'string') {
      const key = node.startsWith('/media/public/media/')
        ? node.slice('/media/'.length)
        : node.startsWith('public/media/')
          ? node
          : null
      if (key) keys.add(key)
      return
    }
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    if (node && typeof node === 'object') {
      for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
        // Snapshot `media` is an inventory list. Only real content fields may
        // decide which files are copied into the public bucket.
        if (isRoot && key === 'media') continue
        walk(child)
      }
    }
  }
  walk(value, true)
  return keys
}

/** Copy referenced staged files into the public bucket before the pointer moves. */
export async function prepareMediaPublication(env: CloudflareEnv, snapshot: unknown): Promise<void> {
  if (!env.DB || !env.MEDIA_PUBLIC || !env.MEDIA_STAGING) return
  const keys = collectPublishedMediaKeys(snapshot)
  if (keys.size === 0) return
  for (const publicKey of keys) {
    const rows = await queryAll<MediaFileRow>(
      env.DB,
      `SELECT f.*, m.status AS asset_status FROM media_asset_files f
         JOIN media_assets m ON m.id = f.asset_id
        WHERE f.public_key = ? LIMIT 1`,
      [publicKey],
    )
    const file = rows[0] as (MediaFileRow & { asset_status: string }) | undefined
    if (!file) throw new MediaValidationError('Le snapshot référence un média inconnu.')
    if (file.asset_status === 'archived') {
      throw new MediaValidationError('Le snapshot référence un média archivé.')
    }
    const existing = await env.MEDIA_PUBLIC.head(publicKey)
    if (existing?.size === file.byte_size) continue
    if (!file.staging_key) throw new MediaValidationError('Fichier publié introuvable.')
    const staged = await env.MEDIA_STAGING.get(file.staging_key)
    if (!staged) throw new MediaValidationError('Un fichier à publier est introuvable.')
    const bytes = new Uint8Array(await staged.arrayBuffer())
    if (bytes.byteLength !== file.byte_size) {
      throw new MediaValidationError('La taille d’un fichier à publier a changé.')
    }
    const hash = await sha256Bytes(bytes)
    if (hash !== file.sha256) {
      throw new MediaValidationError('L’empreinte d’un fichier à publier a changé.')
    }
    await env.MEDIA_PUBLIC.put(publicKey, bytes, {
      httpMetadata: { contentType: file.mime_type },
      customMetadata: {
        assetId: file.asset_id,
        sha256: file.sha256,
        immutable: 'true',
      },
    })
  }
}

/** Readiness check: staged objects may be pending publication, but must exist. */
export async function verifyMediaObjectsForPublication(
  env: CloudflareEnv,
  snapshot: unknown,
  allowStaging: boolean,
): Promise<void> {
  if (!env.DB || !env.MEDIA_PUBLIC || !env.MEDIA_STAGING) return
  const keys = collectPublishedMediaKeys(snapshot)
  for (const publicKey of keys) {
    const rows = await queryAll<MediaFileRow>(
      env.DB,
      `SELECT f.*, m.status AS asset_status FROM media_asset_files f
         JOIN media_assets m ON m.id = f.asset_id
        WHERE f.public_key = ? LIMIT 1`,
      [publicKey],
    )
    const file = rows[0] as (MediaFileRow & { asset_status: string }) | undefined
    if (!file) throw new MediaValidationError('Le snapshot référence un média inconnu.')
    const stagingAsset = file.asset_status === 'staging'
    if (stagingAsset && !allowStaging) {
      throw new MediaValidationError('Le snapshot référence un média non publié.')
    }
    if (file.asset_status === 'archived') {
      throw new MediaValidationError('Le snapshot référence un média archivé.')
    }
    const bucket = stagingAsset ? env.MEDIA_STAGING : env.MEDIA_PUBLIC
    const key = stagingAsset ? file.staging_key : file.public_key
    const object = await bucket.head(key)
    if (!object || object.size !== file.byte_size) {
      throw new MediaValidationError('Un fichier média référencé est manquant ou incomplet.')
    }
  }
}

/** Used by publication checks and rollback before the public pointer moves. */
export async function verifyPublishedMediaObjects(env: CloudflareEnv, snapshot: unknown): Promise<void> {
  if (!env.DB || !env.MEDIA_PUBLIC) return
  const keys = collectPublishedMediaKeys(snapshot)
  for (const publicKey of keys) {
    const rows = await queryAll<MediaFileRow>(
      env.DB,
      `SELECT f.*, m.status AS asset_status FROM media_asset_files f
         JOIN media_assets m ON m.id = f.asset_id
        WHERE f.public_key = ? LIMIT 1`,
      [publicKey],
    )
    const file = rows[0] as (MediaFileRow & { asset_status: string }) | undefined
    if (!file || file.asset_status !== 'published') {
      throw new MediaValidationError('Un média référencé n’est pas publié.')
    }
    const object = await env.MEDIA_PUBLIC.head(publicKey)
    if (!object || object.size !== file.byte_size) {
      throw new MediaValidationError('Un fichier média publié est manquant ou incomplet.')
    }
  }
}

export async function readMediaUsage(env: CloudflareEnv): Promise<{
  totalAssets: number
  stagingAssets: number
  publishedAssets: number
  archivedAssets: number
  trackedBytes: number
  stagingBytes: number
  largeFiles: number
  unusedAssets: number
  cleanupCandidates: Array<{ id: string; title: string; status: string; byteSize: number }>
}> {
  const db = requireBindings(env).db
  const [summary] = await queryAll<{
    total_assets: number
    staging_assets: number
    published_assets: number
    archived_assets: number
    tracked_bytes: number
    staging_bytes: number
    large_files: number
    unused_assets: number
  }>(
    db,
    `SELECT
       COUNT(*) AS total_assets,
       SUM(CASE WHEN status = 'staging' THEN 1 ELSE 0 END) AS staging_assets,
       SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_assets,
       SUM(CASE WHEN status = 'archived' THEN 1 ELSE 0 END) AS archived_assets,
       SUM(byte_size) AS tracked_bytes,
       SUM(CASE WHEN status = 'staging' THEN byte_size ELSE 0 END) AS staging_bytes,
       SUM(CASE WHEN byte_size > 5242880 THEN 1 ELSE 0 END) AS large_files,
       SUM(CASE WHEN status <> 'archived' AND id NOT IN (SELECT asset_id FROM media_references) THEN 1 ELSE 0 END) AS unused_assets
     FROM media_assets`,
  )
  const candidates = await queryAll<MediaAssetRowLike>(
    db,
    `SELECT m.*, '' AS alt_text, '' AS caption, 0 AS reference_count
       FROM media_assets m
      WHERE m.status = 'staging'
        AND m.id NOT IN (SELECT asset_id FROM media_references)
      ORDER BY m.byte_size DESC LIMIT 8`,
  )
  return {
    totalAssets: Number(summary?.total_assets ?? 0),
    stagingAssets: Number(summary?.staging_assets ?? 0),
    publishedAssets: Number(summary?.published_assets ?? 0),
    archivedAssets: Number(summary?.archived_assets ?? 0),
    trackedBytes: Number(summary?.tracked_bytes ?? 0),
    stagingBytes: Number(summary?.staging_bytes ?? 0),
    largeFiles: Number(summary?.large_files ?? 0),
    unusedAssets: Number(summary?.unused_assets ?? 0),
    cleanupCandidates: candidates.map((row) => ({
      id: row.id,
      title: row.title || row.id,
      status: row.status,
      byteSize: row.byte_size,
    })),
  }
}
