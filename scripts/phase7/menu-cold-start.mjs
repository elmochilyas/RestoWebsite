import { artifactPath } from '../artifact-path.mjs'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const CONFIG = path.join(ROOT, 'astro.config.mjs')
const OUT = artifactPath('phase7/menu-cold-start.json')
const REQUIRED_DEPS = [
  'react',
  'react-dom',
  'react-dom/client',
  'react-dom/server',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'lucide-react',
  'react-icons/md',
  'react-icons/si',
  'motion/react',
]
const PROBE_BASE = process.env.P7_MENU_PROBE_BASE?.trim().replace(/\/+$/, '') ?? ''
const PROBE_COUNT = Number(process.env.P7_MENU_PROBE_COUNT ?? 50)

function checkConfig() {
  const source = fs.readFileSync(CONFIG, 'utf8')
  const missing = REQUIRED_DEPS.filter((dependency) => !source.includes(`'${dependency}'`))
  return {
    file: 'astro.config.mjs',
    required: REQUIRED_DEPS,
    missing,
    ok: missing.length === 0,
  }
}

async function probe() {
  if (!PROBE_BASE) return { run: false, reason: 'P7_MENU_PROBE_BASE not set' }
  const results = []
  const hookError = /Invalid hook call|Cannot read properties of null[^\n]*useContext|lucide-react[^\n]*hook/i
  for (let attempt = 1; attempt <= PROBE_COUNT; attempt += 1) {
    const started = Date.now()
    try {
      const response = await fetch(`${PROBE_BASE}/menu`, { cache: 'no-store' })
      const body = await response.text()
      results.push({
        attempt,
        status: response.status,
        durationMs: Date.now() - started,
        hookError: hookError.test(body),
      })
    } catch (error) {
      results.push({ attempt, status: 0, durationMs: Date.now() - started, error: String(error) })
    }
  }
  return {
    run: true,
    base: PROBE_BASE,
    count: PROBE_COUNT,
    ok: results.every((result) => result.status === 200 && !result.hookError),
    nonOk: results.filter((result) => result.status !== 200 || result.hookError),
    maxDurationMs: Math.max(...results.map((result) => result.durationMs)),
  }
}

const config = checkConfig()
const probes = await probe()
const ok = config.ok && probes.ok !== false
const evidence = {
  generatedAt: new Date().toISOString(),
  purpose: 'Durable regression guard for the dev-only Vite dependency-optimizer React module-identity race on /menu.',
  config,
  probes,
  ok,
}
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, `${JSON.stringify(evidence, null, 2)}\n`)
console.log(JSON.stringify({ ok, config: config.ok, probes: probes.run ? probes.ok : 'skipped' }, null, 2))
if (!ok) process.exitCode = 1
