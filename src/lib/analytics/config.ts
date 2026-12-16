import type { CloudflareEnv } from '../db/types'

export const PERI_PERI_MEASUREMENT_ID = 'G-XJ5SS9K3BR'

export interface PublicAnalyticsConfig {
  enabled: boolean
  measurementId: string
}

/**
 * Analytics is deliberately fail-closed. The public site may only expose the
 * dedicated Peri Peri Grill stream from the production Worker; KARTI or any
 * other property ID is rejected before it can reach the browser.
 */
export function resolvePublicAnalyticsConfig(env: Pick<CloudflareEnv, 'APP_ENV' | 'PUBLIC_ANALYTICS_ENABLED' | 'PUBLIC_ANALYTICS_MEASUREMENT_ID'>): PublicAnalyticsConfig {
  const measurementId = env.PUBLIC_ANALYTICS_MEASUREMENT_ID?.trim() ?? ''
  const production = (env.APP_ENV ?? '').trim().toLowerCase() === 'production'
  const enabled = production && env.PUBLIC_ANALYTICS_ENABLED?.trim().toLowerCase() === 'true' && measurementId === PERI_PERI_MEASUREMENT_ID

  return {
    enabled,
    measurementId: enabled ? measurementId : '',
  }
}
