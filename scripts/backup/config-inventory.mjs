/**
 * Produces a config inventory with NAMES ONLY: binding names, route field
 * names, env keys and referenced secret names. Values (resource IDs, bucket
 * names, route patterns, var values, .dev.vars contents) are never emitted.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ROOT,
  DEFAULT_EVIDENCE_DIR,
  ensureDir,
  parseArgs,
  readJsonc,
  writeJson,
  writeText,
  utcStamp,
} from './lib.mjs'

const CONFIG_FILES = [
  'wrangler.local.jsonc',
  'wrangler.jsonc',
  'wrangler.deploy.example.jsonc',
  'admin/wrangler.local.jsonc',
  'admin/wrangler.example.jsonc',
]

function inventoryConfig(relativePath) {
  const file = path.join(ROOT, relativePath)
  if (!fs.existsSync(file)) return { file: relativePath, exists: false }
  const raw = fs.readFileSync(file, 'utf8')
  const config = readJsonc(file)
  if (config?.__parseError) {
    return { file: relativePath, exists: true, parseError: config.__parseError }
  }
  const names = (items) =>
    Array.isArray(items)
      ? items
          .map((item) => (item && typeof item === 'object' ? item.binding : null))
          .filter((name) => typeof name === 'string')
      : []
  const routes = Array.isArray(config.routes)
    ? config.routes.map((route) =>
        route && typeof route === 'object'
          ? { fields: Object.keys(route).sort() }
          : { fields: ['<string route>'] },
      )
    : []
  const secretNames = [...raw.matchAll(/wrangler secret put\s+([A-Za-z0-9_]+)/g)].map((match) => match[1])
  return {
    file: relativePath,
    exists: true,
    topLevelKeys: Object.keys(config).sort(),
    bindings: {
      kv: names(config.kv_namespaces),
      r2: names(config.r2_buckets),
      d1: names(config.d1_databases),
      services: names(config.services),
      assets:
        config.assets && typeof config.assets === 'object' && typeof config.assets.binding === 'string'
          ? [config.assets.binding]
          : [],
    },
    routes: { count: routes.length, entries: routes },
    envKeys: Object.keys(config.vars ?? {}).sort(),
    referencedSecretNames: [...new Set(secretNames)].sort(),
  }
}

function inventoryDevVarsExample() {
  const relativePath = '.dev.vars.example'
  const file = path.join(ROOT, relativePath)
  if (!fs.existsSync(file)) return { file: relativePath, exists: false }
  const keys = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/))
    .filter(Boolean)
    .map((match) => match[1])
  return { file: relativePath, exists: true, envKeys: [...new Set(keys)].sort() }
}

export function configInventory(argv = []) {
  const args = parseArgs(argv, ['out', 'log'])
  const stamp = utcStamp()
  const outDir = args.out ?? path.join(DEFAULT_EVIDENCE_DIR, `config-inventory-${stamp}`)
  ensureDir(outDir)

  const inventory = {
    kind: 'local-config-inventory',
    generatedAt: new Date().toISOString(),
    scope: 'local-only',
    redaction: 'names only: no secret values, resource IDs, bucket names, route patterns, or .dev.vars contents',
    devVarsRead: false,
    files: CONFIG_FILES.map(inventoryConfig),
    devVarsExample: inventoryDevVarsExample(),
  }
  writeJson(path.join(outDir, 'config-inventory.json'), inventory)

  const lines = [
    '# Local configuration inventory (names only)',
    '',
    `Generated: ${inventory.generatedAt}`,
    '',
    'No values are recorded. `.dev.vars` is never read; only the committed',
    '`.dev.vars.example` key names are listed.',
    '',
  ]
  for (const file of inventory.files) {
    lines.push(`## ${file.file}`, '')
    if (!file.exists) {
      lines.push('Missing.', '')
      continue
    }
    if (file.parseError) {
      lines.push(`Parse error: ${file.parseError}`, '')
      continue
    }
    lines.push(`- binding keys: KV ${file.bindings.kv.join(', ') || '(none)'}; R2 ${file.bindings.r2.join(', ') || '(none)'}; D1 ${file.bindings.d1.join(', ') || '(none)'}; services ${file.bindings.services.join(', ') || '(none)'}; assets ${file.bindings.assets.join(', ') || '(none)'}`)
    lines.push(`- routes: ${file.routes.count} (field names only: ${file.routes.entries.map((entry) => entry.fields.join('+')).join('; ') || 'none'})`)
    lines.push(`- env keys: ${file.envKeys.join(', ') || '(none)'}`)
    lines.push(`- referenced secret names: ${file.referencedSecretNames.join(', ') || '(none)'}`, '')
  }
  lines.push('## .dev.vars.example', '')
  lines.push(`- env keys: ${inventory.devVarsExample.envKeys?.join(', ') || '(none)'}`, '')
  writeText(path.join(outDir, 'config-inventory.md'), lines.join('\n'))
  return { outDir, inventory }
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (invokedDirectly) {
  try {
    const result = configInventory(process.argv.slice(2))
    console.log(JSON.stringify({ ok: true, outDir: result.outDir }, null, 2))
  } catch (error) {
    console.error(`Config inventory failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
