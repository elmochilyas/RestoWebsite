import { build } from 'esbuild'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

// Isolated headless browser, mocked APIs: never touches restaurant data.
const chrome = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const profile = await mkdtemp(path.join(os.tmpdir(), 'admin-regression-'))
const bundle = await build({ entryPoints: ['test/browser/admin-regressions.ts'], bundle: true, write: false, format: 'iife' })
const server = createServer((request, response) => {
  response.setHeader('Content-Type', request.url === '/tests.js' ? 'text/javascript' : 'text/html')
  response.end(request.url === '/tests.js' ? bundle.outputFiles[0].text : '<!doctype html><html><body><script src="/tests.js"></script></body></html>')
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' })
let socket
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
try {
  let port
  for (let attempt = 0; attempt < 100; attempt++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break } catch { await sleep(100) }
  }
  if (!port) throw new Error('Headless Chrome did not start; set CHROME_PATH if needed.')
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let nextId = 0
  const pending = new Map()
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(String(data))
    const entry = pending.get(message.id)
    if (!entry) return
    pending.delete(message.id)
    if (message.error) entry.reject(new Error(message.error.message))
    else entry.resolve(message.result)
  })
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, { resolve, reject })
      socket.send(JSON.stringify({ id, method, params }))
    })
  }
  await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}` })
  let result
  for (let attempt = 0; attempt < 300; attempt++) {
    const evaluation = await send('Runtime.evaluate', { expression: 'window.__adminTestResult', returnByValue: true })
    result = evaluation.result?.value
    if (result) break
    await sleep(100)
  }
  if (!result) throw new Error('Browser regression tests timed out.')
  console.log(JSON.stringify(result, null, 2))
  if (result.error) process.exitCode = 1
} finally {
  socket?.close()
  child.kill()
  server.close()
  // Chrome can hold its temporary profile open briefly during shutdown.
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {})
}
