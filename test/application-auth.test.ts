import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { handleAdminApiRequest } from '../src/lib/admin/api'
import { handleAdminPageRequest } from '../src/lib/admin/gate'
import { completeSetup, hashPassword, PBKDF2_ITERATIONS, validatePassword, verifyPassword } from '../src/lib/auth/application-auth'
import { readAdminRuntimeSettings } from '../src/lib/admin/settings'
import type { CloudflareEnv } from '../src/lib/db/types'

const db = env.DB
const appEnv: CloudflareEnv = { ...(env as unknown as CloudflareEnv), DB: db }
const settings = readAdminRuntimeSettings({
  APP_ENV: 'local',
  AUTH_MODE: 'application',
  ADMIN_BASE_URL: 'http://localhost:4322',
  PUBLIC_SITE_URL: 'http://localhost:4321',
  ADMIN_ALLOWED_EMAILS: '',
  CF_ACCESS_TEAM_DOMAIN: '',
  CF_ACCESS_AUD: '',
})

const email = 'codex-auth-test@example.com'
const password = 'a deliberately long test passphrase 2026'

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`http://localhost:4322${path}`, {
    ...init,
    headers: {
      origin: 'http://localhost:4322',
      accept: 'application/json',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  })
}

function cookieFrom(response: Response): string {
  const value = response.headers.get('set-cookie') ?? ''
  const match = value.match(/^(__Host-admin_session=[^;]+)/)
  if (!match) throw new Error('session cookie missing')
  return match[1]
}

describe('application authentication', () => {
  beforeEach(async () => {
    await db.prepare('DELETE FROM admin_sessions WHERE account_id IN (SELECT id FROM admin_accounts WHERE email = ?)').bind(email).run()
    await db.prepare('DELETE FROM admin_auth_attempts').run()
    await db.prepare('DELETE FROM admin_auth_rate_limits').run()
    await db.prepare('DELETE FROM admin_auth_tokens WHERE account_id IN (SELECT id FROM admin_accounts WHERE email = ?)').bind(email).run()
    await db.prepare('DELETE FROM admin_accounts WHERE email = ?').bind(email).run()
    const passwordHash = await hashPassword(password, PBKDF2_ITERATIONS)
    const now = new Date().toISOString()
    await db.prepare(
      `INSERT INTO admin_accounts (id, email, role, status, password_hash, password_version, must_change_password, password_changed_at, created_at, updated_at)
       VALUES (?, ?, 'restaurant_owner', 'active', ?, 1, 0, ?, ?, ?)`,
    ).bind(crypto.randomUUID(), email, passwordHash, now, now, now).run()
  })

  it('uses a versioned PBKDF2 format and constant-time verification result', async () => {
    const encoded = await hashPassword(password, 100_000)
    expect(encoded).toMatch(/^pbkdf2_sha256\$1\$100000\$[^$]+\$[^$]+$/)
    await expect(verifyPassword(password, encoded)).resolves.toBe(true)
    await expect(verifyPassword('a different long passphrase', encoded)).resolves.toBe(false)

    const chained = await hashPassword(password)
    expect(chained).toMatch(/^pbkdf2_sha256\$2\$600000\$[^$]+\$[^$]+$/)
    await expect(verifyPassword(password, chained)).resolves.toBe(true)
    await expect(verifyPassword('a different long passphrase', chained)).resolves.toBe(false)
  })

  it('accepts the configured eight-character minimum and rejects shorter passwords', () => {
    expect(() => validatePassword('1234567')).toThrow()
    expect(() => validatePassword('12345678')).not.toThrow()
  })

  it('atomically consumes a setup token and creates the first session', async () => {
    const setupEmail = 'codex-setup-test@example.com'
    const accountId = crypto.randomUUID()
    const setupToken = `setup-token-${crypto.randomUUID()}`
    const tokenHash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(setupToken))), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const now = new Date().toISOString()
    await db.prepare(
      `INSERT INTO admin_accounts (id, email, role, status, password_hash, password_version, must_change_password, created_at, updated_at)
       VALUES (?, ?, 'restaurant_owner', 'active', NULL, 1, 1, ?, ?)`,
    ).bind(accountId, setupEmail, now, now).run()
    await db.prepare(
      `INSERT INTO admin_auth_tokens (id, account_id, kind, token_hash, created_at, expires_at)
       VALUES (?, ?, 'setup', ?, ?, ?)`,
    ).bind(crypto.randomUUID(), accountId, tokenHash, now, new Date(Date.now() + 30 * 60 * 1000).toISOString()).run()

    const result = await completeSetup(db, request('/api/auth/setup', { method: 'POST' }), setupToken, 'a fresh setup passphrase 2026')
    expect(result.identity.email).toBe(setupEmail)
    expect(result.setCookie).toContain('__Host-admin_session=')
    const state = await db.prepare(
      `SELECT a.password_hash, a.must_change_password, t.used_at
       FROM admin_accounts a JOIN admin_auth_tokens t ON t.account_id = a.id WHERE a.id = ?`,
    ).bind(accountId).all<{ password_hash: string | null; must_change_password: number; used_at: string | null }>()
    expect(state.results?.[0]?.password_hash).toMatch(/^pbkdf2_sha256\$/)
    expect(state.results?.[0]?.must_change_password).toBe(0)
    expect(state.results?.[0]?.used_at).not.toBeNull()
    await db.prepare('DELETE FROM admin_sessions WHERE account_id = ?').bind(accountId).run()
    await db.prepare('DELETE FROM admin_auth_tokens WHERE account_id = ?').bind(accountId).run()
    await db.prepare('DELETE FROM admin_accounts WHERE id = ?').bind(accountId).run()
  })

  it('rejects an invalid password generically and creates a revocable opaque session on success', async () => {
    const wrong = await handleAdminApiRequest(request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'wrong password' }) }), { env: appEnv, settings })
    expect(wrong.status).toBe(401)
    expect(await wrong.text()).toContain('Email address or password is incorrect.')

    const login = await handleAdminApiRequest(request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }), { env: appEnv, settings })
    expect(login.status).toBe(200)
    expect(login.headers.get('set-cookie')).toContain('HttpOnly')
    expect(login.headers.get('set-cookie')).toContain('Secure')
    expect(login.headers.get('set-cookie')).toContain('SameSite=Lax')
    const cookie = cookieFrom(login)
    const me = await handleAdminApiRequest(request('/api/auth/me', { headers: { cookie } }), { env: appEnv, settings })
    expect(me.status).toBe(200)
    expect((await me.json()).data.email).toBe(email)

    const logout = await handleAdminApiRequest(request('/api/auth/logout', { method: 'POST', headers: { cookie }, body: '{}' }), { env: appEnv, settings })
    expect(logout.status).toBe(200)
    const afterLogout = await handleAdminApiRequest(request('/api/auth/me', { headers: { cookie } }), { env: appEnv, settings })
    expect(afterLogout.status).toBe(401)
  })

  it('redirects anonymous page requests to the branded login route and never renders the dashboard', async () => {
    let rendered = false
    const response = await handleAdminPageRequest(request('/menu'), { env: appEnv, settings }, async () => {
      rendered = true
      return new Response('<html>dashboard</html>', { headers: { 'content-type': 'text/html' } })
    })
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('/login')
    expect(rendered).toBe(false)
  })

  it('uses durable account and edge-IP counters to throttle repeated failures', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 6; index += 1) {
      const response = await handleAdminApiRequest(request('/api/auth/login', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '198.51.100.22' },
        body: JSON.stringify({ email, password: `wrong passphrase ${index}` }),
      }), { env: appEnv, settings })
      statuses.push(response.status)
    }
    expect(statuses.slice(0, 4).every((status) => status === 401)).toBe(true)
    expect(statuses[4]).toBe(429)
    expect(statuses[5]).toBe(429)
    const count = await db.prepare('SELECT COUNT(*) AS count FROM admin_auth_rate_limits').all<{ count: number }>()
    expect(Number(count.results?.[0]?.count)).toBeGreaterThanOrEqual(2)
  })
})
