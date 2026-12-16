# Peri Peri Grill — Google Services Setup Report

**Prepared:** 16 December 2026 (Africa/Casablanca)
**Scope:** GA4 stream verification, consent-gated implementation and Search Console association preparation
**Production code:** validated by exact-SHA CI for `4cc1437`; production activation still requires privacy approval
**Published content:** `v8`, published 15 December 2026 at 07:28 (Africa/Casablanca)

This report records actions and observations made through the authenticated Google, Browser Use and Cloudflare workflows. It contains no credentials, OAuth tokens, DNS verification values, recovery codes or private account data.

## Status summary

| Area | Status | Evidence / remaining action |
|---|---|---|
| Search Console Domain property | COMPLETED AND VERIFIED | `sc-domain:periperi.ma` verified through DNS in the authenticated Google session. |
| Search Console sitemap | COMPLETED AND VERIFIED | `https://periperi.ma/sitemap.xml` accepted; six pages discovered; zero videos discovered. |
| Search Console route inspection | COMPLETED AND VERIFIED | `/`, `/en`, `/ar`, `/menu`, `/en/menu` and `/ar/menu` all reported as being on Google. Priority indexing requests were submitted for the three localized menu routes. |
| Cloudflare DNS | COMPLETED AND VERIFIED | The existing apex Google TXT record was preserved and the new Search Console TXT value was added exactly as provided by Google. Values are intentionally redacted here. |
| Google Business Profile | SUBMITTED — pending Google review/publication | The existing managed listing was found; the approved description, HTTPS website/menu URLs and three authentic photos were submitted. No duplicate was created and address, phone, category and hours were preserved. |
| GA4 | IMPLEMENTED — inactive pending owner/privacy approval | The dedicated Peri Peri Grill property and stream were verified. The website implementation is fail-closed, consent-gated and not active until the protected production flag is enabled after approval. |
| Exact-SHA GitHub CI | COMPLETED for prepared release | Commit `4cc1437` passed CI run [49762988813](https://github.com/elmochilyas/RestoWebsite/actions/runs/49762988813), including privacy, i18n/SEO, lint, local migration, tests, audit, both builds, artifact checks and Cloudflare dry-run. Any activation commit must pass the same gates again. |
| GA4 property settings | COMPLETED AND VERIFIED | Property `567148594` is `periperi`; reporting timezone is Morocco and display currency is Moroccan dirham (MAD). |
| GA4 web stream | COMPLETED AND VERIFIED | `Peri Peri Grill — Website`, `https://periperi.ma`, stream `16561380248`, Measurement ID `G-XJ5SS9K3BR`. Google reported no data received during verification because the site remains inactive. |
| GTM | NOT INSTALLED | `GTM-PMZCV9J6` was inspected only. No GTM container, tag or installation snippet was added. |
| Search Console ↔ GA4 | PREPARED — final confirmation pending | The verified `sc-domain:periperi.ma` property is available in the GA association flow. Google warns that the association records the operator email for authorized users; the final association action awaits approval of that disclosure. |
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

The authenticated Google Analytics session is on the dedicated `periperi` account/property, not KARTI. The verified web stream is **Peri Peri Grill — Website** at `https://periperi.ma`, stream ID `16561380248`, Measurement ID `G-XJ5SS9K3BR`. The property ID is `567148594`. Reporting timezone is **Morocco** (`GMT+00:00` in the current Google UI) and the display currency is **Moroccan dirham (MAD)**.

The repository now has one public implementation path. It loads no Google script, creates no GA cookie and sends no request until the visitor accepts analytics. The implementation:

- is limited to the exact production host `periperi.ma` and a production-only protected configuration flag;
- rejects any Measurement ID other than `G-XJ5SS9K3BR`, keeping KARTI separate;
- sends one manual `page_view` and one `menu_view` on menu routes, with no automatic duplicate page view;
- tracks `glovo_click`, `whatsapp_click`, `phone_click`, `directions_click`, `instagram_click`, `language_switch` and `review_click` without order, revenue or personal-information parameters;
- exposes accept, reject and withdraw/manage controls in French, English and Arabic;
- sets `allow_google_signals: false` and `allow_ad_personalization_signals: false` and does not install `GTM-PMZCV9J6`.

GA4 is still inactive in production until the owner/privacy approver explicitly authorizes visitor tracking. The protected deployment values must remain disabled until that approval. After activation, `glovo_click`, `whatsapp_click`, `phone_click` and `directions_click` are the intended key events; they are interaction signals only and never confirmed orders or revenue.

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
4. Approve the privacy notice, consent behavior and visitor tracking explicitly. This approval must also cover the Search Console association warning that the operator email is recorded and visible to authorized users.
5. After approval, enable `PUBLIC_ANALYTICS_ENABLED=true` with `PUBLIC_ANALYTICS_MEASUREMENT_ID=G-XJ5SS9K3BR` in the protected production configuration, run exact-SHA CI and deploy through the existing workflow.
6. Complete the prepared Search Console association, select the dedicated web stream, then verify Search Console reports, GA4 DebugView, Realtime, consent rejection/withdrawal and non-duplication.

No credentials, secrets, recovery tokens, paid services, duplicate properties or duplicate production resources were created.
