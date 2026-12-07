# Application authentication

The admin Worker supports two explicit authentication modes through `AUTH_MODE`:

- `application` is the production replacement: D1-backed administrator accounts, PBKDF2-HMAC-SHA-256 password hashes, opaque `__Host-admin_session` cookies, revocable sessions, and D1-backed login-attempt accounting.
- `cloudflare-access` remains available as a rollback/staging compatibility mode while the replacement is verified.

Authentication tables are created by `db/migrations/0011_application_auth.sql`. They are not read by the public Worker, public APIs, KV publication caches, or R2 publication snapshots.

## Passwords and sessions

Passwords are never stored or logged. The current hash format is:

`pbkdf2_sha256$2$600000$<random-salt>$<derived-key>`

Version 2 uses six domain-separated 100,000-round PBKDF2-HMAC-SHA-256 stages because Cloudflare Workers caps one WebCrypto PBKDF2 operation at 100,000 rounds. Legacy version 1 hashes remain verifiable and are upgraded after a successful login.

The implementation accepts passwords of 8–1024 UTF-8 bytes, supports spaces and password managers, and rejects a local set of common values. During setup it also performs a privacy-preserving HIBP range check: only the first five SHA-1 characters are sent, never the password.

Sessions store only a SHA-256 hash of a 256-bit random token. Standard sessions expire after 30 minutes idle / 12 hours absolute. Remembered sessions expire after 24 hours idle / 7 days absolute. Password changes and account disabling revoke sessions server-side.

## Provisioning

Provisioning is intentionally operator-only. There is no public registration endpoint. Run the script with the deployed admin D1 configuration:

```text
npm run auth:provision -- --email <address> --role <restaurant_owner|technical_admin> --database <d1-name> --remote --config <admin-wrangler-config> --base-url https://admin.example
```

The script creates an account without a password and prints a single-use setup link. Deliver that link through a private channel; do not put it in GitHub, logs, tickets, screenshots, or agent reports. It expires after 30 minutes and is consumed atomically.

## Safe rollout

1. Apply the additive migration to staging and production D1.
2. Set `AUTH_MODE=application` on the verified admin Worker. Production uses the application session directly; staging may retain its outer Cloudflare Access gate for protected testing.
3. Provision both administrator accounts with the operator script and complete both setup links.
4. Verify login, password change, session revocation, unauthorized API rejection, and the existing content/media workflows.
5. Keep staging Access protection and retain the previous Worker revision for rollback. Production no longer depends on a Cloudflare Access OTP once application login is verified.

If `AUTH_MODE` is not set, the existing Cloudflare Access mode remains selected for backward-compatible rollback behavior.
