import { handle } from '@astrojs/cloudflare/handler'
import { handleAdminApiRequest } from '../../src/lib/admin/api'
import {
  adminConfigErrorResponse,
  handleAdminPageRequest,
  isAdminApiPath,
} from '../../src/lib/admin/gate'
import { readAdminRuntimeSettings } from '../../src/lib/admin/settings'
import type { CloudflareEnv } from '../../src/lib/db/types'
import { tryClientStaticAsset } from '../../src/lib/public/static-assets'

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
  passThroughOnException(): void
}

export default {
  async fetch(request: Request, env: CloudflareEnv, context: ExecutionContextLike): Promise<Response> {
    const raw = env as unknown as Record<string, string | undefined>
    let settings
    try {
      settings = readAdminRuntimeSettings(raw)
    } catch (error) {
      return adminConfigErrorResponse(error, request, String(env.APP_ENV ?? 'local'))
    }

    const pathname = new URL(request.url).pathname

    if (isAdminApiPath(pathname)) {
      return handleAdminApiRequest(request, { env, settings })
    }

    return handleAdminPageRequest(request, { env, settings }, async (authorizedRequest) => {
      // Vite modules have virtual paths and .ts extensions, so the production
      // asset allowlist cannot identify them. Keep them behind the same gate.
      if (import.meta.env.DEV && env.ASSETS && (
        pathname.startsWith('/@') || pathname.startsWith('/src/') || pathname.startsWith('/node_modules/')
      )) {
        const response = await env.ASSETS.fetch(authorizedRequest.url)
        if (response.status !== 404) return response
      }
      const asset = await tryClientStaticAsset(authorizedRequest, env)
      if (asset) return asset
      return handle(
        authorizedRequest,
        env as unknown as Parameters<typeof handle>[1],
        context as unknown as Parameters<typeof handle>[2],
      )
    })
  },
}
