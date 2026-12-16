import { describe, expect, it } from 'vitest'
import { PUBLIC_UI_DICTIONARIES } from '../src/lib/i18n/dictionaries'
import { ADMIN_UI_DICTIONARIES } from '../admin/src/lib/i18n/dictionaries'
import { ADMIN_RUNTIME_UI_STRINGS } from '../admin/src/lib/i18n/ui-strings'
import {
  ADMIN_SERVER_MESSAGES,
  adminAuthCopy,
  resolveAdminUiLocale,
  translateAdminMessage,
} from '../src/lib/admin/server-copy'
import {
  formatMadPrice,
  localizePath,
  parseRouteLocaleParam,
  resolveLocaleFromPath,
  stripLocalePrefix,
} from '../src/lib/i18n'
import { buildRestaurantStructuredData } from '../src/lib/public/restaurant-schema'
import { isPublicRoute, publicUrl } from '../src/lib/public/site-url'
import type { PublicRestaurant } from '../src/lib/public/site-content'
import type { PublicMenuCatalog } from '../src/lib/public/menu-catalog'

function collectLeafEntries(obj: Record<string, unknown>, prefix = ''): Array<[string, unknown]> {
  const entries: Array<[string, unknown]> = []
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      entries.push(...collectLeafEntries(value as Record<string, unknown>, path))
    } else {
      entries.push([path, value])
    }
  }
  return entries
}

describe('Multilingual UI dictionary coverage (100% FR/EN/AR)', () => {
  it('public UI dictionaries have identical non-empty keys across fr, en, and ar', () => {
    const frEntries = collectLeafEntries(PUBLIC_UI_DICTIONARIES.fr as unknown as Record<string, unknown>)
    const enMap = new Map(collectLeafEntries(PUBLIC_UI_DICTIONARIES.en as unknown as Record<string, unknown>))
    const arMap = new Map(collectLeafEntries(PUBLIC_UI_DICTIONARIES.ar as unknown as Record<string, unknown>))

    expect(frEntries.length).toBeGreaterThan(80)
    for (const [key, frValue] of frEntries) {
      if (key === 'locale' || key === 'dir' || key === 'ogLocale') continue
      expect(typeof frValue, `fr.${key} must be string`).toBe('string')
      expect(String(frValue).trim().length, `fr.${key} must be non-empty`).toBeGreaterThan(0)

      const enValue = enMap.get(key)
      expect(typeof enValue, `en.${key} must be string`).toBe('string')
      expect(String(enValue).trim().length, `en.${key} must be non-empty`).toBeGreaterThan(0)

      const arValue = arMap.get(key)
      expect(typeof arValue, `ar.${key} must be string`).toBe('string')
      expect(String(arValue).trim().length, `ar.${key} must be non-empty`).toBeGreaterThan(0)
    }
    expect(PUBLIC_UI_DICTIONARIES.fr.dir).toBe('ltr')
    expect(PUBLIC_UI_DICTIONARIES.en.dir).toBe('ltr')
    expect(PUBLIC_UI_DICTIONARIES.ar.dir).toBe('rtl')
  })

  it('admin UI dictionaries have identical non-empty keys across fr, en, and ar', () => {
    const frEntries = collectLeafEntries(ADMIN_UI_DICTIONARIES.fr as unknown as Record<string, unknown>)
    const enMap = new Map(collectLeafEntries(ADMIN_UI_DICTIONARIES.en as unknown as Record<string, unknown>))
    const arMap = new Map(collectLeafEntries(ADMIN_UI_DICTIONARIES.ar as unknown as Record<string, unknown>))

    expect(frEntries.length).toBeGreaterThan(50)
    for (const [key, frValue] of frEntries) {
      if (key === 'locale' || key === 'dir') continue
      expect(String(frValue).trim().length, `admin fr.${key} must be non-empty`).toBeGreaterThan(0)
      expect(String(enMap.get(key) ?? '').trim().length, `admin en.${key} must be non-empty`).toBeGreaterThan(0)
      expect(String(arMap.get(key) ?? '').trim().length, `admin ar.${key} must be non-empty`).toBeGreaterThan(0)
    }
    expect(ADMIN_UI_DICTIONARIES.ar.dir).toBe('rtl')
  })
})

describe('Runtime admin UI string coverage (FR/EN/AR)', () => {
  it('translates every hardcoded French admin literal in all three interface locales', () => {
    const frKeys = Object.keys(ADMIN_RUNTIME_UI_STRINGS.fr)
    expect(frKeys.length).toBeGreaterThan(300)
    for (const key of frKeys) {
      const en = (ADMIN_RUNTIME_UI_STRINGS.en as Record<string, string>)[key]
      const ar = (ADMIN_RUNTIME_UI_STRINGS.ar as Record<string, string>)[key]
      expect(en?.trim().length, `runtime en.${key}`).toBeGreaterThan(0)
      expect(ar?.trim().length, `runtime ar.${key}`).toBeGreaterThan(0)
    }
  })
})

describe('Localized server-side admin errors', () => {
  it('provides complete FR/EN/AR auth page copy', () => {
    for (const kind of ['config', 'denied', 'request', 'session'] as const) {
      for (const locale of ['fr', 'en', 'ar'] as const) {
        const copy = adminAuthCopy(locale, kind)
        expect(copy.eyebrow.trim().length).toBeGreaterThan(0)
        expect(copy.title.trim().length).toBeGreaterThan(0)
        expect(copy.message.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('translates every known server message into EN and AR', () => {
    for (const [message, values] of Object.entries(ADMIN_SERVER_MESSAGES)) {
      expect(values.fr).toBe(message)
      expect(values.en.trim().length, `server en.${message}`).toBeGreaterThan(0)
      expect(values.ar.trim().length, `server ar.${message}`).toBeGreaterThan(0)
    }
  })

  it('falls back to localized generic copy instead of leaking French details', () => {
    const unknown = 'Publication.conflict: l’état a changé entre-temps.'
    expect(translateAdminMessage('fr', unknown, 'CONFLICT')).toBe(unknown)
    expect(translateAdminMessage('en', unknown, 'CONFLICT')).not.toMatch(/[àâçéèêëîïôöùûœ]/i)
    expect(translateAdminMessage('ar', unknown, 'CONFLICT')).not.toMatch(/[àâçéèêëîïôöùûœ]/i)
  })

  it('resolves the admin interface locale from query, cookie, or default', () => {
    const base = 'https://admin.example.test/'
    expect(resolveAdminUiLocale(new Request(base))).toBe('fr')
    expect(resolveAdminUiLocale(new Request(`${base}?ui_locale=ar`))).toBe('ar')
    expect(resolveAdminUiLocale(new Request(base, { headers: { cookie: 'admin_ui_locale=en' } }))).toBe('en')
  })
})

describe('Localized routing and formatting utilities', () => {
  it('resolves, strips, and localizes public routes cleanly', () => {
    expect(resolveLocaleFromPath('/')).toBe('en')
    expect(resolveLocaleFromPath('/menu')).toBe('en')
    expect(resolveLocaleFromPath('/en')).toBe('en')
    expect(resolveLocaleFromPath('/en/menu')).toBe('en')
    expect(resolveLocaleFromPath('/fr')).toBe('fr')
    expect(resolveLocaleFromPath('/fr/menu')).toBe('fr')
    expect(resolveLocaleFromPath('/ar')).toBe('ar')
    expect(resolveLocaleFromPath('/ar/menu')).toBe('ar')

    expect(parseRouteLocaleParam('en')).toBe('en')
    expect(parseRouteLocaleParam('fr')).toBe('fr')
    expect(parseRouteLocaleParam('ar')).toBe('ar')
    expect(parseRouteLocaleParam('es')).toBeNull()

    expect(stripLocalePrefix('/en/menu')).toBe('/menu')
    expect(stripLocalePrefix('/fr/menu')).toBe('/menu')
    expect(stripLocalePrefix('/ar')).toBe('/')

    expect(localizePath('/menu', 'fr')).toBe('/fr/menu')
    expect(localizePath('/menu', 'en')).toBe('/menu')
    expect(localizePath('/menu', 'ar')).toBe('/ar/menu')
    expect(localizePath('/#story', 'ar')).toBe('/ar#story')
    expect(localizePath('/en/menu', 'fr')).toBe('/fr/menu')

    expect(formatMadPrice(49, 'fr')).toBe('49 DH')
    expect(formatMadPrice(49, 'en')).toBe('49 MAD')
    expect(formatMadPrice(49, 'ar')).toBe('49 درهم')
  })

  it('recognizes all localized public routes in site-url helpers', () => {
    for (const route of ['/', '/menu', '/en', '/en/menu', '/fr', '/fr/menu', '/ar', '/ar/menu']) {
      expect(isPublicRoute(route)).toBe(true)
      expect(publicUrl('https://periperigrill.example', route)).toBe(`https://periperigrill.example${route}`)
    }
    expect(isPublicRoute('/admin')).toBe(false)
  })
})

describe('Multilingual Restaurant JSON-LD', () => {
  const publishedRestaurant: PublicRestaurant = {
    id: 'primary',
    name: 'Peri Peri Grill',
    locationName: 'Agadir Bay',
    city: 'Agadir',
    tagline: 'Home of fresh flame-grilled chicken.',
    address: 'Office Centre, Agadir 80000, Morocco',
    phoneDisplay: '+212 609-470316',
    phoneHref: 'tel:+212609470316',
    timezone: 'Africa/Casablanca',
    links: {
      maps: 'https://maps.google.com/?q=Peri+Peri+Grill',
      googleReviews: 'https://maps.google.com/?q=Peri+Peri+Grill',
      instagram: 'https://instagram.com/africanaperiperigrill',
      facebook: '',
      website: '',
      glovo: 'https://glovoapp.com',
      whatsapp: 'https://wa.me/212609470316',
    },
    openingHours: [],
    hoursVerified: false,
    specialHours: [],
    services: [],
    verifiedFacts: [],
    source: 'published',
  } as unknown as PublicRestaurant

  it('emits localized inLanguage, BreadcrumbList, and Menu URL while keeping stable @id and excluding unverified facts', () => {
    const arMenu = buildRestaurantStructuredData(publishedRestaurant, {
      siteUrl: 'https://periperigrill.example',
      canonicalPath: '/menu',
      locale: 'ar',
      seo: {
        title: 'قائمة الطعام — بيري بيري غريل',
        description: 'قائمة الدجاج المشوي.',
        socialTitle: '',
        socialDescription: '',
        canonicalPath: '/menu',
        robots: 'index, follow',
        isVerified: false,
      },
    }) as { '@graph': Array<Record<string, unknown>> }

    expect(arMenu).not.toBeNull()
    const website = arMenu['@graph'].find((n) => n['@type'] === 'WebSite')
    const webpage = arMenu['@graph'].find((n) => n['@type'] === 'WebPage')
    const restaurant = arMenu['@graph'].find((n) => n['@type'] === 'FastFoodRestaurant')
    const menu = arMenu['@graph'].find((n) => n['@type'] === 'Menu')
    const breadcrumb = arMenu['@graph'].find((n) => n['@type'] === 'BreadcrumbList')

    expect(website?.['@id']).toBe('https://periperigrill.example/#website')
    expect(website?.inLanguage).toBe('ar')
    expect(webpage?.url).toBe('https://periperigrill.example/ar/menu')
    expect(webpage?.inLanguage).toBe('ar')
    expect(restaurant?.['@id']).toBe('https://periperigrill.example/#restaurant')
    expect(restaurant?.aggregateRating).toBeUndefined()
    expect(restaurant?.priceRange).toBeUndefined()
    expect(restaurant?.openingHoursSpecification).toBeUndefined()
    expect(menu?.url).toBe('https://periperigrill.example/ar/menu')
    expect(breadcrumb).toBeDefined()
  })

  it('enriches Menu JSON-LD only from published catalog items with confirmed prices', () => {
    const catalog: PublicMenuCatalog = {
      source: 'published',
      version: 7,
      categories: [{
        id: 'plateaux',
        name: 'Plateaux',
        frenchName: 'Plateaux à partager',
        description: 'Plats à partager.',
        displayOrder: 1,
      }],
      items: [{
        id: 'solo',
        name: 'Solo',
        categoryId: 'plateaux',
        category: 'Plateaux',
        description: 'Poulet grillé, frites et sauce.',
        priceMad: 130,
        variants: [{ name: 'À la carte', priceMad: 130 }],
        image: '/media/solo.webp',
        imageStatus: 'verified',
        isAvailable: true,
      }],
      featuredDishes: [],
    }
    const result = buildRestaurantStructuredData(publishedRestaurant, {
      siteUrl: 'https://periperigrill.example',
      canonicalPath: '/menu',
      locale: 'fr',
      menuCatalog: catalog,
    }) as { '@graph': Array<Record<string, any>> }
    const menu = result['@graph'].find((node) => node['@type'] === 'Menu')
    const section = result['@graph'].find((node) => node['@type'] === 'MenuSection')
    const item = result['@graph'].find((node) => node['@type'] === 'MenuItem')
    expect(menu?.hasMenuSection).toEqual([{ '@id': 'https://periperigrill.example/fr/menu#section-plateaux' }])
    expect(section?.hasMenuItem).toEqual([{ '@id': 'https://periperigrill.example/fr/menu#item-solo' }])
    expect(item?.image).toBe('https://periperigrill.example/media/solo.webp')
    expect(item?.offers?.[0]).toMatchObject({ price: 130, priceCurrency: 'MAD' })
  })
})
