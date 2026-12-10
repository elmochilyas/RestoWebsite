import { artifactPath } from '../artifact-path.mjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CDP = process.env.P7_CDP ?? 'http://127.0.0.1:9231'
const CHROME = process.env.P7_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const ADMIN_BASE = process.env.P7_ADMIN_BASE ?? 'http://127.0.0.1:4325'
const ADMIN_EMAIL = process.env.P7_ADMIN_EMAIL ?? 'owner@example.test'
const CHROME_PROFILE = process.env.P7_CHROME_PROFILE ?? path.join(os.tmpdir(), 'opencode', 'chrome-admin-regression')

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


const OUT = artifactPath('admin-cls/interaction-results.json')
await ensureChrome()
const client = await CdpClient.connect(await browserTarget())
await client.send('Page.enable')
await client.send('Runtime.enable')
await client.send('Network.enable')
await client.send('Network.setExtraHTTPHeaders', { headers: { 'x-dev-admin-email': ADMIN_EMAIL } })
const checks = []
const evaluate = async expression => {
  const r = await client.send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
  return r.result.value
}
const check = (name, ok, detail) => { checks.push({name, ok: Boolean(ok), detail}); console.log(ok ? 'PASS' : 'FAIL', name) }
const navigate = async (route, width = 1440) => {
  await client.send('Emulation.setDeviceMetricsOverride', {width, height:900, deviceScaleFactor:1, mobile:false})
  await client.send('Page.navigate', {url: ADMIN_BASE + route})
  await sleep(1600)
}
try {
  await navigate('/')
  check('Overview retains six populated metric cards', await evaluate(`document.querySelectorAll('[data-metric]').length === 6 && [...document.querySelectorAll('[data-metric-value]')].every(n => /[0-9]/.test(n.textContent))`))
  await navigate('/menu')
  await evaluate(`document.querySelector('[data-dish-list] .row-actions button').click()`)
  await sleep(800)
  check('Dish editor opens with editable name, price and save controls', await evaluate(`Boolean(document.querySelector('[data-menu-editor] .editor-form input') && document.querySelector('.variant-row input') && [...document.querySelectorAll('[data-menu-editor] button')].some(n=>n.textContent==='Enregistrer le plat'))`))
  check('Dish text field accepts edits', await evaluate(`(() => {const n=document.querySelector('[data-menu-editor] .editor-form input');const original=n.value;n.value='Local edit check';n.dispatchEvent(new Event('input',{bubbles:true}));const ok=n.value==='Local edit check';n.value=original;return ok})()`))
  await evaluate(`document.querySelector('[data-menu-editor] .media-asset-picker').click()`)
  await sleep(700)
  check('Media selector opens and lists selectable assets', await evaluate(`Boolean(document.querySelector('[role="dialog"]') && document.querySelector('[data-media-picker-select]'))`))
  const chosen = await evaluate(`document.querySelector('[data-media-picker-select]').getAttribute('data-media-picker-select')`)
  await evaluate(`document.querySelector('[data-media-picker-select]').click()`)
  await sleep(100)
  check('Selecting media updates the dish field and closes chooser', await evaluate(`!document.querySelector('[data-media-picker]') && [...document.querySelectorAll('[data-menu-editor] select')].some(n=>n.value===${JSON.stringify(chosen)})`))
  await navigate('/restaurant')
  check('Restaurant edit controls remain enabled', await evaluate(`document.querySelectorAll('[data-restaurant-details] input:not(:disabled)').length >= 7 && Boolean(document.querySelector('[data-restaurant-details-save]'))`))
  for (const width of [390,768,1024,1440]) {
    await navigate('/history', width)
    const detail=await evaluate(`(() => {const n=document.querySelector('[data-audit-history]');n.focus();return {tabindex:n.tabIndex,focused:document.activeElement===n,overflow:getComputedStyle(n).overflowY,items:n.querySelectorAll('li').length,before:n.scrollTop}})()`)
    await client.send('Input.dispatchKeyEvent',{type:'keyDown',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34})
    await client.send('Input.dispatchKeyEvent',{type:'keyUp',key:'PageDown',code:'PageDown',windowsVirtualKeyCode:34})
    await sleep(250)
    detail.after=await evaluate(`document.querySelector('[data-audit-history]').scrollTop`)
    check(`History remains keyboard-scrollable at ${width}px`,detail.focused && detail.items>0 && detail.after>detail.before,detail)
  }
  fs.writeFileSync(OUT,JSON.stringify({checks,passed:checks.filter(c=>c.ok).length,failed:checks.filter(c=>!c.ok).length},null,2))
} finally {
  client.socket.close()
  if(chromeProcess) chromeProcess.kill()
}
process.exit(checks.every(c=>c.ok)?0:1)
