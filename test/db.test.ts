import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import {
  buildPublishedSite,
  getPublicationStateRow,
  queryAll,
  readCurrentPublishedSite,
  readPointer,
} from '../src/lib/db/read'
import {
  publishSite,
  sha256Hex,
  snapshotKeyForVersion,
  updateVariantPrice,
} from '../src/lib/db/mutations'
import { DataConflictError, type CloudflareEnv } from '../src/lib/db/types'
import { handleAdminApiRequest } from '../src/lib/admin/api'
import {
  readAdminRuntimeSettings,
  type AdminRuntimeSettings,
} from '../src/lib/admin/settings'
import type { JwtVerifier } from '../src/lib/auth/cloudflare-access'
import { readAdminDish } from '../src/lib/db/menu-admin'
import { checkPublication, readDraftPreview } from '../src/lib/db/publication-admin'
import { getPublicMenuCatalog } from '../src/lib/public/menu-catalog'

const appEnv = env as unknown as CloudflareEnv
const db = appEnv.DB!

interface CountRow {
  count: number
}

async function count(table: string): Promise<number> {
  const rows = await queryAll<CountRow>(db, `SELECT COUNT(*) AS count FROM ${table}`)
  return Number(rows[0]?.count ?? 0)
}

describe('seeded D1 content', () => {
  it('contains the expected safe initial dataset', async () => {
    expect(await count('menu_categories')).toBe(10)
    expect(await count('menu_items')).toBe(54)
    expect(await count('menu_item_variants')).toBe(75)
    expect(await count('featured_items')).toBe(4)
    expect(await count('media_assets')).toBe(21)
    expect(await count('unverified_facts')).toBe(7)
    expect(await count('reviews')).toBe(9)
  })

  it('builds one valid published snapshot with fixed grouped queries', async () => {
    const snapshot = await buildPublishedSite(db)

    expect(snapshot.version).toBe(0)
    expect(snapshot.defaultLocale).toBe('fr')
    expect(snapshot.supportedLocales).toEqual(['fr'])
    expect(snapshot.restaurant.id).toBe('primary')
    expect(snapshot.restaurant.links.every((link) => link.url.startsWith('https://'))).toBe(true)
    expect(snapshot.menu.categories).toHaveLength(10)
    expect(
      snapshot.menu.categories.reduce((total, category) => total + category.items.length, 0),
    ).toBe(54)
    expect(snapshot.menu.featuredItemIds).toHaveLength(4)
    expect(snapshot.reviews).toHaveLength(9)
    expect(snapshot.reviews.filter((review) => review.isVerified)).toHaveLength(6)
    expect(snapshot.reviews.filter((review) => review.locale === 'fr').every((review) => !review.isVerified)).toBe(true)
    expect(JSON.stringify(snapshot)).not.toContain('unverifiedFacts')
  })

  it('never exposes private admin data through the public snapshot contract', async () => {
    const snapshot = await buildPublishedSite(db)
    const publicPayload = JSON.stringify(snapshot)

    expect(publicPayload).not.toContain('unverified_facts')
    expect(publicPayload).not.toContain('admin_audit_events')
    expect(publicPayload).not.toContain('publication_versions')
    expect(publicPayload).not.toContain('actorEmail')
    expect(publicPayload).not.toContain('actor_email')
    expect(publicPayload).not.toContain('correlationId')
    expect(publicPayload).not.toContain('ADMIN_REVALIDATION_TOKEN')
  })
})

describe('optimistic price mutation', () => {
  it('rejects stale versions without writing, then records a revision and audit event', async () => {
    const variants = await queryAll<{
      id: string
      version: number
      price_mad_minor: number
    }>(
      db,
      `SELECT id, version, price_mad_minor FROM menu_item_variants ORDER BY id LIMIT 1`,
    )
    const current = variants[0]
    expect(current).toBeDefined()

    const revisionsBefore = await count('content_revisions')
    const auditsBefore = await count('admin_audit_events')
    const staleCorrelationId = crypto.randomUUID()

    await expect(
      updateVariantPrice(
        db,
        {
          variantId: current.id,
          expectedVersion: current.version + 99,
          priceMadMinor: 12345,
          correlationId: staleCorrelationId,
        },
        'owner@example.com',
      ),
    ).rejects.toThrow(DataConflictError)

    expect(await count('content_revisions')).toBe(revisionsBefore)
    expect(await count('admin_audit_events')).toBe(auditsBefore)

    const updated = await updateVariantPrice(
      db,
      {
        variantId: current.id,
        expectedVersion: current.version,
        priceMadMinor: current.price_mad_minor + 100,
        correlationId: crypto.randomUUID(),
      },
      'owner@example.com',
    )

    expect(updated.version).toBe(current.version + 1)
    expect(updated.priceMadMinor).toBe(current.price_mad_minor + 100)
    expect(await count('content_revisions')).toBe(revisionsBefore + 1)
    expect(await count('admin_audit_events')).toBe(auditsBefore + 1)

    const audit = await queryAll<{ actor_email: string; metadata_json: string }>(
      db,
      `SELECT actor_email, metadata_json FROM admin_audit_events
        WHERE action = 'menu_variant.price_update' AND target_id = ?
        ORDER BY created_at DESC LIMIT 1`,
      [current.id],
    )
    expect(audit[0]?.actor_email).toBe('owner@example.com')
    expect(JSON.parse(audit[0]?.metadata_json ?? '{}').to).toBe(current.price_mad_minor + 100)
  })
})

describe('immutable publication flow', () => {
  it('writes snapshots before moving the pointer and keeps public fallback versions', async () => {
    const first = await publishSite(
      appEnv,
      {
        correlationId: crypto.randomUUID(),
        notes: 'Première publication de test.',
      },
      'owner@example.com',
    )
    expect(first.version).toBe(1)
    expect(first.snapshotKey).toBe(snapshotKeyForVersion(1))
    expect(first.immutable).toBe(true)

    const firstObject = await appEnv.CONTENT_SNAPSHOTS!.get(first.snapshotKey)
    expect(firstObject).not.toBeNull()
    const firstText = await firstObject!.text()
    expect(await sha256Hex(firstText)).toBe(first.checksumSha256)
    expect(JSON.parse(firstText).publication.status).toBe('published')

    const firstPointer = await readPointer(appEnv)
    expect(firstPointer?.version).toBe(1)
    expect(firstPointer?.snapshotKey).toBe(first.snapshotKey)

    const second = await publishSite(
      appEnv,
      {
        correlationId: crypto.randomUUID(),
        notes: 'Deuxième publication de test.',
      },
      'owner@example.com',
    )
    expect(second.version).toBe(2)
    expect(second.snapshotKey).toBe(snapshotKeyForVersion(2))
    expect(await count('publication_versions')).toBe(3)

    const stillThere = await appEnv.CONTENT_SNAPSHOTS!.get(first.snapshotKey)
    expect(stillThere).not.toBeNull()

    const current = await readCurrentPublishedSite(appEnv)
    expect(current?.version).toBe(2)

    await appEnv.PUBLICATION_STATE!.put(
      'current',
      JSON.stringify({
        version: 999,
        snapshotKey: 'site-v999.json',
        checksumSha256: 'missing',
        publishedAt: new Date().toISOString(),
      }),
    )
    const fallback = await readCurrentPublishedSite(appEnv)
    expect(fallback?.version).toBe(2)

    const state = await getPublicationStateRow(db)
    expect(state.version).toBe(2)
    expect(state.snapshot_key).toBe(second.snapshotKey)
  })
})

describe('publication recovery hardening', () => {
  it('rejects a tampered snapshot and falls back to the previous valid version', async () => {
    const state = await getPublicationStateRow(db)
    const bucket = appEnv.CONTENT_SNAPSHOTS!
    const original = await bucket.get(state.snapshot_key)
    expect(original).not.toBeNull()
    const originalText = await original!.text()

    await appEnv.PUBLICATION_STATE!.put(
      'current',
      JSON.stringify({
        version: state.version,
        snapshotKey: state.snapshot_key,
        checksumSha256: state.checksum_sha256,
        publishedAt: state.published_at,
      }),
    )
    await bucket.put(state.snapshot_key, originalText.replace('"version": 2', '"version": 99'))

    const fallback = await readCurrentPublishedSite(appEnv)
    expect(fallback?.version).toBe(1)

    await bucket.put(state.snapshot_key, originalText)
  })

  it('does not let a stale KV pointer mask a newer D1 publication', async () => {
    const state = await getPublicationStateRow(db)
    const previous = await queryAll<{
      snapshot_key: string
      checksum_sha256: string
      published_at: string
    }>(
      db,
      `SELECT snapshot_key, checksum_sha256, published_at
         FROM publication_versions WHERE version = 1 LIMIT 1`,
    )
    await appEnv.PUBLICATION_STATE!.put(
      'current',
      JSON.stringify({
        version: 1,
        snapshotKey: previous[0].snapshot_key,
        checksumSha256: previous[0].checksum_sha256,
        publishedAt: previous[0].published_at,
      }),
    )
    expect((await readPointer(appEnv))?.version).toBe(state.version)
  })

  it('replaces an orphaned snapshot key instead of getting stuck', async () => {
    const state = await getPublicationStateRow(db)
    const nextVersion = state.version + 1
    const orphanKey = snapshotKeyForVersion(nextVersion)
    await appEnv.CONTENT_SNAPSHOTS!.put(orphanKey, 'orphan')

    const result = await publishSite(
      appEnv,
      {
        correlationId: crypto.randomUUID(),
        notes: 'Publication après récupération.',
      },
      'owner@example.com',
    )
    expect(result.version).toBe(nextVersion)
    const object = await appEnv.CONTENT_SNAPSHOTS!.get(orphanKey)
    expect(object).not.toBeNull()
    const text = await object!.text()
    expect(text).not.toBe('orphan')
    expect(await sha256Hex(text)).toBe(result.checksumSha256)
  })
})

describe('Duo price publication workflow', () => {
  const settings: AdminRuntimeSettings = readAdminRuntimeSettings({
    APP_ENV: 'local',
    ADMIN_ALLOWED_EMAILS: 'owner@example.com',
    CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
    CF_ACCESS_AUD: 'aud-example-secret',
    ADMIN_BASE_URL: 'http://localhost:8788',
    PUBLIC_SITE_URL: 'http://localhost:4321',
    ALLOW_DEV_AUTH_BYPASS: 'false',
  })
  const verifier: JwtVerifier = async () => ({ payload: { email: 'owner@example.com' } })
  const apiContext = { env: appEnv, settings, verifier }

  function apiRequest(path: string, method: 'POST' | 'PATCH', body: unknown): Request {
    return new Request(`http://localhost:8788${path}`, {
      method,
      headers: {
        'cf-access-jwt-assertion': 'signed.jwt.token',
        origin: 'http://localhost:8788',
        'content-type': 'application/json',
        'x-correlation-id': crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    })
  }

  it('keeps a price edit private until publication, then supports verified rollback', async () => {
    const variantRows = await queryAll<{
      id: string
      version: number
      sort_order: number
      price_mad_minor: number
    }>(
      db,
      `SELECT id, version, sort_order, price_mad_minor
         FROM menu_item_variants WHERE id = 'duo-variant-price' LIMIT 1`,
    )
    const original = variantRows[0]
    expect(original).toBeDefined()
    const baselinePrice = Number(original!.price_mad_minor)
    const current = await getPublicationStateRow(db)

    const baseline = await publishSite(
      appEnv,
      { correlationId: crypto.randomUUID(), notes: 'Scénario Prix Duo : état de référence.' },
      'owner@example.com',
    )
    expect(baseline.version).toBe(current.version + 1)

    const publicBefore = await getPublicMenuCatalog()
    expect(publicBefore.source).toBe('published')
    expect(publicBefore.items.find((item) => item.id === 'duo')?.priceMad).toBe(baselinePrice / 100)

    const detail = await readAdminDish(db, 'duo')
    const variant = detail?.variants.find((entry) => entry.id === 'duo-variant-price')
    expect(variant).toBeDefined()
    const changedPrice = baselinePrice + 500
    const patch = await handleAdminApiRequest(
      apiRequest(`/api/variants/${variant!.id}`, 'PATCH', {
        expectedVersion: variant!.version,
        names: { fr: detail!.variantNames[variant!.id]?.fr || 'À la carte' },
        priceMad: String(changedPrice / 100),
        isAvailable: true,
        sortOrder: variant!.sortOrder,
      }),
      apiContext,
    )
    expect(patch.status).toBe(200)
    expect((await patch.json()).data.priceMadMinor).toBe(changedPrice)

    const draftRow = await queryAll<{ status: string; version: number; price_mad_minor: number }>(
      db,
      `SELECT status, version, price_mad_minor FROM menu_item_variants WHERE id = ? LIMIT 1`,
      [variant!.id],
    )
    expect(draftRow[0]?.status).toBe('draft')
    expect(Number(draftRow[0]?.version)).toBe(variant!.version + 1)
    expect(Number(draftRow[0]?.price_mad_minor)).toBe(changedPrice)

    const draftChanges = await queryAll<{ version: number; action: string }>(
      db,
      `SELECT version, action FROM admin_draft_changes
        WHERE entity_type = 'menu_variant' AND entity_id = ?`,
      [variant!.id],
    )
    expect(draftChanges).toHaveLength(1)
    expect(Number(draftChanges[0]?.version)).toBe(variant!.version + 1)

    const publicDuringDraft = await getPublicMenuCatalog()
    expect(publicDuringDraft.items.find((item) => item.id === 'duo')?.priceMad).toBe(baselinePrice / 100)

    interface PreviewVariant {
      id: string
      priceMadMinor: number
    }
    interface PreviewCatalog {
      menu: {
        categories: Array<{
          items: Array<{ id: string; variants: PreviewVariant[] }>
        }>
      }
    }
    const preview = await readDraftPreview(appEnv)
    expect(preview.isPreview).toBe(true)
    expect(preview.canPublish).toBe(true)
    const previewCatalog = preview.catalog as PreviewCatalog
    const previewItems = previewCatalog.menu.categories.flatMap((category) => category.items)
    expect(
      previewItems.find((item) => item.id === 'duo')?.variants.find((entry) => entry.id === variant!.id)
        ?.priceMadMinor,
    ).toBe(changedPrice)
    expect(JSON.stringify(preview)).not.toContain('unverified_facts')

    const check = await checkPublication(db)
    expect(check.ok).toBe(true)
    expect(
      check.captured.some(
        (entry) =>
          entry.type === 'menu_variant' &&
          entry.id === variant!.id &&
          entry.version === variant!.version + 1,
      ),
    ).toBe(true)

    const publish = await handleAdminApiRequest(
      apiRequest('/api/publication/publish', 'POST', {
        correlationId: crypto.randomUUID(),
        notes: 'Scénario Prix Duo : nouveau prix.',
        expectedVersion: baseline.version,
      }),
      apiContext,
    )
    expect(publish.status).toBe(200)
    const publishPayload = await publish.json()
    expect(publishPayload.data.version).toBe(baseline.version + 1)

    const publicAfter = await getPublicMenuCatalog()
    expect(publicAfter.source).toBe('published')
    expect(publicAfter.items.find((item) => item.id === 'duo')?.priceMad).toBe(changedPrice / 100)

    const snapshotObject = await appEnv.CONTENT_SNAPSHOTS!.get(publishPayload.data.snapshotKey)
    expect(snapshotObject).not.toBeNull()
    const snapshotText = await snapshotObject!.text()
    const snapshot = JSON.parse(snapshotText) as {
      publication: { status: string }
      menu: {
        categories: Array<{ items: Array<{ id: string; variants: PreviewVariant[] }> }>
      }
    }
    expect(snapshot.publication.status).toBe('published')
    expect(
      snapshot.menu.categories
        .flatMap((category) => category.items)
        .find((item) => item.id === 'duo')
        ?.variants.find((entry) => entry.id === variant!.id)?.priceMadMinor,
    ).toBe(changedPrice)
    for (const forbidden of [
      'unverified_facts',
      'admin_audit_events',
      'publication_versions',
      'actorEmail',
      'correlationId',
      'ADMIN_REVALIDATION_TOKEN',
    ]) {
      expect(snapshotText).not.toContain(forbidden)
    }

    const promoted = await queryAll<{ status: string; version: number }>(
      db,
      `SELECT status, version FROM menu_item_variants WHERE id = ? LIMIT 1`,
      [variant!.id],
    )
    expect(promoted[0]?.status).toBe('published')
    expect(Number(promoted[0]?.version)).toBe(variant!.version + 1)
    expect(
      await queryAll(
        db,
        `SELECT * FROM admin_draft_changes
          WHERE entity_type = 'menu_variant' AND entity_id = ?`,
        [variant!.id],
      ),
    ).toEqual([])

    const rollback = await handleAdminApiRequest(
      apiRequest('/api/publication/rollback', 'POST', {
        correlationId: crypto.randomUUID(),
        expectedVersion: publishPayload.data.version,
        version: baseline.version,
        notes: 'Scénario Prix Duo : retour au prix initial.',
      }),
      apiContext,
    )
    expect(rollback.status).toBe(200)
    expect((await rollback.json()).data.version).toBe(baseline.version)
    expect((await getPublicationStateRow(db)).version).toBe(baseline.version)

    const publicAfterRollback = await getPublicMenuCatalog()
    expect(publicAfterRollback.items.find((item) => item.id === 'duo')?.priceMad).toBe(baselinePrice / 100)
  })
})
