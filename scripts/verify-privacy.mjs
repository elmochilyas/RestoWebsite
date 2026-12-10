import { execFileSync } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const root = process.cwd()
const excludedSegments = new Set(['node_modules', 'dist', '.wrangler', '.git', '.astro'])
const excludedPaths = new Set(['docs/evidence', 'scripts/backup'])
const sourceExtensions = new Set([
  '.ts', '.tsx', '.astro', '.mjs', '.js', '.json', '.jsonc', '.yml', '.yaml', '.md',
  '.sql', '.example', '.env', '.vars', '.txt',
])
const forbiddenConfigs = ['wrangler.deploy.jsonc', 'admin/wrangler.jsonc', '.dev.vars', 'admin/.dev.vars']
const localIgnoredEnvFiles = new Set(['.dev.vars', 'admin/.dev.vars', '.env', 'admin/.env'])

// Placeholder values used by templates, tests and local fixtures must stay legal.
const placeholder = '(?!(?:\\$|\\[\\{|example|test|placeholder|local|your|changeme|dummy|todo|none|empty))'
const quotedOrBare = `["']?${placeholder}[A-Za-z0-9_./+:-]{12,}["']?`
const patterns = [
  { name: 'clé API Cloudflare', regex: new RegExp(`(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)\\s*[:=]\\s*${quotedOrBare}`, 'i') },
  { name: 'jeton de révalidation réel', regex: new RegExp(`ADMIN_REVALIDATION_TOKEN\\s*[:=]\\s*${quotedOrBare}`, 'i') },
  {
    name: 'AUD Cloudflare Access réel',
    regex: /CF_ACCESS_AUD\s*[:=]\s*["']?aud-(?!example|test|placeholder|local|your|changeme|dummy|todo|none|empty)[A-Za-z0-9_-]{8,}["']?/i,
  },
  { name: 'clé privée', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'jeton AWS', regex: /\bAKIA[0-9A-Z]{16}\b/ },
]

function normalize(relative) {
  return relative.split(path.sep).join('/')
}

function isExcluded(relative) {
  const normalized = normalize(relative)
  if (segments(normalized).some((segment) => excludedSegments.has(segment))) return true
  return [...excludedPaths].some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`))
}

function segments(relative) {
  return relative.split('/').filter(Boolean)
}

function trackedFiles() {
  try {
    return new Set(
      execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
        .split('\0')
        .map((entry) => normalize(entry).replace(/^\.\//, ''))
        .filter(Boolean),
    )
  } catch {
    return new Set()
  }
}

function isIgnored(relative) {
  try {
    execFileSync('git', ['check-ignore', relative], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] })
    return true
  } catch {
    return false
  }
}

async function walk(directory, relative = '') {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const rel = normalize(relative ? `${relative}/${entry.name}` : entry.name)
    if (isExcluded(rel) || (rel === '.artifacts' && ![...tracked].some((file) => file.startsWith('.artifacts/')))) continue
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...(await walk(full, rel)))
    else found.push({ full, rel })
  }
  return found
}

async function walkBuildOutput(directory, relative = '') {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const rel = normalize(relative ? `${relative}/${entry.name}` : entry.name)
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) found.push(...(await walkBuildOutput(full, rel)))
    else found.push({ full, rel })
  }
  return found
}

async function filesInBuildOutputs() {
  const found = []
  for (const buildDir of ['dist', 'admin/dist']) {
    try {
      await stat(path.join(root, buildDir))
    } catch {
      continue
    }
    for (const { full, rel } of await walkBuildOutput(path.join(root, buildDir))) {
      found.push({ full, rel: `${normalize(buildDir)}/${rel}` })
    }
  }
  return found
}

const tracked = trackedFiles()
const files = await walk(root)
const issues = []
for (const rel of tracked) {
  if (rel.startsWith('.artifacts/')) issues.push(`${rel}: generated verification output must not be tracked`)
}

// 1. Sensitive configuration files must never be in the Git index.
for (const config of forbiddenConfigs) {
  if (tracked.has(config)) issues.push(`${config}: fichier de configuration sensible suivi dans git`)
}

// 2. Local dev environment files are required. They must be ignored AND untracked.
// Their contents are intentionally never read by this scanner.
for (const envFile of ['.dev.vars', 'admin/.dev.vars']) {
  let exists = false
  try {
    await stat(path.join(root, envFile))
    exists = true
  } catch {
    // Absent locally is fine; the rule still applies if it appears in the index.
  }
  if (exists && !isIgnored(envFile)) {
    issues.push(`${envFile}: présent localement mais NON ignoré par git (.gitignore manquant)`)
  }
}

// 3. Real deploy configs must not exist in the working tree, ignored or not.
for (const config of ['wrangler.deploy.jsonc', 'admin/wrangler.jsonc']) {
  try {
    await stat(path.join(root, config))
    issues.push(`${config}: fichier de configuration de déploiement réel présent dans l’arbre de travail`)
  } catch {
    // Safe.
  }
}

// 4. Build output must not contain local environment files, at any depth.
for (const { rel } of await filesInBuildOutputs()) {
  const name = path.basename(rel)
  if (/^\.dev\.vars(?:\..+)?$/.test(name) || /^\.env(?:\..+)?$/.test(name)) {
    issues.push(`${rel}: fichier d'environnement détecté dans les artefacts de build`)
  }
}

// 5. Scan tracked source files (including dot-directories such as .github) and
// untracked source files, while deliberately excluding ignored local env files.
const scanSet = new Map()
for (const candidate of files) {
  if (!sourceExtensions.has(path.extname(candidate.rel))) continue
  if (localIgnoredEnvFiles.has(candidate.rel) && !tracked.has(candidate.rel) && isIgnored(candidate.rel)) continue
  scanSet.set(candidate.rel, candidate)
}
for (const rel of tracked) {
  if (isExcluded(rel) || !sourceExtensions.has(path.extname(rel))) continue
  if (localIgnoredEnvFiles.has(rel) && isIgnored(rel)) continue
  if (!scanSet.has(rel)) {
    const full = path.join(root, rel)
    try {
      await stat(full)
      scanSet.set(rel, { full, rel })
    } catch {
      // Tracked file removed from the working tree; nothing to scan.
    }
  }
}

for (const { full, rel } of scanSet.values()) {
  const text = await readFile(full, 'utf8')
  for (const pattern of patterns) {
    if (pattern.regex.test(text)) issues.push(`${rel}: ${pattern.name}`)
  }
  // A development auth bypass is only legal in ignored local env files and
  // examples. Tests deliberately exercise the true branch and must not fail.
  const isConfigLike = ['.json', '.jsonc', '.yml', '.yaml', '.vars'].includes(path.extname(rel))
  if (
    isConfigLike
    && !rel.endsWith('.example')
    && /(?:^|\s)ALLOW_DEV_AUTH_BYPASS\s*[:=]\s*['"]?true['"]?/im.test(text)
  ) {
    issues.push(`${rel}: contournement d’authentification de développement activé hors configuration locale ignorée`)
  }
}

if (issues.length > 0) {
  for (const issue of issues) console.error(`ERREUR: ${issue}`)
  process.exit(1)
}
console.log(`OK: aucun secret, fichier sensible suivi ou fuite détectée dans ${scanSet.size} fichiers analysés.`)
