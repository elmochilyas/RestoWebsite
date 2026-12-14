# Peri Peri Grill — Google Services Setup Report

**Prepared:** 14 December 2026 (Africa/Casablanca)
**Scope:** final operational verification after the deployed technical-polish release
**Production code:** `c1610e1` (exact-SHA CI passed)
**Published content:** `v7`, published 14 December 2026 at 21:31 (Africa/Casablanca)

This report records actions and observations made through the authenticated Google, Browser Use and Cloudflare workflows. It contains no credentials, OAuth tokens, DNS verification values, recovery codes or private account data.

## Status summary

| Area | Status | Evidence / remaining action |
|---|---|---|
| Search Console Domain property | COMPLETED AND VERIFIED | `sc-domain:periperi.ma` verified through DNS in the authenticated Google session. |
| Search Console sitemap | COMPLETED AND VERIFIED | `https://periperi.ma/sitemap.xml` accepted; six pages discovered; zero videos discovered. |
| Search Console route inspection | COMPLETED AND VERIFIED | `/`, `/en`, `/ar`, `/menu`, `/en/menu` and `/ar/menu` all reported as being on Google. Priority indexing requests were submitted for the three localized menu routes. |
| Cloudflare DNS | COMPLETED AND VERIFIED | The existing apex Google TXT record was preserved and the new Search Console TXT value was added exactly as provided by Google. Values are intentionally redacted here. |
| Google Business Profile | SUBMITTED — pending Google review/publication | The existing managed listing was found; the approved description, HTTPS website/menu URLs and three authentic photos were submitted. No duplicate was created and address, phone, category and hours were preserved. |
| GA4 | BLOCKED OWNER APPROVAL | An existing property/web stream was found, but it has no received data. Tracking remains inactive pending explicit analytics and privacy/consent approval. |
| Admin media verification | COMPLETED | The 30 evidence-backed media records were individually verified through the supported dashboard workflow and published; the 24 missing-photo items were untouched. |
| Localized menu metadata | PUBLISHED | Corrected FR/EN/AR menu title and description values were saved, previewed and published; existing translation provenance was not falsely approved. |

## Search Console

Before setup, the property selector contained only an unrelated `karti.pro` property. The existing Google account then added the `periperi.ma` Domain property. Cloudflare confirmed that the zone is active and that a pre-existing apex Google TXT record was present. Google supplied a different, actual TXT value for this new property; that value was added through the authenticated Cloudflare DNS workflow and Google completed verification.

The submitted sitemap is [https://periperi.ma/sitemap.xml](https://periperi.ma/sitemap.xml). Google reported:

- submission status: **Opération effectuée**;
- discovered pages: **6**;
- discovered videos: **0**.

The six inspected public routes were:

- [https://periperi.ma/](https://periperi.ma/)
- [https://periperi.ma/en](https://periperi.ma/en)
- [https://periperi.ma/ar](https://periperi.ma/ar)
- [https://periperi.ma/menu](https://periperi.ma/menu)
- [https://periperi.ma/en/menu](https://periperi.ma/en/menu)
- [https://periperi.ma/ar/menu](https://periperi.ma/ar/menu)

Each inspection returned “Cette URL est sur Google”. The homepage inspection also showed HTTPS, a valid review-snippet item and an indexed-page result. After v7 publication, **Demander une indexation** was submitted for `/menu`, `/en/menu` and `/ar/menu`; Search Console confirmed each request was added to a priority crawl queue. This is a request only, not a guarantee of recrawl timing or ranking.

## Google Business Profile

The authenticated Google session opened the existing listing **Peri Peri Grill - Agadir Bay** and exposed owner-management controls. The observed listing values were:

- address: `Office Centre, Agadir Bay` and service area `Agadir 80000, Morocco`;
- phone: `06 09 47 03 16`;
- primary category: `Restaurant`, with existing secondary categories;
- normal hours: Sunday–Thursday and Saturday `12:00–02:00`, Friday `14:30–02:00`;
- website: `http://periperi.ma/`;
- menu link: `https://periperigrill.ma/menu/`;
- an existing English description and existing profile photos.

The address, phone, category family and normal hours are consistent with the published website and were left unchanged. The approved website URL `https://periperi.ma/`, menu URL `https://periperi.ma/menu`, description and three authentic source photographs (Chicken Supreme, Grill Box and Family Feast) were submitted through the supported profile editor. Google shows the description, links and photos as pending review/publication. No duplicate profile was created and no review, address, phone, category or hours change was made.

## GA4

Google Analytics opened an existing KARTI account/property and an existing web stream. Google displayed a Measurement ID in the authenticated interface but reported that no data had been received. The Measurement ID is intentionally not reproduced here. No website tag was enabled, no events were activated and no paid service was added.

Owner approval is required for:

1. the analytics/privacy decision and consent behavior;
2. whether the existing property should be used;
3. the exact event scope (`page_view`, menu view, phone, directions, Glovo, WhatsApp, Instagram and language switch);
4. the protected deployment configuration change and post-deployment consent-gated verification.

## Media and metadata evidence

The production D1 review and supported dashboard workflow confirm the discrepancy and its resolution:

- `media_references` contains 30 `menu_item / menu / image` references;
- all 30 referenced media assets are now `verification_status = verified`, after individual owner-confirmation saves through **Media**;
- 24 active menu items have no `image_asset_id`;
- the media inventory contains 21 generated-placeholder records and 62 unverified records in total.

The 30 authentic assignments and original-source evidence remain in [the production media audit](../artifacts/media-integration/PRODUCTION-MEDIA-AUDIT.md). Only those 30 mapped records were changed; the 24 missing-photo items and all other media records remain untouched. The live six-route verification found 30 emitted `MenuItem.image` values per route.

The published French and English menu metadata now removes the duplicated Agadir Bay phrase. The published values are:

| Route | Title | Description |
|---|---|---|
| `/menu` | `Carte \| Peri Peri Grill - Agadir Bay — Poulet grillé, burgers & wraps` | `Découvrez la carte de Peri Peri Grill à Agadir Bay : poulet grillé à la flamme, burgers, wraps, tacos, plateaux à partager et livraison sur Glovo.` |
| `/en/menu` | `Menu \| Peri Peri Grill - Agadir Bay — Flame-Grilled Chicken` | `Explore Peri Peri Grill's Agadir Bay menu: flame-grilled chicken, sharing platters, burgers, wraps, tacos and Glovo delivery.` |
| `/ar/menu` | `قائمة الطعام \| بيري بيري غريل — خليج أكادير` | `اكتشف قائمة بيري بيري غريل في خليج أكادير: دجاج مشوي على اللهب، أطباق للمشاركة، برغر، راب وتوصيل عبر Glovo.` |

The production database labels existing English and Arabic restaurant, category, item, variant, flavor, gallery and content rows as `reviewed` with `needs_review = 0`, but this release issued no translation approval action. The owner or a fluent human reviewer must still confirm meaning, names, prices, tone and Arabic right-to-left presentation before machine-generated content is represented as human-approved. The new localized SEO values were owner-approved for publication in this task and remain editable in the dashboard.

## Owner-dependent actions remaining

1. Wait for Google’s review/publication processing for the submitted GBP description, URLs and three photos; no further website-side action is required.
2. Have a fluent human review existing English and Arabic translations and explicitly approve them only when their meaning, names, prices, tone and Arabic right-to-left presentation are confirmed. No machine-generated translation was approved by this release.
3. Supply clearly named authentic source photographs for any of the 24 missing menu items if desired; that inventory remains untouched.
4. Decide whether to activate the existing GA4 property and provide explicit privacy/consent approval before any tracking code or events are enabled. GA4 remains disabled and KARTI Analytics was not changed.

No credentials, secrets, recovery tokens, paid services, duplicate properties or duplicate production resources were created.
