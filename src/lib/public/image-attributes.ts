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

/** Responsive fallbacks for bundled stand-in media when a publication has no CMS variants. */
export function localImageSources(slug: string, widths: readonly number[] = [320, 640, 960, 1280]): ResponsiveSource[] {
  return widths.map((width) => ({
    src: `/media/legacy/${slug}-${width}.webp`,
    width,
    height: null,
    mimeType: 'image/webp',
  }))
}

export const MENU_IMAGE_SIZES = '(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw'
export const GALLERY_IMAGE_SIZES = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw'
export const HERO_IMAGE_SIZES = '100svw'

/** Homepage slots, expressed as the CSS width the image actually occupies. */
export const FEATURED_PLATTER_IMAGE_SIZES = '(min-width: 1024px) min(calc(60svw - 58px), 733px), (min-width: 768px) calc(60svw - 38px), (min-width: 640px) calc(100svw - 64px), calc(100svw - 42px)'
export const FEATURED_DISH_IMAGE_SIZES = '(min-width: 1280px) 33vw, (min-width: 1024px) calc((100svw - 144px) / 3), (min-width: 640px) calc(40svw - 26px), calc(100svw - 42px)'
export const FLAVOR_IMAGE_SIZES = '(min-width: 1280px) 200px, (min-width: 1024px) 18vw, (min-width: 640px) 210px, 195px'
export const CATEGORY_IMAGE_SIZES = '(min-width: 1280px) 88px, (min-width: 768px) 80px, (min-width: 640px) 72px, 60px'
