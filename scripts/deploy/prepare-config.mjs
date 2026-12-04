import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const environment = process.env.DEPLOY_ENV

if (!['staging', 'production'].includes(environment)) {
  throw new Error('DEPLOY_ENV must be staging or production.')
}

const required = [
  'PUBLIC_HOSTNAME',
  'ADMIN_HOSTNAME',
  'CLOUDFLARE_ZONE_NAME',
  'D1_DATABASE_NAME',
  'D1_DATABASE_ID',
  'PUBLICATION_STATE_KV_ID',
  'CONTENT_SNAPSHOTS_BUCKET',
  'MEDIA_PUBLIC_BUCKET',
  'MEDIA_STAGING_BUCKET',
  'PUBLIC_WORKER_NAME',
  'ADMIN_WORKER_NAME',
  'PUBLIC_SITE_URL',
  'ADMIN_BASE_URL',
  'ADMIN_ALLOWED_EMAILS',
  'CF_ACCESS_TEAM_DOMAIN',
  'CF_ACCESS_AUD',
]
const values = Object.fromEntries(required.map((key) => [key, process.env[key]?.trim() ?? '']))
const missing = required.filter((key) => !values[key])
if (missing.length) throw new Error(`Missing deployment settings: ${missing.join(', ')}`)

const publicUrl = new URL(values.PUBLIC_SITE_URL)
const adminUrl = new URL(values.ADMIN_BASE_URL)
const zone = values.CLOUDFLARE_ZONE_NAME.toLowerCase()
const publicHostname = values.PUBLIC_HOSTNAME.toLowerCase()
const adminHostname = values.ADMIN_HOSTNAME.toLowerCase()
const belongsToZone = (hostname) => hostname === zone || hostname.endsWith(`.${zone}`)

for (const [label, url] of [
  ['PUBLIC_SITE_URL', publicUrl],
  ['ADMIN_BASE_URL', adminUrl],
]) {
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.hostname.endsWith('.workers.dev')) {
    throw new Error(`${label} must be a credential-free HTTPS origin without a path, query, or fragment.`)
  }
}

if (
  publicUrl.hostname.toLowerCase() !== publicHostname ||
  adminUrl.hostname.toLowerCase() !== adminHostname ||
  !belongsToZone(publicHostname) ||
  !belongsToZone(adminHostname)
) {
  throw new Error('Worker hostnames must match their HTTPS origins and belong to CLOUDFLARE_ZONE_NAME.')
}
if (publicHostname === adminHostname || publicUrl.origin === adminUrl.origin) {
  throw new Error('Public and admin hostnames must be distinct.')
}
if (values.PUBLIC_WORKER_NAME !== `periperigrill-public-${environment}`) {
  throw new Error(`PUBLIC_WORKER_NAME must be periperigrill-public-${environment}.`)
}
if (values.ADMIN_WORKER_NAME !== `periperigrill-admin-${environment}`) {
  throw new Error(`ADMIN_WORKER_NAME must be periperigrill-admin-${environment}.`)
}
if (values.D1_DATABASE_NAME !== `periperigrill-${environment}`) {
  throw new Error(`D1_DATABASE_NAME must be periperigrill-${environment}.`)
}
for (const key of ['CONTENT_SNAPSHOTS_BUCKET', 'MEDIA_PUBLIC_BUCKET', 'MEDIA_STAGING_BUCKET']) {
  if (!values[key].endsWith(`-${environment}`)) {
    throw new Error(`${key} must end with -${environment} to isolate environments.`)
  }
}
if (new Set([values.CONTENT_SNAPSHOTS_BUCKET, values.MEDIA_PUBLIC_BUCKET, values.MEDIA_STAGING_BUCKET]).size !== 3) {
  throw new Error('Each R2 binding must use a distinct bucket.')
}
const adminEmails = values.ADMIN_ALLOWED_EMAILS.split(',').map((email) => email.trim())
if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(values.CF_ACCESS_TEAM_DOMAIN)) {
  throw new Error('CF_ACCESS_TEAM_DOMAIN must be the bare Cloudflare Access team hostname.')
}
if (!/^[0-9a-f]{32}$/i.test(values.PUBLICATION_STATE_KV_ID) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(values.D1_DATABASE_ID)) {
  throw new Error('Explicit valid D1 and KV resource identifiers are required; automatic provisioning is forbidden.')
}
if (adminEmails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.includes('*'))) {
  throw new Error('ADMIN_ALLOWED_EMAILS must contain only exact email addresses.')
}

const replacements = {
  ...values,
  ADMIN_DATABASE_NAME: values.D1_DATABASE_NAME,
  ADMIN_DATABASE_ID: values.D1_DATABASE_ID,
  ADMIN_D1_NAME: values.D1_DATABASE_NAME,
  ADMIN_D1_ID: values.D1_DATABASE_ID,
  APP_ENV: environment,
}

function render(templatePath) {
  let template = fs.readFileSync(templatePath, 'utf8')
  const redirectRoute = environment === 'production'
    ? `,\n    {\n      "pattern": "www.${zone}",\n      "custom_domain": true\n    }`
    : ''
  template = template.replaceAll('${PUBLIC_REDIRECT_ROUTE}', redirectRoute)
  for (const [key, value] of Object.entries(replacements)) {
    template = template.replaceAll(`\${${key}}`, JSON.stringify(value).slice(1, -1))
  }
  const unresolved = template.match(/\$\{[A-Z0-9_]+\}/g)
  if (unresolved) throw new Error(`Unresolved config placeholders: ${[...new Set(unresolved)].join(', ')}`)
  return template
}

fs.writeFileSync(path.join(root, 'wrangler.deploy.jsonc'), render(path.join(root, 'wrangler.deploy.example.jsonc')))
fs.writeFileSync(path.join(root, 'admin', 'wrangler.jsonc'), render(path.join(root, 'admin', 'wrangler.example.jsonc')))
console.log(`Prepared isolated ${environment} Worker configs.`)
