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

/**
 * Public Worker wrapper. Astro pages render from the authoritative snapshot;
 * this single protected hook lets the admin Worker invalidate cached HTML
 * after a verified publication. No public data or admin state is exposed.
 */
export default {
  async fetch(request: Request, env: CloudflareEnv, context: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url)
    if (env.APP_ENV === 'production') {
      try {
        const canonicalOrigin = new URL(env.PUBLIC_SITE_URL ?? '')
        const redirectHost = `www.${canonicalOrigin.hostname}`
        if (url.hostname.toLowerCase() === redirectHost.toLowerCase()) {
          const redirect = new Response(null, {
            status: 301,
            headers: {
              location: canonicalOrigin.origin + url.pathname + url.search,
              'cache-control': 'no-store, max-age=0',
              'cloudflare-cdn-cache-control': 'no-store',
            },
          })
          return applyPublicSecurityHeaders(redirect, env.APP_ENV ?? 'production')
        }
      } catch {
        // The public origin validation in the application remains fail-closed.
      }
    }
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
