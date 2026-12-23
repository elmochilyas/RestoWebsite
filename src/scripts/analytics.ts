const CONSENT_STORAGE_KEY = 'peri.analytics.consent.v1'
const CONSENT_ACCEPTED = 'accepted'
const CONSENT_REJECTED = 'rejected'
const PRODUCTION_HOSTNAME = 'periperi.ma'
const MENU_ROUTE_PATTERN = /^\/(?:en\/|fr\/|ar\/)?menu\/?$/

export type AnalyticsEventName =
  | 'page_view'
  | 'menu_view'
  | 'glovo_click'
  | 'whatsapp_click'
  | 'phone_click'
  | 'directions_click'
  | 'instagram_click'
  | 'facebook_click'
  | 'language_switch'
  | 'review_click'

type Gtag = (...args: unknown[]) => void

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
  }
}

const state = {
  analyticsLoaded: false,
  pageViewSent: false,
  scriptInjected: false,
  configured: false,
}
let liveGtag: Gtag | null = null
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

export function isMenuPath(pathname: string): boolean {
  return MENU_ROUTE_PATTERN.test(pathname)
}

export function buildPageLocation(origin: string, pathname: string, search = ''): string {
  return `${origin}${pathname || '/'}${search}`
}

function pageLocation(): string {
  return buildPageLocation(window.location.origin, pagePath(), window.location.search)
}

export function resetAnalyticsState(target: {
  analyticsLoaded: boolean
  pageViewSent: boolean
  scriptInjected?: boolean
  configured?: boolean
}): void {
  target.analyticsLoaded = false
  // Only allow page_view/menu_view to send again if gtag was never configured on
  // this document. Preserving pageViewSent after first load prevents duplicate
  // page views on revoke -> re-accept within the same page session.
  if (!target.configured) target.pageViewSent = false
}

function sendEvent(name: AnalyticsEventName, parameters: Record<string, string> = {}): void {
  if (!state.analyticsLoaded || typeof window.gtag !== 'function') return
  const debugParameters = new URLSearchParams(window.location.search).has('gtm_debug')
  window.gtag('event', name, {
    ...parameters,
    page_path: pagePath(),
    language: locale(),
    ...(debugParameters ? { debug_mode: true } : {}),
  })
}

function sendPageEvents(): void {
  if (state.pageViewSent) return
  state.pageViewSent = true
  sendEvent('page_view', {
    page_location: pageLocation(),
    page_title: document.title,
  })
  if (isMenuPath(pagePath())) sendEvent('menu_view')
}

function loadAnalytics(): void {
  if (state.analyticsLoaded || !isEnabled() || readConsent() !== CONSENT_ACCEPTED) return
  const measurementId = document.documentElement.dataset.analyticsMeasurementId
  if (!measurementId) return

  // Re-accepting after a revoke in the same page session must reuse the
  // existing gtag runtime and config without injecting a duplicate script tag,
  // replaying stale dataLayer entries, or firing a second page_view/menu_view.
  if (state.scriptInjected && state.configured && liveGtag) {
    window.gtag = liveGtag
    window.gtag('consent', 'update', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
    state.analyticsLoaded = true
    sendPageEvents()
    return
  }

  window.dataLayer = []
  const gtag: Gtag = function gtag(): void { window.dataLayer?.push(arguments) }
  liveGtag = gtag
  window.gtag = gtag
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
  state.configured = true

  if (!state.scriptInjected && !document.querySelector('script[data-peri-analytics="ga4"]')) {
    const script = document.createElement('script')
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`
    script.dataset.periAnalytics = 'ga4'
    document.head.appendChild(script)
    state.scriptInjected = true
  }
  state.analyticsLoaded = true
  sendPageEvents()
}

function unloadAnalytics(): void {
  const activeGtag = typeof window.gtag === 'function' ? window.gtag : liveGtag
  if (activeGtag) {
    activeGtag('consent', 'update', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    })
  }
  if (!state.scriptInjected) {
    document.querySelectorAll<HTMLScriptElement>('script[data-peri-analytics="ga4"]').forEach((script) => script.remove())
    window.dataLayer = []
  }
  deleteAnalyticsCookies()
  resetAnalyticsState(state)
  window.gtag = undefined
}

export function classifyLinkEvent(
  href: string,
  options: {
    explicitEvent?: AnalyticsEventName
    targetLocale?: string
    ctaLocation?: string
  } = {},
): { name: AnalyticsEventName; parameters: Record<string, string> } | null {
  const normalizedHref = href.toLowerCase()
  const baseParams: Record<string, string> = {}
  if (options.ctaLocation) baseParams.cta_location = options.ctaLocation

  if (options.explicitEvent) {
    if (options.targetLocale) baseParams.target_language = options.targetLocale
    if (options.explicitEvent === 'review_click') baseParams.destination = 'google_reviews'
    if (options.explicitEvent === 'language_switch') baseParams.destination = 'internal'
    return {
      name: options.explicitEvent,
      parameters: baseParams,
    }
  }

  if (normalizedHref.startsWith('tel:')) {
    return { name: 'phone_click', parameters: { ...baseParams, destination: 'tel' } }
  }
  if (normalizedHref.includes('glovoapp.com')) {
    return {
      name: 'glovo_click',
      parameters: { ...baseParams, destination: 'glovo', order_platform: 'glovo' },
    }
  }
  if (normalizedHref.includes('wa.me') || normalizedHref.includes('whatsapp.com')) {
    return { name: 'whatsapp_click', parameters: { ...baseParams, destination: 'whatsapp' } }
  }
  if (normalizedHref.includes('instagram.com')) {
    return { name: 'instagram_click', parameters: { ...baseParams, destination: 'instagram' } }
  }
  if (normalizedHref.includes('facebook.com')) {
    return { name: 'facebook_click', parameters: { ...baseParams, destination: 'facebook' } }
  }
  if (normalizedHref.includes('google.com/maps') || normalizedHref.includes('maps.app.goo.gl')) {
    return { name: 'directions_click', parameters: { ...baseParams, destination: 'maps' } }
  }
  return null
}

function resolveCtaLocation(link: HTMLAnchorElement): string {
  const explicit = link.dataset.ctaLocation || link.closest<HTMLElement>('[data-cta-location]')?.dataset.ctaLocation
  if (explicit) return explicit
  if (link.closest('[data-mobile-dock]')) return 'mobile_dock'
  if (link.closest('[data-mobile-dialog]')) return 'mobile_drawer'
  if (link.closest('header')) return 'header'
  if (link.closest('footer')) return 'footer'
  const sectionId = link.closest<HTMLElement>('main section[id]')?.id
  if (sectionId) return sectionId
  return 'page'
}

function eventFromLink(link: HTMLAnchorElement): { name: AnalyticsEventName; parameters: Record<string, string> } | null {
  return classifyLinkEvent(link.getAttribute('href') || '', {
    explicitEvent: link.dataset.analyticsEvent as AnalyticsEventName | undefined,
    targetLocale: link.dataset.analyticsLocale,
    ctaLocation: resolveCtaLocation(link),
  })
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
    if (readConsent() !== CONSENT_ACCEPTED || !state.analyticsLoaded) return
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

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initializeAnalytics, { once: true })
  else initializeAnalytics()
}
