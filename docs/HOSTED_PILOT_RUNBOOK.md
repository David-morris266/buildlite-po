# BuildLite hosted pilot runbook

> Existing-environment releases follow the single [Technical Operations Manual section 8](operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback) A/B/C procedure. This runbook covers new-environment onboarding, not an extra routine-release checklist. Main release `d0cb885231596dababbcc079c47e18d41c363425`, frontier 072, Render/Netlify aligned and API ready, was confirmed by the Product Owner on 26 November 2026; notice preparation remains disabled. Older checkpoints below are historical.

## 24 October 2026 release checkpoint

- Git branch `buildlite-V1-1` is last confirmed pushed at `de3331a92d2f0895fcb71444512cf4f02b913469`.
- Main (`app.buildlite.co.uk`, Netlify `buildlite-pilot`, Render `buildlite-pilot-api`, database `buildlite_pilot`) is last confirmed with matched frontend/API `a1a947c` and migration frontier `069`. Do not infer `de3331a` is live from Git state.
- JB Homes (`demo.buildlite.co.uk`, Netlify `buildlite-demo-jb`, Render `buildlite-demo-jb-api`, database `buildlite_demo_jb_homes`) is confirmed with matched frontend/API `de3331a` and migration frontier `069`.
- A JB frontend/API mismatch caused `GET /api/certificates` 404 and was resolved by deploying a matched release. Always record frontend deploy ID/SHA, API SHA and migration frontier as one release pair.
- JB Netlify builds were manually stopped after the unintended Git-triggered publication. Main Netlify auto-publishing is locked and Main Render auto-deploy was confirmed off at the checkpoint. Reverify provider controls before release; do not rely on this record as live dashboard state.

This runbook covers a new, clean pilot environment. It contains no credentials or customer data.

## Frontend — Netlify

Build `client` with `npm run build` and publish `client/dist`. The tracked `_redirects` file provides SPA fallback for BuildLite, `/sign-in/...` and `/sign-up/...` direct navigation.

Required environment variable names:

- `VITE_API_URL`
- `VITE_CLERK_PUBLISHABLE_KEY`
- `VITE_CE_SERVER_AUTHORITY=true`
- `VITE_MATRIX_SERVER_AUTHORITY=true`
- `VITE_CERTIFICATE_SERVER_AUTHORITY=true`
- `VITE_CVR_SERVER_AUTHORITY=true`
- `VITE_LEDGER_SERVER_AUTHORITY=true`
- `VITE_REVENUE_SERVER_AUTHORITY=true`
- `VITE_COST_CODE_SERVER_AUTHORITY=true`

`VITE_API_BASE_URL` is legacy and is not consumed by the current client. Never put a server secret in a `VITE_*` variable.

## Backend — Render

Required production variable names:

- `NODE_ENV=production`
- `DATABASE_URL`
- `DATABASE_SSL` (`true` or `false`; hosted Render PostgreSQL normally uses `true`)
- `CORS_ALLOWED_ORIGINS` (explicit comma-separated HTTPS origins; no wildcard)
- `CLERK_SECRET_KEY`
- `CLERK_PUBLISHABLE_KEY`
- `BUILDLITE_APP_URL` (canonical HTTPS frontend origin)

`CLERK_PUBLISHABLE_KEY` on the Render API and `VITE_CLERK_PUBLISHABLE_KEY` on the Netlify frontend use the publishable key from the same Clerk production instance. `CLERK_SECRET_KEY` is server-only and must never be exposed through a `VITE_*` variable.

`BUILDLITE_PLATFORM_OPERATOR_IDS` is optional for server availability. When absent, assisted tenant provisioning is disabled because nobody receives `platform.tenant_provision`. Configure only reviewed Clerk provider user IDs when provisioning is required.

BuildLite does not currently provide SMTP workflow notifications. User invitations continue to be delivered through the configured Clerk production instance. `COST_CODE_IMPORT_REVIEW_SECRET` may be configured as a dedicated review secret.

Production must never set `BUILDLITE_SERVER_TEST`, `TEST_DATABASE_URL`, or relax service authorization through `BUILDLITE_STRICT_SERVICE_AUTH=0`.

## New pilot database bootstrap

1. Positively identify the target database with `SELECT current_database()` and verify its host without printing credentials.
2. If it is not empty, stop and take a verified backup first.
3. From the matching release under `server`, run `npm.cmd run migrate`.
4. Verify every repository migration is recorded exactly once and the frontier matches the latest ordered SQL migration.
5. **Do not run `npm run seed`.** It is the legacy generic-client/Cost Code bootstrap and is not the modern tenant provisioning path.
6. Start the API with validated production configuration.
7. Verify public `GET /health` returns HTTP 200 and `status: ready`.
8. Create the reviewed operator in the production Clerk instance, then configure that production provider user ID in `BUILDLITE_PLATFORM_OPERATOR_IDS`. On first authenticated access BuildLite establishes one audited platform-only identity; it creates no tenant or membership.
9. Sign in as that operator and provision the first company through the supported Administration workflow. Until this succeeds, the platform-only identity has no tenant RBAC or commercial-data access.
10. Invite users through normal membership administration.

Before real customer data, prove a logical backup can be restored into a disposable database and verify the migration frontier, representative row counts and authenticated read-only application access.
