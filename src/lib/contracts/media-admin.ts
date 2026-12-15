import { z } from 'zod'
import { localeCodeSchema, plainTextSchema, stableIdSchema } from './schemas'

export const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024
export const MAX_VIDEO_UPLOAD_BYTES = 60 * 1024 * 1024
export const MEDIA_SESSION_TTL_MS = 15 * 60 * 1000

export const mediaFileRoleSchema = z.enum([
  'image-320',
  'image-640',
  'image-960',
  'image-1280',
  'image-1920',
  'image-social',
  'poster-320',
  'poster-640',
  'poster-1280',
  'video-720',
  'video-1080',
])

export const mediaPurposeSchema = z.enum([
  'general',
  'menu-card',
  'featured',
  'gallery',
  'hero',
  'social',
  'story',
])

export const mediaProvenanceSchema = z.enum([
  'illustration',
  'restaurant-photo-unverified',
  'restaurant-photo-owner-confirmed',
  'temporary-placeholder',
])

export const mediaCropSchema = z
  .object({
    preset: z.enum(['original', 'square', 'menu-card', 'featured', 'gallery', 'hero', 'social']),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().min(0.01).max(1),
    height: z.number().min(0.01).max(1),
  })
  .strict()
  .refine((value) => value.x + value.width <= 1.0001 && value.y + value.height <= 1.0001, {
    message: 'Le recadrage dépasse l’image.',
  })

const mediaFamilyIdSchema = z
  .string()
  .regex(/^mf_[a-z0-9-]{8,80}$/, 'Identifiant de fichier invalide.')

const fileNameSchema = plainTextSchema
  .min(1, 'Nom de fichier requis.')
  .max(200, 'Nom de fichier trop long.')
  .refine(
    (value) =>
      !value.includes('/') &&
      !value.includes('\\') &&
      Array.from(value).every((character) => (character.codePointAt(0) ?? 32) > 31),
    'Nom de fichier invalide.',
  )

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/, 'Empreinte invalide.')

export const mediaUploadCreateSchema = z
  .object({
    kind: z.enum(['image', 'video']),
    role: mediaFileRoleSchema,
    fileName: fileNameSchema,
    contentType: z.enum([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/avif',
      'video/mp4',
      'video/webm',
    ]),
    byteSize: z.number().int().positive(),
    sha256: sha256Schema,
    width: z.number().int().min(1).max(20_000).nullable().default(null),
    height: z.number().int().min(1).max(20_000).nullable().default(null),
    durationMs: z.number().int().min(0).max(600_000).nullable().default(null),
    familyId: mediaFamilyIdSchema.optional(),
    purpose: mediaPurposeSchema.default('general'),
    originalByteSize: z.number().int().nonnegative().max(500 * 1024 * 1024).nullable().default(null),
    originalMimeType: z.string().max(120).default(''),
  })
  .strict()
  .superRefine((value, ctx) => {
    const limit = value.kind === 'video' ? MAX_VIDEO_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES
    if (value.byteSize > limit) {
      ctx.addIssue({ code: 'custom', path: ['byteSize'], message: 'Fichier trop volumineux.' })
    }
    const roleIsVideo = value.role.startsWith('video-')
    const roleIsPoster = value.role.startsWith('poster-')
    // A poster is an image byte stream but belongs to the video asset family,
    // so its session kind is `video` while its MIME type stays image/*.
    if (value.kind === 'video' && roleIsVideo && !value.contentType.startsWith('video/')) {
      ctx.addIssue({ code: 'custom', path: ['contentType'], message: 'Type vidéo invalide.' })
    }
    if (value.kind === 'video' && roleIsPoster && !value.contentType.startsWith('image/')) {
      ctx.addIssue({ code: 'custom', path: ['contentType'], message: 'Type d’affiche invalide.' })
    }
    if (value.kind === 'image' && !value.contentType.startsWith('image/')) {
      ctx.addIssue({ code: 'custom', path: ['contentType'], message: 'Type image invalide.' })
    }
    if (value.kind === 'video' && !roleIsVideo && !roleIsPoster) {
      ctx.addIssue({ code: 'custom', path: ['role'], message: 'Rôle vidéo invalide.' })
    }
    if (value.kind === 'image' && (roleIsVideo || roleIsPoster)) {
      ctx.addIssue({ code: 'custom', path: ['role'], message: 'Rôle image invalide.' })
    }
    if ((value.width === null) !== (value.height === null)) {
      ctx.addIssue({ code: 'custom', path: ['width'], message: 'Dimensions incomplètes.' })
    }
  })

export const mediaFinalizeSchema = z
  .object({
    familyId: mediaFamilyIdSchema,
    sessionIds: z.array(stableIdSchema).min(1).max(8).refine((ids) => new Set(ids).size === ids.length, {
      message: 'Fichiers en double.',
    }),
    assetId: stableIdSchema.optional(),
    title: plainTextSchema.max(200).default(''),
    altText: plainTextSchema.max(500).default(''),
    decorative: z.boolean().default(false),
    caption: plainTextSchema.max(1_000).default(''),
    provenance: mediaProvenanceSchema.default('restaurant-photo-unverified'),
    ownerConfirmed: z.boolean().default(false),
    originalByteSize: z.number().int().nonnegative().max(500 * 1024 * 1024).nullable().default(null),
    originalMimeType: z.string().max(120).default(''),
    crop: mediaCropSchema.default({ preset: 'original', x: 0, y: 0, width: 1, height: 1 }),
  })
  .strict()
  .refine((value) => value.decorative || value.altText.trim().length > 0, {
    message: 'Saisissez un texte alternatif ou marquez l’image comme décorative.',
    path: ['altText'],
  })
  .refine(
    (value) =>
      value.provenance !== 'restaurant-photo-owner-confirmed' ||
      (value.ownerConfirmed && value.altText.trim().length > 0),
    {
      message: 'La confirmation du propriétaire est requise.',
      path: ['ownerConfirmed'],
    },
  )

export const mediaListQuerySchema = z
  .object({
    q: plainTextSchema.max(120).default(''),
    kind: z.enum(['all', 'image', 'video']).default('all'),
    status: z.enum(['all', 'staging', 'published', 'archived']).default('all'),
    provenance: z.enum(['all', ...mediaProvenanceSchema.options]).default('all'),
    sort: z.enum(['newest', 'oldest', 'name', 'size']).default('newest'),
    limit: z.coerce.number().int().min(1).max(60).default(24),
    cursor: z.string().max(240).default(''),
  })
  .strict()

export const mediaUpdateSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    title: plainTextSchema.max(200).optional(),
    altText: plainTextSchema.max(500).optional(),
    decorative: z.boolean().optional(),
    caption: plainTextSchema.max(1_000).optional(),
    provenance: mediaProvenanceSchema.optional(),
    ownerConfirmed: z.boolean().optional(),
    crop: mediaCropSchema.optional(),
    translations: z
      .partialRecord(
        localeCodeSchema,
        z.object({
          altText: plainTextSchema.max(500),
          caption: plainTextSchema.max(1_000),
        }).strict(),
      )
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 1, {
    message: 'Aucune modification fournie.',
  })

export const mediaActionSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    reason: plainTextSchema.max(300).default(''),
  })
  .strict()

export const MEDIA_MIME_SIGNATURES: Record<string, readonly number[][]> = {
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]],
  'image/avif': [[0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]],
  'video/mp4': [[0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]],
  'video/webm': [[0x1a, 0x45, 0xdf, 0xa3]],
}

export function matchesMediaSignature(mimeType: string, bytes: Uint8Array): boolean {
  const signatures = MEDIA_MIME_SIGNATURES[mimeType]
  if (!signatures) return false
  if (mimeType === 'image/webp') {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    )
  }
  if (mimeType === 'image/avif') {
    return (
      bytes.length >= 12 &&
      bytes.subarray(4, 8).every((byte, index) => byte === [0x66, 0x74, 0x79, 0x70][index]) &&
      bytes.subarray(8, 12).every((byte, index) => byte === [0x61, 0x76, 0x69, 0x66][index])
    )
  }
  if (mimeType === 'video/mp4') {
    // ftyp may appear after 4 or 8 bytes depending on the brand box layout.
    const ftypAtFour =
      bytes.length >= 12 &&
      bytes.subarray(4, 8).every((byte, index) => byte === [0x66, 0x74, 0x79, 0x70][index])
    const ftypAtEight =
      bytes.length >= 16 &&
      bytes.subarray(8, 12).every((byte, index) => byte === [0x66, 0x74, 0x79, 0x70][index])
    return ftypAtFour || ftypAtEight
  }
  return signatures.some((signature) =>
    signature.every((byte, index) => bytes[index] === byte),
  )
}
