# Production readiness and deployment runbook

> **Status: conditionally ready — not deployed.** This document records what must be
> verified before the public site and admin area can be considered production-ready.
> Nothing in it was executed as part of this work: no deploy was run, no cloud
> resource was created, no paid service was activated, and nothing was committed
> or pushed. This document records readiness requirements and the deployment
> runbook. Final local evidence is consolidated in `docs/VERIFICATION.md`; owner
> procedures are in `docs/HANDOVER.md`.

## 1. Readiness statement

The repository's automated, local-only checks cover contract validation, seeded D1
data, optimistic concurrency, snapshot checksums, stale-pointer reconciliation,
Access JWT/JWKS behavior, exact-email authorization, fail-closed configuration,
CSRF/content-type/body-size guards, safe error codes, page-gate behavior, menu
mutation APIs, publication readiness, rollback, public snapshot privacy, the Duo
price draft → publish → rollback workflow, privacy scanning, build, artifact
inspection and `npm audit --omit=dev`. CI (`.github/workflows/ci.yml`) runs those
local quality gates on push and pull request to `main`; **it has no deploy step**.

Those checks are evidence about the code, not about a production environment. The
following gates remain open and must not be reported as complete:

| Gate | Status here |
| :--- | :--- |
| Cloudflare Access applications and exact-email allow policy on every admin entry point | Not configured or verified |
| Real D1/R2/KV bindings, service binding, shared secret on both Workers | Not configured or verified |
| Browser QA on the deployed origin at 320, 360, 390, 430, 768, 1024 and 1440 px | Not performed |
| Runtime performance under representative traffic, field CWV and Workers Free CPU compliance | Not measured |
| Real R2 presigned PUT compatibility | Not verified |
| Remote backup/restore procedure and its owner | Not established (see `docs/BACKUP-RECOVERY.md`) |
| Human visual approval of multilingual, admin and CLS before/after evidence | Not given |

Production readiness is therefore **conditional** on completing and recording the
checks in sections 5 and 6. No traffic figure, uptime figure or response-time
figure is asserted in this document.

## 2. Prerequisites

### 2.1 Accounts and tooling

- Authorized access to the client's Cloudflare account, the DNS zone, the Workers,
  Access, D1, R2 and KV products, and the billing view (for cost verification only).
- Node.js 22+ and npm 10+ (`engines: node >=22` in `package.json`).
- A Wrangler installation authenticated to that account (`wrangler` 4.165.0 is the
  pinned dev dependency). Wrangler commands in this runbook are illustrative, not
  executed here.
- A clean checkout with no untracked local config containing real values. The
  templates `wrangler.deploy.example.jsonc`, `admin/wrangler.example.jsonc`,
  `.dev.vars.example` and `admin/.dev.vars.example` contain placeholders only.
- The exact administrator email addresses and the exact public/admin hostnames,
  provided by the owner. No production hostname, account ID, bucket name, Access
  AUD or administrator email is hardcoded in the repository; production fails
  closed until they are supplied.

### 2.2 Identifiers and secrets to supply (placeholders only)

> Replace every `${...}` below in **untracked** local copies of the templates.
> Never commit a filled config, a `.dev.vars` file, a token or a real resource ID.

| Placeholder / variable | Used by | Meaning and constraint |
| :--- | :--- | :--- |
| `${PUBLIC_HOSTNAME}` | Public route pattern | Public custom hostname (no wildcard); `custom_domain: true` covers all paths. |
| `${ADMIN_HOSTNAME}` | Admin route pattern | Admin custom hostname (no wildcard); `custom_domain: true` covers all paths. |
| `${CLOUDFLARE_ZONE_NAME}` | Both route blocks | The zone that owns both hostnames, validated by the config preparation script. |
| `${ADMIN_DATABASE_NAME}`, `${ADMIN_DATABASE_ID}` | Public Worker D1 (`DB`) | Name and ID of the D1 database the public Worker reads. |
| `${ADMIN_D1_NAME}`, `${ADMIN_D1_ID}` | Admin Worker D1 (`DB`) | Name and ID of the same authoritative D1 database; both Workers must point to the **same** database. Migrations come from `../db/migrations`. |
| `${PUBLICATION_STATE_KV_ID}` | Both Workers (`PUBLICATION_STATE`) | The same KV namespace that holds the small `current` publication pointer. D1 remains authoritative if the two disagree. |
| `${CONTENT_SNAPSHOTS_BUCKET}` | Both Workers (`CONTENT_SNAPSHOTS`) | R2 bucket holding immutable `site-v<N>.json` snapshots. |
| `${MEDIA_PUBLIC_BUCKET}` | Both Workers (`MEDIA_PUBLIC`) | R2 bucket holding published immutable media at `public/media/...` keys. |
| `${MEDIA_STAGING_BUCKET}` | Admin Worker only (`MEDIA_STAGING`) | R2 bucket holding private upload bytes before publication. |
| `${PUBLIC_WORKER_NAME}` | Admin service binding (`PUBLIC_WORKER`) | The public Worker's **name** (the template deploys `periperigrill-public`), not a URL. Used for revalidation and media revocation calls. |
| `${PUBLIC_SITE_URL}` | Both Workers | The single canonical HTTPS origin. Production validation rejects HTTP, `localhost`, `127.0.0.1`, `[::1]`, any `*.workers.dev` host, credentials, and any path other than `/`. It drives canonical URLs, JSON-LD, `robots.txt` and `sitemap.xml`. |
| `APP_ENV` | Both Workers | Set to `staging` or `production` for the matching GitHub Environment. Both fail closed as production-safe; missing/unknown values also fail closed. Only explicit `local`, `dev` or `development` relax anything. |
| `ADMIN_BASE_URL` | Admin Worker | Full HTTPS origin of the admin site. Required in production; a loopback URL is the only case in which a dev bypass can even be considered, and production forbids it entirely. |
| `${ADMIN_ALLOWED_EMAILS}` | Admin Worker | Comma-separated **exact** administrator email addresses, normalized to lowercase. Wildcards and malformed addresses are rejected at startup; an empty list fails closed. Example placeholder only: `owner@example.com`. |
| `${CF_ACCESS_TEAM_DOMAIN}` | Admin Worker | The Cloudflare Access team domain (a scheme, if pasted, is stripped). The issuer is `https://<team domain>` and JWKS is fetched from `https://<team domain>/cdn-cgi/access/certs`. |
| `${CF_ACCESS_AUD}` | Admin Worker | The exact AUD claim the admin Worker must accept. It must match the Access application(s) actually guarding the requests that reach the Worker; a mismatch fails closed and is safer than an overly permissive setting. |
| `ADMIN_REVALIDATION_TOKEN` | **Both** Workers, as a Worker **secret** | One identical shared value set with `wrangler secret put ADMIN_REVALIDATION_TOKEN` on each Worker. Never place it in `vars` or a client bundle. Guards `POST /__admin/revalidate`. |
| `DEFAULT_LOCALE=fr`, `ALLOW_DEV_AUTH_BYPASS=false` | Both / Admin | Fixed production values from the templates. Do not change them. |

The public build also accepts the optional `PUBLIC_GA4_MEASUREMENT_ID` and
`PUBLIC_GA4_ENV` build variables. Analytics is emitted only when the ID matches
the GA4 `G-...` format and `PUBLIC_GA4_ENV=production`; the admin Worker never
loads it. Visitors must opt in through the multilingual consent control before
the loader or events are sent. Staging should leave both variables empty. For
local or staging verification, `PUBLIC_GA4_MOCK=true` records a network-free
event queue on `window.__PERI_ANALYTICS_EVENTS__` and never contacts Google.
These flags do not replace the required Moroccan privacy/legal assessment or
client authorization; do not set them in a production GitHub Environment until
both are complete.

### 2.3 Binding map

| Binding | Public Worker | Admin Worker | Purpose |
| :--- | :---: | :---: | :--- |
| `ASSETS` (`run_worker_first: true`) | ✓ | ✓ | Serves built assets only **after** the Worker gate runs, so static files cannot bypass authentication on the admin side. |
| `DB` (D1) | ✓ | ✓ | Public reads the validated snapshot; admin edits the working copy, revisions, audit and publication state. |
| `PUBLICATION_STATE` (KV) | ✓ | ✓ | Advisory current-version pointer. |
| `CONTENT_SNAPSHOTS` (R2) | ✓ | ✓ | Immutable published site JSON. |
| `MEDIA_PUBLIC` (R2) | ✓ | ✓ | Published immutable media bytes, served with `cache-control: public, max-age=31536000, immutable`. |
| `MEDIA_STAGING` (R2) | — | ✓ | Private upload bytes before promotion. |
| `PUBLIC_WORKER` (service binding) | — | ✓ | Calls the public Worker's protected revalidation and media-revocation hook. |
| `ADMIN_REVALIDATION_TOKEN` (secret) | ✓ | ✓ | Shared secret for that hook; must be identical on both Workers. |

## 3. Cloudflare Access coverage

Cloudflare Access is the only production identity provider for the admin area. The
app does not create sessions, passwords or authentication cookies, and it does not
trust spoofable headers such as `Cf-Access-Authenticated-User-Email`,
`x-dev-admin-email`, `x-admin-verified-email`, `x-admin-auth-source` or
`x-admin-logout-url`; those are stripped or overwritten by the Worker gate before
the request reaches the application.

An Access application with an **exact-email allow policy** must cover **every**
entry point from which the admin Worker can be reached:

1. **Custom admin hostname** (`${ADMIN_HOSTNAME}/*`) — the primary Access application.
2. **`workers.dev` origin** — both templates set `workers_dev: false`; keep it
   disabled. If a `workers.dev` hostname remains reachable for any reason, it must
   have an equivalent Access application and an AUD the Worker accepts, or be
   unreachable. Unprotected reachability is not acceptable.
3. **Preview / version URLs** — preview deployments and Wrangler version URLs must
   either be disabled or protected by an equivalent exact-email Access policy.
   `noindex` is not an access control and must never be treated as one.
4. **APIs** — every `/api` and `/api/*` request passes through the same Worker gate
   before any handler runs. Verify with unauthenticated requests that they do not
   return data.
5. **Static assets** — with `run_worker_first: true`, client scripts, styles and
   other hashed assets pass through the gate. Verify that an unauthenticated fetch
   of an asset URL does not return the asset.
6. **Uploads** — binary media uploads are on gated paths and additionally require
   same-origin, exact MIME content type, method and body-size checks.
7. **Private media previews** — staged/private media previews and the private
   preview pages are gated like every other non-public admin path; draft content is
   never readable by the public Worker.
8. **Defense in depth** — the Worker verifies the Access JWT (`Cf-Access-Jwt-Assertion`)
   with RS256/JWKS, issuer, audience, expiry and not-before checks, then applies the
   exact-email allowlist from `ADMIN_ALLOWED_EMAILS`. Missing, invalid, expired,
   wrong-audience, wrong-issuer or email-less assertions are rejected; an
   authenticated but unlisted email receives a distinct refusal. Keep the allowlist
   as the second control even when Access is configured correctly.

The production public site stays public. The staging website is private behind its own Access application (section 9). The only privileged public-Worker path is
`POST /__admin/revalidate`, which is protected by the shared secret, JSON content
type, a small body cap, safe path filtering and a version check; cache deletion is
best effort and fresh renders always re-read the authoritative pointer.

## 4. What CI does and does not prove

`.github/workflows/ci.yml` runs, on push/PR to `main`: `npm ci`,
`npm run verify:privacy`, `npm run verify:i18n-seo`, `npm run lint`,
`npm run db:migrate:local`, `npm test`, `npm run audit:prod`, `npm run build`,
`npm run build:admin`, `npm run verify:artifacts` and `npm run deploy:dry-run`.
It does **not** run a deploy, create cloud resources, apply remote migrations,
configure Access or run browser QA. A passing CI run is a local quality signal
only.

## 5. Deployment order

The manual-only `.github/workflows/cd.yml` implements this order; it has not been
enabled or run. The workflow accepts only a full commit SHA reachable from `main`
with a successful `push` CI run for that exact SHA. A production run deploys that
same SHA to staging, requires the staging smoke tests to pass, then waits for the
`production` GitHub Environment protections, if configured, before deploying
production. The `DEPLOY-PRODUCTION` confirmation is always required. Configure
required reviewers where the repository plan supports them; declaring an
Environment in the workflow alone does not require approval. The repository
variable `ENABLE_REMOTE_DEPLOY` must be explicitly set to `true`; it is not set by
this change. Staging and production use separate GitHub Environments and their
own Worker names, D1 database, KV namespace, and three R2 buckets.

Before any remote migration, the workflow exports the environment's D1 database
and retains the SQL as a private GitHub Actions artifact for 14 days. It also
uses Wrangler's migration apply safeguard, which captures its own D1 backup.
The deployment changes Worker code/configuration; it does not modify R2 objects.
R2 object backup/restore is not automated, so do not treat the D1 export as a
complete application backup.

Before enabling CD, configure the following values separately in the staging and
production GitHub Environments:

| Environment variables | Environment secrets |
| :--- | :--- |
| `PUBLIC_HOSTNAME`, `ADMIN_HOSTNAME`, `CLOUDFLARE_ZONE_NAME`, `D1_DATABASE_NAME`, `D1_DATABASE_ID`, `PUBLICATION_STATE_KV_ID`, `CONTENT_SNAPSHOTS_BUCKET`, `MEDIA_PUBLIC_BUCKET`, `MEDIA_STAGING_BUCKET`, `PUBLIC_WORKER_NAME`, `ADMIN_WORKER_NAME`, `PUBLIC_SITE_URL`, `ADMIN_BASE_URL`, `CF_ACCESS_TEAM_DOMAIN` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ADMIN_ALLOWED_EMAILS`, `CF_ACCESS_AUD`, `ADMIN_REVALIDATION_TOKEN` |

Worker names are `periperigrill-public-{staging|production}` and
`periperigrill-admin-{staging|production}`; the D1 database is
`periperigrill-{staging|production}`. Each R2 bucket name must end in the
environment suffix. D1 names and IDs must match across both Worker configs within
an environment. The shared `ADMIN_REVALIDATION_TOKEN` is supplied as a secret to
both deploys and never written to Wrangler `vars`.

The dispatcher requires `DEPLOY-STAGING` or `DEPLOY-PRODUCTION`, plus the exact
`APPLY-MIGRATIONS` confirmation. For production, the workflow stages the release
first and applies any configured production Environment protections. The separate
`rollback` operation requires both Worker version UUIDs and a
`ROLLBACK-STAGING` or `ROLLBACK-PRODUCTION` confirmation. It rolls back Worker
code only; it does not restore D1. A D1 restore must be a separately authorized
operation using the retained backup or D1 Time Travel.

The following steps describe the same infrastructure sequence for operators;
they were not executed here:

1. **Decide and record the target values**: public/admin hostnames, zone, exact
   administrator emails, and which Access applications will protect which
   hostnames. Confirm `PUBLIC_SITE_URL` is the canonical HTTPS origin and that
   `ADMIN_BASE_URL` is the HTTPS admin origin.
2. **Create or identify the resources**: one D1 database, one KV namespace and
   three R2 buckets (`CONTENT_SNAPSHOTS`, `MEDIA_PUBLIC`, `MEDIA_STAGING`). Record
   their IDs/names only in untracked config and in the authorized owner's records.
3. **Apply the migrations** to the D1 database using the admin config, which
   declares `migrations_dir: "../db/migrations"`. The set is
   `0001_initial_schema.sql`, `0002_seed_initial_content.sql`,
   `0003_stable_link_id.sql`, `0004_admin_draft_tracking.sql`,
   `0005_phase4_content_verification.sql`, `0006_phase5_media.sql`,
   `0007_phase6_hardening.sql`, `0008_phase6_seo_copy.sql`,
   `0009_multilingual_content_seed.sql` and `0010_localized_alt_text.sql`. Verify the resulting
   table/row counts before exposing anything.
4. **Configure Access first**: create/confirm applications for the admin custom
   hostname and for every `workers.dev` or preview origin that remains reachable;
   attach exact-email allow policies; collect the AUD values. Keep `workers_dev:
   false` and disable preview URLs where possible.
5. **Prepare the shared secret**: plan to set `ADMIN_REVALIDATION_TOKEN` as a Worker
  **secret** on both Workers through the workflow's temporary JSON secrets file, using the same value and
   never storing it in `vars`. Set or confirm it as soon as each Worker exists and
   before it can serve traffic (steps 6–7), so the revalidation hook is never
   reachable with a missing or mismatched secret.
6. **Deploy the public Worker** from the repository root with the untracked copy
   of `wrangler.deploy.example.jsonc` (for example `wrangler.deploy.jsonc`). Keep
   `ASSETS.run_worker_first: true`, `APP_ENV=production`, and the four bindings
   (`DB`, `PUBLICATION_STATE`, `CONTENT_SNAPSHOTS`, `MEDIA_PUBLIC`).
7. **Deploy the admin Worker** from `admin/` with the untracked copy of
   `admin/wrangler.example.jsonc` (for example `admin/wrangler.jsonc`). Keep
   `ASSETS.run_worker_first: true`, `ALLOW_DEV_AUTH_BYPASS=false`, the exact email
   list, Access settings, all five storage bindings and the `PUBLIC_WORKER` service
   binding to the public Worker's name.
8. **Verify before handing over** using section 6, then record the outcomes in the
   owner handover (`docs/HANDOVER.md`). Until then, keep the deployment labelled
   conditional.

## 6. Post-deploy verification checklist

Record the date, the actor and the observed result for each item. A failed item is
a release blocker unless the owner explicitly accepts the risk in writing.

### 6.1 SEO routes and canonical origin

- `GET /robots.txt` returns `200`, `User-agent: *`, `Allow: /`, and
  `Sitemap: <PUBLIC_SITE_URL>/sitemap.xml` with a public cache header. It must
  **not** return `Disallow: /` or `x-robots-tag: noindex, nofollow` in production.
- `GET /sitemap.xml` returns `200` and contains the six localized public URLs
  `/`, `/en`, `/ar`, `/menu`, `/en/menu` and `/ar/menu`, with absolute HTTPS URLs
  on `PUBLIC_SITE_URL`, `lastmod` derived from the published timestamp, and
  `fr`/`en`/`ar`/`x-default` alternates. It must not contain `localhost`,
  `workers.dev` or a preview hostname, and must not carry `noindex`.
- Public HTML uses `PUBLIC_SITE_URL` for localized `<link rel="canonical">`,
  `hreflang` and social image URLs; only the two real route families (`/` and
  `/menu`) are canonicalizable.
- JSON-LD appears only from a validated published snapshot. Unverified rating,
  review count, price range, coordinates, opening hours and delivery actions must
  remain absent until the owner confirms them with a source.
- A `Disallow: /` robots response or an empty `noindex` sitemap in production means
  `APP_ENV`/`PUBLIC_SITE_URL` were not accepted; fix configuration before indexing.

### 6.2 Headers and asset gating

- Public responses carry CSP, HSTS (outside local environments), `nosniff`,
  referrer, frame, opener and permissions policies. Verify with response headers.
- Public media responses carry `content-type`, an ETag derived from the object's
  SHA-256, and `cache-control: public, max-age=31536000, immutable`.
- Admin pages, APIs and assets carry `cache-control: no-store, max-age=0`,
  `x-robots-tag: noindex, nofollow`, CSP (with nonce for HTML) and HSTS in
  production.
- Unauthenticated requests to an admin page, an `/api` path, a hashed asset URL, a
  private preview and a private media preview do not return protected data.

### 6.3 Publication, private preview and rollback

- Sign in with an allowed email; `/api/me` reports that email and
  `authenticationSource: cloudflare-access`.
- `/preview` shows working-copy content and publication issues; the public site
  still shows the previously published content. No draft field or private fact is
  visible on public pages or in publicly served assets.
- `/api/publication/check` reports readiness; publishing writes a new immutable
  `site-v<N>.json`, advances the pointer, and the public site updates without a
  rebuild. Verify both `/` and `/menu`.
- The service-binding hook accepts the correct token and rejects a wrong token
  (`401`), wrong content type (`400`), oversized body (`413`) and stale version
  (`409`). A transient cache-purge failure must not break publication.
- Rollback to an earlier version restores the public content and records the actor
  in the history views. Retained published snapshots still resolve.

### 6.4 Media upload, finalize and revoke

- Upload a small approved image: browser-side optimization produces the output,
  the server enforces the 15 MB image / 60 MB video caps, accepted MIME types and
  signature/SHA-256 checks; rejected types and oversized files fail clearly.
- Finalization creates an immutable version; draft references update immediately,
  while published snapshots keep the old version until an explicit publication.
  Replacement uploads create a new immutable version in the same family.
- Publishing promotes the referenced objects to `MEDIA_PUBLIC`; staging objects
  remain private until then.
- Archive is reversible via restore; unlink only removes a reference; delete is
  limited to unreferenced assets not present in retained published snapshots.
- Revoke requires an explicit reason and only applies after the asset is unlinked
  and archived. It deletes staging/public objects and asks the public Worker to
  purge the exact immutable URLs; verify those URLs now return `404`. Already
  downloaded or externally cached copies **cannot** be erased — record this
  limitation in the owner handover.
- Video uploads are pre-encoded only (`videoPreprocessing: 'pre-encoded-only'`)
  with a poster; no server-side transcoding or Stream service is involved.

### 6.5 Authentication regression

- Allowed email → admin accessible; unlisted email → refusal; missing/invalid/
  expired/wrong-audience/wrong-issuer assertion → refusal; email-less assertion →
  refusal.
- Spoofed `Cf-Access-Authenticated-User-Email` or `x-dev-admin-email` headers have
  no effect. `ALLOW_DEV_AUTH_BYPASS` is `false`, and no bypass works from a
  non-loopback origin.
- Logout uses the supported `cdn-cgi/access/logout?returnTo=…` flow and returns to
  the admin origin.

### 6.6 Backups and evidence

- Before any migration, publication or deploy, take a local export with the tooling
  in `scripts/backup/` (see `docs/BACKUP-RECOVERY.md`) and keep its command logs.
- Treat `inconclusive` consistency results as "not proven", never as success;
  investigate every `errors` and `unverified` entry.
- Confirm and record who owns running and retaining exports: **no automatic remote
  backup, scheduler, lifecycle rule or retention job exists in this repository**.
- Do not hand-edit a live D1 database using an export; a real restore needs a
  separate explicitly authorized procedure.

### 6.7 Cost posture and observability

The design targets Workers Free, D1 Free, R2 Free and KV Free with two Workers,
one authoritative D1 database, one KV pointer namespace and three R2 buckets per
environment. Current documented allowances (checked 2026-12-02) include 100,000
Workers requests per day per account (10 ms CPU per invocation), D1 5 million
rows read/day, 100,000 rows written/day and 5 GB storage, KV 100,000 reads/day,
1,000 writes/deletes/list operations per day and 1 GB storage, and R2 10 GB-month
storage, 1 million Class A and 10 million Class B operations per month with free
internet egress. Workers/KV quotas are shared at account level, and this workload
must be measured against any other account use. Cloudflare Access Free advertises
up to 50 users. See the [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/),
[KV pricing](https://developers.cloudflare.com/kv/platform/pricing/),
[R2 pricing](https://developers.cloudflare.com/r2/pricing/) and
[Access product pricing](https://www.cloudflare.com/products/access/).

It
deliberately does not use Cloudflare Images, Stream, Workflows, cron/schedulers,
Analytics Engine, Logpush or paid observability. Browser-side image optimization
and pre-encoded video keep paid media features out of the request path. Cloudflare
Access is required for admin protection; its active plan and user count must still
be checked in the account dashboard.

This is a **design target**, not a verified account state. No plan, quota,
invoice, request count, CPU time, egress, bucket size or Access seat count was
measured; none is asserted here. Consumption mechanisms visible in the code are
public renders from D1/R2/KV on every request, immutable caching for public
media, admin pages/APIs/uploads, service-binding calls, D1 revisions and audit
events, and R2 growth from retained snapshots and immutable media versions.
Archiving or unlinking media does not reclaim bytes; only an eligible delete or
explicit revoke removes objects. No retention, lifecycle, pruning or backup
scheduler exists.

Undefined source of truth: the authorized account holder must record the active
plans, request/CPU/error/egress figures, D1/R2/KV sizes and growth, Access plan
and seats, shared-quota effects of other applications, current limits/prices and
any invoice data from the Cloudflare dashboard. Do not copy numbers from another
environment or describe the target posture as already verified.

The application has no application-level metrics, traces, alerting or dashboards.
Safe French error messages intentionally avoid leaking stack traces, JWT, binding
or database details. Admin `GET /api/health` reports only status, environment,
timestamp and binding-presence booleans; admin History is an audit aid, not a
performance monitor. Manual checks available today are binding presence via
`/api/health` and `/api/me`, publication evidence in History and public pages,
`robots.txt`/`sitemap.xml` inspection, unauthenticated admin path probes, local
CI quality gates, the local backup drill, Cloudflare dashboard usage views and,
where authorized, temporary `wrangler tail`. None is continuous monitoring.

### 6.8 Google Business Profile and Search Console

After a real deployment on the verified domain, the owner/operator should:

- align Google Business Profile name (`Peri Peri Grill - Agadir Bay`), verified
  address, phone, hours, `https://<verified-domain>/` and menu URL;
- confirm displayed hours match D1 once the owner has supplied a source;
- replace generated imagery with real, owner-confirmed restaurant photography;
- verify domain ownership in Search Console by DNS TXT, submit
  `https://<verified-domain>/sitemap.xml`, and inspect `/`, `/menu`, `/en`,
  `/en/menu`, `/ar` and `/ar/menu` for canonical URLs, `hreflang` and
  `Restaurant` JSON-LD.

No domain purchase, DNS change, profile edit, submission, indexing or ranking
result was performed or promised here.

`.github/workflows/cd.yml` is manual-only and remains disabled until its repository
variable is explicitly enabled. It now verifies the exact release SHA and CI
result, backs up D1 before migrations, deploys both Workers with the same secret,
and runs public-route and unauthenticated-admin smoke checks. Production also
requires the staging job and configured Environment protections to succeed. Its rollback action
requires explicit per-Worker version IDs and does not roll back D1 or published
content. GitHub Environment reviewers must be configured where the repository
plan supports them; if unavailable, the exact production confirmation remains a
workflow input but is not a substitute for an independent reviewer. None of these
remote steps has been enabled or executed.

## 7. Sign-off record

Production is **not** ready until section 3, section 5 and section 6 are confirmed
against the real account and all human approval gates in
`docs/RELEASE-CHECKLIST.md` are closed with dated evidence. This document intentionally
makes no claim that a deployment, a browser QA pass, a performance measurement, a
cloud resource creation, indexing, ranking or a paid-service activation has
occurred.

## 8. Deployment preparation verification — 2026-12-02

Historical preparation snapshot; the subsequent synchronization and onboarding
changes are recorded in section 9.

### Environment and repository

Filesystem, terminal, GitHub CLI, Wrangler CLI and read-only Cloudflare API calls
worked. The Cloudflare connector was disconnected. The codebase-memory index did
not contain this workspace, so relevant configuration and scripts were read directly.
No application recovery or historical test matrix was repeated.

Authoritative workspace: `C:\Users\elmoc\Documents\PeriPeriGrill-Release-Workspace-20261202-101300`.
Remote: `https://github.com/elmochilyas/periperi.git` (private).
HEAD: `bb9b877a00f83b5e958daef0d48c316830be09f0`.
Actual local branch: `release/peri-peri-grill`, not `main`. GitHub records a
successful push CI run on `main` for that exact commit. The checkout was already
dirty on arrival: CD, both Wrangler templates, this runbook and `scripts/deploy/`.
Those changes were preserved and extended. Node 24.20.0, npm 11.19.0 and installed
Wrangler 4.165.0 were verified. No commit, push or remote deployment was performed.

### Authentication and dedicated account

Interactive Wrangler login succeeded and `whoami` verified the dedicated Peri
Peri Grill account supplied in the handoff. Membership API reports accepted
membership with Super Administrator privileges. Two accounts are accessible;
resource queries were confined to the dedicated account. Account roles and OAuth
scopes are separate: the subscriptions endpoint rejected this OAuth credential,
so payment methods and active billing subscriptions remain unverified.

Observed inventory: zero Workers, zero D1 databases, zero KV namespaces and zero
DNS zones. R2 listing returned error 10042 (R2 must be enabled). Access application
listing returned `access.api.error.not_enabled`. These are setup blockers, not
reasons to create another account. No remote resource was provisioned.

### Exact planned inventory

For each environment `E = staging | production`, reserve the following names.
These are proposed names, not created resources or invented resource IDs.

| Resource | Name / binding | Quantity per environment |
| :--- | :--- | :--- |
| Public SSR Worker | `periperigrill-public-E` | 1 |
| Protected admin Worker | `periperigrill-admin-E` | 1 |
| Shared D1 | `periperigrill-E`, binding `DB` | 1 |
| Shared KV | `periperigrill-publication-state-E`, binding `PUBLICATION_STATE` | 1 |
| Snapshot R2 | `periperigrill-content-snapshots-E`, binding `CONTENT_SNAPSHOTS` | 1 |
| Published media R2 | `periperigrill-media-public-E`, binding `MEDIA_PUBLIC` | 1 |
| Private upload R2 | `periperigrill-media-staging-E`, binding `MEDIA_STAGING` | 1 |
| Admin service binding | `PUBLIC_WORKER` -> public Worker in E | 1 |
| Admin Access application / exact-email allow policy | Admin hostname in E | 1 each |
| Shared secret | `ADMIN_REVALIDATION_TOKEN`, identical on both Workers in E | 2 placements |

Total: four Workers, two D1 databases, two KV namespaces, six R2 buckets, two
service bindings and four secret placements. Corrected Access total: three applications and four policies, including the staging website (section 9).
Use different shared-secret values between environments. Public and admin both
bind D1/KV/snapshots/published media; only admin binds private uploads and service.
Proposed origins are `periperigrill.ma`, `admin.periperigrill.ma`,
`staging.periperigrill.ma` and `admin-staging.periperigrill.ma`.

D1/KV and, after R2 subscription approval, buckets can be provisioned before domain
purchase. Secret generation and account/Access planning do not require the domain.
This application's public-origin validation rejects workers.dev, so the complete
staging deployment and live smoke checks require a controlled custom domain.
Both templates explicitly disable workers.dev and preview URLs.

### Billing and limits

Current official documentation gives Workers Free 100,000 requests/day and 10 ms
CPU/request; actual SSR/JWT workload CPU must be measured after authorized staging.
D1 Free includes 5 million rows read/day, 100,000 rows written/day and 5 GB total,
but **500 MB per database**, ten databases and seven days of Time Travel.
KV includes 100,000 reads/day, 1,000 writes/day, 1,000 deletes/day, 1,000 lists/day
and 1 GB. R2 Standard includes 10 GB-month, one million Class A and ten million
Class B operations monthly, with free egress. Free allowances are shared across
account environments, not multiplied by bucket or Worker count. Access Free
supports up to 50 users. See the pricing sources in section 6.7 and
[D1 limits](https://developers.cloudflare.com/d1/platform/limits/).

R2 requires subscription checkout and a billing payment method; usage above its
Standard free tier is billable. No subscription or payment was activated here.
The account holder must approve this usage-based billing commitment personally.
Zero monthly hosting cost is a target, not a guarantee. The domain is a separate
annual cost. Sources: [R2 setup](https://developers.cloudflare.com/r2/get-started/),
[subscription requirements](https://developers.cloudflare.com/changelog/post/2026-11-25-activate-pay-as-you-go-cli-mcp/),
[billing permissions](https://developers.cloudflare.com/billing/understand/faq/).

### Domain and minimum client actions

On 2026-12-02 Cap Connect's live search reported `periperigrill.ma` available at
118 MAD. Its [price table](https://www.capconnect.com/noms-de-domaine) lists both
registration and renewal at 118 MAD/year; advertised rates are HT (excluding tax).
Availability can change before purchase. No cart item or purchase was created.
Purchase/search URL: <https://client.capconnect.com/cart.php?a=add&domain=register>.

Client instructions:

1. Register the domain in your own name or your business's name at the purchase
   link. Confirm the final tax-inclusive total before paying. Domain only is
   sufficient for this hosting plan.
2. Supply your name/business details, email, telephone and billing address. Supply
   the Morocco-based administrative contact's valid postal address and email.
   Upload identity/business documentation only if requested in Cap Connect's
   secure client area (CIN/residence card, passport, or company RC/ICE as applicable).
3. Provide the email that should own the Cloudflare account and access the admin.
   Accept the invitation when the operator sends it; verify your email and secure
   your account. Do not share passwords.
4. Review and approve the R2 subscription and enter the payment method yourself
   when ready. The operator handles configuration after authorization.

Sources: [registration fields](https://client.capconnect.com/register.php),
[.ma conditions](https://support.capconnect.com/knowledgebase/conditions-nom-de-domaine-ma),
[identity documents](https://support.capconnect.com/knowledgebase/document-identite).
The operator's invitation procedure is account Members > Invite members > client
email > account-scoped role > Invite. A verified Super Administrator sends it;
the client accepts by email. For client ownership, agree an account-wide Super
Administrator role explicitly. Routine restaurant editing needs only Access
allowlisting, not a Cloudflare account role. No invitation was sent.
[Official membership procedure](https://developers.cloudflare.com/fundamentals/manage-members/manage/).

### CD changes and verification

Existing local deployment implementation was retained. This pass fixed GitHub's
CI response field (`head_branch`, not `branch`); added explicit preview disabling,
configuration validation, staging/production D1/KV/hostname separation checks,
rollback Worker-name guards and stronger admin smoke checks (page/API/health,
preview and a real built static asset). Redirects must lead to the configured
Access login. CI now runs the local deployment regression suite.

Manual dispatch, fail-closed enable flag, exact SHA/CI checks, production and
migration confirmations, staging-before-production, concurrency serialization,
D1 backup retention before migrations, shared-secret deployment and explicit
two-Worker rollback remain in place. Worker rollback is not atomic across both
Workers and does not restore database or media state. Record both prior Worker
version UUIDs before each release and use only schema-compatible rollback targets;
if the second deploy fails, keep the failed run evidence and use the manual
rollback operation. A first deployment has no previous version to roll back to.

Passed: `node scripts/deploy/verify-local.mjs` (valid config, nine invalid config
cases, YAML/gate/order assertions, mocked Access success and exposed/redirect
failure cases); script lint; `git diff --check`; both full builds with synthetic
staging bindings; both Wrangler deploy dry runs; generated staging config checks.
Astro reported zero errors/warnings and two existing hints. No live smoke tests,
migrations, backups, rollbacks or deployments were run. Build log:
`.artifacts/deploy-preparation-validation.log` (ignored). Local copied configs were
restored; generated dist output contains synthetic staging settings and must be
rebuilt for the eventual real target.

GitHub currently has no `ENABLE_REMOTE_DEPLOY` variable and no staging/production
environments. These local scripts are not present in the old verified commit;
after authorized review/commit/push, select the new exact SHA only after its CI
passes. Do not claim the old CI run validates these new changes. Before enabling
CD, configure environment secrets/variables, Access, migration review and restore
ownership, and required reviewers if supported by the private repository's plan.
Remote permissions/bindings, runtime CPU and authenticated publication/media QA
remain unverified.

### Historical authorization boundary (superseded by section 9)

Request one consolidated decision to (a) commit/push the reviewed local changes,
(b) let the client purchase the domain and approve R2 billing, (c) invite the client
with the agreed role/email, and (d) provision the inventory and configure Access,
GitHub environments/secrets and DNS in the existing dedicated account. Keep CD
disabled and require a separate explicit decision before any staging or production
deployment. None of these next actions is authorized by this preparation report.


## 9. Release synchronization and client onboarding — 2026-12-02

This section supersedes the earlier preparation authorization boundary. Commit and
push of reviewed deployment changes are now authorized; provisioning, invitations,
billing activation, deployment secrets, DNS changes and deployments remain forbidden.
`ENABLE_REMOTE_DEPLOY` is unset on GitHub. No client email has been supplied.

### Corrected Access design and automated staging authentication

| Private hostname | Proposed Access application | Policies | Audience use |
| :--- | :--- | :--- | :--- |
| `staging.periperigrill.ma` (all paths) | `periperigrill-staging-website` | Allow exact approved reviewer emails; separate Service Auth policy including only the dedicated staging website smoke token | Its own generated AUD; record separately; never use as admin `CF_ACCESS_AUD` |
| `admin-staging.periperigrill.ma` (all paths) | `periperigrill-staging-admin` | Allow exact staging administrator emails | Generated staging admin AUD -> staging `CF_ACCESS_AUD` |
| `admin.periperigrill.ma` (all paths) | `periperigrill-production-admin` | Allow exact production administrator emails | Generated production admin AUD -> production `CF_ACCESS_AUD` |

Total: **three separate self-hosted Access applications and four policies**.
Do not use a wildcard parent application, Everyone allowlist, Bypass rule or Service
Auth policy on either admin application. Public production `periperigrill.ma` has
no Access login gate. Every private hostname includes pages, assets, APIs and media.
Do not attach additional private aliases without equivalent protection. All Workers
keep workers.dev and version preview URLs disabled. R2 buckets remain private:
no r2.dev public access or public bucket custom domains, including staging media.

After explicit provisioning authorization, create a service token named
`periperigrill-staging-website-smoke` with a bounded lifetime (proposed 30 days),
record its expiry and assign only that token to the website Service Auth policy.
Store its Client ID and Client Secret as GitHub **staging Environment secrets**
`STAGING_ACCESS_CLIENT_ID` and `STAGING_ACCESS_CLIENT_SECRET`. Rotate before expiry
and revoke it when unused. No token was created and no secrets were configured.

The smoke script first probes staging without credentials and requires login/refusal,
then sends `CF-Access-Client-Id` and `CF-Access-Client-Secret` only to the exact staging
website origin. Redirects are never followed. Admin denial probes carry neither
header, and production website probes carry no staging credentials. Never reuse the
revalidation secret for Access. The existing admin gate still requires an Access
JWT with its own issuer/AUD and an exact allowed human email; service tokens are not
an administrator identity. Authenticated admin editing/publication/media QA remains
a separate human sign-in check before production approval.

Source: [Access service tokens](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/).

### Client invitation — prepare only

Operator, after receiving the permanent email and explicit invitation approval:

1. Open [Cloudflare Members](https://dash.cloudflare.com/?to=/:account/members),
   select **Peri Peri Grill**, and verify the account identifier against the handoff.
2. Select Invite members; enter only the confirmed client email.
3. Add a permission policy scoped to **this entire account only**, with
   **Super Administrator - All Privileges**. Do not select an organization-wide
   scope, another account, or a wildcard across accounts.
4. Review the account, email, role and scope; send the invitation only when authorized.
5. Verify that the membership changes from Pending to Accepted after the client acts.

Client:

1. Open the Cloudflare invitation email and follow its unique acceptance link.
   Sign in or create a Cloudflare user using the **same invited email**, and verify it.
2. Accept the invitation to **Peri Peri Grill**. Do not create another hosting account.
3. Open [the dashboard](https://dash.cloudflare.com/) and select Peri Peri Grill;
   enable two-factor authentication and keep recovery codes privately.
4. Tell the operator acceptance is complete. If the invitation expired, ask the
   operator to resend it from Members; do not forward passwords or recovery codes.

The actual acceptance URL is generated with the invitation and cannot be known
before it is sent. Account dashboard links alone do not accept an invitation.
[Official member procedure](https://developers.cloudflare.com/fundamentals/manage-members/manage/).

### Client R2 activation — client performs billing actions

After accepting membership, open [R2 Overview](https://dash.cloudflare.com/?to=/:account/r2/overview)
and confirm the selected account is **Peri Peri Grill**. Select the R2 subscription
checkout/activation option. Review Standard storage allowances and metered prices;
enter your own billing details/payment method, accept the displayed terms and
confirm activation yourself. Keep Workers and the DNS zone on Free; do not select
an unrelated paid plan. Stop and ask the operator if the checkout differs from the
reviewed pricing. Tell the operator when R2 Overview shows it is enabled.

Verified account evidence on this pass: accepted Super Administrator membership;
zero Workers/D1/KV; R2 error 10042 (not enabled); Access reports not enabled. OAuth
returned 403 for subscriptions and notification availability/policies, so **existing
billing profiles, payment methods and alert settings are not verified**. The checkout
instructions are platform documentation, not an observed client checkout.
[Official R2 setup](https://developers.cloudflare.com/r2/get-started/),
[R2 prices](https://developers.cloudflare.com/r2/pricing/).

### Final resource settings

Use section 8's environment-suffixed names unchanged. Enter only identifiers returned
by actual provisioning into untracked configs and authorized GitHub environments.
The zero/UUID-shaped values in `verify-local.mjs` are explicitly synthetic local-test
fixtures, never claimed as provisioned IDs. Within each environment both Workers
share D1/KV/snapshots/published-media and the revalidation secret; private uploads and
`PUBLIC_WORKER` belong only to admin. Generate two different high-entropy revalidation
secrets, one per environment, each deployed identically to its public/admin pair.
The staging website Access token is a third, independent credential.

Templates now declare true Worker Custom Domains (`custom_domain: true`, bare
hostname). Cloudflare creates their DNS/certificates during a future authorized
attachment/deployment; templates do not require fabricated origin IP addresses.
Service-bound admin-to-public revalidation uses the application's shared secret,
independently of browser Access sessions. Apply Access before exposing private
hostnames and verify coverage before enabling CD.

### Monitoring and low-cost operation

Keep Workers Free, D1/KV free allowances, R2 **Standard**, and Access Free within its
user allowance. Do not enable paid Images, Stream, Logpush or other add-ons. If
staging exceeds Free CPU limits, record the measured failure and investigate or
request a separate paid-plan decision; never auto-upgrade.

Operator reviews Workers & Pages > each Worker > Metrics (requests/errors/CPU),
D1 database metrics (rows read/written/storage), KV usage and R2 storage/Class A/B
usage across both environments. Check daily during the first staging week, then
weekly and after imports/media uploads. Client checks monthly invoices and billing
emails. Retained media/snapshots count toward storage; no automatic deletion of
recovery data is approved.

After R2 activation, the client/operator can inspect Manage Account > Billing >
Billable Usage and create account-wide budget alerts. Proposed thresholds: USD 1
and USD 5, recipients client plus operator, subject to the thresholds accepted by
the UI. Confirm saved recipients and any default alert instead of assuming one
exists. These are notifications, not caps; usage reporting can lag. The account's
actual alert availability and saved policies could not be read through OAuth.
Product-specific Notifications options depend on plan/product eligibility; do not
assume every free account offers them. Workers/Durable Objects spending controls
are product-specific and do not impose an R2 or account-wide guaranteed maximum.

Sources: [budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/),
[usage billing](https://developers.cloudflare.com/billing/understand/usage-based-billing/),
[Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/),
[R2 metrics](https://developers.cloudflare.com/r2/platform/metrics-analytics/).

### Domain connection procedure — no changes yet

1. Obtain confirmation that the client owns `periperigrill.ma`, registrar access
   through an approved delegation method, and a full current DNS export. Ask whether
   email is in use and identify its provider. Preserve MX priorities, SPF, all DKIM
   selectors, DMARC, mail/autodiscover records, verification TXT, CAA and existing
   subdomains. The automatic Cloudflare scan is not a complete backup.
2. After DNS authorization, select the dedicated account, Onboard a domain, enter
   `periperigrill.ma`, choose Free and import/reconcile the records. Keep mail hosts
   DNS-only and retain the provider's actual values. Record the exact assigned
   Cloudflare nameservers; do not guess them.
3. If old DNSSEC/DS is active, follow the DNSSEC migration procedure before changing
   nameservers to avoid validation failures. Save the old nameservers and zone.
4. In Cap Connect: Espace Client > Domaines > periperigrill.ma > Serveurs DNS >
   Utiliser des serveurs de noms personnalisés. Replace the old nameservers with
   exactly those assigned by Cloudflare, then save. This changes DNS hosting, not
   the registrar or domain ownership. The operator handles it after authorization.
5. Wait for Cloudflare's zone to become Active. Verify authoritative/public DNS and
   existing mail delivery. Re-enable DNSSEC with Cloudflare's generated DS at the
   registrar once the transition is stable; verify validation.
6. Configure the three Access applications before making private hosts reachable.
   At the separately authorized deployment stage, use the committed Custom Domain
   configs to attach the four origins, or Workers & Pages > Worker > Settings >
   Domains & Routes > Add > Custom Domain. Resolve pre-existing conflicting records
   deliberately. Verify TLS, application origins and private-host denial; retain
   workers.dev/preview disabling. Do not introduce a `www` alias without deciding
   its redirect and Access requirements first.

Sources: [Cloudflare full DNS setup](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/),
[Cap Connect nameservers](https://support.capconnect.com/knowledgebase/changer-serveurs-dns-nom-de-domaine/),
[Worker Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

### Remaining inputs and authorizations

Client inputs: permanent owner email, explicit invitation approval, domain purchase
confirmation/legal owner, admin/reviewer email lists, billing activation confirmation,
existing mail provider/DNS export, and billing notification recipients.

## 10. Active domain correction — 2026-12-04

The active Cloudflare zone and deployment target are `periperi.ma` in the dedicated
Peri Peri Grill account. The current hostname map is:

| Role | Active hostname |
| :--- | :--- |
| Production public | `https://periperi.ma` |
| Production `www` alias | `https://www.periperi.ma` → 301 to `https://periperi.ma` |
| Production admin | `https://admin.periperi.ma` |
| Private staging public | `https://staging.periperi.ma` |
| Private staging admin | `https://admin-staging.periperi.ma` |

Application seed data, admin SEO preview text, analytics URL parsing and canonical-URL
tests use `periperi.ma`. The production Worker template attaches the `www` custom
domain only for `DEPLOY_ENV=production` and redirects it to the canonical origin;
staging does not attach or expose that production alias. Sections 8 and 9 retain
their dated pre-correction domain and authorization records as historical evidence.

Separate authorizations remain necessary for the invitation, client-performed R2
billing, remote D1/KV/R2/Access/service-token provisioning, GitHub environment/secrets
configuration, DNS changes, CD enablement, staging deployment and production release.
Do not infer them from the authorization to commit and push this preparation.


### Final local verification for synchronization

Reviewed changes are limited to deployment workflows/configuration, deployment
verification scripts and this runbook. No application source, migration SQL,
production content or content-approval record changed. The complete automated
suite passed: **121 tests in 11 files**. Local D1 migrations, lint, privacy scan,
i18n/SEO/CD checks, both application builds, artifact inspection and both Wrangler
dry runs passed. Full and production-only dependency audits reported zero
vulnerabilities. Synthetic staging builds/dry runs also passed with the new Custom
Domain configurations. The deployment regression tests cover nine invalid configs
and seven smoke scenarios, including credential isolation and exposed staging.

GitHub's CD workflow definition is registered as `active`; the **remote deployment
gate is disabled** because `ENABLE_REMOTE_DEPLOY` is unset. There is no push/PR CD
trigger. This work does not toggle the workflow state or enable the variable.
The subsequent push runs CI only. Actual remote commit and CI outcomes must be
reported from GitHub after the push, not inferred from these local results.
