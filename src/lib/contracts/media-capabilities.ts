export interface MediaCapabilityInput {
  hasCreateImageBitmap: boolean
  hasCanvas2D: boolean
  hasOffscreenCanvas: boolean
  hasWorker: boolean
  hasWebAssembly: boolean
  hasWebCodecs: boolean
  canEncodeWebP: boolean
  canEncodeAvif: boolean
  canDecodeHeic: boolean
  canEncodeH264: boolean
}

export type ImageOptimizationMode = 'full' | 'basic' | 'unsupported'
export type VideoPreprocessingMode = 'wasm' | 'pre-encoded-only' | 'unsupported'

export interface MediaCapabilityReport {
  imageOptimization: ImageOptimizationMode
  videoPreprocessing: VideoPreprocessingMode
  fallbackImage: '/media/placeholder.svg'
  messages: readonly string[]
}

export function assessMediaCapabilities(input: MediaCapabilityInput): MediaCapabilityReport {
  const messages: string[] = []

  const imageOptimization: ImageOptimizationMode =
    input.hasCreateImageBitmap && input.hasOffscreenCanvas && input.canEncodeWebP
      ? 'full'
      : input.hasCanvas2D && input.canEncodeWebP
        ? 'basic'
        : 'unsupported'

  if (imageOptimization !== 'full') {
    messages.push(
      'Optimisation d’images limitée par ce navigateur. Les fichiers seront téléversés uniquement après validation côté serveur.',
    )
  }
  if (!input.canEncodeAvif) {
    messages.push('Le format AVIF n’est pas disponible ici; WebP sera utilisé lorsque possible.')
  }
  if (!input.canDecodeHeic) {
    messages.push('Les images HEIC/HEIF ne sont pas prises en charge par ce navigateur.')
  }

  // WebAssembly or VideoEncoder alone does not provide a reliable muxer. Until
  // a tested muxing path exists, never claim that arbitrary videos can be
  // converted in the browser.
  const videoPreprocessing: VideoPreprocessingMode = 'pre-encoded-only'

  if (input.hasWebAssembly || input.hasWebCodecs || input.canEncodeH264) {
    messages.push(
      'Encodage vidéo détecté mais sans muxage fiable: aucune conversion n’est tentée. Fournissez un MP4 H.264 ou un WebM déjà compatible.',
    )
  } else {
    messages.push(
      'Ce navigateur ne peut pas prétraiter la vidéo. Seul un MP4 H.264 ou un WebM déjà compatible sera accepté.',
    )
  }

  return {
    imageOptimization,
    videoPreprocessing,
    fallbackImage: '/media/placeholder.svg',
    messages,
  }
}

/** Browser-only helper. Safe to call during SSR; it then reports no capabilities. */
export function detectBrowserMediaCapabilities(): MediaCapabilityInput {
  const scope = globalThis as unknown as {
    createImageBitmap?: unknown
    OffscreenCanvas?: unknown
    Worker?: unknown
    WebAssembly?: unknown
    VideoEncoder?: unknown
    document?: { createElement?: (tag: string) => unknown }
    HTMLCanvasElement?: unknown
  }

  const hasCanvas2D =
    typeof scope.document?.createElement === 'function' &&
    typeof scope.HTMLCanvasElement !== 'undefined'

  let canEncodeWebP = false
  let canEncodeAvif = false
  try {
    const canvas = hasCanvas2D
      ? (scope.document?.createElement?.('canvas') as {
          toDataURL?: (type: string) => string
        } | undefined)
      : undefined
    canEncodeWebP = canvas?.toDataURL?.('image/webp').startsWith('data:image/webp') ?? false
    canEncodeAvif = canvas?.toDataURL?.('image/avif').startsWith('data:image/avif') ?? false
  } catch {
    canEncodeWebP = false
    canEncodeAvif = false
  }

  return {
    hasCreateImageBitmap: typeof scope.createImageBitmap === 'function',
    hasCanvas2D,
    hasOffscreenCanvas: typeof scope.OffscreenCanvas !== 'undefined',
    hasWorker: typeof scope.Worker !== 'undefined',
    hasWebAssembly: typeof scope.WebAssembly !== 'undefined',
    hasWebCodecs: typeof scope.VideoEncoder !== 'undefined',
    canEncodeWebP,
    canEncodeAvif,
    canDecodeHeic: false,
    // A synchronous probe cannot prove that a usable H.264 configuration and
    // muxer exist; the assessment treats every browser as pre-encoded-only.
    canEncodeH264: false,
  }
}
