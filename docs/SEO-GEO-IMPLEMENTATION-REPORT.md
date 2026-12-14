# Peri Peri Grill — SEO, GEO and Local Visibility Implementation Report

**Date:** 14 December 2026 (Africa/Casablanca)
**Site:** [periperi.ma](https://periperi.ma/)
**Repository:** `C:\Users\elmoc\Desktop\RestoWebsite`

## Executive summary

This pass implemented the requested SEO, GEO, local-visibility and performance safeguards while preserving the existing visual design, media treatment, authentication/admin surfaces and publication model.

The main implementation is published-snapshot-driven menu structured data. A published menu now contributes `MenuSection`, `MenuItem` and `Offer` nodes with stable IDs, MAD pricing, availability, verified images and exact published names/descriptions. Items with unconfirmed prices, unavailable items, draft data or unverified images are excluded from the relevant machine-readable fields. The homepage and menu page also pass the published catalog through the existing layout/schema path, and the menu page exposes its editable SEO description as visible supporting copy.

The public map CSP was narrowed to the actual Google Maps host used by the iframe (`https://www.google.com`). The live map was visually checked and rendered successfully, with a direct Google Maps/directions fallback still visible. At the time of this report update, the implementation is committed locally only; production remains on the pre-release revision until the reviewed release is pushed, passes CI and is deployed through the authorized Cloudflare path.

## Scope and evidence boundaries

Evidence combines source inspection, local build/test output, a read-only HTTP check of the live site, a live browser check of the map, and Lighthouse lab runs against the homepage. Search Console, Google Business Profile, GA4 and deployment-control-plane access were not authenticated in this task, so their current ownership, indexing, field data and configuration are not claimed as verified.

The structured-data approach follows Google’s localized-version guidance—reciprocal alternates and visible language remain part of the existing page model—and the Schema.org `Menu` model’s `hasMenuSection`/`hasMenuItem` relationships. See [Google localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions) and [Schema.org Menu](https://schema.org/Menu).

## Environment status

| Environment | Status | Evidence boundary |
|---|---|---|
| Local worktree | Release checks pass. The implementation and report are present locally; production configs are stored outside the repository. | Full tests/builds/lint/privacy/artifact/audit/dry-run were run locally. The dry-run used local bindings and did not upload. |
| Staging | Not deployed or smoke-tested. | The checked-in CD workflow is intentionally a manual release template and currently stops after credential checks; no staging credentials or endpoint were supplied. |
| Production | Still on the pre-release revision. | Six localized URLs return HTTP 200; live menu JSON-LD is still the pre-release graph without `MenuSection`/`MenuItem`/`Offer`, and the live CSP still includes the legacy `https://maps.google.com` allowance. |

The production locale state was preserved rather than changed during validation: French, English and Arabic routes are already published in the live snapshot and the sitemap contains six URLs. No translation was promoted or republished by this task. Human approval provenance for English/Arabic remains an owner/admin responsibility.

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
- Did not alter the existing verified aggregate rating or invent review data.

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

## Search Console and GBP handoff

### Search Console owner actions

No authenticated Search Console action was taken. After the owner confirms the intended property:

1. Verify the `periperi.ma` Domain property, or use the correct URL-prefix property.
2. Submit `https://periperi.ma/sitemap.xml`.
3. Inspect the six localized URLs and record indexing, canonical selection, hreflang and Core Web Vitals status.
4. Request indexing only after the approved metadata and deployment revision are live.
5. Recheck rich-result/structured-data reports after Google recrawls the menu pages.

Google’s [Search Essentials](https://developers.google.com/search/docs/essentials) and [LocalBusiness structured-data guidance](https://developers.google.com/search/docs/appearance/structured-data/local-business) should remain the reference for owner-side validation; structured data does not guarantee a rich result.

### GBP parity checklist

The following values are present on the website’s published snapshot and should be compared manually with the owned Google Business Profile. GBP ownership and exact listing values were not authenticated:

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

GA4 was not activated because no approved Measurement ID, consent decision or analytics authorization was supplied. The owner-approved event plan should cover `page_view`, `menu_view`, phone click, directions click, Glovo click, WhatsApp click, Instagram click and language switch. Exclude admin/staging traffic and confirm consent/privacy behavior before adding a Measurement ID.

## Repository, deployment and security gate

- Remote: `https://github.com/elmochilyas/RestoWebsite`; GitHub reports the repository as `PUBLIC`, with `main` as the default branch. This matches the repository supplied in the release brief.
- Current local HEAD: `f25298f`.
- No production deployment or public push has yet been performed for this release candidate.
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

The previous privacy blocker is resolved. No release blocker remains in the local verification suite; remote CI authorization, staging smoke-test access and Cloudflare production deployment access remain release-control steps.

## Owner approval and next actions

1. Confirm the GitHub repository visibility, remote and intended deployment source; remove or relocate real deployment configs before any public push.
2. Approve the three localized menu title/description replacements above.
3. Confirm human review of English/Arabic content before treating machine-generated/needs-review content as approved.
4. Deploy the approved revision through the normal controlled path, then verify the exact deployed commit.
5. Recheck CSP/map rendering, menu JSON-LD, six URLs, sitemap and hreflang after deployment.
6. Complete Search Console, GBP parity and GA4/consent actions using the owner accounts.
7. Schedule a follow-up for image compression, hidden gallery-link semantics and language/order/gallery accessible-name mismatches.
