import { artifactPath } from '../artifact-path.mjs'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const OUT = process.env.P7_OUT ?? artifactPath('phase7')
const ADMIN_BASE = process.env.P7_ADMIN_BASE ?? 'http://127.0.0.1:4325'
const PUBLIC_BASE = process.env.P7_PUBLIC_BASE ?? 'http://127.0.0.1:4324'
const REQUIRE_LOCAL = process.env.P7_REQUIRE_LOCAL === '1'
const D1_ID = 'local-phase1-admin'

const QA_PATTERN = /media-p7-|mf_p7|p7-(?:qa|source|optimized|expired|video)|phase 7 qa/i
const SCAN_DIRS = ['src', 'admin/src', 'db', 'scripts', 'test']
const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.astro', '.mjs', '.js', '.json', '.sql'])
const ALLOWED_SOURCE_FILES = new Set([
  path.join('scripts', 'phase7', 'scenarios.mjs'),
  path.join('scripts', 'phase7', 'audit-fixtures.mjs'),
  path.join('src', 'lib', 'db', 'publication-admin.ts'),
  path.join('test', 'phase7.test.ts'),
])

function walk(dir, files = []) {
  const absolute = path.join(ROOT, dir)
  if (!fs.existsSync(absolute)) return files
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const relative = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(relative, files)
    else if (SCAN_EXTENSIONS.has(path.extname(entry.name))) files.push(relative)
  }
  return files
}

function scanSource() {
  const matches = []
  for (const file of SCAN_DIRS.flatMap((dir) => walk(dir))) {
    if (ALLOWED_SOURCE_FILES.has(file)) continue
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8')
    const found = text.match(QA_PATTERN)
    if (found) matches.push({ file, marker: found[0] })
  }
  return matches
}

async function localApi(route, init) {
  const response = await fetch(`${ADMIN_BASE}/cdn-cgi/local/explorer/api${route}`, init)
  if (!response.ok) throw new Error(`local explorer ${route}: HTTP ${response.status}`)
  return response
}

async function d1Query(sql) {
  const response = await localApi(`/d1/database/${D1_ID}/raw`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sql }),
  })
  const body = await response.json()
  const result = body.result?.[0]?.results
  const columns = result?.columns ?? []
  return (result?.rows ?? []).map((row) =>
    Object.fromEntries(columns.map((column, index) => [column, row[index]])),
  )
}

async function checkLocalState() {
  const report = { checked: false, qaAssets: [], publicPages: [], errors: [] }
  try {
    report.qaAssets = await d1Query(
      `SELECT id, status, public_key, staging_key FROM media_assets
        WHERE id LIKE 'media-p7-%' OR id LIKE '%p7%' OR id LIKE '%-qa' ORDER BY id`,
    )
    report.checked = true
  } catch (error) {
    report.errors.push(`D1: ${String(error)}`)
  }
  try {
    for (const route of ['/', '/menu']) {
      const response = await fetch(`${PUBLIC_BASE}${route}`, { cache: 'no-store' })
      const html = await response.text()
      const marker = html.match(QA_PATTERN)?.[0] ?? null
      report.publicPages.push({ route, status: response.status, qaMarker: marker })
    }
  } catch (error) {
    report.errors.push(`public: ${String(error)}`)
  }
  return report
}

const sourceMatches = scanSource()
const localState = await checkLocalState()
const publicLeak = localState.publicPages.some(
  (page) => page.status === 200 && page.qaMarker !== null,
)
const failures = []
if (sourceMatches.length > 0) failures.push('QA markers found in release-facing source')
if (publicLeak) failures.push('QA marker rendered on a public page')
if (REQUIRE_LOCAL && !localState.checked) failures.push('local D1 state could not be checked')

const report = {
  generatedAt: new Date().toISOString(),
  scope: 'qa-fixture-audit',
  classification: {
    qaFixtures: [
      'media-p7-image-qa',
      'media-p7-video-qa',
      'media-p7-delete-qa',
      'mf_p7image01',
      'mf_p7video01',
      'mf_p7delete01',
      'mf_p7expire1',
    ],
    approvedSeedPrefix: 'media-',
    note: 'QA fixtures are local-only. No approved restaurant media is deleted or modified.',
  },
  sourceMatches,
  localState,
  failures,
  ok: failures.length === 0,
}

fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'fixture-audit.json'), `${JSON.stringify(report, null, 2)}\n`)
console.log(`${report.ok ? 'PASS' : 'FAIL'} QA fixture audit`)
console.log(`source matches: ${sourceMatches.length}`)
console.log(`local QA assets: ${localState.qaAssets.length}`)
console.log(`public QA markers: ${localState.publicPages.filter((page) => page.qaMarker).length}`)
if (failures.length > 0) process.exitCode = 1
