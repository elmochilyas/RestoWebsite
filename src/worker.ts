import { handle } from '@astrojs/cloudflare/handler'
import { applyPublicSecurityHeaders } from './lib/auth/request-security'
import { publicMediaKeyFromPath, readPublishedMediaObject } from './lib/db/media-public'
import { readPointer } from './lib/db/read'
import type { CloudflareEnv } from './lib/db/types'
import { tryClientStaticAsset } from './lib/public/static-assets'

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
  passThroughOnException(): void
}

function sameSecret(left: string, right: string): boolean {
  if (left.length === 0 || right.length === 0) return false
  let difference = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0)
  }
  return difference === 0
}

function protectedJson(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, max-age=0',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  })
}

function canonicalRedirect(request: Request): Response | null {
  const url = new URL(request.url)
  const hostname = url.hostname.toLowerCase()
  const redirectToHttps = url.protocol === 'http:' && hostname === 'periperi.ma'
  const redirectToApex = hostname === 'www.periperi.ma'
  const normalizedPath = url.pathname
  const legacyEnglishTarget =
    normalizedPath === '/en' || normalizedPath === '/en/'
      ? '/'
      : normalizedPath === '/en/menu' || normalizedPath === '/en/menu/'
        ? '/menu'
        : null
  if (!redirectToHttps && !redirectToApex && !legacyEnglishTarget) return null

  if (redirectToApex) url.hostname = 'periperi.ma'
  if (redirectToHttps || redirectToApex) url.protocol = 'https:'
  if (legacyEnglishTarget) url.pathname = legacyEnglishTarget
  const cacheControl = 'no-store'
  return new Response(null, {
    status: 301,
    headers: {
      location: url.toString(),
      'cache-control': cacheControl,
      'cloudflare-cdn-cache-control': cacheControl,
    },
  })
}

/**
 * Public Worker wrapper. Astro pages render from the authoritative snapshot;
 * this single protected hook lets the admin Worker invalidate cached HTML
 * after a verified publication. No public data or admin state is exposed.
 */
export default {
  async fetch(request: Request, env: CloudflareEnv, context: ExecutionContextLike): Promise<Response> {
    const redirect = canonicalRedirect(request)
    if (redirect) return redirect

    const url = new URL(request.url)
    const mediaKey = publicMediaKeyFromPath(url.pathname)
    if (mediaKey) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return protectedJson('Méthode non autorisée.', 405)
      }
      const object = await readPublishedMediaObject(env, mediaKey)
      if (!object) return protectedJson('Ressource introuvable.', 404)
      const headers = new Headers({
        'content-type': object.contentType,
        'cache-control': 'public, max-age=31536000, immutable',
        etag: `"${object.sha256}"`,
        'x-content-type-options': 'nosniff',
      })
      return applyPublicSecurityHeaders(
        new Response(request.method === 'HEAD' ? null : (object.bytes.buffer as ArrayBuffer), {
          status: 200,
          headers,
        }),
        env.APP_ENV ?? 'production',
      )
    }

    if (url.pathname !== '/__admin/revalidate') {
      const asset = await tryClientStaticAsset(request, env)
      if (asset) return applyPublicSecurityHeaders(asset, env.APP_ENV ?? 'production')
      const response = await handle(
        request,
        env as unknown as Parameters<typeof handle>[1],
        context as unknown as Parameters<typeof handle>[2],
      )
      return applyPublicSecurityHeaders(response, env.APP_ENV ?? 'production')
    }

    if (request.method !== 'POST') {
      return protectedJson('Méthode non autorisée.', 405)
    }
    const expectedToken = env.ADMIN_REVALIDATION_TOKEN ?? ''
    const suppliedToken = request.headers.get('x-admin-service-token') ?? ''
    if (!sameSecret(suppliedToken, expectedToken)) {
      return protectedJson('Requête refusée.', 401)
    }
    if (!/^application\/json(?:\s*;|$)/.test((request.headers.get('content-type') ?? '').toLowerCase())) {
      return protectedJson('Requête refusée.', 400)
    }
    const rawBody = await request.text()
    if (new TextEncoder().encode(rawBody).byteLength > 4096) {
      return protectedJson('Requête refusée.', 413)
    }
    let body: { version?: unknown; mediaPaths?: unknown }
    try {
      body = JSON.parse(rawBody) as { version?: unknown; mediaPaths?: unknown }
    } catch {
      return protectedJson('Requête refusée.', 400)
    }
    const hasVersion = body.version !== undefined
    const mediaPaths = Array.isArray(body.mediaPaths)
      ? body.mediaPaths.filter(
          (path): path is string =>
            typeof path === 'string' && publicMediaKeyFromPath(path) !== null,
        ).slice(0, 32)
      : []
    if (!hasVersion && mediaPaths.length === 0) {
      return protectedJson('Requête refusée.', 400)
    }
    if (hasVersion) {
      if (!Number.isSafeInteger(body.version) || Number(body.version) < 1) {
        return protectedJson('Requête refusée.', 400)
      }
      const pointer = await readPointer(env)
      if (!pointer || pointer.version !== body.version) {
        return protectedJson('Version de publication invalide.', 409)
      }
    }

    try {
      const cache = (caches as unknown as { default: Cache }).default
      const paths = [
        ...new Set([
          '/',
          '/menu',
          '/en',
          '/en/menu',
          '/fr',
          '/fr/menu',
          '/ar',
          '/ar/menu',
          '/sitemap.xml',
          '/robots.txt',
          ...mediaPaths,
        ]),
      ]
      await Promise.all(
        paths.map((path) => cache.delete(new Request(new URL(path, request.url).toString()))),
      )
    } catch {
      // Cache invalidation is best-effort; fresh renders read the new pointer.
    }

    return protectedJson('ok', 200)
  },
}
