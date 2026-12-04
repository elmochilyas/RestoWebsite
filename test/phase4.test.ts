import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { handleAdminApiRequest } from '../src/lib/admin/api'
import {
  readAdminRuntimeSettings,
  type AdminRuntimeSettings,
} from '../src/lib/admin/settings'
import type { JwtVerifier } from '../src/lib/auth/cloudflare-access'
import { contentBlockUpdateSchema, siteLinkSchema } from '../src/lib/contracts/content-admin'
import {
  factVerificationUpdateSchema,
  restaurantHoursUpdateSchema,
} from '../src/lib/contracts/restaurant-admin'
import { publishSite } from '../src/lib/db/mutations'
import { readDraftPreview } from '../src/lib/db/publication-admin'
import { queryAll } from '../src/lib/db/read'
import type { AdminContentState } from '../src/lib/db/content-admin'
import type { AdminRestaurantState } from '../src/lib/db/restaurant-admin'
import type { CloudflareEnv } from '../src/lib/db/types'
import { getPublicSiteContent, type PublicRestaurant } from '../src/lib/public/site-content'
import {
  buildRestaurantStructuredData,
  serializeRestaurantStructuredData,
} from '../src/lib/public/restaurant-schema'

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

function apiRequest(path: string, method = 'GET', body?: unknown, headers: HeadersInit = {}): Request {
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

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await handleAdminApiRequest(apiRequest(path, method, body), {
    env: appEnv,
    settings,
    verifier: approvedVerifier,
  })
  expect(response.status, await response.clone().text()).toBe(200)
  return (await response.json()).data as T
}

function validHeroData(description: string) {
  return {
    eyebrow: 'Peri Peri Grill · Agadir Bay',
    titleLines: [
      { text: 'FRESH.', accent: false },
      { text: 'FLAME-GRILLED.', accent: true },
      { text: 'FULL OF FIRE.', accent: false },
    ],
    description,
    primaryCta: { label: 'Voir le menu', href: '/menu' },
    secondaryCta: {
      label: 'Commander sur Glovo',
      href: 'https://glovoapp.com/fr/ma/agadir/stores/peri-peri-grill-agadir-bay-agd',
    },
    imageAssetId: 'media-hero-grilled-chicken',
  }
}

describe('Phase 4 structured content contracts', () => {
  it('accepts only local paths or HTTPS destinations in editable links', () => {
    expect(siteLinkSchema.safeParse('/menu').success).toBe(true)
    expect(siteLinkSchema.safeParse('https://example.com/menu').success).toBe(true)
    expect(siteLinkSchema.safeParse('javascript:alert(1)').success).toBe(false)
    expect(siteLinkSchema.safeParse('//evil.example/script').success).toBe(false)
    expect(siteLinkSchema.safeParse('http://example.com').success).toBe(false)
  })

  it('rejects raw markup fields and unknown block properties', () => {
    const valid = validHeroData('Une description éditoriale suffisamment longue pour être publiée.')
    expect(
      contentBlockUpdateSchema.safeParse({
        blockKey: 'hero',
        expectedVersion: 1,
        data: valid,
      }).success,
    ).toBe(true)
    expect(
      contentBlockUpdateSchema.safeParse({
        blockKey: 'hero',
        expectedVersion: 1,
        data: { ...valid, html: '<script>alert(1)</script>' },
      }).success,
    ).toBe(false)
  })

  it('requires a source before a fact or hour can be verified', () => {
    const common = {
      expectedVersion: 1,
      status: 'verified',
      currentValue: 'Agadir',
      notes: '',
    }
    expect(factVerificationUpdateSchema.safeParse({ ...common, source: '' }).success).toBe(false)
    expect(factVerificationUpdateSchema.safeParse({ ...common, source: 'Document officiel' }).success).toBe(true)
    expect(
      factVerificationUpdateSchema.safeParse({ ...common, status: 'unverified', source: '' }).success,
    ).toBe(true)
  })

  it('rejects impossible overnight hours and duplicate weekdays', () => {
    const day = (id: string, dayOfWeek: number) => ({
      id,
      expectedVersion: 1,
      dayOfWeek,
      periodIndex: 0,
      opensMinute: 720,
      closesMinute: 120,
      closesNextDay: true,
      isClosed: false,
    })
    const days = [0, 1, 2, 3, 4, 5, 6].map((value) => day(`hours-${value}`, value))
    expect(restaurantHoursUpdateSchema.safeParse({ days }).success).toBe(true)
    expect(
      restaurantHoursUpdateSchema.safeParse({
        days: days.map((entry, index) =>
          index === 0 ? { ...entry, closesNextDay: false } : entry,
        ),
      }).success,
    ).toBe(false)
    expect(
      restaurantHoursUpdateSchema.safeParse({
        days: [day('hours-0', 0), day('hours-1', 0), ...days.slice(2)],
      }).success,
    ).toBe(false)
  })

  it('enforces one active exceptional schedule per date', async () => {
    const date = '2099-01-01'
    const insert = (id: string) =>
      db
        .prepare(
          `INSERT INTO special_opening_hours
             (id, date, opens_minute, closes_minute, closes_next_day, is_closed, reason,
              is_verified, status, version, created_at, updated_at)
           VALUES (?, ?, 720, 120, 1, 0, '', 0, 'published', 1, ?, ?)`,
        )
        .bind(id, date, new Date().toISOString(), new Date().toISOString())
        .run()

    try {
      await insert('tmp-special-a')
      await expect(insert('tmp-special-b')).rejects.toThrow()
      await db
        .prepare(`UPDATE special_opening_hours SET status = 'archived' WHERE id = 'tmp-special-a'`)
        .run()
      await expect(insert('tmp-special-c')).resolves.toBeDefined()
    } finally {
      await db.prepare(`DELETE FROM special_opening_hours WHERE date = ?`).bind(date).run()
    }
  })
})

describe('Phase 4 structured-data privacy', () => {
  const restaurant = {
    source: 'published',
    name: 'Peri Peri Grill',
    locationName: 'Agadir Bay',
    city: 'Agadir',
    phoneDisplay: '+212 609 470 316',
    address: 'Agadir Bay, Agadir, Maroc',
  } as PublicRestaurant

  it('does not emit structured data for legacy or unpublished content', () => {
    expect(buildRestaurantStructuredData({ ...restaurant, source: 'legacy' }, {
      siteUrl: 'https://example.com',
    })).toBeNull()
    expect(serializeRestaurantStructuredData(undefined, { siteUrl: 'https://example.com' })).toBe('')
  })

  it('emits only verified identity fields for published content', () => {
    const serialized = serializeRestaurantStructuredData(restaurant, {
      siteUrl: 'https://example.com',
    })
    expect(serialized).toContain('"@type":"FastFoodRestaurant"')
    expect(serialized).toContain('Peri Peri Grill - Agadir Bay')
    for (const forbidden of [
      'aggregateRating',
      'ratingValue',
      'reviewCount',
      'priceRange',
      'openingHours',
      'geo',
      'latitude',
      'longitude',
      'glovo',
      'delivery',
      'generated',
      'image',
    ]) {
      expect(serialized.toLowerCase()).not.toContain(forbidden.toLowerCase())
    }
  })
})

describe('Phase 4 protected API security', () => {
  it('authenticates content and restaurant read routes before revealing data', async () => {
    for (const path of ['/api/content', '/api/restaurant', '/api/preview']) {
      const response = await handleAdminApiRequest(apiRequest(path, 'GET', undefined, {
        'cf-access-jwt-assertion': '',
      }), { env: appEnv, settings, verifier: rejectingVerifier })
      expect(response.status).toBe(401)
    }

    const denied = await handleAdminApiRequest(apiRequest('/api/content'), {
      env: appEnv,
      settings,
      verifier: unapprovedVerifier,
    })
    expect(denied.status).toBe(403)
    expect(await denied.text()).toContain('EMAIL_NOT_ALLOWED')
  })

  it('rejects cross-origin content and verification mutations', async () => {
    const cases: Array<[string, string, unknown]> = [
      ['/api/content/blocks/block-home-hero', 'PATCH', {
        blockKey: 'hero',
        expectedVersion: 1,
        data: validHeroData('Une description éditoriale suffisamment longue pour être publiée.'),
      }],
      ['/api/restaurant/verification/hours', 'POST', {
        ids: ['hours-monday'],
        status: 'verified',
        source: 'Confirmation owner',
      }],
    ]
    for (const [path, method, body] of cases) {
      const response = await handleAdminApiRequest(
        apiRequest(path, method, body, { origin: 'https://evil.example' }),
        { env: appEnv, settings, verifier: approvedVerifier },
      )
      expect(response.status).toBe(400)
      expect((await response.json()).error.code).toBe('REQUEST_REJECTED')
    }
  })

  it('rejects stale content edits with optimistic-concurrency conflicts', async () => {
    const rows = await queryAll<{ id: string; version: number }>(
      db,
      `SELECT id, version FROM content_blocks
        WHERE block_key = 'hero' AND locale = 'fr' LIMIT 1`,
    )
    const block = rows[0]
    expect(block).toBeDefined()

    const response = await handleAdminApiRequest(
      apiRequest(`/api/content/blocks/${block!.id}`, 'PATCH', {
        blockKey: 'hero',
        expectedVersion: Number(block!.version) + 100,
        data: validHeroData('Une description éditoriale suffisamment longue pour être publiée.'),
      }),
      { env: appEnv, settings, verifier: approvedVerifier },
    )
    expect(response.status).toBe(409)
    expect((await response.json()).error.code).toBe('CONFLICT')
  })

  it('requires a source before a fact can be verified through the API', async () => {
    const rows = await queryAll<{ id: string; version: number }>(
      db,
      `SELECT id, version FROM business_fact_verifications ORDER BY id LIMIT 1`,
    )
    const fact = rows[0]
    expect(fact).toBeDefined()

    const response = await handleAdminApiRequest(
      apiRequest(`/api/restaurant/verification/facts/${fact!.id}`, 'POST', {
        expectedVersion: Number(fact!.version),
        status: 'verified',
        currentValue: 'Agadir',
        source: '',
        notes: '',
      }),
      { env: appEnv, settings, verifier: approvedVerifier },
    )
    expect(response.status).toBe(422)
    expect((await response.json()).error.code).toBe('VALIDATION_FAILED')
  })
})

describe('hero text and restaurant hours publication workflow', () => {
  it('keeps edits private until preview, publishes them, then rolls back', async () => {
    const baselinePublication = await publishSite(
      appEnv,
      { correlationId: crypto.randomUUID(), notes: ' Référence Phase 4.' },
      'owner@example.com',
    )
    const baseline = await getPublicSiteContent()
    const baselineDescription = baseline.hero.description
    const baselineTitle = baseline.hero.titleLines[0]?.text
    expect(baseline.source).toBe('published')
    expect(baseline.restaurant.hoursVerified).toBe(false)
    expect(baseline.reviews).toHaveLength(0)

    const contentState = await api<AdminContentState>('/api/content?locale=fr')
    const heroBlock = contentState.blocks.find((block) => block.key === 'hero' && block.id === 'block-home-hero')
    expect(heroBlock).toBeDefined()

    const restaurantState = await api<AdminRestaurantState>('/api/restaurant')
    expect(restaurantState.hours).toHaveLength(7)

    const editedDescription =
      'Texte d’accueil vérifié par la direction, publié sans modification de code ni reconstruction du site.'
    const blockUpdate = await api<{ id: string; version: number }>(
      `/api/content/blocks/${heroBlock!.id}`,
      'PATCH',
      {
        blockKey: 'hero',
        expectedVersion: heroBlock!.version,
        data: {
          ...validHeroData(editedDescription),
          titleLines: [
            { text: 'NOUVEAU.', accent: false },
            { text: 'FLAME-GRILLED.', accent: true },
            { text: 'FULL OF FIRE.', accent: false },
          ],
        },
      },
    )
    expect(blockUpdate.version).toBe(heroBlock!.version + 1)

    await api<Array<{ id: string; version: number }>>('/api/restaurant/hours', 'PATCH', {
      days: restaurantState.hours.map((hour, index) => ({
        id: hour.id,
        expectedVersion: hour.version,
        dayOfWeek: hour.dayOfWeek,
        periodIndex: hour.periodIndex,
        opensMinute: index === 0 ? 690 : hour.opensMinute,
        closesMinute: hour.closesMinute,
        closesNextDay: hour.closesNextDay,
        isClosed: hour.isClosed,
      })),
    })

    await api<Array<{ id: string; version: number }>>('/api/restaurant/verification/hours', 'POST', {
      ids: restaurantState.hours.map((hour) => hour.id),
      status: 'verified',
      source: 'Horaires confirmés par la direction le 20 novembre 2026',
      notes: '',
    })

    const draftBlock = await queryAll<{ status: string; version: number }>(
      db,
      `SELECT status, version FROM content_blocks WHERE id = ?`,
      [heroBlock!.id],
    )
    expect(draftBlock[0]?.status).toBe('draft')
    expect(Number(draftBlock[0]?.version)).toBe(blockUpdate.version)

    const draftHour = await queryAll<{ status: string; opens_minute: number; is_verified: number }>(
      db,
      `SELECT status, opens_minute, is_verified FROM opening_hours WHERE id = ?`,
      [restaurantState.hours[0]!.id],
    )
    expect(draftHour[0]?.status).toBe('draft')
    expect(Number(draftHour[0]?.opens_minute)).toBe(690)
    expect(Number(draftHour[0]?.is_verified)).toBe(1)

    const publicDuringDraft = await getPublicSiteContent()
    expect(publicDuringDraft.hero.description).toBe(baselineDescription)
    expect(publicDuringDraft.hero.titleLines[0]?.text).toBe(baselineTitle)
    expect(publicDuringDraft.restaurant.hoursVerified).toBe(false)

    const preview = await api<{
      canPublish: boolean
      catalog: {
        contentBlocks: Array<{ id: string; data: { description?: string } }>
        restaurant: { openingHours: Array<{ id: string; opensMinute: number; isVerified: boolean }> }
      }
    }>('/api/preview')
    expect(preview.canPublish).toBe(true)
    expect(
      preview.catalog.contentBlocks.find((block) => block.id === heroBlock!.id)?.data.description,
    ).toBe(editedDescription)
    expect(
      preview.catalog.restaurant.openingHours.find((hour) => hour.id === restaurantState.hours[0]!.id),
    ).toEqual(expect.objectContaining({ opensMinute: 690, isVerified: true }))

    const publish = await handleAdminApiRequest(
      apiRequest('/api/publication/publish', 'POST', {
        correlationId: crypto.randomUUID(),
        notes: 'Publication du texte d’accueil et des horaires vérifiés.',
        expectedVersion: baselinePublication.version,
      }),
      { env: appEnv, settings, verifier: approvedVerifier },
    )
    expect(publish.status).toBe(200)
    const publishedVersion = (await publish.json()).data.version as number

    const publicAfterPublish = await getPublicSiteContent()
    expect(publicAfterPublish.hero.description).toBe(editedDescription)
    expect(publicAfterPublish.hero.titleLines[0]?.text).toBe('NOUVEAU.')
    expect(publicAfterPublish.restaurant.hoursVerified).toBe(true)
    expect(publicAfterPublish.restaurant.openingHours[0]?.open).toBe('11:30')
    expect(publicAfterPublish.restaurant.verifiedFacts).toEqual([])

    const promotedBlock = await queryAll<{ status: string }>(
      db,
      `SELECT status FROM content_blocks WHERE id = ?`,
      [heroBlock!.id],
    )
    expect(promotedBlock[0]?.status).toBe('published')
    expect(
      await queryAll(
        db,
        `SELECT * FROM admin_draft_changes WHERE entity_type = 'content_block' AND entity_id = ?`,
        [heroBlock!.id],
      ),
    ).toEqual([])

    const rollback = await handleAdminApiRequest(
      apiRequest('/api/publication/rollback', 'POST', {
        correlationId: crypto.randomUUID(),
        notes: 'Retour au texte et aux horaires précédents.',
        expectedVersion: publishedVersion,
        version: baselinePublication.version,
      }),
      { env: appEnv, settings, verifier: approvedVerifier },
    )
    expect(rollback.status).toBe(200)

    const publicAfterRollback = await getPublicSiteContent()
    expect(publicAfterRollback.hero.description).toBe(baselineDescription)
    expect(publicAfterRollback.hero.titleLines[0]?.text).toBe(baselineTitle)
    expect(publicAfterRollback.restaurant.hoursVerified).toBe(false)

    const previewAfterRollback = await readDraftPreview(appEnv)
    expect(previewAfterRollback.draftOfVersion).toBe(publishedVersion + 1)
  })
})
