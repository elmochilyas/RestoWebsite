import { z } from 'zod'
import {
  httpsUrlSchema,
  localeCodeSchema,
  plainTextSchema,
  PUBLIC_CANONICAL_PATHS,
  stableIdSchema,
} from './schemas'

/** Links are either a local absolute path or an HTTPS destination. */
export const siteLinkSchema = z
  .string()
  .min(1, 'Saisissez un lien.')
  .max(2_000, 'Lien trop long.')
  .refine(
    (value) =>
      (value.startsWith('/') && !value.startsWith('//')) ||
      (/^https:\/\//i.test(value) && z.url().safeParse(value).success),
    'Seuls un chemin local ou une URL HTTPS sont autorisés.',
  )

const shortTextSchema = plainTextSchema.max(500, 'Texte trop long.')
const titleLineSchema = z
  .object({
    text: shortTextSchema.min(1, 'Saisissez le texte du titre.'),
    accent: z.boolean().default(false),
  })
  .strict()

const callToActionSchema = z
  .object({
    label: shortTextSchema.min(1, 'Saisissez le libellé du bouton.'),
    href: siteLinkSchema,
  })
  .strict()

const headingLinesSchema = z
  .array(shortTextSchema.min(1, 'Saisissez une ligne de titre.'))
  .min(1, 'Un titre est requis.')
  .max(4, 'Quatre lignes de titre maximum.')

const heroDataSchema = z
  .object({
    eyebrow: shortTextSchema.min(1, 'Saisissez un surtitre.'),
    titleLines: z.array(titleLineSchema).min(1, 'Un titre est requis.').max(4, 'Quatre lignes maximum.'),
    description: plainTextSchema.min(20, 'La description est trop courte.').max(1_200),
    primaryCta: callToActionSchema,
    secondaryCta: callToActionSchema.nullable().default(null),
    imageAssetId: stableIdSchema.nullable().default(null),
  })
  .strict()

const sectionHeadingDataSchema = z
  .object({
    eyebrow: shortTextSchema.min(1, 'Saisissez un surtitre.'),
    title: headingLinesSchema.optional(),
    titleLines: z.array(titleLineSchema).min(1).max(4).optional(),
  })
  .strict()
  .refine((value) => Boolean(value.title?.length || value.titleLines?.length), {
    message: 'Un titre est requis.',
    path: ['title'],
  })

const storyBeatSchema = z
  .object({
    id: stableIdSchema,
    title: shortTextSchema.min(1, 'Saisissez un titre d’étape.'),
    body: plainTextSchema.min(20, 'Le texte de l’étape est trop court.').max(1_500),
  })
  .strict()

const storyDataSchema = z
  .object({
    eyebrow: shortTextSchema.min(1, 'Saisissez un surtitre.'),
    titleLines: z.array(titleLineSchema).min(1).max(4),
    intro: plainTextSchema.max(1_200).default(''),
    beats: z.array(storyBeatSchema).min(1, 'Une étape est requise.').max(6, 'Six étapes maximum.'),
    statement: shortTextSchema.min(1, 'Saisissez une phrase de conclusion.'),
    imageAssetId: stableIdSchema.nullable().default(null),
  })
  .strict()

const announcementDataSchema = z
  .object({
    enabled: z.boolean(),
    title: shortTextSchema.default(''),
    message: plainTextSchema.max(600).default(''),
    tone: z.enum(['info', 'warning', 'success']).default('info'),
  })
  .strict()
  .refine((value) => !value.enabled || value.message.trim().length > 0, {
    message: 'Un message est requis pour une annonce active.',
    path: ['message'],
  })

const footerDataSchema = z
  .object({
    tagline: shortTextSchema.min(1, 'Saisissez une signature.'),
    description: plainTextSchema.min(1, 'Saisissez une description.').max(600),
    contactDescription: shortTextSchema.min(1, 'Saisissez le titre du bloc contact.'),
    copyright: shortTextSchema.default(''),
  })
  .strict()

const serviceSchema = z
  .object({
    id: stableIdSchema,
    label: shortTextSchema.min(1, 'Saisissez un service.'),
  })
  .strict()

const restaurantTextDataSchema = z
  .object({
    services: z.array(serviceSchema).min(1, 'Un service est requis.').max(8, 'Huit services maximum.'),
  })
  .strict()

export const contentBlockKeySchema = z.enum([
  'hero',
  'flavors',
  'story',
  'gallery',
  'reviews',
  'visit',
  'announcement',
  'footer',
  'restaurant',
  'menu-heading',
])

export type ContentBlockKey = z.infer<typeof contentBlockKeySchema>

const blockDataByKey = {
  hero: heroDataSchema,
  flavors: sectionHeadingDataSchema,
  story: storyDataSchema,
  gallery: sectionHeadingDataSchema,
  reviews: sectionHeadingDataSchema,
  visit: sectionHeadingDataSchema,
  announcement: announcementDataSchema,
  footer: footerDataSchema,
  restaurant: restaurantTextDataSchema,
  'menu-heading': sectionHeadingDataSchema,
} as const

export function parseContentBlockData(key: ContentBlockKey, value: unknown): Record<string, unknown> {
  return blockDataByKey[key].parse(value) as Record<string, unknown>
}

export function contentBlockDataSchemaFor(key: ContentBlockKey): z.ZodType {
  return blockDataByKey[key]
}

const blockInput = (key: ContentBlockKey) =>
  z
    .object({
      blockKey: z.literal(key),
      expectedVersion: z.number().int().positive('Version invalide.'),
      data: blockDataByKey[key],
    })
    .strict()

export const contentBlockUpdateSchema = z.discriminatedUnion('blockKey', [
  blockInput('hero'),
  blockInput('flavors'),
  blockInput('story'),
  blockInput('gallery'),
  blockInput('reviews'),
  blockInput('visit'),
  blockInput('announcement'),
  blockInput('footer'),
  blockInput('restaurant'),
  blockInput('menu-heading'),
])

export const flavorTranslationInputSchema = z
  .object({
    name: shortTextSchema.min(1, 'Saisissez un nom de sauce.'),
    tagline: shortTextSchema.min(1, 'Saisissez une accroche.'),
    imageAlt: shortTextSchema.min(1, 'Saisissez un texte alternatif.'),
  })
  .partial()

export const flavorUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    sortOrder: z.number().int().min(1).max(99),
    imageAssetId: stableIdSchema.nullable(),
    translations: z.partialRecord(localeCodeSchema, flavorTranslationInputSchema),
  })
  .strict()

const galleryTranslationInputSchema = z
  .object({
    altText: shortTextSchema,
    caption: shortTextSchema,
    title: shortTextSchema,
    subtitle: shortTextSchema,
  })
  .partial()

export const galleryItemUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    assetId: stableIdSchema,
    aspect: z.enum(['square', 'portrait', 'landscape']),
    layoutRole: z.enum(['', 'anchor', 'portrait', 'action', 'wide', 'detail', 'support']),
    objectPosition: z
      .string()
      .max(60)
      .regex(/^[\d.]+%\s+[\d.]+%|^(?:center|top|bottom|left|right)(?:\s+(?:center|top|bottom|left|right))?$/i, 'Position invalide.'),
    zoom: z.number().min(1).max(2),
    kind: z.enum(['photo', 'video_poster']),
    sortOrder: z.number().int().min(0).max(999),
    translations: z.partialRecord(localeCodeSchema, galleryTranslationInputSchema),
  })
  .strict()

export const galleryItemArchiveSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
  })
  .strict()

export const seoPageUpdateSchema = z
  .object({
    pageId: z.enum(['home', 'menu']),
    expectedVersion: z.number().int().positive('Version invalide.'),
    locale: localeCodeSchema,
    metaTitle: shortTextSchema.min(10, 'Titre SEO trop court.').max(160),
    metaDescription: plainTextSchema.min(40, 'Description SEO trop courte.').max(320),
    canonicalPath: z.enum(PUBLIC_CANONICAL_PATHS, {
      error: 'Seules les pages publiques réelles peuvent être canonicalisées.',
    }),
    robots: z.literal('index, follow', {
      error: 'Les pages publiques doivent rester indexables ; la non-indexation est gérée par l’environnement.',
    }),
    socialTitle: plainTextSchema.max(160).default(''),
    socialDescription: plainTextSchema.max(300).default(''),
    socialImageAssetId: stableIdSchema.nullable().optional(),
  })
  .strict()

export const reviewUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    quote: plainTextSchema.min(20, 'Le témoignage est trop court.').max(1_000),
    reviewer: shortTextSchema.min(2, 'Nom du client requis.'),
    topic: shortTextSchema.min(1, 'Saisissez un thème.'),
    authorLabel: shortTextSchema.default(''),
    sourceUrl: httpsUrlSchema.max(2_000),
    rating: z.number().int().min(1).max(5),
    isVerified: z.boolean().default(false),
  })
  .strict()

export const contentAdminReadQuerySchema = z
  .object({
    locale: localeCodeSchema.default('fr'),
  })
  .strict()

export const safeExternalUrlSchema = httpsUrlSchema.max(2_000)

export type ContentBlockUpdateInput = z.infer<typeof contentBlockUpdateSchema>
export type FlavorUpdateInput = z.infer<typeof flavorUpdateSchema>
export type GalleryItemUpdateInput = z.infer<typeof galleryItemUpdateSchema>
export type GalleryItemArchiveInput = z.infer<typeof galleryItemArchiveSchema>
export type SeoPageUpdateInput = z.infer<typeof seoPageUpdateSchema>
export type ReviewUpdateInput = z.infer<typeof reviewUpdateSchema>
