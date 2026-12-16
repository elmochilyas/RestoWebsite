# Peri Peri Grill — Google Services Setup Report

**Prepared:** 16 December 2026 (Africa/Casablanca)
**Scope:** GA4 stream verification, consent-gated production activation and Search Console association
**Production code:** commit `8022cff` (`Fix GA4 dataLayer event delivery`), exact-SHA CI run [49780910565](https://github.com/elmochilyas/RestoWebsite/actions/runs/49780910565), public Worker version `a3e44bb0-b870-4def-8522-b699f32a7c69`
**Published content:** `v8`, published 15 December 2026 at 07:28 (Africa/Casablanca)

This report records actions and observations made through the authenticated Google, Browser Use and Cloudflare workflows. It contains no credentials, OAuth tokens, DNS verification values, recovery codes or private account data.

## Status summary

| Area | Status | Evidence / remaining action |
|---|---|---|
| Search Console Domain property | COMPLETED AND VERIFIED | `sc-domain:periperi.ma` verified through DNS in the authenticated Google session. |
| Search Console sitemap | COMPLETED AND VERIFIED | `https://periperi.ma/sitemap.xml` accepted; six pages discovered; zero videos discovered. |
| Search Console route inspection | COMPLETED AND VERIFIED | `/`, `/en`, `/ar`, `/menu`, `/en/menu` and `/ar/menu` all reported as being on Google. Priority indexing requests were submitted for the three localized menu routes. |
| Cloudflare DNS | COMPLETED AND VERIFIED | The existing apex Google TXT record was preserved and the new Search Console TXT value was added exactly as provided by Google. Values are intentionally redacted here. |
| Google Business Profile | SUBMITTED — pending Google review/publication | The public listing remains live. The current authenticated Business Profile Manager session showed 0 businesses, so no pending-edit queue was exposed for further read-only confirmation; no GBP change was made. |
| GA4 | ACTIVATED — consent-gated production | The dedicated Peri Peri Grill property and stream are live through the supported production configuration. Collection remains fail-closed until explicit visitor acceptance. |
| Exact-SHA GitHub CI | COMPLETED for deployed release | Commit `8022cff` passed CI run [49780910565](https://github.com/elmochilyas/RestoWebsite/actions/runs/49780910565), including the repository quality gates. The public Worker was deployed only after this exact-SHA pass. |
| GA4 property settings | COMPLETED AND VERIFIED | Property `567148594` is `periperi`; reporting timezone is Morocco and display currency is Moroccan dirham (MAD). |
| GA4 web stream | COMPLETED AND VERIFIED | `Peri Peri Grill — Website`, `https://periperi.ma`, stream `16561380248`, Measurement ID `G-XJ5SS9K3BR`. The stream identity and production configuration match exactly. |
| GTM | NOT INSTALLED | `GTM-PMZCV9J6` was inspected only. No GTM container, tag or installation snippet was added. |
| Search Console ↔ GA4 | COMPLETED AND VERIFIED | `sc-domain:periperi.ma` is associated with stream `16561380248` (`Peri Peri Grill — Website`) in property `567148594`; Google recorded `elmochilyas@gmail.com` as the authorized operator on 16 December 2026. The Search Console reports `Requêtes`, `Trafic issu de la recherche naturelle Google` and `IA générative` are visible in Analytics. |
| GA4 reception verification | REALTIME VERIFIED; DEBUGVIEW/EVENTS PROCESSING PENDING | On 16 December 2026, one fresh consented production visit was visible in the dedicated property Realtime view with 1 active user; the observed event rows included `page_view` (6), `menu_view` (2), `language_switch` (1) and `glovo_click` (1), plus the normal `first_visit`, `session_start` and `user_engagement` rows. DebugView still showed 0 devices/events and standard Events → Événements récents was still empty. |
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

Acceptance check on 16 December 2026: the public Google result for **Peri Peri Grill - Agadir Bay** remained live and showed the website, directions, call and menu actions. The authenticated Business Profile Manager for `barragyounes661@gmail.com` displayed `0 businesses` and `You haven't added any businesses`; therefore no pending-change panel was available in that session. This was a read-only check and no GBP edit was submitted.

## GA4

The authenticated Google Analytics session is on the dedicated `periperi` account/property, not KARTI. The verified web stream is **Peri Peri Grill — Website** at `https://periperi.ma`, stream ID `16561380248`, Measurement ID `G-XJ5SS9K3BR`. The property ID is `567148594`. Reporting timezone is **Morocco** (`GMT+00:00` in the current Google UI) and the display currency is **Moroccan dirham (MAD)**.

The repository now has one public implementation path. It loads no Google script, creates no GA cookie and sends no request until the visitor accepts analytics. The deployed public Worker version is `a3e44bb0-b870-4def-8522-b699f32a7c69`, with `PUBLIC_ANALYTICS_ENABLED=true` and `PUBLIC_ANALYTICS_MEASUREMENT_ID=G-XJ5SS9K3BR`. The implementation:

- is limited to the exact production host `periperi.ma` and a production-only protected configuration flag;
- rejects any Measurement ID other than `G-XJ5SS9K3BR`, keeping KARTI separate;
- sends one manual `page_view` and one `menu_view` on menu routes, with no automatic duplicate page view;
- tracks `glovo_click`, `whatsapp_click`, `phone_click`, `directions_click`, `instagram_click`, `language_switch` and `review_click` without order, revenue or personal-information parameters;
- exposes accept, reject and withdraw/manage controls in French, English and Arabic;
- sets `allow_google_signals: false` and `allow_ad_personalization_signals: false`, does not send user-provided data and does not install `GTM-PMZCV9J6`;
- disables GA4 enhanced measurement in the stream so automatic page views/outbound-click events cannot duplicate the manual event contract;
- limits debug mode to visits carrying the explicit `gtm_debug` query parameter.

The event-reception defect was in the local queue shim: it pushed arrays made from `arguments`, while the Google tag expects the canonical `Arguments` objects (`dataLayer.push(arguments)`). The queue therefore appeared populated and `gtag.js` loaded, but no `/g/collect` request was emitted. Commit `8022cff` restores the canonical queue and retains the consent defaults, advertising denials and manual event contract.

The authorized production consent test loaded the exact GA script after acceptance, removed it after rejection/withdrawal, and kept the manage control available. All six localized production routes returned successfully with the exact measurement ID and localized language. Admin, staging, preview, localhost and non-apex hosts remain excluded by the exact-host guard.

The agreed event contract is `page_view`, `menu_view`, `glovo_click`, `whatsapp_click`, `phone_click`, `directions_click`, `instagram_click`, `language_switch` and applicable `review_click`. No event contains order, revenue or unnecessary personal-information fields. Fresh live production verification confirmed the following after acceptance: one `page_view` per tested route, `menu_view` on the three menu routes, and GA4 request-body reception for `glovo_click`, `whatsapp_click`, `phone_click`, `directions_click`, `instagram_click`, `language_switch` and `review_click`, all with the exact Measurement ID. No duplicate page-view or interaction event was observed. These are interaction signals, never orders or revenue.

Acceptance check on 16 December 2026 used a fresh production browser visit with explicit consent and the debug query marker `?gtm_debug=analytics-acceptance-20261216`. Realtime then showed 1 active user and the event rows `page_view` (6), `menu_view` (2), `language_switch` (1) and `glovo_click` (1), with `first_visit`, `session_start` and `user_engagement` also present. This confirms actual reception by the dedicated stream, not only a collection-endpoint response. The exact stream identity remained `Peri Peri Grill — Website` / `16561380248` / `G-XJ5SS9K3BR`; its details page still displayed the stale “no data in the last 48 hours” warning, which conflicts with the live Realtime data. The only data filter is `Internal Traffic`, operation `Exclure`, state `Test`, so it is not excluding the visit.

DebugView still showed `0` development devices/events, and Google Tag Assistant could not establish a debug connection in this Browser Use session. Standard Events → Événements récents still displayed Google’s “first events will appear within 24 hours” message; Événements clés exposed only the disabled system `purchase` row. Consequently, the supported native key-event controls were not yet available for `glovo_click`, `whatsapp_click`, `phone_click` or `directions_click`. No event-generation rule or duplicate event was created, and `purchase` remains disabled. Apply only those four native key-event stars after Google surfaces the genuine event names.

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
4. Recheck DebugView and standard Events after Google’s normal processing window; Realtime already showed the fresh consented visit, while the live collection endpoint returned HTTP 204 for the exact stream.
5. When the genuine event names appear, mark only `glovo_click`, `whatsapp_click`, `phone_click` and `directions_click` as key events. Keep outbound interactions classified as intent signals, never orders or revenue.
6. Continue the normal Search Console, GA4 and GBP reporting cadence using the dedicated property and the reports listed in the measurement guide.

No credentials, secrets, recovery tokens, paid services, duplicate properties or duplicate production resources were created.
