import { DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import { RESTAURANT_BRAND_NAME } from '../../content/restaurant'
import { getPublicDictionary, localizePath, stripLocalePrefix } from '../i18n'
import { GOOGLE_REVIEW_SUMMARY } from './reputation'
import type { PublicMenuCatalog } from './menu-catalog'
import type { PublicRestaurant, SeoContent } from './site-content'

export interface RestaurantSchemaOptions {
  siteUrl: string | null
  canonicalPath?: string
  publishedAt?: string | null
  seo?: SeoContent
  locale?: LocaleCode
  menuCatalog?: PublicMenuCatalog
}

const DAY_NAMES = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
] as const

function verifiedFactValue(restaurant: PublicRestaurant, fieldName: string): string | null {
  const fact = restaurant.verifiedFacts?.find((item) => item.fieldName === fieldName)
  return fact?.value?.trim() || null
}

function clock(value: string): string | null {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null
}

function originOf(siteUrl: string | null): string | null {
  if (!siteUrl) return null
  try {
    const url = new URL(siteUrl)
    return url.origin
  } catch {
    return null
  }
}

function publicHttpUrl(value: string | undefined, origin: string): string | null {
  if (!value?.trim()) return null
  try {
    const url = new URL(value, origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.pathname.endsWith('/placeholder.svg')) return null
    return url.toString()
  } catch {
    return null
  }
}

function menuItemImage(item: PublicMenuCatalog['items'][number], origin: string): string | null {
  if (item.imageStatus !== 'verified') return null
  return publicHttpUrl(item.image, origin)
}

function menuItemOffers(
  item: PublicMenuCatalog['items'][number],
  itemUrl: string,
): Record<string, unknown>[] {
  if (item.priceNeedsConfirmation) return []
  const variants = item.variants?.length
    ? item.variants
    : typeof item.priceMad === 'number'
      ? [{ name: 'À la carte', priceMad: item.priceMad }]
      : []
  return variants
    .filter((variant) => Number.isFinite(variant.priceMad) && variant.priceMad >= 0)
    .map((variant, index) => ({
      '@type': 'Offer',
      '@id': `${itemUrl}#offer-${index + 1}`,
      name: variant.name || item.name,
      price: variant.priceMad,
      priceCurrency: 'MAD',
      availability: 'https://schema.org/InStock',
      url: itemUrl,
    }))
}

/**
 * Builds one consistent entity graph from the published snapshot only.
 * Generated imagery, unverified coordinates/hours, price ranges and ordering
 * claims are never promoted into structured data. The aggregate rating is
 * included only from the verified Google Business Profile snapshot.
 */
export function buildRestaurantStructuredData(
  restaurant: PublicRestaurant | undefined,
  {
    siteUrl,
    canonicalPath,
    publishedAt,
    seo,
    locale = DEFAULT_LOCALE,
    menuCatalog,
  }: RestaurantSchemaOptions,
): Record<string, unknown> | null {
  if (!restaurant || restaurant.source !== 'published') return null
  const origin = originOf(siteUrl)
  if (!origin) return null

  const dict = getPublicDictionary(locale)
  const basePath = stripLocalePrefix(canonicalPath ?? '/') === '/menu' ? '/menu' : '/'
  const localizedPath = localizePath(basePath, locale)
  const homeUrl = `${origin}${localizePath('/', locale)}`
  const menuUrl = `${origin}${localizePath('/menu', locale)}`
  const pageUrl = `${origin}${localizedPath}`
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      url: origin,
      name: RESTAURANT_BRAND_NAME,
      inLanguage: locale,
    },
    {
      '@type': 'WebPage',
      '@id': `${pageUrl}#webpage`,
      url: pageUrl,
      name: seo?.title ?? RESTAURANT_BRAND_NAME,
      description: seo?.description ?? '',
      isPartOf: { '@id': `${origin}/#website` },
      about: { '@id': `${origin}/#restaurant` },
      inLanguage: locale,
      ...(publishedAt ? { dateModified: publishedAt } : {}),
    },
  ]

  const restaurantNode: Record<string, unknown> = {
    '@type': 'FastFoodRestaurant',
    '@id': `${origin}/#restaurant`,
    name: RESTAURANT_BRAND_NAME,
    url: origin,
    telephone: restaurant.phoneDisplay,
    address: {
      '@type': 'PostalAddress',
      streetAddress: restaurant.address,
      addressLocality: restaurant.city,
      addressCountry: 'MA',
    },
    servesCuisine: ['Peri-peri chicken', 'Grilled chicken', 'Burgers', 'Wraps'],
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: GOOGLE_REVIEW_SUMMARY.ratingValue,
      reviewCount: GOOGLE_REVIEW_SUMMARY.reviewCount,
    },
    hasMenu: { '@id': `${menuUrl}#menu` },
  }

  const sameAs = [restaurant.links?.instagram, restaurant.links?.facebook]
    .map((link) => publicHttpUrl(link, origin))
    .filter((link): link is string => Boolean(link))
  if (sameAs.length > 0) restaurantNode.sameAs = sameAs

  const geoValue = verifiedFactValue(restaurant, 'geo')
  if (geoValue) {
    const match = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(geoValue)
    if (match) {
      restaurantNode.geo = {
        '@type': 'GeoCoordinates',
        latitude: Number(match[1]),
        longitude: Number(match[2]),
      }
    }
  }

  if (restaurant.hoursVerified && restaurant.openingHours.length > 0) {
    const specifications: Record<string, unknown>[] = []
    for (const day of DAY_NAMES) {
      const hours = restaurant.openingHours.find((entry) => entry.day === day)
      if (!hours || hours.open === 'Fermé') continue
      const opens = clock(hours.open)
      const closes = clock(hours.close)
      if (!opens || !closes) continue
      specifications.push({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: `https://schema.org/${day[0]!.toUpperCase()}${day.slice(1)}`,
        opens,
        closes,
      })
    }
    if (specifications.length > 0) {
      restaurantNode.openingHoursSpecification = specifications
    }
  }

  graph.push(restaurantNode)
  const menuNode: Record<string, unknown> = {
    '@type': 'Menu',
    '@id': `${menuUrl}#menu`,
    url: menuUrl,
    name: dict.common.menu,
    inLanguage: locale,
  }

  // Only the published catalog may enrich JSON-LD. Legacy bootstrap data and
  // draft content remain intentionally excluded from machine-readable offers.
  if (menuCatalog?.source === 'published') {
    const sections: Record<string, unknown>[] = []
    const itemNodes: Record<string, unknown>[] = []
    for (const category of menuCatalog.categories) {
      const categoryItems = menuCatalog.items.filter(
        (item) => item.categoryId === category.id && item.isAvailable !== false,
      )
      if (categoryItems.length === 0) continue

      const sectionId = `${menuUrl}#section-${encodeURIComponent(category.id)}`
      const itemRefs: Record<string, string>[] = []
      for (const item of categoryItems) {
        const itemUrl = `${menuUrl}#item-${encodeURIComponent(item.id)}`
        const image = menuItemImage(item, origin)
        const offers = menuItemOffers(item, itemUrl)
        const itemNode: Record<string, unknown> = {
          '@type': 'MenuItem',
          '@id': itemUrl,
          name: item.name,
          ...(item.description ? { description: item.description } : {}),
          ...(image ? { image } : {}),
          ...(offers.length > 0 ? { offers } : {}),
        }
        itemNodes.push(itemNode)
        itemRefs.push({ '@id': itemUrl })
      }
      sections.push({
        '@type': 'MenuSection',
        '@id': sectionId,
        name: category.name,
        ...(category.description ? { description: category.description } : {}),
        hasMenuItem: itemRefs,
      })
    }
    if (sections.length > 0) menuNode.hasMenuSection = sections.map((section) => ({ '@id': section['@id'] }))
    graph.push(...itemNodes, ...sections)
  }
  graph.push(menuNode)

  if (basePath === '/menu') {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${pageUrl}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: dict.common.home, item: homeUrl },
        { '@type': 'ListItem', position: 2, name: dict.common.menu, item: pageUrl },
      ],
    })
  }

  return { '@context': 'https://schema.org', '@graph': graph }
}

export function serializeRestaurantStructuredData(
  restaurant: PublicRestaurant | undefined,
  options: RestaurantSchemaOptions,
): string {
  const schema = buildRestaurantStructuredData(restaurant, options)
  return schema ? JSON.stringify(schema).replace(/</g, '\\u003c') : ''
}
