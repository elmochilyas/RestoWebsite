import { describe, expect, it } from 'vitest'
import { PERI_PERI_MEASUREMENT_ID, resolvePublicAnalyticsConfig } from '../src/lib/analytics/config'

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
