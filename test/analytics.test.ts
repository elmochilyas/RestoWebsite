import { describe, expect, it } from 'vitest'
import { PERI_PERI_MEASUREMENT_ID, resolvePublicAnalyticsConfig } from '../src/lib/analytics/config'
import { buildPageLocation, classifyLinkEvent, isMenuPath, resetAnalyticsState } from '../src/scripts/analytics'

describe('public analytics configuration', () => {
  it('enables only the dedicated production Peri Peri stream', () => {
    expect(resolvePublicAnalyticsConfig({
      APP_ENV: 'production',
      PUBLIC_ANALYTICS_ENABLED: 'true',
      PUBLIC_ANALYTICS_MEASUREMENT_ID: PERI_PERI_MEASUREMENT_ID,
    })).toEqual({ enabled: true, measurementId: PERI_PERI_MEASUREMENT_ID })
  })

  it('fails closed for local, disabled, missing or other-property configuration', () => {
    const cases = [
      { APP_ENV: 'local', PUBLIC_ANALYTICS_ENABLED: 'true', PUBLIC_ANALYTICS_MEASUREMENT_ID: PERI_PERI_MEASUREMENT_ID },
      { APP_ENV: 'production', PUBLIC_ANALYTICS_ENABLED: 'false', PUBLIC_ANALYTICS_MEASUREMENT_ID: PERI_PERI_MEASUREMENT_ID },
      { APP_ENV: 'production', PUBLIC_ANALYTICS_ENABLED: 'true', PUBLIC_ANALYTICS_MEASUREMENT_ID: '' },
      { APP_ENV: 'production', PUBLIC_ANALYTICS_ENABLED: 'true', PUBLIC_ANALYTICS_MEASUREMENT_ID: 'G-KARTIEXAMPLE' },
    ]

    for (const input of cases) expect(resolvePublicAnalyticsConfig(input)).toEqual({ enabled: false, measurementId: '' })
  })
})

describe('GA4 route and conversion event tracking', () => {
  it('matches English, French, and Arabic menu routes for menu_view', () => {
    for (const path of ['/menu', '/menu/', '/en/menu', '/en/menu/', '/fr/menu', '/fr/menu/', '/ar/menu', '/ar/menu/']) {
      expect(isMenuPath(path), `expected ${path} to trigger menu_view`).toBe(true)
    }
    for (const path of ['/', '/fr', '/ar', '/en', '/menu-old', '/about']) {
      expect(isMenuPath(path), `expected ${path} not to trigger menu_view`).toBe(false)
    }
  })

  it('preserves query strings and UTM parameters in page_location', () => {
    expect(buildPageLocation('https://periperi.ma', '/fr/menu', '?utm_source=gbp&utm_medium=organic&utm_campaign=profile'))
      .toBe('https://periperi.ma/fr/menu?utm_source=gbp&utm_medium=organic&utm_campaign=profile')
    expect(buildPageLocation('https://periperi.ma', '', '')).toBe('https://periperi.ma/')
  })

  it('classifies conversion and social links with low-cardinality parameters', () => {
    expect(classifyLinkEvent('https://glovoapp.com/fr/ma/agadir/stores/peri-peri-grill-agadir-bay-agd', { ctaLocation: 'hero' }))
      .toEqual({
        name: 'glovo_click',
        parameters: { cta_location: 'hero', destination: 'glovo', order_platform: 'glovo' },
      })
    expect(classifyLinkEvent('https://maps.app.goo.gl/Kc2EKpU6KKtLf8yj8', { ctaLocation: 'header' }))
      .toEqual({
        name: 'directions_click',
        parameters: { cta_location: 'header', destination: 'maps' },
      })
    expect(classifyLinkEvent('tel:+212609470316', { ctaLocation: 'visit' }))
      .toEqual({
        name: 'phone_click',
        parameters: { cta_location: 'visit', destination: 'tel' },
      })
    expect(classifyLinkEvent('https://wa.me/212609470316', { ctaLocation: 'footer' }))
      .toEqual({
        name: 'whatsapp_click',
        parameters: { cta_location: 'footer', destination: 'whatsapp' },
      })
    expect(classifyLinkEvent('https://www.instagram.com/africanaperiperigrill', { ctaLocation: 'footer' }))
      .toEqual({
        name: 'instagram_click',
        parameters: { cta_location: 'footer', destination: 'instagram' },
      })
    expect(classifyLinkEvent('https://www.facebook.com/periperigrill', { ctaLocation: 'footer' }))
      .toEqual({
        name: 'facebook_click',
        parameters: { cta_location: 'footer', destination: 'facebook' },
      })
    expect(classifyLinkEvent('/fr/menu', { explicitEvent: 'language_switch', targetLocale: 'fr', ctaLocation: 'mobile_drawer' }))
      .toEqual({
        name: 'language_switch',
        parameters: { cta_location: 'mobile_drawer', target_language: 'fr', destination: 'internal' },
      })
    expect(classifyLinkEvent('https://example.com', { ctaLocation: 'page' })).toBeNull()
  })

  it('resets analyticsLoaded safely without forcing duplicate page_view after configuration', () => {
    const preConfigState = { analyticsLoaded: true, pageViewSent: true, scriptInjected: false, configured: false }
    resetAnalyticsState(preConfigState)
    expect(preConfigState).toEqual({ analyticsLoaded: false, pageViewSent: false, scriptInjected: false, configured: false })

    const postConfigState = { analyticsLoaded: true, pageViewSent: true, scriptInjected: true, configured: true }
    resetAnalyticsState(postConfigState)
    expect(postConfigState).toEqual({ analyticsLoaded: false, pageViewSent: true, scriptInjected: true, configured: true })
  })
})
