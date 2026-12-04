import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { handleAdminApiRequest } from '../src/lib/admin/api'
import { readAdminRuntimeSettings, type AdminRuntimeSettings } from '../src/lib/admin/settings'
import type { JwtVerifier } from '../src/lib/auth/cloudflare-access'
import { sha256Bytes } from '../src/lib/db/checksum'
import { publishSite } from '../src/lib/db/mutations'
import {
  publicMediaKeyFromPath,
  readPublishedMediaObject,
} from '../src/lib/db/media-public'
import { rollbackPublication } from '../src/lib/db/publication-admin'
import { buildPublishedSite, getPublicationStateRow, queryAll, readCurrentPublishedSite } from '../src/lib/db/read'
import type { CloudflareEnv, D1PreparedStatement } from '../src/lib/db/types'
import { assessMediaCapabilities } from '../src/lib/contracts/media-capabilities'
import {
  matchesMediaSignature,
  mediaFinalizeSchema,
  mediaUploadCreateSchema,
} from '../src/lib/contracts/media-admin'

const appEnv = env as unknown as CloudflareEnv
const db = appEnv.DB!

const settings: AdminRuntimeSettings = readAdminRuntimeSettings({
  APP_ENV: 'local',
  ADMIN_ALLOWED_EMAILS: 'owner@example.com',
  CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
  CF_ACCESS_AUD: 'aud-example-secret',
  ADMIN_BASE_URL: 'http://localhost:8788',
  PUBLIC_SITE_URL: 'http://localhost:4321',
  ALLOW_DEV_AUTH_BYPASS: 'false',
})

const approvedVerifier: JwtVerifier = async () => ({ payload: { email: 'owner@example.com' } })
const unapprovedVerifier: JwtVerifier = async () => ({ payload: { email: 'intruder@example.com' } })
const rejectingVerifier: JwtVerifier = async () => {
  throw new Error('jwt verification failed')
}

interface SessionView {
  sessionId: string
  familyId: string
  uploadPath: string
  expiresAt: string
  maxBytes: number
}

interface MediaView {
  id: string
  familyId: string
  sourceAssetId: string | null
  version: number
  status: string
  kind: string
  mimeType: string
  width: number | null
  height: number | null
  referenceCount: number
  files: Array<{ role: string; kind: string; previewPath: string }>
}

function request(path: string, method = 'GET', body?: unknown, headers: HeadersInit = {}): Request {
  const mutation = method !== 'GET'
  return new Request(`http://localhost:8788${path}`, {
    method,
    headers: {
      'cf-access-jwt-assertion': 'signed.jwt.token',
      ...(mutation
        ? {
            origin: 'http://localhost:8788',
            'content-type': 'application/json',
            'x-correlation-id': crypto.randomUUID(),
          }
        : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

async function call(path: string, method = 'GET', body?: unknown, status = 200, verifier = approvedVerifier) {
  const response = await handleAdminApiRequest(request(path, method, body), {
    env: appEnv,
    settings,
    verifier,
  })
  expect(response.status, await response.clone().text()).toBe(status)
  return (await response.json()) as { data?: unknown; error?: string }
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function jpegBytes(fill = 0): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, fill, fill, fill, fill, 0xff, 0xd9])
}

function webpBytes(): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x18, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0, 0, 0, 0, 0xff, 0xd9, 0, 0,
  ])
}

function webmBytes(): Uint8Array {
  return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81, 0x01])
}

async function createSession(
  bytes: Uint8Array,
  mimeType: string,
  role: string,
  familyId: string,
  overrides: Record<string, unknown> = {},
): Promise<SessionView> {
  const payload = {
    kind: role.startsWith('video-') || role.startsWith('poster-') || mimeType.startsWith('video/')
      ? 'video'
      : 'image',
    role,
    fileName: `phase5-${role}.${mimeType.split('/')[1]}`,
    contentType: mimeType,
    byteSize: bytes.byteLength,
    sha256: await sha256Bytes(bytes),
    width: mimeType.startsWith('video/') ? null : 640,
    height: mimeType.startsWith('video/') ? null : 480,
    durationMs: mimeType.startsWith('video/') ? 1500 : null,
    familyId,
    purpose: role.startsWith('poster-') ? 'gallery' : 'menu-card',
    originalByteSize: bytes.byteLength * 2,
    originalMimeType: mimeType,
    ...overrides,
  }
  const result = await call('/api/media-uploads', 'POST', payload, 201)
  return result.data as SessionView
}

async function putBytes(session: SessionView, bytes: Uint8Array, contentType: string, status = 200) {
  const response = await handleAdminApiRequest(
    new Request(`http://localhost:8788${session.uploadPath}`, {
      method: 'PUT',
      headers: {
        'cf-access-jwt-assertion': 'signed.jwt.token',
        origin: 'http://localhost:8788',
        'content-type': contentType,
        'x-correlation-id': crypto.randomUUID(),
      },
      body: arrayBuffer(bytes),
    }),
    { env: appEnv, settings, verifier: approvedVerifier },
  )
  expect(response.status, await response.clone().text()).toBe(status)
  return response
}

async function finalizeImage(familyId: string, sessionIds: string[], title: string): Promise<MediaView> {
  const input = {
    familyId,
    sessionIds,
    title,
    altText: 'Poulet grillé péri-péri, photo de test.',
    decorative: false,
    caption: 'Photo de test pour la publication.',
    provenance: 'restaurant-photo-unverified',
    ownerConfirmed: false,
    originalByteSize: 32000,
    originalMimeType: 'image/jpeg',
    crop: { preset: 'menu-card', x: 0, y: 0, width: 1, height: 1 },
  }
  expect(mediaFinalizeSchema.safeParse(input).success).toBe(true)
  const result = await call('/api/media', 'POST', input, 201)
  return result.data as MediaView
}

async function firstDish() {
  const rows = await queryAll<{
    id: string
    category_id: string
    sort_order: number
    is_available: number
    portion_count: number | null
    image_asset_id: string | null
    version: number
    name: string
    description: string
  }>(
    db,
    `SELECT i.id, i.category_id, i.sort_order, i.is_available, i.portion_count, i.image_asset_id, i.version,
            t.name, COALESCE(d.description, '') AS description
       FROM menu_items i
       JOIN menu_item_translations t ON t.item_id = i.id AND t.locale = 'fr'
       LEFT JOIN menu_item_translations d ON d.item_id = i.id AND d.locale = 'fr'
      WHERE i.status = 'published'
      ORDER BY i.id LIMIT 1`,
  )
  return rows[0]
}

async function updateDishImage(dish: NonNullable<Awaited<ReturnType<typeof firstDish>>>, assetId: string | null) {
  return call(`/api/dishes/${dish.id}`, 'PATCH', {
    categoryId: dish.category_id,
    names: { fr: dish.name },
    descriptions: { fr: dish.description },
    servesLabels: {},
    badges: {},
    sortOrder: dish.sort_order,
    isAvailable: dish.is_available === 1,
    portionCount: dish.portion_count,
    imageAssetId: assetId,
    expectedVersion: dish.version,
  })
}

async function publicKeyFor(assetId: string, role: string): Promise<string> {
  const rows = await queryAll<{ public_key: string }>(
    db,
    `SELECT public_key FROM media_asset_files WHERE asset_id = ? AND role = ? LIMIT 1`,
    [assetId, role],
  )
  return rows[0]!.public_key
}

function assertPublicMediaPath(key: string): string {
  const parsed = publicMediaKeyFromPath(`/media/${key}`)
  expect(parsed).toBe(key)
  return parsed!
}

async function deleteAssetDirectly(assetId: string) {
  const statements: D1PreparedStatement[] = [
    db.prepare(`DELETE FROM media_references WHERE asset_id = ?`).bind(assetId),
    db.prepare(`DELETE FROM media_asset_files WHERE asset_id = ?`).bind(assetId),
    db.prepare(`DELETE FROM media_asset_translations WHERE asset_id = ?`).bind(assetId),
    db.prepare(`DELETE FROM admin_draft_changes WHERE entity_type = 'media_asset' AND entity_id = ?`).bind(assetId),
    db.prepare(`DELETE FROM media_assets WHERE id = ?`).bind(assetId),
  ]
  await db.batch(statements)
}

describe('Phase 5 media contracts and capability limits', () => {
  it('generates a family id accepted by the upload contract when omitted', async () => {
    const result = await call('/api/media-uploads', 'POST', {
      kind: 'image',
      role: 'image-320',
      fileName: 'generated-family-id.jpg',
      contentType: 'image/jpeg',
      byteSize: jpegBytes().byteLength,
      sha256: await sha256Bytes(jpegBytes()),
      width: 320,
      height: 240,
      purpose: 'menu-card',
    }, 201)
    const session = result.data as SessionView
    expect(session.familyId).toMatch(/^mf_[a-z0-9-]{8,80}$/)
    await db.prepare('DELETE FROM upload_sessions WHERE id = ?').bind(session.sessionId).run()
  })

  it('checks declared signatures and rejects oversized or inconsistent upload metadata', () => {
    expect(matchesMediaSignature('image/jpeg', jpegBytes())).toBe(true)
    expect(matchesMediaSignature('image/webp', webpBytes())).toBe(true)
    expect(matchesMediaSignature('video/webm', webmBytes())).toBe(true)
    expect(matchesMediaSignature('video/mp4', webmBytes())).toBe(false)
    expect(matchesMediaSignature('image/svg+xml', webpBytes())).toBe(false)

    const base = {
      kind: 'image' as const,
      role: 'image-640' as const,
      fileName: 'test.webp',
      contentType: 'image/webp' as const,
      byteSize: 32,
      sha256: 'a'.repeat(64),
    }
    expect(mediaUploadCreateSchema.safeParse(base).success).toBe(true)
    expect(mediaUploadCreateSchema.safeParse({ ...base, byteSize: 16 * 1024 * 1024 }).success).toBe(false)
    expect(mediaUploadCreateSchema.safeParse({ ...base, role: 'video-720' }).success).toBe(false)
    expect(mediaUploadCreateSchema.safeParse({ ...base, fileName: '../evil.webp' }).success).toBe(false)
    expect(mediaUploadCreateSchema.safeParse({ ...base, contentType: 'image/heic' }).success).toBe(false)
    expect(mediaUploadCreateSchema.safeParse({ ...base, contentType: 'video/quicktime' }).success).toBe(false)
    expect(mediaUploadCreateSchema.safeParse({ ...base, contentType: 'image/svg+xml' }).success).toBe(false)
  })

  it('requires explicit owner confirmation for an authenticity claim', () => {
    const base = {
      familyId: 'mf_phase5test01',
      sessionIds: ['upl-phase5test01'],
      altText: 'Photo du restaurant',
      provenance: 'restaurant-photo-owner-confirmed' as const,
    }
    expect(mediaFinalizeSchema.safeParse(base).success).toBe(false)
    expect(mediaFinalizeSchema.safeParse({ ...base, ownerConfirmed: true }).success).toBe(true)
  })

  it('never claims reliable browser video conversion', () => {
    const report = assessMediaCapabilities({
      hasCreateImageBitmap: true,
      hasCanvas2D: true,
      hasOffscreenCanvas: true,
      hasWorker: true,
      hasWebAssembly: true,
      hasWebCodecs: true,
      canEncodeWebP: true,
      canEncodeAvif: false,
      canDecodeHeic: false,
      canEncodeH264: true,
    })
    expect(report.imageOptimization).toBe('full')
    expect(report.videoPreprocessing).toBe('pre-encoded-only')
  })
})

describe('Phase 5 protected upload security', () => {
  it('rejects cross-origin, MIME-mismatched, size-mismatched and hash-mismatched bytes', async () => {
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const bytes = jpegBytes(7)
    const session = await createSession(bytes, 'image/jpeg', 'image-320', familyId)
    expect(session.uploadPath).toMatch(/^\/api\/media-uploads\//)
    expect(session).not.toHaveProperty('presignedUrl')
    expect(session).not.toHaveProperty('uploadUrl')

    const crossOrigin = await handleAdminApiRequest(
      new Request(`http://localhost:8788${session.uploadPath}`, {
        method: 'PUT',
        headers: {
          'cf-access-jwt-assertion': 'signed.jwt.token',
          origin: 'https://evil.example',
          'content-type': 'image/jpeg',
        },
        body: arrayBuffer(bytes),
      }),
      { env: appEnv, settings, verifier: approvedVerifier },
    )
    expect(crossOrigin.status).toBe(400)

    await putBytes(session, bytes, 'image/png', 400)
    await putBytes(session, jpegBytes(8).slice(0, 10), 'image/jpeg', 422)
    const wrongHash = await createSession(bytes, 'image/jpeg', 'image-640', familyId, {
      sha256: 'b'.repeat(64),
    })
    await putBytes(wrongHash, bytes, 'image/jpeg', 422)

    await putBytes(session, bytes, 'image/jpeg')
    const stored = await appEnv.MEDIA_STAGING!.head(
      (await queryAll<{ staging_key: string }>(
        db,
        `SELECT staging_key FROM upload_sessions WHERE id = ?`,
        [session.sessionId],
      ))[0]!.staging_key,
    )
    expect(stored?.size).toBe(bytes.byteLength)

    const media = await finalizeImage(familyId, [session.sessionId], 'Verrouillage après ajout')
    await putBytes(session, bytes, 'image/jpeg', 409)
    const fileRows = await queryAll<{ staging_key: string; public_key: string }>(
      db,
      `SELECT staging_key, public_key FROM media_asset_files WHERE asset_id = ?`,
      [media.id],
    )
    for (const file of fileRows) {
      if (file.staging_key) await appEnv.MEDIA_STAGING!.delete(file.staging_key)
      if (file.public_key) await appEnv.MEDIA_PUBLIC!.delete(file.public_key)
    }
    await deleteAssetDirectly(media.id)
  })
})

describe('Phase 5 publication workflow', () => {
  it('keeps uploads private until publication and preserves rollback media', async () => {
    let before = await getPublicationStateRow(db)
    if (before.version < 1) {
      await publishSite(
        appEnv,
        { correlationId: crypto.randomUUID(), notes: 'Phase 5 baseline' },
        'owner@example.com',
      )
      before = await getPublicationStateRow(db)
    }
    const dish = await firstDish()
    expect(dish).toBeDefined()
    const originalAssetId = dish!.image_asset_id
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const created: string[] = []

    try {
      const small = jpegBytes(11)
      const large = jpegBytes(12)
      const smallSession = await createSession(small, 'image/jpeg', 'image-320', familyId)
      const largeSession = await createSession(large, 'image/jpeg', 'image-640', familyId)
      await putBytes(smallSession, small, 'image/jpeg')
      await putBytes(largeSession, large, 'image/jpeg')

      const media = await finalizeImage(familyId, [smallSession.sessionId, largeSession.sessionId], 'Phase 5 test image')
      created.push(media.id)
      expect(media.status).toBe('staging')
      expect(media.familyId).toBe(familyId)
      expect(media.files.map((file) => file.role)).toEqual(expect.arrayContaining(['image-320', 'image-640']))

      const imageIdFor = (snapshot: Awaited<ReturnType<typeof readCurrentPublishedSite>>) =>
        snapshot?.menu.categories
          .flatMap((category) => category.items)
          .find((item) => item.id === dish!.id)?.image?.id ?? null
      const publicBeforeUpdate = await readCurrentPublishedSite(appEnv)
      const originalPublicImageId = imageIdFor(publicBeforeUpdate)
      expect(originalPublicImageId === null || originalPublicImageId === originalAssetId).toBe(true)

      await updateDishImage(dish!, media.id)
      expect(imageIdFor(await readCurrentPublishedSite(appEnv))).toBe(originalPublicImageId)
      const preview = await buildPublishedSite(db, undefined, true)
      expect(preview.menu.categories.flatMap((category) => category.items).find((item) => item.id === dish!.id)?.image?.id).toBe(media.id)

      const stagingKey = await publicKeyFor(media.id, 'image-640')
      const publicPath = assertPublicMediaPath(stagingKey)
      expect(publicMediaKeyFromPath('/media/staging/not-published.webp')).toBeNull()
      expect(await readPublishedMediaObject(appEnv, publicPath)).toBeNull()

      const bytesResponse = await handleAdminApiRequest(
        request(`/api/media/${media.id}/bytes?role=image-640`),
        { env: appEnv, settings, verifier: approvedVerifier },
      )
      expect(bytesResponse.status).toBe(200)
      expect(bytesResponse.headers.get('cache-control')).toContain('no-store')
      expect((await bytesResponse.arrayBuffer()).byteLength).toBe(large.byteLength)

      const denied = await handleAdminApiRequest(request(`/api/media/${media.id}/bytes`), {
        env: appEnv,
        settings,
        verifier: unapprovedVerifier,
      })
      expect(denied.status).toBe(403)
      const rejected = await handleAdminApiRequest(request(`/api/media/${media.id}/bytes`), {
        env: appEnv,
        settings,
        verifier: rejectingVerifier,
      })
      expect(rejected.status).toBe(401)

      const published = await publishSite(
        appEnv,
        { correlationId: crypto.randomUUID(), notes: 'Phase 5 media test' },
        'owner@example.com',
      )
      expect(published.version).toBe(before.version + 1)

      const publicAfter = await readCurrentPublishedSite(appEnv)
      expect(publicAfter?.menu.categories.flatMap((category) => category.items).find((item) => item.id === dish!.id)?.image?.id).toBe(media.id)
      const delivered = await readPublishedMediaObject(appEnv, publicPath)
      expect(delivered).not.toBeNull()
      expect(delivered!.contentType).toBe('image/jpeg')
      expect(delivered!.bytes.byteLength).toBe(large.byteLength)

      const promoted = await queryAll<{ status: string }>(
        db,
        `SELECT status FROM media_assets WHERE id = ?`,
        [media.id],
      )
      expect(promoted[0]?.status).toBe('published')

      await rollbackPublication(appEnv, before.version, published.version, {
        email: 'owner@example.com',
        correlationId: crypto.randomUUID(),
      })
      const rolledBack = await readCurrentPublishedSite(appEnv)
      expect(rolledBack?.version).toBe(before.version)
      expect(
        rolledBack?.menu.categories.flatMap((category) => category.items).find((item) => item.id === dish!.id)?.image?.id ?? null,
      ).toBe(originalAssetId)
    } finally {
      const freshDish = await queryAll<{ version: number }>(
        db,
        `SELECT version FROM menu_items WHERE id = ?`,
        [dish!.id],
      )
      await call(`/api/dishes/${dish!.id}`, 'PATCH', {
        categoryId: dish!.category_id,
        names: { fr: dish!.name },
        descriptions: { fr: dish!.description },
        servesLabels: {},
        badges: {},
        sortOrder: dish!.sort_order,
        isAvailable: dish!.is_available === 1,
        portionCount: dish!.portion_count,
        imageAssetId: originalAssetId,
        expectedVersion: freshDish[0]!.version,
      })
      for (const assetId of [...created].reverse()) {
        const files = await queryAll<{ public_key: string; staging_key: string }>(
          db,
          `SELECT public_key, staging_key FROM media_asset_files WHERE asset_id = ?`,
          [assetId],
        )
        for (const file of files) {
          if (file.public_key) await appEnv.MEDIA_PUBLIC!.delete(file.public_key)
          if (file.staging_key) await appEnv.MEDIA_STAGING!.delete(file.staging_key)
        }
        await deleteAssetDirectly(assetId)
      }
    }
  })
})

describe('Phase 5 asset replacement', () => {
  it('creates an immutable family version and repoints draft references', async () => {
    const dish = await firstDish()
    const originalAssetId = dish!.image_asset_id
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const created: string[] = []

    try {
      const firstBytes = jpegBytes(31)
      const secondBytes = jpegBytes(32)
      const firstSmall = await createSession(firstBytes, 'image/jpeg', 'image-320', familyId)
      const firstLarge = await createSession(firstBytes, 'image/jpeg', 'image-640', familyId)
      await putBytes(firstSmall, firstBytes, 'image/jpeg')
      await putBytes(firstLarge, firstBytes, 'image/jpeg')
      const first = await finalizeImage(familyId, [firstSmall.sessionId, firstLarge.sessionId], 'Version 1')
      created.push(first.id)

      await updateDishImage(dish!, first.id)

      const secondSmall = await createSession(secondBytes, 'image/jpeg', 'image-320', familyId)
      const secondLarge = await createSession(secondBytes, 'image/jpeg', 'image-640', familyId)
      await putBytes(secondSmall, secondBytes, 'image/jpeg')
      await putBytes(secondLarge, secondBytes, 'image/jpeg')
      const second = await finalizeImage(familyId, [secondSmall.sessionId, secondLarge.sessionId], 'Version 2')
      created.push(second.id)

      expect(second.version).toBe(2)
      expect(second.sourceAssetId).toBe(first.id)

      const stored = await queryAll<{ source_asset_id: string | null; family_id: string }>(
        db,
        `SELECT source_asset_id, family_id FROM media_assets WHERE id = ?`,
        [second.id],
      )
      expect(stored[0]).toMatchObject({ source_asset_id: first.id, family_id: familyId })

      const dishState = await queryAll<{ image_asset_id: string | null; status: string }>(
        db,
        `SELECT image_asset_id, status FROM menu_items WHERE id = ?`,
        [dish!.id],
      )
      expect(dishState[0]).toMatchObject({ image_asset_id: second.id, status: 'draft' })

      const reference = await queryAll<{ id: string }>(
        db,
        `SELECT id FROM media_references
          WHERE asset_id = ? AND reference_type = 'menu_item' AND reference_id = ?`,
        [second.id, dish!.id],
      )
      expect(reference).toHaveLength(1)

      const preview = await buildPublishedSite(db, undefined, true)
      expect(
        preview.menu.categories.flatMap((category) => category.items).find((item) => item.id === dish!.id)?.image?.id,
      ).toBe(second.id)
    } finally {
      const current = await queryAll<{ version: number }>(
        db,
        `SELECT version FROM menu_items WHERE id = ?`,
        [dish!.id],
      )
      await updateDishImage(
        { ...dish!, version: current[0]!.version },
        originalAssetId,
      )
      for (const assetId of [...created].reverse()) {
        const files = await queryAll<{ public_key: string; staging_key: string }>(
          db,
          `SELECT public_key, staging_key FROM media_asset_files WHERE asset_id = ?`,
          [assetId],
        )
        for (const file of files) {
          if (file.public_key) await appEnv.MEDIA_PUBLIC!.delete(file.public_key)
          if (file.staging_key) await appEnv.MEDIA_STAGING!.delete(file.staging_key)
        }
        await deleteAssetDirectly(assetId)
      }
    }
  })
})

describe('Phase 5 archive and deletion safety', () => {
  it('blocks referenced media and removes unreferenced staging media only after archive', async () => {
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const bytes = jpegBytes(41)
    const prepared = await (async () => {
      const session = await createSession(bytes, 'image/jpeg', 'image-320', familyId)
      await putBytes(session, bytes, 'image/jpeg')
      const media = await finalizeImage(familyId, [session.sessionId], 'Usage test')
      const rows = await queryAll<{ staging_key: string }>(
        db,
        `SELECT staging_key FROM media_asset_files WHERE asset_id = ?`,
        [media.id],
      )
      return { media, stagingKey: rows[0]!.staging_key }
    })()
    const { media, stagingKey } = prepared

    const referenceId = `mref-test-${crypto.randomUUID()}`
    await db
      .prepare(
        `INSERT INTO media_references
           (id, asset_id, reference_type, reference_id, field_name, surface, created_at)
         VALUES (?, ?, 'menu_item', ?, 'image', 'menu', ?)`,
      )
      .bind(referenceId, media.id, 'dish-usage-test', new Date().toISOString())
      .run()

    try {
      await call(`/api/media/${media.id}/archive`, 'POST', {
        expectedVersion: media.version,
        reason: 'Test',
      }, 422)
      await call(`/api/media/${media.id}/delete`, 'POST', {
        expectedVersion: media.version,
        reason: 'Test',
      }, 422)

      await db.prepare(`DELETE FROM media_references WHERE id = ?`).bind(referenceId).run()
      const archived = (await call(`/api/media/${media.id}/archive`, 'POST', {
        expectedVersion: media.version,
        reason: 'Test',
      })).data as MediaView
      expect(archived.status).toBe('archived')
      expect((await call(`/api/media/${media.id}/delete`, 'POST', {
        expectedVersion: archived.version,
        reason: 'Test',
      })).data).toMatchObject({ deleted: true })
      expect(await appEnv.MEDIA_STAGING!.head(stagingKey)).toBeNull()
    } finally {
      await db.prepare(`DELETE FROM media_references WHERE id = ?`).bind(referenceId).run()
      await appEnv.MEDIA_STAGING!.delete(stagingKey)
      await deleteAssetDirectly(media.id)
    }
  })

  it('refuses stale media mutations and requires an explicit revoke to purge public objects', async () => {
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const bytes = jpegBytes(73)
    const session = await createSession(bytes, 'image/jpeg', 'image-320', familyId)
    await putBytes(session, bytes, 'image/jpeg')
    const media = await finalizeImage(familyId, [session.sessionId], 'Révocation test')
    const files = await queryAll<{ public_key: string; staging_key: string }>(
      db,
      `SELECT public_key, staging_key FROM media_asset_files WHERE asset_id = ?`,
      [media.id],
    )
    const publicKey = files[0]!.public_key
    const stagingKey = files[0]!.staging_key

    try {
      // A stale version cannot delete an archived asset.
      const archived = (await call(`/api/media/${media.id}/archive`, 'POST', {
        expectedVersion: media.version,
        reason: 'Test de révocation',
      })).data as MediaView
      await call(`/api/media/${media.id}/delete`, 'POST', {
        expectedVersion: media.version,
        reason: 'Version périmée',
      }, 409)

      // Simulate a previously published object that is now unreferenced.
      await appEnv.MEDIA_PUBLIC!.put(publicKey, bytes, { httpMetadata: { contentType: 'image/jpeg' } })
      expect(await appEnv.MEDIA_PUBLIC!.head(publicKey)).not.toBeNull()

      const revoked = (await call(`/api/media/${media.id}/revoke`, 'POST', {
        expectedVersion: archived.version,
        reason: 'Demande de retrait du propriétaire',
      })).data as MediaView & { revokedAt: string }
      expect(revoked.status).toBe('archived')
      expect(revoked.revokedAt).toBeTruthy()
      expect(await appEnv.MEDIA_PUBLIC!.head(publicKey)).toBeNull()
      expect(await appEnv.MEDIA_STAGING!.head(stagingKey)).toBeNull()
    } finally {
      await appEnv.MEDIA_PUBLIC!.delete(publicKey)
      await appEnv.MEDIA_STAGING!.delete(stagingKey)
      await deleteAssetDirectly(media.id)
    }
  })

  it('refuses to finalize the same upload session twice', async () => {
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const bytes = jpegBytes(91)
    const session = await createSession(bytes, 'image/jpeg', 'image-320', familyId)
    await putBytes(session, bytes, 'image/jpeg')
    const input = {
      familyId,
      sessionIds: [session.sessionId],
      title: 'Ajout unique',
      altText: 'Photo de test pour l’unicité de l’ajout.',
      decorative: false,
      caption: 'Photo de test.',
      provenance: 'restaurant-photo-unverified',
      ownerConfirmed: false,
      originalByteSize: 32000,
      originalMimeType: 'image/jpeg',
      crop: { preset: 'menu-card', x: 0, y: 0, width: 1, height: 1 },
    }
    const first = (await call('/api/media', 'POST', input, 201)).data as MediaView
    try {
      await call('/api/media', 'POST', input, 409)
    } finally {
      const files = await queryAll<{ public_key: string; staging_key: string }>(
        db,
        `SELECT public_key, staging_key FROM media_asset_files WHERE asset_id = ?`,
        [first.id],
      )
      for (const file of files) {
        await appEnv.MEDIA_PUBLIC!.delete(file.public_key)
        await appEnv.MEDIA_STAGING!.delete(file.staging_key)
      }
      await db.prepare(`DELETE FROM media_finalize_locks WHERE session_id = ?`).bind(session.sessionId).run()
      await deleteAssetDirectly(first.id)
    }
  })
})

describe('Phase 5 pre-encoded video workflow', () => {
  it('finalizes a WebM video with a required poster and refuses to relabel it as MP4', async () => {
    const familyId = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
    const video = webmBytes()
    const poster = jpegBytes(21)
    const created: string[] = []

    try {
      const videoSession = await createSession(video, 'video/webm', 'video-720', familyId)
      const posterSession = await createSession(poster, 'image/jpeg', 'poster-640', familyId)
      await putBytes(videoSession, video, 'video/webm')
      await putBytes(posterSession, poster, 'image/jpeg')

      const result = await call('/api/media', 'POST', {
        familyId,
        sessionIds: [videoSession.sessionId, posterSession.sessionId],
        title: 'Vidéo de test',
        altText: 'Vidéo du grill.',
        decorative: false,
        caption: '',
        provenance: 'restaurant-photo-unverified',
        ownerConfirmed: false,
        originalByteSize: video.byteLength,
        originalMimeType: 'video/webm',
        crop: { preset: 'original', x: 0, y: 0, width: 1, height: 1 },
      }, 201)
      const asset = result.data as MediaView
      created.push(asset.id)
      expect(asset.kind).toBe('video')
      expect(asset.files.some((file) => file.role === 'video-720')).toBe(true)
      expect(asset.files.some((file) => file.role === 'poster-640' && file.kind === 'poster')).toBe(true)

      const mislabeled = await createSession(video, 'video/mp4', 'video-720', familyId)
      await putBytes(mislabeled, video, 'video/mp4', 422)

      const noPosterFamily = `mf_${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`
      const noPoster = await createSession(video, 'video/webm', 'video-720', noPosterFamily)
      await putBytes(noPoster, video, 'video/webm')
      await call('/api/media', 'POST', {
        familyId: noPosterFamily,
        sessionIds: [noPoster.sessionId],
        title: 'Vidéo sans affiche',
        altText: 'Vidéo du grill.',
        decorative: false,
        caption: '',
        provenance: 'restaurant-photo-unverified',
        ownerConfirmed: false,
        originalByteSize: video.byteLength,
        originalMimeType: 'video/webm',
        crop: { preset: 'original', x: 0, y: 0, width: 1, height: 1 },
      }, 422)
      const orphan = await queryAll<{ staging_key: string }>(
        db,
        `SELECT staging_key FROM upload_sessions WHERE id = ?`,
        [noPoster.sessionId],
      )
      if (orphan[0]?.staging_key) await appEnv.MEDIA_STAGING!.delete(orphan[0].staging_key)
    } finally {
      for (const assetId of [...created].reverse()) {
        const files = await queryAll<{ public_key: string; staging_key: string }>(
          db,
          `SELECT public_key, staging_key FROM media_asset_files WHERE asset_id = ?`,
          [assetId],
        )
        for (const file of files) {
          if (file.staging_key) await appEnv.MEDIA_STAGING!.delete(file.staging_key)
        }
        await deleteAssetDirectly(assetId)
      }
    }
  })
})
