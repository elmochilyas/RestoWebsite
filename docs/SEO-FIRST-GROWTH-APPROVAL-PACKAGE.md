# Peri Peri Grill — First Growth Cycle Approval Package

Prepared: 15 December 2026 (Africa/Casablanca)

This began as the consolidated owner-review package for substantive content. It now also records the resulting approved publication. The current production baseline is v8; the corrected menu metadata remains the source of truth. The longer proposal table below is retained as the historical review record, while the exact approved v8 wording is recorded in the publication section.

## Approval rules

- Approve or reject the package as a whole, or identify exact rows for revision.
- FR proposals are editorial drafts, not an automatic authorization to publish.
- EN and AR proposals are machine-assisted drafts and require fluent human approval for meaning, menu names, prices, tone and RTL presentation. They must not be marked human-approved merely because they are present in the dashboard.
- Any approved change must be entered in the administration dashboard, previewed on all affected localized routes and published through the supported workflow.
- Prices, serving counts, hours, delivery coverage and review claims must be checked against the current published snapshot before publication.

## Current v7 audit

The existing menu already has ten sections and 54 items. The relevant French category introductions are factual and already cover the main commercial tasks:

| Section | Current v7 content summary |
|---|---|
| Plateaux à partager | Signature flame-grilled feasts with fries, sauces and sides. |
| Poulet braisé à la flamme | Fresh chicken marinated 24h in peri-peri spices, grilled over charcoal, with complete-meal options. |
| Burgers gourmets | Beef steaks or braised chicken fillets, cheddar and house sauces. |
| Wraps & Pitas roulés | Marinated chicken, fresh salad and peri-mayo in toasted flatbread. |
| Tacos grillés | Marinated meats, fries, cheese and peri-mayo. |

The homepage already identifies Peri Peri Grill in Agadir Bay, flame-grilled chicken, the visit/order details and the Glovo path. The live 15 December check found that the stored `/menu` and `/en/menu` descriptions already matched the approved values, but the public brand-normalization renderer duplicated `Agadir Bay` around the brand name. Release `54a3044` corrected that composition without changing the stored titles, descriptions or Arabic metadata. The English and Arabic category translation rows were not treated as human-approved without a fluent reviewer; only the four exact v8 category-description rows listed below were individually approved from the owner’s explicit wording.

## Published v8 result — 15 December 2026

The owner approved the exact wording for three existing surfaces. The dashboard saved the FR/EN/AR drafts, the two changed EN and two changed AR category-description rows were individually approved in the translation checklist, the private preview reported `0 blocage(s) · 1 avertissement(s)`, and the supported publication workflow published v8 at 07:28 (Africa/Casablanca).

| Surface | FR | EN | AR |
|---|---|---|---|
| Poulet braisé à la flamme | `Découvrez notre poulet mariné aux épices péri-péri et grillé à la flamme. Choisissez votre portion et vos accompagnements parmi les différentes formules de notre carte.` | `Discover our flame-grilled chicken marinated in peri-peri spices. Choose your portion and explore our meals with a selection of sides and sauces.` | `اكتشف دجاجنا المتبل بتوابل بيري بيري والمشوي على اللهب، واختر حجم الوجبة والأطباق الجانبية والصلصات من قائمتنا.` |
| Plateaux à partager | `Partagez un repas en famille ou entre amis à Agadir Bay avec nos formules Duo, Family Feast et Mega Feast : poulet grillé, ailes de poulet et accompagnements selon la formule choisie.` | `Enjoy a meal with family or friends in Agadir Bay with our Duo, Family Feast and Mega Feast sharing platters, featuring grilled chicken, wings and sides depending on your selection.` | `استمتع بوجبة مع العائلة أو الأصدقاء في أكادير باي، مع وجبات Duo وFamily Feast وMega Feast للمشاركة، والتي تشمل الدجاج المشوي والأجنحة والأطباق الجانبية حسب اختيارك.` |
| Homepage visit/takeaway/delivery | `Retrouvez Peri Peri Grill à Agadir Bay pour savourer votre repas sur place ou à emporter. Pour la livraison, commandez directement via Glovo.` | `Visit Peri Peri Grill in Agadir Bay for dine-in or takeaway. Prefer delivery? Order directly through Glovo.` | `زوروا مطعم بيري بيري غريل في أكادير باي للاستمتاع بوجباتكم داخل المطعم أو طلبها للسفري. وللتوصيل، يمكنكم الطلب مباشرة عبر Glovo.` |

No new URL, unsupported claim, price, media record, review markup, GA4 setting or KARTI property was changed. The 24 missing photographs remained untouched. Other machine-assisted EN/AR translation rows were not blanket-approved.

## Proposed before/after copy — owner approval required

The proposals are intentionally short and fact-based. They improve task clarity on existing surfaces; they do not create new URLs or hide text.

| Gap / target | Current before | Proposed after — FR | Proposed after — EN (human review required) | Proposed after — AR (human review required) | Measure |
|---|---|---|---|---|---|
| Grilled/peri-peri chicken; `/menu` → Poulet grillé | Existing verified FR description: “Poulet frais mariné 24h aux épices secrètes péri-péri et grillé sur braise ardente. Repas complets avec frites, boisson et sauce.” | “Poulet frais mariné 24 h aux épices péri-péri, puis grillé à la flamme sur charbon. Choisissez votre formule avec frites, boisson et sauce.” | “Fresh chicken marinated for 24 hours in peri-peri spices, then flame-grilled over charcoal. Choose a meal with fries, a drink and sauce.” | “دجاج طازج متبل لمدة 24 ساعة بتوابل بيري بيري، ثم مشوي على اللهب فوق الفحم. اختر وجبتك مع البطاطس والمشروب والصلصة.” | Chicken/peri-peri query CTR, menu clicks, Glovo clicks |
| Sharing/family; `/menu` → Plateaux | Existing verified FR description is generic: “Nos festins signature grillés à la flamme, servis avec frites, sauces et accompagnements.” | “Des formules à partager comme Duo, Family Feast et Mega Feast, avec poulet grillé, ailes, frites, riz et sauces selon la formule.” | “Sharing options including Duo, Family Feast and Mega Feast, with grilled chicken, wings, fries, rice and sauces depending on the meal.” | “خيارات للمشاركة مثل ديو وفاميلي فيست وميغا فيست، مع الدجاج المشوي والأجنحة والبطاطس والأرز والصلصات حسب الوجبة.” | Share-category engagement, `family restaurant`, menu views |
| Burgers, wraps and tacos; `/menu` sections | Existing verified FR category descriptions are present; the captured query evidence is small (`burger agadir bay` 5 impressions, position 6.4; `tacos agadir` 2, position 30). | Keep the existing category copy. Add no new claims; add only a natural menu navigation label if the dashboard already supports it. | Keep existing machine-assisted descriptions until reviewed; no publication approval implied. | Keep existing machine-assisted descriptions until reviewed; no publication approval implied. | Category-query impressions/CTR, menu engagement |
| Delivery/takeaway; homepage visit/order area | Existing v7 exposes Glovo ordering and on-site/takeaway context. Coverage and hours must remain owner-confirmed. | “Sur place ou à emporter à Agadir Bay. Pour la livraison, commandez via Glovo.” | “Dine in or take away in Agadir Bay. For delivery, order through Glovo.” | “تناول الطعام في المطعم أو خذه معك في خليج أكادير. للتوصيل، اطلب عبر Glovo.” | GBP website/menu actions, Glovo clicks, delivery queries |
| Local discovery; `/` | Existing v7 already names Agadir Bay, address, hours, map, phone and ordering actions. | No text replacement recommended until an owner-approved metadata/body variant is selected; preserve the corrected v7 metadata. | No replacement recommended before translation review. | No replacement recommended before translation review. | `agadir bay`/restaurant CTR, GBP directions |

### Publication sequence used for v8

1. Owner confirmed the exact factual FR/EN/AR wording in the execution request.
2. Entered the approved values in the dashboard only; prices, media, item availability and the 24 missing photographs were unchanged.
3. Individually approved only the four changed EN/AR category-description rows; other machine-assisted rows remained outside that approval.
4. Previewed the six localized routes and confirmed 0 blockers plus the expected unverified-facts warning.
5. Published v8 through the supported workflow, then verified all six live routes and structured-data counts. Existing Search Console requests were left to process; unchanged URLs were not resubmitted.

## Five-gap implementation matrix

| Gap | Actual evidence | Target | Expected benefit | Current action |
|---|---|---|---|---|
| Agadir Bay CTR | 71/53/42 impressions with 1/0/0 clicks at positions 5.2/9.1/9.2 | `/` | Better qualified local discovery | Package prepared; no publication without approval |
| Grilled chicken | `peri peri agadir` 37/2 at position 1.0; `peri peri chicken agadir` 2/0 at 1.0 | `/menu` chicken section | Stronger product-to-menu path | Short FR/EN/AR proposal prepared |
| Burgers/wraps/tacos | Burger and taco competitors have stronger visible category/location surfaces; site has existing sections | Existing `/menu` sections | Capture emerging product intent without URL duplication | Keep sections; review language and navigation |
| Sharing/family | Family/share seeds plus current Duo/Family Feast/Mega Feast catalog | `/menu` platters | Make group choice easier | Factual intro prepared |
| Delivery/takeaway | Delivery SERP is platform-led; `food delivery near me` produced a click; GBP has 1,874 menu views | Homepage order area and `/menu` | Reduce uncertainty at the order step | Glovo/takeaway line prepared; coverage confirmation required |

## GBP, reviews and citations

The owner-managed GBP panel showed the submitted website/menu/description and three photos pending; they were not resubmitted. The current profile shows 4.7 from 196 Google reviews, 54,098 views and 4,565 interactions for July–December 2026, with 1,931 directions, 487 website clicks and 1,874 menu views. These are profile metrics, not website conversions.

Google’s official review panel provided this direct link: [Leave a Google review](https://g.page/r/CZf5QleeCpadEBM/review). Google also displayed a QR code for the same link. Use it neutrally for genuine customers, never as an incentive or a request for only positive reviews. Review responses should remain factual and professional.

### Review card deliverables

The independent review-card action is complete. The print-ready A6 PDF, high-resolution PNG and standalone SVG QR are in `artifacts/review-qr-card/`. The QR payload was decoded from both the PNG and a rendered PDF page and matched `https://g.page/r/CZf5QleeCpadEBM/review` exactly. The card uses the existing green/yellow/orange/dark Peri Peri palette and provides French, English and Arabic wording without requesting a positive review or offering an incentive.

### Citation correction matrix

| Surface | Check | Authorized action | Status |
|---|---|---|---|
| Glovo | Name, menu prices, hours, website/order path | Correct through the owner’s authorized partner account | Prepared; no account access used |
| Yumlo | Name, address, phone, menu/availability and website | Request factual correction through listing controls | Prepared; no change made |
| Tripadvisor / Restaurant Guru | Name, address, phone, menu URL and category | Claim or correct only with owner authorization | Prepared; no change made |
| Bizniz / SAM / local guides | Old domain or inaccurate NAP | Personalized factual correction where an owner account or editor channel exists | No outreach sent |
| Facebook / Instagram | Profile name, phone, area, hours and order path | Owner-managed parity check | Prepared |

No paid links, mass emails, review manipulation or unauthorized messages were used.

## Owner-dependent decisions remaining

1. Have a fluent reviewer review the remaining English and Arabic translations explicitly; the four exact v8 category-description rows were individually approved and are not blanket approval for other rows.
2. Wait for Google to process the pending GBP description, HTTPS website/menu URLs and three authentic photos.
3. Use the official review link/QR with genuine customers.
4. Provide authorized third-party account access only if citation corrections are wanted.
5. Supply authentic source photos only if any of the 24 missing menu photographs are later to be addressed; this package did not change them.

GA4 remains disabled and KARTI Analytics remains untouched.
