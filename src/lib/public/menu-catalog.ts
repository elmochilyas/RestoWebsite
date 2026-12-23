import { env as workerEnv } from 'cloudflare:workers'
import { dishMedia } from '../../content/media'
import {
  featuredDishes as legacyFeaturedDishes,
  menuCategories as legacyMenuCategories,
  menuItems as legacyMenuItems,
} from '../../content/menu'
import { readCurrentPublishedSite } from '../db/read'
import type { CloudflareEnv } from '../db/types'
import type { MenuCategory, MenuItem, MenuVariant } from '../../types/content'
import { PUBLIC_DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import type { PublishedSite } from '../contracts/schemas'
import { cleanImageAlt, verifiedDishAlt } from './media-alt'

type PublishedCategory = PublishedSite['menu']['categories'][number]
type PublishedItem = PublishedCategory['items'][number]
type PublishedVariant = PublishedItem['variants'][number]
type PublishedMedia = PublishedItem['image']

export interface PublicMenuCatalog {
  source: 'published' | 'legacy'
  version: number | null
  categories: MenuCategory[]
  items: MenuItem[]
  featuredDishes: MenuItem[]
}

const MEDIA_BY_ASSET_ID: Record<string, keyof typeof dishMedia> = {
  'media-dish-chicken-rice': 'chicken-and-rice',
  'media-dish-chicken-wrap': 'the-wrapster',
  'media-dish-peri-peri-wings': 'flamin-wings',
  'media-dish-feast-platter': 'mega-feast',
  'media-gallery-shared-table': 'duo',
}

const VERIFIED_DISH_ALT_TEXT: Record<string, string> = {
  'media-dish-chicken-rice': 'Morceaux de poulet grillé servis sur un lit de riz épicé',
  'media-dish-chicken-wrap': 'Wrap de poulet braisé croustillant avec laitue iceberg et mayonnaise crémeuse',
  'media-dish-peri-peri-wings': 'Ailes de poulet grillées à la flamme, nappées de sauce péri-péri',
  'media-dish-feast-platter': 'Grand plateau de poulet braisé au feu avec frites, riz, pains frais et sauces péri-péri',
}

function localized(
  values: Record<string, string> | undefined,
  locale: LocaleCode,
  fallbackLocale: LocaleCode,
): string {
  if (!values) return ''
  const requested = values[locale]?.trim()
  if (requested) return requested
  // Keep fallback deterministic: an empty French source must never cause a
  // menu label to pick an unrelated Arabic or English value by object order.
  return values[fallbackLocale]?.trim() || ''
}

function minorToMad(value: number): number {
  return Number.isSafeInteger(value) ? value / 100 : 0
}

export function resolveImage(
  media: PublishedMedia,
  locale: LocaleCode = PUBLIC_DEFAULT_LOCALE,
  fallbackLocale: LocaleCode = PUBLIC_DEFAULT_LOCALE,
  fallbackAlt = '',
): Pick<MenuItem, 'image' | 'imageAlt' | 'imageStatus' | 'imageSources' | 'imageWidth' | 'imageHeight'> {
  if (!media) return {}
  const uploaded = media.publicKey.startsWith('/media/') || media.publicKey.startsWith('public/')
  const localKey = MEDIA_BY_ASSET_ID[media.id]
  const local = !uploaded && localKey ? dishMedia[localKey] : undefined
  const sources = media.variants
    .filter((variant) => variant.kind === 'image' && variant.publicKey && variant.width)
    .map((variant) => ({
      src: variant.publicKey.startsWith('public/') ? `/media/${variant.publicKey}` : variant.publicKey,
      width: variant.width!,
      height: variant.height,
      mimeType: variant.mimeType,
    }))
    .sort((a, b) => a.width - b.width)
  const sourceAlt = locale === fallbackLocale
    ? VERIFIED_DISH_ALT_TEXT[media.id] || verifiedDishAlt(media.altText) || media.altText
    : ''
  const localizedAlt = media.altTexts?.[locale]?.trim()
    || (locale === fallbackLocale ? media.altTexts?.[fallbackLocale]?.trim() : '')
  const imageAlt = cleanImageAlt(localizedAlt || sourceAlt || fallbackAlt)
  if (local) {
    return {
      image: local.src,
      imageAlt: imageAlt || local.alt,
      imageStatus: media.verificationStatus === 'verified' ? 'verified' : 'temporary-generated',
      imageSources: local.sources,
    }
  }
  if (uploaded) {
    return {
      image: media.publicKey.startsWith('public/') ? `/media/${media.publicKey}` : media.publicKey,
      imageAlt: imageAlt || '',
      imageStatus: media.verificationStatus === 'verified' ? 'verified' : 'placeholder',
      imageSources: sources.length > 0 ? sources : undefined,
      imageWidth: media.width,
      imageHeight: media.height,
    }
  }
  return {
    image: media.placeholderKey || '/media/placeholder.svg',
    imageAlt: imageAlt || '',
    imageStatus: 'placeholder',
  }
}

function mapVariant(
  variant: PublishedVariant,
  locale: LocaleCode,
  fallbackLocale: LocaleCode,
): MenuVariant & { id: string; isAvailable: boolean } {
  return {
    id: variant.id,
    name: localized(variant.names, locale, fallbackLocale) || 'À la carte',
    priceMad: minorToMad(variant.priceMadMinor),
    isAvailable: variant.isAvailable,
  }
}

function mapItem(
  item: PublishedItem,
  category: PublishedCategory,
  locale: LocaleCode,
  fallbackLocale: LocaleCode,
): MenuItem | null {
  const variants = item.variants
    .filter((variant) => variant.isAvailable)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .map((variant) => mapVariant(variant, locale, fallbackLocale))

  if (!item.isAvailable || variants.length === 0) return null

  const image = resolveImage(
    item.image,
    locale,
    fallbackLocale,
    localized(item.names, locale, fallbackLocale) || localized(item.descriptions, locale, fallbackLocale),
  )
  const portionCount = item.portionCount
  return {
    id: item.id,
    categoryId: item.categoryId,
    category: localized(category.displayNames, locale, fallbackLocale) || localized(category.names, locale, fallbackLocale),
    name: localized(item.names, locale, fallbackLocale),
    description: localized(item.descriptions, locale, fallbackLocale),
    serves: localized(item.servesLabels, locale, fallbackLocale),
    portionCount: portionCount === 1 || portionCount === 2 || portionCount === 3 || portionCount === 4
      ? portionCount
      : undefined,
    priceMad: variants[0]?.priceMad,
    mealPriceMad: variants.length > 1 ? variants[1]!.priceMad : undefined,
    variants,
    badge: localized(item.badges, locale, fallbackLocale),
    ...image,
    isAvailable: true,
    priceNeedsConfirmation: item.variants.some((variant) => variant.priceNeedsConfirmation),
    displayOrder: item.sortOrder,
  }
}

function mapPublishedCatalog(snapshot: PublishedSite, requestedLocale: LocaleCode = PUBLIC_DEFAULT_LOCALE): PublicMenuCatalog {
  const locale = requestedLocale
  const fallbackLocale = snapshot.defaultLocale || 'fr'
  const categories: MenuCategory[] = []
  const items: MenuItem[] = []

  for (const category of snapshot.menu.categories) {
    const categoryName = localized(category.displayNames, locale, fallbackLocale) || localized(category.names, locale, fallbackLocale)
    categories.push({
      id: category.id,
      name: localized(category.names, locale, fallbackLocale),
      frenchName: categoryName,
      description: localized(category.descriptions, locale, fallbackLocale),
      displayOrder: category.sortOrder,
    })
    for (const publishedItem of category.items) {
      const item = mapItem(publishedItem, category, locale, fallbackLocale)
      if (!item) continue
      items.push(item)
    }
  }

  const itemsById = new Map(items.map((item) => [item.id, item]))
  const featuredDishes = snapshot.menu.featuredItemIds
    .map((id) => itemsById.get(id))
    .filter((item): item is MenuItem => Boolean(item))

  categories.sort((a, b) => a.displayOrder - b.displayOrder || a.id.localeCompare(b.id))
  items.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.id.localeCompare(b.id))

  return {
    source: 'published',
    version: snapshot.version,
    categories,
    items,
    featuredDishes,
  }
}

function legacyCatalog(): PublicMenuCatalog {
  return {
    source: 'legacy',
    version: null,
    categories: [...legacyMenuCategories],
    items: [...legacyMenuItems],
    featuredDishes: [...legacyFeaturedDishes],
  }
}

/**
 * Public pages read only the validated immutable snapshot. The local hardcoded
 * catalog is a bootstrap fallback for builds with no published version; it
 * can never contain unpublished admin edits.
 */
export async function getPublicMenuCatalog(locale: LocaleCode = PUBLIC_DEFAULT_LOCALE): Promise<PublicMenuCatalog> {
  try {
    const snapshot = await readCurrentPublishedSite(workerEnv as unknown as CloudflareEnv)
    if (!snapshot || snapshot.version < 1 || snapshot.publication.status !== 'published') {
      return legacyCatalog()
    }
    return mapPublishedCatalog(snapshot, locale)
  } catch {
    return legacyCatalog()
  }
}
