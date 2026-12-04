export const ANALYTICS_EVENTS = [
  'menu_view',
  'glovo_click',
  'call_click',
  'directions_click',
  'whatsapp_click',
  'instagram_click',
  'language_switch',
] as const

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number]

const GA4_MEASUREMENT_ID = /^G-[A-Z0-9]+$/i

export function isValidGa4MeasurementId(value: string): boolean {
  return GA4_MEASUREMENT_ID.test(value.trim())
}

export function shouldEnableAnalytics({
  measurementId,
  environment,
  mock,
}: {
  measurementId: string
  environment: string
  mock: boolean
}): boolean {
  if (mock) return true
  return environment.trim().toLowerCase() === 'production' && isValidGa4MeasurementId(measurementId)
}

export function analyticsEventForHref(
  href: string,
  isLanguageLink = false,
): AnalyticsEventName | null {
  if (isLanguageLink) return 'language_switch'

  const value = href.trim().toLowerCase()
  if (value.startsWith('tel:')) return 'call_click'

  try {
    const url = new URL(value, 'https://periperigrill.ma')
    const host = url.hostname
    if (host === 'glovoapp.com' || host.endsWith('.glovoapp.com')) return 'glovo_click'
    if (host === 'wa.me' || host.endsWith('.wa.me')) return 'whatsapp_click'
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram_click'
    if (host === 'maps.app.goo.gl' || host === 'maps.google.com') {
      return 'directions_click'
    }
  } catch {
    return null
  }

  return null
}

export function isMenuPath(pathname: string): boolean {
  return pathname === '/menu' || /^\/(en|ar)\/menu\/?$/.test(pathname)
}
