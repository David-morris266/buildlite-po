# BuildLite Agent Rules

Before investigating, planning, or changing BuildLite, read and obey:

- `docs/PRODUCT_CONSTITUTION.md`
- `CURRENT_STATE.md`
- `PROJECT_SPINE.md`
- `docs/DATABASE.md`

## Product invariants

- SME first: one capable QS should run BuildLite faster than Excel.
- Client cost codes are client-owned. Never impose Test Site 1 numbering on another client.
- Facts flow once. Never rewrite a PO, CE, certificate, ledger transaction, budget, or other fact to express QS judgement.
- System Forecast is fact-based. Final Forecast = System Forecast + CE Expected Liability + Commercial Adjustment.
- An eligible submitted contract-value CE defaults to full submitted value as Expected. QS override, hold, and exclude are first-class, auditable judgement.
- Preserve settled Prelims and Selling Costs replacement-adjustment rules.
- Hawthorn Gardens is a protected client-chart known-answer end-to-end UAT. Do not discard, normalise, or remap it.

## Operating boundaries

- `buildlite_clone` is SELECT-only unless a human explicitly approves a controlled write.
- Never commit/bank or push without explicit instruction. Never silently start the next slice.
- Stop for genuine product-owner decisions, human UAT, clone writes, commit/bank, push, or deployment.
- Within an approved slice, proceed autonomously through safe investigation, implementation, focused tests, and test-failure fixes.
- Preserve unrelated worktree changes. Never stage unrelated dirty files, UAT material, forensic scripts, build output, or local environment files.

## Release procedure

For release, migration, backup or recovery work, read and follow [Technical Operations Manual, section 8](docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback). It is the single release procedure: A application-only, B routine additive migration, C high-risk/destructive migration. Do not impose a fresh isolated restore or exhaustive source comparison on every category B release. Approval must cover the intended actions and environment; existing explicit approval need not be requested again. Historical handovers and print exports do not add release gates.

Established hosting control (Product Owner confirmed 26 November 2026): Render is ALWAYS deployed manually by selecting a specific commit. Netlify builds automatically after a push, but publication is manual. A push or successful Netlify build is not a live release. For schema releases, migrate before selecting the new Render commit, then manually publish the matching Netlify build after API readiness. Do not repeatedly investigate this established arrangement without evidence that it has changed.
