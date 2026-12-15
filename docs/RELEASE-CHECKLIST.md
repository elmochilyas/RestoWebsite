# Release checklist

Status: **Pre-deployment checklist for future changes.** The current v8 production
release is live; record owner, date and evidence for each gate before a subsequent
code or infrastructure deployment. Do not interpret unchecked historical gates as
the current public site being offline. No remote CD activation is authorized.

- [ ] Human review of English and Arabic translations and localized alt text.
- [ ] Confirm restaurant facts, opening hours, coordinates and review policy.
- [ ] Approve genuine restaurant photography and replace placeholders as needed.
- [ ] Client visual approval of FR/EN/AR, mobile layouts and RTL typography.
- [ ] Explicitly authorized Git checkpoint; review all existing uncommitted work.
- [ ] Acquire domain; configure Cloudflare account and isolated staging/production resources.
- [ ] Configure real D1, R2, KV, service bindings and secrets.
- [ ] Verify real Cloudflare Access/JWKS, exact email allowlist and all admin entry points.
- [ ] Implement actual CD deployment/smoke steps: current workflow only has guarded placeholders.
- [ ] Authorized staging deployment and exact-SHA smoke tests, publication and rollback.
- [ ] Deployed runtime/CWV/CLS and Workers Free CPU limits; real R2 upload compatibility.
- [ ] Assign remote backup owner, retention and schedule; complete remote recovery drill.
- [ ] Rehearse code rollback separately from content rollback.
- [ ] Explicit production approval and controlled release.
- [ ] Google Business Profile and Google Search Console setup/verification.
- [ ] Final owner training and handover acceptance.
