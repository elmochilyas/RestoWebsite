# Peri Peri Grill — Agadir Bay

Restaurant website and separate protected owner dashboard, in French, English and Arabic.
Built with Astro SSR, TypeScript, React and Tailwind on two Cloudflare Workers.
D1 is authoritative; R2 stores immutable publication snapshots and media; KV is a cache.
Production admin access requires Cloudflare Access and an exact email allowlist.

Production is in the maintenance phase: public code release `54a3044`, admin editor
release `b20d51f`, and content publication `v8` are live. The authoritative operating
handover is [CLIENT-HANDOVER.md](docs/CLIENT-HANDOVER.md).

## Development

Node.js 22+ and npm 10+ are required.

```sh
npm ci
npm run db:migrate:local
npm run dev                 # http://localhost:4321
npm run dev:admin           # http://localhost:4322
npm run dev:admin:login     # http://127.0.0.1:4320
```

On first setup, copy `admin/.dev.vars.example` to ignored `admin/.dev.vars`;
preserve an existing file. The login proxy supplies the loopback-only local
identity. Production uses Cloudflare Access. Never commit credentials or local state.

```sh
npm test
npm run lint
npm run verify:i18n-seo
npm run verify:privacy
npm run audit:prod
npm run build
npm run build:admin
npm run verify:artifacts
npm run deploy:dry-run
```

Builds include TypeScript/Astro checking. Browser evidence and backup outputs
default to ignored `.artifacts/`; see the development guide before running QA.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — storage, authentication, content and publication.
- [Development](docs/DEVELOPMENT.md) — setup, tests and isolated browser QA.
- [Deployment](docs/PRODUCTION.md) — bindings, Access, staging, rollback and cost limits.
- [Owner handover (French)](docs/HANDOVER.md).
- [Backup and recovery](docs/BACKUP-RECOVERY.md).
- [Release checklist](docs/RELEASE-CHECKLIST.md).
- [Cleanup and verification report](docs/CLEANUP-REPORT.md).
- [Maintenance checklist](docs/MAINTENANCE-CHECKLIST.md).

The pre-deployment checklist and historical verification baseline remain useful for
future code changes, but they are not a statement that the current v8 production
site is offline. Do not activate paid services or GA4 without separate approval.
