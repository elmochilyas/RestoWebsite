import type { AdminLocaleCode } from './dictionaries'

export const ADMIN_SUPPORTED_LOCALES = ['fr', 'en', 'ar'] as const
export const ADMIN_DEFAULT_LOCALE: AdminLocaleCode = 'fr'
export const ADMIN_UI_LOCALE_COOKIE = 'admin_ui_locale'

export function isAdminLocale(value: string | null | undefined): value is AdminLocaleCode {
  if (!value) return false
  return (ADMIN_SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function resolveAdminUiLocale(request: Request): AdminLocaleCode {
  const url = new URL(request.url)
  const queryLocale = url.searchParams.get('ui_locale')
  if (isAdminLocale(queryLocale)) {
    return queryLocale
  }
  const cookieHeader = request.headers.get('cookie') ?? ''
  const match = cookieHeader.match(/(?:^|;\s*)admin_ui_locale=([a-z]{2})(?:;|$)/i)
  if (match?.[1] && isAdminLocale(match[1])) {
    return match[1]
  }
  return ADMIN_DEFAULT_LOCALE
}

export function getActiveAdminLocale(): AdminLocaleCode {
  if (typeof document !== 'undefined') {
    const fromData = document.documentElement.dataset.adminLocale
    if (isAdminLocale(fromData)) return fromData
    const fromLang = document.documentElement.lang
    if (isAdminLocale(fromLang)) return fromLang
    const match = document.cookie.match(/(?:^|;\s*)admin_ui_locale=([a-z]{2})(?:;|$)/i)
    if (match?.[1] && isAdminLocale(match[1])) return match[1]
  }
  return ADMIN_DEFAULT_LOCALE
}
