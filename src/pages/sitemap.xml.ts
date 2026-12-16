import type { APIRoute } from 'astro'
import { PUBLIC_DEFAULT_LOCALE } from '../lib/contracts/locales'
import { localizePath } from '../lib/i18n'
import { getPublicSiteContent } from '../lib/public/site-content'
import { isPublicRoute, resolvePublicOrigin } from '../lib/public/site-url'

export const prerender = false

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;',
  })[character]!)
}

export const GET: APIRoute = async () => {
  const configured = resolvePublicOrigin()
  if (!configured || !configured.production) {
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"></urlset>',
      {
        status: 200,
        headers: {
          'content-type': 'application/xml; charset=utf-8',
          'cache-control': 'no-store, max-age=0',
          'x-robots-tag': 'noindex, nofollow',
        },
      },
    )
  }

  const defaultSite = await getPublicSiteContent(PUBLIC_DEFAULT_LOCALE)
  const publishedLocales = defaultSite.supportedLocales
  const lastmod = defaultSite.publishedAt ? new Date(defaultSite.publishedAt).toISOString() : undefined

  const localizedSites = await Promise.all(
    publishedLocales.map(async (locale) => ({
      locale,
      site: locale === PUBLIC_DEFAULT_LOCALE ? defaultSite : await getPublicSiteContent(locale),
    })),
  )

  const urlEntries: string[] = []
  const basePages: Array<'home' | 'menu'> = ['home', 'menu']

  for (const pageKey of basePages) {
    const basePath = pageKey === 'menu' ? '/menu' : '/'
    const indexableAlternates = localizedSites
      .filter(({ site }) => {
        const page = site.seo[pageKey]
        return page.robots === 'index, follow'
      })
      .map(({ locale }) => ({
        locale,
        path: localizePath(basePath, locale),
      }))
      .filter((item) => isPublicRoute(item.path))

    for (const current of indexableAlternates) {
      const loc = new URL(current.path, configured.origin).toString()
      const xhtmlLinks = indexableAlternates
        .map((alt) => {
          const href = new URL(alt.path, configured.origin).toString()
          return `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.locale)}" href="${escapeXml(href)}" />`
        })
        .join('\n')
      const defaultAlt = indexableAlternates.find((alt) => alt.locale === PUBLIC_DEFAULT_LOCALE) ?? indexableAlternates[0]
      const xDefaultLine = defaultAlt
        ? `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(new URL(defaultAlt.path, configured.origin).toString())}" />`
        : ''
      urlEntries.push(
        `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}\n${xhtmlLinks}${xDefaultLine}\n  </url>`,
      )
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urlEntries.join('\n')}\n</urlset>\n`
  return new Response(xml, {
    status: 200,
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  })
}
