import { describe, expect, it } from 'vitest'
import {
  analyticsEventForHref,
  isMenuPath,
  isValidGa4MeasurementId,
  shouldEnableAnalytics,
} from '../src/lib/public/analytics'

describe('public analytics safety gates', () => {
  it('remains disabled without an approved production Measurement ID', () => {
    expect(shouldEnableAnalytics({ measurementId: '', environment: 'production', mock: false })).toBe(false)
    expect(shouldEnableAnalytics({ measurementId: 'G-EXAMPLE', environment: 'staging', mock: false })).toBe(false)
  })

  it('accepts only GA4-shaped Measurement IDs', () => {
    expect(isValidGa4MeasurementId('G-ABC123')).toBe(true)
    expect(isValidGa4MeasurementId('UA-12345')).toBe(false)
    expect(isValidGa4MeasurementId('G-')).toBe(false)
  })

  it('allows a network-free mock in non-production environments', () => {
    expect(shouldEnableAnalytics({ measurementId: '', environment: 'staging', mock: true })).toBe(true)
  })

  it('maps only approved public interactions to analytics events', () => {
    expect(analyticsEventForHref('tel:+212609470316')).toBe('call_click')
    expect(analyticsEventForHref('https://glovoapp.com/fr/ma/agadir/store')).toBe('glovo_click')
    expect(analyticsEventForHref('https://wa.me/212609470316')).toBe('whatsapp_click')
    expect(analyticsEventForHref('https://instagram.com/example')).toBe('instagram_click')
    expect(analyticsEventForHref('https://maps.app.goo.gl/example')).toBe('directions_click')
    expect(analyticsEventForHref('/en', true)).toBe('language_switch')
  })

  it('recognizes localized menu routes', () => {
    expect(isMenuPath('/menu')).toBe(true)
    expect(isMenuPath('/en/menu')).toBe(true)
    expect(isMenuPath('/ar/menu/')).toBe(true)
    expect(isMenuPath('/en')).toBe(false)
  })
})
