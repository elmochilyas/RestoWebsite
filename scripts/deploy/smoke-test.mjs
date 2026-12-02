import fs from 'node:fs'
import path from 'node:path'

const publicOrigin = new URL(process.env.PUBLIC_SITE_URL ?? '')
const adminOrigin = new URL(process.env.ADMIN_BASE_URL ?? '')
const environment = process.env.DEPLOY_ENV
if (!['staging', 'production'].includes(environment)) throw new Error('DEPLOY_ENV must be explicit.')

for (const origin of [publicOrigin, adminOrigin]) {
  if (origin.protocol !== 'https:' || origin.port || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Smoke-test URLs must be credential-free HTTPS origins.')
  }
}
if (publicOrigin.origin === adminOrigin.origin) throw new Error('Public and admin origins must differ.')
const accessHost = process.env.CF_ACCESS_TEAM_DOMAIN
if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(accessHost ?? '')) throw new Error('A bare Access team hostname is required.')
const stagingHeaders = environment === 'staging' ? {
  'CF-Access-Client-Id': process.env.STAGING_ACCESS_CLIENT_ID,
  'CF-Access-Client-Secret': process.env.STAGING_ACCESS_CLIENT_SECRET,
} : {}
if (environment === 'staging' && Object.values(stagingHeaders).some((value) => !value)) {
  throw new Error('Staging smoke tests require the dedicated website Access service token.')
}

async function get(url, authenticatedWebsite = false) {
  if (authenticatedWebsite && url.origin !== publicOrigin.origin) throw new Error('Refusing to send website credentials to another origin.')
  return fetch(url, {
    headers: authenticatedWebsite ? stagingHeaders : {},
    redirect: 'manual', signal: AbortSignal.timeout(15_000),
  })
}

async function assertBlocked(url) {
  const response = await get(url)
  if (![302, 303, 307, 308, 401, 403].includes(response.status)) {
    throw new Error(`Private path ${url.pathname} returned HTTP ${response.status}; expected Access login or refusal.`)
  }
  if (response.status >= 300 && response.status < 400) {
    const location = new URL(response.headers.get('location') ?? '', url)
    if (location.protocol !== 'https:' || location.hostname !== accessHost || location.username || location.password || location.port || !location.pathname.startsWith('/cdn-cgi/access/login')) {
      throw new Error(`Private path ${url.pathname} redirected somewhere other than the configured Access login.`)
    }
  }
}

if (environment === 'staging') {
  const files = fs.readdirSync('dist/client/_astro').filter((name) => /\.(js|css)$/.test(name))
  if (!files.length) throw new Error('No built staging website asset available to verify Access coverage.')
  for (const route of ['/', '/en', '/ar', '/menu', '/robots.txt', '/sitemap.xml', `/_astro/${files[0]}`]) {
    await assertBlocked(new URL(route, publicOrigin))
  }
}

const home = await get(publicOrigin, true)
if (home.status !== 200) throw new Error(`Public homepage returned HTTP ${home.status}.`)
const homeHtml = await home.text()
if (!homeHtml.includes(publicOrigin.origin) || homeHtml.includes('.workers.dev')) {
  throw new Error('Public homepage does not use the configured canonical origin.')
}

const robots = await get(new URL('/robots.txt', publicOrigin), true)
if (robots.status !== 200) throw new Error(`robots.txt returned HTTP ${robots.status}.`)
const robotsText = await robots.text()
if (!robotsText.includes('Allow: /') || robotsText.includes('Disallow: /') || !robotsText.includes(`${publicOrigin.origin}/sitemap.xml`)) {
  throw new Error('robots.txt is not ready for the configured public origin.')
}

const sitemap = await get(new URL('/sitemap.xml', publicOrigin), true)
if (sitemap.status !== 200) throw new Error(`sitemap.xml returned HTTP ${sitemap.status}.`)
const sitemapText = await sitemap.text()
for (const route of ['/', '/en', '/ar', '/menu', '/en/menu', '/ar/menu']) {
  if (!sitemapText.includes(`<loc>${publicOrigin.origin}${route}</loc>`)) {
    throw new Error(`Sitemap is missing the expected localized route ${route}.`)
  }
}
if (sitemapText.includes('.workers.dev')) throw new Error('Sitemap contains a workers.dev URL.')

const assetFiles = fs.readdirSync('admin/dist/client/_astro').filter((name) => /\.(js|css)$/.test(name))
if (!assetFiles.length) throw new Error('No built admin asset available to verify Access coverage.')
const protectedRoutes = ['/', '/api/me', '/api/health', '/preview', `/_astro/${path.basename(assetFiles[0])}`]
for (const route of protectedRoutes) {
  await assertBlocked(new URL(route, adminOrigin))
}

console.log(JSON.stringify({
  publicHome: home.status,
  robots: robots.status,
  sitemap: sitemap.status,
  unauthenticatedAdmin: 'blocked',
  stagingWebsite: environment === 'staging' ? 'anonymous blocked; service token accepted' : 'not applicable',
}, null, 2))
