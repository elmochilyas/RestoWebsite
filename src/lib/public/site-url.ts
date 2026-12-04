import { env as workerEnv } from 'cloudflare:workers'

export const PUBLIC_ROUTES = ['/', '/menu', '/en', '/en/menu', '/ar', '/ar/menu'] as const

export type PublicRoute = (typeof PUBLIC_ROUTES)[number]

export function isPublicRoute(path: string | null | undefined): path is PublicRoute {
  return (PUBLIC_ROUTES as readonly string[]).includes(path ?? '')
}

export function isProductionEnvironment(environment?: string): boolean {
  const normalized = environment?.trim().toLowerCase()
  return normalized === undefined || normalized === '' || normalized === 'production'
}

export interface PublicOrigin {
  origin: string
  production: boolean
}

/**
 * The configured production origin is the only source of canonical URLs.
 * Missing or unsafe production configuration never falls back to a request
 * host, workers.dev hostname, or developer localhost URL.
 */
export function validatePublicOrigin(
  configured: string | URL | null | undefined,
  environment?: string,
): PublicOrigin | null {
  const production = isProductionEnvironment(environment)
  try {
    const url = new URL(configured?.toString() ?? '')
    if (url.username || url.password) return null
    if (production) {
      if (url.protocol !== 'https:') return null
      if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)) return null
      if (url.hostname.endsWith('.workers.dev')) return null
    }
    if (url.pathname !== '/' && url.pathname !== '') return null
    return { origin: url.origin, production }
  } catch {
    return null
  }
}

export function resolvePublicOrigin(fallback?: string | URL | null): PublicOrigin | null {
  const environment =
    (workerEnv as { APP_ENV?: string } | undefined)?.APP_ENV ??
    (typeof process !== 'undefined' ? process.env.APP_ENV : undefined)
  const configured =
    (workerEnv as { PUBLIC_SITE_URL?: string } | undefined)?.PUBLIC_SITE_URL ??
    (typeof process !== 'undefined' ? process.env.PUBLIC_SITE_URL : undefined) ??
    fallback?.toString() ??
    ''
  return validatePublicOrigin(configured, environment)
}

export function publicUrl(origin: string, path: string): string {
  return isPublicRoute(path) ? new URL(path, origin).toString() : `${origin}/`
}
