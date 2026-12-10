/**
 * Offline logical consistency check between:
 *   - D1 publication_state / publication_versions (authoritative),
 *   - CONTENT_SNAPSHOTS object and its captured site JSON,
 *   - MEDIA_PUBLIC objects referenced by the snapshot,
 *   - the PUBLICATION_STATE KV pointer (advisory evidence only).
 *
 * It reads an export directory produced by export-d1.mjs + export-objects.mjs.
 * It never writes to local Cloudflare state and never contacts remote services.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ROOT,
  LOCAL_DB_NAME,
  DEFAULT_LOG_DIR,
  ensureDir,
  parseArgs,
  openSqlite,
  loadSqlIntoMemory,
  sha256File,
  readJson,
  writeJson,
  writeText,
  renderReport,
  latestExport,
  utcStamp,
} from './lib.mjs'

function normalisePublicKey(value) {
  if (typeof value !== 'string') return null
  let key = value
  if (key.startsWith('/media/')) key = key.slice('/media/'.length)
  return key.startsWith('public/') ? key : null
}

function collectSnapshotKeys(value, keys, hashes, depth = 0) {
  if (depth > 60 || value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectSnapshotKeys(item, keys, hashes, depth + 1)
    return
  }
  const record = value
  const key = normalisePublicKey(record.publicKey ?? record.posterKey)
  if (key) {
    keys.add(key)
    if (typeof record.sha256 === 'string') {
      if (!hashes.has(key)) hashes.set(key, new Set())
      hashes.get(key).add(record.sha256)
    }
  }
  for (const child of Object.values(record)) collectSnapshotKeys(child, keys, hashes, depth + 1)
}

function findObject(manifest, binding, key) {
  return manifest?.buckets?.[binding]?.objects?.find((object) => object.key === key) ?? null
}

function findMissingRecord(manifest, binding, key) {
  return manifest?.buckets?.[binding]?.errors?.find((error) => error.key === key && error.missing) ?? null
}

export async function consistencyCheck(argv = []) {
  const args = parseArgs(argv, ['export', 'log'])
  const exportDir = args.export ?? latestExport()
  if (!exportDir || !fs.existsSync(exportDir)) {
    throw new Error('No export directory found. Run export-d1.mjs and export-objects.mjs first, or pass --export.')
  }
  const stamp = utcStamp()
  const logFile = args.log ?? path.join(DEFAULT_LOG_DIR, `consistency-${stamp}.log`)
  ensureDir(path.dirname(logFile))

  const errors = []
  const warnings = []
  const unverified = []
  const checks = []
  const add = (name, status, detail) => checks.push({ name, status, detail })
  const fail = (name, detail) => {
    errors.push(detail)
    add(name, 'fail', detail)
  }
  const warn = (name, detail) => {
    warnings.push(detail)
    add(name, 'warn', detail)
  }
  const info = (name, detail) => add(name, 'info', detail)

  const { DatabaseSync, error: sqliteError } = await openSqlite()
  const sqlFile = path.join(exportDir, 'd1', `${LOCAL_DB_NAME}.sql`)
  if (!DatabaseSync) {
    unverified.push(`node:sqlite unavailable: ${sqliteError}`)
  }
  let db = null
  if (DatabaseSync && fs.existsSync(sqlFile)) {
    try {
      db = loadSqlIntoMemory(fs.readFileSync(sqlFile, 'utf8'), DatabaseSync)
    } catch (error) {
      fail('d1-export-readable', `Exported D1 SQL could not be loaded: ${error.message}`)
    }
  } else if (DatabaseSync) {
    fail('d1-export-present', `Missing exported D1 SQL at ${path.relative(ROOT, sqlFile)}`)
  }

  const r2File = path.join(exportDir, 'r2', 'r2-manifest.json')
  const kvFile = path.join(exportDir, 'kv', 'kv-export.json')
  const r2Manifest = fs.existsSync(r2File) ? readJson(r2File) : null
  const kvManifest = fs.existsSync(kvFile) ? readJson(kvFile) : null

  let current = null
  let versions = []
  let publishedMedia = []
  let hasPublishedVersion = false

  if (db) {
    const names = new Set(db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all().map((row) => String(row.name)))
    if (!names.has('publication_state')) {
      fail('d1-schema', 'D1 export has no publication_state table')
    } else {
      current = db
        .prepare(
          `SELECT version, snapshot_key, checksum_sha256, publication_state, published_at, version_lock
             FROM publication_state WHERE id = 'current' LIMIT 1`,
        )
        .get() ?? null
      if (!current) fail('d1-current-row', "publication_state has no 'current' row")
      else info('d1-current-row', `version=${current.version} state=${current.publication_state}`)
    }
    if (!names.has('publication_versions')) {
      fail('d1-schema', 'D1 export has no publication_versions table')
    } else {
      versions = db
        .prepare(
          `SELECT version, snapshot_key, checksum_sha256, publication_state, published_at
             FROM publication_versions ORDER BY version DESC LIMIT 20`,
        )
        .all()
    }
    if (names.has('media_asset_files') && names.has('media_assets')) {
      publishedMedia = db
        .prepare(
          `SELECT f.public_key AS "key", f.sha256, f.byte_size AS size, m.status AS assetStatus
             FROM media_asset_files f JOIN media_assets m ON m.id = f.asset_id
            WHERE f.public_key LIKE 'public/%' AND m.status = 'published'
            ORDER BY f.public_key`,
        )
        .all()
    }

    const version = Number(current?.version ?? 0)
    hasPublishedVersion = version >= 1 && Boolean(current?.snapshot_key)
    if (version >= 1 && !current.snapshot_key) {
      fail('d1-pointer-key', 'Current version is >= 1 but snapshot_key is empty')
    }
    if (version >= 1 && !/^[a-f0-9]{64}$/i.test(current.checksum_sha256 ?? '')) {
      fail('d1-pointer-checksum', 'Current publication checksum is not a SHA-256 hex string')
    }
    if (version === 0 && current?.snapshot_key === 'legacy:static-build') {
      info('bootstrapping-legacy-key', 'D1 is at version 0 with the static-build fallback marker; no R2 snapshot is expected yet')
    } else if (version === 0 && current?.snapshot_key) {
      fail('bootstrapping-key', 'D1 is at version 0 but still records a non-legacy snapshot key')
    }
    if (version === 0 && !current?.snapshot_key) {
      info('bootstrapping', 'D1 is at version 0 with no snapshot: no R2/KV publication state is expected yet')
    }

    if (hasPublishedVersion) {
      const matching = versions.find((row) => Number(row.version) === version)
      if (!matching) {
        fail('version-history', `No publication_versions row for current version ${version}`)
      } else {
        if (matching.snapshot_key !== current.snapshot_key) {
          fail('version-history-key', `Snapshot key differs between publication_state and version ${version}`)
        }
        if (matching.checksum_sha256 !== current.checksum_sha256) {
          fail('version-history-checksum', `Checksum differs between publication_state and version ${version}`)
        }
        if (matching.publication_state !== 'published' && matching.publication_state !== 'rolled-back') {
          warn('version-history-state', `Version ${version} is recorded as '${matching.publication_state}'`)
        }
        info('version-history', `version ${version} history row agrees with current pointer`)
      }
    }
  }

  let snapshotKeys = new Set()
  let snapshotHashes = new Map()
  if (hasPublishedVersion) {
    const key = current.snapshot_key
    const object = findObject(r2Manifest, 'CONTENT_SNAPSHOTS', key)
    const localFile = object?.localFile ? path.join(exportDir, object.localFile) : null
    if (!object && findMissingRecord(r2Manifest, 'CONTENT_SNAPSHOTS', key)) {
      fail('snapshot-object', `D1 points to snapshot ${key}, but local R2 reports it missing`)
    } else if (!object || !localFile || !fs.existsSync(localFile)) {
      unverified.push(`Snapshot ${key} bytes were not exported; snapshot content could not be verified`)
      add('snapshot-object', 'inconclusive', 'Snapshot object not present in R2 export')
    } else {
      const actual = sha256File(localFile)
      if (actual !== object.sha256) {
        fail('snapshot-file-checksum', `Downloaded snapshot checksum changed since manifest creation: ${key}`)
      }
      if (object.expectedSha256 && actual !== object.expectedSha256) {
        fail('snapshot-d1-checksum', `Snapshot object sha256 ${actual} != D1 checksum ${object.expectedSha256}`)
      }
      let snapshot = null
      try {
        snapshot = JSON.parse(fs.readFileSync(localFile, 'utf8'))
        info('snapshot-json', `Snapshot ${key} parsed successfully`)
      } catch (error) {
        fail('snapshot-json', `Snapshot ${key} is not valid JSON: ${error.message}`)
      }
      if (snapshot) {
        if (Number(snapshot.version) !== Number(current.version)) {
          fail('snapshot-version', `Snapshot version ${snapshot.version} != D1 pointer version ${current.version}`)
        }
        if (snapshot.publication?.snapshotKey && snapshot.publication.snapshotKey !== key) {
          fail('snapshot-publication-key', 'Snapshot publication.snapshotKey disagrees with the D1 pointer')
        }
        collectSnapshotKeys(snapshot, snapshotKeys, snapshotHashes)
        info('snapshot-media-refs', `Snapshot references ${snapshotKeys.size} public media key(s)`)
      }
    }
  }

  const d1MediaByKey = new Map(publishedMedia.map((row) => [row.key, row]))
  if (hasPublishedVersion || publishedMedia.length > 0) {
    for (const key of [...snapshotKeys].sort()) {
      const row = d1MediaByKey.get(key)
      if (!row) {
        fail('snapshot-media-d1', `Snapshot references public media key absent from published D1 rows: ${key}`)
        continue
      }
      for (const hash of snapshotHashes.get(key) ?? []) {
        if (hash !== row.sha256) {
          fail('snapshot-media-hash', `Snapshot sha256 for ${key} differs from D1 media_asset_files.sha256`)
        }
      }
      const object = findObject(r2Manifest, 'MEDIA_PUBLIC', key)
      if (object) {
        if (object.sha256 !== row.sha256) {
          fail('media-object-hash', `MEDIA_PUBLIC object sha256 for ${key} differs from D1`)
        }
        if (object.expectedByteSize && object.byteSize !== object.expectedByteSize) {
          fail('media-object-size', `MEDIA_PUBLIC object size for ${key} differs from D1`)
        }
      } else if (findMissingRecord(r2Manifest, 'MEDIA_PUBLIC', key)) {
        fail('media-object-missing', `D1 published media key has no MEDIA_PUBLIC object: ${key}`)
      } else {
        unverified.push(`MEDIA_PUBLIC object ${key} was not exported; byte-level verification unavailable`)
      }
    }
    const unused = [...d1MediaByKey.keys()].filter((key) => !snapshotKeys.has(key)).sort()
    if (unused.length) {
      warn('unused-published-media', `${unused.length} published D1 media key(s) are not referenced by the current snapshot`)
    }
  }

  if (kvManifest?.pointerAvailable) {
    const pointer = kvManifest.pointer
    if (Number.isInteger(pointer?.version) && current) {
      if (pointer.version === Number(current.version)) {
        if (pointer.snapshotKey !== current.snapshot_key || pointer.checksumSha256 !== current.checksum_sha256) {
          fail('kv-pointer-conflict', 'KV pointer has the same version as D1 but a different key or checksum')
        } else {
          info('kv-pointer', `KV pointer agrees with D1 at version ${pointer.version}`)
        }
      } else if (pointer.version > Number(current.version)) {
        warn('kv-pointer-ahead', `KV pointer version ${pointer.version} is ahead of D1 version ${current.version}`)
      } else {
        warn('kv-pointer-stale', `KV pointer version ${pointer.version} is behind D1 version ${current.version}`)
      }
    } else {
      fail('kv-pointer-shape', 'KV pointer is available but has no integer version')
    }
  } else if (kvManifest) {
    const message = 'KV pointer could not be exported; D1 remains authoritative but KV agreement is unverified'
    if (hasPublishedVersion) unverified.push(message)
    else info('kv-pointer-unavailable', message)
  } else {
    const message = 'No KV export manifest found; KV agreement is unverified'
    if (hasPublishedVersion) unverified.push(message)
    else info('kv-pointer-manifest', message)
  }

  const status = errors.length ? 'fail' : unverified.length ? 'inconclusive' : 'pass'
  const report = {
    kind: 'local-consistency-check',
    generatedAt: new Date().toISOString(),
    exportDir: path.relative(ROOT, exportDir),
    scope: 'local-only',
    remoteBackup: false,
    status,
    hasPublishedVersion,
    current: current ? { ...current } : null,
    counts: {
      publicationVersions: versions.length,
      publishedMediaRows: publishedMedia.length,
      snapshotMediaKeys: snapshotKeys.size,
      r2ListCommandAvailable: r2Manifest?.listCommandAvailable ?? null,
      kvPointerAvailable: Boolean(kvManifest?.pointerAvailable),
    },
    checks,
    errors,
    warnings,
    unverified,
  }
  writeJson(path.join(exportDir, 'consistency.json'), report)
  writeText(
    path.join(exportDir, 'consistency.txt'),
    renderReport('Local publication consistency check', [
      ['result', `status=${status}`],
      ['export', path.relative(ROOT, exportDir)],
      ['publication', current ? `version=${current.version} snapshotKey=${current.snapshot_key || '(none)'}` : 'unavailable'],
      ['counts', report.counts],
      ['errors', errors],
      ['warnings', warnings],
      ['unverified', unverified],
      ['checks', checks.map((check) => `${check.status.toUpperCase()} ${check.name}: ${check.detail}`)],
    ]),
  )
  db?.close()
  return { exportDir, report }
}

const invokedDirectly = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (invokedDirectly) {
  try {
    const result = await consistencyCheck(process.argv.slice(2))
    console.log(JSON.stringify({ ok: result.report.status === 'pass', status: result.report.status, exportDir: result.exportDir }, null, 2))
    if (result.report.status === 'fail') process.exitCode = 1
  } catch (error) {
    console.error(`Consistency check failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
