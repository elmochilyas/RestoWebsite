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
| `${PUBLIC_HOSTNAME}` | Public route pattern | Public custom hostname pattern, e.g. `${PUBLIC_HOSTNAME}/*` in the `routes` block. |
| `${ADMIN_HOSTNAME}` | Admin route pattern | Admin custom hostname pattern, e.g. `${ADMIN_HOSTNAME}/*`. |
| `${CLOUDFLARE_ZONE_NAME}` | Both route blocks | The zone that owns both hostnames. |
| `${ADMIN_DATABASE_NAME}`, `${ADMIN_DATABASE_ID}` | Public Worker D1 (`DB`) | Name and ID of the D1 database the public Worker reads. |
| `${ADMIN_D1_NAME}`, `${ADMIN_D1_ID}` | Admin Worker D1 (`DB`) | Name and ID of the same authoritative D1 database; both Workers must point to the **same** database. Migrations come from `../db/migrations`. |
| `${PUBLICATION_STATE_KV_ID}` | Both Workers (`PUBLICATION_STATE`) | The same KV namespace that holds the small `current` publication pointer. D1 remains authoritative if the two disagree. |
| `${CONTENT_SNAPSHOTS_BUCKET}` | Both Workers (`CONTENT_SNAPSHOTS`) | R2 bucket holding immutable `site-v<N>.json` snapshots. |
| `${MEDIA_PUBLIC_BUCKET}` | Both Workers (`MEDIA_PUBLIC`) | R2 bucket holding published immutable media at `public/media/...` keys. |
| `${MEDIA_STAGING_BUCKET}` | Admin Worker only (`MEDIA_STAGING`) | R2 bucket holding private upload bytes before publication. |
| `${PUBLIC_WORKER_NAME}` | Admin service binding (`PUBLIC_WORKER`) | The public Worker's **name** (the template deploys `periperigrill-public`), not a URL. Used for revalidation and media revocation calls. |
| `${PUBLIC_SITE_URL}` | Both Workers | The single canonical HTTPS origin. Production validation rejects HTTP, `localhost`, `127.0.0.1`, `[::1]`, any `*.workers.dev` host, credentials, and any path other than `/`. It drives canonical URLs, JSON-LD, `robots.txt` and `sitemap.xml`. |
| `APP_ENV` | Both Workers | Set to `production` for both. Missing/unknown values fail closed as production; only explicit `local`, `dev` or `development` relax anything. |
| `ADMIN_BASE_URL` | Admin Worker | Full HTTPS origin of the admin site. Required in production; a loopback URL is the only case in which a dev bypass can even be considered, and production forbids it entirely. |
| `${ADMIN_ALLOWED_EMAILS}` | Admin Worker | Comma-separated **exact** administrator email addresses, normalized to lowercase. Wildcards and malformed addresses are rejected at startup; an empty list fails closed. Example placeholder only: `owner@example.com`. |
| `${CF_ACCESS_TEAM_DOMAIN}` | Admin Worker | The Cloudflare Access team domain (a scheme, if pasted, is stripped). The issuer is `https://<team domain>` and JWKS is fetched from `https://<team domain>/cdn-cgi/access/certs`. |
| `${CF_ACCESS_AUD}` | Admin Worker | The exact AUD claim the admin Worker must accept. It must match the Access application(s) actually guarding the requests that reach the Worker; a mismatch fails closed and is safer than an overly permissive setting. |
| `ADMIN_REVALIDATION_TOKEN` | **Both** Workers, as a Worker **secret** | One identical shared value set with `wrangler secret put ADMIN_REVALIDATION_TOKEN` on each Worker. Never place it in `vars` or a client bundle. Guards `POST /__admin/revalidate`. |
| `DEFAULT_LOCALE=fr`, `ALLOW_DEV_AUTH_BYPASS=false` | Both / Admin | Fixed production values from the templates. Do not change them. |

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

The public site itself must stay public. The only privileged public-Worker path is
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

## 5. Deployment order — documented, not executed

> **Proposed runbook only.** None of the following steps was performed as part of
> this work. Adapt commands to your Wrangler version and account permissions;
> obtain explicit authorization before running any of them.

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
   **secret** on both Workers with `wrangler secret put`, using the same value and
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
one authoritative D1 database, one KV pointer namespace and three R2 buckets. It
deliberately does not use Cloudflare Images, Stream, Workflows, cron/schedulers,
Analytics Engine, Logpush or paid observability. Browser-side image optimization
and pre-encoded video keep paid media features out of the request path. Cloudflare
Access is required for admin protection; its plan and seat terms are
account-specific and must be checked in the dashboard.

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

`.github/workflows/cd.yml` is manual and disabled by default. It uses
`workflow_dispatch`, exact release strings, `main`-ref and environment gates, but
its deploy jobs only echo placeholders. It does not enforce GitHub reviewers,
exact-SHA smoke tests, backup checks, code rollback or deployed auth checks.
A private Free-tier repository may not support required environment reviewers,
so the manual dispatch gate is the documented safeguard until CD is implemented
and rehearsed. Proposed code rollback (`npx wrangler rollback` on the affected
Worker) and content rollback (admin `/publication` or
`POST /api/publication/rollback`) are documented procedures, not executed steps.

## 7. Sign-off record

Production is **not** ready until section 3, section 5 and section 6 are confirmed
against the real account and all human approval gates in
`docs/RELEASE-CHECKLIST.md` are closed with dated evidence. This document intentionally
makes no claim that a deployment, a browser QA pass, a performance measurement, a
cloud resource creation, indexing, ranking or a paid-service activation has
occurred.
