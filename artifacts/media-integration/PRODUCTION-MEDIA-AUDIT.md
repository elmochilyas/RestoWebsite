# Peri Peri Grill production media audit — final video publication

The four supplied Peri-Peri moment videos were audited, optimized, assigned to the homepage gallery reels, and published on 2026-12-10. The production pointer is now v4.

## Verification

- Production D1 state: `published`, version `4`; v4 is the public pointer.
- Published at: `2026-12-10T13:08:36.657Z`.
- Menu image references: `30` of `54` published menu items.
- Exact missing menu photos: `24` (listed below).
- Live v4 homepage and menu cards resolve their existing `/media/public/...` image URLs.
- The four gallery reels render the four new poster images and link to the four published MP4 files.
- All eight public video/poster endpoints return HTTP `200` with the expected `video/mp4` or `image/jpeg` content type.
- The original first gallery photo slot was restored to `media-gallery-grill-flames-chicken`; the four reel slots use `kind=video_poster`.
- The publication check passed. Three non-blocking unverified-fact warnings remain; they do not prevent publication.

## Confirmed menu mappings

| Website area | Production media |
| --- | --- |
| Chicken & Rice | Chicken and Rice Bowl |
| Chicken N Salad | Chicken and Salad Bowl |
| Chicken & Vegetables | Chicken and Vegetables Bowl |
| Grill Box | Grill Box Chicken Fries Rice |
| Chicken Tacos | Chicken Tacos |
| Beef Tacos | Beef Tacos |
| Mixed Tacos | Mixed Tacos |
| Chika Royale | Chika Royale Sandwich |
| The Wrapster | Grilled Chicken Wrap 01 |
| Duo Wrapster | Grilled Chicken Wrap 02 |
| Peri Royale | Grilled Chicken Wrap 03 |
| Smokey BBQ | BBQ Chicken Wrap |
| Crispy Fries | French Fries |
| House Spicy Rice | Spicy Rice |
| Daily Vegetables | Steamed Mixed Vegetables |
| Fresh Salad | Side Salad |
| Fresh Bread Roll | Fresh Bread |
| Whole Chicken | Grilled Chicken Whole |
| Royal Beef | Royal Beef |
| Texan Beef | Texan Beef |
| The Big Texan | The Big Texan |
| Chicken N Beef | Chicken N Beef |
| Chicken Supreme | Chicken Supreme |
| Solo | Solo Grilled Chicken Platter |
| Duo | Duo Grilled Chicken Platter |
| Flamin Wings | Flamin Wings 12 |
| Family Feast | Family Feast Platter |
| Mega Feast | Mega Feast Platter |
| Peri Wings (5 pcs) | Grilled Peri Peri Wings and Salad |
| Nuggets (5 pcs) | Chicken Nuggets |

## Exact missing menu-photo inventory

`Loaded Box`; `Tender Bites (5 pcs)`; `Cheese Bites (5 pcs)`; `Onion Rings`; `Potato Wedges`; `Sauce Péri-Péri Mayo`; `Sauce Sweet Chili`; `Menu Burger Enfant`; `Menu Nuggets Enfant`; `Menu Strips Enfant`; `Milkshake Oreo`; `Milkshake Vanille`; `Milkshake Ferrero Rocher`; `Pepsi`; `Pepsi Max`; `Fanta Orange`; `Schweppes Citron`; `Sprite`; `Poms`; `Eau Minérale`; `Oulmès gazeuse`; `Jus d’Orange Frais`; `Quart de Poulet`; `Demi-Poulet`.

## Social-share state

- Existing confirmed crop selected: `media-28c8c7ce-f2dd-457d-ad9b-c58b96a28b6f`, `640 × 335` WebP, no price text. It is staged only on the English `home` and `menu` SEO records.
- French `home` and `menu` records remain without a social image. The deployed dashboard identifies itself as an English dashboard and exposes no locale control, so publishing this candidate would not restore sharing for the site's default French routes.
- No social metadata was published and no live public files were changed.

## Homepage media inventory

The dashboard exposes 17 homepage placements: hero, story, five sauce cards, ten gallery positions, plus the share cards. The Drive set contains confirmed square product photography but no unambiguous hero, restaurant-atmosphere, story, or sauce-card photography. Existing approved artwork remains in those placements. The four moment reels are now public in gallery positions 1–4.

## Video inspection and staging

All four supplied portrait clips were inspected and optimized to H.264/AAC MP4 with faststart and 30 fps. The contact sheet and optimized files are retained in this artifact folder.

| Source clip | Source duration / size | Content and placement decision |
| --- | --- | --- |
| `WhatsApp Video 2026-11-17 at 16.49.45.mp4` | 17.174 s / 1080×1920 | Open charcoal flames; authentic branding and the overlay “Agadir’s 1st UK Peri Peri spot!”. Best gallery reel candidate. A private 720×1280 encode is staged but not published. |
| `WhatsApp Video 2026-11-18 at 18.41.59.mp4` | 22.789 s / 478×850 | Rice, sauce, and food preparation; secondary gallery candidate. |
| `WhatsApp Video 2026-11-18 at 19.30.17.mp4` | 34.783 s / 720×1280, 60 fps | Storefront/interior with “GLOBAL TASTE” signage and menu boards; do not use as a hero because the visible signage/menu content may age. |
| `WhatsApp Video 2026-11-18 at 19.32.38.mp4` | 25.018 s / 478×850, 60 fps | Chicken preparation/plating; secondary gallery candidate. |

The four published assets use H.264/AAC MP4 encodes and JPEG posters. Their public video sizes are `5,262,475`, `4,813,655`, `3,952,345`, and `9,069,765` bytes respectively; all were verified in R2 and over HTTP after publication. The dashboard upload issue was caused by browser-selected MP4 files arriving with an empty MIME type, so the admin uploader now infers the media type from the file extension and preserves the selected file through preview preparation.

### Published moment mapping

| Homepage card | Source clip | Production asset |
| --- | --- | --- |
| Tout feu. | `WhatsApp Video 2026-11-17 at 16.49.45.mp4` | `media-moment-flame-video` |
| Tout le geste. | `WhatsApp Video 2026-11-18 at 19.32.38.mp4` | `media-moment-craft-video` |
| Tout le goût. | `WhatsApp Video 2026-11-18 at 18.41.59.mp4` | `media-moment-flavor-video` |
| Votre touche. | `WhatsApp Video 2026-11-18 at 19.30.17.mp4` | `media-moment-touch-video` |

## Media reconciliation

- Published uploaded image records: `57`; current menu references: `30`; unreferenced image records: `27`.
- Generated-placeholder records: `21` zero-byte records retained for existing fallback content.
- Multiple duplicate SHA-256 groups exist among the 27 unreferenced records and current menu assets. They are reported as archive candidates only; no originals, rollback media, or unreferenced records were deleted or archived.
- v1 and v2 snapshots contain no non-empty public media references; v3 contains the 30 current menu references. Rollback snapshots remain untouched.

## Deliberately not assigned

- Homepage hero, Our story, sauce cards, and gallery positions 5–10: no unambiguous authentic source was available, so the existing approved artwork remains in place.
- The 24 menu items in the exact inventory above: no unambiguous matching source was available.

## Evidence artifacts

- [Confirmed menu assignments contact sheet](contact-sheet-confirmed-assignments.webp)
- [Ambiguous candidates contact sheet](contact-sheet-ambiguous-candidates.webp)
- [Video contact sheet](contact-sheet-videos.webp)
- [Drive source contact sheet](contact-sheet-source.webp)
- [Optimized video folder](optimized-videos/)

## Validation

- `npm test`: 12 files, 125 tests passed.
- `npm run lint -- --deny-warnings`: passed.
- `npm run build`: passed; 0 errors, 2 existing TypeScript hints.
- `npm run build:admin`: passed; 0 errors, 2 existing TypeScript hints.
- Production public worker deployed: `725e59c4-1bae-49eb-9ae4-8a0e48eb9176`.
- Production admin worker deployed with the MIME-inference upload fix: `2f241acf-19bc-40da-8b42-c7ca14c7eb66`.
- `npm run verify:privacy`: passed.
- `npm run verify:i18n-seo`: passed.
- `npm run verify:artifacts`: passed.
- `npm run deploy:dry-run`: passed for public and admin workers.

## Notes

The dashboard created 57 published unverified media records during the upload/retry workflow; 30 are referenced by menu items. Originals and unreferenced records were not deleted. Two missing pre-existing public social-image variants were restored because they blocked the v4 publication check; no originals or unrelated media were deleted.
