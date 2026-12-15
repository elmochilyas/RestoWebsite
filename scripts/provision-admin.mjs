import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

function usage() {
  console.error('Usage: node scripts/provision-admin.mjs --email <address> --role <restaurant_owner|technical_admin> --database <d1-name> [--remote] [--base-url <https://admin.example>] [--config <wrangler.jsonc>]')
  process.exit(2)
}

const args = process.argv.slice(2)
const valueFor = (name) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const email = valueFor('--email')?.trim().toLowerCase()
const role = valueFor('--role')
const database = valueFor('--database')
const config = valueFor('--config')
const baseUrl = (valueFor('--base-url') ?? '').replace(/\/$/, '')
const remote = args.includes('--remote')
const recovery = args.includes('--recovery')

if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) usage()
if (!recovery && role !== 'restaurant_owner' && role !== 'technical_admin') usage()
if (!database || !/^[a-zA-Z0-9_-]+$/.test(database)) usage()

const accountId = crypto.randomUUID()
const token = crypto.randomBytes(32).toString('base64url')
const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
const now = new Date()
const expires = new Date(now.getTime() + 30 * 60 * 1000)
const sqlString = (value) => `'${String(value).replaceAll("'", "''")}'`
const sql = recovery
  ? [
      `INSERT INTO admin_auth_tokens (id, account_id, kind, token_hash, created_at, expires_at) SELECT ${sqlString(crypto.randomUUID())}, id, 'recovery', ${sqlString(tokenHash)}, ${sqlString(now.toISOString())}, ${sqlString(expires.toISOString())} FROM admin_accounts WHERE email = ${sqlString(email)} COLLATE NOCASE AND status = 'active';`,
      `INSERT INTO admin_audit_events (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at) SELECT ${sqlString(crypto.randomUUID())}, 'system:recovery', 'auth.recovery.issued', 'admin_account', id, 'success', ${sqlString(crypto.randomUUID())}, '{}', ${sqlString(now.toISOString())} FROM admin_accounts WHERE email = ${sqlString(email)} COLLATE NOCASE AND status = 'active';`,
    ].join(' ')
  : [
      `INSERT INTO admin_accounts (id, email, role, status, password_hash, password_version, must_change_password, created_at, updated_at) VALUES (${sqlString(accountId)}, ${sqlString(email)}, ${sqlString(role)}, 'active', NULL, 1, 1, ${sqlString(now.toISOString())}, ${sqlString(now.toISOString())});`,
      `INSERT INTO admin_auth_tokens (id, account_id, kind, token_hash, created_at, expires_at) VALUES (${sqlString(crypto.randomUUID())}, ${sqlString(accountId)}, 'setup', ${sqlString(tokenHash)}, ${sqlString(now.toISOString())}, ${sqlString(expires.toISOString())});`,
      `INSERT INTO admin_audit_events (id, actor_email, action, target_type, target_id, outcome, correlation_id, metadata_json, created_at) VALUES (${sqlString(crypto.randomUUID())}, 'system:provision', 'auth.account.provisioned', 'admin_account', ${sqlString(accountId)}, 'success', ${sqlString(crypto.randomUUID())}, '{}', ${sqlString(now.toISOString())});`,
    ].join(' ')

if (remote) {
  const command = ['d1', 'execute', database, '--remote', '--command', sql]
  if (config) command.push('--config', config)
  // Windows cannot spawn a `.cmd` shim with `shell: false`, while enabling a
  // shell makes the SQL argument get split on spaces. Invoke Wrangler's Node
  // entry point directly so the SQL remains one argument on every platform.
  const wranglerCommand = process.platform === 'win32' ? process.execPath : 'wrangler'
  const wranglerArgs = process.platform === 'win32'
    ? [fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url)), ...command]
    : command
  const result = spawnSync(wranglerCommand, wranglerArgs, { stdio: 'inherit', shell: false })
  if (result.error) {
    console.error(`[provision-admin] Unable to run ${wranglerCommand}: ${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}

const link = baseUrl ? `${baseUrl}/login?setup=1#setup=${token}` : `/login?setup=1#setup=${token}`
console.log(remote ? `${recovery ? 'Recovery link issued' : 'Administrator provisioned'}. Deliver this one-time setup link through a private channel:` : 'Generated SQL and one-time setup link (SQL was not executed):')
if (!remote) console.log(sql)
console.log(link)
console.log(`The link expires at ${expires.toISOString()} and is invalid after one successful setup. Do not commit or log it.`)
