export class RequestSecurityError extends Error {
  constructor(message = 'Requête refusée.') {
    super(message)
    this.name = 'RequestSecurityError'
  }
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const READ_METHODS = new Set(['GET', 'HEAD'])

/** Read-only APIs in Phase 2 accept no request body. */
export const MAX_ADMIN_READ_BODY_BYTES = 16 * 1024

/** Menu edits are small JSON documents; larger requests are rejected early. */
export const MAX_ADMIN_MUTATION_BODY_BYTES = 64 * 1024

/** Optimized uploads only. Originals are capped in the browser before processing. */
export const MAX_MEDIA_UPLOAD_BODY_BYTES = 60 * 1024 * 1024

export function assertAdminReadRequest(request: Request): void {
  if (!READ_METHODS.has(request.method.toUpperCase())) {
    throw new RequestSecurityError('Méthode non autorisée.')
  }
  const declaredLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_ADMIN_READ_BODY_BYTES) {
    throw new RequestSecurityError('Requête trop volumineuse.')
  }
}

function sameOrigin(origin: string, baseUrl: string): boolean {
  try {
    return new URL(origin).origin === new URL(baseUrl).origin
  } catch {
    return false
  }
}

/** Same-origin, JSON-only mutation guard. CORS is intentionally not opened. */
export function assertAdminMutationRequest(request: Request, adminBaseUrl: string): void {
  if (!MUTATION_METHODS.has(request.method.toUpperCase())) {
    throw new RequestSecurityError('Méthode non autorisée.')
  }
  if (!adminBaseUrl) {
    throw new RequestSecurityError('Origine administrative non configurée.')
  }
  const origin = request.headers.get('origin')
  if (!origin || !sameOrigin(origin, adminBaseUrl)) {
    throw new RequestSecurityError('Origine non autorisée.')
  }
  if (!sameOrigin(request.url, adminBaseUrl)) {
    throw new RequestSecurityError('Origine de la requête non autorisée.')
  }
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase()
  if (!/^application\/json(?:\s*;|$)/.test(contentType)) {
    throw new RequestSecurityError('Content-Type invalide.')
  }
  const declaredLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_ADMIN_MUTATION_BODY_BYTES) {
    throw new RequestSecurityError('Requête trop volumineuse.')
  }
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin') {
    throw new RequestSecurityError('Requête cross-site refusée.')
  }
}

/**
 * Binary media objects are uploaded over a separate endpoint. The guard reuses
 * the same origin/CSRF rules while accepting only the exact declared MIME type.
 */
export function assertAdminBinaryUploadRequest(
  request: Request,
  adminBaseUrl: string,
  expectedContentType: string,
): void {
  const method = request.method.toUpperCase()
  if (method !== 'POST' && method !== 'PUT') {
    throw new RequestSecurityError('Méthode non autorisée.')
  }
  if (!adminBaseUrl) {
    throw new RequestSecurityError('Origine administrative non configurée.')
  }
  const origin = request.headers.get('origin')
  if (!origin || !sameOrigin(origin, adminBaseUrl)) {
    throw new RequestSecurityError('Origine non autorisée.')
  }
  if (!sameOrigin(request.url, adminBaseUrl)) {
    throw new RequestSecurityError('Origine de la requête non autorisée.')
  }
  const contentType = (request.headers.get('content-type') ?? '').toLowerCase()
  if (contentType !== expectedContentType.toLowerCase()) {
    throw new RequestSecurityError('Type de fichier invalide.')
  }
  const declaredLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > MAX_MEDIA_UPLOAD_BODY_BYTES) {
    throw new RequestSecurityError('Fichier trop volumineux.')
  }
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin') {
    throw new RequestSecurityError('Requête cross-site refusée.')
  }
}

function isNonProduction(environment: string): boolean {
  return environment === 'local' || environment === 'development' || environment === 'dev'
}

/**
 * Reads a request body with a hard byte cap even when Content-Length is absent
 * or understated. The body is never fully buffered beyond the limit.
 */
export async function readBoundedUtf8(request: Request, maxBytes: number): Promise<string> {
  const declaredLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new RequestSecurityError('Requête trop volumineuse.')
  }
  if (!request.body) return ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let total = 0
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new RequestSecurityError('Requête trop volumineuse.')
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
    return text
  } catch (error) {
    if (error instanceof RequestSecurityError) throw error
    throw new RequestSecurityError('Corps de requête invalide.')
  }
}

/** Binary counterpart of readBoundedUtf8, used by the media upload endpoint. */
export async function readBoundedBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declaredLength = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new RequestSecurityError('Requête trop volumineuse.')
  }
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new RequestSecurityError('Requête trop volumineuse.')
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof RequestSecurityError) throw error
    throw new RequestSecurityError('Corps de requête invalide.')
  }
  const result = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

export function adminSecurityHeaders(
  environment: string,
  contentType = 'application/json; charset=utf-8',
  cspNonce?: string,
): Headers {
  const nonceSource = cspNonce ? ` 'nonce-${cspNonce}'` : ''
  const connectSource = isNonProduction(environment) ? "'self' ws: wss:" : "'self'"
  const headers = new Headers({
    'content-type': contentType,
    'cache-control': 'no-store, max-age=0',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'x-robots-tag': 'noindex, nofollow',
    'referrer-policy': 'no-referrer',
    'cross-origin-resource-policy': 'same-origin',
    'cross-origin-opener-policy': 'same-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    vary: 'Origin',
    'content-security-policy':
      `default-src 'self'; script-src 'self'${nonceSource}; ` +
      "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
      `font-src 'self' data:; connect-src ${connectSource}; ` +
      "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  })
  if (!isNonProduction(environment)) {
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains; preload')
  }
  return headers
}

/**
 * Baseline response hardening for public Worker output. The public site has no
 * inline executable scripts; Astro emits external module scripts and scoped CSS.
 */
export function applyPublicSecurityHeaders(response: Response, environment: string): Response {
  const headers = new Headers(response.headers)
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'strict-origin-when-cross-origin')
  headers.set('x-frame-options', 'DENY')
  headers.set('cross-origin-opener-policy', 'same-origin')
  headers.set('cross-origin-resource-policy', 'same-origin')
  headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()')
  headers.set(
    'content-security-policy',
    "default-src 'self'; script-src 'self' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com; " +
      "object-src 'none'; frame-src https://www.google.com; " +
      "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; " +
      'upgrade-insecure-requests',
  )
  if ((headers.get('content-type') ?? '').toLowerCase().startsWith('text/html')) {
    headers.set('cache-control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300')
    headers.set('cloudflare-cdn-cache-control', 'public, s-maxage=60, stale-while-revalidate=300')
  }
  if (!isNonProduction(environment)) {
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains; preload')
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export function jsonResponse(
  body: unknown,
  status: number,
  environment: string,
  extraHeaders?: HeadersInit,
): Response {
  const headers = adminSecurityHeaders(environment)
  if (extraHeaders) {
    for (const [key, value] of new Headers(extraHeaders)) {
      headers.set(key, value)
    }
  }
  return new Response(JSON.stringify(body), { status, headers })
}

export function htmlResponse(
  body: string,
  status: number,
  environment: string,
  cspNonce?: string,
): Response {
  return new Response(body, {
    status,
    headers: adminSecurityHeaders(environment, 'text/html; charset=utf-8', cspNonce),
  })
}
