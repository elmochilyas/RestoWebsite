/**
 * Isolated local restore drill. Imports an exported SQL dump into a SEPARATE
 * local state path (and a different D1 database name), never into the project's
 * .wrangler/state. Row counts, table digests and the publication pointer are
 * compared against the export.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ROOT,
  LOCAL_DB_NAME,
  DEFAULT_DRILL_ROOT,
  DEFAULT_LOG_DIR,
  DEFAULT_STATE_DIR,
  ensureDir,
  parseArgs,
  runWrangler,
  openSqlite,
  loadSqlIntoMemory,
  findRestoredD1File,
  tableNames,
  tableRowCount,
  canonicalDataDigest,
  readJson,
  writeJson,
  writeText,
  renderReport,
  latestExport,
  utcStamp,
} from './lib.mjs'

const RESTORE_DB_NAME = 'peri_peri_restore_drill'

function assertIsolated(stateDir) {
  const relativeToDefault = path.relative(DEFAULT_STATE_DIR, stateDir)
  const insideDefault =
    relativeToDefault !== '' &&
    !relativeToDefault.startsWith('..') &&
    !path.isAbsolute(relativeToDefault)
  if (stateDir === DEFAULT_STATE_DIR || relativeToDefault === '' || insideDefault) {
    throw new Error(`Refusing to restore into the default local state: ${stateDir}`)
  }
}

export async function restoreDrill(argv = []) {
  const args = parseArgs(argv, ['export', 'out', 'log'])
  const stamp = utcStamp()
  const exportDir = args.export ?? latestExport()
  if (!exportDir || !fs.existsSync(exportDir)) {
    throw new Error('No export directory found. Run export-d1.mjs first, or pass --export.')
  }
  const drillDir = args.out ?? path.join(DEFAULT_DRILL_ROOT, `${stamp}-${RESTORE_DB_NAME}`)
  const logFile = args.log ?? path.join(DEFAULT_LOG_DIR, `restore-drill-${stamp}.log`)
  ensureDir(drillDir)
  const stateDir = path.join(drillDir, 'state')
  const configDir = path.join(drillDir, 'config')
  ensureDir(stateDir)
  ensureDir(configDir)
  assertIsolated(stateDir)

  const exportManifestFile = path.join(exportDir, 'd1-export.json')
  const exportManifest = fs.existsSync(exportManifestFile) ? readJson(exportManifestFile) : null
  const sqlRelative = exportManifest?.sqlFile ?? path.join('d1', `${LOCAL_DB_NAME}.sql`)
  const sqlFile = path.join(exportDir, sqlRelative)
  if (!fs.existsSync(sqlFile)) throw new Error(`Export SQL not found: ${sqlFile}`)

  const configFile = path.join(configDir, 'wrangler.restore.json')
  writeJson(configFile, {
    name: 'periperigrill-restore-drill',
    compatibility_date: '2026-11-20',
    compatibility_flags: ['nodejs_compat'],
    d1_databases: [
      {
        binding: 'DB',
        database_name: RESTORE_DB_NAME,
        database_id: `restore-drill-${stamp}`,
        migrations_dir: path.join(ROOT, 'db', 'migrations'),
      },
    ],
  })

  const { DatabaseSync, error: sqliteError } = await openSqlite()
  if (!DatabaseSync) throw new Error(`node:sqlite is required for restore verification: ${sqliteError}`)

  const attempts = []
  let method = null
  let restoredFile = null

  const wrangler = runWrangler(
    [
      'd1',
      'execute',
      RESTORE_DB_NAME,
      '--local',
      '--persist-to',
      stateDir,
      '--config',
      configFile,
      '--file',
      sqlFile,
      '--yes',
    ],
    logFile,
  )
  attempts.push({ command: wrangler.command, status: wrangler.status, ok: wrangler.ok })
  if (wrangler.ok) {
    restoredFile = findRestoredD1File(stateDir, DatabaseSync)
    if (restoredFile) method = 'wrangler d1 execute --local --persist-to <isolated state>'
    else {
      attempts.push({ error: 'Wrangler reported success but no restored SQLite file was found in the isolated state directory' })
    }
  }

  if (!restoredFile) {
    restoredFile = path.join(drillDir, 'restored.sqlite')
    if (fs.existsSync(restoredFile)) fs.rmSync(restoredFile, { force: true })
    const db = new DatabaseSync(restoredFile)
    try {
      db.exec(fs.readFileSync(sqlFile, 'utf8'))
      method = 'node:sqlite into an isolated file (wrangler import unavailable)'
      attempts.push({ command: `node:sqlite import -> ${path.relative(ROOT, restoredFile)}`, ok: true })
    } finally {
      db.close()
    }
  }

  let sourceDb = null
  let restoredDb = null
  const checks = []
  const report = {
    kind: 'local-restore-drill',
    generatedAt: new Date().toISOString(),
    scope: 'local-only',
    remoteBackup: false,
    exportDir: path.relative(ROOT, exportDir),
    drillDir: path.relative(ROOT, drillDir),
    sourceSql: path.relative(ROOT, sqlFile),
    isolatedStateDir: path.relative(ROOT, stateDir),
    defaultStateUntouched: true,
    restoreDatabaseName: RESTORE_DB_NAME,
    method,
    attempts,
    restoredFile: path.relative(ROOT, restoredFile),
    log: path.relative(ROOT, logFile),
    checks,
    ok: false,
  }

  try {
    sourceDb = loadSqlIntoMemory(fs.readFileSync(sqlFile, 'utf8'), DatabaseSync)
    restoredDb = new DatabaseSync(restoredFile, { readOnly: true })

    const sourceTables = tableNames(sourceDb)
    const restoredTables = tableNames(restoredDb)
    const tableSetMatch = JSON.stringify(sourceTables) === JSON.stringify(restoredTables)
    checks.push({
      name: 'table-set',
      status: tableSetMatch ? 'pass' : 'fail',
      detail: `source=${sourceTables.length} restored=${restoredTables.length}`,
    })

    const sourceCounts = Object.fromEntries(sourceTables.map((table) => [table, tableRowCount(sourceDb, table)]))
    const restoredCounts = Object.fromEntries(restoredTables.map((table) => [table, tableRowCount(restoredDb, table)]))
    const countMismatches = sourceTables
      .filter((table) => sourceCounts[table] !== restoredCounts[table])
      .map((table) => `${table}: ${sourceCounts[table]} != ${restoredCounts[table]}`)
    checks.push({
      name: 'row-counts',
      status: countMismatches.length ? 'fail' : 'pass',
      detail: countMismatches.length ? countMismatches.join('; ') : `${sourceTables.length} table(s) match`,
    })
    report.sourceCounts = sourceCounts
    report.restoredCounts = restoredCounts

    const sourceDigest = canonicalDataDigest(sourceDb)
    const restoredDigest = canonicalDataDigest(restoredDb)
    checks.push({
      name: 'canonical-data-digest',
      status: sourceDigest === restoredDigest ? 'pass' : 'fail',
      detail: `source=${sourceDigest} restored=${restoredDigest}`,
    })
    report.sourceDigest = sourceDigest
    report.restoredDigest = restoredDigest

    const pointerSql = `SELECT version, snapshot_key, checksum_sha256, publication_state
                          FROM publication_state WHERE id = 'current' LIMIT 1`
    const sourcePointer = sourceTables.includes('publication_state') ? sourceDb.prepare(pointerSql).get() : null
    const restoredPointer = restoredTables.includes('publication_state') ? restoredDb.prepare(pointerSql).get() : null
    const pointerMatch = JSON.stringify(sourcePointer) === JSON.stringify(restoredPointer)
    checks.push({
      name: 'publication-pointer',
      status: pointerMatch ? 'pass' : 'fail',
      detail: pointerMatch ? JSON.stringify(restoredPointer) : `source=${JSON.stringify(sourcePointer)} restored=${JSON.stringify(restoredPointer)}`,
    })

    report.expectedExportDigest = exportManifest?.canonicalDataDigest ?? null
    if (report.expectedExportDigest) {
      checks.push({
        name: 'export-manifest-digest',
        status: report.expectedExportDigest === sourceDigest ? 'pass' : 'fail',
        detail: `manifest=${report.expectedExportDigest} source=${sourceDigest}`,
      })
    }

    report.ok = checks.every((check) => check.status === 'pass')
  } finally {
    sourceDb?.close()
    restoredDb?.close()
  }

  writeJson(path.join(drillDir, 'restore-report.json'), report)
  writeText(
    path.join(drillDir, 'restore-report.txt'),
    renderReport('Isolated local restore drill', [
      ['result', `ok=${report.ok}`],
      ['isolation', `state=${report.isolatedStateDir}; default .wrangler/state untouched`],
      ['method', method ?? 'unknown'],
      ['source', report.sourceSql],
      ['checks', checks.map((check) => `${check.status.toUpperCase()} ${check.name}: ${check.detail}`)],
      ['attempts', attempts.map((attempt) => JSON.stringify(attempt))],
    ]),
  )
  return { drillDir, report }
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (invokedDirectly) {
  try {
    const result = await restoreDrill(process.argv.slice(2))
    console.log(JSON.stringify({ ok: result.report.ok, drillDir: result.drillDir, method: result.report.method }, null, 2))
    if (!result.report.ok) process.exitCode = 1
  } catch (error) {
    console.error(`Restore drill failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
