import {
  AccessDeniedError,
  authenticateAdminRequest,
  type JwtVerifier,
  type VerifiedAdminIdentity,
} from '../auth/cloudflare-access'
import {
  ApplicationAuthError,
  authenticateApplicationRequest,
} from '../auth/application-auth'
import { AdminAccessConfigurationError } from '../contracts/admin-access'
import {
  adminSecurityHeaders,
  htmlResponse,
  RequestSecurityError,
} from '../auth/request-security'
import type { CloudflareEnv } from '../db/types'
import {
  adminAuthCopy,
  adminServerDirection,
  resolveAdminUiLocale,
  translateAdminMessage,
  type AdminAuthCopy,
  type AdminServerLocale,
} from './server-copy'
import { accessLogoutUrl, safeReturnPath, type AdminRuntimeSettings } from './settings'

export interface AdminPageContext {
  env: CloudflareEnv
  settings: AdminRuntimeSettings
  verifier?: JwtVerifier
}

export type AdminNextHandler = (request: Request) => Promise<Response> | Response

const SPOOFABLE_HEADERS = [
  'cf-access-authenticated-user-email',
  'x-dev-admin-email',
  'x-admin-verified-email',
  'x-admin-auth-source',
  'x-admin-logout-url',
]

export function isAdminApiPath(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/')
}

/** Used when runtime settings cannot be constructed at all. */
export function adminConfigErrorResponse(
  error: unknown,
  request: Request,
  environment: string,
): Response {
  const locale = resolveAdminUiLocale(request)
  const copy = copyForError(error, locale)
  const fallbackSettings: AdminRuntimeSettings = {
    environment: 'local',
    allowedEmails: [],
    accessTeamDomain: '',
    accessAud: '',
    allowDevAuthBypass: false,
    adminBaseUrl: '',
    publicSiteUrl: '',
    authMode: 'cloudflare-access',
    uiLocale: locale,
  }
  return htmlResponse(
    authPageHtml(copy, request, fallbackSettings, locale),
    copy.status,
    environment,
    createCspNonce(),
  )
}

function createCspNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

interface AuthPageCopy extends AdminAuthCopy {
  status: number
}

function copyForError(error: unknown, locale: AdminServerLocale): AuthPageCopy {
  if (error instanceof AdminAccessConfigurationError) {
    return { status: 503, ...adminAuthCopy(locale, 'config') }
  }
  if (error instanceof AccessDeniedError && error.reason === 'email-not-allowed') {
    return { status: 403, ...adminAuthCopy(locale, 'denied') }
  }
  if (error instanceof RequestSecurityError) {
    return { status: 400, ...adminAuthCopy(locale, 'request') }
  }
  return { status: 401, ...adminAuthCopy(locale, 'session') }
}

function authPageHtml(
  copy: AuthPageCopy,
  request: Request,
  settings: AdminRuntimeSettings,
  locale: AdminServerLocale,
): string {
  const retryPath = escapeHtml(safeReturnPath(request, settings))
  const logoutUrl = accessLogoutUrl(settings)
  const retryLabel = escapeHtml(translateAdminMessage(locale, 'Réessayer'))
  const logoutLabel = escapeHtml(translateAdminMessage(locale, 'Se déconnecter de Cloudflare Access'))
  const adminLabel = escapeHtml(translateAdminMessage(locale, 'Administration'))
  const logoutLink = logoutUrl
    ? `<a class="button secondary" href="${escapeHtml(logoutUrl)}">${logoutLabel}</a>`
    : ''

  return `<!doctype html>
<html lang="${locale}" dir="${adminServerDirection(locale)}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(copy.title)} · ${adminLabel}</title>
<style>
:root{color-scheme:light;--paper:#f7f2ea;--ink:#26201b;--muted:#73675e;--red:#b9341f;--line:#e3d9cc;--white:#fffdf9}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--paper);color:var(--ink);font-family:Manrope,system-ui,-apple-system,"Segoe UI",sans-serif;line-height:1.55}
main{width:min(100%,520px);background:var(--white);border:1px solid var(--line);border-radius:18px;padding:32px;box-shadow:0 18px 50px rgba(48,31,20,.08)}
.eyebrow{font-size:.75rem;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:var(--red);margin:0 0 12px}
h1{font-size:clamp(1.7rem,6vw,2.35rem);line-height:1.1;margin:0 0 14px;letter-spacing:-.03em}
p{margin:0 0 24px;color:var(--muted)}
.actions{display:flex;flex-wrap:wrap;gap:12px}
.button{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border-radius:10px;text-decoration:none;font-weight:750;font-size:.94rem}
.button.primary{background:var(--red);color:#fff}.button.secondary{border:1px solid var(--line);color:var(--ink);background:transparent}
a:focus-visible{outline:3px solid var(--red);outline-offset:3px}
@media(max-width:390px){main{padding:24px 20px}.actions{flex-direction:column}.button{width:100%}}
</style>
</head>
<body>
<main>
<p class="eyebrow">${escapeHtml(copy.eyebrow)}</p>
<h1>${escapeHtml(copy.title)}</h1>
<p>${escapeHtml(copy.message)}</p>
<div class="actions">
<a class="button primary" href="${retryPath}">${retryLabel}</a>
${logoutLink}
</div>
</main>
</body>
</html>`
}

function redirectResponse(location: string, environment: string, status = 302): Response {
  const headers = adminSecurityHeaders(environment, 'text/html; charset=utf-8')
  headers.set('location', location)
  return new Response(null, { status, headers })
}

function loginRedirect(request: Request, settings: AdminRuntimeSettings): Response {
  const url = new URL('/login', request.url)
  const returnPath = safeReturnPath(request, settings)
  if (returnPath !== '/' && returnPath !== '/login') url.searchParams.set('returnTo', returnPath)
  return redirectResponse(url.toString(), settings.environment)
}

function passwordChangeRedirect(request: Request, settings: AdminRuntimeSettings): Response {
  const url = new URL('/settings', request.url)
  url.searchParams.set('password', 'required')
  return redirectResponse(url.toString(), settings.environment)
}

function sanitizedRequest(
  request: Request,
  identity: VerifiedAdminIdentity,
  settings: AdminRuntimeSettings,
): Request {
  const headers = new Headers(request.headers)
  for (const name of SPOOFABLE_HEADERS) headers.delete(name)
  headers.set('x-admin-verified-email', identity.email)
  headers.set('x-admin-auth-source', identity.source)
  const logoutUrl = accessLogoutUrl(settings)
  if (logoutUrl) headers.set('x-admin-logout-url', logoutUrl)
  return new Request(request.url, {
    method: request.method,
    headers,
    redirect: 'manual',
  })
}

function withAssetSecurityHeaders(response: Response, settings: AdminRuntimeSettings): Response {
  const contentType = response.headers.get('content-type') || 'application/octet-stream'
  const security = adminSecurityHeaders(settings.environment, contentType)
  const headers = new Headers(response.headers)
  for (const [key, value] of security) headers.set(key, value)
  // Static assets are gated by this Worker, but no admin response is cached by
  // a shared/public cache.
  headers.set('cache-control', 'no-store, max-age=0')
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

/** Adds a CSP nonce to every script tag, including Astro's bundled modules. */
export function applyAdminCspNonce(html: string, nonce: string): string {
  return html
    .replaceAll('__ADMIN_CSP_NONCE__', nonce)
    .replace(/<script(?![^>]*\bnonce=)/gi, `<script nonce="${nonce}"`)
}

async function finalizeHtmlResponse(response: Response, settings: AdminRuntimeSettings, nonce: string): Promise<Response> {
  const html = applyAdminCspNonce(await response.text(), nonce)
  const headers = adminSecurityHeaders(
    settings.environment,
    'text/html; charset=utf-8',
    nonce,
  )
  const location = response.headers.get('location')
  if (location) headers.set('location', location)
  return new Response(html, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

/**
 * Worker-level gate. Every non-API request — pages, client scripts, styles,
 * previews, version URLs, and workers.dev URLs — must pass through here before
 * the Astro handler can run. No application session or cookie is created.
 */
export async function handleAdminPageRequest(
  request: Request,
  context: AdminPageContext,
  next: AdminNextHandler,
): Promise<Response> {
  const nonce = createCspNonce()
  const method = request.method.toUpperCase()
  const locale = resolveAdminUiLocale(request)
  const pathname = new URL(request.url).pathname

  if (context.settings.authMode === 'application' && (pathname === '/login' || pathname === '/logout')) {
    if (method !== 'GET' && method !== 'HEAD') {
      return htmlResponse(authPageHtml(
        copyForError(new RequestSecurityError('Méthode non autorisée.'), locale),
        request,
        context.settings,
        locale,
      ), 405, context.settings.environment, nonce)
    }
    const downstream = await next(request)
    const contentType = downstream.headers.get('content-type') ?? ''
    if (!/^text\/html\b/i.test(contentType)) return withAssetSecurityHeaders(downstream, context.settings)
    return finalizeHtmlResponse(downstream, context.settings, nonce)
  }

  if (method !== 'GET' && method !== 'HEAD') {
    return htmlResponse(authPageHtml(
      copyForError(new RequestSecurityError('Méthode non autorisée.'), locale),
      request,
      context.settings,
      locale,
    ), 405, context.settings.environment, nonce)
  }

  try {
    if (context.settings.authMode === 'application') {
      const identity = await authenticateApplicationRequest(request, context.env.DB)
      if (identity.mustChangePassword && pathname !== '/settings') {
        return passwordChangeRedirect(request, context.settings)
      }
      const downstream = await next(sanitizedRequest(request, identity, context.settings))
      const contentType = downstream.headers.get('content-type') ?? ''
      if (!/^text\/html\b/i.test(contentType)) return withAssetSecurityHeaders(downstream, context.settings)
      return finalizeHtmlResponse(downstream, context.settings, nonce)
    }
    const identity = await authenticateAdminRequest(
      request,
      context.settings,
      context.verifier,
    )
    const downstream = await next(sanitizedRequest(request, identity, context.settings))
    const contentType = downstream.headers.get('content-type') ?? ''
    if (!/^text\/html\b/i.test(contentType)) {
      return withAssetSecurityHeaders(downstream, context.settings)
    }
    return finalizeHtmlResponse(downstream, context.settings, nonce)
  } catch (error) {
    if (context.settings.authMode === 'application' && error instanceof ApplicationAuthError) {
      if (error.reason === 'missing-session' || error.reason === 'invalid-session' || error.reason === 'account-disabled') {
        return loginRedirect(request, context.settings)
      }
      return htmlResponse(authPageHtml(
        copyForError(new RequestSecurityError('Authentification indisponible.'), locale),
        request,
        context.settings,
        locale,
      ), 503, context.settings.environment, nonce)
    }
    const copy = copyForError(error, locale)
    return htmlResponse(authPageHtml(copy, request, context.settings, locale), copy.status, context.settings.environment, nonce)
  }
}
