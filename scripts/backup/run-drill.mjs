/**
 * Runs the full local-only recovery drill:
 *   D1 export -> R2/KV export -> config inventory -> consistency check ->
 *   isolated restore. Results and logs are written under .artifacts/backup/.
 */
import path from 'node:path'
import {
  ROOT,
  DEFAULT_EVIDENCE_DIR,
  DEFAULT_LOG_DIR,
  ensureDir,
  parseArgs,
  writeJson,
  writeText,
  renderReport,
  utcStamp,
} from './lib.mjs'
import { exportD1 } from './export-d1.mjs'
import { exportObjects } from './export-objects.mjs'
import { configInventory } from './config-inventory.mjs'
import { consistencyCheck } from './consistency-check.mjs'
import { restoreDrill } from './restore-drill.mjs'

export async function runDrill(argv = []) {
  const args = parseArgs(argv, ['out', 'log'])
  const stamp = utcStamp()
  const evidenceDir = args.out ?? DEFAULT_EVIDENCE_DIR
  const logFile = args.log ?? path.join(DEFAULT_LOG_DIR, `drill-${stamp}.log`)
  const exportDir = path.join(evidenceDir, 'exports', stamp)
  const drillDir = path.join(evidenceDir, 'drills', `${stamp}-restore`)
  ensureDir(evidenceDir)
  ensureDir(path.dirname(logFile))

  const summary = {
    kind: 'local-backup-recovery-drill',
    generatedAt: new Date().toISOString(),
    scope: 'local-only',
    remoteBackup: false,
    exportDir: path.relative(ROOT, exportDir),
    drillDir: path.relative(ROOT, drillDir),
    log: path.relative(ROOT, logFile),
    stages: [],
    ok: false,
  }
  const stage = (name, status, detail) => summary.stages.push({ name, status, detail })
  const runStage = async (name, fn) => {
    try {
      const result = await fn()
      stage(name, 'completed', result)
      return result
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      stage(name, 'failed', message)
      throw error
    }
  }

  try {
    const d1 = await runStage('d1-export', () => exportD1(['--out', exportDir, '--log', logFile]))
    const objects = await runStage('r2-kv-export', () => exportObjects(['--out', exportDir, '--log', logFile]))
    await runStage('config-inventory', () =>
      Promise.resolve(configInventory(['--out', path.join(exportDir, 'config')])),
    )
    const consistency = await runStage('consistency-check', () =>
      consistencyCheck(['--export', exportDir, '--log', logFile]),
    )
    const restore = await runStage('restore-drill', () =>
      restoreDrill(['--export', exportDir, '--out', drillDir, '--log', logFile]),
    )
    summary.d1 = {
      source: d1.manifest.source,
      sqlFile: d1.manifest.sqlFile,
      sha256: d1.manifest.sha256,
      attempts: d1.manifest.attempts,
    }
    summary.objects = {
      r2ListCommandAvailable: objects.manifest.listCommandAvailable,
      buckets: Object.fromEntries(
        Object.entries(objects.manifest.buckets).map(([binding, bucket]) => [
          binding,
          {
            referencedKeyCount: bucket.referencedKeyCount,
            downloadedCount: bucket.downloadedCount,
            missingCount: bucket.missingCount,
            errorCount: bucket.errors.length,
          },
        ]),
      ),
      kvPointerAvailable: objects.kvManifest.pointerAvailable,
    }
    summary.consistency = consistency.report.status
    summary.restore = { ok: restore.report.ok, method: restore.report.method }
    summary.ok = consistency.report.status !== 'fail' && restore.report.ok
    if (consistency.report.status === 'inconclusive') {
      summary.limitation = 'Consistency check was inconclusive; see consistency.json for unverified evidence'
    }
  } catch (error) {
    summary.error = error instanceof Error ? error.message : String(error)
  }

  const summaryFile = path.join(evidenceDir, `drill-summary-${stamp}.json`)
  writeJson(summaryFile, summary)
  writeText(
    path.join(evidenceDir, `drill-summary-${stamp}.txt`),
    renderReport('Local backup/recovery drill summary', [
      ['result', `ok=${summary.ok}`],
      ['stages', summary.stages.map((entry) => `${entry.status.toUpperCase()} ${entry.name}: ${typeof entry.detail === 'string' ? entry.detail : JSON.stringify(entry.detail)}`)],
      ['export', summary.exportDir],
      ['restore', summary.restore ?? 'not reached'],
      ['consistency', summary.consistency ?? 'not reached'],
      ['limitation', summary.limitation ?? '(none)'],
      ['error', summary.error ?? '(none)'],
    ]),
  )
  return { summary, summaryFile }
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (invokedDirectly) {
  try {
    const result = await runDrill(process.argv.slice(2))
    console.log(JSON.stringify({ ok: result.summary.ok, summaryFile: path.relative(ROOT, result.summaryFile) }, null, 2))
    if (!result.summary.ok) process.exitCode = 1
  } catch (error) {
    console.error(`Recovery drill failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
