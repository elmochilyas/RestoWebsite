import { z } from 'zod'
import { validateOpeningPeriod } from './hours'
import {
  httpsUrlSchema,
  localeCodeSchema,
  plainTextSchema,
  stableIdSchema,
} from './schemas'

const shortTextSchema = plainTextSchema.max(500, 'Texte trop long.')
const minuteSchema = z.number().int().min(0).max(1439)

export const phoneNormalizedSchema = z
  .string()
  .regex(/^\+?[0-9]{8,15}$/, 'Numéro de téléphone invalide.')

const timezoneSchema = z.string().min(1, 'Fuseau horaire requis.').max(64).refine((value) => {
  try {
    new Intl.DateTimeFormat('fr', { timeZone: value })
    return true
  } catch {
    return false
  }
}, 'Fuseau horaire invalide.')

const restaurantTranslationInputSchema = z
  .object({
    name: shortTextSchema.min(2, 'Le nom est trop court.'),
    locationName: shortTextSchema.min(2, 'Le lieu est trop court.'),
    city: shortTextSchema.min(1, 'La ville est requise.'),
    tagline: shortTextSchema.min(5, 'La signature est trop courte.'),
    address: shortTextSchema.min(5, 'L’adresse est trop courte.'),
    description: plainTextSchema.max(2_000).default(''),
  })
  .partial()

export const restaurantDetailsUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    phoneDisplay: shortTextSchema.min(5, 'Numéro affiché invalide.'),
    phoneNormalized: phoneNormalizedSchema,
    timezone: timezoneSchema,
    defaultLocale: localeCodeSchema,
    translations: z.partialRecord(localeCodeSchema, restaurantTranslationInputSchema),
  })
  .strict()
  .superRefine((value, context) => {
    const fr = value.translations.fr
    if (!fr?.name?.trim()) {
      context.addIssue({ code: 'custom', message: 'Le nom français est requis.', path: ['translations', 'fr', 'name'] })
    }
    if (!fr?.locationName?.trim()) {
      context.addIssue({ code: 'custom', message: 'Le lieu en français est requis.', path: ['translations', 'fr', 'locationName'] })
    }
    if (!fr?.city?.trim()) {
      context.addIssue({ code: 'custom', message: 'La ville en français est requise.', path: ['translations', 'fr', 'city'] })
    }
    if (!fr?.tagline?.trim()) {
      context.addIssue({ code: 'custom', message: 'La signature française est requise.', path: ['translations', 'fr', 'tagline'] })
    }
    if (!fr?.address?.trim()) {
      context.addIssue({ code: 'custom', message: 'L’adresse en français est requise.', path: ['translations', 'fr', 'address'] })
    }
  })

const linkKindSchema = z.enum([
  'maps',
  'google_reviews',
  'instagram',
  'facebook',
  'website',
  'glovo',
  'whatsapp',
  'other',
])

export const restaurantLinkKindSchema = linkKindSchema

export const restaurantLinkCreateSchema = z
  .object({
    kind: linkKindSchema,
    url: httpsUrlSchema.max(2_000),
    label: shortTextSchema.min(1, 'Saisissez un libellé.'),
    sortOrder: z.number().int().min(0).max(99),
  })
  .strict()

export const restaurantLinkUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    url: httpsUrlSchema.max(2_000),
    label: shortTextSchema.min(1, 'Saisissez un libellé.'),
    sortOrder: z.number().int().min(0).max(99),
  })
  .strict()

function refineOpeningPeriod<T extends {
  id: string
  dayOfWeek: number
  periodIndex: number
  opensMinute: number | null
  closesMinute: number | null
  closesNextDay: boolean
  isClosed: boolean
}>(value: T, context: z.RefinementCtx, path: (string | number)[] = []): void {
  try {
    validateOpeningPeriod({
      id: value.id,
      dayOfWeek: value.dayOfWeek as 0 | 1 | 2 | 3 | 4 | 5 | 6,
      periodIndex: value.periodIndex,
      opensMinute: value.opensMinute,
      closesMinute: value.closesMinute,
      closesNextDay: value.closesNextDay,
      isClosed: value.isClosed,
      isVerified: false,
    })
  } catch (error) {
    context.addIssue({
      code: 'custom',
      message: error instanceof Error ? error.message : 'Horaires invalides.',
      path: [...path, 'opensMinute'],
    })
  }
  if (value.closesNextDay && value.closesMinute !== null && value.closesMinute > (value.opensMinute ?? 0)) {
    context.addIssue({
      code: 'custom',
      message: 'La case « lendemain » ne concerne que les fermetures après minuit.',
      path: [...path, 'closesNextDay'],
    })
  }
}

const openingDayInputSchema = z
  .object({
    id: stableIdSchema,
    expectedVersion: z.number().int().positive('Version invalide.'),
    dayOfWeek: z.number().int().min(0).max(6),
    periodIndex: z.number().int().min(0).max(3).default(0),
    opensMinute: minuteSchema.nullable(),
    closesMinute: minuteSchema.nullable(),
    closesNextDay: z.boolean(),
    isClosed: z.boolean(),
  })
  .strict()
  .superRefine((value, context) => refineOpeningPeriod(value, context))

export const restaurantHoursUpdateSchema = z
  .object({
    days: z.array(openingDayInputSchema).length(7, 'Les sept jours sont requis.'),
  })
  .strict()
  .superRefine((value, context) => {
    const ids = value.days.map((day) => day.id)
    const days = value.days.map((day) => day.dayOfWeek)
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: 'custom', message: 'Identifiants d’horaires en double.', path: ['days'] })
    }
    if (new Set(days).size !== 7) {
      context.addIssue({ code: 'custom', message: 'Chaque jour doit apparaître une seule fois.', path: ['days'] })
    }
  })

const specialDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide.')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`)
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  }, 'Date invalide.')

const specialHourInputSchema = z
  .object({
    date: specialDateSchema,
    opensMinute: minuteSchema.nullable(),
    closesMinute: minuteSchema.nullable(),
    closesNextDay: z.boolean(),
    isClosed: z.boolean(),
    reason: shortTextSchema.default(''),
  })
  .strict()
  .superRefine((value, context) => refineOpeningPeriod({ id: 'special', dayOfWeek: 0, periodIndex: 0, ...value }, context))

export const specialHourCreateSchema = specialHourInputSchema

export const specialHourUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    opensMinute: minuteSchema.nullable(),
    closesMinute: minuteSchema.nullable(),
    closesNextDay: z.boolean(),
    isClosed: z.boolean(),
    reason: shortTextSchema.default(''),
  })
  .strict()
  .superRefine((value, context) => refineOpeningPeriod({ id: 'special', dayOfWeek: 0, periodIndex: 0, ...value }, context))

export const specialHourDeleteSchema = z
  .object({ expectedVersion: z.number().int().positive('Version invalide.') })
  .strict()

export const verificationStatusSchema = z.enum(['unverified', 'verified', 'needs_rechecking'])

const verificationSourceSchema = z.string().max(500, 'Source trop longue.').default('')

export const factVerificationUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    status: verificationStatusSchema,
    currentValue: plainTextSchema.max(1_000).default(''),
    source: verificationSourceSchema,
    notes: plainTextSchema.max(1_000).default(''),
  })
  .strict()
  .refine((value) => value.status !== 'verified' || value.source.trim().length >= 3, {
    message: 'Une source est requise pour vérifier un fait.',
    path: ['source'],
  })

export const hoursVerificationUpdateSchema = z
  .object({
    ids: z.array(stableIdSchema).min(1, 'Sélectionnez au moins un horaire.').max(50),
    status: verificationStatusSchema,
    source: verificationSourceSchema,
    notes: plainTextSchema.max(1_000).default(''),
  })
  .strict()
  .refine((value) => value.status !== 'verified' || value.source.trim().length >= 3, {
    message: 'Une source est requise pour vérifier les horaires.',
    path: ['source'],
  })

export const linkVerificationUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive('Version invalide.'),
    status: verificationStatusSchema,
    source: verificationSourceSchema,
    notes: plainTextSchema.max(1_000).default(''),
  })
  .strict()
  .refine((value) => value.status !== 'verified' || value.source.trim().length >= 3, {
    message: 'Une source est requise pour vérifier ce lien.',
    path: ['source'],
  })

export type RestaurantDetailsUpdateInput = z.infer<typeof restaurantDetailsUpdateSchema>
export type RestaurantLinkCreateInput = z.infer<typeof restaurantLinkCreateSchema>
export type RestaurantLinkUpdateInput = z.infer<typeof restaurantLinkUpdateSchema>
export type RestaurantHoursUpdateInput = z.infer<typeof restaurantHoursUpdateSchema>
export type SpecialHourCreateInput = z.infer<typeof specialHourCreateSchema>
export type SpecialHourUpdateInput = z.infer<typeof specialHourUpdateSchema>
export type FactVerificationUpdateInput = z.infer<typeof factVerificationUpdateSchema>
export type HoursVerificationUpdateInput = z.infer<typeof hoursVerificationUpdateSchema>
export type LinkVerificationUpdateInput = z.infer<typeof linkVerificationUpdateSchema>
