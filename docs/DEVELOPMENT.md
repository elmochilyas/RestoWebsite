# Development

Use Node.js 22+ and npm 10+. Run `npm ci`, then `npm run db:migrate:local`
for initial local setup. Never regenerate or rewrite applied migrations with
`db:seed`; preserve all ten migrations. Never reset existing local state for QA.

Copy `admin/.dev.vars.example` only when `admin/.dev.vars` is absent. Start
`npm run dev` (4321), `npm run dev:admin` (4322), and
`npm run dev:admin:login` (127.0.0.1:4320) in separate terminals. Direct admin
requests require the local identity header; the proxy supplies it for browsing.
The proxy and bypass are loopback-only. No production credentials belong here.

Edit French source content in the dashboard; review EN/AR translations explicitly.
Interface language does not select editing language. Prices and availability are
shared. Preview and publish separately; a French edit can invalidate translation
approval. Do not approve production translations merely to run tests.

## Verification

`npm test` exercises migrations, D1/R2/KV contracts, authorization, media,
translation lifecycle, publication and rollback in isolated Vitest storage.
`npm run lint`, `npm run verify:i18n-seo`, `npm run verify:privacy`, and
`npm run audit:prod` are separate gates. Both `npm run build` and
`npm run build:admin` include TypeScript/Astro checking. Follow builds with
`npm run verify:artifacts` and `npm run deploy:dry-run` (no upload).

On Windows, `npm run repair:compiler` is an existing optional WASM fallback
for machines that block the native Astro compiler. Do not run forced upgrades.

## Browser QA and artifacts

Build both Workers first. Chromium defaults to the Windows Chrome installation;
set `P7_CHROME` for another installation (`CHROME_PATH` for test:admin-browser).
Run harnesses sequentially because they reserve local ports.

```sh
npm run test:admin-browser
node scripts/verify-multilingual-browser.mjs
node scripts/phase7/multilingual-cls.mjs
node scripts/phase7/localized-seo-check.mjs
npm run verify:menu-cold-start
npm run backup:drill
```

The matrix covers 273 route/language/width combinations. CLS covers 312 cases
at four widths with cold/warm loads; the threshold is 0.10. SEO checks six routes.
These are local diagnostic checks, not deployed-origin or field performance proof.
The matrix copies local state into a unique disposable directory and supplies it
through `PERI_QA_STATE_DIR`; CLS and SEO already use isolated state copies.
Keep normal development servers stopped while copying state. Normal database
files and human approval states must not be changed by these harnesses.

`PERI_ARTIFACTS_DIR` selects the output root; default `.artifacts/`. Existing
`P7_OUT`, `P7_UX_OUT`, `P7_CLS_OUT` and backup `--out` overrides still work.
Failed runs retain diagnostics. Outputs can contain private drafts or SQL dumps:
keep them local and access-restricted; do not upload the entire directory to CI.
CI currently runs deterministic gates only; it does not upload browser evidence.
Other focused harnesses in `scripts/phase7/` remain reusable and expect local
Workers/CDP endpoints configured by their `P7_*` variables. Their historical
folder names do not mean they are obsolete.
