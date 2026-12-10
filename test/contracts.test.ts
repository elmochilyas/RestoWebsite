import { describe, expect, it, vi } from 'vitest'
import {
  AdminAccessConfigurationError,
  readAdminAccessSettings,
} from '../src/lib/contracts/admin-access'
import {
  formatMadMinor,
  migrateLegacyMadToMinor,
  MoneyParseError,
  parseMadToMinor,
} from '../src/lib/contracts/money'
import {
  HoursValidationError,
  parseClockTime,
  toAbsolutePeriodBounds,
  toJsonLdDay,
  validateOpeningPeriod,
} from '../src/lib/contracts/hours'
import {
  assessMediaCapabilities,
  detectBrowserMediaCapabilities,
  type MediaCapabilityInput,
} from '../src/lib/contracts/media-capabilities'
import {
  AccessDeniedError,
  accessIssuer,
  accessJwksUrl,
  authenticateAdminRequest,
  verifyCloudflareAccessAssertion,
} from '../src/lib/auth/cloudflare-access'
import {
  assertAdminMutationRequest,
  RequestSecurityError,
} from '../src/lib/auth/request-security'
import { publishedSiteSchema } from '../src/lib/contracts/schemas'
import {
  dishCreateSchema,
  featuredSelectionSchema,
  madInputSchema,
  variantUpdateSchema,
} from '../src/lib/contracts/menu-admin'

const allowedSettings = {
  environment: 'production' as const,
  allowedEmails: ['owner@example.com'],
  accessTeamDomain: 'example.cloudflareaccess.com',
  accessAud: 'aud-example',
  allowDevAuthBypass: false,
}

function capableBrowser(overrides: Partial<MediaCapabilityInput> = {}): MediaCapabilityInput {
  return {
    hasCreateImageBitmap: true,
    hasCanvas2D: true,
    hasOffscreenCanvas: true,
    hasWorker: true,
    hasWebAssembly: true,
    hasWebCodecs: true,
    canEncodeWebP: true,
    canEncodeAvif: true,
    canDecodeHeic: true,
    canEncodeH264: true,
    ...overrides,
  }
}

describe('money contracts', () => {
  it('stores MAD amounts only as integer minor units', () => {
    expect(parseMadToMinor('95')).toBe(9500)
    expect(parseMadToMinor('95,50')).toBe(9550)
    expect(parseMadToMinor('12.5')).toBe(1250)
    expect(formatMadMinor(9550)).toBe('95.50')
    expect(migrateLegacyMadToMinor(95)).toBe(9500)
  })

  it('rejects ambiguous or unsafe amounts', () => {
    expect(() => parseMadToMinor('95.123')).toThrow(MoneyParseError)
    expect(() => parseMadToMinor('-1')).toThrow(MoneyParseError)
    expect(() => migrateLegacyMadToMinor(1.5)).toThrow(MoneyParseError)
  })
})

describe('opening hours contracts', () => {
  it('parses and validates next-day hours', () => {
    expect(parseClockTime('14:30')).toBe(870)
    const period = {
      id: 'hours-friday',
      dayOfWeek: 4 as const,
      periodIndex: 0,
      opensMinute: 870,
      closesMinute: 120,
      closesNextDay: true,
      isClosed: false,
      isVerified: false,
    }
    expect(() => validateOpeningPeriod(period)).not.toThrow()
    expect(toAbsolutePeriodBounds(period)).toEqual({ start: 870, end: 1560 })
    expect(toJsonLdDay(4)).toBe('Friday')
  })

  it('rejects nonsensical overnight ranges and closed-day times', () => {
    expect(() =>
      validateOpeningPeriod({
        id: 'hours-bad',
        dayOfWeek: 0,
        periodIndex: 0,
        opensMinute: 120,
        closesMinute: 60,
        closesNextDay: false,
        isClosed: false,
        isVerified: false,
      }),
    ).toThrow(HoursValidationError)
    expect(() =>
      validateOpeningPeriod({
        id: 'hours-closed',
        dayOfWeek: 0,
        periodIndex: 0,
        opensMinute: 720,
        closesMinute: 60,
        closesNextDay: true,
        isClosed: true,
        isVerified: false,
      }),
    ).toThrow(HoursValidationError)
  })
})

describe('admin access configuration', () => {
  it('fails closed in production when exact emails or Access settings are missing', () => {
    expect(() =>
      readAdminAccessSettings({
        APP_ENV: 'production',
        ADMIN_ALLOWED_EMAILS: 'owner@example.com',
        CF_ACCESS_TEAM_DOMAIN: '',
        CF_ACCESS_AUD: 'aud-example',
      }),
    ).toThrow(AdminAccessConfigurationError)
    expect(() =>
      readAdminAccessSettings({
        APP_ENV: 'production',
        ADMIN_ALLOWED_EMAILS: '*@example.com',
        CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
        CF_ACCESS_AUD: 'aud-example',
      }),
    ).toThrow(AdminAccessConfigurationError)
  })

  it('never enables a development bypass in production', () => {
    const settings = readAdminAccessSettings({
      APP_ENV: 'prod',
      ADMIN_ALLOWED_EMAILS: 'owner@example.com',
      CF_ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com',
      CF_ACCESS_AUD: 'aud-example',
      ALLOW_DEV_AUTH_BYPASS: 'true',
    })
    expect(settings.allowDevAuthBypass).toBe(false)
  })
})

describe('Cloudflare Access verification', () => {
  const verifier = async () => ({ payload: { email: 'owner@example.com' } })
  const verifierWithOtherEmail = async () => ({ payload: { email: 'other@example.com' } })

  it('uses the exact team issuer and Cloudflare signing-key endpoint', () => {
    expect(accessIssuer(allowedSettings)).toBe('https://example.cloudflareaccess.com')
    expect(accessJwksUrl(allowedSettings)).toBe(
      'https://example.cloudflareaccess.com/cdn-cgi/access/certs',
    )
    const settings = readAdminAccessSettings({
      APP_ENV: 'production',
      ADMIN_ALLOWED_EMAILS: 'owner@example.com',
      CF_ACCESS_TEAM_DOMAIN: 'https://example.cloudflareaccess.com/',
      CF_ACCESS_AUD: 'aud-example',
    })
    expect(settings.accessTeamDomain).toBe('example.cloudflareaccess.com')
  })

  it('passes the exact issuer and audience to the JWT verifier', async () => {
    const spy = vi.fn(async () => ({ payload: { email: 'owner@example.com' } }))
    await verifyCloudflareAccessAssertion('signed.jwt.token', allowedSettings, spy)
    expect(spy).toHaveBeenCalledWith(
      'signed.jwt.token',
      expect.objectContaining({
        issuer: 'https://example.cloudflareaccess.com',
        audience: 'aud-example',
        algorithms: ['RS256'],
      }),
    )
  })

  it('accepts a verified JWT whose email is on the exact allowlist', async () => {
    const identity = await verifyCloudflareAccessAssertion('signed.jwt.token', allowedSettings, verifier)
    expect(identity).toEqual({ email: 'owner@example.com', source: 'cloudflare-access' })
  })

  it('ignores the spoofable identity header', async () => {
    const request = new Request('https://admin.example.com/api/publish', {
      headers: {
        'cf-access-authenticated-user-email': 'owner@example.com',
      },
    })
    await expect(authenticateAdminRequest(request, allowedSettings, verifier)).rejects.toThrow(
      AccessDeniedError,
    )
  })

  it('rejects a valid JWT for an unlisted email', async () => {
    await expect(
      verifyCloudflareAccessAssertion('signed.jwt.token', allowedSettings, verifierWithOtherEmail),
    ).rejects.toThrow(AccessDeniedError)
  })

  it('allows a development bypass only when explicitly enabled', async () => {
    const request = new Request('https://admin.example.com/api/price', {
      headers: { 'x-dev-admin-email': 'owner@example.com' },
    })
    await expect(
      authenticateAdminRequest(request, { ...allowedSettings, allowDevAuthBypass: true }, verifier),
    ).resolves.toEqual({ email: 'owner@example.com', source: 'development' })
    await expect(authenticateAdminRequest(request, allowedSettings, verifier)).rejects.toThrow(
      AccessDeniedError,
    )
  })
})

describe('admin mutation request security', () => {
  it('requires same-origin JSON mutations', () => {
    expect(() =>
      assertAdminMutationRequest(
        new Request('https://admin.example.com/api/price', {
          method: 'POST',
          headers: {
            origin: 'https://admin.example.com',
            'content-type': 'application/json',
          },
        }),
        'https://admin.example.com',
      ),
    ).not.toThrow()

    expect(() =>
      assertAdminMutationRequest(
        new Request('https://admin.example.com/api/price', {
          method: 'POST',
          headers: {
            origin: 'https://evil.example',
            'content-type': 'application/json',
          },
        }),
        'https://admin.example.com',
      ),
    ).toThrow(RequestSecurityError)
  })

  it('rejects cross-site fetch and non-JSON payloads', () => {
    expect(() =>
      assertAdminMutationRequest(
        new Request('https://admin.example.com/api/price', {
          method: 'POST',
          headers: {
            origin: 'https://admin.example.com',
            'content-type': 'application/json',
            'sec-fetch-site': 'cross-site',
          },
        }),
        'https://admin.example.com',
      ),
    ).toThrow(RequestSecurityError)
    expect(() =>
      assertAdminMutationRequest(
        new Request('https://admin.example.com/api/price', {
          method: 'POST',
          headers: {
            origin: 'https://admin.example.com',
            'content-type': 'text/plain',
          },
        }),
        'https://admin.example.com',
      ),
    ).toThrow(RequestSecurityError)
  })
})

describe('media capability fallbacks', () => {
  it('uses full optimization only when browser APIs support it', () => {
    expect(assessMediaCapabilities(capableBrowser()).imageOptimization).toBe('full')
    const basic = assessMediaCapabilities(capableBrowser({ hasOffscreenCanvas: false }))
    expect(basic.imageOptimization).toBe('basic')
    expect(basic.fallbackImage).toBe('/media/placeholder.svg')
  })

  it('falls back to pre-encoded video when no local encoder exists', () => {
    const report = assessMediaCapabilities(
      capableBrowser({
        hasWebAssembly: false,
        hasWebCodecs: false,
        canEncodeH264: false,
      }),
    )
    expect(report.videoPreprocessing).toBe('pre-encoded-only')
    expect(report.messages.some((message) => message.includes('MP4'))).toBe(true)
  })

  it('reports no usable image optimization during SSR', () => {
    const report = assessMediaCapabilities(detectBrowserMediaCapabilities())
    expect(report.imageOptimization).toBe('unsupported')
    expect(report.fallbackImage).toBe('/media/placeholder.svg')
  })
})

describe('Phase 3 menu mutation contracts', () => {
  it('converts MAD strings to exact integer minor units and rejects malformed values', () => {
    expect(madInputSchema.parse('230')).toBe(23_000)
    expect(madInputSchema.parse('230,50')).toBe(23_050)
    expect(madInputSchema.parse('0.05')).toBe(5)
    for (const value of ['', '-1', '1.234', '1e3', 'abc', '10000000']) {
      expect(madInputSchema.safeParse(value).success).toBe(false)
    }
  })

  it('rejects unknown fields, empty labels, and missing prices', () => {
    const variant = {
      expectedVersion: 1,
      names: { fr: 'À la carte' },
      priceMad: '230',
      isAvailable: true,
      sortOrder: 0,
    }
    expect(variantUpdateSchema.safeParse(variant).success).toBe(true)
    expect(variantUpdateSchema.safeParse({ ...variant, injected: true }).success).toBe(false)
    expect(variantUpdateSchema.safeParse({ ...variant, names: { fr: '   ' } }).success).toBe(false)
    expect(variantUpdateSchema.safeParse({ ...variant, priceMad: '-5' }).success).toBe(false)
    expect(
      dishCreateSchema.safeParse({
        categoryId: 'main',
        names: { fr: '   ' },
        descriptions: { fr: 'Description' },
        variants: [{ names: { fr: 'À la carte' }, priceMad: '10' }],
      }).success,
    ).toBe(false)
    expect(
      dishCreateSchema.safeParse({
        categoryId: 'main',
        names: { fr: 'Plat' },
        descriptions: { fr: 'Description' },
        variants: [],
      }).success,
    ).toBe(false)
  })

  it('requires exactly four distinct featured dishes', () => {
    const unique = ['dish-a', 'dish-b', 'dish-c', 'dish-d']
    expect(featuredSelectionSchema.safeParse({ itemIds: unique }).success).toBe(true)
    expect(featuredSelectionSchema.safeParse({ itemIds: ['dish-a', 'dish-a', 'dish-c', 'dish-d'] }).success).toBe(false)
    expect(featuredSelectionSchema.safeParse({ itemIds: unique.slice(0, 3) }).success).toBe(false)
    expect(featuredSelectionSchema.safeParse({ itemIds: unique, debug: true }).success).toBe(false)
  })
})

describe('published site contract', () => {
  it('requires at least one price per menu item', () => {
    const base = {
      version: 1,
      generatedAt: '2026-11-20T00:00:00.000Z',
      defaultLocale: 'fr',
      supportedLocales: ['fr'],
      restaurant: {
        id: 'primary',
        name: 'Peri Peri Grill',
        locationName: 'Agadir Bay',
        city: 'Agadir',
        tagline: 'Home of fresh flame-grilled chicken.',
        address: 'Office Centre, Agadir',
        phoneDisplay: '+212 609 470 316',
        phoneNormalized: '+212609470316',
        timezone: 'Africa/Casablanca',
        defaultLocale: 'fr',
        links: [],
        openingHours: [],
      },
      menu: {
        categories: [
          {
            id: 'plateaux',
            names: { fr: 'Plateaux' },
            displayNames: {},
            descriptions: {},
            sortOrder: 1,
            items: [
              {
                id: 'test-dish',
                categoryId: 'plateaux',
                names: { fr: 'Plat test' },
                descriptions: {},
                servesLabels: {},
                badges: {},
                sortOrder: 1,
                isAvailable: true,
                portionCount: null,
                image: null,
                variants: [],
              },
            ],
          },
        ],
        featuredItemIds: [],
      },
      contentBlocks: [],
      flavors: [],
      reviews: [],
      gallery: [],
      seo: [],
      publication: {
        version: 1,
        status: 'published',
        snapshotKey: 'site-v1.json',
        publishedAt: '2026-11-20T00:00:00.000Z',
      },
    }
    expect(publishedSiteSchema.safeParse(base).success).toBe(false)
  })
})
