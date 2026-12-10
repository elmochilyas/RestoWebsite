import { artifactPath } from '../artifact-path.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CDP = process.env.P7_CDP ?? 'http://127.0.0.1:9225'
const CHROME = process.env.P7_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const ADMIN_BASE = process.env.P7_ADMIN_BASE ?? 'http://127.0.0.1:4325'
const OUT = process.env.P7_UX_OUT ?? artifactPath('admin-ux')
const BASELINE = process.env.P7_BASELINE_OUT ?? artifactPath('phase7')
const ADMIN_EMAIL = process.env.P7_ADMIN_EMAIL ?? 'owner@example.test'
const CHROME_PROFILE = process.env.P7_CHROME_PROFILE ?? path.join(os.tmpdir(), 'opencode', 'chrome-ux-qa')
const RESPONSIVE_WIDTHS = [320, 360, 390, 430, 768, 1024, 1440]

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
      `--remote-debugging-port=${new URL(CDP).port || '9225'}`,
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

const METRICS = `(async () => {
  const root = document.documentElement;
  const focusables = [...document.querySelectorAll('a,button,input,select,textarea,[tabindex]')]
    .filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
  const offscreen = [...document.querySelectorAll('body *')]
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0 && (rect.right > innerWidth + 1 || rect.left < -1))
    .slice(0, 8)
    .map(({ el, rect }) => ({
      tag: el.tagName.toLowerCase(),
      className: String(el.className || '').slice(0, 80),
      left: Math.round(rect.left),
      right: Math.round(rect.right),
    }));
  return {
    title: document.title,
    viewport: { width: innerWidth, height: innerHeight },
    scrollWidth: root.scrollWidth,
    horizontalOverflow: root.scrollWidth > innerWidth + 1,
    focusables: focusables.length,
    offscreen,
    bodyText: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 6000),
  };
})()`

const FETCH_STUB = `(() => {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || String(input);
    if ((init?.method || '').toUpperCase() === 'POST' && url.includes('/api/publication/publish')) {
      const mode = window.__UX_QA_MODE__ || null;
      if (mode) {
        const headers = { 'content-type': 'application/json' };
        if (mode === 'success') {
          return new Response(JSON.stringify({ data: {
            version: window.__UX_QA_VERSION__ || 99,
            snapshotKey: 'local/qa',
            checksumSha256: 'qa',
            publishedAt: new Date().toISOString(),
            immutable: true,
          }}), { status: 200, headers });
        }
        if (mode === 'conflict') {
          return new Response(JSON.stringify({ error: {
            code: 'CONFLICT',
            message: 'La publication a changé entre-temps.',
          }, logoutUrl: null }), { status: 409, headers });
        }
        return new Response(JSON.stringify({ error: {
          code: 'PUBLICATION_FAILED',
          message: 'Échec de publication simulé.',
        }, logoutUrl: null }), { status: 500, headers });
      }
    }
    return original(input, init);
  };
})()`

function copyBaselineScreenshots() {
  if (!fs.existsSync(BASELINE)) return 0
  const beforeDir = path.join(OUT, 'before')
  fs.mkdirSync(beforeDir, { recursive: true })
  const routes = ['home', 'menu', 'content', 'featured', 'restaurant', 'media', 'seo', 'publication', 'preview', 'history', 'settings']
  let copied = 0
  for (const route of routes) {
    for (const width of [390, 1440]) {
      const name = `admin-${route}-${width}.png`
      const source = path.join(BASELINE, name)
      if (fs.existsSync(source)) {
        fs.copyFileSync(source, path.join(beforeDir, name))
        copied += 1
      }
    }
  }
  return copied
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

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const baselineCopied = copyBaselineScreenshots()
  await ensureChrome()
  const client = await CdpClient.connect(await browserTarget())
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Network.enable')
  await client.send('Log.enable')
  await client.send('Network.setExtraHTTPHeaders', { headers: { 'x-dev-admin-email': ADMIN_EMAIL } })
  await client.send('Page.addScriptToEvaluateOnNewDocument', { source: FETCH_STUB })

  const checks = []
  const screenshots = []
  const diagnostics = []

  const assert = (name, condition, detail = {}) => {
    checks.push({ name, ok: Boolean(condition), detail })
    console.log(`${condition ? 'PASS' : 'FAIL'} ${name}`)
  }

  const includesLabel = (haystack, needle) => String(haystack ?? '').toLowerCase().includes(needle.toLowerCase())

  const evaluate = async (expression) => {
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

  const screenshot = async (name) => {
    const shot = await client.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    })
    fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(shot.data, 'base64'))
    screenshots.push(`${name}.png`)
  }

  const navigate = async (route, width, height = 900) => {
    const state = { route, width, console: [], exceptions: [], httpErrors: [], networkFailures: [] }
    diagnosticCollector(client, state)
    await client.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 768,
    })
    const loaded = new Promise((resolve) => client.on('Page.loadEventFired', resolve))
    await client.send('Page.navigate', { url: `${ADMIN_BASE}${route}` })
    await Promise.race([loaded, sleep(15000)])
    await sleep(1500)
    const metrics = await evaluate(METRICS)
    state.metrics = metrics
    diagnostics.push(state)
    client.clear()
    return metrics
  }

  const pressKey = async (key, code, windowsVirtualKeyCode) => {
    const base = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode }
    if (key === 'Enter') {
      await client.send('Input.dispatchKeyEvent', { ...base, type: 'rawKeyDown', text: '\r' })
      await client.send('Input.dispatchKeyEvent', { ...base, type: 'char', text: '\r' })
      await client.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' })
      return
    }
    await client.send('Input.dispatchKeyEvent', { ...base, type: 'keyDown' })
    await client.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' })
  }

  // Workflow 1: dashboard shell and navigation labels.
  const overviewMetrics = await navigate('/', 1440)
  const shell = await evaluate(`(() => {
    const text = document.body.innerText;
    return {
      text,
      settingsLabel: [...document.querySelectorAll('.nav-link')].some((a) => a.textContent.includes('Session et accès')),
      plannedCount: document.querySelectorAll('.nav-badge').length,
      headingCount: document.querySelectorAll('h1').length,
      duplicateIntroH2: [...document.querySelectorAll('main h2')].some((h) => h.textContent.trim() === document.querySelector('h1')?.textContent.trim()),
    };
  })()`)
  assert('dashboard exposes available Session et accès entry', shell.settingsLabel)
  assert('dashboard has no planned navigation entry', shell.plannedCount === 0, { count: shell.plannedCount })
  assert('dashboard has one page title and no duplicate intro heading', shell.headingCount === 1 && !shell.duplicateIntroH2)
  assert('dashboard has no horizontal overflow at 1440px', !overviewMetrics.horizontalOverflow, {
    scrollWidth: overviewMetrics.scrollWidth,
    offscreen: overviewMetrics.offscreen,
  })
  await screenshot('after-overview-1440')

  // Workflow 2: publication safety and confirmation states.
  await navigate('/publication', 1440)
  const publication = await evaluate(`(() => {
    const text = document.body.innerText;
    const publish = document.querySelector('[data-publication-publish]');
    return {
      text,
      publishDisabled: publish?.disabled ?? true,
      publishLabel: publish?.textContent.trim() ?? '',
      errorCount: document.querySelectorAll('.issue.error').length,
      warningCount: document.querySelectorAll('.issue.warning').length,
    };
  })()`)
  for (const label of [
    'Version actuelle',
    'Modifications en attente',
    'Vérifier avant publication',
    'Publier les modifications',
    'Historique des versions',
  ]) {
    assert(`publication shows required label: ${label}`, includesLabel(publication.text, label))
  }
  assert('publication never claims Publication possible', !publication.text.includes('Publication possible'))
  assert(
    'publication button matches blocking error state',
    publication.publishDisabled === publication.errorCount > 0,
    { disabled: publication.publishDisabled, errors: publication.errorCount },
  )
  await screenshot('after-publication-1440')

  if (!publication.publishDisabled) {
    await evaluate(`document.querySelector('[data-publication-publish]').click()`)
    await sleep(250)
    const dialog = await evaluate(`(() => {
      const node = document.querySelector('[data-publication-confirm]');
      return {
        open: node?.open === true,
        details: node?.querySelector('[data-publication-confirm-details]')?.innerText ?? '',
        warnings: node?.querySelector('[data-publication-confirm-warnings]')?.innerText ?? '',
      };
    })()`)
    assert('publish confirmation opens as a modal', dialog.open)
    for (const label of ['Version à publier', 'Version actuelle', 'Modifications', 'Avertissements restants']) {
      assert(`publish confirmation details include: ${label}`, includesLabel(dialog.details, label))
    }
    assert('publish confirmation lists remaining warnings', dialog.warnings.length > 0)
    await screenshot('after-publication-confirm-1440')
    await evaluate(`document.querySelector('[data-publication-confirm-cancel]').click()`)
    await sleep(150)

    await evaluate(`window.__UX_QA_MODE__ = 'success'`)
    await evaluate(`document.querySelector('[data-publication-publish]').click()`)
    await sleep(150)
    await evaluate(`document.querySelector('[data-publication-confirm-publish]').click()`)
    await sleep(800)
    const success = await evaluate(`document.querySelector('[data-publication-status]').innerText`)
    assert('publish success state is announced', success.includes('est publiée'), { text: success })
    await screenshot('after-publication-success-1440')

    await evaluate(`window.__UX_QA_MODE__ = 'conflict'`)
    await evaluate(`document.querySelector('[data-publication-publish]').click()`)
    await sleep(150)
    await evaluate(`document.querySelector('[data-publication-confirm-publish]').click()`)
    await sleep(500)
    const conflict = await evaluate(`document.querySelector('[data-publication-status]').innerText`)
    assert('publish conflict state is announced', conflict.includes('changé entre-temps'), { text: conflict })
    await screenshot('after-publication-conflict-1440')

    await evaluate(`window.__UX_QA_MODE__ = 'error'`)
    await evaluate(`document.querySelector('[data-publication-publish]').click()`)
    await sleep(150)
    await evaluate(`document.querySelector('[data-publication-confirm-publish]').click()`)
    await sleep(500)
    const failure = await evaluate(`document.querySelector('[data-publication-status]').innerText`)
    assert('publish failure state is announced', failure.includes('Action impossible'), { text: failure })
    await screenshot('after-publication-error-1440')
    await evaluate(`window.__UX_QA_MODE__ = null`)
  } else {
    checks.push({
      name: 'publish confirmation states exercised',
      ok: false,
      detail: { reason: 'publish button disabled by current blocking check', skipped: true },
    })
    console.log('SKIP publish confirmation states: current check blocks publication')
  }

  // Workflow 3: preview summary ordering and grouped validation.
  await navigate('/preview', 1440)
  const preview = await evaluate(`(() => {
    const catalog = document.querySelector('[aria-labelledby="preview-catalog-title"]');
    const issues = document.querySelector('[aria-labelledby="preview-issues-title"]');
    const strip = document.querySelector('.publication-strip');
    const text = document.body.innerText;
    return {
      text,
      strip: strip?.innerText ?? '',
      preparedTop: catalog?.getBoundingClientRect().top ?? 0,
      issuesTop: issues?.getBoundingClientRect().top ?? 0,
      issueGroups: [...document.querySelectorAll('.issue-group-title')].map((node) => node.textContent.trim()),
    };
  })()`)
  assert(
    'preview has compact prepared-version strip',
    includesLabel(preview.strip, 'Prochaine version v') && includesLabel(preview.strip, 'Générée le'),
  )
  assert('preview shows prepared content before detailed validation', preview.preparedTop < preview.issuesTop, {
    preparedTop: preview.preparedTop,
    issuesTop: preview.issuesTop,
  })
  assert('preview never claims Publication possible', !preview.text.includes('Publication possible'))
  for (const group of ['À corriger avant publication', 'Points à vérifier', 'À savoir']) {
    assert(`preview groups validation: ${group}`, preview.issueGroups.includes(group) || !preview.text.includes(group))
  }
  await screenshot('after-preview-1440')

  // Workflow 4: restaurant grouping and progressive disclosure.
  await navigate('/restaurant', 1440)
  const restaurant = await evaluate(`(() => {
    const text = document.body.innerText;
    const advanced = document.querySelector('[data-restaurant-details] details.context-help');
    return {
      text,
      description: (document.querySelector('.intro p') ?? document.querySelector('.notice'))?.textContent.trim() ?? '',
      groups: [...document.querySelectorAll('[data-restaurant-details] .field-group-title')].map((node) => node.textContent.trim()),
      wideFields: document.querySelectorAll('[data-restaurant-details] .field-wide').length,
      advancedOpenBefore: advanced?.open ?? null,
      detailsCount: document.querySelectorAll('details.context-help').length,
      rawStatuses: /needs_rechecking|generated-placeholder|unverified/.test(text),
    };
  })()`)
  for (const group of ['Identité', 'Adresse et localisation', 'Contact et réseaux']) {
    assert(`restaurant shows group: ${group}`, restaurant.groups.some((value) => includesLabel(value, group)), {
      groups: restaurant.groups,
    })
  }
  for (const section of ['Horaires', 'Vérification des informations']) {
    assert(`restaurant shows section: ${section}`, restaurant.text.includes(section))
  }
  assert('restaurant uses practical widths for long fields', restaurant.wideFields >= 2, { count: restaurant.wideFields })
  assert('restaurant keeps verification and advanced controls', restaurant.detailsCount >= 2 && restaurant.advancedOpenBefore === false)
  assert('restaurant intro is concise', restaurant.description.length <= 160, { length: restaurant.description.length })
  assert('restaurant does not expose raw status values', !restaurant.rawStatuses)
  await screenshot('after-restaurant-1440')
  await evaluate(`document.querySelector('[data-restaurant-details] details.context-help summary').click()`)
  await sleep(150)
  const advancedOpen = await evaluate(`document.querySelector('[data-restaurant-details] details.context-help').open`)
  assert('restaurant advanced settings expand on demand', advancedOpen === true)
  await screenshot('after-restaurant-advanced-1440')

  // Workflow 5: SEO overview for real public routes.
  await navigate('/seo', 1440)
  const seo = await evaluate(`(() => ({
    text: document.body.innerText,
    home: Boolean(document.querySelector('[data-seo-route="/"]')),
    menu: Boolean(document.querySelector('[data-seo-route="/menu"]')),
    editorLinks: [...document.querySelectorAll('a[href="/content#content-seo-title"]')].length,
    hasStructuredDataCopy: document.body.innerText.includes('données structurées'),
  }))()`)
  assert('SEO overview covers / and /menu only', seo.home && seo.menu)
  assert('SEO overview links to centralized editor', seo.editorLinks >= 2, { count: seo.editorLinks })
  assert('SEO overview preserves structured-data safety message', seo.hasStructuredDataCopy)
  await screenshot('after-seo-1440')

  // Workflow 6: read-only session settings.
  await navigate('/settings', 1440)
  const settings = await evaluate(`(() => ({
    text: document.body.innerText,
    inputs: document.querySelectorAll('input, select, textarea, form').length,
    passwordInputs: document.querySelectorAll('input[type="password"]').length,
    logoutHidden: document.querySelector('[data-session-logout]')?.hidden ?? null,
    sessionText: document.querySelector('[data-session-info]').innerText,
  }))()`)
  assert('settings is read-only', settings.inputs === 0 && settings.passwordInputs === 0, {
    inputs: settings.inputs,
    passwordInputs: settings.passwordInputs,
  })
  assert('settings explains that secrets are not shown', settings.text.includes('n’affiche aucun secret'))
  assert('settings hides unavailable local logout endpoint', settings.logoutHidden === true)
  assert('settings renders session information', settings.sessionText.includes('Adresse connectée'))
  await screenshot('after-settings-1440')

  // Workflow 7: translated publication states in menu/history.
  await navigate('/history', 1440)
  const history = await evaluate(`document.body.innerText`)
  assert(
    'history never exposes raw publication state values',
    !/rolled-back|superseded|bootstrapping/.test(history),
    { sample: history.slice(0, 300) },
  )
  await screenshot('after-history-1440')
  await navigate('/menu', 1440)
  const menu = await evaluate(`document.body.innerText`)
  assert('menu never claims Publication possible', !menu.includes('Publication possible'))
  assert('menu never exposes raw publication state values', !/rolled-back|superseded|bootstrapping/.test(menu))
  await screenshot('after-menu-1440')

  // Workflow 8: responsive breakpoints and keyboard navigation.
  for (const width of RESPONSIVE_WIDTHS) {
    const metrics = await navigate('/', width)
    assert(`overview has no horizontal overflow at ${width}px`, !metrics.horizontalOverflow, {
      scrollWidth: metrics.scrollWidth,
      offscreen: metrics.offscreen,
    })
    await screenshot(`after-overview-${width}`)
  }
  for (const route of ['/menu', '/featured', '/content', '/media', '/publication', '/restaurant', '/preview', '/seo', '/history', '/settings']) {
    for (const width of [390, 1024, 1440]) {
      const metrics = await navigate(route, width)
      assert(`${route} has no horizontal overflow at ${width}px`, !metrics.horizontalOverflow, {
        scrollWidth: metrics.scrollWidth, offscreen: metrics.offscreen,
      })
      if (width !== 1024) await screenshot(`after-${route.slice(1)}-${width}`)
    }
  }

  await navigate('/', 390)
  await evaluate(`document.activeElement?.blur()`)
  await pressKey('Tab', 'Tab', 9)
  await sleep(100)
  const skipFocus = await evaluate(`({
    tag: document.activeElement?.tagName.toLowerCase(),
    className: document.activeElement?.className ?? '',
    visible: document.activeElement?.getClientRects().length > 0,
  })`)
  assert('keyboard first stop is the visible skip link', skipFocus.className.includes('skip-link') && skipFocus.visible, skipFocus)

  await evaluate(`document.querySelector('[data-nav-toggle]').focus()`)
  await pressKey('Enter', 'Enter', 13)
  await sleep(200)
  const opened = await evaluate(`({
    expanded: document.querySelector('[data-nav-toggle]').getAttribute('aria-expanded'),
    navOpen: document.body.classList.contains('nav-open'),
    activeIsNavLink: document.activeElement?.classList.contains('nav-link') ?? false,
  })`)
  assert('mobile navigation opens with Enter and moves focus into the menu', opened.expanded === 'true' && opened.navOpen && opened.activeIsNavLink, opened)
  const focusIsolation = await evaluate(`({ backgroundInert: document.querySelector('.content-shell').inert, sidebarInert: document.querySelector('.sidebar').inert })`)
  assert('mobile navigation isolates focus from the page', focusIsolation.backgroundInert && !focusIsolation.sidebarInert, focusIsolation)
  await screenshot('after-mobile-nav-open-390')

  await pressKey('Escape', 'Escape', 27)
  await sleep(200)
  const closed = await evaluate(`({
    expanded: document.querySelector('[data-nav-toggle]').getAttribute('aria-expanded'),
    navOpen: document.body.classList.contains('nav-open'),
    activeIsToggle: document.activeElement?.hasAttribute('data-nav-toggle') ?? false,
  })`)
  assert('mobile navigation closes with Escape and restores focus', closed.expanded === 'false' && !closed.navOpen && closed.activeIsToggle, closed)

  const totalConsoleErrors = diagnostics.reduce((n, d) => n + d.console.filter((c) => c.type === 'error').length, 0)
  const totalExceptions = diagnostics.reduce((n, d) => n + d.exceptions.length, 0)
  const totalHttpErrors = diagnostics.reduce((n, d) => n + d.httpErrors.length, 0)
  const totalNetworkFailures = diagnostics.reduce((n, d) => n + d.networkFailures.length, 0)
  assert('no browser console errors', totalConsoleErrors === 0, { count: totalConsoleErrors })
  assert('no browser exceptions', totalExceptions === 0, { count: totalExceptions })
  assert('no browser HTTP errors', totalHttpErrors === 0, { count: totalHttpErrors })
  assert('no browser network failures', totalNetworkFailures === 0, { count: totalNetworkFailures })

  const failed = checks.filter((check) => !check.ok)
  const report = {
    generatedAt: new Date().toISOString(),
    scope: 'admin-ux-qa',
    adminBase: ADMIN_BASE,
    viewportWidths: RESPONSIVE_WIDTHS,
    baselineCopied,
    checks,
    screenshots,
    diagnostics,
    summary: {
      checks: checks.length,
      passed: checks.length - failed.length,
      failed: failed.length,
      screenshots: screenshots.length,
      consoleErrors: totalConsoleErrors,
      exceptions: totalExceptions,
      httpErrors: totalHttpErrors,
      networkFailures: totalNetworkFailures,
      overflowCases: diagnostics.filter((d) => d.metrics?.horizontalOverflow).length,
    },
    ok: failed.length === 0,
  }
  fs.writeFileSync(path.join(OUT, 'ux-results.json'), `${JSON.stringify(report, null, 2)}\n`)
  console.log(`${report.ok ? 'PASS' : 'FAIL'} admin UX QA: ${report.summary.passed}/${report.summary.checks} checks`)
  if (!report.ok) process.exitCode = 1
  client.socket.close()
}

await main()
