# Peri Peri Grill — SEO/GEO Baseline Audit

Audit date: 2026-12-10 (Africa/Casablanca)

> Historical baseline only. The subsequent implementation, Google-services work and
> competitive growth cycle superseded its findings. Current production is the v8
> six-route release; see `docs/CLIENT-HANDOVER.md` and `docs/SEO-GEO-IMPLEMENTATION-REPORT.md`.

Scope: live `https://periperi.ma`, the public source implementation, and the
authenticated admin/preview entry points where an active session was available.
No paid SEO tools, external SEO APIs, GA4 activation, media deletion, or
replacement of the 24 pending menu photographs was performed.

## Executive result

The four published videos and social sharing images are closed on the live
public Worker. The final production code revision is
`3e45ee832d521f387c75e0f414fe14cc009502fc`; GitHub CI passed for that exact
SHA. The public Worker deployment returned version
`39c72cf6-9429-43f5-b5a2-f59334cf3577`.

The current public indexable surface is French only: `/` and `/menu`. English
and Arabic are deliberately unpublished and return `404` with
`X-Robots-Tag: noindex, nofollow`; this is consistent with the publication
state and is not treated as an accidental crawl defect.

One genuine P1 defect remains: the embedded Google Maps iframe is blocked by
the public Content Security Policy. The external Google Maps link remains
available. No major SEO campaign should begin until the owner decides whether
to correct that embed and whether English/Arabic should be translated and
published.

## Media closure evidence

- Four live gallery cards were verified on desktop and a narrow mobile-size
  viewport.
- Each card has a published MP4 source and a poster. The first visible cards
  load immediately; later cards initially have no `src` and load when brought
  into view or played.
- All four videos reached `readyState=4`, reported finite durations, and
  responded to play/pause controls. Desktop and mobile navigation brought all
  four cards into view.
- The modal video exposes native controls. Seeking was verified by clicking the
  native timeline on desktop and mobile; the current time changed while the
  video remained usable.
- Closing the modal hid it, restored document overflow, returned focus to the
  originating card, removed the modal `src` attribute, and reset media
  `readyState` to `0`.
- The live home page contains four `data-src` video sources and one controlled
  modal video. The live menu page contains no gallery videos, as expected.
- `/` and `/menu` now emit both `og:image` and `twitter:image`. Both resolve to
  the same published WebP product photo and returned HTTP 200 with
  `image/webp`.
- The 30 confirmed product photographs, four published videos, publication
  history, and all pending source-asset gaps were preserved. No historical or
  unreferenced media was removed.

The live admin locale selector and locale-specific SEO editor were not
re-authorized in this pass: the existing browser session expired after the
locale interaction and both `/publication` and `/preview` redirected to login.
Source verification shows locale buttons persist `admin_ui_locale`, content
SEO loads by `locale`, and SEO updates include `pageId` and `locale`. A fresh
authenticated owner check is still required for the private preview.

## Live technical baseline

| Area | Current implementation and evidence | Assessment |
|---|---|---|
| HTTPS and security | HTTPS works; HSTS, CSP, `X-Frame-Options: DENY`, CORP, COOP, and restrictive Permissions Policy are present. | Pass, except the map iframe CSP gap below. |
| Crawlability | `robots.txt` is HTTP 200, allows `/`, and points to `/sitemap.xml`. | Pass. |
| Sitemap | HTTP 200, public cache header, two URLs (`/`, `/menu`), each with `fr` and `x-default`. | Correct for the one published locale; expand when locales are approved. |
| Canonical | `/` canonicalizes to `https://periperi.ma/`; `/menu` canonicalizes to `https://periperi.ma/menu`. | Pass. |
| Hreflang | Published pages emit `fr` and `x-default`; English and Arabic are not emitted because they are unpublished. | Correct lifecycle behavior. |
| Titles/descriptions | Both published pages have distinct French titles and descriptions. | Pass; review copy for search intent after business approval. |
| Open Graph/X | `og:image`, dimensions, alt text, and standards-compatible `twitter:*` names now exist on both pages. | Fixed and verified live. |
| Structured data | `WebSite`, `WebPage`, `FastFoodRestaurant`, `Menu`, and menu-page `BreadcrumbList` are present. | Valid baseline; Menu is currently only a named URL node. |
| Local entity data | Live JSON-LD and visible page use Peri Peri Grill, Office Centre, Agadir 80000, Morocco, and `+212 609 470 316`; geo and verified weekly hours are present. | Pass subject to owner/GBP confirmation. |
| Reviews | Google review excerpts and links are visible. Aggregate rating is intentionally not emitted. | Safe posture; do not add ratings without source verification. |
| Images | Live home/menu HTML contained 25/19 images respectively; all sampled image tags had alt text. Product media uses published WebP variants. | Pass baseline; measure image dimensions and CWV in an approved field run. |
| Video | Four gallery videos have posters, captions where provided, custom play/mute controls, lazy source loading, and a native-control modal. | Fixed and verified live. No VideoObject schema is present. |
| Semantic HTML/internal links | SSR headings, landmarks, address, hours table, skip link, menu links, maps, phone, WhatsApp, Glovo, and Instagram links are present. | Pass baseline. |
| Mobile/accessibility | Narrow viewport interaction passed for gallery navigation, playback, seek, close, and focus return. | Targeted pass; full WCAG audit and device matrix remain separate work. |
| HTML caching | HTML responses returned no explicit `Cache-Control`; `robots.txt` and sitemap use `public, max-age=3600`. | P2 performance opportunity; do not cache SSR publication pages until invalidation is tested. |
| Analytics | No GA4 activation was performed. | Correct: requires an approved Measurement ID and privacy authorization. |

## Prioritized improvement plan

### P0 — Critical

No P0 SEO/GEO or media issue was evidenced in this audit.

### P1 — High impact

| Issue | Evidence | Business impact | Recommended correction | Complexity | Client input | Cost |
|---|---|---|---|---|---|---|
| Embedded Google Maps is blocked | Browser inspection showed a blocked Google Maps iframe (`chrome-error://chromewebdata/`). The live CSP contains `default-src 'self'` but no `frame-src` allowance. | Weakens local conversion and makes the location section visibly incomplete. | Add a narrowly scoped `frame-src` for the approved Google Maps origin(s), keep the direct Maps link, redeploy, and re-test desktop/mobile. | Low | Confirm approved Google embed origin. | None expected. |
| English/Arabic are not published | `/en`, `/en/menu`, `/ar`, `/ar/menu` return 404/noindex; sitemap and hreflang contain French only. | No English/Arabic organic or answer-engine landing pages are currently eligible. | Approve translations, localized titles/descriptions/alt text/menu copy, review RTL, set locale publication flags, then verify six URLs and reciprocal hreflang. | Medium | Required: translations, cultural/menu review, publication approval. | Translation cost may apply; no SEO-tool cost. |
| Search Console readiness is unconfirmed | No verified Search Console property, sitemap submission, URL Inspection result, or indexing report was available in the repository/live evidence. | Indexing and coverage problems cannot be distinguished from ranking performance. | Verify the domain property, submit the live sitemap, inspect `/` and `/menu`, and record coverage/Enhancements. | Low | Required: owner access and verification method. | None expected. |
| Google Business Profile alignment is unconfirmed | The website exposes NAP, hours, map link, and review link, but GBP ownership and field parity were not available. | Inconsistent local data can reduce trust and map visibility. | Owner verifies business name, address, phone, hours, category, menu URL, photos, and service attributes in GBP. | Low | Required: GBP owner/manager access and factual confirmation. | None expected; optional profile services may cost money. |

### P2 — Important

| Issue | Evidence | Business impact | Recommended correction | Complexity | Client input | Cost |
|---|---|---|---|---|---|---|
| Menu structured data is sparse | Live `Menu` JSON-LD contains only `@id`, URL, name, and language; no `MenuSection`/`MenuItem`/`Offer` nodes. | Less machine-readable menu detail for search and answer systems. | Add sections/items/offers only from the published snapshot, with exact names, prices, availability, currency, and images. | Medium | Required: approve price/availability accuracy and language coverage. | None expected. |
| HTML cache policy is unspecified | Home/menu HTML returned no explicit `Cache-Control`; the Worker uses live publication data. | Repeat visits may pay avoidable SSR cost; unsafe caching could expose stale publication state. | Measure TTFB/CWV first, then add conservative HTML caching with publication-version revalidation/invalidation. | Medium | Confirm freshness SLA for publication changes. | None expected. |
| Video SEO is not enriched | Videos are embedded in a gallery; no `VideoObject` nodes or dedicated watch URLs were found. | Search engines have less context for individual videos; however the pages are not video-first pages. | Add `VideoObject` only if titles, descriptions, thumbnails, durations, upload dates, and stable public URLs are maintained. | Medium | Required: approve copy, captions, dates, and whether dedicated URLs are wanted. | None expected. |
| Field CWV measurement is missing | No live Lighthouse/CrUX/Search Console CWV measurement was available. Repository checks pass, but they are not field metrics. | Performance prioritization would otherwise be guesswork. | Run approved mobile/desktop Lighthouse and Search Console/CrUX checks; record LCP, INP, CLS, TTFB, and media transfer cost. | Low | Required: approved measurement environment and privacy constraints. | None expected; paid tools not required. |
| Full device/accessibility matrix is missing | Targeted desktop and narrow viewport interactions passed; this is not a full WCAG audit across screen readers, keyboard paths, or physical devices. | Unseen barriers can reduce bookings and local conversions. | Run keyboard, focus, reduced-motion, contrast, screen-reader, and 320–1440px checks; fix only evidenced failures. | Medium | None for testing; content decisions may need approval. | None expected. |

### P3 — Optional

| Improvement | Current posture | Recommendation | Complexity / input / cost |
|---|---|---|---|
| `sameAs` entity links | Visible Instagram, Maps, WhatsApp, and Glovo links exist; restaurant JSON-LD does not currently expose a `sameAs` array. | Add only stable official profiles after owner confirmation. | Low / owner confirmation / none expected. |
| Aggregate ratings/review schema | The site explicitly says rating/count will be published after verification and does not emit `AggregateRating`. | Keep suppressed until the source, count, and eligibility are verified. | Low / required evidence / none expected. |
| Restaurant type refinement | `FastFoodRestaurant` is a specific valid LocalBusiness subtype. | Consider `Restaurant` only if it better describes the business; this is not a defect. | Low / owner preference / none expected. |
| Competitor content comparison | No rankings, traffic, keyword volumes, or competitor statistics were fabricated. | Maintain a qualitative comparison set: [Roastery Agadir Bay](https://roasteryagadir.com/), [Friends Eatery menu](https://restaurantfriends.ma/menu/), [El Toro menu](https://eltoroagadir.com/en/menu), and broader grill competitors such as [Nil Bleu](https://www.nilbleu.ma/agadir-restaurants). Compare entity clarity, menu indexability, language coverage, reviews, and local landing pages only with direct evidence. | Low / no input for first pass / no paid tools. |

## GEO / answer-readiness assessment

“GEO” is used here as a practical answer-readiness baseline, not as a
separate guaranteed ranking system. The site already gives crawlers and answer
systems a coherent entity: name, Agadir Bay location, phone, hours, menu URL,
visible services, direct maps/reviews links, SSR text, and LocalBusiness JSON-LD.

The main answer-readiness gaps are the blocked map embed, French-only published
coverage, sparse machine-readable menu detail, and unconfirmed GBP/Search
Console ownership. No ranking, search-volume, citation, or answer-engine
visibility claim is made.

## Measurement and platform readiness

- Search Console: ready for owner verification and sitemap submission; no
  property or index report was claimed.
- Google Business Profile: website-side NAP/hours/maps/review signals exist;
  GBP parity and ownership still require the client.
- GA4: intentionally not activated. Obtain the approved Measurement ID and
  privacy authorization first; then document consent and retention settings.
- Performance: use Lighthouse/CrUX/Search Console after authorization. This
  audit does not fabricate Core Web Vitals.

## Guidance used

- [Google Search Essentials](https://developers.google.com/search/docs/essentials)
- [Google SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide)
- [Localized versions and hreflang](https://developers.google.com/search/docs/specialty/international/localized-versions)
- [Canonicalization](https://developers.google.com/search/docs/crawling-indexing/canonicalization)
- [robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/intro)
- [LocalBusiness structured data](https://developers.google.com/search/docs/appearance/structured-data/local-business)
- [Video structured data](https://developers.google.com/search/docs/appearance/structured-data/video)
- [Search Console URL Inspection](https://support.google.com/webmasters/answer/12482179)
- [Google Business Profile menu](https://support.google.com/business/answer/9455840)
- [Google Business Profile editing](https://support.google.com/business/answer/3039617)
