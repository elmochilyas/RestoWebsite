import { trAdmin } from './i18n'
import {
  assessMediaCapabilities,
  detectBrowserMediaCapabilities,
  type MediaCapabilityReport,
} from '../../../src/lib/contracts/media-capabilities'

export interface AdminMediaCapabilities extends MediaCapabilityReport {
  canEncodeWebP: boolean
  canEncodeAvif: boolean
  canDecodeHeic: boolean
  hasCanvas2D: boolean
  hasOffscreenCanvas: boolean
}

/**
 * Browser-side wrapper around the server contract. The contract treats any
 * WebAssembly or WebCodecs support as "wasm" video preprocessing, which would
 * overstate what this admin can do: no reliable H.264/VP9 muxing is implemented,
 * so videos are accepted only when already compatible.
 */
export function detectAdminMediaCapabilities(): AdminMediaCapabilities {
  const input = detectBrowserMediaCapabilities()
  const report = assessMediaCapabilities(input)
  return {
    ...report,
    videoPreprocessing: 'pre-encoded-only',
    canEncodeWebP: input.canEncodeWebP,
    canEncodeAvif: input.canEncodeAvif,
    canDecodeHeic: input.canDecodeHeic,
    hasCanvas2D: input.hasCanvas2D,
    hasOffscreenCanvas: input.hasOffscreenCanvas,
  }
}

export const MEDIA_FORMAT_NOTICE =
  trAdmin('Formats acceptés : JPEG, PNG, WebP et AVIF pour les images ; MP4 H.264 ou WebM déjà compatibles pour les vidéos. ') +
  trAdmin('Les fichiers HEIC, HEIF et MOV ne sont acceptés que si ce navigateur sait réellement les décoder. ') +
  trAdmin('Aucun transcodage vidéo n’est effectué : un muxage H.264/VP9 fiable n’est pas disponible ici. ') +
  trAdmin('Les métadonnées des images sont supprimées par réencodage local.')

export function mediaCapabilityMessages(capabilities: AdminMediaCapabilities): string[] {
  const messages = [MEDIA_FORMAT_NOTICE, ...capabilities.messages]
  if (capabilities.canEncodeAvif) {
    messages.push(trAdmin('AVIF sera utilisé uniquement lorsqu’il produit un fichier plus petit que WebP.'))
  }
  if (!capabilities.hasCanvas2D) {
    messages.push(trAdmin('Ce navigateur ne peut pas préparer d’images localement : le dépôt est désactivé.'))
  }
  return [...new Set(messages)]
}
