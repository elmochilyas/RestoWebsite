import {
  AdminAccessConfigurationError,
  readAdminAccessSettings,
  type AdminAccessSettings,
} from '../contracts/admin-access'
import type { AdminServerLocale } from './server-copy'

export interface AdminRuntimeSettings extends AdminAccessSettings {
  adminBaseUrl: string
  publicSiteUrl: string
  authMode: 'application' | 'cloudflare-access'
  /** Interface language for this request; independent from edited content language. */
  uiLocale?: AdminServerLocale
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

function normalizedUrl(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '')
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function isLocalUrl(value: string): boolean {
  try {
    return LOCAL_HOSTNAMES.has(new URL(value).hostname)
  } catch {
    return false
  }
}

/**
 * Runtime configuration is read from Worker bindings on every request. Secrets
 * are never bundled into the admin client. Production fails closed when the
 * selected authentication mode or HTTPS admin origin is not configured.
 */
export function readAdminRuntimeSettings(
  raw: Record<string, string | undefined>,
): AdminRuntimeSettings {
  const access = readAdminAccessSettings(raw)
  const adminBaseUrl = normalizedUrl(raw.ADMIN_BASE_URL)
  const publicSiteUrl = normalizedUrl(raw.PUBLIC_SITE_URL) || 'http://localhost:4321'
  const configuredAuthMode = (raw.AUTH_MODE ?? '').trim().toLowerCase()
  if (configuredAuthMode && configuredAuthMode !== 'application' && configuredAuthMode !== 'cloudflare-access') {
    throw new AdminAccessConfigurationError('Mode d’authentification administrative invalide.')
  }
  const authMode = configuredAuthMode === 'application' ? 'application' : 'cloudflare-access'

  if (access.environment === 'staging' || access.environment === 'production') {
    if (!adminBaseUrl || !isHttpsUrl(adminBaseUrl)) {
      throw new AdminAccessConfigurationError(
        'Administration indisponible: origine HTTPS administrative non configurée.',
      )
    }
  }

  return {
    ...access,
    authMode,
    // A bypass can never be used from a public preview, workers.dev, or any
    // non-loopback origin, even if APP_ENV is mistakenly set to development.
    allowDevAuthBypass: access.allowDevAuthBypass && isLocalUrl(adminBaseUrl),
    adminBaseUrl,
    publicSiteUrl,
  }
}

/** Returns the selected authentication mode's validated logout URL. */
export function accessLogoutUrl(settings: AdminRuntimeSettings): string | null {
  if (settings.authMode === 'application') return settings.adminBaseUrl ? `${settings.adminBaseUrl}/logout` : '/logout'
  if (!settings.accessTeamDomain || !settings.adminBaseUrl) return null
  const url = new URL(`https://${settings.accessTeamDomain}/cdn-cgi/access/logout`)
  url.searchParams.set('returnTo', settings.adminBaseUrl)
  return url.toString()
}

export function safeReturnPath(request: Request, settings: AdminRuntimeSettings): string {
  try {
    const requestUrl = new URL(request.url)
    const adminUrl = new URL(settings.adminBaseUrl || 'http://localhost')
    if (requestUrl.origin !== adminUrl.origin) return settings.adminBaseUrl || '/'
    return `${requestUrl.pathname}${requestUrl.search}`
  } catch {
    return '/'
  }
}
