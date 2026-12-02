# Local backup, export and recovery tooling

These scripts implement a **local-only** export/consistency/restore drill for the
Peri Peri Grill admin state. They use Node built-ins plus the already-installed
Wrangler binary. No packages are installed, no cloud resources are created, and
no application source, Wrangler config, migrations or tests are modified.

> This is not a remote backup system. Nothing here uploads anything, and there
> is no scheduler or retention job. See `docs/BACKUP-RECOVERY.md`.

## Layout

| File | Purpose |
| --- | --- |
| `lib.mjs` | Shared helpers: local command runner with logs, JSONC parsing (names only), SHA-256, SQLite helpers, isolation assertions. |
| `export-d1.mjs` | Export authoritative local D1 with `wrangler d1 export --local`; read-only `node:sqlite` fallback. Writes SQL, checksum, row counts and a manifest. |
| `export-objects.mjs` | Attempt `wrangler r2 object list --local`; download every D1-referenced snapshot/media object with `wrangler r2 object get --local`; export the local `PUBLICATION_STATE` KV pointer. Failures are logged, not fabricated. |
| `config-inventory.mjs` | Binding names, route field names, env keys and secret names from config files. Values, resource IDs, bucket names, route patterns and `.dev.vars` are never read or emitted. |
| `consistency-check.mjs` | Offline checks across D1 pointers, snapshot objects, snapshot-referenced public media keys and the KV pointer. Produces `pass`, `fail` or `inconclusive`. |
| `restore-drill.mjs` | Import the SQL into a **separate** local state path / D1 name and compare row counts, canonical table digests and the publication pointer. |
| `run-drill.mjs` | Runs all stages in order and writes a summary plus a combined command log. |

## Commands

Run from the repository root with Node 22+ (Node 24 is used locally). All
outputs default to `.artifacts/backup/`.

```bash
# Full drill (export + inventory + consistency + isolated restore)
node scripts/backup/run-drill.mjs

# Individual stages
node scripts/backup/export-d1.mjs
node scripts/backup/export-objects.mjs --out .artifacts/backup/exports/<timestamp>
node scripts/backup/config-inventory.mjs
node scripts/backup/consistency-check.mjs --export .artifacts/backup/exports/<timestamp>
node scripts/backup/restore-drill.mjs --export .artifacts/backup/exports/<timestamp>
```

`export-objects.mjs` uses `--out` for the export directory it enriches; pass it
explicitly when staging individual stages manually.

Useful flags:

- `--out <dir>` on export/inventory/restore stages: explicit output directory.
- `--export <dir>` on consistency/restore stages: export directory to verify.
- `--log <file>` on stages that call Wrangler: explicit combined command log.
- `--max <n>` on `export-objects.mjs`: cap downloaded keys per bucket (default 250).

## Evidence produced

For a drill stamp `<stamp>`:

```
.artifacts/backup/
  exports/<stamp>/
    d1/peri_peri_admin_local.sql
    d1-export.json / d1-export.txt
    r2/r2-manifest.json
    r2/<BINDING>/<downloaded objects>
    kv/kv-export.json
    kv/publication-state-current.raw.txt   (only if `kv key get` succeeded)
    config/config-inventory.json / .md
    consistency.json / consistency.txt
  drills/<stamp>-restore/
    config/wrangler.restore.json
    state/                     (isolated local Wrangler persistence)
    restored.sqlite            (only on node:sqlite import fallback)
    restore-report.json / .txt
  logs/<stage>-<stamp>.log     (exact commands, status, stdout and stderr)
  drill-summary-<stamp>.json / .txt
```

## Safety rules

1. Export sources are read-only. The project's `.wrangler/state` is never a
   restore target.
2. Restore uses a different database name (`peri_peri_restore_drill`), a
   generated config file, and `--persist-to` pointing inside the drill
   directory. `restore-drill.mjs` asserts the state path is not the default.
3. No `deploy`, `d1 create`, `r2 bucket create`, `kv namespace create`,
   `secret put`, `install`, `commit`, `push` or application source edit is used.
4. Wrangler subcommands that do not exist in the installed version are recorded
   with their exact command and stderr; scripts then report limited evidence
   instead of claiming success.

## Reading results

- `d1-export.json`: `source` says whether Wrangler export or the SQLite fallback
  produced the dump. `canonicalDataDigest` is a content-based digest used by
  the restore comparison.
- `consistency.json`: `status: pass` means every applicable check was verified;
  `inconclusive` means one or more checks lacked evidence (listed in
  `unverified`); `fail` means a concrete contradiction was found.
- `restore-report.json`: `ok: true` means table sets, row counts, canonical
  digests and the publication pointer all match the export. `method` records
  the actual import path used.
