# Local backup, export and recovery drill

This document describes the **local-only** backup/export/recovery tooling under
`scripts/backup/`. It is a manual recovery aid, not a hosted backup service.
Outputs default to ignored `.artifacts/backup/`, or the root selected by
`PERI_ARTIFACTS_DIR`. Treat SQL dumps and diagnostics as private local files.

## 1. What the system considers authoritative

| Store | Role in this repo | Backed up by these tools? |
| --- | --- | --- |
| Local D1 (`peri_peri_admin_local`, binding `DB`) | Authoritative admin data, drafts, revisions, audit events, `publication_state` and `publication_versions`. | Yes — SQL dump plus row counts, checksums and a canonical table digest. |
| R2 `CONTENT_SNAPSHOTS` (binding, local bucket from `wrangler.local.jsonc`) | Immutable published site JSON (`site-v<N>.json`). The public Worker reads this on every render. | Best effort locally: keys are derived from D1 and downloaded with `wrangler r2 object get --local`. Checksums recorded when bytes are available. |
| R2 `MEDIA_PUBLIC` | Immutable public media bytes at `public/media/...` keys. | Same as above. |
| R2 `MEDIA_STAGING` | Private upload bytes before publication. | Same as above. |
| KV `PUBLICATION_STATE` (key `current`) | Advisory pointer used by the public Worker; D1 is authoritative when the two disagree. | Best effort locally: `wrangler kv key get current ... --local --text`. Absence is reported as unverified, never as agreement. |

No remote Cloudflare resource is read or written by these tools. Every Wrangler
invocation includes `--local` where the subcommand supports it, and the config is
always `wrangler.local.jsonc`.

## 2. Commands (repository root, Node 22+)

```bash
# Full drill: export -> inventory -> consistency -> isolated restore
node scripts/backup/run-drill.mjs

# Stage-by-stage (useful when investigating a failure)
node scripts/backup/export-d1.mjs
node scripts/backup/export-objects.mjs --out .artifacts/backup/exports/<stamp>
node scripts/backup/config-inventory.mjs --out .artifacts/backup/exports/<stamp>/config
node scripts/backup/consistency-check.mjs --export .artifacts/backup/exports/<stamp>
node scripts/backup/restore-drill.mjs --export .artifacts/backup/exports/<stamp>
```

See `scripts/backup/README.md` for flags and the evidence tree.

### What the export stage actually runs

Primary D1 export:

```bash
node node_modules/wrangler/bin/wrangler.js d1 export peri_peri_admin_local \
  --local --config wrangler.local.jsonc \
  --output .artifacts/backup/exports/<stamp>/d1/peri_peri_admin_local.sql \
  --skip-confirmation
```

If that fails, the tool locates the existing local D1 SQLite file by its schema
(`publication_state` + `media_assets`) and writes a read-only SQL dump with
`node:sqlite`. The manifest field `source` records which path was used.

Object stages attempt (and log) these commands:

```bash
wrangler r2 object list <local-bucket> --local --config wrangler.local.jsonc
wrangler r2 object get <local-bucket>/<key> --local --config wrangler.local.jsonc --file <path>
wrangler kv key list --binding PUBLICATION_STATE --local --config wrangler.local.jsonc
wrangler kv key get current --binding PUBLICATION_STATE --local --config wrangler.local.jsonc --text
```

`r2 object list` is not present in every Wrangler release. When it is missing,
the exact error is saved in the log and the tool still downloads the keys that D1
says should exist. A failed download is recorded with its stderr and a `missing`
flag; it is never turned into a successful checksum entry.

### What the restore stage actually runs

```bash
wrangler d1 execute peri_peri_restore_drill --local \
  --persist-to .artifacts/backup/drills/<stamp>-restore/state \
  --config .artifacts/backup/drills/<stamp>-restore/config/wrangler.restore.json \
  --file .artifacts/backup/exports/<stamp>/d1/peri_peri_admin_local.sql \
  --yes
```

The generated config contains only a D1 binding with a different database name and
ID. If Wrangler cannot import, the fallback creates `<drill>/restored.sqlite` with
`node:sqlite`. Either way, the default `.wrangler/state` is never a target;
`restore-drill.mjs` asserts isolation.

## 3. Consistency rules

`consistency-check.mjs` reads only the exported evidence and reports:

1. `publication_state` has a `current` row. Version 0 with no key is a valid
   bootstrapping state (no snapshot is expected).
2. For version >= 1, `snapshot_key` is present, the checksum is SHA-256 shaped,
   and the matching `publication_versions` row agrees on key and checksum.
3. The `CONTENT_SNAPSHOTS` object exists locally, its SHA-256 matches D1, its JSON
   parses, and its `version` / `publication.snapshotKey` match the pointer.
4. Every `publicKey` / `posterKey` in the snapshot normalises to a
   `public/media/...` key that exists in published `media_asset_files`, and any
   embedded `sha256` agrees with D1 and with downloaded `MEDIA_PUBLIC` objects.
5. The `PUBLICATION_STATE` KV pointer, when exported, agrees with D1 at equal
   version. A higher/lower KV version is a warning (the reader already falls back
   to D1); a same-version key/checksum conflict is a failure.

Result semantics:

- `pass`: all applicable checks were verified.
- `inconclusive`: no contradiction, but evidence (typically R2 bytes or the KV
  pointer) was unavailable; reasons are listed under `unverified`.
- `fail`: a concrete contradiction was found.

## 4. Recovery drill runbook

1. Confirm no deploy task is running and no migration is in flight.
2. Run `node scripts/backup/run-drill.mjs`.
3. Read `.artifacts/backup/drill-summary-<stamp>.json`.
4. Open `exports/<stamp>/consistency.json`. Treat `inconclusive` as "not proven",
   not as success. Investigate every `errors` and `unverified` entry.
5. Open `drills/<stamp>-restore/restore-report.json`. Require `ok: true`,
   `defaultStateUntouched: true`, and matching table counts/digests.
6. Keep the log files under `.artifacts/backup/logs/` with the export. A drill
   without its command logs is not reproducible evidence.
7. Never import an export into the live local D1 by hand as part of this drill.
   A real restore would need a separate, explicitly authorised procedure.

## 5. Retention and limits — stated honestly

- **No automatic backups are implemented.** There is no scheduler, cron, workflow,
  lifecycle rule, remote copy or retention policy in this repository.
- Exports are ordinary files under `.artifacts/backup/exports/`. They remain
  until someone deletes them. This tooling never prunes them.
- The default Wrangler local state (`.wrangler/state/`) is disposable local
  development state. Losing it loses local D1/R2/KV data; these scripts can only
  preserve what was exported before the loss.
- An export is point-in-time and non-atomic across three stores: D1 is dumped
  first, then R2/KV. Concurrent admin writes between those steps can produce a
  consistency warning or failure. Re-run the export to get a coherent set.
- `wrangler r2 object list` may be unavailable. Without it, only D1-referenced
  keys are checked; orphan objects are not discovered.
- KV pointer export may fail. D1 remains authoritative, but KV agreement is then
  unverified.
- Snapshot/media checksums are byte-level only when the corresponding object was
  actually downloaded. Manifest rows without bytes never claim a checksum.
- Restore verification compares SQL content, not Worker behaviour. It does not
  render the public site or exercise admin endpoints.
- Evidence files are ignored and are not covered by a backup schedule. Do not
  commit SQL dumps or upload the whole artifact directory to CI.

## 6. Verification status

The 2026-12-02 recovery-workspace drill passed export, consistency and isolated
restoration; the 2026-11-28 result is historical. See `VERIFICATION.md` for the
dated verification record. Historical screenshots, reports and backup summaries
are retained in a private external archive, not in the application source tree.
No production backup automation or remote recovery has been verified. The drill
cannot prove orphan-object inventory if the installed Wrangler has no R2 list
command. Keep this limitation in the production runbook.
