/**
 * Local-only admin dev proxy.
 *
 * `npm run dev:admin` runs the real Worker gate, which expects Cloudflare Access
 * in production. Locally it accepts the `x-dev-admin-email` header instead.
 * Browsers cannot set that header manually, so this proxy injects it on every
 * request (including HMR websocket upgrades) and forwards to the admin dev
 * server. Never expose this proxy outside the loopback interface.
 */
import { createServer, request as httpRequest } from 'node:http'
import { readFileSync } from 'node:fs'
import { connect } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const devVarsPath = path.join(root, 'admin', '.dev.vars')

function readDevVars() {
  let raw
  try {
    raw = readFileSync(devVarsPath, 'utf8')
  } catch {
    console.error(`[dev-admin-login] Missing ${path.relative(root, devVarsPath)}.`)
    console.error('Copy admin/.dev.vars.example to admin/.dev.vars first.')
    process.exit(1)
  }

  const values = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const separator = trimmed.indexOf('=')
    if (separator === -1) continue
    const key = trimmed.slice(0, separator).trim()
    const value = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, '')
    values[key] = value
  }
  return values
}

const vars = readDevVars()

if (vars.ALLOW_DEV_AUTH_BYPASS !== 'true') {
  console.error('[dev-admin-login] ALLOW_DEV_AUTH_BYPASS must be true in admin/.dev.vars.')
  process.exit(1)
}

const emailArg = process.argv.find((arg) => arg.startsWith('--email='))?.slice('--email='.length)
const email = (emailArg || process.env.DEV_ADMIN_EMAIL || vars.ADMIN_ALLOWED_EMAILS || '')
  .split(',')[0]
  .trim()
  .toLowerCase()

if (!email) {
  console.error('[dev-admin-login] No admin email found. Set ADMIN_ALLOWED_EMAILS in admin/.dev.vars or pass --email=someone@example.com.')
  process.exit(1)
}

const target = new URL(process.env.ADMIN_BASE_URL || vars.ADMIN_BASE_URL || 'http://localhost:4322')
const proxyPort = Number(process.env.DEV_ADMIN_PROXY_PORT || 4320)
const targetPort = Number(target.port || (target.protocol === 'https:' ? 443 : 80))
const dropHeaders = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding'])

function forwardedHeaders(headers) {
  const result = {}
  for (const [name, value] of Object.entries(headers)) {
    if (dropHeaders.has(name.toLowerCase()) || name.toLowerCase() === 'x-dev-admin-email') continue
    result[name] = value
  }
  // Keep the app's origin checks happy while the browser talks to the proxy.
  result.host = target.host
  result['x-dev-admin-email'] = email
  return result
}

function upgradeRequest(req) {
  const lines = [`${req.method} ${req.url} HTTP/1.1`]
  for (const [name, value] of Object.entries(req.headers)) {
    const lower = name.toLowerCase()
    if (lower === 'host' || lower === 'x-dev-admin-email' || dropHeaders.has(lower)) continue
    if (Array.isArray(value)) {
      for (const item of value) lines.push(`${name}: ${item}`)
    } else if (value !== undefined) {
      lines.push(`${name}: ${value}`)
    }
  }
  lines.push(`Host: ${target.host}`, `x-dev-admin-email: ${email}`, 'Connection: Upgrade')
  return `${lines.join('\r\n')}\r\n\r\n`
}

const server = createServer((req, res) => {
  const browserOrigin = `http://${req.headers.host || `127.0.0.1:${proxyPort}`}`
  const upstream = httpRequest(
    {
      hostname: target.hostname,
      port: targetPort,
      method: req.method,
      path: req.url,
      headers: forwardedHeaders(req.headers),
    },
    (upstreamRes) => {
      const headers = { ...upstreamRes.headers }
      for (const name of ['location', 'content-location']) {
        const value = headers[name]
        if (typeof value === 'string' && value.startsWith(target.origin)) {
          headers[name] = browserOrigin + value.slice(target.origin.length)
        }
      }
      res.writeHead(upstreamRes.statusCode ?? 502, headers)
      upstreamRes.pipe(res)
    },
  )

  upstream.on('error', (error) => {
    console.error(`[dev-admin-login] ${error.message}`)
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
    }
    res.end('Admin dev server unreachable. Start `npm run dev:admin` first.')
  })

  req.pipe(upstream)
})

server.on('upgrade', (req, clientSocket, head) => {
  const upstreamSocket = connect(targetPort, target.hostname, () => {
    upstreamSocket.write(upgradeRequest(req))
    if (head?.length) upstreamSocket.write(head)
    clientSocket.pipe(upstreamSocket)
    upstreamSocket.pipe(clientSocket)
  })
  const closeBoth = () => {
    upstreamSocket.destroy()
    clientSocket.destroy()
  }
  upstreamSocket.on('error', closeBoth)
  clientSocket.on('error', closeBoth)
  upstreamSocket.on('close', () => clientSocket.destroy())
  clientSocket.on('close', () => upstreamSocket.destroy())
})

server.on('error', (error) => {
  console.error(`[dev-admin-login] ${error.message}`)
  process.exitCode = 1
})

server.listen(proxyPort, '127.0.0.1', () => {
  console.log(`[dev-admin-login] Open http://127.0.0.1:${proxyPort}`)
  console.log(`[dev-admin-login] Forwarding to ${target.origin} as ${email}`)
  console.log('[dev-admin-login] Keep `npm run dev:admin` running in another terminal.')
})
