import { artifactPath } from './artifact-path.mjs'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = process.cwd()
const CHROME = process.env.P7_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const CDP_PORT = 9228
const CDP = `http://127.0.0.1:${CDP_PORT}`
const PUBLIC_PORT = 4321
const ADMIN_PORT = 4322
const PUBLIC_BASE = `http://localhost:${PUBLIC_PORT}`
const ADMIN_BASE = `http://localhost:${ADMIN_PORT}`
const OUT_DIR = artifactPath('multilingual')
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1440]
const LOCALES = ['fr', 'en', 'ar']

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

class CdpClient {
  constructor(socket) {
    this.socket = socket
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    socket.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data))
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.code}: ${msg.error.message}`))
        else resolve(msg.result)
        return
      }
      for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params)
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
  on(method, fn) {
    const list = this.listeners.get(method) ?? []
    list.push(fn)
    this.listeners.set(method, list)
  }
  off(method, fn) {
    const list = this.listeners.get(method) ?? []
    const idx = list.indexOf(fn)
    if (idx !== -1) list.splice(idx, 1)
  }
  once(method, fn) {
    const wrapper = (params) => {
      this.off(method, wrapper)
      fn(params)
    }
    this.on(method, wrapper)
  }
  close() {
    this.socket.close()
  }
}

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.status < 500) return
    } catch {
      // retry
    }
    await sleep(400)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

async function waitForCdp(timeoutMs = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${CDP}/json/version`)
      if (res.ok) return
    } catch {
      // retry
    }
    await sleep(300)
  }
  throw new Error('Timed out waiting for Chrome CDP')
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true })
  if (!fs.existsSync(CHROME)) {
    throw new Error(`Chrome not found at ${CHROME}`)
  }

  const devVarsRaw = fs.existsSync(path.join(ROOT, 'admin', '.dev.vars'))
    ? fs.readFileSync(path.join(ROOT, 'admin', '.dev.vars'), 'utf8')
    : ''
  const allowedMatch = devVarsRaw.match(/^ADMIN_ALLOWED_EMAILS=(.+)$/m)
  const adminEmail = (allowedMatch?.[1]?.split(',')[0] ?? 'owner@example.com').trim()

  const stateDir = fs.mkdtempSync(path.join(ROOT, '.wrangler', 'matrix-'))
  fs.cpSync(path.join(ROOT, '.wrangler', 'state'), stateDir, { recursive: true })
  const qaEnv = { ...process.env, PERI_QA_STATE_DIR: stateDir }
  const astroBin = path.join(ROOT, 'node_modules', 'astro', 'bin', 'astro.mjs')
  const publicProc = spawn(
    process.execPath,
    [astroBin, 'dev', '--port', String(PUBLIC_PORT), '--host', '127.0.0.1'],
    { cwd: ROOT, stdio: 'pipe', env: qaEnv },
  )
  const adminProc = spawn(
    process.execPath,
    [astroBin, 'dev', '--root', 'admin', '--port', String(ADMIN_PORT), '--host', '127.0.0.1'],
    {
      cwd: ROOT,
      stdio: 'pipe',
      env: { ...qaEnv, ADMIN_BASE_URL: ADMIN_BASE, PUBLIC_SITE_URL: PUBLIC_BASE },
    },
  )
  publicProc.stderr.on('data', (chunk) => process.stderr.write(`[public] ${chunk}`))
  adminProc.stderr.on('data', (chunk) => process.stderr.write(`[admin] ${chunk}`))
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'periperi-multilingual-qa-'))
  fs.mkdirSync(profileDir, { recursive: true })
  const chromeProc = spawn(
    CHROME,
    [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  try {
    await Promise.all([
      waitForHttp(`${PUBLIC_BASE}/`),
      waitForHttp(`${ADMIN_BASE}/`),
      waitForCdp(),
    ])

    // 1. Verify invalid & unpublished locale return 404 before activation
    const invalidRes = await fetch(`${PUBLIC_BASE}/es`)
    if (invalidRes.status !== 404) throw new Error(`Expected /es -> 404, got ${invalidRes.status}`)

    // 2. Activate EN & AR in local D1 via admin API (dev bypass header) and publish
    const adminHeaders = {
      'content-type': 'application/json',
      origin: ADMIN_BASE,
      'x-dev-admin-email': adminEmail,
    }
    const overviewRes = await fetch(`${ADMIN_BASE}/api/translations`, { headers: { 'x-dev-admin-email': adminEmail } })
    const overviewJson = await overviewRes.json()
    const items = overviewJson.data?.items ?? []
    for (const loc of ['en', 'ar']) {
      const locItems = items
        .filter((i) => i.locale === loc)
        .map((i) => ({ entityType: i.entityType, entityId: i.entityId }))
      if (locItems.length > 0) {
        const appRes = await fetch(`${ADMIN_BASE}/api/translations/approve`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            locale: loc,
            items: locItems,
            status: 'reviewed',
            correlationId: crypto.randomUUID(),
          }),
        })
        if (!appRes.ok) throw new Error(`Approve ${loc} failed: ${appRes.status} ${await appRes.text()}`)
      }
      const actRes = await fetch(`${ADMIN_BASE}/api/translations/locale`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          locale: loc,
          isPublished: true,
          correlationId: crypto.randomUUID(),
        }),
      })
      if (!actRes.ok) throw new Error(`Activate ${loc} failed: ${actRes.status} ${await actRes.text()}`)
    }

    const menuStateRes = await fetch(`${ADMIN_BASE}/api/menu`, { headers: { 'x-dev-admin-email': adminEmail } })
    const menuStateJson = await menuStateRes.json()
    const expectedVersion = menuStateJson.data?.publication?.version ?? 0
    const pubRes = await fetch(`${ADMIN_BASE}/api/publication/publish`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        expectedVersion,
        notes: 'Browser QA FR/EN/AR 273 Matrix',
        correlationId: crypto.randomUUID(),
      }),
    })
    if (!pubRes.ok) throw new Error(`Publish failed: ${pubRes.status} ${await pubRes.text()}`)

    // 3. Connect CDP and inspect all public & admin routes across 7 widths (273 combinations)
    const targetsRes = await fetch(`${CDP}/json/list`)
    const targets = await targetsRes.json()
    const pageTarget = targets.find((t) => t.type === 'page') ?? (await (await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })).json())
    const cdp = await CdpClient.connect(pageTarget.webSocketDebuggerUrl)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Network.enable')

    const consoleErrors = []
    cdp.on('Runtime.exceptionThrown', (params) => {
      const errText = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'Uncaught error'
      consoleErrors.push(errText)
      console.error(`[BROWSER CONSOLE ERROR] ${errText}`)
    })

    // Public pages: 2 pages x 3 locales = 6 canonical routes. `/en` and
    // `/en/menu` remain compatible English aliases for existing links.
    const publicRoutes = [
      // Home
      { surface: 'public', page: 'home', locale: 'en', path: '/', expectedLang: 'en', expectedDir: 'ltr' },
      { surface: 'public', page: 'home', locale: 'fr', path: '/fr', expectedLang: 'fr', expectedDir: 'ltr' },
      { surface: 'public', page: 'home', locale: 'ar', path: '/ar', expectedLang: 'ar', expectedDir: 'rtl' },
      // Menu
      { surface: 'public', page: 'menu', locale: 'en', path: '/menu', expectedLang: 'en', expectedDir: 'ltr' },
      { surface: 'public', page: 'menu', locale: 'fr', path: '/fr/menu', expectedLang: 'fr', expectedDir: 'ltr' },
      { surface: 'public', page: 'menu', locale: 'ar', path: '/ar/menu', expectedLang: 'ar', expectedDir: 'rtl' },
    ]

    // Admin pages: 11 pages x 3 locales = 33 routes
    const adminPagesList = [
      { page: 'overview', subPath: '' },
      { page: 'menu', subPath: '/menu' },
      { page: 'featured', subPath: '/featured' },
      { page: 'preview', subPath: '/preview' },
      { page: 'publication', subPath: '/publication' },
      { page: 'content', subPath: '/content' },
      { page: 'media', subPath: '/media' },
      { page: 'restaurant', subPath: '/restaurant' },
      { page: 'seo', subPath: '/seo' },
      { page: 'history', subPath: '/history' },
      { page: 'settings', subPath: '/settings' },
    ]

    const adminRoutes = []
    for (const ap of adminPagesList) {
      for (const loc of LOCALES) {
        adminRoutes.push({
          surface: 'admin',
          page: ap.page,
          locale: loc,
          path: `${ap.subPath || '/'}?ui_locale=${loc}`,
          expectedLang: loc,
          expectedDir: loc === 'ar' ? 'rtl' : 'ltr',
        })
      }
    }

    const allRoutes = [...publicRoutes, ...adminRoutes]
    console.log(`Starting matrix verification: ${allRoutes.length} routes x ${WIDTHS.length} widths = ${allRoutes.length * WIDTHS.length} combinations...`)

    const results = []
    let completedCount = 0

    // Set dev header for admin routes
    await cdp.send('Network.setExtraHTTPHeaders', { headers: { 'x-dev-admin-email': adminEmail } })

    for (const route of allRoutes) {
      const baseUrl = route.surface === 'public' ? PUBLIC_BASE : ADMIN_BASE
      const fullUrl = `${baseUrl}${route.path}`

      // First navigate with desktop viewport
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      })
      const loadPromise = new Promise((resolve) => cdp.once('Page.loadEventFired', resolve))
      await cdp.send('Page.navigate', { url: fullUrl })
      await Promise.race([loadPromise, sleep(8000)])
      await sleep(350)

      for (const width of WIDTHS) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        })
        await sleep(150)

        const evalRes = await cdp.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `(() => {
            const html = document.documentElement;
            const bodyText = document.body.innerText || '';
            const overflow = html.scrollWidth > window.innerWidth + 1;
            const hasArabic = /[\\u0600-\\u06FF]/.test(bodyText);
            const culprits = [];
            if (overflow) {
              for (const el of document.querySelectorAll('*')) {
                const r = el.getBoundingClientRect();
                if (r.right > window.innerWidth + 2) {
                  culprits.push({
                    tag: el.tagName,
                    id: el.id,
                    className: (el.className || '').toString().slice(0, 80),
                    right: Math.round(r.right),
                    width: Math.round(r.width),
                    scrollWidth: el.scrollWidth,
                  });
                }
              }
            }
            return {
              lang: html.getAttribute('lang') || '',
              dir: html.getAttribute('dir') || 'ltr',
              overflow,
              scrollWidth: html.scrollWidth,
              innerWidth: window.innerWidth,
              hasArabic,
              title: document.title,
              culprits: culprits.slice(0, 10),
            };
          })()`,
        })
        const info = evalRes.result?.value ?? {}

        if (info.lang !== route.expectedLang) {
          throw new Error(`[FAIL] ${route.surface} ${route.page} (${route.locale}) @${width}px: expected lang=${route.expectedLang}, got ${info.lang}`)
        }
        if (info.dir !== route.expectedDir) {
          throw new Error(`[FAIL] ${route.surface} ${route.page} (${route.locale}) @${width}px: expected dir=${route.expectedDir}, got ${info.dir}`)
        }
        if (info.overflow) {
          console.error('Culprits causing overflow:', JSON.stringify(info.culprits, null, 2))
          throw new Error(`[FAIL] ${route.surface} ${route.page} (${route.locale}) @${width}px: horizontal overflow (${info.scrollWidth} > ${info.innerWidth})`)
        }
        if (route.locale === 'ar' && !info.hasArabic) {
          throw new Error(`[FAIL] ${route.surface} ${route.page} (${route.locale}) @${width}px: missing Arabic characters in rendered document`)
        }

        const caseResult = {
          surface: route.surface,
          page: route.page,
          locale: route.locale,
          path: route.path,
          width,
          height: 900,
          expectedLang: route.expectedLang,
          actualLang: info.lang,
          expectedDir: route.expectedDir,
          actualDir: info.dir,
          scrollWidth: info.scrollWidth,
          innerWidth: info.innerWidth,
          overflow: info.overflow,
          hasArabic: info.hasArabic,
          status: 'PASS',
        }
        results.push(caseResult)
        completedCount++

        // Capture evidence screenshots on representative widths (390 & 1440) for visual inspection
        const isRepresentative = (width === 1440 || width === 390) && (
          route.surface === 'public' ||
          ['overview', 'publication', 'content', 'seo', 'restaurant', 'media'].includes(route.page)
        )
        if (isRepresentative) {
          const shotName = `${route.surface}-${route.page}-${route.locale}-${width}.png`
          const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
          fs.writeFileSync(path.join(OUT_DIR, shotName), Buffer.from(shot.data, 'base64'))
        }
      }
    }

    if (consoleErrors.length > 0) {
      throw new Error(`Uncaught runtime console errors detected: ${consoleErrors.join('; ')}`)
    }

    // 4. Rollback local snapshot back to baseline so local state stays clean
    const latestMenu = await (await fetch(`${ADMIN_BASE}/api/menu`, { headers: { 'x-dev-admin-email': adminEmail } })).json()
    const currentVer = latestMenu.data?.publication?.version
    if (currentVer !== undefined && currentVer > expectedVersion) {
      await fetch(`${ADMIN_BASE}/api/publication/rollback`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          version: expectedVersion,
          expectedVersion: currentVer,
          correlationId: crypto.randomUUID(),
        }),
      })
    }

    const matrixReport = {
      generatedAt: new Date().toISOString(),
      scope: 'Complete Multilingual Browser Matrix (Chromium CDP)',
      totalCombinations: results.length,
      passedCombinations: results.filter((r) => r.status === 'PASS').length,
      failedCombinations: results.filter((r) => r.status !== 'PASS').length,
      widths: WIDTHS,
      locales: LOCALES,
      publicPages: ['home', 'menu'],
      adminPages: adminPagesList.map((p) => p.page),
      results,
    }

    fs.writeFileSync(path.join(OUT_DIR, 'matrix-results.json'), JSON.stringify(matrixReport, null, 2))
    console.log(`\n======================================================`)
    console.log(`[SUCCESS] 273/273 BROWSER MATRIX COMBINATIONS PASSED!`)
    console.log(`- 2 Public Pages x 3 Locales = 6 Routes x 7 Widths = 42 combinations`)
    console.log(`- 11 Admin Pages x 3 Locales = 33 Routes x 7 Widths = 231 combinations`)
    console.log(`- Total: 273 verified cases with 0 overflows and 0 console errors`)
    console.log(`- Report written to: ${path.join(OUT_DIR, 'matrix-results.json')}`)
    console.log(`======================================================\n`)

    cdp.close()
  } finally {
    for (const child of [publicProc, adminProc, chromeProc]) {
      try {
        if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
        else child.kill()
      } catch { /* already stopped */ }
    }
    for (const dir of [stateDir, profileDir]) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 })
    }
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
