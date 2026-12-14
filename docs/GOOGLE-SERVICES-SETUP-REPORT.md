# Peri Peri Grill — Google Services Setup Report

**Prepared:** 14 December 2026 (Africa/Casablanca)
**Scope:** final operational verification after the deployed technical-polish release
**Production code:** `a6abf31`
**Published content:** `v5` (`site-v5.json`)

This report records actions and observations made through the authenticated Google, Browser Use and Cloudflare workflows. It contains no credentials, OAuth tokens, DNS verification values, recovery codes or private account data.

## Status summary

| Area | Status | Evidence / remaining action |
|---|---|---|
| Search Console Domain property | COMPLETED AND VERIFIED | `sc-domain:periperi.ma` verified through DNS in the authenticated Google session. |
| Search Console sitemap | COMPLETED AND VERIFIED | `https://periperi.ma/sitemap.xml` accepted; six pages discovered; zero videos discovered. |
| Search Console route inspection | COMPLETED AND VERIFIED | `/`, `/en`, `/ar`, `/menu`, `/en/menu` and `/ar/menu` all reported as being on Google. No indexing request was sent. |
| Cloudflare DNS | COMPLETED AND VERIFIED | The existing apex Google TXT record was preserved and the new Search Console TXT value was added exactly as provided by Google. Values are intentionally redacted here. |
| Google Business Profile | COMPLETED AND VERIFIED — public edits pending owner approval | The existing managed listing was found; no duplicate was created and no public field was saved. |
| GA4 | BLOCKED OWNER APPROVAL | An existing property/web stream was found, but it has no received data. Tracking remains inactive pending explicit analytics and privacy/consent approval. |
| Admin media verification | BLOCKED AUTH / OWNER APPROVAL | The dashboard requires administrator authentication; each of the 30 media records also requires the owner-confirmation workflow. |
| Localized menu metadata | SUBMITTED—PENDING OWNER APPROVAL | Corrected FR/EN/AR copy is prepared in the handover; it was not saved or published. |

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

Each inspection returned “Cette URL est sur Google”. The homepage inspection also showed HTTPS, a valid review-snippet item and an indexed-page result. No **Demander une indexation** action was used because the approved media and metadata publication is still pending.

## Google Business Profile

The authenticated Google session opened the existing listing **Peri Peri Grill - Agadir Bay** and exposed owner-management controls. The observed listing values were:

- address: `Office Centre, Agadir Bay` and service area `Agadir 80000, Morocco`;
- phone: `06 09 47 03 16`;
- primary category: `Restaurant`, with existing secondary categories;
- normal hours: Sunday–Thursday and Saturday `12:00–02:00`, Friday `14:30–02:00`;
- website: `http://periperi.ma/`;
- menu link: `https://periperigrill.ma/menu/`;
- an existing English description and existing profile photos.

The address, phone, category family and normal hours are consistent with the published website. The website and menu links are stale relative to the current canonical URLs and should be changed to `https://periperi.ma/` and `https://periperi.ma/menu` only after the owner confirms that exact public edit. No description, photo, hours, category or review changes were saved. No duplicate profile was created.

## GA4

Google Analytics opened an existing KARTI account/property and an existing web stream. Google displayed a Measurement ID in the authenticated interface but reported that no data had been received. The Measurement ID is intentionally not reproduced here. No website tag was enabled, no events were activated and no paid service was added.

Owner approval is required for:

1. the analytics/privacy decision and consent behavior;
2. whether the existing property should be used;
3. the exact event scope (`page_view`, menu view, phone, directions, Glovo, WhatsApp, Instagram and language switch);
4. the protected deployment configuration change and post-deployment consent-gated verification.

## Media and metadata evidence

The production D1 read-only review confirms the reported discrepancy:

- `media_references` contains 30 `menu_item / menu / image` references;
- all 30 referenced media assets currently have `verification_status = unverified`;
- 24 active menu items have no `image_asset_id`;
- the media inventory contains 21 generated-placeholder records and 62 unverified records in total.

The 30 authentic assignments and original-source evidence remain in [the production media audit](../artifacts/media-integration/PRODUCTION-MEDIA-AUDIT.md). No media record was changed in this pass. The 24 missing-photo items remain untouched.

The current live French and English menu metadata still contains the duplicated Agadir Bay phrase. The approved draft values to enter through the dashboard are:

| Route | Title | Description |
|---|---|---|
| `/menu` | `Carte \| Peri Peri Grill - Agadir Bay — Poulet grillé, burgers & wraps` | `Découvrez la carte de Peri Peri Grill à Agadir Bay : poulet grillé à la flamme, burgers, wraps, tacos, plateaux à partager et livraison sur Glovo.` |
| `/en/menu` | `Menu \| Peri Peri Grill - Agadir Bay — Flame-Grilled Chicken` | `Explore Peri Peri Grill's Agadir Bay menu: flame-grilled chicken, sharing platters, burgers, wraps, tacos and Glovo delivery.` |
| `/ar/menu` | `قائمة الطعام \| بيري بيري غريل — خليج أكادير` | `اكتشف قائمة بيري بيري غريل في خليج أكادير: دجاج مشوي على اللهب، أطباق للمشاركة، برغر، راب وتوصيل عبر Glovo.` |

The production database currently labels the existing English and Arabic restaurant, category, item, variant, flavor, gallery and content rows as `reviewed` with `needs_review = 0`. This pass issued no translation approval. The owner or a fluent human reviewer must still confirm the meaning, names, prices, tone, Arabic right-to-left presentation and the new localized SEO copy before any draft is approved or published. Machine-generated content must not be approved merely because the database status says `reviewed`.

## Owner-dependent actions remaining

1. Authenticate to [https://admin.periperi.ma/](https://admin.periperi.ma/) using the approved administrator identity.
2. Individually review the 30 evidence-backed photographs in **Media**, record the owner-confirmation only after the owner confirms each match, then run the publication check, preview and request publication.
3. Approve the prepared FR/EN/AR menu metadata and any English/Arabic translation review, then save and publish through **Content / SEO**.
4. Confirm the exact Google Business Profile website/menu link correction and any approved description/photo changes before saving them in the existing listing.
5. Decide whether to activate the existing GA4 property and provide explicit privacy/consent approval before any tracking code or events are enabled.
6. After approved website publication, optionally request indexing for the affected menu routes and recheck Search Console after Google recrawls them.

No credentials, secrets, recovery tokens, paid services, duplicate properties or duplicate production resources were created.
