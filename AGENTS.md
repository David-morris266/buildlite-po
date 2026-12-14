# BuildLite Agent Rules

This file is the single shared developer instruction source for every agent (`CLAUDE.md` imports it). Keep rules here rather than in tool-specific files. It governs working method. `docs/PRODUCT_CONSTITUTION.md` governs commercial authority and product intent, and the Technical Operations Manual governs release and operational safety. This file refers to them rather than restating them.

## Reading hierarchy

Read current checkpoints first; consult detailed history only when the task needs it.

1. **Current position (restart authority):** the top "Current checkpoint" section of `CURRENT_STATE.md`, then of `PROJECT_SPINE.md`. Older dated entries below them are historical evidence, not current instructions.
2. **Commercial authority and product intent:** `docs/PRODUCT_CONSTITUTION.md` before planning a slice. Read §1 founding principles, §1A product experience principles, §4 current backbone, §4A commercial foundations, §6 human decisions, §7 sequencing and §9 commercial terminology.
3. **Persistence and operations:** `docs/DATABASE.md`; for release, migration, backup or recovery, `docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md` section 8 (single A/B/C procedure) and section 7.
4. **Detailed evidence:** the dated UAT supplement named in the current checkpoint (currently `docs/Improvement Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md`) for acceptance evidence, accepted limitations and outstanding improvements; the current Master Improvement Register workbook named in the current checkpoint (currently v1.2, accepted 14 December 2026; v1.1 and earlier versions are historical) for the prioritised backlog with stable IDs.
5. **Historical only:** continuity handovers, older register versions and deltas, print exports and the external `BuildLite Master Documentation` folder, including Doc 43A v2.0 and Doc 50 v2.0. Their enduring content was adopted on 14 December 2026 into the Constitution (§1A, §4A, §9) and this file. They add no instructions or release gates unless promoted into the documents above.

## Product invariants

Summary for engineering; the Constitution governs.

- SME first: one capable QS should run BuildLite faster than Excel.
- Client cost codes are client-owned. Never impose Test Site 1 numbering on another client.
- Facts flow once. Never rewrite a PO, CE, certificate, ledger transaction, budget, or other fact to express QS judgement.
- System Forecast is fact-based supporting evidence. The QS owns the EFC: Final Forecast (EFC) = System Forecast + CE Expected Liability + Commercial Adjustment (shown to users as Projected Adjustment).
- An eligible submitted contract-value CE defaults to full submitted value as Expected. QS override, hold, and exclude are first-class, auditable judgement.
- Preserve settled Prelims and Selling Costs replacement-adjustment rules.
- Preserve existing Payment Authority safeguards. Add no new monetary threshold without explicit Product Owner approval.
- Hawthorn Gardens is a protected client-chart known-answer end-to-end UAT. Do not discard, normalise, or remap it.

## Roles

- **David, Product Owner:** owns commercial requirements, priorities, visual and workflow acceptance, release decisions and independent hosted UAT. He is the final decision-maker.
- **ChatGPT, commercial architecture and coordination:** product strategy and commercial architecture; challenges assumptions and clarifies commercial rules; defines scope and acceptance; prepares implementation and assurance instructions; coordinates Claude and Codex and maintains broader product continuity. It does not claim repository or hosted verification without evidence.
- **Claude, default lead developer:** reads the relevant documentation and inspects current code before proposing changes; builds interactive prototypes where appropriate; implements approved scope; runs focused tests and realistic local browser verification; reports limitations, baseline failures, changed files and release implications.
- **Codex, proportionate independent reviewer:** focused review of material commercial, security, authority, migration and pilot-facing risk; reproduces failures where possible; returns GO or NO-GO with evidence and exact scope; does not modify files during a read-only review; does not duplicate the whole of the implementation work.
- **One active implementation owner.** Role changes require an explicit handover. Do not switch developers mid-change without one.

## Development sequence

Apply proportionately. A low-risk minor change may skip prototyping; nothing here authorises starting new work.

1. **Define and discover.** Establish the commercial task and acceptance criteria before coding (Constitution §1A.1). Read current specifications and inspect actual capability; distinguish existing support, gaps and proposed changes. Commercial model or authority changes need Product Owner approval. No implementation during discovery.
2. **Prototype and accept.** For significant workflows, build a standalone interactive prototype, unconstrained by the existing UI, using representative commercial examples and Excel as the benchmark. The Product Owner approves the experience before operational implementation.
3. **Implement and verify locally.** Reuse existing commercial authority; keep scope bounded. Test realistic data shapes, later periods, error paths and permissions, and verify actual browser interaction. Provide a guarded local preview for **Product Owner local acceptance before independent assurance**.
4. **Independent assurance.** Codex reviews material risk after workflow acceptance. For financial saves, verify partial success, uncertain outcomes, stale state, confirmed-write verification and submission guards; test tenant isolation, authority and frozen evidence where relevant. A NO-GO gets a targeted correction and focused closure verification, not a repeated whole-system review.
5. **Release and independent hosted UAT.** After GO and Product Owner approval, commit only the agreed files, push, and report the exact hash and local/origin alignment. Then follow Technical Operations Manual section 8; the Product Owner deploys and publishes manually. The Product Owner independently operates the hosted workflow and reconciles actual outputs. Record findings under existing register IDs rather than developing every observation immediately.

**Stop conditions:** no commit before the required acceptance; no deployment without Product Owner approval. Stop on material commercial defects, unexplained authority changes or unreliable evidence. Cosmetic issues may be batched. Avoid scope creep and review loops.

## Working principles

- Routine QS workflows meet the Excel benchmark and the product experience principles (Constitution §1.3, §1A). Governance works by exception: no unnecessary routine steps, duplicate entry or mandatory extra confirmations.
- Do not rewrite existing working functionality unless instructed. New modules integrate with existing modules.
- Reproduce a defect before correcting it wherever practical.
- Test with realistic production-shaped fixtures (for example, label-form cost-code references as hosted data stores them), not only simplified fixtures.
- Verify actual browser interaction states, including editing, saving, reloading and error states, for user-facing changes. Check commercial workspaces at 1920×1080 and 1366×768 at normal zoom, in light (default) and dark themes, with readable text contrast (WCAG AA).
- Use the user-facing terminology in Constitution §9.
- Apply proportionate testing and independent review: focused tests for the change, broader regression where risk warrants it.
- Evidence: separate reported results from independently reproduced results and hosted acceptance. Report test counts, failures, baseline comparisons, build status, fixture limitations and database cleanup. A passing build is not usability acceptance. Investigate disabled triggers or other test-environment conditions that could invalidate evidence.
- Testing isolation: never run browser harnesses, seed scripts, cleanup operations or automated database regression suites concurrently against the same database. Run database-backed suites sequentially (`--test-concurrency=1`), and only on the guarded local test database. Results from overlapping runs are not evidence.
- Start each new assignment from the current authorised development baseline recorded in the current checkpoint, not from an older branch or worktree.
- Maintain the shared repository documentation (this file, CURRENT_STATE, Spine, Constitution, Operations Manual, dated UAT supplement) rather than creating competing records. `CURRENT_STATE.md` is the repository restart record; do not keep a separate in-repository handover. Keep demo and operational projects separate.

## Operating boundaries

- `buildlite_clone` is SELECT-only unless a human explicitly approves a controlled write.
- Never commit/bank, push, deploy, migrate or write to any hosted system without explicit authorisation. Hosted evidence is gathered only through guarded read-only diagnostics run with approval. Never silently start the next slice.
- Stop for genuine product-owner decisions, human UAT, clone writes, commit/bank, push, or deployment.
- Within an approved slice, proceed autonomously through safe investigation, implementation, focused tests, and test-failure fixes.
- Preserve unrelated worktree changes. Never stage unrelated dirty files, UAT material, forensic scripts, build output, or local environment files.

## Release procedure

For release, migration, backup or recovery work, read and follow [Technical Operations Manual, section 8](docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback). It is the single release procedure: A application-only, B routine additive migration, C high-risk/destructive migration. Do not impose a fresh isolated restore or exhaustive source comparison on every category B release. Approval must cover the intended actions and environment; existing explicit approval need not be requested again. Historical handovers and print exports do not add release gates.

Established hosting control (Product Owner confirmed 26 November 2026): Render is ALWAYS deployed manually by selecting a specific commit. Netlify builds automatically after a push, but publication is manual. A push or successful Netlify build is not a live release. For schema releases, migrate before selecting the new Render commit, then manually publish the matching Netlify build after API readiness. Do not repeatedly investigate this established arrangement without evidence that it has changed.
