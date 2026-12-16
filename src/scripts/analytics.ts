export {}

const CONSENT_STORAGE_KEY = 'peri.analytics.consent.v1'
const CONSENT_ACCEPTED = 'accepted'
const CONSENT_REJECTED = 'rejected'
const PRODUCTION_HOSTNAME = 'periperi.ma'

type AnalyticsEventName =
  | 'page_view'
  | 'menu_view'
  | 'glovo_click'
  | 'whatsapp_click'
  | 'phone_click'
  | 'directions_click'
  | 'instagram_click'
  | 'language_switch'
  | 'review_click'

type Gtag = (...args: unknown[]) => void

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
  }
}

let analyticsLoaded = false
let pageViewSent = false
let consentRoot: HTMLElement | null = null
let consentBanner: HTMLElement | null = null
let consentReopen: HTMLButtonElement | null = null
let consentManage: HTMLButtonElement | null = null

function isEligibleHost(): boolean {
  return window.location.hostname.toLowerCase() === PRODUCTION_HOSTNAME
}

function isEnabled(): boolean {
  return document.documentElement.dataset.analyticsEnabled === 'true'
    && Boolean(document.documentElement.dataset.analyticsMeasurementId)
    && isEligibleHost()
}

function readConsent(): string | null {
  try {
    return window.localStorage.getItem(CONSENT_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeConsent(value: string): void {
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, value)
  } catch {
    // A blocked storage area must fail closed; the banner remains usable.
  }
}

function deleteAnalyticsCookies(): void {
  const names = document.cookie.split(';').map((part) => part.trim().split('=')[0]).filter((name) => /^_ga(?:$|_)/.test(name))
  for (const name of new Set(names)) {
    document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`
    document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${PRODUCTION_HOSTNAME}; SameSite=Lax`
  }
}

function updateConsentUi(value: string | null): void {
  if (!consentBanner || !consentReopen || !consentManage) return
  const decided = value === CONSENT_ACCEPTED || value === CONSENT_REJECTED
  consentBanner.hidden = decided
  consentManage.hidden = !decided
  consentReopen.hidden = !decided
  if (!decided) consentBanner.removeAttribute('aria-label')
  else consentBanner.setAttribute('aria-label', 'privacy settings')
  consentRoot?.toggleAttribute('data-analytics-consent-decided', decided)
}

function locale(): string {
  return document.documentElement.lang || 'fr'
}

function pagePath(): string {
  return window.location.pathname || '/'
}

function pageLocation(): string {
  return `${window.location.origin}${pagePath()}`
}

function sendEvent(name: AnalyticsEventName, parameters: Record<string, string> = {}): void {
  if (!analyticsLoaded || typeof window.gtag !== 'function') return
  const debugParameters = new URLSearchParams(window.location.search).has('gtm_debug')
  window.gtag('event', name, {
    ...parameters,
    page_path: pagePath(),
    language: locale(),
    ...(debugParameters ? { debug_mode: true } : {}),
  })
}

function sendPageEvents(): void {
  if (pageViewSent) return
  pageViewSent = true
  sendEvent('page_view', {
    page_location: pageLocation(),
    page_title: document.title,
  })
  if (/^\/(?:en\/|ar\/)?menu\/?$/.test(pagePath())) sendEvent('menu_view')
}

function loadAnalytics(): void {
  if (analyticsLoaded || !isEnabled() || readConsent() !== CONSENT_ACCEPTED) return
  const measurementId = document.documentElement.dataset.analyticsMeasurementId
  if (!measurementId) return

  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag(): void { window.dataLayer?.push(arguments) }
  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    wait_for_update: 500,
  })
  window.gtag('consent', 'update', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  })
  window.gtag('js', new Date())
  window.gtag('config', measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    ...(new URLSearchParams(window.location.search).has('gtm_debug') ? { debug_mode: true } : {}),
  })

  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`
  script.dataset.periAnalytics = 'ga4'
  document.head.appendChild(script)
  analyticsLoaded = true
  sendPageEvents()
}

function unloadAnalytics(): void {
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
  }
  document.querySelectorAll<HTMLScriptElement>('script[data-peri-analytics="ga4"]').forEach((script) => script.remove())
  deleteAnalyticsCookies()
  analyticsLoaded = false
  window.gtag = undefined
}

function eventFromLink(link: HTMLAnchorElement): { name: AnalyticsEventName; parameters?: Record<string, string> } | null {
  const explicit = link.dataset.analyticsEvent as AnalyticsEventName | undefined
  if (explicit) {
    return {
      name: explicit,
      parameters: link.dataset.analyticsLocale ? { target_language: link.dataset.analyticsLocale } : undefined,
    }
  }

  const href = (link.getAttribute('href') || '').toLowerCase()
  if (href.startsWith('tel:')) return { name: 'phone_click' }
  if (href.includes('glovoapp.com')) return { name: 'glovo_click' }
  if (href.includes('wa.me') || href.includes('whatsapp.com')) return { name: 'whatsapp_click' }
  if (href.includes('instagram.com')) return { name: 'instagram_click' }
  if (href.includes('google.com/maps') || href.includes('maps.app.goo.gl')) return { name: 'directions_click' }
  return null
}

function setupConsent(): void {
  consentRoot = document.querySelector<HTMLElement>('[data-analytics-consent-root]')
  consentBanner = document.querySelector<HTMLElement>('[data-analytics-consent-banner]')
  consentReopen = document.querySelector<HTMLButtonElement>('[data-analytics-consent-reopen]')
  consentManage = document.querySelector<HTMLButtonElement>('[data-analytics-consent-manage]')
  const accept = document.querySelector<HTMLButtonElement>('[data-analytics-consent-accept]')
  const reject = document.querySelector<HTMLButtonElement>('[data-analytics-consent-reject]')
  if (!consentRoot || !consentBanner || !consentReopen || !consentManage || !accept || !reject) return

  const acceptConsent = () => {
    writeConsent(CONSENT_ACCEPTED)
    updateConsentUi(CONSENT_ACCEPTED)
    loadAnalytics()
  }
  const rejectConsent = () => {
    writeConsent(CONSENT_REJECTED)
    unloadAnalytics()
    updateConsentUi(CONSENT_REJECTED)
  }
  const reopen = () => {
    updateConsentUi(null)
    consentBanner?.querySelector<HTMLButtonElement>('[data-analytics-consent-accept]')?.focus()
  }

  accept.addEventListener('click', acceptConsent)
  reject.addEventListener('click', rejectConsent)
  consentManage.addEventListener('click', reopen)
  consentReopen.addEventListener('click', reopen)
  updateConsentUi(readConsent())
  if (readConsent() === CONSENT_ACCEPTED) loadAnalytics()
}

function setupInteractionTracking(): void {
  document.addEventListener('click', (event) => {
    if (readConsent() !== CONSENT_ACCEPTED || !analyticsLoaded) return
    const target = event.target
    if (!(target instanceof Element)) return
    const link = target.closest<HTMLAnchorElement>('a[href]')
    if (!link) return
    const interaction = eventFromLink(link)
    if (interaction) sendEvent(interaction.name, interaction.parameters)
  }, { passive: true })
}

function initializeAnalytics(): void {
  setupConsent()
  setupInteractionTracking()
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeAnalytics, { once: true })
else initializeAnalytics()
