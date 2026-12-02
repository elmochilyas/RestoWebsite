export const SUPPORTED_LOCALES = ['fr', 'en', 'ar'] as const
export type LocaleCode = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: LocaleCode = 'fr'

export const LOCALE_METADATA: Record<
  LocaleCode,
  { nativeName: string; direction: 'ltr' | 'rtl'; routePrefix: string; published: boolean }
> = {
  fr: { nativeName: 'Français', direction: 'ltr', routePrefix: '/', published: true },
  en: { nativeName: 'English', direction: 'ltr', routePrefix: '/en/', published: false },
  ar: { nativeName: 'العربية', direction: 'rtl', routePrefix: '/ar/', published: false },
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
