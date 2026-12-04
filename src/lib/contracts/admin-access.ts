const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type AdminEnvironment = 'local' | 'development' | 'staging' | 'production'

export interface AdminAccessSettings {
  environment: AdminEnvironment
  allowedEmails: readonly string[]
  accessTeamDomain: string
  accessAud: string
  allowDevAuthBypass: boolean
}

export class AdminAccessConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminAccessConfigurationError'
  }
}

function normalizeEnvironment(value: string | undefined): AdminEnvironment {
  const normalized = (value ?? '').trim().toLowerCase()
  // Unknown or missing deployment environments fail closed as production. Only
  // explicitly named local environments may relax Access configuration.
  if (normalized === 'local') return 'local'
  if (normalized === 'development' || normalized === 'dev') return 'development'
  if (normalized === 'staging' || normalized === 'stage') return 'staging'
  return 'production'
}

function normalizeAccessTeamDomain(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/\/+$/, '')
}

function parseAllowedEmails(value: string | undefined): string[] {
  if (!value) return []
  const emails = value
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)

  if (emails.some((email) => !EMAIL_PATTERN.test(email) || email.includes('*'))) {
    throw new AdminAccessConfigurationError(
      'La liste des administrateurs contient une adresse invalide ou un joker.',
    )
  }
  return [...new Set(emails)]
}

/**
 * Production administration is fail-closed: exact emails and Cloudflare Access
 * settings must be configured before the admin Worker can start. A development
 * bypass can never be enabled in production, even if the variable is set.
 */
export function readAdminAccessSettings(raw: Record<string, string | undefined>): AdminAccessSettings {
  const environment = normalizeEnvironment(raw.APP_ENV)
  const allowedEmails = parseAllowedEmails(raw.ADMIN_ALLOWED_EMAILS)
  const accessTeamDomain = normalizeAccessTeamDomain(raw.CF_ACCESS_TEAM_DOMAIN)
  const accessAud = (raw.CF_ACCESS_AUD ?? '').trim()
  const isProtectedDeployment = environment === 'staging' || environment === 'production'

  if (isProtectedDeployment) {
    if (allowedEmails.length === 0) {
      throw new AdminAccessConfigurationError(
        'Administration indisponible: aucune adresse administratrice exacte n’est configurée.',
      )
    }
    if (!accessTeamDomain || !accessAud) {
      throw new AdminAccessConfigurationError(
        'Administration indisponible: Cloudflare Access n’est pas configuré.',
      )
    }
  }

  return {
    environment,
    allowedEmails,
    accessTeamDomain,
    accessAud,
    allowDevAuthBypass: !isProtectedDeployment && raw.ALLOW_DEV_AUTH_BYPASS === 'true',
  }
}

export function isEmailAllowed(settings: AdminAccessSettings, email: string | undefined): boolean {
  if (!email) return false
  const normalized = email.trim().toLowerCase()
  return settings.allowedEmails.includes(normalized)
}
