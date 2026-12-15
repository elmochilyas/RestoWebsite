import type { D1Database, D1Result } from '../db/types'

export const PASSWORD_MIN_LENGTH = 15
export const PASSWORD_MAX_BYTES = 1024
export const PBKDF2_ITERATIONS = 600_000
const PBKDF2_MAX_WEBCRYPTO_ITERATIONS = 100_000
export const SESSION_COOKIE_NAME = '__Host-admin_session'
export const STANDARD_IDLE_TIMEOUT_SECONDS = 30 * 60
export const STANDARD_ABSOLUTE_TIMEOUT_SECONDS = 12 * 60 * 60
export const REMEMBER_IDLE_TIMEOUT_SECONDS = 24 * 60 * 60
export const REMEMBER_ABSOLUTE_TIMEOUT_SECONDS = 7 * 24 * 60 * 60
export const SETUP_TOKEN_TTL_SECONDS = 30 * 60
export const RATE_WINDOW_SECONDS = 15 * 60

export type AdminRole = 'restaurant_owner' | 'technical_admin'

export interface ApplicationIdentity {
  email: string
  accountId: string
  role: AdminRole
  mustChangePassword: boolean
  sessionId: string
  source: 'application'
}

interface AccountRow {
  id: string
  email: string
  role: AdminRole
  status: 'active' | 'disabled'
  password_hash: string | null
  password_version: number
  must_change_password: number
  password_changed_at: string | null
}

interface SessionAccountRow extends AccountRow {
  session_id: string
  token_hash: string
  remember_me: number
  session_created_at: string
  last_seen_at: string
  expires_at: string
  absolute_expires_at: string
  revoked_at: string | null
}

export type ApplicationAuthFailureReason =
  | 'missing-session'
  | 'invalid-session'
  | 'account-disabled'
  | 'invalid-credentials'
  | 'rate-limited'
  | 'invalid-password'
  | 'invalid-token'
  | 'token-expired'
  | 'forbidden'
  | 'request-rejected'

export class ApplicationAuthError extends Error {
  constructor(
    message: string,
    public readonly reason: ApplicationAuthFailureReason,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'ApplicationAuthError'
  }
}

export interface AuthSessionView {
  id: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  absoluteExpiresAt: string
  rememberMe: boolean
  current: boolean
}

export interface AuthOperationResult {
  identity: ApplicationIdentity
  setCookie: string
}

export interface AdminAccountView {
  id: string
  email: string
  role: AdminRole
  status: 'active' | 'disabled'
  mustChangePassword: boolean
  lastLoginAt: string | null
  createdAt: string
}

export interface ProvisionedAccount {
  id: string
  email: string
  role: AdminRole
  setupToken: string
}

function nowIso(): string {
  return new Date().toISOString()
}

function addSeconds(iso: string, seconds: number): string {
  return new Date(Date.parse(iso) + seconds * 1000).toISOString()
}

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (value.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function digestHex(algorithm: 'SHA-256' | 'SHA-1', value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const digest = new Uint8Array(await crypto.subtle.digest(algorithm, arrayBuffer(bytes)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(copy).set(bytes)
  return copy
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  let difference = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0)
  }
  return difference === 0
}

function passwordByteLength(password: string): number {
  return new TextEncoder().encode(password).byteLength
}

export function validatePassword(password: string): void {
  if (typeof password !== 'string' || Array.from(password).length < PASSWORD_MIN_LENGTH) {
    throw new ApplicationAuthError('Mot de passe trop court.', 'invalid-password')
  }
  if (passwordByteLength(password) > PASSWORD_MAX_BYTES) {
    throw new ApplicationAuthError('Mot de passe trop long.', 'invalid-password')
  }
}

const LOCAL_COMPROMISED_PASSWORDS = new Set([
  '123456789012345',
  'passwordpassword',
  'password1234567',
  'qwertyuiopasdfg',
  'azertyuiopqsdfg',
  'adminadminadmin',
  'iloveyouiloveyou',
])

/**
 * HIBP range queries disclose only the first five SHA-1 characters. The full
 * password never leaves the Worker. A small local blocklist remains active if
 * the optional privacy-preserving network check is unavailable.
 */
export async function isCompromisedPassword(
  password: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  if (LOCAL_COMPROMISED_PASSWORDS.has(password.toLowerCase())) return true
  const sha1 = await digestHex('SHA-1', password)
  const prefix = sha1.slice(0, 5).toUpperCase()
  const suffix = sha1.slice(5).toUpperCase()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 2500)
  try {
    const response = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: 'GET',
      headers: { accept: 'text/plain', 'add-padding': 'true' },
      signal: controller.signal,
    })
    if (!response.ok) return false
    const body = await response.text()
    return body.split(/\r?\n/).some((line) => line.split(':', 1)[0]?.trim().toUpperCase() === suffix)
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}

async function derivePasswordBits(password: string, salt: Uint8Array, iterations: number): Promise<{ version: 1 | 2; bits: Uint8Array }> {
  const passwordBytes = new TextEncoder().encode(password)
  if (iterations <= PBKDF2_MAX_WEBCRYPTO_ITERATIONS) {
    const key = await crypto.subtle.importKey('raw', arrayBuffer(passwordBytes), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: arrayBuffer(salt), iterations, hash: 'SHA-256' },
      key,
      256,
    )
    return { version: 1, bits: new Uint8Array(bits) }
  }

  // Cloudflare Workers caps one WebCrypto PBKDF2 operation at 100k rounds.
  // Version 2 preserves the requested 600k logical work factor by chaining
  // domain-separated 100k-round PBKDF2 stages.
  let material = passwordBytes
  let remaining = iterations
  let stage = 0
  while (remaining > 0) {
    const stageIterations = Math.min(PBKDF2_MAX_WEBCRYPTO_ITERATIONS, remaining)
    const stageSalt = new Uint8Array(salt.byteLength + 4)
    stageSalt.set(salt)
    new DataView(stageSalt.buffer).setUint32(salt.byteLength, stage)
    const key = await crypto.subtle.importKey('raw', arrayBuffer(material), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: arrayBuffer(stageSalt), iterations: stageIterations, hash: 'SHA-256' },
      key,
      256,
    )
    material = new Uint8Array(bits)
    remaining -= stageIterations
    stage += 1
  }
  return { version: 2, bits: material }
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  validatePassword(password)
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 2_000_000) {
    throw new ApplicationAuthError('Paramètres de hachage invalides.', 'request-rejected')
  }
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const derived = await derivePasswordBits(password, salt, iterations)
  return `pbkdf2_sha256$${derived.version}$${iterations}$${base64Url(salt)}$${base64Url(derived.bits)}`
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  if (typeof encoded !== 'string') return false
  const parts = encoded.split('$')
  if (parts.length !== 5 || parts[0] !== 'pbkdf2_sha256' || (parts[1] !== '1' && parts[1] !== '2')) return false
  const iterations = Number(parts[2])
  if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 2_000_000) return false
  try {
    const salt = fromBase64Url(parts[3] ?? '')
    const expected = fromBase64Url(parts[4] ?? '')
    if (expected.byteLength !== 32) return false
    const derived = await derivePasswordBits(password, salt, iterations)
    return derived.version === Number(parts[1]) && equalBytes(derived.bits, expected)
  } catch {
    return false
  }
}

export function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
    throw new ApplicationAuthError('Adresse e-mail invalide.', 'request-rejected')
  }
  return email
}

export function cookieValue(request: Request, name = SESSION_COOKIE_NAME): string | null {
  const cookieHeader = request.headers.get('cookie') ?? ''
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return cookieHeader.match(new RegExp(`(?:^|;\\s*)${escapedName}=([^;]*)`))?.[1] ?? null
}

function sessionCookie(token: string, maxAge: number): string {
  return `${SESSION_COOKIE_NAME}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax`
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`
}

function requestIp(request: Request): string {
  // CF-Connecting-IP is set by Cloudflare at the edge. Forwarded headers are
  // intentionally ignored because callers can spoof them before the edge.
  return request.headers.get('cf-connecting-ip')?.trim() || 'unknown'
}

async function keyHash(kind: 'account' | 'ip', value: string): Promise<string> {
  return digestHex('SHA-256', `${kind}:v1:${value}`)
}

async function reserveRateLimitAttempt(
  db: D1Database,
  hash: string,
  kind: 'account' | 'ip',
  now: string,
): Promise<number> {
  const results = await db.batch([
    db.prepare(
      `INSERT INTO admin_auth_rate_limits (key_hash, kind, window_started_at, attempt_count, updated_at)
       VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(key_hash) DO UPDATE SET
         attempt_count = CASE
           WHEN admin_auth_rate_limits.window_started_at <= datetime(?, '-15 minutes') THEN 1
           ELSE admin_auth_rate_limits.attempt_count + 1
         END,
         window_started_at = CASE
           WHEN admin_auth_rate_limits.window_started_at <= datetime(?, '-15 minutes') THEN excluded.window_started_at
           ELSE admin_auth_rate_limits.window_started_at
         END,
         updated_at = excluded.updated_at`,
    ).bind(hash, kind, now, now, now, now),
    db.prepare('SELECT attempt_count FROM admin_auth_rate_limits WHERE key_hash = ?').bind(hash),
  ])
  const result = results[1] as D1Result<{ attempt_count: number | string }>
  return Number(result.results?.[0]?.attempt_count ?? 0)
}

function cooldownSeconds(failures: number): number {
  if (failures < 5) return 0
  return Math.min(15 * 60, 30 * 2 ** Math.min(8, failures - 5))
}

async function assertLoginAllowed(db: D1Database, email: string, request: Request): Promise<void> {
  const now = nowIso()
  const accountHash = await keyHash('account', email)
  const ipHash = await keyHash('ip', requestIp(request))
  const [accountAttempts, ipAttempts] = await Promise.all([
    reserveRateLimitAttempt(db, accountHash, 'account', now),
    reserveRateLimitAttempt(db, ipHash, 'ip', now),
  ])
  const retryAfter = Math.max(cooldownSeconds(accountAttempts), cooldownSeconds(ipAttempts))
  if (retryAfter > 0) {
    throw new ApplicationAuthError('Trop de tentatives. Réessayez plus tard.', 'rate-limited', retryAfter)
  }
}

async function recordFailure(db: D1Database, email: string, request: Request): Promise<void> {
  const createdAt = nowIso()
  const [accountHash, ipHash] = await Promise.all([
    keyHash('account', email),
    keyHash('ip', requestIp(request)),
  ])
  await db.batch([
    db.prepare('INSERT INTO admin_auth_attempts (id, key_hash, kind, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), accountHash, 'account', createdAt),
    db.prepare('INSERT INTO admin_auth_attempts (id, key_hash, kind, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), ipHash, 'ip', createdAt),
    db.prepare("DELETE FROM admin_auth_attempts WHERE created_at < datetime(?, '-1 day')").bind(createdAt),
  ])
}

async function clearFailures(db: D1Database, email: string, request: Request): Promise<void> {
  const [accountHash, ipHash] = await Promise.all([
    keyHash('account', email),
    keyHash('ip', requestIp(request)),
  ])
  await db.batch([
    db.prepare('DELETE FROM admin_auth_attempts WHERE key_hash IN (?, ?)').bind(accountHash, ipHash),
    db.prepare('DELETE FROM admin_auth_rate_limits WHERE key_hash IN (?, ?)').bind(accountHash, ipHash),
  ])
}

async function readAccountByEmail(db: D1Database, email: string): Promise<AccountRow | null> {
  const result = await db.prepare('SELECT * FROM admin_accounts WHERE email = ? COLLATE NOCASE LIMIT 1').bind(email).all<AccountRow>()
  return result.results?.[0] ?? null
}

async function readSessionAccount(db: D1Database, tokenHash: string, now: string): Promise<SessionAccountRow | null> {
  const result = await db.prepare(
    `SELECT a.*, s.id AS session_id, s.token_hash, s.remember_me,
            s.created_at AS session_created_at, s.last_seen_at,
            s.expires_at, s.absolute_expires_at, s.revoked_at
     FROM admin_sessions s JOIN admin_accounts a ON a.id = s.account_id
     WHERE s.token_hash = ? LIMIT 1`,
  ).bind(tokenHash).all<SessionAccountRow>()
  const row = result.results?.[0]
  if (!row || row.revoked_at || row.status !== 'active' || row.expires_at <= now || row.absolute_expires_at <= now) return null
  return row
}

function identityFromAccount(account: AccountRow, sessionId: string): ApplicationIdentity {
  return {
    email: account.email,
    accountId: account.id,
    role: account.role,
    mustChangePassword: account.must_change_password === 1,
    sessionId,
    source: 'application',
  }
}

async function createSession(
  db: D1Database,
  account: AccountRow,
  request: Request,
  rememberMe: boolean,
): Promise<AuthOperationResult> {
  const token = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const tokenHash = await digestHex('SHA-256', token)
  const createdAt = nowIso()
  const idle = rememberMe ? REMEMBER_IDLE_TIMEOUT_SECONDS : STANDARD_IDLE_TIMEOUT_SECONDS
  const absolute = rememberMe ? REMEMBER_ABSOLUTE_TIMEOUT_SECONDS : STANDARD_ABSOLUTE_TIMEOUT_SECONDS
  const sessionId = crypto.randomUUID()
  await db.prepare(
    `INSERT INTO admin_sessions
      (id, account_id, token_hash, remember_me, created_at, last_seen_at, expires_at, absolute_expires_at, user_agent, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    sessionId,
    account.id,
    tokenHash,
    rememberMe ? 1 : 0,
    createdAt,
    createdAt,
    addSeconds(createdAt, idle),
    addSeconds(createdAt, absolute),
    (request.headers.get('user-agent') ?? '').slice(0, 512),
    await keyHash('ip', requestIp(request)),
  ).run()
  return { identity: identityFromAccount(account, sessionId), setCookie: sessionCookie(token, idle) }
}

export async function authenticateApplicationRequest(
  request: Request,
  db: D1Database | undefined,
): Promise<ApplicationIdentity> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  const token = cookieValue(request)
  if (!token) throw new ApplicationAuthError('Session absente.', 'missing-session')
  const row = await readSessionAccount(db, await digestHex('SHA-256', token), nowIso())
  if (!row) throw new ApplicationAuthError('Session invalide.', 'invalid-session')
  const now = nowIso()
  const idle = row.remember_me === 1 ? REMEMBER_IDLE_TIMEOUT_SECONDS : STANDARD_IDLE_TIMEOUT_SECONDS
  const proposedExpiry = addSeconds(now, idle)
  const expiresAt = proposedExpiry < row.absolute_expires_at ? proposedExpiry : row.absolute_expires_at
  await db.prepare('UPDATE admin_sessions SET last_seen_at = ?, expires_at = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(now, expiresAt, row.session_id).run()
  return identityFromAccount(row, row.session_id)
}

export async function loginWithPassword(
  db: D1Database | undefined,
  request: Request,
  emailInput: string,
  password: string,
  rememberMe: boolean,
): Promise<AuthOperationResult> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  const email = normalizeEmail(emailInput)
  await assertLoginAllowed(db, email, request)
  const account = await readAccountByEmail(db, email)
  const valid = !!account && account.status === 'active' && !!account.password_hash && await verifyPassword(password, account.password_hash)
  if (!valid) {
    await recordFailure(db, email, request)
    throw new ApplicationAuthError('Adresse e-mail ou mot de passe incorrect.', 'invalid-credentials')
  }
  await clearFailures(db, email, request)
  let sessionAccount = account
  if (account.password_hash && passwordHashNeedsUpgrade(account.password_hash)) {
    const upgradedHash = await hashPassword(password)
    const upgradedAt = nowIso()
    await db.prepare('UPDATE admin_accounts SET password_hash = ?, password_version = password_version + 1, updated_at = ? WHERE id = ? AND status = \'active\'')
      .bind(upgradedHash, upgradedAt, account.id).run()
    sessionAccount = { ...account, password_hash: upgradedHash, password_version: account.password_version + 1 }
  }
  const result = await createSession(db, sessionAccount, request, rememberMe)
  const loggedInAt = nowIso()
  await db.prepare('UPDATE admin_accounts SET last_login_at = ?, updated_at = ? WHERE id = ?').bind(loggedInAt, loggedInAt, account.id).run()
  await writeAudit(db, account.email, account.id, 'auth.login.success', 'success', request)
  return result
}

async function writeAudit(
  db: D1Database,
  actorEmail: string,
  targetId: string,
  action: string,
  outcome: 'success' | 'denied' | 'error',
  request: Request,
): Promise<void> {
  const correlationId = request.headers.get('x-correlation-id')?.match(/^[0-9a-f-]{36}$/i)?.[0] ?? crypto.randomUUID()
  await db.prepare(
    `INSERT INTO admin_audit_events
      (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(crypto.randomUUID(), actorEmail, action, 'admin_account', targetId, outcome, correlationId, '{}', nowIso()).run()
}

function requireTechnicalAdmin(identity: ApplicationIdentity): void {
  if (identity.role !== 'technical_admin') throw new ApplicationAuthError('Action réservée à l’administrateur technique.', 'forbidden')
}

export async function listAdminAccounts(db: D1Database | undefined, identity: ApplicationIdentity): Promise<AdminAccountView[]> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  requireTechnicalAdmin(identity)
  const result = await db.prepare(
    `SELECT id, email, role, status, must_change_password, last_login_at, created_at
     FROM admin_accounts ORDER BY email COLLATE NOCASE`,
  ).all<{ id: string; email: string; role: AdminRole; status: 'active' | 'disabled'; must_change_password: number; last_login_at: string | null; created_at: string }>()
  return (result.results ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    mustChangePassword: row.must_change_password === 1,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  }))
}

export async function provisionAdminAccount(
  db: D1Database | undefined,
  request: Request,
  identity: ApplicationIdentity,
  emailInput: string,
  role: AdminRole,
): Promise<ProvisionedAccount> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  requireTechnicalAdmin(identity)
  const email = normalizeEmail(emailInput)
  const accountId = crypto.randomUUID()
  const setupToken = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const tokenHash = await digestHex('SHA-256', setupToken)
  const createdAt = nowIso()
  const expiresAt = addSeconds(createdAt, SETUP_TOKEN_TTL_SECONDS)
  const correlationId = request.headers.get('x-correlation-id')?.match(/^[0-9a-f-]{36}$/i)?.[0] ?? crypto.randomUUID()
  const result = await db.prepare(
    `INSERT INTO admin_accounts (id, email, role, status, password_hash, password_version, must_change_password, created_at, updated_at)
     VALUES (?, ?, ?, 'active', NULL, 1, 1, ?, ?) ON CONFLICT(email) DO NOTHING`,
  ).bind(accountId, email, role, createdAt, createdAt).run()
  if ((result.meta.changes ?? 0) !== 1) throw new ApplicationAuthError('Ce compte existe déjà.', 'request-rejected')
  await db.batch([
    db.prepare('INSERT INTO admin_auth_tokens (id, account_id, kind, token_hash, created_at, expires_at) VALUES (?, ?, \'setup\', ?, ?, ?)')
      .bind(crypto.randomUUID(), accountId, tokenHash, createdAt, expiresAt),
    db.prepare(
      `INSERT INTO admin_audit_events (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at)
       VALUES (?, ?, 'auth.account.provisioned', 'admin_account', ?, 'success', ?, ?, ?)`,
    ).bind(crypto.randomUUID(), identity.email, accountId, correlationId, JSON.stringify({ role }), createdAt),
  ])
  return { id: accountId, email, role, setupToken }
}

export async function updateAdminAccount(
  db: D1Database | undefined,
  request: Request,
  identity: ApplicationIdentity,
  accountId: string,
  status: 'active' | 'disabled' | undefined,
  role: AdminRole | undefined,
): Promise<void> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  requireTechnicalAdmin(identity)
  if (!/^[0-9a-f-]{36}$/i.test(accountId) || (!status && !role)) throw new ApplicationAuthError('Compte invalide.', 'request-rejected')
  if (status === 'disabled' && accountId === identity.accountId) throw new ApplicationAuthError('Votre propre compte ne peut pas être désactivé.', 'forbidden')
  const current = await db.prepare('SELECT email, status, role FROM admin_accounts WHERE id = ? LIMIT 1').bind(accountId).all<{ email: string; status: 'active' | 'disabled'; role: AdminRole }>()
  const row = current.results?.[0]
  if (!row) throw new ApplicationAuthError('Compte introuvable.', 'request-rejected')
  const changedAt = nowIso()
  if (status) {
    const result = await db.prepare(
      `UPDATE admin_accounts SET status = ?, updated_at = ? WHERE id = ? AND (? = 'active' OR (SELECT COUNT(*) FROM admin_accounts WHERE status = 'active') > 1)`,
    ).bind(status, changedAt, accountId, status).run()
    if ((result.meta.changes ?? 0) !== 1) throw new ApplicationAuthError('Le dernier administrateur actif ne peut pas être désactivé.', 'request-rejected')
    if (status === 'disabled') await db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL').bind(changedAt, accountId).run()
  }
  if (role) await db.prepare('UPDATE admin_accounts SET role = ?, updated_at = ? WHERE id = ?').bind(role, changedAt, accountId).run()
  await writeAudit(db, identity.email, accountId, status === 'disabled' ? 'auth.account.disabled' : status === 'active' ? 'auth.account.enabled' : 'auth.account.role_changed', 'success', request)
}

export async function issueRecoveryToken(
  db: D1Database | undefined,
  request: Request,
  identity: ApplicationIdentity,
  accountId: string,
): Promise<string> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  requireTechnicalAdmin(identity)
  const token = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const now = nowIso()
  const result = await db.prepare(
    `INSERT INTO admin_auth_tokens (id, account_id, kind, token_hash, created_at, expires_at)
     SELECT ?, id, 'recovery', ?, ?, ? FROM admin_accounts WHERE id = ? AND status = 'active'`,
  ).bind(crypto.randomUUID(), await digestHex('SHA-256', token), now, addSeconds(now, SETUP_TOKEN_TTL_SECONDS), accountId).run()
  if ((result.meta.changes ?? 0) !== 1) throw new ApplicationAuthError('Compte introuvable ou désactivé.', 'request-rejected')
  await writeAudit(db, identity.email, accountId, 'auth.recovery.issued', 'success', request)
  return token
}

export async function completeSetup(
  db: D1Database | undefined,
  request: Request,
  token: string,
  password: string,
): Promise<AuthOperationResult> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  validatePassword(password)
  if (!token || token.length > 256) throw new ApplicationAuthError('Lien de configuration invalide.', 'invalid-token')
  if (await isCompromisedPassword(password)) throw new ApplicationAuthError('Choisissez un mot de passe moins courant.', 'invalid-password')
  const tokenHash = await digestHex('SHA-256', token)
  const tokenResult = await db.prepare(
    `SELECT t.id AS token_id, t.account_id, t.kind AS token_kind, t.expires_at,
            a.id, a.email, a.role, a.status, a.password_hash,
            a.password_version, a.must_change_password, a.password_changed_at
     FROM admin_auth_tokens t JOIN admin_accounts a ON a.id = t.account_id
     WHERE t.token_hash = ? AND t.kind IN ('setup', 'recovery') AND t.used_at IS NULL LIMIT 1`,
  ).bind(tokenHash).all<AccountRow & { token_id: string; account_id: string; token_kind: 'setup' | 'recovery'; expires_at: string }>()
  const row = tokenResult.results?.[0]
  if (!row || row.expires_at <= nowIso() || row.status !== 'active') throw new ApplicationAuthError('Lien de configuration invalide ou expiré.', 'invalid-token')
  const passwordHash = await hashPassword(password)
  const usedAt = nowIso()
  const setupResult = await db.batch([
    db.prepare(
      `UPDATE admin_auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ?`,
    ).bind(usedAt, row.token_id, usedAt),
    db.prepare(
      `UPDATE admin_accounts SET password_hash = ?, must_change_password = 0, password_changed_at = ?, password_version = 1, updated_at = ?
       WHERE id = ? AND status = 'active' AND EXISTS (SELECT 1 FROM admin_auth_tokens WHERE id = ? AND used_at = ?)`,
    ).bind(passwordHash, usedAt, usedAt, row.account_id, row.token_id, usedAt),
  ])
  if ((setupResult[0]?.meta.changes ?? 0) !== 1 || (setupResult[1]?.meta.changes ?? 0) !== 1) {
    throw new ApplicationAuthError('Lien de configuration invalide ou expiré.', 'invalid-token')
  }
  const updated: AccountRow = { ...row, password_hash: passwordHash, must_change_password: 0, password_changed_at: usedAt, password_version: 1 }
  if (row.token_kind === 'recovery') {
    await db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL').bind(usedAt, row.account_id).run()
  }
  await writeAudit(db, row.email, row.account_id, row.token_kind === 'recovery' ? 'auth.password.recovered' : 'auth.password.initialized', 'success', request)
  return createSession(db, updated, request, false)
}

export async function changePassword(
  db: D1Database | undefined,
  request: Request,
  identity: ApplicationIdentity,
  currentPassword: string,
  newPassword: string,
): Promise<AuthOperationResult> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  const account = await readAccountByEmail(db, identity.email)
  if (!account?.password_hash || !(await verifyPassword(currentPassword, account.password_hash))) {
    throw new ApplicationAuthError('Mot de passe actuel incorrect.', 'invalid-credentials')
  }
  validatePassword(newPassword)
  if (await isCompromisedPassword(newPassword)) throw new ApplicationAuthError('Choisissez un mot de passe moins courant.', 'invalid-password')
  const passwordHash = await hashPassword(newPassword)
  const changedAt = nowIso()
  await db.batch([
    db.prepare(
      `UPDATE admin_accounts SET password_hash = ?, must_change_password = 0, password_changed_at = ?, password_version = password_version + 1, updated_at = ? WHERE id = ? AND status = 'active'`,
    ).bind(passwordHash, changedAt, changedAt, identity.accountId),
    db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL').bind(changedAt, identity.accountId),
  ])
  await writeAudit(db, identity.email, identity.accountId, 'auth.password.changed', 'success', request)
  const accountAfter = { ...account, password_hash: passwordHash, must_change_password: 0, password_changed_at: changedAt, password_version: account.password_version + 1 }
  return createSession(db, accountAfter, request, false)
}

export async function logoutApplicationSession(
  db: D1Database | undefined,
  request: Request,
  identity?: ApplicationIdentity,
): Promise<string> {
  if (db) {
    const token = cookieValue(request)
    if (token) {
      await db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
        .bind(nowIso(), await digestHex('SHA-256', token)).run()
    }
    if (identity) await writeAudit(db, identity.email, identity.accountId, 'auth.logout', 'success', request)
  }
  return clearSessionCookie()
}

export async function listApplicationSessions(
  db: D1Database | undefined,
  identity: ApplicationIdentity,
): Promise<AuthSessionView[]> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  const result = await db.prepare(
    `SELECT id, created_at, last_seen_at, expires_at, absolute_expires_at, remember_me
     FROM admin_sessions WHERE account_id = ? AND revoked_at IS NULL
     ORDER BY last_seen_at DESC LIMIT 25`,
  ).bind(identity.accountId).all<{ id: string; created_at: string; last_seen_at: string; expires_at: string; absolute_expires_at: string; remember_me: number }>()
  return (result.results ?? []).map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    absoluteExpiresAt: row.absolute_expires_at,
    rememberMe: row.remember_me === 1,
    current: row.id === identity.sessionId,
  }))
}

export async function revokeApplicationSession(
  db: D1Database | undefined,
  request: Request,
  identity: ApplicationIdentity,
  sessionId: string,
): Promise<string | null> {
  if (!db || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw new ApplicationAuthError('Session invalide.', 'request-rejected')
  await db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE id = ? AND account_id = ? AND revoked_at IS NULL')
    .bind(nowIso(), sessionId, identity.accountId).run()
  await writeAudit(db, identity.email, identity.accountId, 'auth.session.revoked', 'success', request)
  return sessionId === identity.sessionId ? clearSessionCookie() : null
}

export async function revokeAllApplicationSessions(
  db: D1Database | undefined,
  request: Request,
  identity: ApplicationIdentity,
): Promise<AuthOperationResult> {
  if (!db) throw new ApplicationAuthError('Authentification indisponible.', 'request-rejected')
  await db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL').bind(nowIso(), identity.accountId).run()
  await writeAudit(db, identity.email, identity.accountId, 'auth.sessions.revoked_all', 'success', request)
  const account = await readAccountByEmail(db, identity.email)
  if (!account) throw new ApplicationAuthError('Compte introuvable.', 'invalid-session')
  return createSession(db, account, request, false)
}

export function passwordHashNeedsUpgrade(encoded: string | null): boolean {
  if (!encoded) return false
  const iterations = Number(encoded.split('$')[2])
  return Number.isSafeInteger(iterations) && iterations < PBKDF2_ITERATIONS
}
