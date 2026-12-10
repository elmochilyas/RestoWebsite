import type { CloudflareEnv } from './types'

function newCorrelationId(): string {
  return crypto.randomUUID()
}

/**
 * Best-effort cache invalidation through the public Worker's protected hook.
 * The shared secret is read only from the Worker binding and is never logged,
 * reflected, or included in a client bundle. Missing configuration is valid:
 * fresh public renders still read the authoritative D1/R2/KV publication state.
 */
export async function requestPublicRevalidation(env: CloudflareEnv, version: number): Promise<void> {
  if (!env.PUBLIC_WORKER || !env.ADMIN_REVALIDATION_TOKEN || !env.PUBLIC_SITE_URL) return
  const url = new URL('/__admin/revalidate', env.PUBLIC_SITE_URL)
  const response = await env.PUBLIC_WORKER.fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-admin-service-token': env.ADMIN_REVALIDATION_TOKEN,
      'x-correlation-id': newCorrelationId(),
    },
    body: JSON.stringify({ version }),
  })
  if (!response.ok) {
    throw new Error(`Revalidation publique impossible (${response.status}).`)
  }
}

/**
 * Explicit revocation requests purge only exact immutable media URLs. Browser
 * and third-party caches may already hold a copy; deletion of the R2 object
 * ensures every fresh request fails and no new copy can be served.
 */
export async function requestMediaRevocation(env: CloudflareEnv, publicKeys: string[]): Promise<void> {
  if (publicKeys.length === 0) return
  if (!env.PUBLIC_WORKER || !env.ADMIN_REVALIDATION_TOKEN || !env.PUBLIC_SITE_URL) return
  const url = new URL('/__admin/revalidate', env.PUBLIC_SITE_URL)
  const response = await env.PUBLIC_WORKER.fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-admin-service-token': env.ADMIN_REVALIDATION_TOKEN,
      'x-correlation-id': newCorrelationId(),
    },
    body: JSON.stringify({
      mediaPaths: publicKeys
        .filter((key) => /^public\/media\/[a-z0-9-]+\/v\d+\/[a-z0-9-]+\.[a-z0-9]+$/.test(key))
        .slice(0, 32)
        .map((key) => `/media/${key}`),
    }),
  })
  if (!response.ok) {
    throw new Error(`Révocation du cache média impossible (${response.status}).`)
  }
}
