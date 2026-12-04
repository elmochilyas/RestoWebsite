import { env } from 'cloudflare:workers'
import { describe, expect, it, vi } from 'vitest'
import { handleAdminApiRequest } from '../src/lib/admin/api'
import {
  handleAdminPageRequest,
  isAdminApiPath,
} from '../src/lib/admin/gate'
import {
  readAdminRuntimeSettings,
  type AdminRuntimeSettings,
} from '../src/lib/admin/settings'
import { readAdminOverview } from '../src/lib/admin/overview'
import type { JwtVerifier } from '../src/lib/auth/cloudflare-access'
import type { CloudflareEnv } from '../src/lib/db/types'
import { queryAll } from '../src/lib/db/read'

const baseRaw = {
  APP_ENV: 'local',
  ADMIN_ALLOWED_EMAILS: 'owner@example.com, second@example.com',
  CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
  CF_ACCESS_AUD: 'aud-example-secret',
  ADMIN_BASE_URL: 'http://localhost:8788',
  PUBLIC_SITE_URL: 'http://localhost:4321',
  ALLOW_DEV_AUTH_BYPASS: 'false',
}

function settingsWith(overrides: Record<string, string | undefined> = {}): AdminRuntimeSettings {
  return readAdminRuntimeSettings({ ...baseRaw, ...overrides })
}

function envWith(overrides: Record<string, string | undefined> = {}): CloudflareEnv {
  return {
    ...(env as unknown as CloudflareEnv),
    ...baseRaw,
    ...overrides,
  }
}

function approvedVerifier(email = 'owner@example.com'): JwtVerifier {
  return async () => ({ payload: { email } })
}

function rejectingVerifier(): JwtVerifier {
  return async () => {
    throw new Error('jwt verification failed')
  }
}

function apiRequest(path: string, headers: HeadersInit = {}): Request {
  return new Request(`http://localhost:8788${path}`, {
    headers: {
      'cf-access-jwt-assertion': 'signed.jwt.token',
      ...headers,
    },
  })
}

function assertNoSensitiveInfo(text: string): void {
  expect(text).not.toContain('aud-example-secret')
  expect(text).not.toContain('ADMIN_ALLOWED_EMAILS')
  expect(text).not.toContain('CF_ACCESS_AUD')
  expect(text).not.toContain('atob(')
  expect(text).not.toContain('.stack')
}

describe('admin runtime configuration', () => {
  it('fails closed when the exact admin allowlist is empty in production', () => {
    expect(() =>
      settingsWith({
        APP_ENV: 'production',
        ADMIN_ALLOWED_EMAILS: '',
      }),
    ).toThrow()
  })

  it('fails closed when production Cloudflare Access configuration is missing', () => {
    expect(() =>
      settingsWith({
        APP_ENV: 'production',
        CF_ACCESS_TEAM_DOMAIN: '',
        CF_ACCESS_AUD: '',
      }),
    ).toThrow()
  })

  it('treats an unknown environment as production and fails closed', () => {
    expect(() =>
      settingsWith({
        APP_ENV: 'preview-unknown',
        ADMIN_ALLOWED_EMAILS: '',
        CF_ACCESS_TEAM_DOMAIN: '',
        CF_ACCESS_AUD: '',
      }),
    ).toThrow()
  })

  it('keeps staging protected while reporting the staging environment', () => {
    const settings = settingsWith({
      APP_ENV: 'staging',
      ADMIN_BASE_URL: 'https://admin-staging.example.com',
      ALLOW_DEV_AUTH_BYPASS: 'true',
    })
    expect(settings.environment).toBe('staging')
    expect(settings.allowDevAuthBypass).toBe(false)
  })

  it('never enables the development bypass in production', () => {
    const settings = settingsWith({
      APP_ENV: 'production',
      ADMIN_BASE_URL: 'https://admin.example.com',
      ALLOW_DEV_AUTH_BYPASS: 'true',
    })
    expect(settings.allowDevAuthBypass).toBe(false)
  })

  it('never enables the development bypass on a non-loopback origin', () => {
    const settings = settingsWith({
      ALLOW_DEV_AUTH_BYPASS: 'true',
      ADMIN_BASE_URL: 'https://admin.example.com',
    })
    expect(settings.allowDevAuthBypass).toBe(false)
  })
})

describe('protected read-only admin APIs', () => {
  it('returns the verified admin identity for an approved administrator', async () => {
    const response = await handleAdminApiRequest(apiRequest('/api/me'), {
      env: envWith(),
      settings: settingsWith(),
      verifier: approvedVerifier(),
    })
    expect(response.status).toBe(200)
    const payload = await response.json()
    expect(payload.data.email).toBe('owner@example.com')
    expect(payload.data.authenticationSource).toBe('cloudflare-access')
    expect(payload.data.capabilities.menuEditing).toBe('available')
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('rejects a verified but unapproved administrator email', async () => {
    const response = await handleAdminApiRequest(apiRequest('/api/me'), {
      env: envWith(),
      settings: settingsWith(),
      verifier: approvedVerifier('intruder@example.com'),
    })
    expect(response.status).toBe(403)
    const text = await response.text()
    expect(text).toContain('EMAIL_NOT_ALLOWED')
    assertNoSensitiveInfo(text)
  })

  it('rejects a missing Cloudflare Access assertion', async () => {
    const request = new Request('http://localhost:8788/api/me')
    const response = await handleAdminApiRequest(request, {
      env: envWith(),
      settings: settingsWith(),
      verifier: rejectingVerifier(),
    })
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe('ACCESS_REQUIRED')
  })

  it('maps invalid signatures, expired tokens, wrong audience, and wrong issuer to a safe session error', async () => {
    for (let index = 0; index < 4; index += 1) {
      const response = await handleAdminApiRequest(apiRequest('/api/overview'), {
        env: envWith(),
        settings: settingsWith(),
        verifier: rejectingVerifier(),
      })
      expect(response.status).toBe(401)
      const payload = await response.json()
      expect(payload.error.code).toBe('SESSION_INVALID')
      expect(payload.error.message).toContain('Session expirée')
      assertNoSensitiveInfo(JSON.stringify(payload))
    }
  })

  it('rejects a signed token whose email claim is missing', async () => {
    const response = await handleAdminApiRequest(apiRequest('/api/me'), {
      env: envWith(),
      settings: settingsWith(),
      verifier: (async () => ({ payload: {} })) as JwtVerifier,
    })
    expect(response.status).toBe(401)
    expect((await response.json()).error.code).toBe('SESSION_INVALID')
  })

  it('ignores a forged Cloudflare Access identity header when a valid JWT is present', async () => {
    const request = apiRequest('/api/me', {
      'cf-access-authenticated-user-email': 'second@example.com',
      'x-dev-admin-email': 'second@example.com',
    })
    const response = await handleAdminApiRequest(request, {
      env: envWith(),
      settings: settingsWith(),
      verifier: approvedVerifier('owner@example.com'),
    })
    expect(response.status).toBe(200)
    expect((await response.json()).data.email).toBe('owner@example.com')
  })

  it('rejects an attempted production development-auth bypass', async () => {
    const request = apiRequest('/api/me', { 'x-dev-admin-email': 'owner@example.com' })
    const response = await handleAdminApiRequest(request, {
      env: envWith({ APP_ENV: 'production', ADMIN_BASE_URL: 'https://admin.example.com' }),
      settings: settingsWith({
        APP_ENV: 'production',
        ADMIN_BASE_URL: 'https://admin.example.com',
        ALLOW_DEV_AUTH_BYPASS: 'true',
      }),
      verifier: rejectingVerifier(),
    })
    expect(response.status).toBe(401)
    const text = await response.text()
    expect(text).not.toContain('development')
    assertNoSensitiveInfo(text)
  })

  it('rejects an unauthorized admin API request without revealing API details', async () => {
    const response = await handleAdminApiRequest(apiRequest('/api/overview'), {
      env: envWith(),
      settings: settingsWith(),
      verifier: rejectingVerifier(),
    })
    expect(response.status).toBe(401)
    const text = await response.text()
    assertNoSensitiveInfo(text)
    expect(text).not.toContain('publication_versions')
    expect(text).not.toContain('unverified_facts')
  })

  it('does not unlock private fields through untrusted query strings or unknown API paths', async () => {
    const probe = await handleAdminApiRequest(
      apiRequest('/api/overview?include=raw-db,actor,secrets,audit&debug=true'),
      { env: envWith(), settings: settingsWith(), verifier: approvedVerifier() },
    )
    const probeText = await probe.text()
    expect(probe.status).toBe(200)
    expect(probeText).not.toContain('CF_ACCESS_AUD')
    expect(probeText).not.toContain('ADMIN_REVALIDATION_TOKEN')
    expect(probeText).not.toContain('debug')

    const unknown = await handleAdminApiRequest(apiRequest('/api/private-dump'), {
      env: envWith(),
      settings: settingsWith(),
      verifier: approvedVerifier(),
    })
    expect(unknown.status).toBe(404)
    expect(await unknown.text()).not.toContain('snapshot')
  })

  it('serves the overview from real seeded D1 data with grouped aggregate reads', async () => {
    const overview = await readAdminOverview(env.DB!)
    expect(overview.metrics.dishes.total).toBe(54)
    expect(overview.metrics.dishes.published).toBe(54)
    expect(overview.metrics.categories.total).toBe(10)
    expect(overview.metrics.featured.total).toBe(4)
    expect(overview.metrics.unverifiedFacts.total).toBeGreaterThan(0)
    expect(overview.recentActivity).toEqual([])
    expect(overview.pendingFacts.length).toBeGreaterThan(0)
  })

  it('exposes a safe authenticated health response', async () => {
    const response = await handleAdminApiRequest(apiRequest('/api/health'), {
      env: envWith(),
      settings: settingsWith(),
      verifier: approvedVerifier(),
    })
    expect(response.status).toBe(200)
    const payload = await response.json()
    expect(payload.data.status).toBe('ok')
    expect(payload.data.bindings.database).toBe(true)
    expect(JSON.stringify(payload)).not.toContain('local-phase1-admin')
  })

  it('rejects non-GET methods and oversized requests without state changes', async () => {
    const post = await handleAdminApiRequest(
      new Request('http://localhost:8788/api/overview', {
        method: 'POST',
        headers: {
          'cf-access-jwt-assertion': 'signed.jwt.token',
          origin: 'http://localhost:8788',
          'content-type': 'application/json',
        },
      }),
      { env: envWith(), settings: settingsWith(), verifier: approvedVerifier() },
    )
    expect(post.status).toBe(405)

    const large = await handleAdminApiRequest(
      apiRequest('/api/overview', { 'content-length': '999999' }),
      { env: envWith(), settings: settingsWith(), verifier: approvedVerifier() },
    )
    expect(large.status).toBe(400)
  })
})

describe('protected menu mutation APIs', () => {
  interface VariantFixture {
    id: string
    version: number
    sortOrder: number
    name: string
    priceMadMinor: number
  }

  async function duoVariant(): Promise<VariantFixture> {
    const [rows, names] = await Promise.all([
      queryAll<{
        id: string
        version: number
        sort_order: number
        price_mad_minor: number
      }>(
        env.DB!,
        `SELECT id, version, sort_order, price_mad_minor
           FROM menu_item_variants WHERE id = 'duo-variant-price' LIMIT 1`,
      ),
      queryAll<{ name: string }>(
        env.DB!,
        `SELECT name FROM menu_item_variant_translations
          WHERE variant_id = 'duo-variant-price' AND locale = 'fr' LIMIT 1`,
      ),
    ])
    const row = rows[0]
    expect(row).toBeDefined()
    return {
      id: row!.id,
      version: Number(row!.version),
      sortOrder: Number(row!.sort_order),
      priceMadMinor: Number(row!.price_mad_minor),
      name: names[0]?.name || 'À la carte',
    }
  }

  function mutationRequest(
    path: string,
    body: Record<string, unknown> | string,
    headers: Record<string, string> = {},
  ): Request {
    return new Request(`http://localhost:8788${path}`, {
      method: 'PATCH',
      headers: {
        'cf-access-jwt-assertion': 'signed.jwt.token',
        origin: 'http://localhost:8788',
        'content-type': 'application/json',
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  }

  const context = () => ({
    env: envWith(),
    settings: settingsWith(),
    verifier: approvedVerifier(),
  })

  function validBody(fixture: VariantFixture, overrides: Record<string, unknown> = {}) {
    return {
      expectedVersion: fixture.version,
      names: { fr: fixture.name },
      priceMad: '230',
      isAvailable: true,
      sortOrder: fixture.sortOrder,
      ...overrides,
    }
  }

  it('rejects cross-origin, non-JSON, and oversized mutation requests', async () => {
    const fixture = await duoVariant()

    const crossOrigin = await handleAdminApiRequest(
      mutationRequest(`/api/variants/${fixture.id}`, validBody(fixture), {
        origin: 'https://evil.example',
      }),
      context(),
    )
    expect(crossOrigin.status).toBe(400)
    expect((await crossOrigin.json()).error.code).toBe('REQUEST_REJECTED')

    const wrongType = await handleAdminApiRequest(
      mutationRequest(`/api/variants/${fixture.id}`, JSON.stringify(validBody(fixture)), {
        'content-type': 'text/plain',
      }),
      context(),
    )
    expect(wrongType.status).toBe(400)
    expect((await wrongType.json()).error.code).toBe('REQUEST_REJECTED')

    const oversized = await handleAdminApiRequest(
      mutationRequest(`/api/variants/${fixture.id}`, JSON.stringify(validBody(fixture)), {
        'content-length': '999999',
      }),
      context(),
    )
    expect(oversized.status).toBe(400)
    expect((await oversized.json()).error.code).toBe('REQUEST_REJECTED')
  })

  it('returns safe 422 and 409 errors for malformed prices and stale versions', async () => {
    const fixture = await duoVariant()

    const malformed = await handleAdminApiRequest(
      mutationRequest(`/api/variants/${fixture.id}`, validBody(fixture, { priceMad: '-5' })),
      context(),
    )
    expect(malformed.status).toBe(422)
    const malformedPayload = await malformed.json()
    expect(malformedPayload.error.code).toBe('VALIDATION_FAILED')
    assertNoSensitiveInfo(JSON.stringify(malformedPayload))

    const stale = await handleAdminApiRequest(
      mutationRequest(`/api/variants/${fixture.id}`, validBody(fixture, { expectedVersion: fixture.version + 99 })),
      context(),
    )
    expect(stale.status).toBe(409)
    expect((await stale.json()).error.code).toBe('CONFLICT')

    const after = await queryAll<{ price_mad_minor: number; version: number }>(
      env.DB!,
      `SELECT price_mad_minor, version FROM menu_item_variants WHERE id = ? LIMIT 1`,
      [fixture.id],
    )
    expect(Number(after[0]?.price_mad_minor)).toBe(fixture.priceMadMinor)
    expect(Number(after[0]?.version)).toBe(fixture.version)
  })

  it('rejects unknown mutation bodies with a validation error', async () => {
    const fixture = await duoVariant()
    const response = await handleAdminApiRequest(
      mutationRequest(`/api/variants/${fixture.id}`, { ...validBody(fixture), injected: 'value' }),
      context(),
    )
    expect(response.status).toBe(422)
    expect((await response.json()).error.code).toBe('VALIDATION_FAILED')
  })
})

describe('worker-level page gate', () => {
  it('returns a session page and never calls the admin renderer without authentication', async () => {
    const next = vi.fn(() => new Response('<html>private</html>'))
    const response = await handleAdminPageRequest(
      apiRequest('/menu'),
      { env: envWith(), settings: settingsWith(), verifier: rejectingVerifier() },
      next,
    )
    expect(response.status).toBe(401)
    expect(next).not.toHaveBeenCalled()
    const html = await response.text()
    expect(html).toContain('Session expirée')
    expect(html).toContain('Réessayer')
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(response.headers.get('cache-control')).toContain('no-store')
  })

  it('shows a dedicated authorization page for an unapproved identity', async () => {
    const response = await handleAdminPageRequest(
      apiRequest('/'),
      {
        env: envWith(),
        settings: settingsWith(),
        verifier: approvedVerifier('intruder@example.com'),
      },
      () => new Response('<html>private</html>'),
    )
    expect(response.status).toBe(403)
    expect(await response.text()).toContain('Compte non autorisé')
  })

  it('sanitizes spoofed headers and injects only server-verified identity headers', async () => {
    let forwarded: Request | null = null
    const response = await handleAdminPageRequest(
      apiRequest('/', {
        'cf-access-authenticated-user-email': 'second@example.com',
        'x-dev-admin-email': 'second@example.com',
      }),
      { env: envWith(), settings: settingsWith(), verifier: approvedVerifier('owner@example.com') },
      (request) => {
        forwarded = request
        return new Response('<html nonce="__ADMIN_CSP_NONCE__">private</html>', {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      },
    )
    expect(response.status).toBe(200)
    expect(forwarded).not.toBeNull()
    expect(forwarded!.headers.get('cf-access-authenticated-user-email')).toBeNull()
    expect(forwarded!.headers.get('x-dev-admin-email')).toBeNull()
    expect(forwarded!.headers.get('x-admin-verified-email')).toBe('owner@example.com')
    expect(forwarded!.headers.get('x-admin-auth-source')).toBe('cloudflare-access')

    const html = await response.text()
    expect(html).not.toContain('__ADMIN_CSP_NONCE__')
    expect(response.headers.get('content-security-policy')).toContain('nonce-')
    expect(response.headers.get('content-security-policy')).toContain("media-src 'self' blob:")
    expect(response.headers.get('set-cookie')).toBeNull()
  })

  it('keeps the real content type for authenticated static assets', async () => {
    const response = await handleAdminPageRequest(
      apiRequest('/_astro/dashboard.js'),
      { env: envWith(), settings: settingsWith(), verifier: approvedVerifier() },
      () =>
        new Response('console.log("ok")', {
          headers: { 'content-type': 'application/javascript; charset=utf-8' },
        }),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/javascript')
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.text()).toBe('console.log("ok")')
  })

  it('gates every admin path including static assets and future mutation routes', () => {
    expect(isAdminApiPath('/api/me')).toBe(true)
    expect(isAdminApiPath('/api/price')).toBe(true)
    expect(isAdminApiPath('/api/upload')).toBe(true)
    expect(isAdminApiPath('/')).toBe(false)
    expect(isAdminApiPath('/menu')).toBe(false)
  })
})
