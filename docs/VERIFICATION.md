# Verification record

## Recovery workspace run — 2026-12-02

These checks were executed against the isolated release workspace after recovery,
dependency remediation and evidence cleanup. They are separate from the
historical results below.

| Check | Result |
| --- | --- |
| Clean dependency install (`npm ci`) | Pass; 415 packages installed |
| Lint (`npm run lint`) | Pass |
| Unit/integration (`npm test`) | 11 files, 121 tests passed |
| Translation and SEO safeguards (`npm run verify:i18n-seo`) | Pass |
| Privacy scan (`npm run verify:privacy`) | Pass; 192 files scanned |
| Full and production dependency audits | Pass; zero vulnerabilities |
| Public and admin builds | Pass; `astro check` and builds report zero errors and warnings |
| Artifact verification (`npm run verify:artifacts`) | Pass |
| Local D1 migrations | All 10 migrations applied in the isolated workspace |
| Local backup/recovery drill (`npm run backup:drill`) | Pass; export, consistency and isolated restore verified |
| Worker deployment dry-run (`npm run deploy:dry-run`) | Pass for public and admin Workers; no deployment performed |
| Mocked admin browser regression (`npm run test:admin-browser`) | 27/27 passed |
| Multilingual browser matrix | 273/273 passed; no horizontal overflow or console errors |
| Multilingual CLS matrix | 312/312 passed; max 0.0484 (preview/AR), mean 0.0019, target ≤ 0.10 |
| Rendered localized SEO browser check | 6/6 routes and 6/6 sitemap URLs passed |

The browser checks use disposable local Worker state. They do not change
production translation approval, Cloudflare resources or live data. The CLS
measurement is diagnostic and does not establish field Core Web Vitals.

## Historical baseline — 2026-11-25

These are retained historical results, not new execution evidence:

| Historical check | Result |
| --- | --- |
| Unit/integration | 11 files, 121 tests |
| Multilingual browser | 273/273 |
| Multilingual CLS | 312/312; max 0.0484, threshold 0.10 |
| Rendered localized SEO | 6/6 |
| Mocked admin browser regression | 28/28 |
| Local backup/restore | Pass; production recovery unverified |

Earlier fixes addressed private build artifacts, localized interface text and alt
text, unverified review suppression, publication-version selection and the admin
content-page layout shift. Historical reports, screenshots and traces are
preserved with checksums in an external archive, outside the application source
tree.

Real Access/JWKS, production service bindings, Workers CPU limits, field CWV,
real R2 presigned uploads, remote recovery and human translation/visual approval
remain unverified. **Conditionally ready — not Ready.** See
[RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).
