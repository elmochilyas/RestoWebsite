import { trAdmin } from './i18n'
import {
  apiMutate,
  apiPutMediaBytes,
  type MediaAssetView,
  type MediaCrop,
  type MediaCropPreset,
  type MediaFileRole,
  type MediaProvenance,
  type MediaPurpose,
  type MediaUploadSession,
} from './api-client'
import type { AdminMediaCapabilities } from './capabilities'

export const MAX_SOURCE_BYTES = 500 * 1024 * 1024
export const MAX_IMAGE_OUTPUT_BYTES = 15 * 1024 * 1024
export const MAX_VIDEO_OUTPUT_BYTES = 60 * 1024 * 1024

type CanvasLike = HTMLCanvasElement | OffscreenCanvas
type DrawSource = HTMLCanvasElement | OffscreenCanvas | ImageBitmap | HTMLImageElement

export interface ProcessingProgress {
  message: string
  percent: number
}

export interface ProcessedOutput {
  kind: 'image' | 'video'
  role: MediaFileRole
  fileName: string
  contentType: string
  byteSize: number
  bytes: Blob
  width: number | null
  height: number | null
  durationMs: number | null
}

export interface PreparedUpload {
  outputs: ProcessedOutput[]
  originalByteSize: number
  originalMimeType: string
  crop: MediaCrop
  summary: string
}

export interface PrepareOptions {
  file: File
  purpose: MediaPurpose
  crop: MediaCrop
  capabilities: AdminMediaCapabilities
  /** Pre-decoded canvas from the crop editor, when available. */
  sourceCanvas?: HTMLCanvasElement
  signal?: AbortSignal
  onProgress?: (progress: ProcessingProgress) => void
}

export interface UploadMetadata {
  purpose: MediaPurpose
  title: string
  altText: string
  decorative: boolean
  caption: string
  provenance: MediaProvenance
  ownerConfirmed: boolean
  familyId?: string
  signal?: AbortSignal
  onProgress?: (progress: ProcessingProgress) => void
}

export interface CropEditor {
  node: HTMLElement
  read(): MediaCrop
  setPreset(preset: MediaCropPreset): void
  destroy(): void
}

export interface DecodedImage {
  canvas: HTMLCanvasElement
  width: number
  height: number
  previewUrl: string
  release(): void
}

interface RoleSpec {
  role: MediaFileRole
  width: number
  height: number
}

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
  'image/mov',
])
const VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm'])
const EXTENSION_MIME_TYPES: Readonly<Record<string, string>> = Object.freeze({
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  mp4: 'video/mp4',
  png: 'image/png',
  webm: 'video/webm',
  webp: 'image/webp',
})

/**
 * Browsers are allowed to return an empty or generic MIME type for a local
 * file. The upload UI still knows the accepted extensions, so use the
 * extension as a safe fallback instead of routing a valid MP4 through the
 * image decoder.
 */
export function mediaFileMimeType(file: Pick<File, 'name' | 'type'>): string {
  const declared = file.type.toLowerCase()
  if (IMAGE_MIME_TYPES.has(declared) || VIDEO_MIME_TYPES.has(declared)) return declared
  const extension = file.name.toLowerCase().split('.').pop() ?? ''
  return EXTENSION_MIME_TYPES[extension] ?? declared
}

export function isVideoFile(file: Pick<File, 'name' | 'type'>): boolean {
  return VIDEO_MIME_TYPES.has(mediaFileMimeType(file))
}

const CROP_PRESETS: Array<{ value: MediaCropPreset; label: string }> = [
  { value: 'original', label: trAdmin('Original') },
  { value: 'square', label: trAdmin('Carré (1:1)') },
  { value: 'menu-card', label: trAdmin('Carte du restaurant (4:3)') },
  { value: 'featured', label: trAdmin('À la une (16:9)') },
  { value: 'gallery', label: trAdmin('Galerie (3:2)') },
  { value: 'hero', label: trAdmin('Bannière (16:9)') },
  { value: 'social', label: trAdmin('Réseaux sociaux (1,91:1)') },
]

export const CROP_PRESET_LABELS: Readonly<Record<MediaCropPreset, string>> = Object.freeze(
  Object.fromEntries(CROP_PRESETS.map((preset) => [preset.value, preset.label])) as Record<
    MediaCropPreset,
    string
  >,
)

export function defaultCrop(): MediaCrop {
  return { preset: 'original', x: 0, y: 0, width: 1, height: 1 }
}

export function formatMediaBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value < 1024) return `${value} o`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} Ko`
  return `${(value / (1024 * 1024)).toFixed(2)} Mo`
}

function report(progress: ProcessingProgress, onProgress?: (value: ProcessingProgress) => void): void {
  onProgress?.(progress)
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException(trAdmin('Opération annulée.'), 'AbortError')
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function extensionForMime(mime: string): string {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/avif') return 'avif'
  if (mime === 'video/mp4') return 'mp4'
  if (mime === 'video/webm') return 'webm'
  return 'bin'
}

function safeFileName(name: string, role: string, mime: string): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return `${base || 'media'}-${role}.${extensionForMime(mime)}`
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function createCanvas(width: number, height: number, offscreen: boolean): CanvasLike {
  if (offscreen && typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function context2d(canvas: CanvasLike): CanvasRenderingContext2D {
  const context = (canvas as HTMLCanvasElement).getContext('2d') as unknown as CanvasRenderingContext2D | null
  if (!context) throw new Error(trAdmin('Le navigateur ne peut pas préparer l’image localement.'))
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  return context
}

function canvasToBlob(canvas: CanvasLike, type: string, quality?: number): Promise<Blob | null> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type, quality }).catch(() => null)
  }
  return new Promise((resolve) => {
    ;(canvas as HTMLCanvasElement).toBlob((blob) => resolve(blob), type, quality)
  })
}

function sourceRatio(preset: MediaCropPreset, purpose: MediaPurpose): number {
  const presetRatios: Partial<Record<MediaCropPreset, number>> = {
    square: 1,
    'menu-card': 4 / 3,
    featured: 16 / 9,
    gallery: 3 / 2,
    hero: 16 / 9,
    social: 1.91,
  }
  if (preset !== 'original') return presetRatios[preset] ?? 4 / 3
  const purposeRatios: Record<MediaPurpose, number> = {
    general: 4 / 3,
    'menu-card': 4 / 3,
    featured: 16 / 9,
    gallery: 3 / 2,
    hero: 16 / 9,
    social: 1.91,
    story: 9 / 16,
  }
  return purposeRatios[purpose]
}

function rolesForPurpose(purpose: MediaPurpose, preset: MediaCropPreset): RoleSpec[] {
  const ratio = sourceRatio(preset, purpose)
  const spec = (role: MediaFileRole, width: number): RoleSpec => ({
    role,
    width,
    height: Math.max(1, Math.round(width / ratio)),
  })
  switch (purpose) {
    case 'gallery':
      return [
        spec('image-320', 320),
        spec('image-640', 640),
        spec('image-1280', 1280),
        spec('image-1920', 1920),
      ]
    case 'hero':
      return [spec('image-640', 640), spec('image-1280', 1280), spec('image-1920', 1920)]
    case 'social': {
      const social = spec('image-social', 1200)
      return [spec('image-640', 640), { ...social, height: 628 }]
    }
    default:
      return [
        spec('image-320', 320),
        spec('image-640', 640),
        spec('image-960', 960),
        spec('image-1280', 1280),
      ]
  }
}

/** Largest rectangle with the target ratio inside the crop, centered. Never stretches. */
function coverRectWithinCrop(
  crop: MediaCrop,
  sourceWidth: number,
  sourceHeight: number,
  targetRatio: number,
): { x: number; y: number; width: number; height: number } {
  const cropX = crop.x * sourceWidth
  const cropY = crop.y * sourceHeight
  const cropWidth = crop.width * sourceWidth
  const cropHeight = crop.height * sourceHeight
  let width = cropWidth
  let height = width / targetRatio
  if (height > cropHeight) {
    height = cropHeight
    width = height * targetRatio
  }
  return {
    x: cropX + (cropWidth - width) / 2,
    y: cropY + (cropHeight - height) / 2,
    width,
    height,
  }
}

function renderOutput(
  source: CanvasLike,
  crop: MediaCrop,
  width: number,
  height: number,
  offscreen: boolean,
): CanvasLike {
  const target = createCanvas(width, height, offscreen)
  const context = context2d(target)
  const rect = coverRectWithinCrop(crop, source.width, source.height, width / height)
  context.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height)
  return target
}

function imageHasAlpha(source: HTMLCanvasElement, crop: MediaCrop, mimeType: string): boolean {
  if (!['image/png', 'image/webp', 'image/avif'].includes(mimeType)) return false
  try {
    const sample = document.createElement('canvas')
    sample.width = 32
    sample.height = 32
    const context = context2d(sample)
    const rect = coverRectWithinCrop(crop, source.width, source.height, 1)
    context.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, 32, 32)
    const pixels = context.getImageData(0, 0, 32, 32).data
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] < 250) return true
    }
  } catch {
    return false
  }
  return false
}

async function encodeCanvas(
  canvas: CanvasLike,
  options: { canEncodeWebP: boolean; canEncodeAvif: boolean; hasAlpha: boolean; maxBytes: number },
): Promise<Blob> {
  const qualities = [1, 0.8, 0.64]
  let lastError: Error | null = null
  for (const factor of qualities) {
    const candidates: Array<{ blob: Blob; alphaSafe: boolean }> = []
    const attempts: Array<{ type: string; quality?: number; alphaSafe: boolean }> = []
    if (options.canEncodeAvif) attempts.push({ type: 'image/avif', quality: 0.62 * factor, alphaSafe: true })
    if (options.canEncodeWebP) attempts.push({ type: 'image/webp', quality: 0.82 * factor, alphaSafe: true })
    if (options.hasAlpha) attempts.push({ type: 'image/png', alphaSafe: true })
    attempts.push({ type: 'image/jpeg', quality: 0.86 * factor, alphaSafe: false })

    for (const attempt of attempts) {
      try {
        const blob = await canvasToBlob(canvas, attempt.type, attempt.quality)
        if (blob && blob.size > 0 && blob.type === attempt.type) {
          candidates.push({ blob, alphaSafe: attempt.alphaSafe })
        }
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(trAdmin('Échec de l’encodage.'))
      }
    }
    if (candidates.length === 0) continue
    const eligible = options.hasAlpha ? candidates.filter((item) => item.alphaSafe) : candidates
    const pool = eligible.length > 0 ? eligible : candidates
    const best = pool.reduce((current, item) => (item.blob.size < current.blob.size ? item : current))
    if (best.blob.size <= options.maxBytes) return best.blob
    lastError = new Error(trAdmin('Image trop volumineuse après optimisation.'))
  }
  throw lastError ?? new Error(trAdmin('Le navigateur ne peut pas encoder cette image.'))
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const timeout = window.setTimeout(() => {
      image.src = ''
      reject(new Error(trAdmin('Décodage de l’image trop lent.')))
    }, 20_000)
    image.onload = () => {
      window.clearTimeout(timeout)
      resolve(image)
    }
    image.onerror = () => {
      window.clearTimeout(timeout)
      reject(new Error(trAdmin('Image illisible.')))
    }
    image.src = url
  })
}

async function decodeImage(file: File, mimeType: string): Promise<DecodedImage> {
  const previewUrl = URL.createObjectURL(file)
  let bitmap: ImageBitmap | null = null
  let released = false
  const release = (): void => {
    if (released) return
    released = true
    bitmap?.close()
    URL.revokeObjectURL(previewUrl)
  }
  try {
    let source: DrawSource | null = null
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      } catch {
        try {
          bitmap = await createImageBitmap(file)
        } catch {
          bitmap = null
        }
      }
      if (bitmap) source = bitmap
    }
    if (!source) source = await loadImage(previewUrl)

    const width = source.width
    const height = source.height
    if (!width || !height) throw new Error(trAdmin('Dimensions d’image invalides.'))
    const scale = Math.min(1, 4096 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    context2d(canvas).drawImage(source, 0, 0, canvas.width, canvas.height)
    return { canvas, width: canvas.width, height: canvas.height, previewUrl, release }
  } catch {
    release()
    const heic = mimeType.includes('heic') || mimeType.includes('heif') || mimeType.includes('mov')
    throw new Error(
      heic
        ? trAdmin('Ce navigateur ne sait pas décoder ce fichier HEIC, HEIF ou MOV. Convertissez-le en JPEG, PNG ou WebP avant de le déposer.')
        : trAdmin('Cette image ne peut pas être décodée par ce navigateur. Essayez un JPEG, un PNG ou un WebP.'),
    )
  }
}

function validateSourceFile(file: File, capabilities: AdminMediaCapabilities): 'image' | 'video' {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error(trAdmin('Le fichier dépasse 500 Mo et ne peut pas être traité dans le navigateur.'))
  }
  if (file.size === 0) throw new Error(trAdmin('Le fichier est vide.'))
  const mime = mediaFileMimeType(file)
  if (mime === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    throw new Error(trAdmin('Les fichiers SVG ne sont pas acceptés dans la médiathèque.'))
  }
  if (IMAGE_MIME_TYPES.has(mime)) {
    if (!capabilities.hasCanvas2D) throw new Error(trAdmin('Ce navigateur ne peut pas préparer d’images localement.'))
    return 'image'
  }
  if (VIDEO_MIME_TYPES.has(mime)) return 'video'
  if (mime.startsWith('image/')) {
    throw new Error(trAdmin('Type d’image inconnu. Utilisez un JPEG, un PNG, un WebP ou un AVIF.'))
  }
  throw new Error(trAdmin('Type de fichier inconnu. Utilisez une image compatible ou une vidéo MP4/WebM.'))
}

export function loadDecodedImageForCrop(
  file: File,
  capabilities: AdminMediaCapabilities,
): Promise<DecodedImage> {
  const kind = validateSourceFile(file, capabilities)
  if (kind !== 'image') throw new Error(trAdmin('Seules les images peuvent être recadrées.'))
  return decodeImage(file, mediaFileMimeType(file))
}

export async function prepareImageUpload(options: PrepareOptions): Promise<PreparedUpload> {
  const { file, purpose, crop, capabilities, sourceCanvas, signal, onProgress } = options
  const mimeType = mediaFileMimeType(file)
  const kind = validateSourceFile(file, capabilities)
  if (kind !== 'image') throw new Error(trAdmin('Ce fichier n’est pas une image.'))

  report({ message: trAdmin('Lecture et nettoyage des métadonnées de l’image…'), percent: 10 }, onProgress)
  const decoded = sourceCanvas ? null : await decodeImage(file, mimeType)
  try {
    throwIfAborted(signal)
    const workingCanvas = sourceCanvas ?? decoded?.canvas
    if (!workingCanvas) throw new Error(trAdmin('L’image n’a pas pu être lue.'))
    const hasAlpha = imageHasAlpha(workingCanvas, crop, mimeType)
    const specs = rolesForPurpose(purpose, crop.preset)
    const outputs: ProcessedOutput[] = []
    for (const [index, spec] of specs.entries()) {
      throwIfAborted(signal)
      report(
        {
          message: `Préparation de ${spec.role} (${index + 1}/${specs.length})…`,
          percent: 10 + Math.round(((index + 1) / specs.length) * 70),
        },
        onProgress,
      )
      const canvas = renderOutput(workingCanvas, crop, spec.width, spec.height, capabilities.hasOffscreenCanvas)
      const blob = await encodeCanvas(canvas, {
        canEncodeWebP: capabilities.canEncodeWebP,
        canEncodeAvif: capabilities.canEncodeAvif,
        hasAlpha,
        maxBytes: MAX_IMAGE_OUTPUT_BYTES,
      })
      const contentType = blob.type
      outputs.push({
        kind: 'image',
        role: spec.role,
        fileName: safeFileName(file.name, spec.role, contentType),
        contentType,
        byteSize: blob.size,
        bytes: blob,
        width: spec.width,
        height: spec.height,
        durationMs: null,
      })
    }
    return {
      outputs,
      originalByteSize: file.size,
      originalMimeType: mimeType,
      crop,
      summary: buildSummary(file.size, outputs, 'images'),
    }
  } finally {
    decoded?.release()
  }
}

function buildSummary(originalBytes: number, outputs: ProcessedOutput[], label: string): string {
  const optimized = outputs.reduce((total, output) => total + output.byteSize, 0)
  const reduction = originalBytes > 0 ? Math.round((1 - optimized / originalBytes) * 100) : 0
  return `${label} : ${formatMediaBytes(originalBytes)} ${trAdmin('avant optimisation, ')}${formatMediaBytes(optimized)} ${trAdmin('après optimisation')} (${reduction > 0 ? `${reduction} ${trAdmin('% de gain')}` : trAdmin('aucun gain')}).`
}

interface LoadedVideo {
  video: HTMLVideoElement
  url: string
  release(): void
}

function loadVideo(file: File): Promise<LoadedVideo> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    let settled = false
    const finish = (error?: Error): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (error) {
        video.removeAttribute('src')
        video.load()
        URL.revokeObjectURL(url)
        reject(error)
      } else {
        resolve({
          video,
          url,
          release: () => {
            video.removeAttribute('src')
            video.load()
            URL.revokeObjectURL(url)
          },
        })
      }
    }
    const timeout = window.setTimeout(
      () => finish(new Error(trAdmin('La lecture de la vidéo a pris trop de temps.'))),
      25_000,
    )
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.onloadeddata = () => finish()
    video.onerror = () => finish(new Error(trAdmin('Cette vidéo ne peut pas être lue par le navigateur.')))
    video.src = url
  })
}

function seekTo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup()
      reject(new Error(trAdmin('Lecture de l’affiche trop lente.')))
    }, 15_000)
    const onSeeked = (): void => {
      cleanup()
      resolve()
    }
    const onError = (): void => {
      cleanup()
      reject(new Error(trAdmin('Lecture de l’affiche impossible.')))
    }
    const cleanup = (): void => {
      window.clearTimeout(timeout)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
    }
    if (Math.abs(video.currentTime - time) < 0.01) {
      resolve()
      return
    }
    video.addEventListener('seeked', onSeeked, { once: true })
    video.addEventListener('error', onError, { once: true })
    video.currentTime = time
  })
}

async function capturePoster(
  video: HTMLVideoElement,
  capabilities: AdminMediaCapabilities,
): Promise<Blob> {
  if (!video.videoWidth || !video.videoHeight) throw new Error(trAdmin('Dimensions vidéo introuvables.'))
  const targetTime = Number.isFinite(video.duration) && video.duration > 0.2 ? Math.min(0.2, video.duration / 2) : 0
  if (targetTime > 0) await seekTo(video, targetTime)
  const width = 640
  const height = Math.max(1, Math.round((width * video.videoHeight) / video.videoWidth))
  const canvas = createCanvas(width, height, capabilities.hasOffscreenCanvas)
  context2d(canvas).drawImage(video, 0, 0, width, height)
  const blob = await encodeCanvas(canvas, {
    canEncodeWebP: capabilities.canEncodeWebP,
    canEncodeAvif: capabilities.canEncodeAvif,
    hasAlpha: false,
    maxBytes: MAX_IMAGE_OUTPUT_BYTES,
  })
  if (!blob.size) throw new Error(trAdmin('Affiche vidéo vide.'))
  return blob
}

export async function prepareVideoUpload(options: PrepareOptions): Promise<PreparedUpload> {
  const { file, crop, capabilities, signal, onProgress } = options
  const mimeType = mediaFileMimeType(file)
  const kind = validateSourceFile(file, capabilities)
  if (kind !== 'video') throw new Error(trAdmin('Ce fichier n’est pas une vidéo.'))
  if (file.size > MAX_VIDEO_OUTPUT_BYTES) {
    throw new Error(trAdmin('Cette vidéo dépasse 60 Mo. Réduisez sa taille avant de la déposer.'))
  }

  report({ message: trAdmin('Vérification de la compatibilité de la vidéo…'), percent: 12 }, onProgress)
  const loaded = await loadVideo(file)
  try {
    throwIfAborted(signal)
    const probe = document.createElement('video')
    const compatibility = mimeType === 'video/mp4'
      ? probe.canPlayType('video/mp4; codecs="avc1.42E01E"')
      : probe.canPlayType('video/webm; codecs="vp8"')
    if (!compatibility) {
      throw new Error(
        trAdmin('Cette vidéo n’est pas déjà compatible. Utilisez un MP4 H.264 ou un WebM : aucun transcodage n’est effectué ici.'),
      )
    }
    const durationMs = Number.isFinite(loaded.video.duration)
      ? Math.max(0, Math.round(loaded.video.duration * 1000))
      : null
    report({ message: trAdmin('Création de l’affiche de la vidéo…'), percent: 35 }, onProgress)
    let poster: Blob
    try {
      poster = await capturePoster(loaded.video, capabilities)
    } catch {
      throw new Error(
        trAdmin('Impossible de générer l’affiche de cette vidéo. Aucun fichier n’a été téléversé. Essayez une autre vidéo.'),
      )
    }
    throwIfAborted(signal)
    const posterType = poster.type
    const outputs: ProcessedOutput[] = [
      {
        kind: 'video',
        role: 'video-720',
        fileName: safeFileName(file.name, 'video-720', mimeType),
        contentType: mimeType,
        byteSize: file.size,
        bytes: file,
        width: loaded.video.videoWidth,
        height: loaded.video.videoHeight,
        durationMs,
      },
      {
        kind: 'video',
        role: 'poster-640',
        fileName: safeFileName(file.name, 'poster-640', posterType),
        contentType: posterType,
        byteSize: poster.size,
        bytes: poster,
        width: 640,
        height: Math.max(1, Math.round((640 * loaded.video.videoHeight) / loaded.video.videoWidth)),
        durationMs: null,
      },
    ]
    report({ message: trAdmin('Vidéo prête à être téléversée…'), percent: 80 }, onProgress)
    return {
      outputs,
      originalByteSize: file.size,
      originalMimeType: mimeType,
      crop,
      summary: buildSummary(file.size, outputs, trAdmin('Vidéo et affiche')),
    }
  } finally {
    loaded.release()
  }
}

export async function uploadAndFinalize(
  prepared: PreparedUpload,
  metadata: UploadMetadata,
): Promise<MediaAssetView> {
  const { signal, onProgress } = metadata
  const sessionIds: string[] = []
  let familyId = metadata.familyId
  for (const [index, output] of prepared.outputs.entries()) {
    throwIfAborted(signal)
    report(
      {
        message: `Téléversement de ${output.role} (${index + 1}/${prepared.outputs.length})…`,
        percent: 80 + Math.round(((index + 1) / prepared.outputs.length) * 18),
      },
      onProgress,
    )
    const sha256 = await sha256Hex(await output.bytes.arrayBuffer())
    const session = await apiMutate<MediaUploadSession>('POST', '/api/media-uploads', {
      kind: output.kind,
      role: output.role,
      fileName: output.fileName,
      contentType: output.contentType,
      byteSize: output.byteSize,
      sha256,
      width: output.width,
      height: output.height,
      durationMs: output.durationMs,
      familyId,
      purpose: metadata.purpose,
      originalByteSize: prepared.originalByteSize,
      originalMimeType: prepared.originalMimeType,
    })
    familyId ??= session.familyId
    await apiPutMediaBytes(session.uploadPath, output.bytes, output.contentType, signal)
    sessionIds.push(session.sessionId)
  }
  throwIfAborted(signal)
  report({ message: trAdmin('Ajout du média à la médiathèque…'), percent: 99 }, onProgress)
  return apiMutate<MediaAssetView>('POST', '/api/media', {
    familyId,
    sessionIds,
    title: metadata.title,
    altText: metadata.altText,
    decorative: metadata.decorative,
    caption: metadata.caption,
    provenance: metadata.provenance,
    ownerConfirmed: metadata.ownerConfirmed,
    originalByteSize: prepared.originalByteSize,
    originalMimeType: prepared.originalMimeType,
    crop: prepared.crop,
  })
}

/* Visual crop editor: keyboard accessible, ratio-locked, with a live preview. */

export function createCropEditor(options: {
  source: HTMLCanvasElement
  previewUrl: string
  onChange?: (crop: MediaCrop) => void
}): CropEditor {
  const { source, previewUrl, onChange } = options
  let crop = defaultCrop()
  const select = document.createElement('select')
  select.className = 'input'
  for (const preset of CROP_PRESETS) {
    const option = document.createElement('option')
    option.value = preset.value
    option.textContent = preset.label
    select.append(option)
  }
  select.value = crop.preset

  const image = document.createElement('img')
  image.src = previewUrl
  image.alt = ''
  image.className = 'crop-source'
  const box = document.createElement('div')
  box.className = 'crop-box'
  box.tabIndex = 0
  box.setAttribute('role', 'group')
  box.setAttribute(
    'aria-label',
    trAdmin('Zone de recadrage. Flèches pour déplacer, plus ou moins pour redimensionner, Entrée ou Espace pour confirmer.'),
  )
  const stage = document.createElement('div')
  stage.className = 'crop-stage'
  stage.style.aspectRatio = `${source.width} / ${source.height}`
  stage.append(image, box)

  const preview = document.createElement('canvas')
  preview.width = 260
  preview.height = 160
  preview.className = 'crop-preview'
  preview.setAttribute('role', 'img')
  preview.setAttribute('aria-label', trAdmin('Aperçu du recadrage'))

  const ranges: Record<'x' | 'y' | 'width' | 'height', HTMLInputElement> = {
    x: document.createElement('input'),
    y: document.createElement('input'),
    width: document.createElement('input'),
    height: document.createElement('input'),
  }
  const rangeLabels: Record<keyof typeof ranges, string> = {
    x: trAdmin('Position horizontale'),
    y: trAdmin('Position verticale'),
    width: trAdmin('Largeur'),
    height: trAdmin('Hauteur'),
  }
  const rangeFields = (Object.keys(ranges) as Array<keyof typeof ranges>).map((key) => {
    const input = ranges[key]
    input.type = 'range'
    input.min = '0'
    input.max = '100'
    input.step = '1'
    input.className = 'input'
    input.setAttribute('aria-label', rangeLabels[key])
    input.addEventListener('input', () => {
      const value = Number(input.value) / 100
      if (key === 'width' || key === 'height') {
        resizeTo(key, value)
      } else {
        crop = { ...crop, [key]: clamp(value, 0, key === 'x' ? 1 - crop.width : 1 - crop.height) }
      }
      sync()
    })
    const label = document.createElement('label')
    label.className = 'field'
    const text = document.createElement('span')
    text.className = 'field-label'
    text.textContent = rangeLabels[key]
    label.append(text, input)
    return label
  })

  const status = document.createElement('span')
  status.className = 'field-hint'
  status.setAttribute('aria-live', 'polite')
  const confirm = document.createElement('button')
  confirm.type = 'button'
  confirm.className = 'button secondary small'
  confirm.textContent = trAdmin('Confirmer le recadrage')
  confirm.addEventListener('click', () => {
    status.textContent = trAdmin('Recadrage confirmé. Le détail de l’image est prêt.')
    onChange?.(crop)
  })

  const node = document.createElement('div')
  node.className = 'crop-editor'
  node.setAttribute('data-media-crop-editor', '')
  node.append(
    select,
    stage,
    ...rangeFields,
    preview,
    confirm,
    status,
  )

  function normalizedRatio(): number {
    return normalizedRatioFor(crop.preset)
  }

  function fitPreset(preset: MediaCropPreset): void {
    if (preset === 'original') {
      crop = defaultCrop()
      return
    }
    const ratio = normalizedRatioFor(preset)
    let width = 1
    let height = 1 / ratio
    if (height > 1) {
      height = 1
      width = ratio
    }
    crop = {
      preset,
      x: clamp((1 - width) / 2, 0, 1 - width),
      y: clamp((1 - height) / 2, 0, 1 - height),
      width,
      height,
    }
  }

  function normalizedRatioFor(preset: MediaCropPreset): number {
    if (preset === 'original') return 1
    const presetRatio = sourceRatio(preset, 'general')
    return clamp((presetRatio * source.height) / source.width, 0.01, 100)
  }

  function resizeBy(delta: number): void {
    const ratio = normalizedRatio()
    let width = clamp(crop.width + delta, 0.05, 1)
    let height = width / ratio
    if (height > 1) {
      height = 1
      width = ratio
    }
    if (width > 1) {
      width = 1
      height = 1 / ratio
    }
    crop = {
      ...crop,
      x: clamp(crop.x, 0, 1 - width),
      y: clamp(crop.y, 0, 1 - height),
      width,
      height,
    }
  }

  function resizeTo(key: 'width' | 'height', value: number): void {
    const ratio = normalizedRatio()
    let width = key === 'width' ? clamp(value, 0.05, 1) : clamp(value * ratio, 0.05, 1)
    let height = width / ratio
    if (height > 1) {
      height = 1
      width = ratio
    }
    if (width > 1) {
      width = 1
      height = 1 / ratio
    }
    crop = {
      ...crop,
      x: clamp(crop.x, 0, 1 - width),
      y: clamp(crop.y, 0, 1 - height),
      width,
      height,
    }
  }

  function drawPreview(): void {
    const context = context2d(preview)
    context.clearRect(0, 0, preview.width, preview.height)
    const rect = coverRectWithinCrop(crop, source.width, source.height, preview.width / preview.height)
    context.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, preview.width, preview.height)
  }

  function sync(): void {
    box.style.left = `${crop.x * 100}%`
    box.style.top = `${crop.y * 100}%`
    box.style.width = `${crop.width * 100}%`
    box.style.height = `${crop.height * 100}%`
    for (const [key, input] of Object.entries(ranges)) {
      input.value = String(Math.round(crop[key as keyof typeof ranges] * 100))
    }
    box.title = `Recadrage ${CROP_PRESET_LABELS[crop.preset]} : ${Math.round(crop.width * 100)} % par ${Math.round(crop.height * 100)} %`
    drawPreview()
  }

  select.addEventListener('change', () => {
    fitPreset(select.value as MediaCropPreset)
    status.textContent = `Format ${CROP_PRESET_LABELS[crop.preset]} sélectionné.`
    sync()
    onChange?.(crop)
  })

  box.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 0.05 : 0.01
    let handled = true
    switch (event.key) {
      case 'ArrowLeft':
        crop = { ...crop, x: clamp(crop.x - step, 0, 1 - crop.width) }
        break
      case 'ArrowRight':
        crop = { ...crop, x: clamp(crop.x + step, 0, 1 - crop.width) }
        break
      case 'ArrowUp':
        crop = { ...crop, y: clamp(crop.y - step, 0, 1 - crop.height) }
        break
      case 'ArrowDown':
        crop = { ...crop, y: clamp(crop.y + step, 0, 1 - crop.height) }
        break
      case '+':
      case '=':
        resizeBy(step)
        break
      case '-':
      case '_':
        resizeBy(-step)
        break
      case 'Enter':
      case ' ':
        confirm.click()
        break
      default:
        handled = false
    }
    if (handled) {
      event.preventDefault()
      sync()
      onChange?.(crop)
    }
  })

  sync()
  return {
    node,
    read: () => ({ ...crop }),
    setPreset: (preset) => {
      select.value = preset
      fitPreset(preset)
      sync()
      onChange?.(crop)
    },
    destroy: () => node.remove(),
  }
}
