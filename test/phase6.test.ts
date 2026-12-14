import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import {
  applyPublicSecurityHeaders,
  readBoundedUtf8,
  RequestSecurityError,
} from '../src/lib/auth/request-security'
import { seoPageUpdateSchema } from '../src/lib/contracts/content-admin'
import { sha256Hex } from '../src/lib/db/checksum'
import { buildPublishedSite, readCurrentPublishedSite, queryAll } from '../src/lib/db/read'
import type { CloudflareEnv, PublicationPointer, R2Bucket } from '../src/lib/db/types'
import { GET as robotsGET } from '../src/pages/robots.txt'
import { GET as sitemapGET } from '../src/pages/sitemap.xml'
import { buildRestaurantStructuredData } from '../src/lib/public/restaurant-schema'
import type { PublicRestaurant } from '../src/lib/public/site-content'
import {
  isPublicRoute,
  publicUrl,
  validatePublicOrigin,
} from '../src/lib/public/site-url'

const appEnv = env as unknown as CloudflareEnv
const db = appEnv.DB!

describe('Phase 6 public security headers', () => {
  it('hardens public responses and enables HSTS only outside local environments', () => {
    const base = new Response('<html></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })
    const production = applyPublicSecurityHeaders(base.clone(), 'production')
    const csp = production.headers.get('content-security-policy') ?? ''
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("frame-src https://www.google.com;")
    expect(csp).not.toContain('frame-src *')
    expect(production.headers.get('x-content-type-options')).toBe('nosniff')
    expect(production.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(production.headers.get('x-frame-options')).toBe('DENY')
    expect(production.headers.get('cross-origin-opener-policy')).toBe('same-origin')
    expect(production.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect(production.headers.get('permissions-policy')).toContain('geolocation=()')
    expect(production.headers.get('strict-transport-security')).toBe(
      'max-age=31536000; includeSubDomains; preload',
    )

    const local = applyPublicSecurityHeaders(base, 'local')
    expect(local.headers.get('strict-transport-security')).toBeNull()
    expect(local.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  })
})

describe('Phase 6 request body limits', () => {
  it('rejects a streamed body larger than the cap even without Content-Length', async () => {
    const encoder = new TextEncoder()
    const chunks = [encoder.encode('{"a":"'), encoder.encode('x'.repeat(80)), encoder.encode('"}')]
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk)
        controller.close()
      },
    })
    const request = new Request('http://localhost:8788/api/content', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: stream,
    })
    await expect(readBoundedUtf8(request, 64)).rejects.toBeInstanceOf(RequestSecurityError)
  })
})

describe('Phase 6 canonical URL safety', () => {
  it('accepts only validated HTTPS production origins', () => {
    expect(validatePublicOrigin('https://periperigrill.ma/', 'production')).toEqual({
      origin: 'https://periperigrill.ma',
      production: true,
    })
    expect(validatePublicOrigin('http://periperigrill.ma', 'production')).toBeNull()
    expect(validatePublicOrigin('https://example.workers.dev', 'production')).toBeNull()
    expect(validatePublicOrigin('https://localhost', 'production')).toBeNull()
    expect(validatePublicOrigin('https://user:pass@periperigrill.ma', 'production')).toBeNull()
    expect(validatePublicOrigin('https://periperigrill.ma/menu', 'production')).toBeNull()
    expect(validatePublicOrigin('http://localhost:4321', 'local')).toEqual({
      origin: 'http://localhost:4321',
      production: false,
    })
  })

  it('emits URLs only for the two real public routes', () => {
    expect(isPublicRoute('/')).toBe(true)
    expect(isPublicRoute('/menu')).toBe(true)
    expect(isPublicRoute('/seo')).toBe(false)
    expect(isPublicRoute('/preview')).toBe(false)
    expect(publicUrl('https://periperigrill.ma', '/menu')).toBe('https://periperigrill.ma/menu')
    expect(publicUrl('https://periperigrill.ma', '/admin')).toBe('https://periperigrill.ma/')
  })
})

describe('Phase 6 SEO editor contracts', () => {
  const base = {
    pageId: 'home' as const,
    expectedVersion: 1,
    locale: 'fr',
    metaTitle: 'Peri Peri Grill — Agadir Bay | Poulet grillé à la flamme',
    metaDescription:
      'Peri Peri Grill à Agadir Bay : poulet grillé à la flamme, saveurs péri-péri et carte du restaurant.',
    socialTitle: 'Peri Peri Grill — Agadir Bay',
    socialDescription: 'Poulet grillé à la flamme et saveurs péri-péri à Agadir Bay.',
  }

  it('allows only real canonical paths and indexable public pages', () => {
    expect(seoPageUpdateSchema.safeParse({ ...base, canonicalPath: '/', robots: 'index, follow' }).success).toBe(true)
    expect(seoPageUpdateSchema.safeParse({ ...base, canonicalPath: '/menu', robots: 'index, follow' }).success).toBe(true)
    expect(seoPageUpdateSchema.safeParse({ ...base, canonicalPath: '/blog', robots: 'index, follow' }).success).toBe(false)
    expect(seoPageUpdateSchema.safeParse({ ...base, canonicalPath: '//evil.example', robots: 'index, follow' }).success).toBe(false)
    expect(seoPageUpdateSchema.safeParse({ ...base, canonicalPath: '/', robots: 'noindex, follow' }).success).toBe(false)
  })
})

describe('Phase 6 crawl directives', () => {
  it('does not expose crawlable routes or a production sitemap in local mode', async () => {
    const robots = await (robotsGET as unknown as () => Response | Promise<Response>)()
    const robotsBody = await robots.text()
    expect(robots.headers.get('content-type')).toContain('text/plain')
    expect(robotsBody).toContain('Disallow: /')
    expect(robotsBody).not.toContain('Sitemap:')

    const sitemap = await (sitemapGET as unknown as () => Response | Promise<Response>)()
    const sitemapBody = await sitemap.text()
    expect(sitemap.headers.get('content-type')).toContain('application/xml')
    expect(sitemap.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    expect(sitemapBody).toContain('<urlset')
    expect(sitemapBody).not.toContain('localhost')
    expect(sitemapBody).not.toContain('admin')
  })
})

describe('Phase 6 structured data provenance', () => {
  const restaurant: PublicRestaurant = {
    source: 'published',
    name: 'Peri Peri Grill',
    locationName: 'Agadir Bay',
    city: 'Agadir',
    tagline: '',
    address: 'Agadir Bay, Agadir, Maroc',
    phoneDisplay: '+212 609 470 316',
    phoneHref: 'tel:+212609470316',
    timezone: 'Africa/Casablanca',
    links: {
      maps: '',
      googleReviews: '',
      instagram: '',
      facebook: '',
      website: '',
      glovo: '',
      whatsapp: '',
    },
    openingHours: [
      { day: 'monday', open: '12:00', close: '22:00', closesNextDay: false },
      { day: 'tuesday', open: 'Fermé', close: 'Fermé', closesNextDay: false },
    ],
    hoursVerified: true,
    specialHours: [],
    services: [],
    verifiedFacts: [{ fieldName: 'geo', value: '30.4, -9.6', source: 'owner', verifiedAt: '2026-01-01T00:00:00.000Z' }],
  }

  it('emits a stable graph with verified facts only', () => {
    const first = buildRestaurantStructuredData(restaurant, {
      siteUrl: 'https://periperigrill.ma',
      canonicalPath: '/menu',
      publishedAt: '2026-11-20T00:00:00.000Z',
    })
    const second = buildRestaurantStructuredData(restaurant, {
      siteUrl: 'https://periperigrill.ma',
      canonicalPath: '/menu',
    })
    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    const serialized = JSON.stringify(first)
    expect(serialized).toContain('"@graph"')
    expect(serialized).toContain('"@type":"WebSite"')
    expect(serialized).toContain('"@type":"WebPage"')
    expect(serialized).toContain('"@type":"FastFoodRestaurant"')
    expect(serialized).toContain('"@type":"Menu"')
    expect(serialized).toContain('"@type":"BreadcrumbList"')
    expect(serialized).toContain('"latitude":30.4')
    expect(serialized).toContain('"opens":"12:00"')
    expect(serialized).not.toContain('"aggregateRating"')
    expect(serialized).not.toContain('"reviewCount"')
    expect((first as { '@graph': Array<{ '@id': string }> })['@graph'][0]?.['@id']).toBe(
      (second as { '@graph': Array<{ '@id': string }> })['@graph'][0]?.['@id'],
    )
    for (const forbidden of [
      'priceRange',
      'delivery',
      'glovo',
      'generated-placeholder',
    ]) {
      expect(serialized.toLowerCase()).not.toContain(forbidden)
    }
  })

  it('omits hours and geo when they are not verified', () => {
    const serialized = JSON.stringify(
      buildRestaurantStructuredData(
        { ...restaurant, hoursVerified: false, verifiedFacts: [] },
        { siteUrl: 'https://periperigrill.ma', canonicalPath: '/' },
      ),
    )
    expect(serialized).toContain('FastFoodRestaurant')
    expect(serialized).not.toContain('openingHoursSpecification')
    expect(serialized).not.toContain('GeoCoordinates')
  })
})

describe('Phase 6 published snapshot memoization', () => {
  it('reuses the validated immutable snapshot inside one isolate', async () => {
    const snapshot = await buildPublishedSite(db, 'fr', false, false)
    const version = 990_000 + Math.floor(Math.random() * 10_000)
    const content = JSON.stringify({ ...snapshot, version })
    const checksumSha256 = await sha256Hex(content)
    const pointer: PublicationPointer = {
      version,
      snapshotKey: `snapshots/${version}.json`,
      checksumSha256,
      publishedAt: new Date().toISOString(),
    }
    let gets = 0
    const bucket = {
      get: async (key: string) => {
        gets += 1
        expect(key).toBe(pointer.snapshotKey)
        return {
          key,
          size: content.length,
          customMetadata: { checksumSha256 },
          text: async () => content,
          arrayBuffer: async () => new TextEncoder().encode(content).buffer,
        }
      },
      head: async (key: string) => ({
        key,
        size: content.length,
        customMetadata: { checksumSha256 },
      }),
      delete: async () => undefined,
      put: async () => undefined,
    } as unknown as R2Bucket
    const mockEnv: CloudflareEnv = {
      PUBLICATION_STATE: { get: async () => JSON.stringify(pointer), put: async () => undefined },
      CONTENT_SNAPSHOTS: bucket,
    }

    const first = await readCurrentPublishedSite(mockEnv)
    const second = await readCurrentPublishedSite(mockEnv)
    expect(first?.version).toBe(version)
    expect(second?.version).toBe(version)
    expect(gets).toBe(1)
  })
})

describe('Phase 6 publication safeguards', () => {
  it('keeps canonical paths restricted at the authoritative database layer', async () => {
    const rows = await queryAll<{ page_id: string; canonical_path: string; robots: string }>(
      db,
      `SELECT page_id, canonical_path, robots FROM seo_pages ORDER BY page_id`,
    )
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(['/', '/menu']).toContain(row.canonical_path)
      expect(row.robots).toBe('index, follow')
    }
    const home = rows.find((row) => row.page_id === 'home')
    expect(home?.canonical_path).toBe('/')
  })
})
