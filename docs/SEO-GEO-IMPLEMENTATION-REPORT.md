# Peri Peri Grill — SEO, GEO and Local Visibility Implementation Report

**Date:** 14 December 2026 (Africa/Casablanca)
**Site:** [periperi.ma](https://periperi.ma/)
**Repository:** `C:\Users\elmoc\Desktop\RestoWebsite`

## Executive summary

This pass implemented the requested SEO, GEO, local-visibility and performance safeguards while preserving the existing visual design, media treatment, authentication/admin surfaces and publication model.

The main implementation is published-snapshot-driven menu structured data. A published menu now contributes `MenuSection`, `MenuItem` and `Offer` nodes with stable IDs, MAD pricing, availability, verified images and exact published names/descriptions. Items with unconfirmed prices, unavailable items, draft data or unverified images are excluded from the relevant machine-readable fields. The homepage and menu page also pass the published catalog through the existing layout/schema path, and the menu page exposes its editable SEO description as visible supporting copy.

The public map CSP was narrowed to the actual Google Maps host used by the iframe (`https://www.google.com`). The reviewed release passed GitHub CI and was deployed to the existing production public and admin Workers. The live map was then visually checked and rendered successfully, with a direct Google Maps/directions fallback still visible.

## Scope and evidence boundaries

Evidence combines source inspection, local build/test output, a read-only HTTP check of the live site, live browser checks, authenticated Wrangler deployment output, authenticated Google-services checks and Lighthouse lab runs against the homepage. The original implementation did not authenticate Search Console, Google Business Profile or GA4; the final operational verification is recorded in [docs/GOOGLE-SERVICES-SETUP-REPORT.md](GOOGLE-SERVICES-SETUP-REPORT.md).

The structured-data approach follows Google’s localized-version guidance—reciprocal alternates and visible language remain part of the existing page model—and the Schema.org `Menu` model’s `hasMenuSection`/`hasMenuItem` relationships. See [Google localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions) and [Schema.org Menu](https://schema.org/Menu).

## Environment status

| Environment | Status | Evidence boundary |
|---|---|---|
| Local worktree | Release checks pass. The implementation and report are present locally; production configs are stored outside the repository. | Full tests/builds/lint/privacy/artifact/audit/dry-run were run locally. The dry-run used local bindings and did not upload. |
| Staging | Not deployed or smoke-tested. | The checked-in CD workflow is intentionally a manual release template and currently stops after credential checks; no staging credentials or endpoint were supplied. |
| Production | Deployed and verified. | Final public Worker version `7d05045a-bec8-44bc-afc1-9cd0421837ee`; protected admin Worker version `38e7cf5c-8d52-4a52-b3d0-35c485210f5b`. Six localized URLs return HTTP 200 with the enriched graph and narrowed CSP. |

The production locale state was preserved rather than changed during validation: French, English and Arabic routes are already published in the live snapshot and the sitemap contains six URLs. No translation was promoted or republished by this task. Human approval provenance for English/Arabic remains an owner/admin responsibility.

## Final release record

- **Release commit:** `e2b951ac622a0b06aef2cd9d59df4e3c78b57232` (`feat: finalize SEO and GEO release safeguards`).
- **GitHub CI:** successful for the exact release SHA; run [49302992203](https://github.com/elmochilyas/RestoWebsite/actions/runs/49302992203). The run completed all privacy, i18n, lint, migration, test, audit, build, artifact and dry-run steps. GitHub emitted only a Node.js 20 action-runtime deprecation annotation; it did not fail the run.
- **Final technical-polish commit:** `a6abf3188c59a02c9baea7d131e54ac94fb962b2` (`fix: align visible control names`). Its exact-SHA CI run [49315876152](https://github.com/elmochilyas/RestoWebsite/actions/runs/49315876152) passed the same complete gate before deployment.
- **Media verification correction:** `c1610e141ab1cc3de2edc531db6ee818d3735b0f` (`fix: persist verified media provenance`). Its exact-SHA CI run [49396299357](https://github.com/elmochilyas/RestoWebsite/actions/runs/49396299357) passed the complete gate before the admin deployment.
- **Production deployment:** completed with the existing authenticated Cloudflare Wrangler session and the protected local production configs. No new Worker, database, KV namespace or R2 bucket was created.
- **Follow-up documentation:** this report is updated after production verification; its documentation-only follow-up remains separate from the deployed Worker code revision.

## Implemented changes

### Structured data and on-page SEO

- Extended the existing published `FastFoodRestaurant`/`Menu` graph with:
  - `servesCuisine` for peri-peri chicken, grilled chicken, burgers and wraps.
  - `sameAs` for validated HTTP(S) Instagram/Facebook links when present in the published restaurant snapshot.
  - `MenuSection` nodes for published categories.
  - `MenuItem` nodes with stable menu URL fragments.
  - `Offer` nodes with `priceCurrency: "MAD"`, `InStock` availability and exact confirmed variant prices.
  - verified menu-item image URLs only.
- Kept structured data gated to `source === "published"`; draft/legacy/bootstrap data cannot enrich public JSON-LD.
- Added a regression test for category/item/offer relationships, confirmed MAD pricing and verified image handling.
- Passed the published menu catalog through `HomePageView`, `MenuPageView`, `Layout` and `RestaurantSchema`.
- Added the editable `site.seo.menu.description` beneath the menu heading so the primary menu page has visible, localized supporting copy rather than relying only on metadata.
- Preserved the visible, source-linked review excerpts and display-only Google rating summary, but removed `aggregateRating` from the restaurant JSON-LD. Google’s [Local Business structured-data guidance](https://developers.google.com/search/docs/appearance/structured-data/local-business) limits that property to sites that capture reviews about other local businesses, and the [review snippet guidance](https://developers.google.com/search/docs/appearance/structured-data/review-snippet) excludes self-serving local-business review markup.

Post-deploy parsing of all six routes found 10 `MenuSection` nodes, 54 `MenuItem` nodes and 75 nested `Offer` nodes per route. Every emitted offer had `priceCurrency: "MAD"`, a numeric confirmed price and `https://schema.org/InStock` availability. The restaurant graph no longer emits a self-serving aggregate rating; legitimate reviews remain visible and linked to their source. After the supported dashboard verification workflow and provenance persistence correction, each route emits 30 verified `MenuItem.image` values. The 24 items without unambiguous source photographs remain without image references.

### Map, CSP and local answer-readiness

- Narrowed the public CSP map allowance to `frame-src https://www.google.com;`.
- Retained lazy map loading, reserved map dimensions, accessible iframe title, direct Maps link and directions fallback.
- The live page visibly exposes the restaurant name, Agadir Bay/Agadir location, Office Centre Agadir 80000 Morocco address, phone/WhatsApp actions, opening hours, map/directions and Glovo ordering path.

### Internationalization

- Existing localized routes were verified live for French, English and Arabic:
  - `/` and `/menu`
  - `/en` and `/en/menu`
  - `/ar` and `/ar/menu`
- All six live pages returned HTTP 200 and emitted canonical URLs plus reciprocal `fr`, `en`, `ar` and `x-default` hreflang links.
- The live sitemap currently contains six localized URLs.
- Existing locale publication and review provenance remains authoritative. The database seed model marks some English/Arabic content as machine-generated/needs-review; this report does not treat that provenance as human approval.

## Live metadata findings and recommended copy

The live homepage metadata is already useful and localized. The live menu metadata has a duplicated location phrase (`Agadir Bay Agadir Bay`) in French and English titles/descriptions. The implementation intentionally does not overwrite admin-managed SEO values without owner approval.

| Page | Current live title | Recommended owner-approved title | Recommended description |
|---|---|---|---|
| `/menu` | `Notre menu \| Peri Peri Grill - Agadir Bay Agadir Bay` | `Carte \| Peri Peri Grill - Agadir Bay — Poulet grillé, burgers & wraps` | `Découvrez la carte de Peri Peri Grill à Agadir Bay : poulet grillé à la flamme, burgers, wraps, tacos, plateaux à partager et livraison sur Glovo.` |
| `/en/menu` | `Our Menu — Peri Peri Grill - Agadir Bay Agadir Bay` | `Menu \| Peri Peri Grill - Agadir Bay — Flame-Grilled Chicken` | `Explore Peri Peri Grill's Agadir Bay menu: flame-grilled chicken, sharing platters, burgers, wraps, tacos and Glovo delivery.` |
| `/ar/menu` | `قائمة الطعام — بيري بيري غريل خليج أكادير` | `قائمة الطعام \| بيري بيري غريل — خليج أكادير` | `اكتشف قائمة بيري بيري غريل في خليج أكادير: دجاج مشوي على اللهب، أطباق للمشاركة، برغر، راب وتوصيل عبر Glovo.` |

The homepage currently uses clear localized titles/descriptions and should only be changed if the owner wants a different brand/search-intent emphasis.

## Keyword and page-intent map

No search-volume or ranking claims are made without Search Console/keyword-tool evidence. The following is a content-to-intent map for copy and internal-link decisions:

| Page/section | French intent | English intent | Arabic intent |
|---|---|---|---|
| Homepage hero/entity | restaurant Agadir Bay; poulet grillé Agadir; restaurant péri-péri | restaurant in Agadir Bay; grilled chicken Agadir; peri-peri restaurant | مطعم خليج أكادير؛ دجاج مشوي أكادير؛ مطعم بيري بيري |
| Menu page | carte restaurant Agadir Bay; poulet grillé; burgers, wraps, tacos | Agadir Bay menu; flame-grilled chicken; burgers, wraps, tacos | قائمة طعام خليج أكادير؛ دجاج مشوي؛ برغر وراب وتاكوس |
| Ordering CTA | à emporter; livraison Glovo; plateaux familiaux | takeaway; Glovo delivery; family/share platters | طلبات خارجية؛ توصيل Glovo؛ أطباق للمشاركة |
| Visit/contact section | restaurant près de la baie d’Agadir; itinéraire; horaires | restaurant near Agadir Bay; directions; opening hours | مطعم قرب خليج أكادير؛ الاتجاهات؛ أوقات العمل |

The existing page structure is sufficient to support these intents without creating thin doorway pages. Future content changes should keep the same facts consistent across visible copy, metadata, JSON-LD, Maps and GBP.

## Competitor and market observations

This is a qualitative comparison of public page features, not a ranking study:

| Public reference | Observed visibility pattern | Practical implication |
|---|---|---|
| [Friends menu](https://restaurantfriends.ma/menu/) | Category headings, item names and prices are directly visible on a dedicated menu page. | Keep Peri Peri’s menu crawlable, category-led and price-aware. |
| [El Toro menu](https://eltoroagadir.com/en/menu) | Multilingual navigation, category navigation/search and separate food/drink groupings. | The existing locale routes are a good base; clear category labels remain important. |
| [Nil Bleu Agadir restaurants](https://www.nilbleu.ma/agadir-restaurants) | Local restaurant landing content with language switching, categories and MAD prices. | Preserve local place context and visible pricing where confirmed. |
| [Glovo listing](https://glovoapp.com/fr/ma/agadir/stores/peri-peri-grill-agadir-bay-agd) | Third-party delivery surface exposes actual dishes and prices. | Keep the Glovo action prominent and reconcile website/Glovo facts when prices change. |

Peri Peri’s differentiators are the server-rendered restaurant entity, direct menu route, localized routes, visible map/NAP/hours, first-party media and the new published menu graph. The immediate opportunity is metadata cleanup and consistent publication/review of English and Arabic content, not a redesign.

## GEO / answer-engine readiness

The site now gives a crawler or answer engine direct, visible answers to the core local questions:

- **What is it?** Peri Peri Grill — Agadir Bay, a flame-grilled/peri-peri chicken restaurant.
- **Where is it?** Office Centre Agadir 80000 Morocco, with map and directions.
- **When is it open?** Published opening hours are visible in the visit section and schema where verified.
- **What can I order?** Published categories, menu items, descriptions and confirmed prices are exposed on the menu page and in JSON-LD.
- **How can I order/contact it?** Phone, WhatsApp, direct Maps/directions and Glovo links are visible.
- **What languages are available?** French, English and Arabic routes are live with reciprocal alternates.

No AI-specific markup or unsupported FAQ content was added. The strategy remains factual, visible, locally specific and consistent with the public snapshot.

## Performance and accessibility evidence

Lighthouse 13.8.0 was run against the live homepage with Brave in headless mode. These are lab measurements, not CrUX or Search Console field data, and TBT must not be presented as INP.

| Metric | Mobile lab | Desktop lab |
|---|---:|---:|
| Performance score | 0.90 | 1.00 |
| FCP | 2.8 s | 0.5 s |
| LCP | 2.8 s | 0.5 s |
| TBT | 130 ms | 10 ms |
| CLS | 0.00 | 0.00 |
| Speed Index | 2.8 s | 1.1 s |
| Initial transfer / requests | 851 KiB / 21 | 800 KiB / 23 |
| Root document timing audit | 560 ms | 360 ms |

The current resource strategy already uses prioritized hero loading, responsive image sources, lazy gallery/media/map behavior, reserved media dimensions, and no initial video downloads in the tested viewport. Lighthouse identified image compression/right-sizing savings and render-blocking CSS as optimization opportunities. The desktop run also reported a hidden gallery error link without an `href`, label/content-name mismatches on some language/order/gallery controls, and an ARIA-role issue in a hidden card list. These are follow-up accessibility/semantics items, not evidence that the public map or SEO graph is broken.

The live browser check confirmed a named Google Maps iframe, visible “Open in Maps”/directions fallback, phone/WhatsApp actions, headings and the visit details. A full screen-reader/device matrix and WCAG conformance audit were not performed.

### Post-deploy production Lighthouse

Lighthouse 13.8.0 was rerun against `https://periperi.ma/?release=e2b951a` after deployment. These remain laboratory measurements; no field Core Web Vitals/CrUX data was available.

| Metric | Mobile lab | Desktop lab |
|---|---:|---:|
| Performance score | 0.94 | 1.00 |
| FCP | 2.43 s | 0.58 s |
| LCP | 2.43 s | 0.58 s |
| TBT | 115 ms | 0 ms |
| CLS | 0.00 | 0.00 |
| Speed Index | 2.46 s | 0.98 s |
| Root document timing audit | 560 ms | 350 ms |
| Total transfer | 853 KiB | 802 KiB |

The desktop run scored accessibility 1.00, best practices 0.92 and SEO 0.92. That run was recorded before the final semantics polish. TBT is reported only as a lab diagnostic and is not presented as INP.

### Final technical polish applied

- Added a valid initial target to the hidden gallery error link so its dynamic recovery behavior remains usable without emitting an href-less anchor.
- Matched language-control accessible names to their visible `FR`, `EN` and `AR` labels; allowed visible Glovo labels to provide their own accessible names; and tied inline video-card names to their visible titles.
- Replaced the hidden desktop flavor card `role="listitem"` override with native `li` semantics.
- Capped the featured platter `sizes` declaration at the measured desktop slot width (`733px`) so the browser does not treat the image as wider than its layout box. Existing responsive sources, dimensions, lazy loading and browser-side upload optimization remain in place; no authentic production original was replaced.
- Removed the ineligible self-serving restaurant `aggregateRating` JSON-LD while keeping the visible review presentation and external source links.

## Post-deploy production verification

- **Routes:** `/`, `/menu`, `/en`, `/en/menu`, `/ar` and `/ar/menu` all returned HTTP 200. Canonicals matched their localized URLs; reciprocal `fr`, `en`, `ar` and `x-default` alternates remained present.
- **Structured data:** all six pages emitted the published restaurant/menu graph; menu pages emitted `MenuSection`, `MenuItem` and nested `Offer` data with MAD/InStock offers.
- **Menu copy:** the localized editable menu description rendered in each menu page body; existing menu prices and availability were not mutated.
- **Sitemap:** `https://periperi.ma/sitemap.xml` returned HTTP 200 and contained six localized URLs only.
- **Social sharing:** all six localized pages contained an `og:image`; all six image URLs returned HTTP 200.
- **Maps:** the production browser rendered Google map tiles and the restaurant pin, with the address and directions CTA visible. The browser console produced no warning/error output during the check. The live CSP contains `frame-src https://www.google.com;` and no wildcard/legacy `maps.google.com` frame allowance.
- **Videos:** the four published homepage video URLs were still present and all four returned HTTP 200.
- **Photos/media:** the existing production media audit records 30 confirmed menu-photo assignments and 24 missing photographs. Only the 30 mapped assignments were individually verified through the supported dashboard workflow; the four published video/poster pairs remained reachable, no media was removed or replaced, and the 24 missing items were left untouched. The six-route live check found 30 `MenuItem.image` values per route.
- **Admin protection:** anonymous `https://admin.periperi.ma/` redirected to the access gate and `/api/media` returned HTTP 401. Public deployment-config paths returned HTTP 404.

### Final technical-polish production run

The final public Worker version is `7d05045a-bec8-44bc-afc1-9cd0421837ee`; the protected admin Worker remains `5ff6900e-b38a-4e4b-9df0-cfaa05331dc7` from the preceding code deployment. Six routes, the sitemap, protected admin boundary and public configuration paths were rechecked after the final deployment.

Lighthouse 13.8.0 was run against `https://periperi.ma/?release=a6abf31` using the existing Brave lab environment:

| Metric | Mobile lab | Desktop lab |
|---|---:|---:|
| Performance score | 0.98 | 0.99 |
| Accessibility score | 1.00 | 1.00 |
| Best practices score | 0.92 | 0.92 |
| SEO score | 1.00 | 1.00 |
| FCP / LCP | 1.8 s / 1.8 s | 0.7 s / 0.7 s |
| TBT | 0 ms | 0 ms |
| CLS | 0.00 | 0.00 |
| Speed Index | 3.2 s | 1.1 s |
| Total transfer | 855 KiB | 801 KiB |

The href, accessible-name, ARIA-list and console-error checks are clean in the final run. Lighthouse still reports image-delivery savings of approximately 362 KiB mobile and 319 KiB desktop, mostly from compression and device-pixel-ratio selection of existing production R2 variants. No authentic original was replaced or silently reprocessed; an owner-approved Media workflow can re-encode/re-upload selected records later if the visual-quality tradeoff is accepted. The remaining best-practices score reflects the existing Cloudflare Insights script being blocked by the intentionally restrictive CSP; no analytics service was enabled to suppress that lab diagnostic.

## Search Console and GBP handoff

### Search Console final status

The authenticated Google session added and verified the `periperi.ma` Domain property through DNS, submitted `https://periperi.ma/sitemap.xml`, and inspected all six public routes. Google reported six discovered pages and each inspected route as being on Google. After v7 publication, priority indexing requests were submitted for `/menu`, `/en/menu` and `/ar/menu`; Search Console confirmed each was added to a priority crawl queue. Full evidence is in [docs/GOOGLE-SERVICES-SETUP-REPORT.md](GOOGLE-SERVICES-SETUP-REPORT.md).

Google’s [Search Essentials](https://developers.google.com/search/docs/essentials) and [LocalBusiness structured-data guidance](https://developers.google.com/search/docs/appearance/structured-data/local-business) should remain the reference for owner-side validation; structured data does not guarantee a rich result.

### GBP parity checklist

The authenticated Google session located the existing owner-managed listing. No duplicate profile was created. The approved description, HTTPS website/menu URLs and three authentic source photos were submitted through the profile editor and are pending Google review/publication; address, phone, category and hours were preserved. The following values remain the website-side reconciliation record:

| Field | Website value to reconcile |
|---|---|
| Name | Peri Peri Grill — Agadir Bay |
| Address | Office Centre Agadir 80000 Morocco |
| Phone | +212 609 470 316 |
| Category | Fast-food/restaurant equivalent; reconcile to the exact GBP primary category |
| Hours | Mon–Thu/Sat/Sun 12:00–02:00; Fri 14:30–02:00 |
| Website/menu | `https://periperi.ma/` and `https://periperi.ma/menu` |
| Services | Dine-in/on-site, takeaway, Glovo delivery and WhatsApp contact where offered |
| Media | Use real approved restaurant photos; do not promote generated/unverified imagery as factual location evidence |

The owner should verify the correct existing listing, avoid creating a duplicate, reconcile holiday hours and keep the name/address/phone consistent across GBP, website, Maps and delivery profiles.

## GA4 readiness

An existing GA4 account/property and web stream were inspected. Google reported no received data, and the website remains intentionally untagged. GA4 was not activated because no explicit analytics/privacy approval was supplied. The owner-approved event plan should cover `page_view`, `menu_view`, phone click, directions click, Glovo click, WhatsApp click, Instagram click and language switch. Exclude admin/staging traffic and confirm consent/privacy behavior before adding a Measurement ID.

## Repository, deployment and security gate

- Remote: `https://github.com/elmochilyas/RestoWebsite`; GitHub reports the repository as `PUBLIC`, with `main` as the default branch. This matches the repository supplied in the release brief.
- Original SEO/GEO release commit: `e2b951a`; current deployed technical-polish code: `c1610e1`; prior documentation/code corrections: `a74f768`, `ccf5f9c`, `3e660b2`.
- The release commit was pushed to `main` and deployed after exact-SHA CI passed.
- `npm run deploy:dry-run` passed for both public and admin bundles.
- The two pre-existing ignored deployment configuration files were not tracked, had no Git-history entries, did not appear in `dist`, `admin/dist` or dry-run bundle files, and were not reachable at their corresponding public paths. They were moved out of the worktree into a protected local configuration directory without logging their contents. No API token/private-key pattern was found.
- `npm run verify:privacy` now passes. The existing deployment path remains recoverable from the protected local configs; CI/CD uses GitHub/Cloudflare secrets and does not require those files to be committed.
- The worktree still contains unrelated user changes and generated/private artifacts. Only the intended SEO source, tests and this safe report are eligible for the release commit; local media reports, backups, credentials, local configuration and operational artifacts remain excluded.

## Verification record

Passed:

- `npm test` — 12 files, 126 tests.
- Focused SEO/security tests — 20 tests passed.
- `npm run build` — Astro check completed with 0 errors and 0 warnings; two pre-existing hints remain.
- `npm run lint`.
- `npm run verify:i18n-seo`.
- `npm run verify:artifacts`.
- `npm run audit:prod` — 0 production vulnerabilities.
- `npm run deploy:dry-run` — public and admin dry-runs completed without deployment.
- Live HTTP verification of six localized URLs, canonical/hreflang/robots/sitemap output.
- Live browser verification of map rendering and direct fallback.
- Anonymous checks of deployment-config paths returned 404 on the public host; the admin-host checks redirected to the access gate.

The previous privacy blocker is resolved. No code release blocker remains in the local or production verification suite. Remaining actions are limited to Google’s GBP review queue, human review of existing translation provenance, optional sourcing of the 24 missing photographs and any future GA4/privacy decision. Staging remains unavailable because the checked-in workflow is a manual template without a configured staging endpoint/credential set; production was verified directly after the authorized deployment.

## Owner approval and next actions

1. Wait for Google’s review/publication processing for the submitted GBP description, URLs and three photos.
2. Have a fluent human review existing English and Arabic translations and explicitly approve them only when their meaning, names, prices, tone and Arabic right-to-left presentation are confirmed. No machine-generated translation was approved by this release.
3. Supply clearly named authentic source photographs for any of the 24 missing menu items if desired; that inventory remains untouched.
4. Decide whether to activate the existing GA4 property and provide explicit privacy/consent approval before any tracking code or events are enabled. GA4 remains intentionally inactive.

## Final operational verification — 14 December 2026

- Current publication pointer: `v7`, published 14 December 2026 at 21:31 (Africa/Casablanca). The 10 menu sections, 54 menu items and 75 MAD offers remain intact.
- Media verification: all 30 evidence-backed menu-photo references are now `verified` after individual dashboard confirmation; 24 active menu items have no unambiguous image pointer and were untouched. The assignments and missing inventory remain in [the production media audit](../artifacts/media-integration/PRODUCTION-MEDIA-AUDIT.md).
- Localized SEO metadata: the corrected FR/EN/AR menu title/description values are published and remain editable through the dashboard. Existing English/Arabic translation provenance was not falsely approved.
- Translation provenance: production English and Arabic translation rows currently report `reviewed`/`needs_review = 0` in the read-only data check. This pass issued no translation approval and does not convert machine-generated copy into human approval.
- Search Console: the verified Domain property, accepted sitemap, six completed URL inspections and queued priority requests for the three localized menu routes are recorded in [docs/GOOGLE-SERVICES-SETUP-REPORT.md](GOOGLE-SERVICES-SETUP-REPORT.md).
- Business Profile: the existing managed listing was found; the approved description, HTTPS website/menu URLs and three authentic photos were submitted and are pending Google review/publication. Address, phone, category and hours were preserved.
- GA4: an existing property/web stream was found but reported no data; no website tracking or paid service was enabled.
- Current production publication version and resource counts were preserved; no rollback, direct D1/R2/KV mutation, duplicate service, credential exposure or analytics activation occurred in this operational pass.
