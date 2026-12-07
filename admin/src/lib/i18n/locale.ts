import type { AdminLocaleCode } from './dictionaries'

export const ADMIN_SUPPORTED_LOCALES = ['en'] as const
export const ADMIN_DEFAULT_LOCALE: AdminLocaleCode = 'en'
export const ADMIN_UI_LOCALE_COOKIE = 'admin_ui_locale'

export function isAdminLocale(value: string | null | undefined): value is AdminLocaleCode {
  if (!value) return false
  return (ADMIN_SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function resolveAdminUiLocale(request: Request): AdminLocaleCode {
  void request
  return ADMIN_DEFAULT_LOCALE
}

export function getActiveAdminLocale(): AdminLocaleCode {
  return ADMIN_DEFAULT_LOCALE
}
