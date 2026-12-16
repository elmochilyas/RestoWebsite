# Architecture

## Architecture

The repository contains two applications:

- **Public site** — Astro server output served through a Cloudflare Worker. Each request renders from a validated immutable R2 snapshot selected by authoritative D1 publication state with a non-authoritative KV cache, so a verified publication appears without a rebuild. The hardcoded legacy catalog is only a bootstrap fallback; private draft data, administrator identities, audit records, and unpublished facts are never sent to readers.
- **Admin site** — a separate Astro/Cloudflare Worker under `admin/`, protected by Cloudflare Access and an exact-email administrator allowlist. It edits the D1 working copy, provides a protected private preview, validates publication readiness, and promotes changes only after an immutable R2 snapshot and pointer move succeed.

Content is seeded from the typed source files in `src/content/` into D1. After deployment, D1 is the source of truth for admin content; R2 stores immutable published snapshots and media; KV holds the small public pointer to the current snapshot.

No production hostname, Cloudflare account ID, bucket name, Access AUD, or administrator email is hardcoded. Production fails closed until those values are provided.

## Cost posture

The default target stays inside the free tiers: Workers Free, D1 Free, R2 Free, and KV Free. Workers Paid, Cloudflare Images, Cloudflare Stream, and other paid services are intentionally disabled. No deployment or paid-service activation is performed by this repository’s checks.

## Authentication and authorization

- Cloudflare Access is the only production identity provider.
- The admin Worker verifies `Cf-Access-Jwt-Assertion` on every page, asset, and API request using RS256/JWKS, issuer, audience, expiry, and not-before checks.
- Spoofable identity headers such as `Cf-Access-Authenticated-User-Email` and development bypass headers are stripped before the request reaches the application and are never trusted.
- Access is granted only to exact email addresses listed in `ADMIN_ALLOWED_EMAILS`; wildcard domains are rejected.
- Missing, invalid, expired, wrong-audience, wrong-issuer, or email-less assertions are rejected with safe French errors.
- Development bypass is only possible with an explicit loopback `ADMIN_BASE_URL` in a non-production environment. It is impossible in production.
- The app keeps no independent sessions or passwords and sets no authentication cookies. Cloudflare Access owns session lifetime and logout.

## Admin dashboard

The FR/EN/AR dashboard includes:

- Overview with real seeded D1 metrics, recent activity, and links to the working tools.
- Menu management for categories, dishes, labels, stable IDs, ordering, image references, availability, archive/restore, variant prices, and variant lifecycle.
- A featured-dish editor that requires exactly four eligible dishes and explains ineligible candidates.
- A protected private preview rendered from the working copy, with publication issues shown before commit.
- Publication controls with a preflight check, explicit publish action, version history, and verified rollback.
- Audit/history views showing verified actor identity, action, target, outcome, and timestamp.
- Responsive desktop sidebar, mobile navigation, active states, clear focus styles, and empty/coming-soon states.
- Safe session-expired, unauthorized, and configuration-missing screens.
- Supported Cloudflare Access logout links using `cdn-cgi/access/logout?returnTo=…`.

Media uploads and optimization, content/SEO/restaurant editors, previews, publication and rollback are implemented. Backup/export tooling and production handover notes live in `scripts/backup/` and `docs/`. Settings displays live session identity, authentication mode, environment and available capabilities; no paid service is enabled.

## Representative APIs

The admin Worker exposes authenticated REST-style APIs under `/api`:

| Endpoint | Purpose |
| :--- | :--- |
| `GET /api/me`, `GET /api/overview`, `GET /api/health` | Identity, capabilities, grouped overview metrics, and safe binding status. |
| `GET /api/menu`, `GET /api/menu/:id` | Working-copy menu list and dish detail with revisions. |
| `GET|POST /api/categories`, `PATCH|PUT /api/categories/:id`, `POST /api/categories/:id/archive|restore`, `PUT /api/categories/reorder` | Category management. |
| `POST /api/dishes`, `PATCH /api/dishes/:id`, `POST /api/dishes/:id/archive|restore`, `PUT /api/dishes/reorder` | Dish management. |
| `POST /api/variants`, `PATCH /api/variants/:id`, `POST /api/variants/:id/archive`, `PUT /api/variants/reorder` | Price and variant management. |
| `GET|POST /api/featured` | Homepage featured selection. |
| `GET /api/preview` | Protected draft preview. |
| `GET /api/publication/check`, `GET /api/publication/history`, `POST /api/publication/publish`, `POST /api/publication/rollback` | Publication lifecycle. |
| `GET /api/history` | Audit history. |

Money is entered as a human-readable MAD string and stored only as integer minor units. Mutations use strict Zod contracts with unknown-field rejection, exact/optimistic versions, same-origin JSON-only guards, and safe 400/401/403/404/405/409/422/500/503 error codes. All admin responses use private cache headers, no CORS, no reflected input, and consistent safe error codes. Every admin page, asset, API path, and protected preview is covered by the same Worker-level gate.

The public Worker renders from the validated snapshot contract, which deliberately excludes private fields such as `unverifiedFacts`, audit events, actor emails, correlation IDs, and publication internals. Draft rows are never read by public pages.

## Content verification

Facts that the owner has not confirmed remain unpublished. Structured data omits rating, review count, price range, coordinates, opening hours, and delivery actions until verification. Static public copy also avoids presenting unverified rating and opening hours as fact. Images generated for layout purposes are treated as placeholders, not verified restaurant photography.

## Phase 6 hardening

- Public Worker responses receive CSP, HSTS outside local environments, `nosniff`, referrer, frame, opener and permissions policies.
- `robots.txt` and `sitemap.xml` are SSR endpoints derived from the configured production origin; static crawl files are not published. English is the default at `/` and `/menu`; the six canonical localized URLs are (`/`, `/fr`, `/ar`, `/menu`, `/fr/menu`, `/ar/menu`) with fr/en/ar/x-default alternates. Existing `/en` and `/en/menu` links remain compatible English aliases; local/non-production fails closed with `Disallow: /` and an empty sitemap.
- SEO copy, social copy, canonical paths and structured data stay inside the existing draft → preview → publish → rollback workflow. Unverified claims are never promoted into JSON-LD.
- Immutable media can be unlinked or archived; permanent public-object removal requires an explicit revoke, which also purges the exact immutable URLs. Already downloaded copies cannot be recalled.
- Admin mutations enforce streamed body limits even without `Content-Length`, exact JSON content type, origin checks, and optimistic versions.
- Local quality gates include migrations, unit/integration tests, `npm audit --omit=dev`, privacy scanning, build, static artifact inspection, multilingual CLS and rendered SEO/GEO checks. See `docs/PRODUCTION.md`, `docs/HANDOVER.md`, `docs/BACKUP-RECOVERY.md` and `docs/VERIFICATION.md`.

These checks are local evidence for future changes. The current deployed architecture
uses the configured Cloudflare Access boundary and production bindings; release and
runtime evidence are recorded in `docs/CLIENT-HANDOVER.md` and `docs/CLEANUP-REPORT.md`.


## Translation lifecycle

French is the source language. Prices, availability and stable entity IDs are shared.
EN/AR text records retain source revision/hash and explicit review status; source
changes invalidate affected approvals. Interface language and editing language are
independent. Human review and locale publication are separate gates. Arabic pages
use RTL and self-hosted Arabic fonts. Public routes read only published snapshot
translations; unsupported and unpublished locales return 404/noindex. Legacy
content adapters and original assets remain for bootstrap and snapshot compatibility.
