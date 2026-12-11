import { artifactPath } from '../artifact-path.mjs'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const OUT = artifactPath('multilingual-seo')
const RUN_ID = Date.now()
const LOCAL_PORT = 4330
const PROD_CONFIG_PORT = 4331
const ADMIN_PORT = 4332
const INSPECTOR_PORTS = [9240, 9241, 9242]
const LOCAL_BASE = `http://127.0.0.1:${LOCAL_PORT}`
const PROD_CONFIG_BASE = `http://127.0.0.1:${PROD_CONFIG_PORT}`
const ADMIN_BASE = `http://127.0.0.1:${ADMIN_PORT}`
const PROD_CONFIG_ORIGIN = 'https://periperigrill.example'
const LOCAL_STATE = path.join(ROOT, '.wrangler', `localized-seo-local-${RUN_ID}`)
const PROD_STATE = path.join(ROOT, '.wrangler', `localized-seo-prod-${RUN_ID}`)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const children = []

function adminEmailFromLocalVars() {
  const file = path.join(ROOT, 'admin', '.dev.vars')
  if (!fs.existsSync(file)) return 'owner@example.test'
  const raw = fs.readFileSync(file, 'utf8')
  const match = raw.match(/^ADMIN_ALLOWED_EMAILS=(.+)$/m)
  return (match?.[1]?.split(',')[0] ?? 'owner@example.test').trim()
}

const ADMIN_EMAIL = adminEmailFromLocalVars()

function killTree(pid) {
  if (!pid) return
  try {
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {
    try { process.kill(pid) } catch { /* already gone */ }
  }
}

function stopChild(child) {
  if (!child) return
  killTree(child.pid)
  const index = children.indexOf(child)
  if (index !== -1) children.splice(index, 1)
}

function cleanup() {
  for (const child of children.splice(0)) killTree(child.pid)
  for (const dir of [LOCAL_STATE, PROD_STATE]) {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
  }
}

process.on('exit', cleanup)

function spawnWorker(config, port, inspectorPort, persistDir, vars) {
  const args = [
    WRANGLER,
    'dev',
    '--local',
    '--config',
    config,
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--inspector-port',
    String(inspectorPort),
    '--persist-to',
    persistDir,
    '--log-level',
    'info',
  ]
  for (const [key, value] of Object.entries(vars)) args.push('--var', `${key}:${value}`)
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', () => {})
  child.stderr.on('data', () => {})
  children.push(child)
  return child
}

async function waitForHttp(url, timeoutMs = 120000) {
  const start = Date.now()
  let last = 'no response'
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url, { headers: { 'x-dev-admin-email': ADMIN_EMAIL } })
      await response.text()
      last = `${response.status}`
      if (response.status < 500) return
    } catch (error) {
      last = error instanceof Error ? error.message : String(error)
    }
    await sleep(800)
  }
  throw new Error(`Timed out waiting for ${url}; last response: ${last}`)
}

async function adminJson(pathname, { base = ADMIN_BASE, method = 'GET', body } = {}) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: {
      origin: base,
      'content-type': 'application/json',
      'x-dev-admin-email': ADMIN_EMAIL,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) {
    const detail = (await response.text()).replace(/\s+/g, ' ').trim().slice(0, 240)
    throw new Error(`Admin API ${method} ${pathname} failed: ${response.status} ${detail}`)
  }
  return response.json()
}

async function activateLocalesAndPublish(base) {
  const overview = await adminJson('/api/translations', { base })
  const items = overview.data?.items ?? []
  for (const locale of ['en', 'ar']) {
    const localeItems = items
      .filter((item) => item.locale === locale)
      .map((item) => ({ entityType: item.entityType, entityId: item.entityId }))
    if (localeItems.length > 0) {
      await adminJson('/api/translations/approve', {
        base,
        method: 'POST',
        body: { locale, items: localeItems, status: 'reviewed', correlationId: crypto.randomUUID() },
      })
    }
    await adminJson('/api/translations/locale', {
      base,
      method: 'POST',
      body: { locale, isPublished: true, correlationId: crypto.randomUUID() },
    })
  }
  const menu = await adminJson('/api/menu', { base })
  const expectedVersion = menu.data?.publication?.version ?? 0
  const published = await adminJson('/api/publication/publish', {
    base,
    method: 'POST',
    body: { expectedVersion, notes: 'Multilingual SEO renderer QA', correlationId: crypto.randomUUID() },
  })
  return { expectedVersion, publishedVersion: published.data?.version ?? null }
}

function first(source, regex) {
  return source.match(regex)?.[1] ?? ''
}

function all(source, regex) {
  return [...source.matchAll(regex)].map((match) => match.slice(1))
}

function decodeEntities(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

const ROUTES = [
  { path: '/', locale: 'fr', page: 'home', family: 'home' },
  { path: '/en', locale: 'en', page: 'home', family: 'home' },
  { path: '/ar', locale: 'ar', page: 'home', family: 'home' },
  { path: '/menu', locale: 'fr', page: 'menu', family: 'menu' },
  { path: '/en/menu', locale: 'en', page: 'menu', family: 'menu' },
  { path: '/ar/menu', locale: 'ar', page: 'menu', family: 'menu' },
]

const OG_LOCALES = { fr: 'fr_FR', en: 'en_US', ar: 'ar_MA' }
const DIRS = { fr: 'ltr', en: 'ltr', ar: 'rtl' }

function localizedPath(family, locale) {
  const base = family === 'menu' ? '/menu' : '/'
  if (locale === 'fr') return base
  if (base === '/') return `/${locale}`
  return `/${locale}/menu`
}

function inspectRoute(route, html) {
  const failures = []
  const expectedCanonical = `${LOCAL_BASE}${route.path}`
  const alternates = new Map(
    all(html, /<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\s*\/?>/g),
  )
  const expectedAlternates = new Map([
    ['fr', `${LOCAL_BASE}${localizedPath(route.family, 'fr')}`],
    ['en', `${LOCAL_BASE}${localizedPath(route.family, 'en')}`],
    ['ar', `${LOCAL_BASE}${localizedPath(route.family, 'ar')}`],
    ['x-default', `${LOCAL_BASE}${localizedPath(route.family, 'fr')}`],
  ])

  const lang = first(html, /<html[^>]*\blang="([^"]+)"/)
  const dir = first(html, /<html[^>]*\bdir="([^"]+)"/)
  const canonical = first(html, /<link rel="canonical" href="([^"]+)"\s*\/?>/)
  const robots = first(html, /<meta name="robots" content="([^"]+)"/)
  const ogLocale = first(html, /<meta property="og:locale" content="([^"]+)"/)
  const ogAlternates = all(html, /<meta property="og:locale:alternate" content="([^"]+)"\s*\/?>/g).map(([value]) => value)
  const expectedOgAlternates = Object.values(OG_LOCALES).filter((value) => value !== OG_LOCALES[route.locale])

  if (lang !== route.locale) failures.push(`html lang=${lang || 'missing'}, expected ${route.locale}`)
  if (dir !== DIRS[route.locale]) failures.push(`html dir=${dir || 'missing'}, expected ${DIRS[route.locale]}`)
  if (canonical !== expectedCanonical) failures.push(`canonical=${canonical || 'missing'}, expected ${expectedCanonical}`)
  if (robots !== 'index, follow') failures.push(`robots=${robots || 'missing'}`)
  if (ogLocale !== OG_LOCALES[route.locale]) failures.push(`og:locale=${ogLocale || 'missing'}`)
  for (const expectedLocale of Object.keys(expectedAlternates)) {
    if (alternates.get(expectedLocale) !== expectedAlternates.get(expectedLocale)) {
      failures.push(`hreflang ${expectedLocale}=${alternates.get(expectedLocale) ?? 'missing'}`)
    }
  }
  for (const expected of expectedOgAlternates) {
    if (!ogAlternates.includes(expected)) failures.push(`og:locale:alternate missing ${expected}`)
  }

  let schema = null
  let openingHoursCount = null
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  if (!ldMatch) {
    failures.push('JSON-LD script missing')
  } else {
    try {
      schema = JSON.parse(decodeEntities(ldMatch[1]))
    } catch (error) {
      failures.push(`JSON-LD parse failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (schema) {
    const graph = Array.isArray(schema['@graph']) ? schema['@graph'] : []
    const node = (type) => graph.find((item) => item['@type'] === type)
    const page = node('WebPage')
    const site = node('WebSite')
    const restaurant = node('FastFoodRestaurant')
    const menu = node('Menu')
    if (!page) failures.push('JSON-LD WebPage missing')
    else if (page.url !== expectedCanonical) failures.push(`JSON-LD WebPage.url=${page.url || 'missing'}`)
    else if (page.inLanguage !== route.locale) failures.push(`JSON-LD WebPage.inLanguage=${page.inLanguage || 'missing'}`)
    if (!site) failures.push('JSON-LD WebSite missing')
    if (!restaurant) failures.push('JSON-LD FastFoodRestaurant missing')
    if (!menu) failures.push('JSON-LD Menu missing')
    openingHoursCount = Array.isArray(restaurant?.openingHoursSpecification)
      ? restaurant.openingHoursSpecification.length
      : 0
    const serialized = JSON.stringify(schema)
    // The active local D1 contains QA-verified hours, so openingHoursSpecification
    // is expected there. Seed state has hoursVerified=false and is covered by tests.
    if (restaurant?.aggregateRating?.ratingValue !== 4.7) failures.push('JSON-LD aggregate rating value missing')
    if (restaurant?.aggregateRating?.reviewCount !== 192) failures.push('JSON-LD aggregate review count missing')
    for (const forbidden of ['priceRange', 'geo']) {
      if (serialized.includes(forbidden)) failures.push(`JSON-LD includes unverified ${forbidden}`)
    }
  }

  return {
    ...route,
    lang,
    dir,
    canonical,
    robots,
    ogLocale,
    ogAlternates,
    hreflang: Object.fromEntries(alternates),
    hasJsonLd: Boolean(schema),
    jsonLdTypes: schema?.['@graph']?.map((item) => item['@type']) ?? [],
    jsonLdOpeningHoursCount: openingHoursCount,
    failures,
  }
}

async function fetchResponse(url) {
  const response = await fetch(url)
  return { status: response.status, headers: response.headers, body: await response.text() }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  if (!fs.existsSync(WRANGLER)) throw new Error(`Wrangler not found at ${WRANGLER}`)
  if (!fs.existsSync(path.join(ROOT, '.wrangler', 'state'))) throw new Error('Local baseline state is missing')

  for (const dir of [LOCAL_STATE, PROD_STATE]) {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    fs.cpSync(path.join(ROOT, '.wrangler', 'state'), dir, { recursive: true })
  }

  const tempAdmin = spawnWorker('admin/dist/server/wrangler.json', ADMIN_PORT, INSPECTOR_PORTS[2], LOCAL_STATE, {
    PUBLIC_SITE_URL: LOCAL_BASE,
    ADMIN_BASE_URL: ADMIN_BASE,
    ALLOW_DEV_AUTH_BYPASS: 'true',
    ADMIN_ALLOWED_EMAILS: ADMIN_EMAIL,
  })
  await waitForHttp(ADMIN_BASE)
  const activation = await activateLocalesAndPublish(ADMIN_BASE)
  stopChild(tempAdmin)
  await sleep(1500)

  fs.rmSync(PROD_STATE, { recursive: true, force: true })
  fs.cpSync(LOCAL_STATE, PROD_STATE, { recursive: true })

  spawnWorker('dist/server/wrangler.json', LOCAL_PORT, INSPECTOR_PORTS[0], LOCAL_STATE, {
    PUBLIC_SITE_URL: LOCAL_BASE,
  })
  spawnWorker('dist/server/wrangler.json', PROD_CONFIG_PORT, INSPECTOR_PORTS[1], PROD_STATE, {
    APP_ENV: 'production',
    PUBLIC_SITE_URL: PROD_CONFIG_ORIGIN,
  })

  await Promise.all([waitForHttp(LOCAL_BASE), waitForHttp(PROD_CONFIG_BASE)])

  const routes = []
  for (const route of ROUTES) {
    const response = await fetchResponse(`${LOCAL_BASE}${route.path}`)
    if (response.status !== 200) {
      routes.push({ ...route, failures: [`HTTP ${response.status}`] })
      continue
    }
    routes.push(inspectRoute(route, response.body))
  }

  const localRobots = await fetchResponse(`${LOCAL_BASE}/robots.txt`)
  const localSitemap = await fetchResponse(`${LOCAL_BASE}/sitemap.xml`)
  const prodRobots = await fetchResponse(`${PROD_CONFIG_BASE}/robots.txt`)
  const prodSitemap = await fetchResponse(`${PROD_CONFIG_BASE}/sitemap.xml`)

  const failures = routes.flatMap((route) => route.failures.map((failure) => `${route.path}: ${failure}`))
  const check = (condition, message) => { if (!condition) failures.push(message) }

  check(localRobots.status === 200, `local robots HTTP ${localRobots.status}`)
  check(localRobots.body.includes('Disallow: /'), 'local robots must disallow crawling')
  check(localRobots.headers.get('x-robots-tag') === 'noindex, nofollow', 'local robots must send noindex header')
  check((localRobots.headers.get('cache-control') ?? '').includes('no-store'), 'local robots must send no-store')
  check(localSitemap.status === 200, `local sitemap HTTP ${localSitemap.status}`)
  check(!localSitemap.body.includes('<url>'), 'local sitemap must be empty')
  check(localSitemap.headers.get('x-robots-tag') === 'noindex, nofollow', 'local sitemap must send noindex header')

  check(prodRobots.status === 200, `production-config robots HTTP ${prodRobots.status}`)
  check(prodRobots.body.includes('Allow: /'), 'production-config robots must allow crawling')
  check(prodRobots.body.includes(`Sitemap: ${PROD_CONFIG_ORIGIN}/sitemap.xml`), 'production-config robots sitemap URL mismatch')
  check(prodSitemap.status === 200, `production-config sitemap HTTP ${prodSitemap.status}`)
  const sitemapLocs = all(prodSitemap.body, /<loc>([^<]+)<\/loc>/g).map(([value]) => value)
  const expectedLocs = ROUTES.map((route) => `${PROD_CONFIG_ORIGIN}${route.path}`)
  check(sitemapLocs.length === 6, `production-config sitemap has ${sitemapLocs.length} URLs, expected 6`)
  for (const expected of expectedLocs) check(sitemapLocs.includes(expected), `production-config sitemap missing ${expected}`)
  for (const hreflang of ['fr', 'en', 'ar', 'x-default']) {
    const count = all(prodSitemap.body, /hreflang="([^"]+)"/g).filter(([value]) => value === hreflang).length
    check(count === 6, `production-config sitemap hreflang ${hreflang} count=${count}, expected 6`)
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    scope: 'Six localized public routes: rendered HTML, canonical/hreflang, OG locale, robots, JSON-LD, and robots/sitemap branches',
    note: 'Local built Workers only; production-config run uses a reserved example origin and does not deploy or prove indexed rankings. Active local D1 contains QA-verified hours, so JSON-LD opening hours are expected; seed hoursVerified=false omission is covered by tests.',
    activation,
    browser: 'HTML fetched from local built Workers via Node fetch; no deployed origin used.',
    routes,
    crawl: {
      localRobots: { status: localRobots.status, body: localRobots.body.trim(), headers: Object.fromEntries(localRobots.headers.entries()) },
      localSitemap: { status: localSitemap.status, body: localSitemap.body.trim(), headers: Object.fromEntries(localSitemap.headers.entries()) },
      prodRobots: { status: prodRobots.status, body: prodRobots.body.trim(), headers: Object.fromEntries(prodRobots.headers.entries()) },
      prodSitemap: { status: prodSitemap.status, urlCount: sitemapLocs.length, urls: sitemapLocs },
    },
    passed: failures.length === 0,
    failures,
  }

  fs.writeFileSync(path.join(OUT, 'seo-results.json'), `${JSON.stringify(summary, null, 2)}\n`)
  const markdown = [
    '# Localized SEO/GEO renderer check',
    '',
    `Generated: ${summary.generatedAt}`,
    '',
    `Result: **${summary.passed ? 'PASS' : 'FAIL'}** — ${routes.length} routes, ${failures.length} failures.`,
    '',
    '| Route | Lang/dir | Canonical | Hreflang | OG locale | JSON-LD types | Result |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...routes.map((route) => `| ${route.path} | ${route.lang}/${route.dir} | ${route.canonical || 'missing'} | ${Object.keys(route.hreflang ?? {}).join(', ') || 'missing'} | ${route.ogLocale || 'missing'} | ${(route.jsonLdTypes ?? []).join(', ') || 'missing'} | ${route.failures.length === 0 ? 'PASS' : `FAIL: ${route.failures.join('; ')}`} |`),
    '',
    `Local robots: \`${localRobots.body.replace(/\s+/g, ' ').trim()}\`; local sitemap is empty and both send \`x-robots-tag: noindex, nofollow\`.`,
    '',
    `Production-config robots: \`${prodRobots.body.replace(/\s+/g, ' ').trim()}\`; sitemap contains ${sitemapLocs.length} localized URLs with fr/en/ar/x-default alternates.`,
    '',
    'No deployed origin, indexing claim, ranking claim, commit, push, or deploy is implied.',
    '',
  ].join('\n')
  fs.writeFileSync(path.join(OUT, 'seo-results.md'), markdown)

  console.log(JSON.stringify({
    passed: summary.passed,
    routes: routes.length,
    failures: failures.length,
    sitemapUrls: sitemapLocs.length,
    evidence: path.relative(ROOT, path.join(OUT, 'seo-results.json')),
  }, null, 2))
  cleanup()
  if (!summary.passed) process.exitCode = 1
}

main().catch((error) => {
  console.error(`Localized SEO renderer check failed: ${error instanceof Error ? error.message : String(error)}`)
  cleanup()
  process.exit(1)
})
