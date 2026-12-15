import { z } from 'zod'
import { SUPPORTED_LOCALES } from './locales'

export const stableIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Identifiant invalide.')

export const localeCodeSchema = z.enum(SUPPORTED_LOCALES)

function containsForbiddenControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31)) {
      return true
    }
  }
  return false
}

export const plainTextSchema = z
  .string()
  .max(10_000, 'Texte trop long.')
  .refine((value) => !containsForbiddenControlCharacter(value), {
    message: 'Caractère de contrôle interdit.',
  })

// Partial maps allow a locale to be added before every field is translated.
export const translationMapSchema = z.partialRecord(localeCodeSchema, plainTextSchema)

export const httpsUrlSchema = z
  .string()
  .refine((value) => z.url().safeParse(value).success, 'URL invalide.')
  .refine((value) => value.startsWith('https://'), 'Seules les URL HTTPS sont autorisées.')

export const publicationStatusSchema = z.enum(['draft', 'published', 'archived'])
export const mediaVerificationSchema = z.enum(['unverified', 'generated-placeholder', 'verified'])
export const verificationStatusSchema = z.enum(['unverified', 'verified', 'needs_rechecking'])

export const moneyMinorSchema = z.number().int().nonnegative()

export const mediaVariantRefSchema = z.object({
  role: z.string(),
  publicKey: z.string(),
  mimeType: z.string().default(''),
  kind: z.enum(['image', 'video', 'poster']).default('image'),
  width: z.number().int().nullable().default(null),
  height: z.number().int().nullable().default(null),
  byteSize: z.number().int().nonnegative().default(0),
  sha256: z.string().default(''),
})

export const mediaProvenanceSchema = z.enum([
  'illustration',
  'restaurant-photo-unverified',
  'restaurant-photo-owner-confirmed',
  'temporary-placeholder',
])

/**
 * Additive fields keep older immutable snapshots valid. `publicKey` remains the
 * canonical delivered object; variants and posters are explicit alternatives.
 */
export const mediaAssetRefSchema = z.object({
  id: stableIdSchema,
  kind: z.enum(['image', 'video']),
  publicKey: z.string(),
  placeholderKey: z.string(),
  altText: z.string(),
  altTexts: translationMapSchema.optional(),
  verificationStatus: mediaVerificationSchema,
  width: z.number().int().nullable().default(null),
  height: z.number().int().nullable().default(null),
  durationMs: z.number().int().nonnegative().nullable().default(null),
  mimeType: z.string().default(''),
  byteSize: z.number().int().nonnegative().default(0),
  provenance: mediaProvenanceSchema.default('temporary-placeholder'),
  cropPreset: z.string().default('original'),
  variants: z.array(mediaVariantRefSchema).default([]),
  posterKey: z.string().nullable().default(null),
})

export const openingPeriodSchema = z.object({
  id: stableIdSchema,
  dayOfWeek: z.number().int().min(0).max(6),
  periodIndex: z.number().int().nonnegative(),
  opensMinute: z.number().int().min(0).max(1439).nullable(),
  closesMinute: z.number().int().min(0).max(1439).nullable(),
  closesNextDay: z.boolean(),
  isClosed: z.boolean(),
  isVerified: z.boolean(),
  verificationSource: z.string().default(''),
  verifiedAt: z.string().nullable().default(null),
  needsRechecking: z.boolean().default(false),
})

export const specialOpeningHourSchema = z.object({
  id: stableIdSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  opensMinute: z.number().int().min(0).max(1439).nullable(),
  closesMinute: z.number().int().min(0).max(1439).nullable(),
  closesNextDay: z.boolean(),
  isClosed: z.boolean(),
  reason: z.string(),
  isVerified: z.boolean(),
  verificationSource: z.string().default(''),
  verifiedAt: z.string().nullable().default(null),
  needsRechecking: z.boolean().default(false),
})

export const restaurantLinkSchema = z.object({
  id: stableIdSchema,
  kind: z.enum(['maps', 'google_reviews', 'instagram', 'facebook', 'website', 'glovo', 'whatsapp', 'other']),
  url: httpsUrlSchema,
  label: z.string(),
  isVerified: z.boolean(),
  verificationSource: z.string().default(''),
  verifiedAt: z.string().nullable().default(null),
  needsRechecking: z.boolean().default(false),
})

export const verifiedFactSchema = z.object({
  fieldName: z.string().min(1),
  value: z.string(),
  source: z.string().min(1),
  verifiedAt: z.string(),
})

export const restaurantServiceSchema = z.object({
  id: stableIdSchema,
  label: z.string().min(1),
})

export const restaurantTranslationEntrySchema = z.object({
  name: plainTextSchema,
  locationName: plainTextSchema,
  city: plainTextSchema,
  tagline: plainTextSchema,
  address: plainTextSchema,
})

export const restaurantSchema = z.object({
  id: stableIdSchema,
  name: plainTextSchema,
  locationName: plainTextSchema,
  city: plainTextSchema,
  tagline: plainTextSchema,
  address: plainTextSchema,
  translations: z.partialRecord(localeCodeSchema, restaurantTranslationEntrySchema).optional(),
  phoneDisplay: plainTextSchema,
  phoneNormalized: z.string().regex(/^\+?[0-9]{8,15}$/, 'Numéro de téléphone invalide.'),
  timezone: z.string().min(1),
  defaultLocale: localeCodeSchema,
  links: z.array(restaurantLinkSchema),
  openingHours: z.array(openingPeriodSchema),
  specialHours: z.array(specialOpeningHourSchema).default([]),
  services: z.array(restaurantServiceSchema).default([]),
  verifiedFacts: z.array(verifiedFactSchema).default([]),
})

export const menuVariantSchema = z.object({
  id: stableIdSchema,
  names: translationMapSchema,
  priceMadMinor: moneyMinorSchema,
  sortOrder: z.number().int(),
  isAvailable: z.boolean(),
  priceNeedsConfirmation: z.boolean(),
})

export const menuItemSchema = z.object({
  id: stableIdSchema,
  categoryId: stableIdSchema,
  names: translationMapSchema,
  descriptions: translationMapSchema,
  servesLabels: translationMapSchema,
  badges: translationMapSchema,
  sortOrder: z.number().int(),
  isAvailable: z.boolean(),
  portionCount: z.number().int().min(1).max(4).nullable(),
  image: mediaAssetRefSchema.nullable(),
  variants: z.array(menuVariantSchema).min(1, 'Au moins un prix est requis.'),
})

export const menuCategorySchema = z.object({
  id: stableIdSchema,
  names: translationMapSchema,
  displayNames: translationMapSchema,
  descriptions: translationMapSchema,
  sortOrder: z.number().int(),
  items: z.array(menuItemSchema),
})

export const contentBlockSchema = z.object({
  id: stableIdSchema,
  pageId: z.enum(['home', 'menu']),
  blockType: z.string().min(1),
  blockKey: z.string().min(1),
  locale: localeCodeSchema.default('fr'),
  sortOrder: z.number().int(),
  data: z.record(z.string(), z.unknown()),
})

export const flavorSchema = z.object({
  id: stableIdSchema,
  names: translationMapSchema,
  taglines: translationMapSchema,
  imageAlts: translationMapSchema,
  theme: z.record(z.string(), z.unknown()),
  image: mediaAssetRefSchema.nullable(),
  sortOrder: z.number().int(),
})

export const reviewSchema = z.object({
  id: stableIdSchema,
  sourceId: stableIdSchema.optional(),
  locale: localeCodeSchema,
  quote: plainTextSchema,
  rating: z.number().int().min(1).max(5),
  reviewer: plainTextSchema,
  source: z.enum(['Google', 'Tripadvisor']),
  sourceUrl: httpsUrlSchema,
  topic: z.string(),
  authorLabel: z.string(),
  isTranslated: z.boolean(),
  isVerified: z.boolean(),
  sortOrder: z.number().int(),
})

export const galleryItemSchema = z.object({
  id: stableIdSchema,
  asset: mediaAssetRefSchema,
  aspect: z.enum(['square', 'portrait', 'landscape']),
  layoutRole: z.string(),
  objectPosition: z.string(),
  zoom: z.number().positive(),
  kind: z.enum(['photo', 'video_poster']),
  alts: translationMapSchema,
  captions: translationMapSchema,
  titles: translationMapSchema,
  subtitles: translationMapSchema,
  sortOrder: z.number().int(),
})

export const PUBLIC_CANONICAL_PATHS = ['/', '/menu'] as const

export const seoPageSchema = z.object({
  pageId: z.enum(['home', 'menu']),
  locale: localeCodeSchema,
  metaTitle: plainTextSchema,
  metaDescription: plainTextSchema,
  canonicalPath: z.enum(PUBLIC_CANONICAL_PATHS),
  robots: z.string(),
  structuredDataJson: z.string(),
  isVerified: z.boolean(),
  socialTitle: z.string().default(''),
  socialDescription: z.string().default(''),
  socialImage: mediaAssetRefSchema.nullable().default(null),
})

export const unverifiedFactSchema = z.object({
  id: stableIdSchema,
  entityType: z.string(),
  entityId: z.string(),
  fieldName: z.string(),
  currentValue: z.string(),
  reason: z.string(),
  status: z.enum(['pending', 'confirmed', 'removed']),
})

export const publicationStateSchema = z.object({
  version: z.number().int().nonnegative(),
  status: z.enum(['bootstrapping', 'published', 'rolled-back']),
  snapshotKey: z.string(),
  publishedAt: z.string(),
})

export const publishedSiteSchema = z.object({
  version: z.number().int().nonnegative(),
  generatedAt: z.string(),
  defaultLocale: localeCodeSchema,
  supportedLocales: z.array(localeCodeSchema),
  restaurant: restaurantSchema,
  menu: z.object({
    categories: z.array(menuCategorySchema),
    featuredItemIds: z.array(stableIdSchema),
  }),
  contentBlocks: z.array(contentBlockSchema),
  flavors: z.array(flavorSchema),
  reviews: z.array(reviewSchema),
  gallery: z.array(galleryItemSchema),
  seo: z.array(seoPageSchema),
  media: z.array(mediaAssetRefSchema).default([]),
  publication: publicationStateSchema,
})

export const actorEmailSchema = z.email().max(254)

export const priceUpdateInputSchema = z.object({
  variantId: stableIdSchema,
  expectedVersion: z.number().int().positive(),
  priceMadMinor: moneyMinorSchema,
  correlationId: z.uuid(),
})

export const publishInputSchema = z.object({
  correlationId: z.uuid(),
  notes: z.string().max(500).default(''),
})

export type PublishedSite = z.infer<typeof publishedSiteSchema>
export type PriceUpdateInput = z.infer<typeof priceUpdateInputSchema>
export type PublishInput = z.infer<typeof publishInputSchema>
