import { createRemoteJWKSet, jwtVerify } from 'jose'
import {
  AdminAccessConfigurationError,
  isEmailAllowed,
  type AdminAccessSettings,
} from '../contracts/admin-access'

export type AccessDeniedReason =
  | 'missing-assertion'
  | 'invalid-assertion'
  | 'email-missing'
  | 'email-not-allowed'

export class AccessDeniedError extends Error {
  constructor(
    message = 'Accès refusé.',
    public readonly reason: AccessDeniedReason = 'invalid-assertion',
  ) {
    super(message)
    this.name = 'AccessDeniedError'
  }
}

export interface VerifiedAdminIdentity {
  email: string
  source: 'cloudflare-access' | 'development' | 'application'
  accountId?: string
  role?: 'restaurant_owner' | 'technical_admin'
  mustChangePassword?: boolean
  sessionId?: string
}

type JosePayload = Record<string, unknown>

export interface JoseVerificationResult {
  payload: JosePayload
}

export type JwtVerifier = (
  token: string,
  options: {
    issuer: string
    audience: string
    algorithms: ['RS256']
    clockTolerance: number
  },
) => Promise<JoseVerificationResult>

export function accessIssuer(settings: AdminAccessSettings): string {
  return `https://${settings.accessTeamDomain}`
}

export function accessJwksUrl(settings: AdminAccessSettings): string {
  return `${accessIssuer(settings)}/cdn-cgi/access/certs`
}

const jwksByIssuer = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

function cachedRemoteJwks(issuer: string): ReturnType<typeof createRemoteJWKSet> {
  const existing = jwksByIssuer.get(issuer)
  if (existing) return existing
  const jwksUrl = accessJwksUrl({
    accessTeamDomain: new URL(issuer).host,
  } as AdminAccessSettings)
  const created = createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 300_000 })
  jwksByIssuer.set(issuer, created)
  return created
}

const defaultJwtVerifier: JwtVerifier = async (token, options) => {
  const jwks = cachedRemoteJwks(options.issuer)
  return jwtVerify(token, jwks, {
    issuer: options.issuer,
    audience: options.audience,
    algorithms: options.algorithms,
    clockTolerance: options.clockTolerance,
  })
}

function normalizeAssertion(value: string | null | undefined): string | null {
  if (!value) return null
  const normalized = value.trim()
  return normalized || null
}

function normalizeClaimEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email || null
}

/**
 * Verifies the signed Cloudflare Access JWT on the server. The spoofable
 * Cf-Access-Authenticated-User-Email header is deliberately ignored.
 */
export async function verifyCloudflareAccessAssertion(
  assertion: string | null | undefined,
  settings: AdminAccessSettings,
  verifier: JwtVerifier = defaultJwtVerifier,
): Promise<VerifiedAdminIdentity> {
  if (!settings.accessTeamDomain || !settings.accessAud) {
    throw new AdminAccessConfigurationError('Cloudflare Access n’est pas configuré.')
  }
  const token = normalizeAssertion(assertion)
  if (!token) {
    throw new AccessDeniedError(
      'Assertion Cloudflare Access manquante.',
      'missing-assertion',
    )
  }

  let result: JoseVerificationResult
  try {
    result = await verifier(token, {
      issuer: accessIssuer(settings),
      audience: settings.accessAud,
      algorithms: ['RS256'],
      clockTolerance: 5,
    })
  } catch {
    throw new AccessDeniedError('Assertion Cloudflare Access invalide.')
  }

  const email = normalizeClaimEmail(result.payload.email)
  if (!email) {
    throw new AccessDeniedError(
      'Adresse administratrice absente de l’assertion.',
      'email-missing',
    )
  }
  if (!isEmailAllowed(settings, email)) {
    throw new AccessDeniedError(
      'Adresse administratrice non autorisée.',
      'email-not-allowed',
    )
  }

  return { email, source: 'cloudflare-access' }
}

/**
 * Development-only fallback. Production never reaches this branch because
 * readAdminAccessSettings() forces allowDevAuthBypass to false in production.
 */
export async function authenticateAdminRequest(
  request: Request,
  settings: AdminAccessSettings,
  verifier: JwtVerifier = defaultJwtVerifier,
): Promise<VerifiedAdminIdentity> {
  if (settings.allowDevAuthBypass) {
    const devEmail = normalizeClaimEmail(request.headers.get('x-dev-admin-email'))
    if (devEmail && isEmailAllowed(settings, devEmail)) {
      return { email: devEmail, source: 'development' }
    }
  }
  return verifyCloudflareAccessAssertion(
    request.headers.get('cf-access-jwt-assertion'),
    settings,
    verifier,
  )
}
