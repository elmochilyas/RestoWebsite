import type { APIRoute } from 'astro'
import { resolvePublicOrigin } from '../lib/public/site-url'

export const prerender = false

export const GET: APIRoute = () => {
  const configured = resolvePublicOrigin()
  if (!configured || !configured.production) {
    return new Response('User-agent: *\nDisallow: /\n', {
      status: 200,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store, max-age=0',
        'x-robots-tag': 'noindex, nofollow',
      },
    })
  }
  const sitemap = new URL('/sitemap.xml', configured.origin).toString()
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${sitemap}\n`, {
    status: 200,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  })
}
