export interface ResponsiveSource {
  src: string
  width: number
  height: number | null
  mimeType: string
}

export function imageSrcSet(sources: readonly ResponsiveSource[] | undefined): string | undefined {
  if (!sources || sources.length === 0) return undefined
  return sources.map((source) => `${source.src} ${source.width}w`).join(', ')
}

export const MENU_IMAGE_SIZES = '(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw'
export const GALLERY_IMAGE_SIZES = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw'
export const HERO_IMAGE_SIZES = '100vw'
