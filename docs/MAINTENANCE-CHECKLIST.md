# Peri Peri Grill — Maintenance Checklist

Current state: production content `v8` is live on [periperi.ma](https://periperi.ma/); the protected dashboard is [admin.periperi.ma](https://admin.periperi.ma/). Consent-gated GA4 is active in the public Worker version `a3e44bb0-b870-4def-8522-b699f32a7c69` for property `periperi`, stream `16561380248`, Measurement ID `G-XJ5SS9K3BR`. Keep KARTI Analytics untouched.

## Weekly

- Check Search Console for the `sc-domain:periperi.ma` property: clicks, impressions, CTR, position, coverage and crawl errors.
- Check Google Business Profile approval status for the submitted website URL, menu URL, description and authentic photos. Do not resubmit unchanged edits.
- Review Worker error logs, failed requests, D1/R2/KV errors and unusual authentication failures.
- Confirm the public sitemap and six localized routes remain reachable.

## Monthly

- Compare complete, equivalent 7-day and 28-day Search Console periods; record the date range and data freshness.
- Review GBP website clicks, menu views, calls and directions for a complete comparable period.
- Review GA4 visitors/sessions, organic search, acquisition channels, landing pages, menu engagement, interaction events, countries, devices and key events only for consented traffic. Treat outbound interactions as intent signals, never orders or revenue.
- Check domain registration, DNS, TLS and Cloudflare Access application status.
- Review publication history and confirm the current pointer is the expected version before any content change.
- Check storage usage, Worker limits and cache/revalidation errors.

## Menu, media and content changes

- Edit menu items, prices, translations, opening hours and media only through the administration dashboard.
- Preview all affected FR/EN/AR routes before publishing. Preserve the 10 sections, 54 items, 75 offers, 30 verified photographs, four videos and the 24-item missing-photo inventory unless the owner explicitly changes scope.
- Verify authentic photographs individually from source evidence. Never bulk-verify media or use generated placeholders as restaurant photography.
- Publish only owner-approved changes; keep English/Arabic translation approval granular and evidence-based.
- Do not add new SEO pages or change the v8 content during the initial measurement period without a documented user-intent reason and owner approval.

## Backup and recovery

- Run the documented local backup/recovery drill before material schema, publication or infrastructure changes: see [BACKUP-RECOVERY.md](BACKUP-RECOVERY.md) and `scripts/backup/`.
- Keep remote backup ownership, retention and recovery testing explicit; local exports are not a production backup service.
- Preserve publication history and use the dashboard rollback workflow. Do not edit D1, R2 or KV directly to restore content.
- Keep private exports, browser evidence, local state and recovery archives outside Git and protected by filesystem permissions.

## Security and dependencies

- Run `npm ci`, `npm run lint`, `npm test`, `npm run verify:privacy`, `npm run verify:i18n-seo`, `npm run verify:artifacts`, `npm audit --omit=dev`, both builds and `npm run deploy:dry-run` before a code release.
- Require successful exact-SHA CI before deploying code. Record the deployed public and admin Worker versions separately from documentation commits.
- Do not commit `.dev.vars`, Access tokens, API keys, recovery links, browser profiles, database exports or production configuration.
- Do not upgrade dependencies opportunistically during maintenance; review and test upgrades as a separate change.

## Search and analytics guardrails

- Request indexing only for materially changed eligible pages, and do not repeatedly submit unchanged URLs.
- Keep the approved GA4 consent architecture and do not add paid analytics, advertising, paid SEO or other paid services. Never install `GTM-PMZCV9J6` or modify KARTI Analytics.
- Use only property `periperi` / `567148594`, stream `16561380248`, Measurement ID `G-XJ5SS9K3BR`, Morocco timezone and MAD currency. The verified `sc-domain:periperi.ma` property is associated with this stream and its Search Console reports are enabled in Analytics.
- Before release, test rejection, acceptance and withdrawal. Confirm no Google request/cookie before acceptance, no request on admin/staging/preview/localhost, and exactly one page view per page load.
- Enhanced measurement is disabled; if the four commercial-intent event names appear in GA4, mark only `glovo_click`, `whatsapp_click`, `phone_click` and `directions_click` as key events. Review monthly: visitors/sessions, organic search, acquisition channel, landing page, menu view, Glovo, WhatsApp, phone, directions, country, device category and key events. Treat interaction events as leads/signals only, never orders or revenue.
- The GA4 queue repair is commit `8022cff`: the prior shim pushed arrays instead of canonical `Arguments` objects, so `gtag.js` loaded without emitting collection requests. Live verification sees HTTP 204 requests with the exact Measurement ID and the 16 December 2026 Realtime check showed 1 active user with `page_view`, `menu_view`, `language_switch` and `glovo_click` received. DebugView remained at zero and standard Events had not surfaced the genuine names, so recheck before applying the four native key-event stars. Do not create custom duplicate events.
- Use the neutral review URL only for genuine customer feedback; never offer incentives or request exclusively positive reviews.
