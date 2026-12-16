export const SUPPORTED_LOCALES = ['fr', 'en', 'ar'] as const
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number]

/** Default locale for admin/content workflows. Public routing uses PUBLIC_DEFAULT_LOCALE. */
export const DEFAULT_LOCALE: LocaleCode = 'fr'
export const PUBLIC_DEFAULT_LOCALE: LocaleCode = 'en'

export const LOCALE_METADATA: Record<
  LocaleCode,
  { nativeName: string; direction: 'ltr' | 'rtl'; routePrefix: string; published: boolean }
> = {
  fr: { nativeName: 'Français', direction: 'ltr', routePrefix: '/fr/', published: true },
  en: { nativeName: 'English', direction: 'ltr', routePrefix: '/', published: true },
  ar: { nativeName: 'العربية', direction: 'rtl', routePrefix: '/ar/', published: true },
}

export function isSupportedLocale(value: string): value is LocaleCode {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function assertSupportedLocale(value: string): LocaleCode {
  if (!isSupportedLocale(value)) {
    throw new Error(`Langue non prise en charge: ${value}`)
  }
  return value
}
