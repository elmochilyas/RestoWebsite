/**
 * Export the authoritative local D1 database to a timestamped directory.
 *
 * Primary path: `wrangler d1 export <name> --local --config wrangler.local.jsonc`
 * Fallback path: read-only node:sqlite dump of the existing local D1 file.
 * Both paths are local-only. Neither contacts a remote D1 database.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ROOT,
  LOCAL_CONFIG,
  LOCAL_DB_NAME,
  DEFAULT_EXPORT_ROOT,
  DEFAULT_LOG_DIR,
  ensureDir,
  parseArgs,
  runWrangler,
  openSqlite,
  findLocalD1File,
  dumpSqliteToSql,
  loadSqlIntoMemory,
  tableNames,
  tableRowCount,
  canonicalDataDigest,
  sha256File,
  writeJson,
  writeText,
  utcStamp,
} from './lib.mjs'

export async function exportD1(argv = []) {
  const args = parseArgs(argv, ['out', 'log'])
  const stamp = utcStamp()
  const outDir = args.out ?? path.join(DEFAULT_EXPORT_ROOT, stamp)
  const logFile = args.log ?? path.join(DEFAULT_LOG_DIR, `export-d1-${stamp}.log`)
  ensureDir(outDir)
  ensureDir(path.dirname(logFile))

  const d1Dir = path.join(outDir, 'd1')
  ensureDir(d1Dir)
  const sqlFile = path.join(d1Dir, `${LOCAL_DB_NAME}.sql`)
  const { DatabaseSync, error: sqliteError } = await openSqlite()

  const attempts = []
  let source = null
  let sqlExists = false

  const wrangler = runWrangler(
    [
      'd1',
      'export',
      LOCAL_DB_NAME,
      '--local',
      '--config',
      LOCAL_CONFIG,
      '--output',
      sqlFile,
      '--skip-confirmation',
    ],
    logFile,
  )
  attempts.push({ command: wrangler.command, status: wrangler.status, ok: wrangler.ok })
  sqlExists = fs.existsSync(sqlFile) && fs.statSync(sqlFile).size > 0
  if (wrangler.ok && sqlExists) {
    source = 'wrangler d1 export --local'
  } else {
    if (!DatabaseSync) {
      writeText(
        logFile,
        `BLOCKED: wrangler d1 export failed and node:sqlite is unavailable: ${sqliteError}\n`,
      )
      throw new Error(`D1 export unavailable: ${wrangler.stderr.trim() || sqliteError}`)
    }
    const localFile = findLocalD1File(undefined, DatabaseSync)
    if (!localFile) {
      throw new Error(
        `wrangler d1 export failed and no local D1 SQLite file with the expected schema was found. ` +
          `wrangler error: ${wrangler.stderr.trim().slice(0, 600)}`,
      )
    }
    attempts.push({ command: `node:sqlite dump ${localFile}`, ok: true, status: 0 })
    dumpSqliteToSql(localFile, sqlFile, DatabaseSync)
    sqlExists = fs.existsSync(sqlFile) && fs.statSync(sqlFile).size > 0
    if (!sqlExists) throw new Error('node:sqlite fallback produced an empty export')
    source = 'node:sqlite read-only fallback (wrangler d1 export unavailable)'
  }

  const manifest = {
    kind: 'local-d1-export',
    generatedAt: new Date().toISOString(),
    scope: 'local-only',
    remoteBackup: false,
    databaseName: LOCAL_DB_NAME,
    config: path.relative(ROOT, LOCAL_CONFIG),
    source,
    attempts,
    sqlFile: path.relative(outDir, sqlFile),
    sha256: sha256File(sqlFile),
    byteSize: fs.statSync(sqlFile).size,
    rowCounts: null,
    canonicalDataDigest: null,
    publicationState: null,
    log: path.relative(ROOT, logFile),
  }

  if (DatabaseSync) {
    let db = null
    try {
      db = loadSqlIntoMemory(fs.readFileSync(sqlFile, 'utf8'), DatabaseSync)
      manifest.rowCounts = Object.fromEntries(tableNames(db).map((table) => [table, tableRowCount(db, table)]))
      manifest.canonicalDataDigest = canonicalDataDigest(db)
      const hasPublicationState = tableNames(db).includes('publication_state')
      if (hasPublicationState) {
        const row = db
          .prepare(`SELECT version, snapshot_key, checksum_sha256, publication_state, published_at, version_lock
                      FROM publication_state WHERE id = 'current' LIMIT 1`)
          .get()
        manifest.publicationState = row ? { ...row } : null
      }
    } catch (error) {
      manifest.verificationError = error instanceof Error ? error.message : String(error)
    } finally {
      db?.close()
    }
  } else {
    manifest.verificationError = `node:sqlite unavailable: ${sqliteError}`
  }

  writeJson(path.join(outDir, 'd1-export.json'), manifest)
  const summary = [
    `D1 export: ${path.relative(ROOT, sqlFile)}`,
    `source: ${source}`,
    `sha256: ${manifest.sha256}`,
    `bytes: ${manifest.byteSize}`,
    `tables: ${manifest.rowCounts ? Object.keys(manifest.rowCounts).length : 'unavailable'}`,
    `log: ${path.relative(ROOT, logFile)}`,
  ]
  writeText(path.join(outDir, 'd1-export.txt'), summary.join('\n'))
  return { outDir, manifest, logFile }
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (invokedDirectly) {
  try {
    const result = await exportD1(process.argv.slice(2))
    console.log(JSON.stringify({ ok: true, exportDir: result.outDir, sha256: result.manifest.sha256 }, null, 2))
  } catch (error) {
    console.error(`D1 export failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
