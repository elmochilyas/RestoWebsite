import { z } from 'zod'
import {
  localeCodeSchema,
  plainTextSchema,
  stableIdSchema,
  translationMapSchema,
} from './schemas'
import type { LocaleCode } from './locales'

/**
 * Money is entered as a human-readable MAD string and converted immediately to
 * integer minor units. String parsing avoids floating-point drift entirely.
 */
export const madInputSchema = z
  .string()
  .min(1, 'Saisissez un prix.')
  .max(12, 'Prix invalide.')
  .regex(/^\d{1,7}(?:[.,]\d{1,2})?$/, 'Saisissez un prix valide, par exemple 230 ou 230,50.')
  .transform((value) => {
    const normalized = value.replace(',', '.')
    const [major, minor = ''] = normalized.split('.')
    return Number(major) * 100 + Number(minor.padEnd(2, '0'))
  })
  .refine((value) => Number.isSafeInteger(value) && value >= 0 && value <= 999_999_999, {
    message: 'Prix hors limites autorisées.',
  })

export const menuListQuerySchema = z
  .object({
    locale: localeCodeSchema.default('fr'),
    q: z.string().trim().max(120).default(''),
    category: z.union([z.literal('all'), stableIdSchema]).default('all'),
    availability: z.enum(['all', 'available', 'unavailable']).default('all'),
    status: z.enum(['all', 'draft', 'published', 'archived']).default('all'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    perPage: z.coerce.number().int().min(5).max(100).default(25),
  })
  .strict()

export type MenuListQuery = Omit<z.infer<typeof menuListQuerySchema>, 'locale'> & { locale?: LocaleCode }

const localizedNamesSchema = translationMapSchema.refine((value) => Boolean(value.fr?.trim()), {
  message: 'Le nom français est obligatoire.',
})

export const categoryCreateSchema = z
  .object({
    id: stableIdSchema.optional(),
    names: localizedNamesSchema,
    displayNames: translationMapSchema,
    descriptions: translationMapSchema,
    sortOrder: z.number().int().min(0).max(100_000).default(0),
  })
  .strict()

export const categoryUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    names: localizedNamesSchema,
    displayNames: translationMapSchema,
    descriptions: translationMapSchema,
    sortOrder: z.number().int().min(0).max(100_000),
  })
  .strict()

export const categoryArchiveSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    reassignCategoryId: stableIdSchema.nullable().default(null),
  })
  .strict()

export const categoryRestoreSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
  })
  .strict()

export const categoryReorderSchema = z
  .object({
    ids: z.array(stableIdSchema).min(1).max(200),
  })
  .strict()

const variantCreateFieldsSchema = z
  .object({
    id: stableIdSchema.optional(),
    names: localizedNamesSchema,
    priceMad: madInputSchema,
    isAvailable: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(100_000).default(0),
  })
  .strict()

export const dishCreateSchema = z
  .object({
    id: stableIdSchema.optional(),
    categoryId: stableIdSchema,
    names: localizedNamesSchema,
    descriptions: translationMapSchema.refine((value) => Boolean(value.fr?.trim()), {
      message: 'La description française est obligatoire.',
    }),
    servesLabels: translationMapSchema,
    badges: translationMapSchema,
    sortOrder: z.number().int().min(0).max(100_000).default(0),
    isAvailable: z.boolean().default(true),
    portionCount: z.number().int().min(1).max(4).nullable().default(null),
    imageAssetId: stableIdSchema.nullable().default(null),
    variants: z
      .array(variantCreateFieldsSchema)
      .min(1, 'Ajoutez au moins un prix.')
      .max(20, 'Nombre de prix trop élevé.'),
  })
  .strict()

export const dishUpdateSchema = dishCreateSchema
  .omit({ id: true, variants: true })
  .extend({
    expectedVersion: z.number().int().positive(),
  })
  .strict()

export const dishArchiveSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
  })
  .strict()

export const dishRestoreSchema = dishArchiveSchema

export const dishReorderSchema = z
  .object({
    categoryId: stableIdSchema,
    ids: z.array(stableIdSchema).min(1).max(200),
  })
  .strict()

export const variantCreateSchema = variantCreateFieldsSchema
  .extend({
    itemId: stableIdSchema,
  })
  .strict()

export const variantUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    names: localizedNamesSchema,
    priceMad: madInputSchema,
    isAvailable: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(100_000),
  })
  .strict()

export const variantArchiveSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
  })
  .strict()

export const variantReorderSchema = z
  .object({
    itemId: stableIdSchema,
    ids: z.array(stableIdSchema).min(1).max(50),
  })
  .strict()

export const featuredSelectionSchema = z
  .object({
    itemIds: z
      .array(stableIdSchema)
      .length(4, 'Sélectionnez exactement quatre plats.')
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'Un plat ne peut pas être sélectionné deux fois.',
      }),
  })
  .strict()

export const publicationCreateSchema = z
  .object({
    correlationId: z.uuid(),
    notes: z.string().trim().max(500).default(''),
    expectedVersion: z.number().int().nonnegative().optional(),
  })
  .strict()

export const publicationRollbackSchema = z
  .object({
    correlationId: z.uuid(),
    expectedVersion: z.number().int().positive(),
    version: z.number().int().positive(),
    notes: z.string().trim().max(500).default(''),
  })
  .strict()

export const historyQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()

export const supportedLocaleSchema = localeCodeSchema
export const localizedTextSchema = plainTextSchema

export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>
export type CategoryArchiveInput = z.infer<typeof categoryArchiveSchema>
export type DishCreateInput = z.infer<typeof dishCreateSchema>
export type DishUpdateInput = z.infer<typeof dishUpdateSchema>
export type VariantCreateInput = z.infer<typeof variantCreateSchema>
export type VariantUpdateInput = z.infer<typeof variantUpdateSchema>
export type FeaturedSelectionInput = z.infer<typeof featuredSelectionSchema>
export type PublicationCreateInput = z.infer<typeof publicationCreateSchema>
export type PublicationRollbackInput = z.infer<typeof publicationRollbackSchema>
