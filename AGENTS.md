# BuildLite Agent Rules

This file is the single shared developer instruction source for every agent (`CLAUDE.md` imports it). Keep rules here rather than in tool-specific files.

## Reading hierarchy

Read current checkpoints first; consult detailed history only when the task needs it.

1. **Current position:** the top "Current checkpoint" section of `CURRENT_STATE.md` and of `PROJECT_SPINE.md`. Older dated entries below them are historical evidence, not current instructions.
2. **Durable intent and settled decisions:** `docs/PRODUCT_CONSTITUTION.md` (§1 principles, §6 human decisions, §7 sequencing) before planning a slice.
3. **Persistence and operations:** `docs/DATABASE.md`; for release, migration, backup or recovery, `docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md` section 8 (single A/B/C procedure) and section 7.
4. **Detailed evidence:** the dated UAT supplement named in the current checkpoint (currently `docs/Improvement Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md`) for acceptance evidence, accepted limitations and outstanding improvements; the current Master Improvement Register workbook named in the current checkpoint (currently v1.2, accepted 14 December 2026; v1.1 and earlier versions are historical) for the prioritised backlog.
5. **Historical only:** continuity handovers, older register versions and deltas, print exports and the external `BuildLite Master Documentation` folder. They add no instructions or release gates unless promoted into the documents above.

## Product invariants

- SME first: one capable QS should run BuildLite faster than Excel.
- Client cost codes are client-owned. Never impose Test Site 1 numbering on another client.
- Facts flow once. Never rewrite a PO, CE, certificate, ledger transaction, budget, or other fact to express QS judgement.
- System Forecast is fact-based. Final Forecast = System Forecast + CE Expected Liability + Commercial Adjustment.
- An eligible submitted contract-value CE defaults to full submitted value as Expected. QS override, hold, and exclude are first-class, auditable judgement.
- Preserve settled Prelims and Selling Costs replacement-adjustment rules.
- Hawthorn Gardens is a protected client-chart known-answer end-to-end UAT. Do not discard, normalise, or remap it.

## Working principles

- Routine QS workflows must be at least as efficient as Excel. Governance must not add unnecessary routine user steps, duplicate entry or mandatory extra confirmations.
- Reproduce a defect before correcting it wherever practical.
- Test with realistic production-shaped fixtures (for example, label-form cost-code references as hosted data stores them), not only simplified fixtures.
- Verify actual browser interaction states, including editing, saving, reloading and error states, for user-facing changes.
- Apply proportionate testing and independent review: focused tests for the change, broader regression where risk warrants it. Roles are assigned per task; any agent may implement or review as directed.
- Testing isolation: never run browser harnesses, seed scripts, cleanup operations or automated database regression suites concurrently against the same database. Run database-backed suites sequentially (`--test-concurrency=1`), and only on the guarded local test database. Results from overlapping runs are not evidence.
- Start each new assignment from the current authorised development baseline recorded in the current checkpoint, not from an older branch or worktree.
- Maintain the shared repository documentation (this file, CURRENT_STATE, Spine, Constitution, Operations Manual, dated UAT supplement) rather than creating competing records.

## Operating boundaries

- `buildlite_clone` is SELECT-only unless a human explicitly approves a controlled write.
- Never commit/bank, push, deploy, migrate or write to any hosted system without explicit authorisation. Hosted evidence is gathered only through guarded read-only diagnostics run with approval. Never silently start the next slice.
- Stop for genuine product-owner decisions, human UAT, clone writes, commit/bank, push, or deployment.
- Within an approved slice, proceed autonomously through safe investigation, implementation, focused tests, and test-failure fixes.
- Preserve unrelated worktree changes. Never stage unrelated dirty files, UAT material, forensic scripts, build output, or local environment files.

## Release procedure

For release, migration, backup or recovery work, read and follow [Technical Operations Manual, section 8](docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback). It is the single release procedure: A application-only, B routine additive migration, C high-risk/destructive migration. Do not impose a fresh isolated restore or exhaustive source comparison on every category B release. Approval must cover the intended actions and environment; existing explicit approval need not be requested again. Historical handovers and print exports do not add release gates.

Established hosting control (Product Owner confirmed 26 November 2026): Render is ALWAYS deployed manually by selecting a specific commit. Netlify builds automatically after a push, but publication is manual. A push or successful Netlify build is not a live release. For schema releases, migrate before selecting the new Render commit, then manually publish the matching Netlify build after API readiness. Do not repeatedly investigate this established arrangement without evidence that it has changed.
