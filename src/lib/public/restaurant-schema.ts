import { DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import { getPublicDictionary, localizePath, stripLocalePrefix } from '../i18n'
import { GOOGLE_REVIEW_SUMMARY } from './reputation'
import type { PublicRestaurant, SeoContent } from './site-content'

export interface RestaurantSchemaOptions {
  siteUrl: string | null
  canonicalPath?: string
  publishedAt?: string | null
  seo?: SeoContent
  locale?: LocaleCode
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

/**
 * Builds one consistent entity graph from the published snapshot only.
 * Generated imagery, unverified coordinates/hours, price ranges and ordering
 * claims are never promoted into structured data. The aggregate rating is
 * included only from the verified Google Business Profile snapshot.
 */
export function buildRestaurantStructuredData(
  restaurant: PublicRestaurant | undefined,
  { siteUrl, canonicalPath, publishedAt, seo, locale = DEFAULT_LOCALE }: RestaurantSchemaOptions,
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
      name: `${restaurant.name} - ${restaurant.locationName}`,
      inLanguage: locale,
    },
    {
      '@type': 'WebPage',
      '@id': `${pageUrl}#webpage`,
      url: pageUrl,
      name: seo?.title ?? `${restaurant.name} - ${restaurant.locationName}`,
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
    name: `${restaurant.name} - ${restaurant.locationName}`,
    url: origin,
    telephone: restaurant.phoneDisplay,
    address: {
      '@type': 'PostalAddress',
      streetAddress: restaurant.address,
      addressLocality: restaurant.city,
      addressCountry: 'MA',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: GOOGLE_REVIEW_SUMMARY.ratingValue,
      reviewCount: GOOGLE_REVIEW_SUMMARY.reviewCount,
    },
    hasMenu: { '@id': `${menuUrl}#menu` },
  }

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
  graph.push({
    '@type': 'Menu',
    '@id': `${menuUrl}#menu`,
    url: menuUrl,
    name: dict.common.menu,
    inLanguage: locale,
  })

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
