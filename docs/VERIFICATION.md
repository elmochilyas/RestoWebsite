# Verification baseline

Historical run: 2026-11-25. These results are not new execution evidence.
Current cleanup checks and limitations are recorded in [CLEANUP-REPORT.md](CLEANUP-REPORT.md).

| Historical check | Result |
| --- | --- |
| Unit/integration | 11 files, 121 tests |
| Multilingual browser | 273/273 |
| Multilingual CLS | 312/312; max 0.0484, threshold 0.10 |
| Rendered localized SEO | 6/6 |
| Mocked admin browser regression | 28/28 |
| Local backup/restore | pass; production recovery unverified |

Earlier fixes addressed private build artifacts, localized interface text and alt
text, unverified review suppression, publication-version selection and the admin
content-page layout shift. Original reports, screenshots and traces are preserved
with checksums in the external archive listed in the cleanup report.

The earlier matrix needed manual local-state backup/restore; the maintained
harness now runs on a disposable copy. See [DEVELOPMENT.md](DEVELOPMENT.md).

Real Access/JWKS, bindings, Workers CPU limits, field CWV, real R2 presigned uploads,
remote recovery and human translation/visual approval remain unverified.
**Conditionally ready — not Ready.** See [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md).
