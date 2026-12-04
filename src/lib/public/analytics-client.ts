import {
  analyticsEventForHref,
  isMenuPath,
  isValidGa4MeasurementId,
  type AnalyticsEventName,
} from './analytics'

type AnalyticsWindow = Window & {
  dataLayer?: unknown[]
  gtag?: (...args: unknown[]) => void
  __PERI_ANALYTICS_EVENTS__?: Array<{ name: AnalyticsEventName | 'page_view'; language: string }>
}

const script = document.querySelector<HTMLScriptElement>('script[data-peri-analytics]')
if (script) {
  const measurementId = script.dataset.measurementId?.trim() ?? ''
  const environment = script.dataset.environment?.trim().toLowerCase() ?? ''
  const mock = script.dataset.mock === 'true'
  const locale = document.documentElement.lang || 'fr'
  const analyticsWindow = window as AnalyticsWindow

  if (mock || (environment === 'production' && isValidGa4MeasurementId(measurementId))) {
    const consentKey = 'peri_analytics_consent'
    const copy = {
      fr: {
        label: 'Préférences de confidentialité',
        text: 'Des mesures d’audience facultatives nous aident à améliorer le site. Aucun suivi publicitaire n’est activé.',
        accept: 'Autoriser les mesures',
        reject: 'Refuser',
      },
      en: {
        label: 'Privacy preferences',
        text: 'Optional audience measurement helps us improve the website. Advertising tracking is not enabled.',
        accept: 'Allow measurement',
        reject: 'Decline',
      },
      ar: {
        label: 'إعدادات الخصوصية',
        text: 'تساعدنا قياسات الاستخدام الاختيارية على تحسين الموقع. لا يتم تفعيل التتبع الإعلاني.',
        accept: 'السماح بالقياس',
        reject: 'رفض',
      },
    }[locale as 'fr' | 'en' | 'ar'] ?? {
      label: 'Privacy preferences',
      text: 'Optional audience measurement helps us improve the website. Advertising tracking is not enabled.',
      accept: 'Allow measurement',
      reject: 'Decline',
    }

    function consent(): string {
      try {
        return window.localStorage.getItem(consentKey) ?? ''
      } catch {
        return ''
      }
    }

    function setConsent(value: 'granted' | 'denied'): void {
      try {
        window.localStorage.setItem(consentKey, value)
      } catch {
        // A storage-blocked browser remains fail-closed.
      }
    }

    function recordMock(name: AnalyticsEventName | 'page_view'): void {
      analyticsWindow.__PERI_ANALYTICS_EVENTS__ ??= []
      analyticsWindow.__PERI_ANALYTICS_EVENTS__.push({ name, language: locale })
      window.dispatchEvent(new CustomEvent('peri-analytics', { detail: { name, language: locale } }))
    }

    function track(name: AnalyticsEventName | 'page_view'): void {
      if (mock) {
        recordMock(name)
        return
      }
      analyticsWindow.gtag?.('event', name, { language: locale })
    }

    function start(): void {
      if (!mock) {
        analyticsWindow.dataLayer ??= []
        analyticsWindow.gtag = (...args: unknown[]) => analyticsWindow.dataLayer?.push(args)
        analyticsWindow.gtag('consent', 'default', { analytics_storage: 'denied' })
        analyticsWindow.gtag('consent', 'update', { analytics_storage: 'granted' })
        const remoteScript = document.createElement('script')
        remoteScript.async = true
        remoteScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`
        document.head.append(remoteScript)
        analyticsWindow.gtag('js', new Date())
        analyticsWindow.gtag('config', measurementId, {
          send_page_view: false,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
        })
      }

      track('page_view')
      if (isMenuPath(window.location.pathname)) track('menu_view')
    }

    function attachEventTracking(): void {
      document.body.addEventListener('click', (event) => {
        const target = event.target instanceof Element ? event.target.closest('a') : null
        if (!target) return
        const name = analyticsEventForHref(
          target.getAttribute('href') ?? '',
          target.hasAttribute('hreflang'),
        )
        if (name) track(name)
      })
    }

    function renderConsent(): void {
      const panel = document.createElement('section')
      panel.dataset.periAnalyticsConsent = ''
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-labelledby', 'peri-analytics-consent-title')
      panel.innerHTML = `
        <div data-peri-analytics-consent-copy>
          <h2 id="peri-analytics-consent-title">${copy.label}</h2>
          <p>${copy.text}</p>
        </div>
        <div data-peri-analytics-consent-actions>
          <button type="button" data-peri-analytics-reject>${copy.reject}</button>
          <button type="button" data-peri-analytics-accept>${copy.accept}</button>
        </div>
      `
      const close = (value: 'granted' | 'denied') => {
        setConsent(value)
        panel.remove()
        if (value === 'granted') start()
      }
      panel.querySelector('[data-peri-analytics-reject]')?.addEventListener('click', () => close('denied'))
      panel.querySelector('[data-peri-analytics-accept]')?.addEventListener('click', () => close('granted'))
      document.body.append(panel)
    }

    if (consent() === 'granted') {
      start()
      attachEventTracking()
    } else if (consent() === '') {
      renderConsent()
      document.body.addEventListener('click', (event) => {
        if (consent() !== 'granted') return
        const target = event.target instanceof Element ? event.target.closest('a') : null
        if (!target) return
        const name = analyticsEventForHref(target.getAttribute('href') ?? '', target.hasAttribute('hreflang'))
        if (name) track(name)
      })
    }
  }
}
