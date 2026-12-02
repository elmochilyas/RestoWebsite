/**
 * Export local R2 object manifests/bytes and the local KV publication pointer.
 *
 * Wrangler `r2 object list` is attempted first. If that subcommand is missing
 * in the installed Wrangler version, the script falls back to downloading the
 * exact keys referenced by the exported D1 data with `r2 object get --local`.
 * Missing/unsupported commands and failed downloads are recorded verbatim;
 * no object existence or checksum is ever invented.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ROOT,
  LOCAL_CONFIG,
  LOCAL_DB_NAME,
  DEFAULT_EXPORT_ROOT,
  DEFAULT_LOG_DIR,
  R2_BINDINGS,
  localBindings,
  ensureDir,
  parseArgs,
  runWrangler,
  openSqlite,
  loadSqlIntoMemory,
  sha256File,
  writeJson,
  writeText,
  utcStamp,
} from './lib.mjs'

const MAX_DOWNLOADS_PER_BUCKET = 250

function safeFileName(key, index) {
  const cleaned = String(key).replace(/[^a-zA-Z0-9._-]+/g, '__').slice(-160)
  return `${String(index).padStart(4, '0')}-${cleaned}`
}

function parseListOutput(stdout) {
  const trimmed = stdout.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed)
    const items = Array.isArray(parsed) ? parsed : parsed.objects ?? parsed.keys ?? []
    return items
      .map((item) => (typeof item === 'string' ? item : item?.key ?? item?.name ?? null))
      .filter((key) => typeof key === 'string' && key.length > 0)
  } catch {
    return trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !/^(total|objects|key|count)/i.test(line) && !line.startsWith('—'))
  }
}

function candidateKeys(db) {
  const result = { snapshots: [], publicMedia: [], stagingMedia: [] }
  if (!db) return result
  const names = new Set(
    db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((row) => String(row.name)),
  )
  if (names.has('publication_versions')) {
    result.snapshots.push(
      ...db
        .prepare(`SELECT snapshot_key AS "key", checksum_sha256 AS sha256 FROM publication_versions
                   WHERE snapshot_key <> '' AND snapshot_key NOT LIKE 'legacy:%' ORDER BY version DESC`)
        .all(),
    )
  }
  if (names.has('publication_state')) {
    result.snapshots.push(
      ...db
        .prepare(`SELECT snapshot_key AS "key", checksum_sha256 AS sha256 FROM publication_state
                   WHERE id = 'current' AND snapshot_key <> '' AND snapshot_key NOT LIKE 'legacy:%'`)
        .all(),
    )
  }
  if (names.has('media_asset_files')) {
    result.publicMedia.push(
      ...db
        .prepare(`SELECT DISTINCT public_key AS "key", sha256, byte_size AS size FROM media_asset_files
                   WHERE public_key LIKE 'public/%' ORDER BY public_key`)
        .all(),
    )
    result.stagingMedia.push(
      ...db
        .prepare(`SELECT DISTINCT staging_key AS "key", sha256, byte_size AS size FROM media_asset_files
                   WHERE staging_key LIKE 'staging/%' ORDER BY staging_key`)
        .all(),
    )
  }
  const unique = (rows) => {
    const seen = new Set()
    return rows.filter((row) => {
      if (!row?.key || seen.has(row.key)) return false
      seen.add(row.key)
      return true
    })
  }
  return {
    snapshots: unique(result.snapshots),
    publicMedia: unique(result.publicMedia),
    stagingMedia: unique(result.stagingMedia),
  }
}

export async function exportObjects(argv = []) {
  const args = parseArgs(argv, ['out', 'log', 'max'], ['out', 'log'])
  const stamp = utcStamp()
  const outDir = args.out ?? path.join(DEFAULT_EXPORT_ROOT, stamp)
  const logFile = args.log ?? path.join(DEFAULT_LOG_DIR, `export-objects-${stamp}.log`)
  const maxDownloads = args.max ? Number(args.max) : MAX_DOWNLOADS_PER_BUCKET
  ensureDir(outDir)

  const sqlFile = path.join(outDir, 'd1', `${LOCAL_DB_NAME}.sql`)
  const { DatabaseSync, error: sqliteError } = await openSqlite()
  let db = null
  if (DatabaseSync && fs.existsSync(sqlFile)) {
    try {
      db = loadSqlIntoMemory(fs.readFileSync(sqlFile, 'utf8'), DatabaseSync)
    } catch (error) {
      writeText(logFile, `WARN: could not read exported D1 SQL for key discovery: ${error}\n`)
    }
  }
  const keys = candidateKeys(db)

  const { buckets } = localBindings()
  const manifest = {
    kind: 'local-r2-export',
    generatedAt: new Date().toISOString(),
    scope: 'local-only',
    remoteBackup: false,
    listCommandAvailable: null,
    listAttempts: [],
    buckets: {},
    note:
      'Wrangler r2 object list may not exist in the installed version. Downloads are still attempted ' +
      'for every key referenced by the exported D1 rows; failures are recorded, never skipped silently.',
  }

  for (const binding of R2_BINDINGS) {
    const bucketName = buckets.get(binding)
    if (!bucketName) {
      manifest.listAttempts.push({ binding, error: 'Binding not present in wrangler.local.jsonc' })
      continue
    }
    const list = runWrangler(
      ['r2', 'object', 'list', bucketName, '--local', '--config', LOCAL_CONFIG],
      logFile,
    )
    const listedKeys = list.ok ? parseListOutput(list.stdout) : []
    manifest.listCommandAvailable = manifest.listCommandAvailable === false ? false : list.ok
    manifest.listAttempts.push({
      binding,
      command: list.command,
      status: list.status,
      ok: list.ok,
      listedKeyCount: listedKeys.length,
      stderr: list.ok ? undefined : list.stderr.trim().slice(0, 800),
    })

    const bucketDir = path.join(outDir, 'r2', binding)
    ensureDir(bucketDir)
    const byBinding = {
      listOk: list.ok,
      listedKeys,
      objects: [],
      errors: [],
      referencedKeyCount: 0,
      downloadedCount: 0,
      missingCount: 0,
    }

    const referenced =
      binding === 'CONTENT_SNAPSHOTS'
        ? keys.snapshots
        : binding === 'MEDIA_PUBLIC'
          ? keys.publicMedia
          : keys.stagingMedia

    const targets = [...referenced]
    if (list.ok) {
      for (const key of listedKeys) {
        if (!targets.some((entry) => entry.key === key)) targets.push({ key })
      }
    }
    byBinding.referencedKeyCount = targets.length

    for (const [index, entry] of targets.slice(0, maxDownloads).entries()) {
      const key = entry.key
      const destination = path.join(bucketDir, safeFileName(key, index))
      const get = runWrangler(
        [
          'r2',
          'object',
          'get',
          `${bucketName}/${key}`,
          '--local',
          '--config',
          LOCAL_CONFIG,
          '--file',
          destination,
        ],
        logFile,
      )
      if (get.ok && fs.existsSync(destination)) {
        byBinding.objects.push({
          key,
          localFile: path.relative(outDir, destination),
          byteSize: fs.statSync(destination).size,
          sha256: sha256File(destination),
          expectedSha256: entry.sha256 ?? null,
          expectedByteSize: entry.size ?? null,
          source: 'wrangler r2 object get --local',
        })
        byBinding.downloadedCount += 1
      } else {
        const stderr = get.stderr.trim().slice(0, 800)
        const missing = /404|not found|does not exist|no such object/i.test(stderr)
        byBinding.errors.push({
          key,
          command: get.command,
          status: get.status,
          missing,
          stderr: stderr || get.error || 'no output',
        })
        if (missing) byBinding.missingCount += 1
      }
    }
    if (targets.length > maxDownloads) {
      byBinding.errors.push({ key: null, error: `Download limit ${maxDownloads} reached; ${targets.length - maxDownloads} keys omitted` })
    }
    manifest.buckets[binding] = byBinding
  }
  db?.close()

  const kvLog = logFile
  const kvList = runWrangler(
    ['kv', 'key', 'list', '--binding', 'PUBLICATION_STATE', '--local', '--config', LOCAL_CONFIG],
    kvLog,
  )
  const kvGet = runWrangler(
    ['kv', 'key', 'get', 'current', '--binding', 'PUBLICATION_STATE', '--local', '--config', LOCAL_CONFIG, '--text'],
    kvLog,
  )
  const kvDir = path.join(outDir, 'kv')
  ensureDir(kvDir)
  let pointer = null
  let pointerParseError = null
  if (kvGet.ok) {
    try {
      pointer = JSON.parse(kvGet.stdout.trim())
    } catch (error) {
      pointerParseError = error instanceof Error ? error.message : String(error)
    }
    writeText(path.join(kvDir, 'publication-state-current.raw.txt'), kvGet.stdout)
  }
  const kvManifest = {
    kind: 'local-kv-export',
    generatedAt: new Date().toISOString(),
    scope: 'local-only',
    remoteBackup: false,
    binding: 'PUBLICATION_STATE',
    listAttempt: {
      command: kvList.command,
      status: kvList.status,
      ok: kvList.ok,
      stdout: kvList.stdout.trim().slice(0, 2000),
      stderr: kvList.stderr.trim().slice(0, 800),
    },
    getAttempt: {
      command: kvGet.command,
      status: kvGet.status,
      ok: kvGet.ok,
      stderr: kvGet.stderr.trim().slice(0, 800),
    },
    pointer,
    pointerParseError,
    pointerAvailable: Boolean(pointer),
    rawFile: kvGet.ok ? path.relative(outDir, path.join(kvDir, 'publication-state-current.raw.txt')) : null,
  }
  writeJson(path.join(kvDir, 'kv-export.json'), kvManifest)
  writeJson(path.join(outDir, 'r2', 'r2-manifest.json'), manifest)

  const summary = [
    `R2 list command available: ${manifest.listCommandAvailable}`,
    ...R2_BINDINGS.flatMap((binding) => {
      const bucket = manifest.buckets[binding]
      if (!bucket) return [`${binding}: no binding`]
      return [
        `${binding}: listed=${bucket.listedKeys.length} referenced=${bucket.referencedKeyCount} downloaded=${bucket.downloadedCount} missing=${bucket.missingCount} errors=${bucket.errors.length}`,
      ]
    }),
    `KV pointer available: ${kvManifest.pointerAvailable}`,
    `sqlite key discovery: ${db ? 'ok' : sqliteError ?? 'exported SQL unavailable'}`,
    `log: ${path.relative(ROOT, logFile)}`,
  ]
  writeText(path.join(outDir, 'objects-export.txt'), summary.join('\n'))
  return { outDir, manifest, kvManifest, logFile }
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (invokedDirectly) {
  try {
    const result = await exportObjects(process.argv.slice(2))
    console.log(JSON.stringify({ ok: true, exportDir: result.outDir, r2: result.manifest, kv: result.kvManifest }, null, 2))
  } catch (error) {
    console.error(`Object export failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
