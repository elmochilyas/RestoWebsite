import { artifactPath } from '../artifact-path.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CDP = process.env.P7_CDP ?? 'http://127.0.0.1:9226'
const CHROME = process.env.P7_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const CHROME_PROFILE = process.env.P7_CHROME_PROFILE ?? path.join(os.tmpdir(), 'opencode', 'chrome-preview-cls')
const ADMIN_BASE = process.env.P7_ADMIN_BASE ?? 'http://127.0.0.1:4325'
const OUT = process.env.P7_CLS_OUT ?? artifactPath('admin-cls/after')
const ADMIN_EMAIL = process.env.P7_ADMIN_EMAIL ?? 'owner@example.test'
const TARGET = Number(process.env.P7_CLS_TARGET ?? '0.10')
const WIDTHS = (process.env.P7_CLS_WIDTHS ?? '390,768,1024,1440').split(',').map(Number).filter(Boolean)
const STATES = (process.env.P7_CLS_ROUTES ?? 'overview,menu,featured,preview,publication,content,media,restaurant,seo,history,settings').split(',')
const LOADS = (process.env.P7_CLS_LOADS ?? 'cold,warm').split(',').map((value) => value.trim()).filter(Boolean)
const STRICT = process.env.P7_CLS_STRICT !== '0'
const TRACE_WIDTH = Number(process.env.P7_CLS_TRACE_WIDTH ?? '1440')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let chromeProcess = null

async function cdpReady() {
  try {
    const response = await fetch(`${CDP}/json/version`)
    return response.ok
  } catch {
    return false
  }
}

async function ensureChrome() {
  if (await cdpReady()) return
  if (!fs.existsSync(CHROME)) throw new Error(`Chrome introuvable: ${CHROME}`)
  chromeProcess = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${new URL(CDP).port || '9226'}`,
      `--user-data-dir=${CHROME_PROFILE}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=1440,900',
      'about:blank',
    ],
    { detached: true, stdio: 'ignore' },
  )
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(250)
    if (await cdpReady()) return
  }
  throw new Error(`CDP non disponible sur ${CDP}`)
}

process.on('exit', () => {
  if (chromeProcess && !chromeProcess.killed) chromeProcess.kill()
})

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
    const listeners = this.listeners.get(method) ?? []
    listeners.push(listener)
    this.listeners.set(method, listeners)
  }

  clear() {
    this.listeners.clear()
  }
}

async function browserTarget() {
  const response = await fetch(`${CDP}/json/list`)
  const targets = await response.json()
  const page = targets.find((target) => target.type === 'page')
  if (page) return page.webSocketDebuggerUrl
  const created = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' })
  return (await created.json()).webSocketDebuggerUrl
}

const INSTRUMENTATION = `(() => {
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
  const rect = (value) => value ? {
    top: Math.round(value.top),
    left: Math.round(value.left),
    width: Math.round(value.width),
    height: Math.round(value.height),
  } : null
  window.__PREVIEW_CLS__ = { shifts: [], apiDoneAt: null }
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      window.__PREVIEW_CLS__.shifts.push({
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

  // Optional adverse-response runs retain native shift entries and use no input.
  const mode = new URLSearchParams(location.search).get('auditMode') || 'normal'
  window.__PREVIEW_CLS_MODE__ = mode
  const originalFetch = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url
    if (url.includes('/api/') && mode === 'failed') {
      await new Promise(resolve => setTimeout(resolve, 800))
      return new Response(JSON.stringify({error: {code: 'AUDIT_UNAVAILABLE', message: 'Service temporairement indisponible.'}}), {status: 503, headers: {'content-type': 'application/json'}})
    }
    const response = await originalFetch(input, init)
    if (url.includes('/api/') && mode === 'slow') await new Promise(resolve => setTimeout(resolve, 1000))
    if (url.includes('/api/') && mode === 'empty' && response.ok) {
      const emptyLists = value => Array.isArray(value) ? [] : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([key, child]) => [key, emptyLists(child)])) : value
      return new Response(JSON.stringify(emptyLists(await response.json())), {status: response.status, headers: {'content-type': 'application/json'}})
    }
    return response
  }
})()`

const SNAPSHOT = `(() => {
  const rectOf = (selector) => {
    const node = document.querySelector(selector)
    if (!node) return null
    const rect = node.getBoundingClientRect()
    return {
      top: Math.round(rect.top),
      left: Math.round(rect.left),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    }
  }
  const cards = [...document.querySelectorAll('.section-stack > .card')].map((node, index) => {
    const rect = node.getBoundingClientRect()
    return {
      index,
      label: (node.querySelector('h3')?.textContent || '').trim(),
      top: Math.round(rect.top),
      height: Math.round(rect.height),
    }
  })
  const resources = performance.getEntriesByType('resource')
    .filter((entry) => /font|image/i.test(entry.initiatorType || entry.name))
    .map((entry) => ({
      name: entry.name.slice(-120),
      initiatorType: entry.initiatorType,
      durationMs: Math.round(entry.duration),
    }))
  return {
    hasAdminShell: Boolean(document.querySelector("main.main .card") && document.querySelector(".page-heading h1")),
    geometry: {
      status: rectOf('[data-preview-status]'),
      summary: rectOf('[data-preview-summary]'),
      actions: rectOf('[data-preview-actions]'),
      catalog: rectOf('[data-preview-catalog]'),
      issues: rectOf('[data-preview-issues]'),
      main: rectOf('main.main'),
      cards,
    },
    shifts: window.__PREVIEW_CLS__?.shifts ?? [],
    apiDoneAt: window.__PREVIEW_CLS__?.apiDoneAt ?? null,
    mode: window.__PREVIEW_CLS_MODE__ || 'normal',
    fontStatus: document.fonts?.status ?? null,
    resourceCount: performance.getEntriesByType('resource').length,
    cachedResources: performance.getEntriesByType('resource').filter(r => r.transferSize === 0 && r.decodedBodySize > 0).length,
    fontAndImageResources: resources.slice(0, 12),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth,
    bodyTextSample: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 3000),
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

function geometryDelta(initial, final) {
  const keys = ['status', 'summary', 'actions', 'catalog', 'issues', 'main']
  const delta = {}
  for (const key of keys) {
    const before = initial?.geometry?.[key]
    const after = final?.geometry?.[key]
    delta[key] = before && after
      ? { heightBefore: before.height, heightAfter: after.height, topBefore: before.top, topAfter: after.top }
      : { heightBefore: before?.height ?? null, heightAfter: after?.height ?? null }
  }
  const beforeCards = initial?.geometry?.cards ?? []
  const afterCards = final?.geometry?.cards ?? []
  delta.cards = afterCards.map((card, index) => ({
    label: card.label,
    topBefore: beforeCards[index]?.top ?? null,
    topAfter: card.top,
    topDelta: beforeCards[index] ? card.top - beforeCards[index].top : null,
    heightBefore: beforeCards[index]?.height ?? null,
    heightAfter: card.height,
  }))
  return delta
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

async function capture(client, filename) {
  const shot = await client.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  })
  fs.writeFileSync(path.join(OUT, filename), Buffer.from(shot.data, 'base64'))
  return filename
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  await ensureChrome()
  const client = await CdpClient.connect(await browserTarget())
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Page.bringToFront')
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENTATION })

  const results = []
  let traceFile = null

  for (const width of WIDTHS) {
    for (const state of STATES) {
      for (const load of LOADS) {
        const wantsTrace = width === TRACE_WIDTH && load === 'cold'
        const traceEvents = []
        let tracingDone = null
        if (wantsTrace) {
          tracingDone = new Promise((resolve) => {
            client.on('Tracing.dataCollected', (params) => {
              for (const event of params.value ?? []) traceEvents.push(event)
            })
            client.on('Tracing.tracingComplete', resolve)
          })
          await client.send('Tracing.start', {
            transferMode: 'ReportEvents',
            traceConfig: {
              includedCategories: [
                'devtools.timeline',
                'disabled-by-default-devtools.timeline',
                'disabled-by-default-layout-shift-tracking',
                'blink',
                'blink.user_timing',
                'loading',
              ],
            },
          })
        }

        await client.send('Emulation.setDeviceMetricsOverride', {
          width,
          height: 900,
          deviceScaleFactor: 1,
          mobile: false,
        })
        await client.send('Network.enable')
        await client.send('Network.setExtraHTTPHeaders', { headers: { 'x-dev-admin-email': ADMIN_EMAIL } })
        await client.send('Network.setCacheDisabled', { cacheDisabled: load === 'cold' })
        if (load === 'cold') await client.send('Network.clearBrowserCache')


        const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        await client.send('Page.navigate', { url: 'about:blank' })
        await sleep(600) // No recent-input carryover from a previous navigation.
        const url = `${ADMIN_BASE}/${state === 'overview' ? '' : state}?p7Run=${runId}&auditMode=${process.env.P7_CLS_MODE ?? 'normal'}`
        const loaded = new Promise((resolve) => client.on('Page.loadEventFired', resolve))
        await client.send('Page.navigate', { url })
        await Promise.race([loaded, sleep(15000)])
        const initial = await evaluate(client, SNAPSHOT)
        const initialScreenshot = wantsTrace
          ? await capture(client, `preview-${width}-${state}-${load}-initial.png`)
          : null
        await evaluate(client, WAIT_SETTLE)
        const final = await evaluate(client, SNAPSHOT)
        const screenshot = await capture(client, `preview-${width}-${state}-${load}.png`)
        const cls = clsFromShifts(final.shifts ?? [])
        const result = {
          width,
          state,
          load,
          url,
          cls,
          initialScreenshot,
          screenshot,
          geometryDelta: geometryDelta(initial, final),
          topShifts: topShifts(final.shifts ?? []),
          shifts: final.shifts,
          final: {
            mode: final.mode,
            fontStatus: final.fontStatus,
            apiDoneAt: final.apiDoneAt,
            resourceCount: final.resourceCount,
            cachedResources: final.cachedResources,
            fontAndImageResources: final.fontAndImageResources,
            horizontalOverflow: final.scrollWidth > final.innerWidth + 1,
            stateVisible: final.hasAdminShell,
            cards: final.geometry.cards,
          },
        }
        results.push(result)
        console.log(`${width}px ${state} ${load}: CLS ${cls.cls} (${cls.qualifyingShifts} shifts)`)

        if (wantsTrace && tracingDone) {
          await client.send('Tracing.end')
          await Promise.race([tracingDone, sleep(12000)])
          traceFile = `trace-${width}-${state}-${load}.json`
          fs.writeFileSync(path.join(OUT, traceFile), `${JSON.stringify(traceEvents)}\n`)
        }
        client.clear()
      }
    }
  }

  const clsValues = results.map((result) => result.cls.cls).filter(Number.isFinite)
  const failures = results
    .filter((result) => result.cls.cls > TARGET || !result.final.stateVisible || result.final.horizontalOverflow || result.cls.excludedByInputCount > 0)
    .map((result) => ({
      key: `${result.width}px ${result.state} ${result.load}`,
      cls: result.cls.cls,
      stateVisible: result.final.stateVisible,
      horizontalOverflow: result.final.horizontalOverflow,
    }))
  const summary = {
    generatedAt: new Date().toISOString(),
    scope: 'all admin routes, built local Worker, native Chromium layout-shift entries',
    note: 'Local Chromium CDP diagnostic measurements against the built admin Worker, not field Core Web Vitals.',
    target: TARGET,
    targetMet: failures.length === 0,
    cases: results.length,
    maxCls: clsValues.length > 0 ? Math.max(...clsValues) : null,
    averageCls: clsValues.length > 0
      ? round(clsValues.reduce((sum, value) => sum + value, 0) / clsValues.length)
      : null,
    failures,
    traceFile,
    browser: await (await fetch(`${CDP}/json/version`)).json(),
    excludedByInputCount: results.reduce((n, r) => n + r.cls.excludedByInputCount, 0),
  }
  fs.writeFileSync(path.join(OUT, 'cls-results.json'), `${JSON.stringify(results, null, 2)}\n`)
  fs.writeFileSync(path.join(OUT, 'cls-summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
  console.log(JSON.stringify(summary, null, 2))
  client.socket.close()
  if (chromeProcess && !chromeProcess.killed) chromeProcess.kill()
  if (STRICT && failures.length > 0) process.exitCode = 1
  process.exit(process.exitCode ?? 0)
}

main().catch((error) => {
  console.error(error)
  if (chromeProcess && !chromeProcess.killed) chromeProcess.kill()
  process.exit(1)
})
