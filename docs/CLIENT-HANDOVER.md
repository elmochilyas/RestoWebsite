# Peri Peri Grill — Client Handover

**Prepared:** 15 December 2026 (Africa/Casablanca)
**Current production code release:** `8022cff` (GA4 event-delivery repair; exact-SHA CI passed)
**Public renderer release:** `54a3044` (localized SEO renderer correction; exact-SHA CI passed)
**Current published content snapshot:** `v8`, published 15 December 2026 at 07:28 (Africa/Casablanca)
**Site:** [https://periperi.ma/](https://periperi.ma/)

This handover contains operating instructions and owner decisions still required. It contains no passwords, tokens, private keys or recovery codes.

The final Google-services evidence is recorded in [docs/GOOGLE-SERVICES-SETUP-REPORT.md](GOOGLE-SERVICES-SETUP-REPORT.md). It contains statuses and redacted evidence only; it never contains credentials or verification values.

## Public website

- [French home](https://periperi.ma/)
- [French menu](https://periperi.ma/menu)
- [English home](https://periperi.ma/en)
- [English menu](https://periperi.ma/en/menu)
- [Arabic home](https://periperi.ma/ar)
- [Arabic menu](https://periperi.ma/ar/menu)

The public sitemap is [https://periperi.ma/sitemap.xml](https://periperi.ma/sitemap.xml).

## Administration

Open the protected [administration dashboard](https://admin.periperi.ma/). Unauthenticated requests redirect to the dashboard’s application email/password sign-in; the deployed configuration keeps the development-auth bypass disabled. The dashboard also remains behind the configured access boundary, whose identity-provider settings are maintained outside this repository. Use an approved administrator identity. Never share an administrator password or access token in a ticket, document, chat or source file.

### Menu items and prices

1. Open **Menu** and search for the item or select its category.
2. Open the item, change only the intended name, description, availability, image or price fields, and save. Prices are entered in MAD/DH.
3. Keep the existing 10 sections, 54 items, confirmed prices and 75 MAD offers unless the owner explicitly approves a menu change.
4. Use the **Preview** link in the publication strip to inspect the draft. Visitors do not see a saved draft.
5. Run the publication check at **Publication**, review warnings and publish only after the owner approves the complete change set.

### Authentic menu photographs

The production media evidence identifies 30 authentic menu-photo assignments. All 30 were individually verified through the dashboard owner-confirmation workflow and are now published as verified media; the published menu JSON-LD emits 30 `MenuItem.image` values. The verification fix also persists the provenance-derived verification status, so the dashboard and public snapshot agree.

For future changes, use the same workflow for each confirmed assignment:

1. Open **Media**, search for the assigned photograph and open its detail panel.
2. Confirm that the photograph matches the source evidence and the named menu item.
3. Set provenance to **Restaurant photo — owner confirmed**, tick the explicit owner-confirmation checkbox, and ensure the French alt text accurately describes the dish.
4. Save the media record. It is a draft update; do not delete, archive or revoke the asset.
5. In **Publication**, run the check, preview the menu, and publish the approved batch.

The completed release verified only the 30 evidence-backed assignments individually. Do not bulk-verify all uploaded media, generated placeholders, unreferenced records or ambiguous candidates. The 24 missing-photo items remain without image references and were untouched.

The 30 evidence-backed assignments are recorded in [the production media audit](../artifacts/media-integration/PRODUCTION-MEDIA-AUDIT.md). The confirmed-assignment, original-source and video contact sheets are private evidence preserved in `C:\Users\elmoc\Desktop\RestoWebsite-Archive\2026-12-15\untracked-worktree\artifacts\media-integration\` and are not part of the production source tree.

### Uploading photographs and videos

Use **Media → Add media**. Choose the intended usage, provide a useful title, accurate alt text and provenance, then let the dashboard prepare the responsive files locally in the browser. Restaurant photographs are unverified by default. A temporary placeholder is never evidence of the restaurant.

For video, upload MP4 H.264/AAC or WebM within the dashboard’s stated limit, review the generated poster and preview, and assign it to a gallery slot through the content editor. Keep video autoplay/mute behavior and captions intact. Publish only after the preview and publication check pass.

### Opening hours and restaurant facts

Open **Restaurant** to edit opening hours, address, phone, map link and other restaurant facts. Mark facts as verified only against an authoritative current source. Check holiday hours separately; the normal schedule currently shown on the published site is Monday–Thursday/Saturday/Sunday 12:00–02:00 and Friday 14:30–02:00.

### Translations and localized SEO

Open **Content** and select `FR`, `EN` or `AR`. Edit the localized fields in their locale view. The translation checklist identifies machine-generated and needs-review content; these must remain unapproved until a human fluent in the language checks meaning, names, prices, tone and right-to-left presentation.

The published menu metadata is:

| Route | Title | Description |
|---|---|---|
| `/menu` | `Carte \| Peri Peri Grill - Agadir Bay — Poulet grillé, burgers & wraps` | `Découvrez la carte de Peri Peri Grill à Agadir Bay : poulet grillé à la flamme, burgers, wraps, tacos, plateaux à partager et livraison sur Glovo.` |
| `/en/menu` | `Menu \| Peri Peri Grill - Agadir Bay — Flame-Grilled Chicken` | `Explore Peri Peri Grill's Agadir Bay menu: flame-grilled chicken, sharing platters, burgers, wraps, tacos and Glovo delivery.` |
| `/ar/menu` | `قائمة الطعام \| بيري بيري غريل — خليج أكادير` | `اكتشف قائمة بيري بيري غريل في خليج أكادير: دجاج مشوي على اللهب، أطباق للمشاركة، برغر، راب وتوصيل عبر Glovo.` |

The French and English versions now render without the duplicated “Agadir Bay” phrase. The dashboard values were already correct; release `54a3044` fixed the public brand-normalization composition. The metadata remains editable through the dashboard.

Version `v8` also published the owner-approved localized content below through the dashboard workflow. The two changed English and two changed Arabic category-description rows were individually approved in the translation checklist from the owner’s exact approved wording. This was not a blanket approval of machine-assisted translations: all other English/Arabic rows that still require fluent human review remain outside that approval.

| Surface | Français | English | العربية |
|---|---|---|---|
| Grilled-chicken category | `Découvrez notre poulet mariné aux épices péri-péri et grillé à la flamme. Choisissez votre portion et vos accompagnements parmi les différentes formules de notre carte.` | `Discover our flame-grilled chicken marinated in peri-peri spices. Choose your portion and explore our meals with a selection of sides and sauces.` | `اكتشف دجاجنا المتبل بتوابل بيري بيري والمشوي على اللهب، واختر حجم الوجبة والأطباق الجانبية والصلصات من قائمتنا.` |
| Sharing/family category | `Partagez un repas en famille ou entre amis à Agadir Bay avec nos formules Duo, Family Feast et Mega Feast : poulet grillé, ailes de poulet et accompagnements selon la formule choisie.` | `Enjoy a meal with family or friends in Agadir Bay with our Duo, Family Feast and Mega Feast sharing platters, featuring grilled chicken, wings and sides depending on your selection.` | `استمتع بوجبة مع العائلة أو الأصدقاء في أكادير باي، مع وجبات Duo وFamily Feast وMega Feast للمشاركة، والتي تشمل الدجاج المشوي والأجنحة والأطباق الجانبية حسب اختيارك.` |
| Homepage visit/takeaway/delivery introduction | `Retrouvez Peri Peri Grill à Agadir Bay pour savourer votre repas sur place ou à emporter. Pour la livraison, commandez directement via Glovo.` | `Visit Peri Peri Grill in Agadir Bay for dine-in or takeaway. Prefer delivery? Order directly through Glovo.` | `زوروا مطعم بيري بيري غريل في أكادير باي للاستمتاع بوجباتكم داخل المطعم أو طلبها للسفري. وللتوصيل، يمكنكم الطلب مباشرة عبر Glovo.` |

### Preview, publish and restore

- **Preview:** use the Preview link from Menu, Content or Restaurant, then check all six public-language equivalents when a change affects shared content.
- **Publish:** open **Publication**, inspect the pending-change summary and warnings, open the confirmation dialog, and publish with a short change note. Publishing is the supported route for making approved drafts public. The latest successful publication is `v8`; the dashboard currently reports no pending changes.
- **Restore:** open **Publication**, choose a previous published/superseded/rolled-back version in the rollback selector, confirm the target and current version, and record the reason. Verify the restored preview before any subsequent publication.

Never edit the production database or object storage directly to bypass the dashboard’s version checks, audit trail or publication check.

## Missing product photographs

These 24 menu items have no unambiguous authentic product photograph in the supplied source evidence. They are intentionally untouched:

`Loaded Box`; `Tender Bites (5 pcs)`; `Cheese Bites (5 pcs)`; `Onion Rings`; `Potato Wedges`; `Sauce Péri-Péri Mayo`; `Sauce Sweet Chili`; `Menu Burger Enfant`; `Menu Nuggets Enfant`; `Menu Strips Enfant`; `Milkshake Oreo`; `Milkshake Vanille`; `Milkshake Ferrero Rocher`; `Pepsi`; `Pepsi Max`; `Fanta Orange`; `Schweppes Citron`; `Sprite`; `Poms`; `Eau Minérale`; `Oulmès gazeuse`; `Jus d’Orange Frais`; `Quart de Poulet`; `Demi-Poulet`.

Supply a clearly named original photograph for a missing item, then upload and review it through **Media**. Do not reuse an ambiguous candidate or mark a generated placeholder as authentic.

## Reviews and structured data

The website continues to show the legitimate, source-linked review excerpts and the display-only Google rating summary. The restaurant JSON-LD no longer emits a self-serving `aggregateRating` claim. Google’s [Local Business structured-data guidance](https://developers.google.com/search/docs/appearance/structured-data/local-business) and [review snippet guidance](https://developers.google.com/search/docs/appearance/structured-data/review-snippet) should be checked before any future review-schema change.

The neutral review request card uses the official URL `https://g.page/r/CZf5QleeCpadEBM/review` and invites genuine feedback in French, English and Arabic without requesting a positive review or offering an incentive. Files are in `artifacts/review-qr-card/`: `peri-peri-grill-review-card.pdf` (A6 print), `peri-peri-grill-review-card.png` and `peri-peri-grill-review-qr.svg`. The QR payload was decoded from the PNG and a rendered PDF page and matched the official URL.

## Search Console

The `periperi.ma` Domain property was verified in the authenticated Google Search Console session through DNS. The production sitemap was submitted successfully and Google reported six discovered pages. All six public routes were inspected and reported as being on Google. After the live FR/EN renderer correction, Search Console confirmed `/menu` and `/en/menu` and queued both for priority crawling; the Arabic menu was unchanged. See the [Google-services setup report](GOOGLE-SERVICES-SETUP-REPORT.md) for the evidence record.

## Google Business Profile

The existing owner-managed listing was located in the authenticated Google session; no duplicate was created and address, phone, category and normal hours were left unchanged. The approved website URL `https://periperi.ma/`, menu URL `https://periperi.ma/menu`, description and three authentic menu photographs (Chicken Supreme, Grill Box and Family Feast) were submitted through the profile editor. Google shows the description, links and three photos as **pending review/publication**; Google’s review queue is the remaining external step.

## Remaining owner-dependent or external actions

- Wait for Google’s review/publication processing for the submitted GBP description, URLs and three photos; do not create a duplicate listing or alter the untouched address, phone, category or hours.
- Have a fluent human review the remaining English and Arabic translations and explicitly approve them only if their meaning, names, prices, tone and Arabic right-to-left presentation are correct. Only the four exact v8 category-description entries listed above were individually approved; no blanket machine-generated translation approval was made.
- Supply clearly named authentic source photographs for any of the 24 missing menu items if the owner wants those items illustrated; the 24-item inventory remains untouched.
- Search Console indexing requests for `/menu` and `/en/menu` are queued from the renderer correction; allow Google to recrawl and process them. No additional submission is needed immediately after v8.
- Recheck DebugView and the standard Events screen after Google’s normal processing window. The 16 December 2026 acceptance check already showed 1 active user in Realtime with `page_view`, `menu_view`, `language_switch` and `glovo_click`; the KARTI Analytics property is untouched.

## Final release evidence

- Published content: `v8`, published 15 December 2026 at 07:28 (Africa/Casablanca); the dashboard reports no pending changes. The preview reported 0 blocking issues and 1 warning for three unverified facts excluded from structured data.
- Public verification: all six routes returned successfully; each exposes 10 menu sections, 54 menu items and 30 `MenuItem.image` values. The 75 MAD offers remain intact.
- Code correction commits: `3e660b2`, `c1610e1`, `54a3044` and `b20d51f`; exact-SHA CI passed for the current admin editor release in run [49481835762](https://github.com/elmochilyas/RestoWebsite/actions/runs/49481835762). The public Worker version remains `dc1a341c-34f4-49da-b914-bc0d54ef1d56`; the admin Worker version is `932faebd-f004-4adc-9ac2-87a6358cfbcd`.
- GA4 event-delivery repair: commit `8022cff`; exact-SHA CI passed in run [49780910565](https://github.com/elmochilyas/RestoWebsite/actions/runs/49780910565) with 15 test files and 134 tests. The public Worker deployed after CI is version `a3e44bb0-b870-4def-8522-b699f32a7c69`.
- Review structured data: legitimate visible review excerpts remain; no unsupported aggregate rating or self-serving LocalBusiness review JSON-LD is emitted.
- Search Console: `/menu` and `/en/menu` were inspected as being on Google and priority indexing requests were queued after the live renderer correction; `/ar/menu` was unchanged.
- GBP: the approved description, HTTPS website/menu URLs and three authentic photos remain recorded as pending Google review/publication. The current authenticated Business Profile Manager showed 0 businesses, so no pending-edit panel was available; no change was submitted.

## GA4 and consent-gated measurement

The dedicated GA4 setup is active as property `periperi` / `567148594`, web stream **Peri Peri Grill — Website** / `16561380248`, Measurement ID `G-XJ5SS9K3BR`. The property uses Morocco reporting time and MAD currency. `GTM-PMZCV9J6` was inspected but not installed, and KARTI Analytics remains separate. The verified `sc-domain:periperi.ma` Search Console property is associated with this stream; Google recorded `elmochilyas@gmail.com` as the authorized operator on 16 December 2026, and the Search Console reports are visible in Analytics.

The public layout contains a localized FR/EN/AR consent notice. Before acceptance it loads no Google Analytics script, sends no GA request and creates no GA cookie. Rejecting keeps tracking inactive; the persistent manage control withdraws consent, removes known `_ga` cookies and prevents further events. The code accepts only the exact production host and dedicated Measurement ID, so admin, staging, preview, localhost and other hosts stay inactive. The production acceptance/rejection/withdrawal checks passed against Worker `a3e44bb0-b870-4def-8522-b699f32a7c69`.

The production event contract is one manual `page_view`, one `menu_view` on each menu route, `glovo_click`, `whatsapp_click`, `phone_click`, `directions_click`, `instagram_click`, `language_switch` and applicable `review_click`. Enhanced measurement is disabled to prevent automatic duplicates. Google Signals, advertising personalization and user-provided data are disabled/absent. The live browser verification received the expected event names in GA4 request bodies with the exact Measurement ID, without duplicate page views or interactions. These are interaction signals, never completed orders or revenue.

The original delivery defect was the local `gtag` shim pushing arrays instead of the canonical `Arguments` objects expected by Google’s tag queue. That allowed the script to load while preventing `/g/collect` emission. Commit `8022cff` corrected the queue. After the fix, acceptance produced HTTP 204 collection responses; rejection and withdrawal produced no Google Analytics script, cookie or request.

Final acceptance check on 16 December 2026: one fresh production browser visit accepted the FR consent notice and appeared in the dedicated property Realtime view as 1 active user. The visible event rows included `page_view` (6), `menu_view` (2), `language_switch` (1) and `glovo_click` (1), with `first_visit`, `session_start` and `user_engagement` also present. The visit used `?gtm_debug=analytics-acceptance-20261216`; DebugView nevertheless remained at `0` development devices/events, and Tag Assistant could not establish a debug connection, so DebugView is not claimed as successful evidence. Standard Events → Événements récents remained empty with Google’s 24-hour processing message, while Événements clés exposed only the disabled `purchase` row. The four native key-event stars therefore remain pending; no duplicate event-generation rules were created and purchase remains disabled. Apply only `glovo_click`, `whatsapp_click`, `phone_click` and `directions_click` when the genuine names surface in the supported Events workflow.

## Administrator setup and recovery

- Grant dashboard access only to named owner/admin identities through the configured access gate and review the allowlist periodically.
- Use unique administrator credentials with MFA at the identity provider. Do not place credentials in this repository or in the handover.
- If access is lost, recover the identity-provider account using its official recovery process and have the infrastructure owner verify the administrator allowlist. Rotate access through the protected deployment/secret-management path if compromise is suspected.
- Keep recovery codes in the owner’s password manager or other approved offline recovery store. They must not be copied into source control, tickets or chat.
- After recovery, review the dashboard audit history and rotate any affected access credentials. Do not restore by editing D1, R2 or KV directly.

## Infrastructure and maintenance

The public site and protected dashboard are existing Cloudflare Workers backed by the existing D1/R2/KV resources and GitHub CI. Maintenance owners should:

- keep the repository’s exact-SHA CI gate green before production deployment;
- run privacy, i18n/SEO, lint, tests, build, dependency audit, artifact and deployment dry-run checks;
- deploy through the existing protected Wrangler/GitHub workflow and verify all six routes after release;
- preserve publication history and take the existing D1/R2/KV backups before material operational changes;
- monitor Worker errors, D1/R2/KV limits, domain/TLS/DNS, cache behavior and access-gate logs without exposing user data;
- reconcile menu prices, hours, Glovo, Maps, GBP and Search Console after owner-approved business changes.

No paid analytics, paid SEO service, Google Ads activation or new production resource is required for the current release.
