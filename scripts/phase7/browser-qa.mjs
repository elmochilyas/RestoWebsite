import { artifactPath } from '../artifact-path.mjs'
import fs from 'node:fs'
import path from 'node:path'

const CDP = process.env.P7_CDP ?? 'http://127.0.0.1:9225'
const PUBLIC_BASE = process.env.P7_PUBLIC_BASE ?? 'http://127.0.0.1:4324'
const ADMIN_BASE = process.env.P7_ADMIN_BASE ?? 'http://127.0.0.1:4325'
const OUT = process.env.P7_OUT ?? artifactPath('phase7')
const ADMIN_EMAIL = process.env.P7_ADMIN_EMAIL ?? 'owner@example.test'
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1440]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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
      const listeners = this.listeners.get(message.method) ?? []
      for (const listener of listeners) listener(message.params)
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
    const listeners = this.listeners.get(method) ?? []
    listeners.push(listener)
    this.listeners.set(method, listeners)
  }

  clear() {
    this.listeners.clear()
  }
}

const PUBLIC_PORT = Number(process.env.P7_PUBLIC_PORT ?? 4324)
const ADMIN_PORT = Number(process.env.P7_ADMIN_PORT ?? 4325)

async function observability(port, route, body) {
  const response = await fetch(
    `http://127.0.0.1:${port}/cdn-cgi/local/explorer/api/local/observability/${route}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    },
  )
  if (!response.ok) throw new Error(`observability ${route} on ${port}: HTTP ${response.status}`)
  return response.json()
}

async function traceSummary(port) {
  const body = await observability(port, 'query', {
    sql: `SELECT COUNT(DISTINCT trace_id) AS requests,
                 SUM(CASE WHEN name = 'd1_all' THEN 1 ELSE 0 END) AS d1Queries,
                 SUM(CASE WHEN name = 'kv_get' THEN 1 ELSE 0 END) AS kvGets,
                 SUM(CASE WHEN name = 'r2_head' THEN 1 ELSE 0 END) AS r2Heads,
                 SUM(CASE WHEN name = 'r2_get' THEN 1 ELSE 0 END) AS r2Gets,
                 AVG(CASE WHEN parent_id IS NULL THEN duration_ms END) AS avgRootDurationMs,
                 MAX(CASE WHEN parent_id IS NULL THEN duration_ms END) AS maxRootDurationMs
            FROM spans`,
  })
  const columns = body.result?.columns ?? []
  const row = body.result?.rows?.[0] ?? []
  return Object.fromEntries(columns.map((column, index) => [column, row[index] ?? 0]))
}

async function browserTarget() {
  const response = await fetch(`${CDP}/json/list`)
  const targets = await response.json()
  const page = targets.find((target) => target.type === 'page')
  if (page) return page.webSocketDebuggerUrl
  const created = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })
  return (await created.json()).webSocketDebuggerUrl
}

function diagnosticCollector(client, state) {
  client.on('Runtime.consoleAPICalled', (params) => {
    if (params.type !== 'error' && params.type !== 'warning') return
    state.console.push({
      type: params.type,
      text: params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '),
    })
  })
  client.on('Runtime.exceptionThrown', (params) => {
    state.exceptions.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text)
  })
  client.on('Network.responseReceived', (params) => {
    if (params.response.status >= 400) {
      state.httpErrors.push({ status: params.response.status, url: params.response.url })
    }
  })
  client.on('Network.loadingFailed', (params) => {
    if (params.errorText !== 'net::ERR_ABORTED') {
      state.networkFailures.push({ error: params.errorText, url: params.requestId })
    }
  })
}

const METRICS = `(async () => {
  const root = document.documentElement;
  const images = [...document.images];
  const focusables = [...document.querySelectorAll('a,button,input,select,textarea,[tabindex]')]
    .filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
  const offscreen = [...document.querySelectorAll('body *')]
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0 && (rect.right > innerWidth + 1 || rect.left < -1))
    .slice(0, 12)
    .map(({ el, rect }) => ({
      tag: el.tagName.toLowerCase(),
      className: String(el.className || '').slice(0, 80),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
    }));
  const links = [...document.querySelectorAll('a[href]')].map((a) => ({
    text: (a.textContent || '').trim().slice(0, 50),
    href: a.getAttribute('href'),
  }));
  const headings = [...document.querySelectorAll('h1,h2,h3')].map((h) => ({
    level: h.tagName.toLowerCase(),
    text: (h.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 90),
  }));
  const navToggle = document.querySelector('button[aria-controls], button[aria-label*="menu"], button[aria-label*="Menu"]');

  const collectPaintEntries = (type) => new Promise((resolve) => {
    try {
      const observer = new PerformanceObserver((list) => {
        resolve(list.getEntries().map((entry) => ({
          name: entry.name,
          startTime: Math.round(entry.startTime),
          value: entry.value ?? entry.duration ?? 0,
          size: entry.size ?? null,
          hadRecentInput: entry.hadRecentInput ?? null,
        })));
        observer.disconnect();
      });
      observer.observe({ type, buffered: true });
      setTimeout(() => { observer.disconnect(); resolve([]) }, 200);
    } catch {
      resolve([]);
    }
  });
  const [lcpEntries, layoutShiftEntries] = await Promise.all([
    collectPaintEntries('largest-contentful-paint'),
    collectPaintEntries('layout-shift'),
  ]);
  const navigation = performance.getEntriesByType('navigation')[0];
  const resources = performance.getEntriesByType('resource').map((entry) => ({
    name: entry.name,
    initiatorType: entry.initiatorType,
    transferSize: entry.transferSize ?? 0,
    encodedBodySize: entry.encodedBodySize ?? 0,
    decodedBodySize: entry.decodedBodySize ?? 0,
    durationMs: Math.round(entry.duration),
  }));
  const resourcesByType = {};
  for (const entry of resources) {
    const bucket = resourcesByType[entry.initiatorType] ??= { count: 0, transferBytes: 0 };
    bucket.count += 1;
    bucket.transferBytes += entry.transferSize;
  }
  const largestResources = [...resources]
    .sort((a, b) => b.transferSize - a.transferSize)
    .slice(0, 5)
    .map((entry) => ({ ...entry, name: entry.name.slice(-120) }));
  const clsFromEntries = (entries) => {
    const eligible = entries
      .filter((entry) => !entry.hadRecentInput)
      .slice()
      .sort((a, b) => a.startTime - b.startTime);
    let best = 0;
    let windowScore = 0;
    let windowStart = null;
    let windowLast = null;
    for (const entry of eligible) {
      const time = entry.startTime;
      if (windowStart === null || time - windowLast > 1000 || time - windowStart > 5000) {
        best = Math.max(best, windowScore);
        windowScore = 0;
        windowStart = time;
      }
      windowScore += Number(entry.value || 0);
      windowLast = time;
    }
    return Math.max(best, windowScore);
  };
  const cls = clsFromEntries(layoutShiftEntries);

  return {
    title: document.title,
    readyState: document.readyState,
    lang: document.documentElement.lang,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    scrollWidth: root.scrollWidth,
    horizontalOverflow: root.scrollWidth > innerWidth + 1,
    stylesheets: document.styleSheets.length,
    images: {
      total: images.length,
      broken: images.filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.currentSrc || img.src),
      pending: images.filter((img) => !img.complete).length,
      details: images.slice(0, 10).map((img) => {
        const match = resources.find((entry) => entry.name === (img.currentSrc || img.src));
        return {
          src: (img.currentSrc || img.src).slice(-120),
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          displayWidth: Math.round(img.getBoundingClientRect().width),
          displayHeight: Math.round(img.getBoundingClientRect().height),
          transferBytes: match?.transferSize ?? null,
        };
      }),
    },
    focusables: focusables.length,
    offscreen,
    headings,
    links,
    navToggle: navToggle ? {
      label: navToggle.getAttribute('aria-label'),
      expanded: navToggle.getAttribute('aria-expanded'),
      display: getComputedStyle(navToggle).display,
    } : null,
    bodyTextSample: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 500),
    performance: {
      lcp: lcpEntries.at(-1) ?? null,
      cls: Number(cls.toFixed(4)),
      navigation: navigation ? {
        ttfbMs: Math.round(navigation.responseStart - navigation.requestStart),
        domContentLoadedMs: Math.round(navigation.domContentLoadedEventEnd - navigation.startTime),
        loadMs: Math.round(navigation.loadEventEnd - navigation.startTime),
      } : null,
      resources: {
        count: resources.length,
        totalTransferBytes: resources.reduce((total, entry) => total + entry.transferSize, 0),
        byInitiatorType: resourcesByType,
        largest: largestResources,
      },
    },
  };
})()`

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  await Promise.allSettled([
    observability(PUBLIC_PORT, 'clear'),
    observability(ADMIN_PORT, 'clear'),
  ])
  const client = await CdpClient.connect(await browserTarget())
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Network.enable')
  await client.send('Log.enable')

  const results = []
  for (const admin of [false, true]) {
    const routes = admin
      ? ['/', '/menu', '/content', '/featured', '/restaurant', '/media', '/seo', '/publication', '/preview', '/history', '/settings']
      : ['/', '/menu']
    const widths = admin ? [390, 1440] : WIDTHS
    for (const route of routes) {
      for (const width of widths) {
        const state = { console: [], exceptions: [], httpErrors: [], networkFailures: [] }
        diagnosticCollector(client, state)
        await client.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: width < 768,
        })
        await client.send('Network.setExtraHTTPHeaders', {
          headers: admin ? { 'x-dev-admin-email': ADMIN_EMAIL } : {},
        })
        const loaded = new Promise((resolve) => client.on('Page.loadEventFired', resolve))
        const url = `${admin ? ADMIN_BASE : PUBLIC_BASE}${route}`
        await client.send('Page.navigate', { url })
        await Promise.race([loaded, sleep(15000)])
        await sleep(1600)
        const evaluation = await client.send('Runtime.evaluate', {
          expression: METRICS,
          returnByValue: true,
          awaitPromise: true,
        })
        const metrics = evaluation.result.value
        const shot = await client.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: false,
        })
        const filename = `${admin ? 'admin' : 'public'}-${route === '/' ? 'home' : route.slice(1).replaceAll('/', '-')}-${width}.png`
        fs.writeFileSync(path.join(OUT, filename), Buffer.from(shot.data, 'base64'))
        results.push({
          kind: admin ? 'admin' : 'public',
          route,
          width,
          url,
          screenshot: filename,
          metrics,
          diagnostics: state,
        })
        client.clear()
        console.log(`${admin ? 'admin' : 'public'} ${route} ${width}: ${metrics?.title ?? 'no metrics'}`)
      }
    }
  }

  fs.writeFileSync(path.join(OUT, 'results.json'), `${JSON.stringify(results, null, 2)}\n`)
  const median = (values) => {
    if (values.length === 0) return null
    const sorted = [...values].sort((a, b) => a - b)
    const middle = Math.floor(sorted.length / 2)
    return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
  }
  const lcpValues = results
    .map((r) => r.metrics?.performance?.lcp?.startTime)
    .filter((value) => Number.isFinite(value))
  const clsValues = results
    .map((r) => r.metrics?.performance?.cls)
    .filter((value) => Number.isFinite(value))
  const ttfbValues = results
    .map((r) => r.metrics?.performance?.navigation?.ttfbMs)
    .filter((value) => Number.isFinite(value))
  const summary = {
    cases: results.length,
    consoleErrors: results.reduce((n, r) => n + r.diagnostics.console.filter((c) => c.type === 'error').length, 0),
    exceptions: results.reduce((n, r) => n + r.diagnostics.exceptions.length, 0),
    httpErrors: results.reduce((n, r) => n + r.diagnostics.httpErrors.length, 0),
    brokenImages: results.reduce((n, r) => n + (r.metrics?.images.broken.length ?? 0), 0),
    horizontalOverflow: results.filter((r) => r.metrics?.horizontalOverflow).map((r) => `${r.kind} ${r.route} ${r.width}`),
    performance: {
      note: 'Local Chromium CDP measurements against local built Workers. These are diagnostic timing signals, not field Core Web Vitals or Workers CPU-time evidence.',
      lcp: {
        availableCases: lcpValues.length,
        medianMs: median(lcpValues),
        maxMs: lcpValues.length > 0 ? Math.max(...lcpValues) : null,
      },
      cls: {
        availableCases: clsValues.length,
        max: clsValues.length > 0 ? Math.max(...clsValues) : null,
      },
      ttfb: {
        availableCases: ttfbValues.length,
        medianMs: median(ttfbValues),
        maxMs: ttfbValues.length > 0 ? Math.max(...ttfbValues) : null,
      },
      totalResourceTransferBytes: results.reduce(
        (total, r) => total + (r.metrics?.performance?.resources?.totalTransferBytes ?? 0),
        0,
      ),
      localTraces: {
        public: await traceSummary(PUBLIC_PORT).catch((error) => ({ error: String(error) })),
        admin: await traceSummary(ADMIN_PORT).catch((error) => ({ error: String(error) })),
      },
    },
  }
  fs.writeFileSync(path.join(OUT, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
  console.log(JSON.stringify(summary, null, 2))
  client.socket.close()
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
