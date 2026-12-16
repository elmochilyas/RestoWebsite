# Peri Peri Grill — SEO and Local Measurement Guide

Version: 16 December 2026
Property: `sc-domain:periperi.ma`
Analytics posture: dedicated GA4 active with explicit FR/EN/AR consent; KARTI Analytics untouched. Current public Worker version: `a3e44bb0-b870-4def-8522-b699f32a7c69`.

## Current first-cycle targets

These are operating goals, not forecasts. Use complete comparable periods only.

| Horizon | GSC goal | GBP goal |
|---|---|---|
| 30 days | ≥25 clicks, ≥1,200 impressions, ≥2.1% CTR, average position ≤8.4; four weekly captures | ≥750 interactions, ≥300 directions, ≥80 website clicks, ≥300 menu views, ≥25 calls |
| 60 days | ≥28 clicks, ≥1,300 impressions, ≥2.2% CTR, average position ≤8.2; two comparable 28-day periods | ≥780 interactions, ≥320 directions, ≥85 website clicks, ≥320 menu views, ≥28 calls |
| 90 days | ≥32 clicks, ≥1,500 impressions, ≥2.3% CTR, average position ≤8.0; qualified non-brand clicks above the visible 9-click approximation | ≥800 interactions, ≥330 directions, ≥90 website clicks, ≥330 menu views, ≥30 calls |

AI-report collection is a diagnostic goal: capture one comparable report by day 30, retain the 2-click/85-impression/2.4% baseline, and do not present the volatile report as a forecast. GBP historical activity is not attributed to the new website.

## Reporting principles

Use free, authenticated Google interfaces and the existing public site. Record the date range exactly as shown, the data freshness message, property, search type, language/location context and any visible filters. Search Console average position is an aggregated diagnostic, not an exact live ranking. GBP counts are profile actions, not orders or revenue. Neither platform provides complete website conversion attribution without additional measurement.

Never turn an unavailable volume into a zero. Use `unknown` for unavailable demand, organic difficulty, competitor traffic, conversion rate or backlink counts. Search Console impressions are impressions for this property, not total local demand.

## Weekly Search Console capture

1. Open [Search Console](https://search.google.com/search-console/) and select only `sc-domain:periperi.ma`.
2. Open Performance → Web search. Record the “Dernière mise à jour” message and search type.
3. Capture the last 7 complete days and last 28 complete days. If a 3-month selector overlaps the same short history, report that limitation rather than inventing a comparison.
4. Record clicks, impressions, CTR and average position.
5. Capture Queries, Pages, Countries, Devices and Search appearance. Use the native export if available; if the browser export is blocked, retain a private table capture and record the limitation.
6. Repeat with clearly documented filters only. Strict branded classification is `peri peri grill`/`periperi grill`; generic `peri peri chicken` is product intent. Keep a separate non-brand approximation that labels omitted/anonymized rows.
7. Group queries into the agreed clusters: brand, peri-peri/chicken, Agadir, Agadir Bay, burgers/wraps/tacos, menu/price, delivery/takeaway, French, English, Arabic.
8. Compare equivalent periods only when both periods exist. Never compare 7 days with 28 days without labeling the difference.

### Current baseline to copy forward

| Window | Range | Clicks | Impressions | CTR | Position |
|---|---|---:|---:|---:|---:|
| 7 days | 6–12 Dec 2026 | 17 | 880 | 1.9% | 8.4 |
| 28 days | 2–12 Dec 2026 | 22 | 1.11k | 2% | 8.4 |
| 3 months | 2–12 Dec 2026 | 22 | 1.11k | 2% | 8.4 |

## GBP monthly capture

1. Open the owner-managed Google Search profile for Peri Peri Grill — Agadir Bay.
2. Open Performances and record the selected period. The captured baseline is July–December 2026.
3. Record total profile interactions, profile viewers, searches that displayed the profile, Maps/Search device split, top search terms, menu views, calls, directions, website clicks, chat clicks and reservations.
4. Note partial current-month data. Do not compare a partial month with a completed month without labeling it.
5. Check pending edit status but do not resubmit unchanged edits. Record website/menu URL, description and photo approval separately.
6. Keep a neutral review process: ask all genuine customers, never offer incentives, never request only positive reviews, and respond accurately.

### Current GBP baseline

Period: July–December 2026. Total interactions: 4,565. Profile viewers: 54,098. Searches displaying profile: 33,261. Menu views: 1,874. Calls: 167. Directions: 1,931. Website clicks: 487. Chat clicks: 106. Reservations: 0.

Top visible search terms: `agadir bay`, `restaurants`, `agadir bay restaurant`, `peri peri grill - agadir bay, office centre, agadir`, and `restaurant agadir bay`. The profile currently shows 4.7 from 196 Google reviews, 50–100 MAD, Office Centre, Agadir 80000, phone 06 09 47 03 16, website/menu links and Glovo ordering. Three submitted authentic photos remain marked **EN ATTENTE** in the photo manager at capture time.

## SERP and competitor observation method

Use the same query, language, `gl=ma`, device class and approximate location notes. Capture date/time, query, local pack, organic results, PAA/related searches, delivery surfaces and visible profile facts. Mark results as personalized/location-dependent. Do not report a competitor’s traffic, conversion, private analytics, backlinks or organic difficulty without direct evidence.

The current research used: `restaurant Agadir Bay`, `peri peri chicken Agadir`, `burger Agadir Bay`, `tacos Agadir Bay`, `food delivery Agadir Bay`, and `مطعم أكادير باي`. Google Trends showed insufficient data for the three local comparison terms, so no volume is reported.

## Monthly report template

```text
Report period:
Search Console property/search type:
Data freshness:
Comparable period:

GSC: clicks / impressions / CTR / position:
Branded clicks / impressions (strict rule):
Non-branded visible approximation / omitted-query caveat:
Cluster changes:
Page changes:
Language and country changes:
Device changes:
Image/video/AI report state:

GBP period:
Profile views:
Search appearances:
Interactions:
Menu views:
Website clicks:
Calls:
Directions:
Chat:
Reservations:
Top search terms:

Indexing/canonical/hreflang observations:
Competitor SERP observations:
Content changes and publication dates:
Owner approvals/blockers:
Next evidence-led actions:
```

## Change log and attribution limits

For each content or code change record: exact page, old value, new value, source evidence, owner approval, preview result, publication version, deployment SHA if applicable, indexing request date and rollback path. Do not call a draft a publication.

Search Console attributes search clicks/impressions to Google search results, not completed visits, calls or orders. GBP attributes profile interactions, not completed orders or revenue. Glovo/Yumlo/other partners have their own attribution. GA4 interaction events are consent-gated signals, not confirmed orders or revenue.

## GA4 reporting

Use only the dedicated `periperi` property / `567148594`, stream `16561380248`, Measurement ID `G-XJ5SS9K3BR`. The reporting timezone is Morocco and the currency is MAD. The verified Search Console property `sc-domain:periperi.ma` is associated with stream `16561380248`; the Analytics navigation shows `Requêtes`, `Trafic issu de la recherche naturelle Google` and `IA générative` under Search Console.

Record the exact date range and freshness message for:

- visitors and sessions;
- organic search and traffic acquisition channels;
- landing pages, countries and device categories;
- `menu_view`, Glovo, WhatsApp, telephone, directions, Instagram, language-switch and review interactions;
- key events: `glovo_click`, `whatsapp_click`, `phone_click` and `directions_click`.

The site sends no advertising personalization or Google Signals, and does not send order, revenue or personal-information parameters. Enhanced measurement is disabled so manual page and interaction events do not duplicate automatic collection. Compare consented GA4 data only with comparable periods and report consent scope. Interaction key events indicate a click, not a confirmed order, call completion, visit or revenue.

Production verification record: all six localized routes returned with the exact Measurement ID; before consent there was no GA script, cookie or request; acceptance loaded the GA script and produced HTTP 204 requests to `www.google-analytics.com/g/collect` for `G-XJ5SS9K3BR`; rejection and withdrawal produced no further request. Request bodies contained `page_view`, `menu_view`, `glovo_click`, `whatsapp_click`, `phone_click`, `directions_click`, `instagram_click`, `language_switch` and applicable `review_click`, with no duplicate page views or interactions. The exact cause was a queue-shim bug: arrays made from `arguments` were pushed instead of canonical `Arguments` objects, so the script loaded without collection. Commit `8022cff` repaired this and Worker `a3e44bb0-b870-4def-8522-b699f32a7c69` is live.

Acceptance check on 16 December 2026: one fresh consenting production visit appeared in the dedicated GA4 Realtime view as 1 active user. The visible rows included `page_view` (6), `menu_view` (2), `language_switch` (1) and `glovo_click` (1), with `first_visit`, `session_start` and `user_engagement` also present. DebugView still showed `0` development devices/events and standard Events → Événements récents still displayed Google’s 24-hour processing message. Record the latter as Google reporting/UI processing delay, not as a zero in SEO reporting. The exact stream was verified as `Peri Peri Grill — Website` / `16561380248` / `G-XJ5SS9K3BR`; the stream detail warning about no data in the last 48 hours is stale relative to Realtime. Once the genuine names appear in standard Events, mark only `glovo_click`, `whatsapp_click`, `phone_click` and `directions_click` as key events. Do not create replacement event rules.

Private captures for this research are kept under the ignored local path `artifacts/seo-research-20261215/`. They contain no credentials, tokens or account screenshots. Public docs contain the evidence summaries only.

## First-cycle change log

| Date | Change | Public effect | Verification |
|---|---|---|---|
| 15 Dec 2026 | Added evidence-led priority queue, five-gap package, targets and citation/review workflow notes | Documentation only; v7 unchanged | Local diff; no deployment or indexing request |
| 15 Dec 2026 | Corrected the public brand-normalization composition that duplicated `Agadir Bay` in FR/EN menu descriptions; created the neutral FR/EN/AR review card | Public code release `54a3044`; content snapshot v7 unchanged | Exact-SHA CI run [49478369291](https://github.com/elmochilyas/RestoWebsite/actions/runs/49478369291); live six-route check; `/menu` and `/en/menu` indexing requests queued |
| 15 Dec 2026 | Opened GBP official review-request panel | No profile content changed | Official link `https://g.page/r/CZf5QleeCpadEBM/review`; QR displayed by Google |
| 15 Dec 2026 | Published the owner-approved FR/EN/AR grilled-chicken, sharing/family and homepage visit/takeaway/delivery content through the dashboard | Content snapshot v8; no new route, price, media, review or analytics change | Dashboard preview: 0 blockers and 1 warning; six live routes returned 200 and contained the approved localized text; 10 sections, 54 items, 75 offers and 30 images preserved |
