import { PUBLIC_DEFAULT_LOCALE, isSupportedLocale, LOCALE_METADATA, type LocaleCode } from '../contracts/locales'
import { PUBLIC_UI_DICTIONARIES } from './dictionaries'
import type { PublicUiDictionary } from './types'

export type { PublicUiDictionary } from './types'
export { PUBLIC_UI_DICTIONARIES } from './dictionaries'

export function getPublicDictionary(locale: LocaleCode = PUBLIC_DEFAULT_LOCALE): PublicUiDictionary {
  return PUBLIC_UI_DICTIONARIES[locale] ?? PUBLIC_UI_DICTIONARIES[PUBLIC_DEFAULT_LOCALE]
}

export function getLocaleDirection(locale: LocaleCode = PUBLIC_DEFAULT_LOCALE): 'ltr' | 'rtl' {
  return LOCALE_METADATA[locale]?.direction ?? 'ltr'
}

/**
 * Strips any `/fr`, `/en` or `/ar` prefix and normalizes to `/` or `/menu`.
 */
export function stripLocalePrefix(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (clean === '/fr' || clean === '/en' || clean === '/ar') return '/'
  if (clean.startsWith('/fr/')) return clean.slice(3) || '/'
  if (clean.startsWith('/en/')) return clean.slice(3) || '/'
  if (clean.startsWith('/ar/')) return clean.slice(3) || '/'
  return clean
}

export function resolveLocaleFromPath(pathname: string): LocaleCode {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (clean === '/fr' || clean.startsWith('/fr/')) return 'fr'
  if (clean === '/en' || clean.startsWith('/en/')) return 'en'
  if (clean === '/ar' || clean.startsWith('/ar/')) return 'ar'
  return PUBLIC_DEFAULT_LOCALE
}

export function parseRouteLocaleParam(param: string | undefined): LocaleCode | null {
  if (!param) return null
  return isSupportedLocale(param) ? param : null
}

/**
 * Builds a localized public path preserving `/` or `/menu` and optional `#hash`.
 * Example: localizePath('/#story', 'ar') -> '/ar#story'
 *          localizePath('/menu', 'en') -> '/menu'
 *          localizePath('/menu', 'fr') -> '/fr/menu'
 *          localizePath('/en/menu', 'fr') -> '/fr/menu'
 */
export function localizePath(path: string, locale: LocaleCode): string {
  const [rawPath, hashPart] = path.split('#')
  const [pathnameOnly, queryPart] = (rawPath || '/').split('?')
  const base = stripLocalePrefix(pathnameOnly || '/')
  const normalizedBase = base === '/menu' ? '/menu' : '/'
  let localized: string
  if (locale === PUBLIC_DEFAULT_LOCALE) {
    localized = normalizedBase
  } else {
    localized = normalizedBase === '/' ? `/${locale}` : `/${locale}${normalizedBase}`
  }
  const query = queryPart ? `?${queryPart}` : ''
  const hash = hashPart ? `#${hashPart}` : ''
  return `${localized}${query}${hash}`
}

export function formatMadPrice(priceMad: number, locale: LocaleCode): string {
  const dict = getPublicDictionary(locale)
  const formatted = Number.isInteger(priceMad)
    ? String(priceMad)
    : priceMad.toFixed(2).replace(/\.00$/, '')
  return `${formatted} ${dict.common.currencyUnit}`
}
