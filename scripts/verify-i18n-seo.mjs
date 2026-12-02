import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import ts from 'typescript'
import { parse as parseYaml } from 'yaml'

const root = process.cwd()
const errors = []

function assert(condition, message) {
  if (!condition) errors.push(message)
}

function collectLocaleKeys(source, locale) {
  const locales = ['fr', 'en', 'ar']
  const startPattern = new RegExp(`^\\s{2}${locale}:\\s*\\{`, 'm')
  const start = source.search(startPattern)
  if (start < 0) return new Set()
  const later = locales
    .map((code) => ({ code, index: source.indexOf(`\n  ${code}: {`, start + 1) }))
    .filter((entry) => entry.index >= 0)
    .sort((a, b) => a.index - b.index)[0]
  const block = source.slice(start, later?.index ?? source.length)
  const keys = new Set()
  for (const line of block.split(/\r?\n/)) {
    const match = line.match(/^\s{4,}([A-Za-z_][A-Za-z0-9_]*):/)
    if (match) keys.add(match[1])
  }
  return keys
}

function parseTs(relative, source) {
  return ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
}

function readRuntimeTable(relative, source, variableName) {
  const sf = parseTs(relative, source)
  let table = null
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === variableName &&
      node.initializer
    ) {
      const initializer = ts.isAsExpression(node.initializer) ? node.initializer.expression : node.initializer
      if (!ts.isObjectLiteralExpression(initializer)) return
      table = new Map()
      for (const property of initializer.properties) {
        if (
          ts.isPropertyAssignment(property) &&
          ts.isStringLiteralLike(property.name) &&
          ts.isStringLiteralLike(property.initializer)
        ) {
          table.set(property.name.text, property.initializer.text)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return table
}

function isEqualityOperator(kind) {
  return [
    ts.SyntaxKind.EqualsEqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ts.SyntaxKind.EqualsEqualsToken,
    ts.SyntaxKind.ExclamationEqualsToken,
  ].includes(kind)
}

function isNonUiLiteral(node) {
  const parent = node.parent
  if (!parent) return true
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true
  if (ts.isCaseClause(parent) && parent.expression === node) return true
  if (
    ts.isPropertyAssignment(parent) &&
    (parent.name === node ||
      (parent.initializer === node &&
        ts.isIdentifier(parent.name) &&
        ['nameKey', 'sourceKey'].includes(parent.name.text)))
  ) return true
  if (ts.isEnumMember(parent) && parent.name === node) return true
  if (ts.isLiteralTypeNode(parent)) return true
  if (ts.isArrayLiteralExpression(parent)) {
    const declaration = parent.parent
    if (ts.isVariableDeclaration(declaration) && ts.isIdentifier(declaration.name) && declaration.name.text === 'DAY_LABELS') return true
  }
  if (
    ts.isBinaryExpression(parent) &&
    isEqualityOperator(parent.operatorToken.kind) &&
    (parent.left === node || parent.right === node)
  ) return true
  return false
}

// 1. Verify Arabic font package is installed and referenced only conditionally
const layout = await readFile(path.join(root, 'src/layouts/Layout.astro'), 'utf8')
assert(layout.includes('<html lang={locale} dir={dir}'), 'Layout.astro must set lang={locale} and dir={dir}')
assert(layout.includes("locale === 'ar'"), 'Layout.astro must load Arabic font only when locale === ar')

const adminLayout = await readFile(path.join(root, 'admin/src/layouts/AdminLayout.astro'), 'utf8')
assert(adminLayout.includes('<html lang={uiLocale} dir={dict.dir}'), 'AdminLayout.astro must set lang={uiLocale} and dir={dict.dir}')

// 2. Verify SEO canonical, hreflang, and sitemap contracts
const baseHead = await readFile(path.join(root, 'src/components/seo/BaseHead.astro'), 'utf8')
assert(baseHead.includes('<link rel="canonical"'), 'BaseHead.astro must emit canonical link')
assert(baseHead.includes('rel="alternate" hreflang='), 'BaseHead.astro must emit hreflang alternate links')
assert(baseHead.includes('og:locale:alternate'), 'BaseHead.astro must emit og:locale:alternate')

const sitemap = await readFile(path.join(root, 'src/pages/sitemap.xml.ts'), 'utf8')
assert(sitemap.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"'), 'sitemap.xml.ts must declare xhtml namespace')
assert(sitemap.includes('xhtml:link rel="alternate"'), 'sitemap.xml.ts must emit xhtml:link alternates')

// 3. Verify 0009 migration seeds EN/AR as unreviewed ('machine')
const migration0009 = await readFile(path.join(root, 'db/migrations/0009_multilingual_content_seed.sql'), 'utf8')
assert(migration0009.includes("'machine'"), '0009 migration must seed EN/AR translations as machine')
assert(
  !/VALUES\s*\([^)]*'(?:en|ar)'[^)]*'(?:reviewed|verified)'/i.test(migration0009),
  '0009 migration must never seed EN/AR translations as reviewed or verified',
)

// 4. Verify dictionary structural parity for both UI surfaces.
for (const [label, relative] of [
  ['public', 'src/lib/i18n/dictionaries.ts'],
  ['admin', 'admin/src/lib/i18n/dictionaries.ts'],
]) {
  const source = await readFile(path.join(root, relative), 'utf8')
  const fr = collectLocaleKeys(source, 'fr')
  const en = collectLocaleKeys(source, 'en')
  const ar = collectLocaleKeys(source, 'ar')
  assert(fr.size > 0, `${label} dictionary must expose FR keys`)
  for (const missing of [...fr].filter((key) => !en.has(key))) {
    assert(false, `${label} dictionary missing EN key: ${missing}`)
  }
  for (const missing of [...fr].filter((key) => !ar.has(key))) {
    assert(false, `${label} dictionary missing AR key: ${missing}`)
  }
}

// 5. Verify the guarded runtime translation table for admin client literals.
const runtimeRelative = 'admin/src/lib/i18n/ui-strings.ts'
const runtimeSource = await readFile(path.join(root, runtimeRelative), 'utf8')
const frRuntime = readRuntimeTable(runtimeRelative, runtimeSource, 'FR_UI_STRINGS')
const enRuntime = readRuntimeTable(runtimeRelative, runtimeSource, 'EN_UI_STRINGS')
const arRuntime = readRuntimeTable(runtimeRelative, runtimeSource, 'AR_UI_STRINGS')
assert(frRuntime && frRuntime.size > 300, 'admin runtime table must expose all FR literals')
if (frRuntime) {
  for (const [label, table] of [['EN', enRuntime], ['AR', arRuntime]]) {
    assert(table && table.size === frRuntime.size, `admin runtime ${label} table must match FR key count`)
    if (!table) continue
    for (const [key] of frRuntime) {
      assert(table.has(key), `admin runtime ${label} missing literal: ${key}`)
      assert(String(table.get(key) ?? '').trim().length > 0, `admin runtime ${label} literal is empty: ${key}`)
    }
  }
}

const hardcodedTargets = [
  'admin/src/scripts/menu.ts',
  'admin/src/scripts/content.ts',
  'admin/src/scripts/restaurant.ts',
  'admin/src/scripts/media.ts',
  'admin/src/scripts/media-picker.ts',
  'admin/src/lib/media-processing.ts',
  'admin/src/lib/capabilities.ts',
  'admin/src/lib/api-client.ts',
  'admin/src/scripts/preview.ts',
  'admin/src/scripts/workspace.ts',
  'admin/src/scripts/history.ts',
  'admin/src/scripts/overview.ts',
  'admin/src/scripts/publication.ts',
  'admin/src/scripts/seo.ts',
  'admin/src/scripts/settings.ts',
  'admin/src/lib/dom.ts',
  'admin/src/lib/navigation.ts',
]
for (const relative of hardcodedTargets) {
  const source = await readFile(path.join(root, relative), 'utf8')
  const sf = parseTs(relative, source)
  const visit = (node) => {
    if (ts.isStringLiteralLike(node) && frRuntime?.has(node.text) && !isNonUiLiteral(node)) {
      const parent = node.parent
      const wrapped =
        parent &&
        ts.isCallExpression(parent) &&
        ts.isIdentifier(parent.expression) &&
        parent.expression.text === 'trAdmin'
      assert(wrapped, `hardcoded admin literal in ${relative}: ${node.text}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}

const gallerySource = await readFile(path.join(root, 'src/lib/gallery.ts'), 'utf8')
assert(!/['"`]Vidéo(?: de la galerie)?['"`]/.test(gallerySource), 'gallery.ts must not hardcode French video labels')
assert(!/['"`]Français['"`]/.test(gallerySource), 'gallery.ts must not hardcode French caption language')
const publicDictSource = await readFile(path.join(root, 'src/lib/i18n/dictionaries.ts'), 'utf8')
assert(
  (publicDictSource.match(/captionLanguageLabel:/g) ?? []).length === 3,
  'public dictionaries must expose captionLanguageLabel in FR/EN/AR',
)

// 6. Verify CD workflow safety guards
const cd = await readFile(path.join(root, '.github/workflows/cd.yml'), 'utf8')
assert(!/^\s*push\s*:/m.test(cd), 'cd.yml must not trigger on push')
assert(!/^\s*pull_request\s*:/m.test(cd), 'cd.yml must not trigger on pull_request')
assert(cd.includes('workflow_dispatch:'), 'cd.yml must be manual workflow_dispatch only')
assert(cd.includes("ENABLE_REMOTE_DEPLOY == 'true'"), 'cd.yml must require ENABLE_REMOTE_DEPLOY == true')
assert(cd.includes('DEPLOY-STAGING'), 'cd.yml must require an explicit staging confirmation string')
assert(cd.includes('DEPLOY-PRODUCTION'), 'cd.yml must require an explicit production confirmation string')
assert(cd.includes('environment: staging') && cd.includes('environment: production'), 'cd.yml must isolate staging and production environments')
// Deployment commands are allowed only inside the guarded manual release graph.
// The old placeholder workflow had no executable deploy steps at all.
const releaseWorkflow = parseYaml(cd)
assert(Object.keys(releaseWorkflow.on).length === 1 && 'workflow_dispatch' in releaseWorkflow.on, 'cd.yml must have no automatic trigger')
assert(releaseWorkflow.jobs.preflight.if.includes("vars.ENABLE_REMOTE_DEPLOY == 'true'"), 'preflight must be gated before checkout')
for (const [name, job] of Object.entries(releaseWorkflow.jobs)) {
  const hasRemoteMutation = job.steps?.some((step) => /wrangler (?:deploy(?! --dry-run)|rollback|d1 migrations apply)/.test(step.run ?? ''))
  if (!hasRemoteMutation) continue
  const needs = Array.isArray(job.needs) ? job.needs : [job.needs]
  assert(needs.includes('preflight'), `${name} must depend on the guarded preflight`)
  assert(Boolean(job.environment), `${name} must select a GitHub Environment`)
  assert(typeof job.if === 'string' && !job.if.includes('always()'), `${name} must not bypass failed dependencies`)
}

if (errors.length > 0) {
  for (const err of errors) console.error(`ERREUR i18n/SEO/CD: ${err}`)
  process.exit(1)
}
console.log('OK: i18n, RTL, SEO/hreflang, lifecycle, and CD workflow safeguards verified.')
