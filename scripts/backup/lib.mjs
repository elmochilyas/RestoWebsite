import { artifactPath } from '../artifact-path.mjs'
/**
 * Shared helpers for the local-only backup/export/recovery drill tooling.
 *
 * Everything in this directory is a maintenance tool: it never ships to a
 * Worker, never talks to a remote Cloudflare resource, and never writes to the
 * repository's default .wrangler/state directory except via read-only reads of
 * an existing local D1 export source.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DEFAULT_EVIDENCE_DIR = artifactPath('backup')
export const DEFAULT_EXPORT_ROOT = path.join(DEFAULT_EVIDENCE_DIR, 'exports')
export const DEFAULT_DRILL_ROOT = path.join(DEFAULT_EVIDENCE_DIR, 'drills')
export const DEFAULT_LOG_DIR = path.join(DEFAULT_EVIDENCE_DIR, 'logs')
export const LOCAL_CONFIG = path.join(ROOT, 'wrangler.local.jsonc')
export const LOCAL_DB_NAME = 'peri_peri_admin_local'
export const DEFAULT_STATE_DIR = path.join(ROOT, '.wrangler', 'state')
export const WRANGLER_JS = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
export const R2_BINDINGS = ['MEDIA_STAGING', 'MEDIA_PUBLIC', 'CONTENT_SNAPSHOTS']

export function utcStamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-')
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function writeJson(file, value) {
  ensureDir(path.dirname(file))
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  return file
}

export function writeText(file, value) {
  ensureDir(path.dirname(file))
  fs.writeFileSync(file, String(value).endsWith('\n') ? String(value) : `${String(value)}\n`, 'utf8')
  return file
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

export function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex')
}

export function safeArgs(args) {
  return args.map((arg) => String(arg))
}

export function formatCommand(command, args) {
  return [command, ...safeArgs(args)]
    .map((part) => (/\s/.test(part) ? JSON.stringify(part) : part))
    .join(' ')
}

function appendLog(file, text) {
  if (!file) return
  ensureDir(path.dirname(file))
  fs.appendFileSync(file, text, 'utf8')
}

/**
 * Runs a local command and records the exact invocation and output in a log.
 * No shell interpolation is used; argument arrays are passed directly.
 */
export function runCommand({ command, args = [], cwd = ROOT, logFile, env = {}, allowFailure = true }) {
  const display = formatCommand(command, args)
  appendLog(logFile, `\n$ ${display}\n  cwd: ${cwd}\n`)
  let result
  try {
    result = spawnSync(command, safeArgs(args), {
      cwd,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      shell: false,
      env: {
        ...process.env,
        CI: '1',
        WRANGLER_SEND_METRICS: 'false',
        ...env,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    appendLog(logFile, `  spawn error: ${message}\n`)
    if (!allowFailure) throw error
    return { ok: false, status: null, error: message, stdout: '', stderr: message, command: display }
  }
  const stdout = result.stdout ?? ''
  const stderr = result.stderr ?? ''
  appendLog(logFile, `  status: ${result.status}\n--- stdout ---\n${stdout}--- stderr ---\n${stderr}--- end ---\n`)
  const outcome = {
    ok: result.status === 0 && !result.error,
    status: result.status,
    error: result.error ? String(result.error) : undefined,
    stdout,
    stderr,
    command: display,
  }
  if (!outcome.ok && !allowFailure) {
    throw new Error(`${display} failed (status ${outcome.status}): ${stderr.trim() || outcome.error || 'unknown error'}`)
  }
  return outcome
}

export function runWrangler(args, logFile, options = {}) {
  if (!fs.existsSync(WRANGLER_JS)) {
    const message = `wrangler entrypoint not found at ${WRANGLER_JS}`
    appendLog(logFile, `\n$ wrangler ${safeArgs(args).join(' ')}\n  BLOCKED: ${message}\n`)
    return { ok: false, status: null, stdout: '', stderr: message, command: `wrangler ${args.join(' ')}` }
  }
  return runCommand({ command: process.execPath, args: [WRANGLER_JS, ...args], logFile, ...options })
}

/** Minimal argument parser shared by all maintenance scripts. */
export function parseArgs(argv, allowed = [], pathKeys = allowed) {
  const result = {}
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) continue
    const body = token.slice(2)
    const separator = body.indexOf('=')
    const key = separator === -1 ? body : body.slice(0, separator)
    if (!allowed.includes(key)) throw new Error(`Unknown option --${key}`)
    const value = separator === -1 ? argv[++index] : body.slice(separator + 1)
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for --${key}`)
    result[key] = pathKeys.includes(key) ? path.resolve(value) : value
  }
  return result
}

/**
 * Strips // and /* *\/ comments from JSONC without touching string contents.
 */
export function stripJsonComments(source) {
  let output = ''
  let inString = false
  let escaped = false
  let inLineComment = false
  let inBlockComment = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    const next = source[index + 1]
    if (inLineComment) {
      if (char === '\n' || char === '\r') {
        inLineComment = false
        output += char
      }
      continue
    }
    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false
        index += 1
      }
      continue
    }
    if (inString) {
      output += char
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') {
      inString = true
      output += char
      continue
    }
    if (char === '/' && next === '/') {
      inLineComment = true
      index += 1
      continue
    }
    if (char === '/' && next === '*') {
      inBlockComment = true
      index += 1
      continue
    }
    output += char
  }
  return output
}

export function readJsonc(file) {
  if (!fs.existsSync(file)) return null
  try {
    return JSON.parse(stripJsonComments(fs.readFileSync(file, 'utf8')))
  } catch (error) {
    return { __parseError: error instanceof Error ? error.message : String(error) }
  }
}

export function localBindings() {
  const config = readJsonc(LOCAL_CONFIG) ?? {}
  const buckets = new Map()
  for (const entry of config.r2_buckets ?? []) {
    if (entry?.binding && entry?.bucket_name) buckets.set(entry.binding, entry.bucket_name)
  }
  return { config, buckets }
}

/** Loads node:sqlite lazily so a missing built-in is reported, not faked. */
export async function openSqlite() {
  try {
    const sqlite = await import('node:sqlite')
    return { DatabaseSync: sqlite.DatabaseSync, error: null }
  } catch (error) {
    return { DatabaseSync: null, error: error instanceof Error ? error.message : String(error) }
  }
}

export function quoteIdentifier(name) {
  return `"${String(name).replace(/"/g, '""')}"`
}

export function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'bigint') return value.toString()
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL'
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return `X'${Buffer.from(value).toString('hex')}'`
  }
  if (value instanceof Date) return `'${value.toISOString()}'`
  return `'${String(value).replace(/'/g, "''")}'`
}

export function tableNames(db, { includeInternal = false } = {}) {
  const rows = db
    .prepare(
      `SELECT name FROM sqlite_master
        WHERE type = 'table' ${includeInternal ? '' : "AND name NOT LIKE 'sqlite_%'"}

        ORDER BY name`,
    )
    .all()
  return rows.map((row) => String(row.name))
}

export function tableColumns(db, table) {
  return db.prepare(`PRAGMA table_info(${quoteIdentifier(table)})`).all().map((row) => String(row.name))
}

export function tableRowCount(db, table) {
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`).get().count)
}

/** Normalised, order-independent digest of all table contents. */
export function canonicalDataDigest(db) {
  const hash = crypto.createHash('sha256')
  for (const table of tableNames(db)) {
    const columns = tableColumns(db, table)
    hash.update(`${table}:${columns.join(',')}\n`)
    const order = columns.length ? ` ORDER BY ${columns.map(quoteIdentifier).join(', ')}` : ''
    const projection = columns.length ? columns.map(quoteIdentifier).join(', ') : '1'
    const rows = db.prepare(`SELECT ${projection} FROM ${quoteIdentifier(table)}${order}`).all()
    for (const row of rows) {
      const values = columns.length ? columns.map((column) => normaliseValue(row[column])) : []
      hash.update(`${JSON.stringify(values)}\n`)
    }
  }
  return hash.digest('hex')
}

function normaliseValue(value) {
  if (value === undefined) return null
  if (typeof value === 'bigint') return value.toString()
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return `base64:${Buffer.from(value).toString('base64')}`
  if (typeof value === 'number' && !Number.isFinite(value)) return null
  return value
}

/**
 * Produces a portable SQL dump from any readable SQLite file. Used as a
 * documented fallback when `wrangler d1 export --local` is unavailable.
 */
export function dumpSqliteToSql(sourceFile, targetFile, DatabaseSync) {
  let db = null
  let scratch = null
  try {
    db = new DatabaseSync(sourceFile, { readOnly: true })
    db.prepare('SELECT COUNT(*) AS count FROM sqlite_master').get()
  } catch {
    // WAL files may not be readable in-place through a strict read-only handle.
    // Copy the SQLite sidecars into a scratch directory and read that snapshot.
    scratch = fs.mkdtempSync(path.join(requireTempDir(), 'restore-read-'))
    for (const suffix of ['', '-wal', '-shm']) {
      const candidate = `${sourceFile}${suffix}`
      if (fs.existsSync(candidate)) fs.copyFileSync(candidate, path.join(scratch, path.basename(candidate)))
    }
    db = new DatabaseSync(path.join(scratch, path.basename(sourceFile)), { readOnly: true })
  }
  try {
    const lines = [
      '-- Local-only SQLite dump produced by scripts/backup (node:sqlite fallback).',
      '-- Not a remote backup. Restore only into a separate local state path.',
      'PRAGMA foreign_keys = OFF;',
      'BEGIN TRANSACTION;',
    ]
    const objects = db
      .prepare(
        `SELECT type, name, sql FROM sqlite_master
          WHERE name NOT LIKE 'sqlite_%' AND sql IS NOT NULL
          ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name`,
      )
      .all()
    for (const object of objects) {
      lines.push(`${object.sql};`)
    }
    for (const table of tableNames(db)) {
      const columns = tableColumns(db, table)
      if (columns.length === 0) continue
      const projection = columns.map(quoteIdentifier).join(', ')
      const rows = db.prepare(`SELECT ${projection} FROM ${quoteIdentifier(table)}`).all()
      for (const row of rows) {
        const values = columns.map((column) => sqlLiteral(row[column])).join(', ')
        lines.push(`INSERT INTO ${quoteIdentifier(table)} (${projection}) VALUES (${values});`)
      }
    }
    lines.push('COMMIT;')
    writeText(targetFile, lines.join('\n'))
    return targetFile
  } finally {
    db?.close()
    if (scratch) fs.rmSync(scratch, { recursive: true, force: true })
  }
}

function requireTempDir() {
  const dir = process.env.TEMP || process.env.TMPDIR || path.join(ROOT, 'docs', 'evidence', 'backup', '.tmp')
  ensureDir(dir)
  return dir
}

/** Locates the local D1 SQLite file by its schema, never by a guessed hash. */
export function findLocalD1File(stateDir = DEFAULT_STATE_DIR, DatabaseSync) {
  const root = path.join(stateDir, 'v3', 'd1', 'miniflare-D1DatabaseObject')
  if (!fs.existsSync(root)) return null
  const candidates = fs
    .readdirSync(root)
    .filter((name) => name.endsWith('.sqlite') && !name.startsWith('metadata'))
    .sort()
  for (const name of candidates) {
    const file = path.join(root, name)
    try {
      const db = new DatabaseSync(file, { readOnly: true })
      try {
        const names = tableNames(db, { includeInternal: true })
        if (names.includes('publication_state') && names.includes('media_assets')) return file
      } finally {
        db.close()
      }
    } catch {
      // Try the next candidate.
    }
  }
  return null
}

export function findRestoredD1File(stateDir, DatabaseSync) {
  return findLocalD1File(stateDir, DatabaseSync)
}

export function loadSqlIntoMemory(sql, DatabaseSync) {
  const db = new DatabaseSync(':memory:')
  db.exec(sql)
  return db
}

export function latestExport(exportRoot = DEFAULT_EXPORT_ROOT) {
  if (!fs.existsSync(exportRoot)) return null
  const dirs = fs
    .readdirSync(exportRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(exportRoot, entry.name))
    .sort()
  return dirs.length ? dirs[dirs.length - 1] : null
}

/** Human-readable report with a stable section order. */
export function renderReport(title, sections) {
  const lines = [`# ${title}`, '']
  for (const [heading, body] of sections) {
    lines.push(`## ${heading}`, '')
    if (Array.isArray(body)) {
      if (body.length === 0) lines.push('(none)')
      else for (const item of body) lines.push(`- ${item}`)
    } else if (body && typeof body === 'object') {
      for (const [key, value] of Object.entries(body)) {
        lines.push(`- **${key}**: ${typeof value === 'object' ? JSON.stringify(value) : value}`)
      }
    } else {
      lines.push(String(body))
    }
    lines.push('')
  }
  return lines.join('\n')
}
