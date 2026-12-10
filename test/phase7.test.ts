import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { applyAdminCspNonce } from '../src/lib/admin/gate'
import {
  isClientStaticAssetPath,
  tryClientStaticAsset,
} from '../src/lib/public/static-assets'
import { collectReferencedMediaIds } from '../src/lib/db/content-publication'
import { collectPublishedMediaKeys, listMediaAssets } from '../src/lib/db/media-admin'
import { readAdminMenu } from '../src/lib/db/menu-admin'
import { nextPublicationVersion } from '../src/lib/db/mutations'
import { checkPublication } from '../src/lib/db/publication-admin'
import type { CloudflareEnv, Fetcher } from '../src/lib/db/types'

const appEnv = env as unknown as CloudflareEnv

describe('Phase 7 client asset passthrough', () => {
  it('accepts only generated client asset paths', () => {
    for (const path of [
      '/favicon.svg',
      '/media/placeholder.svg',
      '/_astro/client.Bs6IwOiD.js',
      '/_astro/site.DxY.css',
      '/categories/grillades.png',
      '/flavors/peri-peri.webp',
      '/portion-stickers/4.png',
      '/fonts/manrope.woff2',
    ]) {
      expect(isClientStaticAssetPath(path), path).toBe(true)
    }
    for (const path of [
      '/',
      '/menu',
      '/robots.txt',
      '/sitemap.xml',
      '/api/menu',
      '/__admin/revalidate',
      '/media/public/media/x/v1/file.webp',
      '/media/public/media/x/v1/../../secret.png',
    ]) {
      expect(isClientStaticAssetPath(path), path).toBe(false)
    }
  })

  it('serves an existing client asset from the ASSETS binding', async () => {
    const env = {
      ASSETS: {
        fetch: async (input: RequestInfo | URL) => {
          expect(String(input)).toContain('/favicon.svg')
          return new Response('<svg></svg>', {
            status: 200,
            headers: {
              'content-type': 'image/svg+xml',
              'cache-control': 'public, max-age=3600',
            },
          })
        },
      } satisfies Fetcher,
    } as CloudflareEnv
    const response = await tryClientStaticAsset(
      new Request('http://localhost:4321/favicon.svg'),
      env,
    )
    expect(response?.status).toBe(200)
    expect(response?.headers.get('content-type')).toBe('image/svg+xml')
    expect(response?.headers.get('cache-control')).toBe('public, max-age=3600')
  })

  it('falls back to the renderer for missing assets, other methods and unknown paths', async () => {
    let calls = 0
    const env = {
      ASSETS: {
        fetch: async () => {
          calls += 1
          return new Response('not found', { status: 404 })
        },
      } satisfies Fetcher,
    } as CloudflareEnv

    expect(
      await tryClientStaticAsset(new Request('http://localhost:4321/categories/missing.png'), env),
    ).toBeNull()
    expect(calls).toBe(1)

    expect(
      await tryClientStaticAsset(
        new Request('http://localhost:4321/favicon.svg', { method: 'POST' }),
        env,
      ),
    ).toBeNull()
    expect(
      await tryClientStaticAsset(new Request('http://localhost:4321/menu'), env),
    ).toBeNull()
    expect(
      await tryClientStaticAsset(new Request('http://localhost:4321/media/public/a/v1/b.webp'), env),
    ).toBeNull()
    expect(calls).toBe(1)
  })
})

describe('Phase 7 admin CSP nonce injection', () => {
  it('adds a nonce to bundled module scripts without duplicating existing nonces', () => {
    const html =
      '<script>inline()</script>' +
      '<script type="module" src="/_astro/client.js"></script>' +
      '<script nonce="__ADMIN_CSP_NONCE__">legacy()</script>'
    const result = applyAdminCspNonce(html, 'abc123')
    expect(result).toBe(
      '<script nonce="abc123">inline()</script>' +
        '<script nonce="abc123" type="module" src="/_astro/client.js"></script>' +
        '<script nonce="abc123">legacy()</script>',
    )
  })
})

describe('Phase 7 admin menu query bindings', () => {
  const base = {
    q: '',
    category: 'all',
    availability: 'all',
    status: 'all',
    page: 1,
    perPage: 25,
  } as const

  it('binds locale and filter parameters correctly for list and count queries', async () => {
    const unfiltered = await readAdminMenu(appEnv.DB!, { ...base })
    expect(unfiltered.items.length).toBeGreaterThan(0)
    expect(unfiltered.pagination.total).toBeGreaterThanOrEqual(unfiltered.items.length)

    const category = unfiltered.items[0]?.categoryId
    expect(category).toBeTruthy()
    const filtered = await readAdminMenu(appEnv.DB!, {
      ...base,
      q: 'poulet',
      category,
      availability: 'available',
      status: 'published',
    })
    expect(filtered.pagination.total).toBeGreaterThanOrEqual(0)
    expect(filtered.items.length).toBeLessThanOrEqual(unfiltered.items.length)
  })
})

describe('Phase 7 publication after rollback', () => {
  it('never reuses a rolled-back version number', () => {
    expect(nextPublicationVersion(1, 1)).toBe(2)
    expect(nextPublicationVersion(1, 2)).toBe(3)
    expect(nextPublicationVersion(3, 2)).toBe(4)
  })
})

describe('Phase 7 publication media references', () => {
  const stagingKey = 'public/media/media-p7-unreferenced/v1/staging.webp'
  const referencedKey = 'public/media/media-hero/v1/hero.webp'

  it('does not treat the media inventory as published content', () => {
    const snapshot = {
      media: [{ id: 'media-p7-unreferenced', publicKey: stagingKey, verificationStatus: 'unverified' }],
      hero: { asset: { publicKey: referencedKey } },
    }
    expect([...collectPublishedMediaKeys(snapshot)]).toEqual([referencedKey])
  })

  it('does not treat inventory rows as referenced media', () => {
    const snapshot = {
      media: [{ id: 'media-p7-unreferenced', publicKey: stagingKey, verificationStatus: 'unverified' }],
      hero: {
        asset: { id: 'media-hero', publicKey: referencedKey, verificationStatus: 'verified' },
      },
    }
    expect([...collectReferencedMediaIds(snapshot)]).toEqual(['media-hero'])
  })
})

describe('Phase 7 strict-release QA fixture guard', () => {
  it('blocks publication when a QA marker reaches the candidate snapshot', async () => {
    const fixtureId = 'media-p7-test-guard'
    const now = new Date().toISOString()
    await appEnv.DB!.prepare(
      `INSERT INTO media_assets
        (id, kind, public_key, staging_key, legacy_key, placeholder_key, sha256, mime_type,
         byte_size, verification_status, status, version, created_at, updated_at)
       VALUES (?, 'image', '', '', '', '/media/placeholder.svg', '', 'image/webp', 0,
               'generated-placeholder', 'published', 1, ?, ?)`,
    )
      .bind(fixtureId, now, now)
      .run()

    try {
      const check = await checkPublication({
        DB: appEnv.DB,
        APP_ENV: 'production',
      } as CloudflareEnv)
      expect(check.ok).toBe(false)
      expect(
        check.issues.some(
          (issue) => issue.level === 'error' && issue.message.includes('données de test'),
        ),
      ).toBe(true)
    } finally {
      await appEnv.DB!.prepare('DELETE FROM media_assets WHERE id = ?').bind(fixtureId).run()
    }
  })
})

describe('Phase 7 placeholder media previews', () => {
  it('uses the static placeholder path for seeded assets without R2 bytes', async () => {
    const result = await listMediaAssets(appEnv.DB!, {
      q: 'media-hero-grilled-chicken',
      kind: 'all',
      status: 'all',
      provenance: 'all',
      sort: 'newest',
      limit: 24,
      cursor: '',
    })
    const asset = result.items.find((item) => item.id === 'media-hero-grilled-chicken')
    expect(asset).toBeDefined()
    expect(asset?.byteSize).toBe(0)
    expect(asset?.previewPath).toBe('/media/placeholder.svg')
  })
})
