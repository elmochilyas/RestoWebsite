import { artifactPath } from '../artifact-path.mjs'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = process.cwd()
const CHROME = process.env.P7_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const CHROME_PROFILE = process.env.P7_CHROME_PROFILE ?? path.join(os.tmpdir(), 'opencode', 'multilingual-cls-chrome')
const CDP_PORT = Number(process.env.P7_CDP_PORT ?? '9230')
const CDP = `http://127.0.0.1:${CDP_PORT}`
const PUBLIC_PORT = Number(process.env.P7_PUBLIC_PORT ?? '4324')
const ADMIN_PORT = Number(process.env.P7_ADMIN_PORT ?? '4325')
const PUBLIC_BASE = `http://127.0.0.1:${PUBLIC_PORT}`
const ADMIN_BASE = `http://127.0.0.1:${ADMIN_PORT}`
const OUT = path.resolve(process.env.P7_CLS_OUT ?? artifactPath('multilingual-cls/after'))
const TARGET = Number(process.env.P7_CLS_TARGET ?? '0.10')
const SMOKE = process.env.P7_CLS_SMOKE === '1'
const WIDTHS = (process.env.P7_CLS_WIDTHS ?? (SMOKE ? '390' : '390,768,1024,1440')).split(',').map(Number).filter(Boolean)
const LOCALES = (process.env.P7_CLS_LOCALES ?? (SMOKE ? 'fr' : 'fr,en,ar')).split(',').map((value) => value.trim()).filter(Boolean)
const LOADS = (process.env.P7_CLS_LOADS ?? (SMOKE ? 'cold' : 'cold,warm')).split(',').map((value) => value.trim()).filter(Boolean)
const RUN_ID = Date.now()
const PUBLIC_PERSIST = path.join(ROOT, '.wrangler', `multilingual-cls-public-${RUN_ID}`)
const ADMIN_PERSIST = path.join(ROOT, '.wrangler', `multilingual-cls-admin-${RUN_ID}`)
const TEMP_ADMIN_PORT = 4326
const TEMP_ADMIN_BASE = `http://127.0.0.1:${TEMP_ADMIN_PORT}`
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function adminEmailFromLocalVars() {
  if (process.env.P7_ADMIN_EMAIL) return process.env.P7_ADMIN_EMAIL
  const file = path.join(ROOT, 'admin', '.dev.vars')
  if (!fs.existsSync(file)) return 'owner@example.test'
  const raw = fs.readFileSync(file, 'utf8')
  const match = raw.match(/^ADMIN_ALLOWED_EMAILS=(.+)$/m)
  return (match?.[1]?.split(',')[0] ?? 'owner@example.test').trim()
}

const ADMIN_EMAIL = adminEmailFromLocalVars()
if (process.env.P7_CLS_DEBUG) {
  console.log(`[admin email] shape: ${JSON.stringify({
    length: ADMIN_EMAIL.length,
    hasAt: ADMIN_EMAIL.includes('@'),
    hasColon: ADMIN_EMAIL.includes(':'),
    hasComma: ADMIN_EMAIL.includes(','),
    hasWhitespace: /\s/.test(ADMIN_EMAIL),
  })}`)
}
const children = []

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
  for (const dir of [PUBLIC_PERSIST, ADMIN_PERSIST]) {
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
  }
}

process.on('exit', cleanup)

async function waitForHttp(url, timeoutMs = Number(process.env.P7_CLS_HTTP_TIMEOUT ?? '120000')) {
  // Give workerd a moment to bind assets and local resources before probing.
  await sleep(4000)
  const start = Date.now()
  let last = 'no response'
  // The admin Worker requires the local bypass header; without it, it correctly
  // falls through to Cloudflare Access, which is intentionally unconfigured here.
  const headers = { 'x-dev-admin-email': ADMIN_EMAIL }
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url, { headers })
      const body = await response.text()
      const readable = body
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 500)
      last = `${response.status} ${readable}`
      if (response.status < 500) return
    } catch (error) {
      last = error instanceof Error ? error.message : String(error)
    }
    await sleep(800)
  }
  throw new Error(`Timed out waiting for ${url}; last response: ${last}`)
}

async function waitForCdp(timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${CDP}/json/version`)
      if (response.ok) return
    } catch {
      // retry
    }
    await sleep(300)
  }
  throw new Error(`Timed out waiting for Chrome CDP on ${CDP_PORT}`)
}

function spawnWrangler(config, port, inspectorPort, persistDir, vars) {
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
  if (process.env.P7_CLS_DEBUG) {
    console.log(`[worker:${port}] args: ${args.map((arg) => (arg.startsWith('ADMIN_ALLOWED_EMAILS:') ? 'ADMIN_ALLOWED_EMAILS:<redacted>' : arg)).join(' ')}`)
  }
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.on('data', (chunk) => {
    if (process.env.P7_CLS_DEBUG) process.stdout.write(`[worker:${port}] ${chunk}`)
  })
  child.stderr.on('data', (chunk) => {
    if (process.env.P7_CLS_DEBUG) process.stderr.write(`[worker:${port}] ${chunk}`)
  })
  child.on('error', (error) => {
    if (process.env.P7_CLS_DEBUG) process.stderr.write(`[worker:${port}] spawn error: ${error.message}\n`)
  })
  child.on('exit', (code, signal) => {
    if (process.env.P7_CLS_DEBUG) process.stderr.write(`[worker:${port}] exited ${code ?? 'null'} ${signal ?? ''}\n`)
  })
  children.push(child)
  return child
}

function spawnChrome() {
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${CHROME_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  children.push(child)
  return child
}

class CdpClient {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data))
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) reject(new Error(`${message.error.code}: ${message.error.message}`))
        else resolve(message.result)
        return
      }
      for (const listener of this.listeners.get(message.method) ?? []) listener(message.params)
    })
  }

  static async connect(url) {
    const socket = new WebSocket(url)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    return new CdpClient(socket)
  }

  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  on(method, listener) {
    const list = this.listeners.get(method) ?? []
    list.push(listener)
    this.listeners.set(method, list)
  }

  clear() {
    this.listeners.clear()
  }
}

async function browserTarget() {
  const targets = await (await fetch(`${CDP}/json/list`)).json()
  const page = targets.find((target) => target.type === 'page')
  if (page) return page.webSocketDebuggerUrl
  const created = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })
  return (await created.json()).webSocketDebuggerUrl
}

const INSTRUMENTATION = `(() => {
  const rect = (value) => value ? {
    top: Math.round(value.top),
    left: Math.round(value.left),
    width: Math.round(value.width),
    height: Math.round(value.height),
  } : null
  const describeNode = (node) => {
    if (!node) return null
    const element = node.nodeType === 3 ? node.parentElement : node
    if (!element || element.nodeType !== 1) return 'node:' + node.nodeType
    let label = element.tagName.toLowerCase()
    if (element.id) label += '#' + element.id
    if (typeof element.className === 'string' && element.className.trim()) {
      label += '.' + element.className.trim().split(/\\s+/).slice(0, 3).join('.')
    }
    const text = (element.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 48)
    return text ? label + ' (' + text + ')' : label
  }
  window.__ML_CLS__ = { shifts: [] }
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.__ML_CLS__.shifts.push({
        startTime: entry.startTime,
        value: Number(entry.value || 0),
        hadRecentInput: Boolean(entry.hadRecentInput),
        lastInputTime: entry.lastInputTime ?? null,
        sources: (entry.sources || []).map((source) => ({
          node: describeNode(source.node),
          previousRect: rect(source.previousRect),
          currentRect: rect(source.currentRect),
        })),
      })
    }
  })
  observer.observe({ type: 'layout-shift', buffered: true })
})()`

const SNAPSHOT = `(() => {
  const html = document.documentElement
  const shifts = window.__ML_CLS__?.shifts ?? []
  const rect = (node) => {
    if (!node) return null
    const value = node.getBoundingClientRect()
    return {
      top: Math.round(value.top),
      left: Math.round(value.left),
      width: Math.round(value.width),
      height: Math.round(value.height),
    }
  }
  const describe = (node) => {
    if (!node || node.nodeType !== 1) return null
    const className = typeof node.className === 'string' ? node.className.trim().split(/\\s+/).slice(0, 3).join('.') : ''
    const text = (node.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 72)
    return { tag: node.tagName.toLowerCase() + (className ? '.' + className : ''), text }
  }
  const main = document.querySelector('main.main')
  return {
    lang: html.getAttribute('lang') || '',
    dir: html.getAttribute('dir') || 'ltr',
    hasArabic: /[\\u0600-\\u06FF]/.test(document.body.innerText || ''),
    hasPublicShell: Boolean(document.querySelector('main')),
    hasAdminShell: Boolean(document.querySelector('header.topbar') && document.querySelector('main.main h1')),
    scrollWidth: html.scrollWidth,
    innerWidth,
    shifts,
    fontStatus: document.fonts?.status ?? null,
    resourceCount: performance.getEntriesByType('resource').length,
    cachedResources: performance.getEntriesByType('resource').filter((entry) => entry.transferSize === 0 && entry.decodedBodySize > 0).length,
    geometry: {
      topbar: rect(document.querySelector('header.topbar')),
      workspaceHeading: rect(document.querySelector('.workspace-heading')),
      workflowGuide: rect(document.querySelector('.workflow-guide')),
      mainChildren: [...(main?.children ?? [])].slice(0, 8).map((node) => ({
        ...describe(node),
        rect: rect(node),
      })),
    },
  }
})()`

const WAIT_SETTLE = `(async () => {
  try {
    await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2500))])
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 1800))
  return true
})()`

function round(value) {
  return Math.round(Number(value || 0) * 10000) / 10000
}

function clsFromShifts(shifts) {
  const eligible = shifts
    .filter((entry) => !entry.hadRecentInput)
    .slice()
    .sort((a, b) => a.startTime - b.startTime)
  const excluded = shifts.filter((entry) => entry.hadRecentInput)
  let best = 0
  let windowScore = 0
  let windowStart = null
  let windowLast = null
  for (const entry of eligible) {
    const time = entry.startTime
    if (windowStart === null || time - windowLast >= 1000 || time - windowStart >= 5000) {
      best = Math.max(best, windowScore)
      windowScore = 0
      windowStart = time
    }
    windowScore += Number(entry.value || 0)
    windowLast = time
  }
  best = Math.max(best, windowScore)
  return {
    cls: round(best),
    rawSum: round(eligible.reduce((sum, entry) => sum + Number(entry.value || 0), 0)),
    qualifyingShifts: eligible.length,
    excludedByInputCount: excluded.length,
    excludedByInputValue: round(excluded.reduce((sum, entry) => sum + Number(entry.value || 0), 0)),
    windowRule: 'exclude hadRecentInput; reset after >=1000ms gap or >=5000ms window',
  }
}

function topShifts(shifts, limit = 8) {
  return shifts
    .filter((entry) => !entry.hadRecentInput)
    .slice()
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map((entry) => ({
      startTime: entry.startTime,
      value: round(entry.value),
      sources: entry.sources,
    }))
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
  }
  return result.result.value
}

async function adminJson(route, options = {}) {
  const base = options.base ?? ADMIN_BASE
  const headers = {
    origin: base,
    'x-dev-admin-email': ADMIN_EMAIL,
    ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(options.headers ?? {}),
  }
  const response = await fetch(`${base}${route}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })
  const text = await response.text()
  let payload
  try { payload = JSON.parse(text) } catch { payload = text }
  if (!response.ok) throw new Error(`${route} failed: ${response.status} ${text}`)
  return payload
}

async function activateLocalesAndPublish(base = ADMIN_BASE) {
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
    body: { expectedVersion, notes: 'Multilingual CLS QA', correlationId: crypto.randomUUID() },
  })
  return { expectedVersion, publishedVersion: published.data?.version ?? null }
}

function buildRoutes() {
  const publicRoutes = [
    { surface: 'public', page: 'home', locale: 'fr', path: '/' },
    { surface: 'public', page: 'home', locale: 'en', path: '/en' },
    { surface: 'public', page: 'home', locale: 'ar', path: '/ar' },
    { surface: 'public', page: 'menu', locale: 'fr', path: '/menu' },
    { surface: 'public', page: 'menu', locale: 'en', path: '/en/menu' },
    { surface: 'public', page: 'menu', locale: 'ar', path: '/ar/menu' },
  ]
  const adminPages = [
    ['overview', ''],
    ['menu', '/menu'],
    ['featured', '/featured'],
    ['preview', '/preview'],
    ['publication', '/publication'],
    ['content', '/content'],
    ['media', '/media'],
    ['restaurant', '/restaurant'],
    ['seo', '/seo'],
    ['history', '/history'],
    ['settings', '/settings'],
  ]
  const adminRoutes = []
  for (const [page, subPath] of adminPages) {
    for (const locale of LOCALES) {
      adminRoutes.push({
        surface: 'admin',
        page,
        locale,
        path: `${subPath || '/'}?ui_locale=${locale}`,
      })
    }
  }
  return [...publicRoutes, ...adminRoutes].filter((route) => LOCALES.includes(route.locale))
}

function maxMap(results, keyFn) {
  const map = {}
  for (const result of results) {
    const key = keyFn(result)
    map[key] = Math.max(map[key] ?? 0, result.cls.cls)
  }
  return Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)))
}

async function main() {
  fs.mkdirSync(path.resolve(ROOT, OUT), { recursive: true })
  if (!fs.existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME}`)
  if (!fs.existsSync(path.join(ROOT, '.wrangler', 'state'))) throw new Error('Local baseline state is missing')

  for (const dir of [PUBLIC_PERSIST, ADMIN_PERSIST]) {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(dir), { recursive: true })
    fs.cpSync(path.join(ROOT, '.wrangler', 'state'), dir, { recursive: true })
  }

  // Publish localized content into the public state using a temporary admin Worker.
  // The public and admin CLS Workers then use isolated persistence directories so
  // two workerd processes never hold the same local SQLite files.
  const tempAdmin = spawnWrangler('admin/dist/server/wrangler.json', TEMP_ADMIN_PORT, 9233, PUBLIC_PERSIST, {
    PUBLIC_SITE_URL: PUBLIC_BASE,
    ADMIN_BASE_URL: TEMP_ADMIN_BASE,
    ALLOW_DEV_AUTH_BYPASS: 'true',
    ADMIN_ALLOWED_EMAILS: ADMIN_EMAIL,
  })
  await waitForHttp(TEMP_ADMIN_BASE)
  const publicActivation = await activateLocalesAndPublish(TEMP_ADMIN_BASE)
  stopChild(tempAdmin)
  await sleep(1500)

  fs.rmSync(CHROME_PROFILE, { recursive: true, force: true })
  spawnWrangler('dist/server/wrangler.json', PUBLIC_PORT, 9231, PUBLIC_PERSIST, {
    PUBLIC_SITE_URL: PUBLIC_BASE,
  })
  spawnWrangler('admin/dist/server/wrangler.json', ADMIN_PORT, 9232, ADMIN_PERSIST, {
    PUBLIC_SITE_URL: PUBLIC_BASE,
    ADMIN_BASE_URL: ADMIN_BASE,
    ALLOW_DEV_AUTH_BYPASS: 'true',
    ADMIN_ALLOWED_EMAILS: ADMIN_EMAIL,
  })
  spawnChrome()

  await Promise.all([
    waitForHttp(`${PUBLIC_BASE}/`),
    waitForHttp(`${ADMIN_BASE}/`),
    waitForCdp(),
  ])

  const adminActivation = await activateLocalesAndPublish(ADMIN_BASE)
  const activation = { publicState: publicActivation, adminState: adminActivation }
  const client = await CdpClient.connect(await browserTarget())
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Network.enable')
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENTATION })
  await client.send('Network.setExtraHTTPHeaders', { headers: { 'x-dev-admin-email': ADMIN_EMAIL } })
  await client.send('Page.bringToFront')

  const routes = buildRoutes()
  const results = []
  console.log(`Starting multilingual CLS: ${routes.length} routes x ${WIDTHS.length} widths x ${LOADS.length} loads = ${routes.length * WIDTHS.length * LOADS.length} cases`)

  for (const route of routes) {
    for (const width of WIDTHS) {
      for (const load of LOADS) {
        await client.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        })
        await client.send('Network.setCacheDisabled', { cacheDisabled: load === 'cold' })
        if (load === 'cold') await client.send('Network.clearBrowserCache')

        const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        await client.send('Page.navigate', { url: 'about:blank' })
        await sleep(600)

        const separator = route.path.includes('?') ? '&' : '?'
        const base = route.surface === 'public' ? PUBLIC_BASE : ADMIN_BASE
        const url = `${base}${route.path}${separator}p7Run=${runId}`
        const loaded = new Promise((resolve) => client.on('Page.loadEventFired', resolve))
        await client.send('Page.navigate', { url })
        await Promise.race([loaded, sleep(15000)])
        const initial = await evaluate(client, SNAPSHOT)
        await evaluate(client, WAIT_SETTLE)
        const final = await evaluate(client, SNAPSHOT)
        const cls = clsFromShifts(final.shifts ?? [])
        const expectedDir = route.locale === 'ar' ? 'rtl' : 'ltr'
        const failures = []
        if (cls.cls > TARGET) failures.push(`CLS ${cls.cls} > ${TARGET}`)
        if (cls.excludedByInputCount > 0) failures.push(`${cls.excludedByInputCount} input-excluded shifts`)
        if (final.scrollWidth > final.innerWidth + 1) failures.push(`horizontal overflow ${final.scrollWidth} > ${final.innerWidth}`)
        if (final.lang !== route.locale) failures.push(`lang ${final.lang} != ${route.locale}`)
        if (final.dir !== expectedDir) failures.push(`dir ${final.dir} != ${expectedDir}`)
        if (route.locale === 'ar' && !final.hasArabic) failures.push('missing Arabic text')
        const shellVisible = route.surface === 'admin' ? final.hasAdminShell : final.hasPublicShell
        if (!shellVisible) failures.push('page shell not visible')

        const result = {
          surface: route.surface,
          page: route.page,
          locale: route.locale,
          path: route.path,
          width,
          load,
          url,
          cls,
          failures,
          topShifts: topShifts(final.shifts ?? []),
          shifts: final.shifts ?? [],
          final: {
            lang: final.lang,
            dir: final.dir,
            hasArabic: final.hasArabic,
            shellVisible,
            horizontalOverflow: final.scrollWidth > final.innerWidth + 1,
            fontStatus: final.fontStatus,
            resourceCount: final.resourceCount,
            cachedResources: final.cachedResources,
            geometry: final.geometry,
          },
          initial: {
            lang: initial.lang,
            dir: initial.dir,
            shellVisible: route.surface === 'admin' ? initial.hasAdminShell : initial.hasPublicShell,
            geometry: initial.geometry,
          },
        }
        results.push(result)
        console.log(`${route.locale} ${route.surface}/${route.page} ${width}px ${load}: CLS ${cls.cls}${failures.length ? ` FAIL (${failures.join('; ')})` : ''}`)
        client.clear()
      }
    }
  }

  const clsValues = results.map((result) => result.cls.cls).filter(Number.isFinite)
  const failures = results.filter((result) => result.failures.length > 0).map((result) => ({
    key: `${result.locale} ${result.surface}/${result.page} ${result.width}px ${result.load}`,
    cls: result.cls.cls,
    failures: result.failures,
  }))
  const summary = {
    generatedAt: new Date().toISOString(),
    scope: 'all six public routes and eleven admin pages, FR/EN/AR, corrected CDP layout-shift windows',
    note: 'Local built Workers and real headless Chromium CDP; diagnostic evidence, not field Core Web Vitals.',
    target: TARGET,
    targetMet: failures.length === 0,
    cases: results.length,
    maxCls: clsValues.length > 0 ? Math.max(...clsValues) : null,
    averageCls: clsValues.length > 0
      ? round(clsValues.reduce((sum, value) => sum + value, 0) / clsValues.length)
      : null,
    widths: WIDTHS,
    locales: LOCALES,
    loads: LOADS,
    maxByPageAndLocale: maxMap(results, (result) => `${result.page}|${result.locale}`),
    maxByLocale: maxMap(results, (result) => result.locale),
    maxByPage: maxMap(results, (result) => result.page),
    failures,
    excludedByInputCount: results.reduce((sum, result) => sum + result.cls.excludedByInputCount, 0),
    activation,
    browser: await (await fetch(`${CDP}/json/version`)).json(),
  }

  fs.writeFileSync(path.join(OUT, 'cls-results.json'), `${JSON.stringify(results, null, 2)}\n`)
  fs.writeFileSync(path.join(OUT, 'cls-summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
  const markdown = [
    '| Page | FR | EN | AR |',
    '|---|---:|---:|---:|',
    ...Object.keys(summary.maxByPage).sort().map((page) => {
      const cell = (locale) => summary.maxByPageAndLocale[`${page}|${locale}`] ?? '—'
      return `| ${page} | ${cell('fr')} | ${cell('en')} | ${cell('ar')} |`
    }),
    '',
    `Target: ≤ ${TARGET}. Overall max: ${summary.maxCls}. Cases: ${summary.cases}.`,
    '',
  ].join('\n')
  fs.writeFileSync(path.join(OUT, 'cls-by-page-language.md'), markdown)
  console.log(JSON.stringify(summary, null, 2))
  client.socket.close()
  if (failures.length > 0) process.exitCode = 1
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => {
    cleanup()
  })
