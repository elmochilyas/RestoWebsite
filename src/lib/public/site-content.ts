import { env as workerEnv } from 'cloudflare:workers'
import {
  flavorItems as legacyFlavorItems,
  flavorShowcaseSection as legacyFlavorSection,
  galleryPhotos as legacyGalleryPhotos,
  galleryReels as legacyGalleryReels,
  gallerySection as legacyGallerySection,
  restaurant as legacyRestaurant,
  reviewsSection as legacyReviewsSection,
  storyContent as legacyStory,
} from '../../content'
import {
  atmosphereFlames,
  galleryMedia,
  heroMedia,
} from '../../content/media'
import { RESTAURANT_BRAND_NAME } from '../../content/restaurant'
import { verifiedDishAlt } from './media-alt'
import { localImageSources } from './image-attributes'
import type {
  FlavorId,
  FlavorItem,
  GalleryReel,
  Review,
} from '../../types/content'
import { DEFAULT_LOCALE, type LocaleCode } from '../contracts/locales'
import type { PublishedSite } from '../contracts/schemas'
import { readCurrentPublishedSite } from '../db/read'
import type { CloudflareEnv } from '../db/types'

export type { FlavorId, FlavorItem, GalleryReel, Review } from '../../types/content'

export interface PublicImageSource {
  src: string
  width: number
  height: number | null
  mimeType: string
}

export interface PublicImage {
  src: string
  alt: string
  status: 'unverified' | 'generated-placeholder' | 'verified'
  sources?: PublicImageSource[]
  provenance?: string
  width?: number | null
  height?: number | null
  videoSrc?: string
  poster?: string
  durationMs?: number | null
}

export interface TitleLine {
  text: string
  accent?: boolean
}

export interface SectionHeading {
  eyebrow: string
  titleLines: TitleLine[]
}

export interface CallToAction {
  label: string
  href: string
}

export interface HeroContent {
  eyebrow: string
  titleLines: TitleLine[]
  description: string
  primaryCta: CallToAction
  secondaryCta: CallToAction | null
  image: PublicImage | null
}

export interface AnnouncementContent {
  enabled: boolean
  title: string
  message: string
  tone: 'info' | 'warning' | 'success'
}

export interface StoryContent extends SectionHeading {
  image?: PublicImage | null
  intro: string
  beats: Array<{ id: string; title: string; body: string }>
  statement: string
}

export interface FooterContent {
  tagline: string
  description: string
  contactDescription: string
  copyright: string
}

export interface SeoContent {
  title: string
  description: string
  socialTitle: string
  socialDescription: string
  canonicalPath: string
  robots: string
  isVerified: boolean
  socialImage?: PublicImage | null
}

/**
 * Normalizes legacy brand spellings without changing location phrases that
 * are intentionally part of the surrounding sentence. In particular, a
 * stored `Peri Peri Grill in/à Agadir Bay` must not become
 * `Peri Peri Grill - Agadir Bay in/à Agadir Bay`.
 */
export function normalizePublicBrand(value: string): string {
  const canonicalized = value.replace(
    /Peri\s+Peri\s+Grill(?:\s*[-—·]\s*|\s+)Agadir\s+Bay/gi,
    RESTAURANT_BRAND_NAME,
  )

  return canonicalized.replace(
    /Africcana(?:\s+Peri(?:-?Peri|\s+Peri))?\s+Grill|Peri\s+Peri\s+Grill/gi,
    (match, offset: number, whole: string) => {
      if (/^Africcana/i.test(match)) return RESTAURANT_BRAND_NAME

      const following = whole.slice(offset + match.length).trimStart()
      if (/^[-—·]\s*Agadir\s+Bay(?:\s|$|[—:,.])/i.test(following)) return match
      if (/^Agadir\s+Bay(?:\s|$|[—:,.])/i.test(following)) {
        return RESTAURANT_BRAND_NAME
      }
      if (/^(?:in|à|at|في)(?:\s|$)/i.test(following) || /^['’]s(?:\s|$)/i.test(following)) return match
      return RESTAURANT_BRAND_NAME
    },
  )
}

export interface RestaurantLinkMap {
  maps: string
  googleReviews: string
  instagram: string
  facebook: string
  website: string
  glovo: string
  whatsapp: string
}

export interface OpeningHour {
  day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'
  open: string
  close: string
  closesNextDay: boolean
}

export interface SpecialHour {
  date: string
  opens: string
  closes: string
  closesNextDay: boolean
  isClosed: boolean
  reason: string
}

export interface PublicRestaurant {
  name: string
  locationName: string
  city: string
  tagline: string
  address: string
  phoneDisplay: string
  phoneHref: string
  timezone: string
  links: RestaurantLinkMap
  openingHours: OpeningHour[]
  hoursVerified: boolean
  specialHours: SpecialHour[]
  services: Array<{ id: string; label: string }>
  verifiedFacts: Array<{ fieldName: string; value: string; source: string; verifiedAt: string }>
  source: 'published' | 'legacy'
}

export interface PublicGalleryPhoto {
  id: string
  image: string
  alt: string
  caption: string
  label: string
  objectPosition: string
  zoom: number
  sources?: PublicImageSource[]
  width?: number | null
  height?: number | null
}

export interface PublicSiteContent {
  source: 'published' | 'legacy'
  version: number | null
  publishedAt: string | null
  locale: LocaleCode
  supportedLocales: LocaleCode[]
  seo: {
    home: SeoContent
    menu: SeoContent
  }
  announcement: AnnouncementContent
  hero: HeroContent
  flavors: FlavorItem[]
  sections: {
    flavors: SectionHeading
    story: SectionHeading
    gallery: SectionHeading
    reviews: SectionHeading
    visit: SectionHeading
    menuHeading: SectionHeading
  }
  story: StoryContent
  reviews: Review[]
  galleryReels: GalleryReel[]
  galleryPhotos: PublicGalleryPhoto[]
  restaurant: PublicRestaurant
  footer: FooterContent
}

type PublishedBlock = PublishedSite['contentBlocks'][number]
interface PublishedMedia {
  id: string
  kind: 'image' | 'video'
  publicKey: string
  placeholderKey: string
  altText: string
  altTexts?: Record<string, string>
  verificationStatus: 'unverified' | 'generated-placeholder' | 'verified'
  width?: number | null
  height?: number | null
  durationMs?: number | null
  mimeType?: string
  byteSize?: number
  provenance?: string
  cropPreset?: string
  variants?: readonly {
    role: string
    publicKey: string
    mimeType: string
    kind: string
    width: number | null
    height: number | null
    byteSize: number
    sha256: string
  }[]
  posterKey?: string | null
}

const LOCALE = 'fr'
const DAY_NAMES: OpeningHour['day'][] = [
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]

const LOCAL_MEDIA: Record<string, { src: string; alt: string; sources?: PublicImageSource[]; width?: number | null; height?: number | null }> = {
  'media-hero-grilled-chicken': { src: heroMedia.src, alt: heroMedia.alt, sources: heroMedia.sources, width: heroMedia.width, height: heroMedia.height },
  'media-atmosphere-flames': { src: atmosphereFlames.src, alt: atmosphereFlames.alt, sources: atmosphereFlames.sources },
  'media-gallery-grill-flames-chicken': { src: galleryMedia.grillFlamesChicken.src, alt: galleryMedia.grillFlamesChicken.alt, sources: galleryMedia.grillFlamesChicken.sources },
  'media-gallery-chef-grilling-chicken': { src: galleryMedia.chefGrillingChicken.src, alt: galleryMedia.chefGrillingChicken.alt, sources: galleryMedia.chefGrillingChicken.sources },
  'media-gallery-charred-chicken-closeup': { src: galleryMedia.charredChickenCloseup.src, alt: galleryMedia.charredChickenCloseup.alt, sources: galleryMedia.charredChickenCloseup.sources },
  'media-gallery-shared-table': { src: galleryMedia.sharedTable.src, alt: galleryMedia.sharedTable.alt, sources: galleryMedia.sharedTable.sources },
  'media-gallery-peri-peri-sauces': { src: galleryMedia.periPeriSauces.src, alt: galleryMedia.periPeriSauces.alt, sources: galleryMedia.periPeriSauces.sources },
  'media-gallery-restaurant-atmosphere': { src: galleryMedia.restaurantAtmosphere.src, alt: galleryMedia.restaurantAtmosphere.alt, sources: galleryMedia.restaurantAtmosphere.sources },
  'media-flavor-very-spicy': { src: '/flavors/very-spicy.png', alt: 'Piment très piquant aux flammes ardentes', sources: localImageSources('flavor-very-spicy', [320]) },
  'media-flavor-medium-spicy': { src: '/flavors/medium-spicy.png', alt: 'Piment moyennement épicé et flammes douces', sources: localImageSources('flavor-medium-spicy', [320]) },
  'media-flavor-mango': { src: '/flavors/mango.png', alt: 'Mangue tropicale mûre et dés de mangue juteux', sources: localImageSources('flavor-mango', [320]) },
  'media-flavor-barbecue': { src: '/flavors/barbecue.png', alt: 'Poulet grillé à la sauce barbecue fumée', sources: localImageSources('flavor-barbecue', [320]) },
  'media-flavor-lemon-lime': { src: '/flavors/lemon-lime.png', alt: 'Citrons jaunes et verts frais avec éclats de jus', sources: localImageSources('flavor-lemon-lime', [320]) },
}

const DEFAULT_SEO_BY_LOCALE: Record<LocaleCode, Record<'home' | 'menu', SeoContent>> = {
  fr: {
    home: {
      title: 'Peri Peri Grill — Restaurant Agadir Bay | Poulet grillé',
      description:
        'Peri Peri Grill - Agadir Bay : poulet grillé à la flamme, saveurs péri-péri, plateaux, burgers et wraps à Agadir Bay. Découvrez la carte et nos horaires.',
      socialTitle: 'Peri Peri Grill — Restaurant Agadir Bay',
      socialDescription:
        'Poulet grillé à la flamme et saveurs péri-péri à Agadir Bay. Découvrez la carte du restaurant.',
      canonicalPath: '/',
      robots: 'index, follow',
      isVerified: false,
    },
    menu: {
      title: 'Carte | Peri Peri Grill - Agadir Bay',
      description:
        'Découvrez la carte complète de Peri Peri Grill - Agadir Bay : plateaux à partager, poulet braisé à la flamme, burgers, wraps, tacos, ailes et boissons.',
      socialTitle: 'La carte — Peri Peri Grill - Agadir Bay',
      socialDescription:
        'Plateaux, burgers, wraps, tacos et spécialités péri-péri de Peri Peri Grill - Agadir Bay.',
      canonicalPath: '/menu',
      robots: 'index, follow',
      isVerified: false,
    },
  },
  en: {
    home: {
      title: 'Peri Peri Grill - Agadir Bay | Restaurant & Flame Grill',
      description:
        'Peri Peri Grill - Agadir Bay: flame-grilled peri-peri chicken, sharing platters, burgers, wraps and wings in Agadir Bay. View our menu and opening hours.',
      socialTitle: 'Peri Peri Grill - Agadir Bay',
      socialDescription:
        'Flame-grilled peri-peri chicken and bold flavors in Agadir Bay. Explore our menu and visit us.',
      canonicalPath: '/',
      robots: 'index, follow',
      isVerified: false,
    },
    menu: {
      title: 'Menu | Peri Peri Grill - Agadir Bay',
      description:
        'Explore the full menu at Peri Peri Grill - Agadir Bay: sharing platters, flame-grilled chicken, burgers, wraps, tacos, wings and drinks with MAD prices.',
      socialTitle: 'Our Menu — Peri Peri Grill - Agadir Bay',
      socialDescription:
        'Sharing platters, flame-grilled chicken, burgers, wraps, tacos and peri-peri specialties in Agadir Bay.',
      canonicalPath: '/menu',
      robots: 'index, follow',
      isVerified: false,
    },
  },
  ar: {
    home: {
      title: 'بيري بيري غريل — مطعم أكادير باي | خليج أكادير',
      description:
        'بيري بيري غريل في أكادير باي (خليج أكادير): دجاج مشوي على اللهب، صلصات بيري بيري، أطباق مشاركة، برغر وراب. اكتشف قائمتنا وساعات العمل.',
      socialTitle: 'بيري بيري غريل — مطعم أكادير باي',
      socialDescription:
        'دجاج مشوي على اللهب ونكهات بيري بيري في أكادير باي، خليج أكادير. اكتشف قائمة المطعم.',
      canonicalPath: '/',
      robots: 'index, follow',
      isVerified: false,
    },
    menu: {
      title: 'قائمة الطعام | بيري بيري غريل أكادير باي',
      description:
        'اكتشف القائمة الكاملة لمطعم بيري بيري غريل في أكادير باي (خليج أكادير): أطباق مشاركة، دجاج مشوي على اللهب، برغر، راب، تاكوس ومشروبات.',
      socialTitle: 'قائمة الطعام — بيري بيري غريل أكادير باي',
      socialDescription:
        'أطباق للمشاركة، دجاج مشوي، برغر، راب وتاكوس في أكادير باي، خليج أكادير.',
      canonicalPath: '/menu',
      robots: 'index, follow',
      isVerified: false,
    },
  },
}

const DEFAULT_SEO = DEFAULT_SEO_BY_LOCALE.en

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function titleLines(value: unknown, fallback: TitleLine[] = []): TitleLine[] {
  if (Array.isArray(value)) {
    const lines = value
      .map((item): TitleLine | null => {
        if (typeof item === 'string') return { text: item }
        const row = record(item)
        return typeof row.text === 'string' && row.text.trim() ? {
          text: row.text,
          accent: row.accent === true,
        } : null
      })
      .filter((line): line is TitleLine => line !== null)
    if (lines.length > 0) return lines
  }
  return fallback
}

function localized(values: Record<string, string>, locale = LOCALE): string {
  const requested = values[locale]?.trim()
  if (requested) return requested
  // Never fall through to an arbitrary locale. Published snapshots are
  // serialized with a stable key order, so Object.values() could otherwise
  // make a French page display Arabic when its French field is empty.
  return values[DEFAULT_LOCALE]?.trim() || ''
}

function imageFor(media: PublishedMedia | null, locale: LocaleCode = DEFAULT_LOCALE): PublicImage | null {
  if (!media) return null
  const local = LOCAL_MEDIA[media.id]
  const src = media.publicKey || local?.src || media.placeholderKey || '/media/placeholder.svg'
  const sources = (media.variants ?? [])
    .filter((variant) => (variant.kind === 'image' || (media.kind === 'video' && variant.kind === 'poster')) && variant.publicKey && variant.width)
    .map((variant) => ({
      src: variant.publicKey,
      width: variant.width!,
      height: variant.height,
      mimeType: variant.mimeType,
    }))
    .sort((a, b) => a.width - b.width)
  const videoVariant = (media.variants ?? []).find(
    (variant) => variant.kind === 'video' && variant.publicKey,
  )
  const localizedAlt = media.altTexts?.[locale]?.trim()
  const verifiedAlt = verifiedDishAlt(media.altText)
  return {
    src,
    alt: localizedAlt || verifiedAlt || media.altText || local?.alt || '',
    status: media.verificationStatus,
    sources: sources.length > 0 ? sources : local?.sources,
    provenance: media.provenance,
    width: media.width ?? local?.width ?? null,
    height: media.height ?? local?.height ?? null,
    durationMs: media.durationMs ?? null,
    videoSrc: media.kind === 'video' ? videoVariant?.publicKey ?? media.publicKey : undefined,
    poster: media.posterKey ?? undefined,
  }
}

function imageForAssetId(assetId: string | null, fallbackAlt = ''): PublicImage | null {
  if (!assetId) return null
  const local = LOCAL_MEDIA[assetId]
  return {
    src: local?.src || '/media/placeholder.svg',
    alt: local?.alt || fallbackAlt,
    status: 'generated-placeholder',
    sources: local?.sources,
    width: local?.width ?? null,
    height: local?.height ?? null,
  }
}

function minutesToClock(value: number | null): string {
  if (value === null || value < 0 || value > 1439) return ''
  const hours = Math.floor(value / 60)
  const minutes = value % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function linkMap(
  snapshot: PublishedSite | null,
): RestaurantLinkMap {
  const fallback: RestaurantLinkMap = {
    maps: legacyRestaurant.links.maps,
    googleReviews: legacyRestaurant.links.googleReviews,
    instagram: legacyRestaurant.links.instagram,
    facebook: '',
    website: legacyRestaurant.links.website,
    glovo: legacyRestaurant.links.glovo,
    whatsapp: legacyRestaurant.links.whatsapp,
  }
  if (!snapshot) return fallback
  const keyByKind: Record<string, keyof RestaurantLinkMap> = {
    maps: 'maps',
    google_reviews: 'googleReviews',
    instagram: 'instagram',
    facebook: 'facebook',
    website: 'website',
    glovo: 'glovo',
    whatsapp: 'whatsapp',
  }
  const result = { ...fallback }
  for (const link of snapshot.restaurant.links) {
    const key = keyByKind[link.kind]
    if (key) result[key] = key === 'instagram' ? legacyRestaurant.links.instagram : link.url
  }
  return result
}

function mapOpeningHours(snapshot: PublishedSite | null, locale: LocaleCode = DEFAULT_LOCALE): Pick<
  PublicRestaurant,
  'openingHours' | 'hoursVerified' | 'specialHours'
> {
  if (!snapshot) {
    return { openingHours: [], hoursVerified: false, specialHours: [] }
  }

  const closedLabel: Record<LocaleCode, string> = { fr: 'Fermé', en: 'Closed', ar: 'مغلق' }
  const openingHours: OpeningHour[] = []
  for (let dayIndex = 0; dayIndex < DAY_NAMES.length; dayIndex += 1) {
    const periods = snapshot.restaurant.openingHours
      .filter((period) => period.dayOfWeek === dayIndex)
      .sort((a, b) => a.periodIndex - b.periodIndex)
    const period = periods[0]
    if (!period) continue
    openingHours.push({
      day: DAY_NAMES[dayIndex]!,
      open: period.isClosed ? closedLabel[locale] : minutesToClock(period.opensMinute),
      close: period.isClosed ? '' : minutesToClock(period.closesMinute),
      closesNextDay: !period.isClosed && period.closesNextDay,
    })
  }

  const expectedIds = snapshot.restaurant.openingHours.map((period) => period.id)
  const hoursVerified =
    openingHours.length === 7 &&
    snapshot.restaurant.openingHours.length > 0 &&
    snapshot.restaurant.openingHours.every(
      (period) => period.isVerified && !period.needsRechecking,
    ) &&
    new Set(expectedIds).size === expectedIds.length

  const specialHours: SpecialHour[] = snapshot.restaurant.specialHours
    .filter((hour) => hour.isVerified && !hour.needsRechecking)
    .map((hour) => ({
      date: hour.date,
      opens: hour.isClosed ? closedLabel[locale] : minutesToClock(hour.opensMinute),
      closes: hour.isClosed ? '' : minutesToClock(hour.closesMinute),
      closesNextDay: !hour.isClosed && hour.closesNextDay,
      isClosed: hour.isClosed,
      reason: hour.reason,
    }))

  return { openingHours, hoursVerified, specialHours }
}

const SERVICE_LABELS: Record<LocaleCode, Record<string, string>> = {
  fr: {
    'service-dine-in': 'Sur place',
    'service-takeaway': 'À emporter',
    'dine-in': 'Sur place',
    takeaway: 'À emporter',
    delivery: 'Livraison',
  },
  en: {
    'service-dine-in': 'Dine-in',
    'service-takeaway': 'Takeaway',
    'dine-in': 'Dine-in',
    takeaway: 'Takeaway',
    delivery: 'Delivery',
  },
  ar: {
    'service-dine-in': 'تناول في المطعم',
    'service-takeaway': 'طلب خارجي',
    'dine-in': 'تناول في المطعم',
    takeaway: 'طلب خارجي',
    delivery: 'توصيل',
  },
}

function fallbackServices(locale: LocaleCode): Array<{ id: string; label: string }> {
  const labels = SERVICE_LABELS[locale]
  return [
    { id: 'service-dine-in', label: labels['service-dine-in']! },
    { id: 'service-takeaway', label: labels['service-takeaway']! },
  ]
}

export function mapRestaurant(snapshot: PublishedSite | null, locale: LocaleCode = DEFAULT_LOCALE): PublicRestaurant {
  const hours = mapOpeningHours(snapshot, locale)
  const source = snapshot ? 'published' : 'legacy'
  if (!snapshot) {
    return {
      name: RESTAURANT_BRAND_NAME,
      locationName: legacyRestaurant.locationName,
      city: 'Agadir',
      tagline: legacyRestaurant.tagline,
      address: legacyRestaurant.address,
      phoneDisplay: legacyRestaurant.phoneDisplay,
      phoneHref: legacyRestaurant.phoneHref,
      timezone: 'Africa/Casablanca',
      links: linkMap(null),
      ...hours,
      services: fallbackServices(locale),
      verifiedFacts: [],
      source,
    }
  }

  const phoneNormalized = snapshot.restaurant.phoneNormalized.replace(/[^\d+]/g, '')
  const restaurantBlock = snapshot.contentBlocks.find(
    (block) => block.pageId === 'home' && block.blockKey === 'restaurant' && block.locale === locale,
  )
  const localizedServices = Array.isArray(restaurantBlock?.data.services)
    ? restaurantBlock.data.services.filter(
        (service): service is { id: string; label: string } =>
          Boolean(service && typeof service === 'object' && typeof (service as { id?: unknown }).id === 'string' && typeof (service as { label?: unknown }).label === 'string'),
      )
    : []
  const services = (localizedServices.length > 0 ? localizedServices : snapshot.restaurant.services)
    .filter((service) => service.label.trim())
    .map((service) => ({
      id: service.id,
      label: service.label || SERVICE_LABELS[locale][service.id] || service.label,
    }))

  return {
    name: RESTAURANT_BRAND_NAME,
    locationName: snapshot.restaurant.locationName,
    city: snapshot.restaurant.city,
    tagline: snapshot.restaurant.tagline,
    address: snapshot.restaurant.address,
    phoneDisplay: snapshot.restaurant.phoneDisplay,
    phoneHref: `tel:${phoneNormalized}`,
    timezone: snapshot.restaurant.timezone,
    links: linkMap(snapshot),
    ...hours,
    services: services.length > 0 ? services : fallbackServices(locale),
    verifiedFacts: snapshot.restaurant.verifiedFacts,
    source,
  }
}

function blockFor(
  blocks: PublishedBlock[],
  key: string,
  pageId: 'home' | 'menu' = 'home',
): PublishedBlock | undefined {
  return blocks.find((block) => block.blockKey === key && block.pageId === pageId)
}

function sectionHeading(
  blocks: PublishedBlock[],
  key: string,
  fallback: SectionHeading,
  pageId: 'home' | 'menu' = 'home',
): SectionHeading {
  const block = blockFor(blocks, key, pageId)
  if (!block) return fallback
  const data = record(block.data)
  return {
    eyebrow: text(data.eyebrow, fallback.eyebrow),
    titleLines: titleLines(data.titleLines ?? data.title, fallback.titleLines),
  }
}

const HERO_FALLBACKS: Record<LocaleCode, Omit<HeroContent, 'eyebrow' | 'image' | 'secondaryCta'> & { secondaryLabel: string }> = {
  fr: {
    titleLines: [
      { text: 'FRAIS.' },
      { text: 'BRAISÉ AU FEU.', accent: true },
      { text: 'PLEIN DE FEU.' },
    ],
    description:
      'Poulet frais mariné 24h aux épices secrètes péri-péri, braisé à la flamme vive sur charbon de bois. Choisissez votre sauce et savourez la vraie grillade au cœur d’Agadir Bay.',
    primaryCta: { label: 'Voir le menu', href: '/menu' },
    secondaryLabel: 'Commander sur Glovo',
  },
  en: {
    titleLines: [
      { text: 'FRESH.' },
      { text: 'FLAME-GRILLED.', accent: true },
      { text: 'FULL OF FIRE.' },
    ],
    description:
      'Fresh chicken marinated for 24 hours in our secret peri-peri spices, flame-grilled over live charcoal. Choose your sauce and savor authentic grilling in the heart of Agadir Bay.',
    primaryCta: { label: 'View the menu', href: '/menu' },
    secondaryLabel: 'Order on Glovo',
  },
  ar: {
    titleLines: [
      { text: 'طازج.' },
      { text: 'مشوي على اللهب.', accent: true },
      { text: 'غني بالنكهة.' },
    ],
    description:
      'دجاج طازج متبل لمدة 24 ساعة بتوابل بيري بيري السرية، ومشوي على الفحم الحي. اختر صلصتك المفضلة واستمتع بمذاق الشواء الأصيل في قلب خليج أكادير.',
    primaryCta: { label: 'عرض القائمة', href: '/menu' },
    secondaryLabel: 'اطلب عبر Glovo',
  },
}

function mapHero(
  blocks: PublishedBlock[],
  restaurant: PublicRestaurant,
  fallbackMedia: PublicImage,
  resolveImage: (assetId: string | null) => PublicImage | null = () => fallbackMedia,
  locale: LocaleCode = DEFAULT_LOCALE,
): HeroContent {
  const localizedFallback = HERO_FALLBACKS[locale] ?? HERO_FALLBACKS.en
  const fallback: HeroContent = {
    eyebrow: restaurant.name,
    titleLines: localizedFallback.titleLines,
    description: localizedFallback.description,
    primaryCta: localizedFallback.primaryCta,
    secondaryCta: { label: localizedFallback.secondaryLabel, href: restaurant.links.glovo },
    image: fallbackMedia,
  }
  const block = blockFor(blocks, 'hero')
  if (!block) return fallback
  const data = record(block.data)
  const primary = record(data.primaryCta)
  const secondary = data.secondaryCta === null || data.secondaryCta === undefined
    ? null
    : record(data.secondaryCta)
  return {
    eyebrow: restaurant.name,
    titleLines: titleLines(data.titleLines, fallback.titleLines),
    description: text(data.description, fallback.description),
    primaryCta: {
      label: text(primary.label, fallback.primaryCta.label),
      href: text(primary.href, fallback.primaryCta.href),
    },
    secondaryCta: secondary
      ? {
          label: text(secondary.label, fallback.secondaryCta?.label ?? ''),
          href: text(secondary.href, fallback.secondaryCta?.href ?? ''),
        }
      : null,
    image: resolveImage(typeof data.imageAssetId === 'string' ? data.imageAssetId : null) ?? null,
  }
}

function mapStory(blocks: PublishedBlock[], image: PublicImage | null = null): StoryContent {
  const fallback: StoryContent = {
    eyebrow: legacyStory.eyebrow,
    titleLines: legacyStory.titleLines.map((line) => ({ ...line })),
    intro: 'Des racines africaines à votre table, à Agadir Bay. Une histoire de feu, de saveurs et de moments à partager.',
    beats: legacyStory.beats.map((beat) => ({ ...beat })),
    statement: legacyStory.statement,
  }
  const block = blockFor(blocks, 'story')
  if (!block) return fallback
  const data = record(block.data)
  const beats = Array.isArray(data.beats)
    ? data.beats
        .map((item) => {
          const beat = record(item)
          if (typeof beat.title !== 'string' || typeof beat.body !== 'string') return null
          return { id: text(beat.id, 'beat'), title: beat.title, body: beat.body }
        })
        .filter((beat): beat is StoryContent['beats'][number] => beat !== null)
    : []
  return {
    eyebrow: text(data.eyebrow, fallback.eyebrow),
    titleLines: titleLines(data.titleLines, fallback.titleLines),
    image,
    intro: text(data.intro, fallback.intro),
    beats: beats.length > 0 ? beats : fallback.beats,
    statement: text(data.statement, fallback.statement),
  }
}

function mapFlavors(snapshot: PublishedSite | null, locale: LocaleCode = DEFAULT_LOCALE): FlavorItem[] {
  if (!snapshot || snapshot.flavors.length === 0) return [...legacyFlavorItems]
  return snapshot.flavors
    .map((flavor) => {
      const theme = record(flavor.theme)
      const image = imageFor(flavor.image, locale)
      const legacy = legacyFlavorItems.find((item) => item.id === flavor.id)
      const translatedAlt = localized(flavor.imageAlts, locale)
      return {
        id: flavor.id as FlavorId,
        name: localized(flavor.names, locale) || legacy?.name || '',
        tagline: localized(flavor.taglines, locale) || legacy?.tagline || '',
        theme: { ...(legacy?.theme ?? {}), ...theme } as FlavorItem['theme'],
        image: image?.src || legacy?.image || '/flavors/very-spicy.png',
        imageAlt: translatedAlt || image?.alt || legacy?.imageAlt || '',
        imageSources: image?.sources,
      }
    })
    .sort((a, b) => a.id.localeCompare(b.id))
}

// These are translations of the verified French source excerpts. A separately
// stored EN/AR row takes precedence when editorial content is published there.
const localizedReviewCopy: Partial<Record<LocaleCode, Record<string, { quote: string; topic: string }>>> = {
  en: {
    'jamal-jamal': {
      quote: 'Very good restaurant. Excellent chicken and five sauce levels, from mild to very spicy. Great concept.',
      topic: 'Choose your heat',
    },
    'karima-abouhay': {
      quote: 'I recommend it for lovers of tender, juicy, well-spiced chicken. Friendly and respectful staff.',
      topic: 'Taste. Character.',
    },
    'mel-dim': {
      quote: "The chicken is delicious, the kids' meals are great. Generous portions! We ate very well, and we'll come back.",
      topic: 'Made for sharing',
    },
  },
  ar: {
    'jamal-jamal': {
      quote: 'مطعم رائع جداً. الدجاج ممتاز وخمسة مستويات من الصلصة، من الخفيف إلى الحار جداً. فكرة رائعة.',
      topic: 'لكل شخص ناره',
    },
    'karima-abouhay': {
      quote: 'أنصح به لعشاق الدجاج الطري والعصير والمتبل جيداً. طاقم لطيف ومحترم.',
      topic: 'نكهة وشخصية',
    },
    'mel-dim': {
      quote: 'الدجاج لذيذ، ووجبات الأطفال رائعة. حصص سخية! أكلنا جيداً جداً وسنعود.',
      topic: 'للمشاركة مع العائلة',
    },
  },
}

const localizedGalleryAlt: Partial<Record<LocaleCode, Record<string, string>>> = {
  en: {
    'reel-reel-flame': 'Flame-grilled chicken cooking over an open charcoal grill',
    'reel-reel-grill': 'Chef turning flame-grilled chicken with metal tongs',
    'reel-reel-chicken': 'Close-up of caramelized flame-grilled chicken',
    'reel-reel-sauces': 'Peri-peri sauces served with grilled chicken',
  },
  ar: {
    'reel-reel-flame': 'دجاج مشوي على اللهب يُطهى فوق شواية فحم مفتوحة',
    'reel-reel-grill': 'الطاهي يقلب الدجاج المشوي على اللهب باستخدام ملقط معدني',
    'reel-reel-chicken': 'لقطة مقربة لدجاج مشوي على اللهب بحواف مكرملة',
    'reel-reel-sauces': 'صلصات بيري بيري تقدم مع الدجاج المشوي',
  },
}

export function mapReviews(snapshot: PublishedSite | null, locale: LocaleCode = DEFAULT_LOCALE): Review[] {
  // Individual excerpts are editorial content. Until the owner verifies a
  // review, it must not be shown publicly, and the legacy static snapshot has
  // no verification state at all, so it is not used as a fallback.
  if (!snapshot) return []

  // Resolve each verified source independently. One missing translation must
  // never hide the other localized reviews, and localized rows must win over
  // the legacy static copy for the same source.
  const verified = snapshot.reviews.filter((review) => review.isVerified)
  const sourceId = (review: (typeof verified)[number]) => review.sourceId ?? review.id.replace(/-(en|ar)$/, '')
  const sourceRows = verified
    .filter((review) => review.locale === DEFAULT_LOCALE)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
  const localizedBySource = new Map(
    verified
      .filter((review) => review.locale === locale)
      .map((review) => [sourceId(review), review]),
  )

  const mappedReviews: Review[] = []
  for (const source of sourceRows) {
    const localizedReview = localizedBySource.get(sourceId(source))
    const review = localizedReview ?? source
    const copy = localizedReview || locale === DEFAULT_LOCALE
      ? undefined
      : localizedReviewCopy[locale]?.[sourceId(source)]
    if (review.locale !== locale && !copy) continue
    mappedReviews.push({
      id: sourceId(source),
      quote: copy?.quote ?? review.quote,
      rating: review.rating,
      reviewer: review.reviewer,
      source: review.source,
      sourceUrl: review.sourceUrl || undefined,
      topic: (copy?.topic ?? review.topic) || undefined,
      authorLabel: review.authorLabel || undefined,
      translated: copy ? true : review.isTranslated,
    })
  }

  return mappedReviews
}

function mapGallery(
  snapshot: PublishedSite | null,
  locale: LocaleCode = DEFAULT_LOCALE,
): { reels: GalleryReel[]; photos: PublicGalleryPhoto[] } {
  if (!snapshot || snapshot.gallery.length === 0) {
    return {
      reels: [...legacyGalleryReels],
      photos: legacyGalleryPhotos.map((photo) => ({ ...photo, zoom: 1 })),
    }
  }

  const reels: GalleryReel[] = []
  const photos: PublicGalleryPhoto[] = []
  const sorted = [...snapshot.gallery].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))

  for (const item of sorted) {
    const image = imageFor(item.asset, locale)
    if (!image) continue
    const title = localized(item.titles, locale)
    const subtitle = localized(item.subtitles, locale)
    const caption = localized(item.captions, locale)
    // Prefer the requested snapshot translation. The local French asset
    // description is only a final fallback for older snapshots that have no
    // localized alt text at all.
    const translatedAlt = localized(item.alts, locale)
      || localizedGalleryAlt[locale]?.[item.id]
      || image.alt
      || LOCAL_MEDIA[item.asset.id]?.alt
      || ''
    const legacyReel = legacyGalleryReels.find((reel) => item.id === `reel-${reel.id}`)
    const legacyPhoto = legacyGalleryPhotos.find((photo) => photo.id === item.id)
    if (item.kind === 'video_poster') {
      reels.push({
        id: item.id.replace(/^reel-/, ''),
        poster: image.poster || (item.asset.kind === 'image' ? image.src : '/media/placeholder.svg'),
        posterSources: image.sources,
        alt: translatedAlt || image.alt || legacyReel?.alt || '',
        title: title || legacyReel?.title || '',
        subtitle: subtitle || legacyReel?.subtitle || '',
        objectPosition: item.objectPosition,
        videoSrc: image.videoSrc,
      })
      continue
    }
    photos.push({
      id: item.id,
      image: image.src,
      alt: translatedAlt || legacyPhoto?.alt || image.alt || '',
      caption: caption || legacyPhoto?.caption || '',
      label: title || legacyPhoto?.label || '',
      objectPosition: item.objectPosition,
      zoom: item.zoom,
      sources: image.sources,
      width: image.width,
      height: image.height,
    })
  }

  return { reels, photos }
}

const FOOTER_FALLBACKS: Record<LocaleCode, FooterContent> = {
  fr: {
    tagline: 'Du feu. Du goût. Du partage.',
    description: 'Votre poulet braisé à la flamme, au cœur d’Agadir Bay.',
    contactDescription: 'Gardons le contact',
    copyright: '',
  },
  en: {
    tagline: 'Fire. Flavor. Sharing.',
    description: 'Your flame-grilled peri-peri chicken, in the heart of Agadir Bay.',
    contactDescription: 'Stay in touch',
    copyright: '',
  },
  ar: {
    tagline: 'نار. مذاق. ومشاركة.',
    description: 'دجاج مشوي على اللهب بنكهة بيري بيري في قلب خليج أكادير.',
    contactDescription: 'تواصل معنا',
    copyright: '',
  },
}

function mapFooter(blocks: PublishedBlock[], locale: LocaleCode = DEFAULT_LOCALE): FooterContent {
  const fallback = FOOTER_FALLBACKS[locale] ?? FOOTER_FALLBACKS.fr
  const block = blockFor(blocks, 'footer')
  if (!block) return fallback
  const data = record(block.data)
  return {
    tagline: text(data.tagline, fallback.tagline),
    description: text(data.description, fallback.description),
    contactDescription: text(data.contactDescription, fallback.contactDescription),
    copyright: text(data.copyright, fallback.copyright),
  }
}

function mapAnnouncement(blocks: PublishedBlock[]): AnnouncementContent {
  const block = blockFor(blocks, 'announcement')
  if (!block) return { enabled: false, title: '', message: '', tone: 'info' }
  const data = record(block.data)
  const tone = data.tone === 'warning' || data.tone === 'success' ? data.tone : 'info'
  return {
    enabled: data.enabled === true && text(data.message).trim().length > 0,
    title: text(data.title),
    message: text(data.message),
    tone,
  }
}

function mapSeo(snapshot: PublishedSite | null, locale: LocaleCode = DEFAULT_LOCALE): PublicSiteContent['seo'] {
  const defaults = DEFAULT_SEO_BY_LOCALE[locale] ?? DEFAULT_SEO
  if (!snapshot) return defaults
  const map = (page: 'home' | 'menu'): SeoContent => {
    const row = snapshot.seo.find((item) => item.pageId === page && item.locale === locale)
    if (!row) return defaults[page]
    return {
      title: normalizePublicBrand(row.metaTitle),
      description: normalizePublicBrand(row.metaDescription),
      socialTitle: normalizePublicBrand(row.socialTitle || row.metaTitle),
      socialDescription: normalizePublicBrand(row.socialDescription || row.metaDescription),
      canonicalPath: row.canonicalPath,
      robots: row.robots,
      isVerified: row.isVerified,
      socialImage: imageFor(row.socialImage ?? null, locale),
    }
  }
  return { home: map('home'), menu: map('menu') }
}

function legacyContent(restaurant: PublicRestaurant, locale: LocaleCode = DEFAULT_LOCALE): PublicSiteContent {
  const flavors = [...legacyFlavorItems]
  const gallery = mapGallery(null, locale)
  const heroMediaImage = imageFor({
    id: 'media-hero-grilled-chicken',
    kind: 'image',
    publicKey: '',
    placeholderKey: '/media/placeholder.svg',
    altText: heroMedia.alt,
    verificationStatus: 'generated-placeholder',
  })!
  return {
    source: 'legacy',
    version: null,
    publishedAt: null,
    locale,
    supportedLocales: [locale],
    seo: DEFAULT_SEO_BY_LOCALE[locale] ?? DEFAULT_SEO,
    announcement: { enabled: false, title: '', message: '', tone: 'info' },
    hero: mapHero([], restaurant, heroMediaImage, () => heroMediaImage, locale),
    flavors,
    sections: {
      flavors: { eyebrow: legacyFlavorSection.eyebrow, titleLines: legacyFlavorSection.title.map((text) => ({ text })) },
      story: { eyebrow: legacyStory.eyebrow, titleLines: legacyStory.titleLines.map((line) => ({ ...line })) },
      gallery: { eyebrow: legacyGallerySection.eyebrow, titleLines: legacyGallerySection.titleLines.map((line) => ({ ...line })) },
      reviews: { eyebrow: legacyReviewsSection.eyebrow, titleLines: legacyReviewsSection.titleLines.map((line) => ({ ...line })) },
      visit: { eyebrow: 'Passez nous voir', titleLines: [{ text: 'ON VOUS ATTEND.' }] },
      menuHeading: { eyebrow: 'La carte', titleLines: [{ text: 'NOTRE MENU.' }] },
    },
    story: mapStory([]),
    reviews: [],
    galleryReels: gallery.reels,
    galleryPhotos: gallery.photos,
    restaurant,
    footer: mapFooter([], locale),
  }
}

function mapPublishedContent(snapshot: PublishedSite, requestedLocale: LocaleCode = DEFAULT_LOCALE): PublicSiteContent {
  const locale = requestedLocale
  const restaurant = mapRestaurant(snapshot, locale)
  const localizedRestaurant = snapshot.restaurant.translations?.[locale]
  const effectiveRestaurant: PublicRestaurant = localizedRestaurant
    ? {
        ...restaurant,
        name: restaurant.name,
        locationName: localizedRestaurant.locationName || restaurant.locationName,
        city: localizedRestaurant.city || restaurant.city,
        tagline: localizedRestaurant.tagline || restaurant.tagline,
        address: localizedRestaurant.address || restaurant.address,
      }
    : restaurant
  const blocks = snapshot.contentBlocks.filter((block) => (block as { locale?: string }).locale === undefined || (block as { locale?: string }).locale === locale)
  const heroFallback = imageFor({
    id: 'media-hero-grilled-chicken',
    kind: 'image',
    publicKey: '',
    placeholderKey: '/media/placeholder.svg',
    altText: heroMedia.alt,
    verificationStatus: 'generated-placeholder',
  }, locale)!
  const gallery = mapGallery(snapshot, locale)
  return {
    source: 'published',
    version: snapshot.version,
    publishedAt: snapshot.publication.publishedAt,
    locale,
    supportedLocales: snapshot.supportedLocales.length > 0 ? snapshot.supportedLocales : [DEFAULT_LOCALE],
    seo: mapSeo(snapshot, locale),
    announcement: mapAnnouncement(blocks),
    hero: mapHero(blocks, effectiveRestaurant, heroFallback, (assetId) => {
      const published = assetId
        ? (snapshot.media.find((item) => item.id === assetId) ?? null)
        : null
      return imageFor(published, locale) ?? imageForAssetId(assetId, heroFallback.alt) ?? heroFallback
    }, locale),
    flavors: mapFlavors(snapshot, locale),
    sections: {
      flavors: sectionHeading(blocks, 'flavors', {
        eyebrow: legacyFlavorSection.eyebrow,
        titleLines: legacyFlavorSection.title.map((text) => ({ text })),
      }),
      story: sectionHeading(blocks, 'story', {
        eyebrow: legacyStory.eyebrow,
        titleLines: legacyStory.titleLines.map((line) => ({ ...line })),
      }),
      gallery: sectionHeading(blocks, 'gallery', {
        eyebrow: legacyGallerySection.eyebrow,
        titleLines: legacyGallerySection.titleLines.map((line) => ({ ...line })),
      }),
      reviews: sectionHeading(blocks, 'reviews', {
        eyebrow: legacyReviewsSection.eyebrow,
        titleLines: legacyReviewsSection.titleLines.map((line) => ({ ...line })),
      }),
      visit: sectionHeading(blocks, 'visit', {
        eyebrow: 'Passez nous voir',
        titleLines: [{ text: 'ON VOUS ATTEND.' }],
      }),
      menuHeading: sectionHeading(blocks, 'menu-heading', {
        eyebrow: 'La carte',
        titleLines: [{ text: 'NOTRE MENU.' }],
      }, 'menu'),
    },
    story: mapStory(blocks, (() => {
      const storyBlock = blockFor(blocks, 'story')
      const storyData = storyBlock ? record(storyBlock.data) : {}
      const candidate = typeof storyData.imageAssetId === 'string' ? storyData.imageAssetId : null
      return imageFor(candidate ? (snapshot.media.find((item) => item.id === candidate) ?? null) : null, locale)
    })()),
    reviews: mapReviews(snapshot, locale),
    galleryReels: gallery.reels,
    galleryPhotos: gallery.photos,
    restaurant: effectiveRestaurant,
    footer: mapFooter(blocks, locale),
  }
}

/**
 * All homepage content is resolved from the validated immutable snapshot. Draft
 * overrides are never read here. The legacy content objects are a bootstrap
 * fallback for a site with no published snapshot and contain no admin edits.
 */
export async function getPublicSiteContent(locale: LocaleCode = DEFAULT_LOCALE): Promise<PublicSiteContent> {
  try {
    const snapshot = await readCurrentPublishedSite(workerEnv as unknown as CloudflareEnv)
    if (!snapshot || snapshot.version < 1 || snapshot.publication.status !== 'published') {
      return legacyContent(mapRestaurant(null, locale), locale)
    }
    return mapPublishedContent(snapshot, locale)
  } catch {
    return legacyContent(mapRestaurant(null, locale), locale)
  }
}
