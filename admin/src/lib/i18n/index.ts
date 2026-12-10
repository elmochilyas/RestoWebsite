import { ADMIN_UI_DICTIONARIES, type AdminLocaleCode, type AdminUiDictionary } from './dictionaries'
import { ADMIN_DEFAULT_LOCALE, getActiveAdminLocale } from './locale'

export type { AdminLocaleCode, AdminNavKey, AdminUiDictionary } from './dictionaries'
export { ADMIN_UI_DICTIONARIES } from './dictionaries'
export {
  ADMIN_DEFAULT_LOCALE,
  ADMIN_SUPPORTED_LOCALES,
  ADMIN_UI_LOCALE_COOKIE,
  getActiveAdminLocale,
  resolveAdminUiLocale,
} from './locale'
export { ADMIN_RUNTIME_UI_STRINGS, trAdmin, type AdminRuntimeString } from './ui-strings'

export function getAdminDictionary(locale: AdminLocaleCode = ADMIN_DEFAULT_LOCALE): AdminUiDictionary {
  return ADMIN_UI_DICTIONARIES[locale] ?? ADMIN_UI_DICTIONARIES[ADMIN_DEFAULT_LOCALE]
}

export function getActiveAdminDict(): AdminUiDictionary {
  return getAdminDictionary(getActiveAdminLocale())
}
