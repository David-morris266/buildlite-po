# PO-001 design addendum: commercial refinements and design-gate corrections (1 December 2026)

Addendum to `PO-001_Multi_Cost_Code_Package_Design_01_Dec_2026.md`, incorporating the Product Owner decisions of 1 December 2026 and the Codex design-gate findings B1–B4 with their accepted safeguards (§10–§11). Where this addendum differs from the original design, this addendum governs. Design only; migrations 076–078 remain proposed, not approved. Baseline `ad71f13`; hosted `bf96766`; frontier 075.

**Settled product decisions:** contractual package identity by governing order; joining only by deliberate QS choice with the **identical governing terms revision**; per-code matrix reconciliation with deliberate acceptance; existing legacy packages unchanged and no historical conversion facility in this programme; one contractor variation over several VA allocation lines; QS-proposed claim allocations require deliberate acceptance; development-member codes including zero budget; valuation method independent of cost code; signed cumulative valuation corrections supported.

## 1. Package identity (decision 1; B2, B3)

- **Every new subcontract package** (single-code and multi-code alike) is a contractual package identified by its governing subcontract order: `order_key = <development>::<supplier>::po:<governing PO>`, `packages.identity_basis = 'contract'`, governing PO recorded. A single-code order is a package with one order-line code; the QS sees no extra step.
- **No automatic merging** by supplier, development or cost code. This deliberately changes current behaviour, where a second approved order with the same development, supplier and code silently joins the existing package.
- **Deliberate joining** is requested by the QS on the order ("Add to existing subcontract") and **decided at approval**, inside the approval transaction (§10 B3): same tenant, development and supplier; the joining order's bound terms revision identical to the package's; account open. A different revision always forms a separate package.
- Identity and membership, once established, are **persisted permanently** and never recomputed (§10 B2).
- **Existing packages** keep `identity_basis = 'legacy_cost_code'`, keys, identities, history and current behaviour. No conversion facility in this programme.

## 2. Multi-code variations (decision 4; safeguards 1–5)

**Finding.** Every financial control is anchored to the permanent VA item: application claim lines, cumulative assessments, Payment Authority decision lines, allocations, substitutions and credit retirement (033–038, 074–075). The VA item's code is immutable. A VA item is the *financial allocation line*.

- **Contractor variation** (`package_variation_groups`): package, permanent reference (for example `CV-0027`), contractor reference, description, status. Presentation and grouping identity only: no money, no authority, no parallel ledger.
- **Allocation lines** are VA items with their own code, forecast, claims, assessments, authority, formalisation and retirement, plus `variation_group_id`.
- **Single-code variations are unchanged**; an ungrouped VA item is its own variation. "Add cost code" creates the group and keeps the original VA item, reference and history as line 1. Nothing is renumbered.
- **Atomic group saves:** group creation, line creation, claim allocations and assessment decisions for one variation are saved in one transaction under one durable request identity, with the existing uncertain-response replay semantics. Repeated row-save calls are not used.
- **Claims:** the contractor's cumulative claim for the variation is recorded once as original evidence. A contractor breakdown is recorded as given. Otherwise BuildLite offers an editable pro-rata **proposal** across lines with positive known QS forecasts; it becomes the claim allocation only on deliberate QS acceptance, which freezes the weights, provenance and penny reconciliation (largest remainder, ties by line order, so lines sum exactly to the claim). Zero, signed or unknown forecasts produce no proposal: the QS enters the split. A later forecast change does not alter accepted claim allocations.
- **Assessment is separate:** a claim-only save never creates or changes a QS assessment. Assessments are entered per line, shown with the variation total; certification, authority consumption, exceptional Payment Authority and credit retirement stay identity-local per line.
- **Formalisation:** a VO line links to a specific allocation line on the same code (existing identity rule); a two-line VO can formalise both lines.
- **CVR** reads allocation lines by code; the group affects presentation only.
- Example: Variation 27 = `VA-0031` Roads reinstatement £6,500 (5510) + `VA-0032` drainage £12,000 (5530), shown as `CV-0027`, £18,500.

## 3. Additional development codes (decision 5)

Allocation lines, CE and VO lines may use any active canonical tenant code that is a member of the development's CVR, including zero-budget codes. Codes outside the development use the existing governed onboarding route first. No budget is created or redistributed. This replaces the Phase 2C alternative-code containment only for contract-identity packages after activation.

## 4. Valuation structure (decision 6; B4; safeguards 6, 7, 11)

Certified ordered work is valued only through matrix cells, frozen at lock with the shared rounding/reconciliation (`paymentCertificateValuationSchedule`). Lump-sum and quantity × rate exist only in Selling Costs. The design extends the existing matrix and frozen-cell mechanism; no second valuation engine.

| Row kind | Identity | Contract value | Progress basis | Cost code |
| --- | --- | --- | --- | --- |
| Plot | stable plot id × stable stage id (unchanged) | per stage cell | value or % per cell | per stage |
| Measured item (infrastructure and other non-plot works) | stable item id, optional stable item-stage ids | per item or item stage | % complete, quantity × rate (cumulative measured quantity, frozen rate), or stage completion | per item or item stage |

- **Valuation method is independent of cost code:** one code may contain plot-stage, percentage and quantity × rate items in the same subcontract.
- **Stable identities:** every plot, stage, item and item stage has a permanent id assigned at creation. Renaming, reordering and matrix revisions keep ids; historical expenditure is never identified by name or position. Existing legacy cells keep their existing keys.
- Frozen cells gain `rowKind`, `costCodeId`, `basis`, item/stage ids and, for quantity × rate, the frozen rate and cumulative quantity. A frozen **rounding version** is recorded per certificate; legacy certificates keep their existing rounding behaviour.
- Signed cumulative corrections: §10 B4. Over-measure above contract value is not certified as ordered work; additional scope goes through the governed Variation Account route.

## 5. Matrix reconciliation (decision 2; safeguard 6)

- Reconcile matrix contract value against frozen order lines **per cost code and in total**; a zero total never hides code-level offsets.
- A code's variance must be zero or deliberately accepted (actor, reason, time, matrix version, order-line set) before certificates including that code's progress can be submitted. Acceptance is per code, append-only, and lapses when the matrix or order lines change.
- Acceptance never changes formal commitment, budgets or QS forecasts, and **never authorises certification beyond formal contractual scope**: cumulative certified ordered work per code remains bounded by the formal order-line scope for that code; excess requires the Variation Account route.
- Missing or ambiguous attribution blocks only the affected items; attributed items certify normally.

## 6. Schema (proposed only, not approved; safeguard 10)

| Proposed migration | Content | Classification check |
| --- | --- | --- |
| 076 Contract identity | `packages.identity_basis` (default `legacy_cost_code`), `packages.governing_po_number`; `package_contract_memberships` (one row per contract-package PO: role governing/joined, requested-join reference, actor, reason, approval decision, time; **unique per client + PO number**, so an order belongs to at most one contractual package; immutable trigger); `package_order_lines` (frozen per approved order line: canonical `cost_code_id`, code snapshot, description, signed net value, line id; immutable trigger); activation-state table (§10 B2) | Additive. Existing `package_purchase_orders` (PK package + PO) is untouched for legacy packages. New unique constraints apply only to new tables, so no existing row can fail them. Triggers apply only to new tables. Expected Category B; to be confirmed against final DDL, lock duration and old-API compatibility before approval. |
| 077 Valuation reconciliation | `package_matrix_variance_acceptances` (append-only); certificate-level `valuation_rounding_version` (default current for existing rows) | Additive; default-only column on an existing table; expected Category B, to be confirmed. |
| 078 Variation grouping | `package_variation_groups`; `package_variation_account_items.variation_group_id`, `cost_code_id` | Adding nullable columns to `package_variation_account_items` must be checked against its existing immutability trigger (033), which compares named columns; if the trigger rejects updates of new columns, the migration must update the trigger compatibly. Classification confirmed only after that check. |

Certificate per-code gross and recovery schedules (B1) remain in existing immutable lock evidence.

## 7. Implementation slices and safe activation (decision 7; B2)

| Slice | Content | Single-code safety evidence | Hosted state |
| --- | --- | --- | --- |
| 0 | TEST-002 complete-engine harness with every scenario in §8 (unsupported ones expected-fail) and the expanded read-only diagnostic (safeguard 9) | No behaviour change | Diagnostic only, with approval |
| 1 | Attribution engine across the full consumer inventory (safeguard 8), with separate gross and recovery schedules (B1); legacy packages map every fact to the package code | Legacy results identical on all existing CVR, certificate, package-position, approval and PDF suites and Welford S0017 | May deploy (no visible change) |
| 2 | Signed cumulative valuation corrections (B4) for all packages, with rounding versions | Existing locked cells and certificates unchanged; prior unsigned histories accumulate identically | May deploy |
| 3 | 076, contract identity, frozen order lines, exclusive membership, approval-time joining, server-side activation gate (B2, B3) | Legacy materialisation unchanged while activation off | Dormant |
| 4 | 077, measured items, mixed bases, stable ids, per-code reconciliation and acceptance, attribution blocking | Legacy matrices validate and certify unchanged | Dormant |
| 5 | Certificate per-code gross and recovery schedules at lock, panel and PDF appendix | Legacy certificates and PDFs unchanged | Dormant |
| 6 | 078, contractor variation grouping with atomic saves, allocation-line codes, CE/VO validation | Ungrouped single-code VA flows unchanged | Dormant |
| 7 | Activation | All TEST-002 scenarios pass; Codex review; Product Owner approval | Switch on; hosted UAT on a realistic groundworks order |

Slice 2 is new (B4) and precedes the valuation work, because signed correction is a correctness capability for all packages and a prerequisite for measured items.

## 8. TEST-002 acceptance inventory

All expected results are calculated independently of production functions. Plot drainage budget is £150,000 (no headroom); Phase 2A scenario F remains the separate headroom case.

**Original design scenarios (S2–S7, S9, S10 unchanged; S1 and S8 revised):**

- **S1:** U = 0 / 0 / 20,000 / 0 / 0 / 0 / 10,000 (30,000); S = 450,000 / 350,000 / 520,000 / 400,000 / 150,000 / 100,000 / 60,000 = 2,030,000.
- **S8:** P01 2,030,000 → P02 2,075,500 (+12,000 5510, +8,500 5520, +25,000 5590); P03 movement 0 on 5510 and 5520.

**Addendum scenarios:**

| # | Scenario | Independent expected result |
| --- | --- | --- |
| S11 | Multi-code contractor variation 27 (`VA-0031` Roads £6,500; `VA-0032` drainage £12,000; `CV-0027`) | Total 18,500. EFC 5510 456,500 (+6,500), 5530 162,000 (+12,000). Claim 18,500 allocated 6,500 / 12,000. Assessment 6,500 + 9,000 = 15,500, certified by code. Two-line VO formalising 6,500 and 12,000: commitment 456,500 / 162,000, exposure 0, EFC unchanged. |
| S12 | Mixed valuation in one certificate | Roads base course 5,000 m² × £50 = 250,000, measured 1,800 m² → 90,000; Sewers foul 35% of 200,000 → 70,000; Foundations 10 plots → 50,000. Gross 210,000 (as S2), retention 10,500. |
| S13 | Offsetting matrix discrepancy | Roads 455,000 vs 450,000 (+5,000); Sewers 345,000 vs 350,000 (−5,000); totals equal. Both variances shown and blocking until accepted; commitment 450,000 / 350,000, budgets and forecasts unchanged after acceptance. |
| S14 | Deliberately joined subsequent order | Revised original System Forecast 2,030,000. Joined order 75,000 (Topsoil 60,000; External works 15,000), identical terms revision. Commitment 2,075,000; 5580 110,000; 5571 115,000. Topsoil Uncommitted headroom of 10,000 absorbed (5580 U 10,000 → 0; S 60,000 → 110,000); 5571 S 100,000 → 115,000. Revised System Forecast 2,095,000. A different revision cannot join; an unjoined order forms a separate package. |
| S15 | Missing attribution | Unattributed item cannot receive progress or certification; attributed items certify normally. |
| S16 | New single-code contract package | £10,000 single-code order: one package, all facts on its code, no QS step; results equal a legacy single-code package with the same facts. |

**Design-gate correction scenarios:**

| # | Scenario | Independent expected result |
| --- | --- | --- |
| S17 | Separate gross and recovery reconciliation | Certificate gross 100,000 (5510 60,000; 5520 40,000); recovery −3,000 on 5520 (source CE). Gross schedule sums to 100,000; recovery schedule to −3,000; retention 5% 5,000; net before VAT 92,000. CVR combined certified 5510 60,000, 5520 37,000 (97,000). |
| S18 | Signed percentage correction | Roads item 100,000: C1 +25% → 25,000; C2 −1% → −1,000 (cumulative 24%, 24,000); C3 +6% → 6,000 (cumulative 30%). Final cumulative gross 30,000. Correction reason recorded; no variation created. |
| S19 | Signed quantity and plot-stage corrections | Quantity: 1,800 m² → 1,750 m² at £50: −2,500, cumulative 87,500. Plot stage: Foundations 25 plots → 24 plots at £5,000: −5,000, cumulative 120,000. A further certificate carries forward the corrected cumulatives. |
| S20 | Cumulative bounds | A correction below 0% / zero quantity, or ordered progress above 100% / contract quantity, is rejected; excess scope must use the Variation Account. |
| S21 | Independent cell rounding (existing convention) | Three cells of £33,333.33 on one code, each at 50%: each cell rounds to 16,666.67; authoritative current certificate gross is 50,000.01 (the sum of individually rounded cells), as verified by Codex against the existing convention. No artificial adjustment reduces current gross. The code schedule sums exactly to 50,000.01. The existing PDF rounding bridge for independently rounded historical and cumulative columns stays a presentation reconciliation distinct from current certification; any legitimate reconciliation adjustment is attributed deterministically to an identified cost code (no unallocated rounding suspense). |
| S22 | Concurrent and replayed joining | Two approvals joining the same order race: exactly one membership; the other fails without side effects. Replaying the same approval request returns the original outcome. |
| S23 | Terms change between submission and approval | Join requested under revision 3; package bound revision changes or order binds revision 4 at approval: join rejected transactionally; nothing approved into the package. |
| S24 | Activation off and API bypass | With activation off, direct API, import and materialisation attempts to create contract packages, joins or multi-code order lines are rejected; existing contract packages remain readable and their certificates, notices and CVR continue per §10 B2. |
| S25 | Compatible rollback | After contract records exist, rolling back to the previous compatible application version (post-076) keeps every contract package, membership and order line readable and coherent; rolling back to pre-PO-001 code is documented as unsupported. |
| S26 | Group save rollback and uncertain replay | A grouped variation save failing mid-way leaves no partial group, line, claim allocation or assessment. Replaying the same request after an uncertain response returns the original result once. |
| S27 | Pro-rata pennies and forecast edge cases | Claim 10,000.00 over forecasts 1 / 1 / 1 → proposal 3,333.34 / 3,333.33 / 3,333.33 (largest remainder, ties by line order). Zero, signed or unknown forecast → no proposal. Accepted allocation unchanged by later forecast changes. |
| S28 | Claim-only save | Saving or amending the contractor claim allocation creates no QS assessment and changes no certification. |
| S29 | Mixed formal and exceptional authority across lines | `VA-0031` formalised by VO; `VA-0032` certified 9,000 under exceptional Payment Authority, then credited −2,000 with PA retirement −2,000 (effective PA 7,000); retirement affects only `VA-0032`; group total presentation reconciles to the two lines. |

## 9. Points settled and remaining blockers

Both points raised earlier are settled: identical terms revision is required for joining; QS-derived claim allocations require deliberate acceptance.

**Design approved by the Product Owner (1 December 2026)** subject to the two final corrections below, recorded as final decisions. All commercial requirements, B1–B4 resolutions and the eleven safeguards remain binding. Slices 0 and 1 are authorised; later slices and migrations 076–078 require separate approval.

**Final decision 1 — rounding.** The existing BuildLite rounding convention is preserved: each valuation cell is rounded individually and current certificate gross is the sum of rounded cells (S21: 50,000.01). No artificial penny adjustment of current gross. The existing PDF rounding bridge for independently rounded historical and cumulative columns remains distinct from current certification. Any legitimate reconciliation adjustment is attributed deterministically to an identified cost code; no unallocated rounding suspense.

**Final decision 2 — activation and rollback.** (Supersedes the related wording in §10 B2.) Rollback compatibility must cover every persisted capability actually in use: contractual identity and membership, measured valuation items, signed valuation histories, attributed certificates, multi-code variation groups, and the relevant schema and frozen-evidence versions. A post-076 version is not automatically compatible; compatibility is assessed against the capabilities in use at the time. Submission records the intended package mode, and approval also enforces current activation: an order submitted while the architecture is active stays pending, or its approval is rejected with an actionable explanation, if creating its contractual package or join has since been disabled. It never silently falls back to legacy materialisation. Pre-activation submissions keep their documented legacy route.

Implementation-time confirmation (not a decision): final DDL classification of 076–078, including the 033 immutability-trigger check for 078.

## 10. Design-gate corrections B1–B4

| Finding | Problem | Resolution |
| --- | --- | --- |
| **B1** Gross versus recoveries | The original design included recoveries in the per-code gross breakdown. `paymentCertificateFinancials.js` excludes recovery deductions from gross and applies them separately in net payment (gross − retention + signed recoveries + VAT). | Two separate signed per-code schedules frozen at lock: **gross** (ordered cells, VA assessments, CE/VO valuation lines) reconciling exactly to certificate gross; **recovery deductions** (by source CE code) reconciling exactly to the signed recovery total. Retention, VAT, recovery and net payment conventions unchanged. The CVR's combined certified position (today gross plus signed recoveries in `getApprovedCertificateValue`) is derived per code from the two schedules; contractual gross is never altered. (S17) |
| **B2** Durable identity, activation and rollback | `packageMaterialisation.js` can rematerialise approved orders and `packageRepository.js` replaces membership during upsert (`DELETE` then re-insert). Identity could be recomputed from the current flag. | Contract identity, memberships and order lines are written once at approval into immutable tables and are **never recomputed**; materialisation and upsert skip contract packages entirely. Activation is a persisted server-side state checked in every new-contract mutation path (PO approval, join, materialisation, import, direct API). **Activation off** stops new contract packages, joins and multi-code order lines; existing contract packages stay contract-interpreted and readable; certificates, valuation updates, variations, notices and CVR on them continue; only new joins and new contract materialisation are blocked. **Orders already Submitted at activation** are interpreted by the activation state recorded on the order at submission: submitted before activation → legacy materialisation at approval (with no join); submitted after → contract identity. Approval never changes the intended membership. **Rollback:** after any contract record exists, rollback is only to a compatible post-076 version that reads contract records; rollback to pre-PO-001 code is unsupported and documented in the Operations Manual release notes for that release. (S24, S25) |
| **B3** Exclusive membership and approval-time joining | Migration 005's PK (package, PO) allows one order in several packages. Terms bind at approval, so submission-time validation is insufficient. | `package_contract_memberships` is unique per client + PO number. The join is validated **inside the approval transaction**, after locking the package row and the order: supplier, development, identical bound terms revision (from the binding written in the same transaction) and open account. Approval uses the existing durable request identity, so replays return the original outcome. Order lines and membership are frozen atomically with approval. **Governing-order cancellation, replacement or revision** never rekeys the package: the package keeps its key; a cancelled governing order is recorded as a membership state (`cancelled`, with reason) and its frozen lines remain as historical evidence with commitment reduced only through the existing governed VO/omission route; a replacement order joins as a new membership. Different terms revisions are always separate packages. (S22, S23) |
| **B4** Signed cumulative corrections | `paymentCertificateCalculations.js` rejects negative progress (line 70) and `sumPreviousApprovedProgress` ignores negative history, so +25% then −1% would carry forward 25%. | Signed progress is validated per cell; history accumulates signed values; cumulative bounds 0–100% (or 0 to contract quantity) per cell; each negative movement requires a correction reason recorded in the certificate audit; corrections use stable item/stage ids; each certificate freezes its rounding version and existing locked cells and certificates keep theirs. Legitimate corrections need no variation; additional scope still uses the Variation Account. (S18–S21) |

## 11. Accepted implementation safeguards

1. Contractor variation groups are non-financial; VA items remain the financial identities.
2. Group creation, claim allocations and assessment decisions save atomically under one durable request identity.
3. Pro-rata claim allocation is an editable proposal requiring QS acceptance; original contractor evidence, frozen weights, provenance and penny reconciliation are preserved.
4. Zero, signed or unknown forecasts generate no claim allocation.
5. Claim-only saves never establish a QS assessment.
6. Variance acceptance never authorises certification beyond formal contractual scope.
7. Stable item and stage identities survive renaming, reordering and revision.
8. **Attribution consumer inventory** (all must read per-fact codes in Slice 1, with legacy equivalence): CVR close engine (commitment, certification, R floor) and client `cvrEngine`; `cvrVariationExposure`; package commercial position and register (`packageCommercialPosition`); formal-scope consumption and authority support (`variationAccountCertificateAuthority`, `certificateVariationWorkflow`); forecast floors and governed minimums; Payment Approval snapshots and source authority; retention history; certificate valuation schedule and PDF schedules; CVR worksheet and Summary PDF; client projections (`subcontractOrders`, package workspace, certificate projections).
9. **Expanded read-only diagnostic:** header/line code conflicts; unresolved, ambiguous or inactive canonical codes; missing required attribution; mixed terms revisions within a package; POs in more than one package; potentially affected certificates and development CVR periods for every package named by any finding (reported separately from proven error, see §12). Report only; never redistribute.
10. Migration classification confirmed against actual constraints, triggers, locking and compatibility before approval (§6).
11. Valuation method independent of cost code.

## 12. Slices 0–1 implementation closeout (Codex review, 1 December 2026)

Codex returned STOP on two bounded findings, accepted by the Product Owner and corrected within Slices 0–1. There are no schema, route or UI changes.

**P1 — cost-code identity in attribution.** The contract-mode engine (`server/services/costCodeAttribution.js`) keeps three things distinct:

- **`costCodeId`:** the tenant-owned Cost Code Master record identity.
- **`costCodeKey`:** the canonical commercial reporting code. It is the schedule key and is never a UUID.
- **`costCode`:** the code snapshot frozen on the fact. It is kept as the label and never recoded.

Every fact is resolved against the tenant's Cost Code Master using the established identity rule (`costCodeIdentity.costCodeKey`):

- If the ID and the code snapshot identify different codes, the fact is a **conflict**.
- Unknown IDs, cross-tenant IDs, ambiguous codes, unresolved codes, missing attribution and live facts on inactive codes are each reported as an attribution issue.
- Such facts are never attributed, guessed or redistributed.

Frozen certified cells and lines keep their snapshot and may remain on a code that has since been deactivated, because historical evidence is not recoded from mutable master data. Live order and VO lines require an active code.

A schedule is **reconciled** only when it is both balanced in pence and attribution-complete; a financially balanced schedule with unresolved attribution is not reconciled. Contract mode refuses to run without a tenant and its master. Legacy mode is unchanged.

**P2 — diagnostic affected evidence.** Packages named by any finding now contribute potentially affected evidence. The findings are:

- unresolved, ambiguous or inactive codes;
- missing required attribution;
- header/line conflicts;
- mixed terms;
- repeated membership.

Missing required attribution means a blank PO header code, or a priced line with no code of its own and no header code to inherit. A line that inherits its header code, or an unpriced note line, is legitimately optional and is not a finding.

Certificates and development CVR periods are reported as **potentially affected** records for review, each with the reasons that named it. They are kept separate from `provenFinancialErrors`, which the diagnostic always leaves empty: it does not establish that any historical record is incorrect. Tenant scoping, database identity checks and read-only execution are unchanged.

**Retained later-slice safeguards:**

- Contract-mode consumers must reject incomplete, ambiguous or unreconciled schedules (`requireReconciledSchedule`) before adopting any financial value. `amountOf()` alone is not a reconciliation guard.
- All approved requirements on activation (submission records intent; approval enforces current activation; no silent legacy fallback), durable membership, capability-aware rollback and immutable history remain in force.
- **S21:** Slice 1 verifies only the summation of supplied, individually rounded cells. Executable percentage-to-rounded-cell coverage is added during the relevant valuation implementation.

**Acceptance layers.** Three layers are kept distinct:

- **Pure-engine acceptance:** TEST-002 executable scenarios and the P1 identity suite.
- **End-to-end workflow acceptance:** later slices.
- **Future scenario todos:** registered and never reported as passing.

**TEST-003 evidence (for later resolution; not repaired here).** Four suites were reported by Claude as failing identically on the clean `ad71f13` baseline and on the Slices 0–1 branch:

| Suite | Failures | Note |
|---|---|---|
| `cvrCommercialHierarchyAuthority` | 2 | |
| `cvrLedgerRoutes` | 14 | |
| `paymentCertificateRoutes` | 1 | Test 27, timetable/forced approval failure |
| `paymentCertificateValuationSchedule` | 7 | Mock rejects `SELECT id,name FROM clients WHERE id=$1` |

A fifth suite was observed during the P1/P2 targeted run: `costCodeClassificationRoutes` has 1 failure ("CVR formulas and close-engine keys remain unchanged": `calculateSystemForecast` returns 12,000 where the test expects 10,000). Both `cvrCloseFormulas.js` and the test are byte-identical to `ad71f13`, so it is recorded as pre-existing; it is not a Slices 0–1 regression. Codex has not independently rerun or endorsed this baseline classification.

## 13. Slice 2 implementation record: signed cumulative valuation corrections (1–2 December 2026; Codex final GO 2 December 2026; awaiting hosted acceptance)

**Independent acceptance (Codex final GO, 2 December 2026):**
- P1 resolved. The original combined reproduction independently returns £50,000 consumed and £50,000 remaining ordered authority.
- Unsupported credits cannot release ordered authority. Historical replay and current classification use the same aggregation function.
- Same-cell restoration remains bounded by corroborated historical consumption. Malformed evidence, duplicates and unrelated credits keep conservative treatment.
- The independent reference model and invariant tests are accepted.
- Zero-cash Payment Authority approval remains rejected. Negative cash remains subject to the existing signed amount and authority safeguards.
- No historical evidence was rewritten.
- 47/47 final independent targeted tests passed, the diff check passed, and no material blocker remains.

Claude's preceding verification: 205 executable targeted tests passed, 0 failed, 22 explicit later-slice TEST-002 todos.

Codex approved committing and deploying Slices 0–2 together as an application-only Category A release (no migration; frontier 075). Slice 2 awaits hosted acceptance, and PO-001 is not complete.

Slice 2 implements B4 for plot-stage ordered-work valuation. There is no schema change: the correction reason is held in the certificate progress payload and frozen in the valuation snapshot cell, and each correction is recorded in the existing certificate audit as a `progress_correction` entry with previous, movement and revised cumulative positions, the credit value and the reason.

**What changed:**
- **Signed movements:** a negative movement within −100% to 100% is accepted only with a reason of up to 500 characters. Ordinary positive progress needs no reason.
- **Signed history:** history accumulates signed values, with cumulative bounds of 0–100% enforced against certified history at save, submit and lock.
- **QS workflow:** in the existing Stage Details progress-to-date entry, a value below the previous cumulative opens a correction block. It shows previous cumulative, current correction, revised cumulative and resulting credit, and requires a reason before Apply.
- **Bulk actions** never reduce certified progress.
- **Stable identities and rounding** are unchanged: cells stay keyed by plot and stage, and each cell is still rounded independently.

**Product Owner decision: ordered authority after a correction (1 December 2026).** A genuine, governed correction of previously overstated ordered-work progress restores the ordered authority it previously consumed. It is a correction of existing contractual scope already certified, not a new commitment, additional Payment Authority or a variation.

Worked example:

| Certificate | Movement | Gross | Cumulative |
|---|---|---|---|
| Original order | | | £100,000 contract |
| 1 | +25% | £25,000 | 25% |
| 2 | −1% (correction) | −£1,000 | 24% |
| 3 | +6% | +£6,000 | 30% |
| 4 | +70% | +£70,000 | 100% |

Final cumulative gross is £100,000 and remaining ordered authority is £0. There is no ordered-authority exception and no additional Payment Authority.

**How it is implemented** (`paymentCertificateSourceAuthority.js`). The general safeguard "historic credits do not restore consumed ordered authority" is retained. A prior certificate restores authority only through a governed progress correction, proven by:

- a **Locked** certificate;
- whose frozen valuation snapshot cells reconcile exactly to its frozen matrix gross;
- with a cell carrying a stable plot/stage identity, a negative movement and value, and a recorded reason.

**Corroboration (Codex Slice 2 finding P1, corrected 1 December 2026).** Restoration is corroborated against actual history, never taken from a cell's claimed `previousValue`:

- **Replay in order:** prior Locked certificates are replayed in certificate-number order.
- **Per-identity balance:** for each plot/stage identity, BuildLite builds the balance of ordered authority genuinely consumed and not yet restored, from the frozen monetary cell values. A changed matrix value never rewrites frozen consumption.
- **Cap:** a governed correction restores at most its own identity's balance at that point in history. Successive corrections cannot restore the same consumption twice, and a correction on an unrelated cell restores nothing.
- **Duplicates:** identical duplicate certificate evidence counts once. Conflicting duplicates use the largest consumption and corroborate nothing. Unnumbered, unreconciled, identity-less or repeated-identity evidence also corroborates nothing.
- **Current certificate:** its correction is classified as an ordered-work correction only to the extent corroborated by those balances; any excess remains a signed unapproved credit.

No parallel authority ledger is stored: the balances are derived from the frozen Locked snapshots each time.

**Aggregation principle (Codex Slice 2 finding P1, corrected 2 December 2026).** Ordered-authority consumption is **not** derived from net matrix gross. Net gross also carries unsupported credits, so a single unsupported credit could cancel genuine positive progress on another cell in the same certificate and release ordered authority. Each certificate is now split into three components:

1. **Positive ordered-work consumption:** the sum of the positive cell movements.
2. **Corroborated restoration:** governed corrections, each capped at its own cell's consumed-but-not-yet-restored balance.
3. **Residual unsupported credits:** every other negative movement, including the excess of a correction over its balance and credits without a reason. These never reduce consumption.

Ordered consumption = component 1 − component 2.

Historical replay and current-certificate classification use one shared function, so the two cannot diverge. For the current certificate, ordered excess = max(0, positive consumption − corroborated restoration − remaining authority). Ordered work backed = positive consumption − excess.

The signed financial position is unchanged: matrix gross, gross works, retention, recoveries, VAT and net payment are still signed sums.

Malformed or untrusted evidence can never release authority. This covers cells that are unreconciled, not Locked, conflicting duplicates or unnumbered. Such a certificate corroborates nothing and consumes the larger of its positive gross and its positive cell movements. Legacy history without cells keeps the positive-gross rule.

New snapshots also carry two fields for the current certificate:
- `orderedWorkPositiveGross` (component 1);
- `orderedWorkUnsupportedCreditGross` (component 3, signed).

`signedUnapprovedCredits` now reports component 3 in full, rather than the amount left after netting against positive progress.

Combined reproduction on a £100,000 order:

| Certificate | Movements | Positive | Valid restoration | Unsupported credit | Consumption after |
|---|---|---|---|---|---|
| 1 | Unrelated +£50,000; A +£10,000 | £60,000 | — | — | £60,000 |
| 2 | A −£20,000 (correction); B +£10,000 | £10,000 | £10,000 (A's own) | £10,000 | £60,000 |
| 3 | B −£10,000 (correction) | — | £10,000 (B's own) | — | £50,000 |

Final consumption is £50,000 and remaining authority £50,000. Before the fix these were £40,000 and £60,000.

Test coverage is in `server/test/paymentCertificateAuthorityAggregation.test.js`:
- this reproduction;
- positive, zero and negative net gross;
- multiple affected cells in one certificate;
- recertification;
- credits with no positive movement;
- repeated-correction bounds;
- a 36-row table;
- 60 deterministic generated sequences, checked against an independent reference model.

The tests assert three invariants: replay and current classification agree, and removing an unsupported credit never changes remaining authority.

One existing test had netted an unsupported credit (a correction on a cell with no prior consumption) against positive progress. It is now anchored on the corrected cell's own consumption, so it still tests what it was written for.

**Codex reproduction:** Certificate 1 certifies £100,000 on A/Base, and Certificate 2 claims a −£50,000 correction on an unrelated cell with `previousValue` £100,000. This now restores £0, leaving remaining authority £0 and an exposure of £50,000. Previously it restored £50,000.

**What does not restore authority** (unchanged conservative treatment):

- Draft or submitted corrections.
- Credits without that evidence.
- Recoveries, contra charges and payment-discovered credits.
- Variation and Payment Authority credits.
- Omissions.

The current certificate's signed ordered gross remains its financial position. Its corroborated governed correction is reported as `orderedProgressCorrectionGross` rather than as a signed unapproved credit. Its authority classification follows the aggregation principle above.

**Unchanged:** Payment Authority retirement and substitution rules, and existing Locked snapshots. Only new snapshots carry the additional fields `priorOrderedProgressCorrectionsRestored`, `orderedProgressCorrectionGross`, `orderedWorkPositiveGross` and `orderedWorkUnsupportedCreditGross`. There is no schema change.

**TEST-002:**
- **S18:** executable end to end.
- **S19:** plot-stage correction and carry-forward executable; measured quantity awaits Slice 4.
- **S20:** percentage bounds executable; quantity bounds await Slice 4.
- **S21:** percentage-to-rounded-cell coverage executable through a locked certificate.

**TEST-003 evidence (pre-existing, unchanged):** four client suites fail identically on `8b3f9e5`:

| Suite | Failures |
|---|---|
| `PaymentCertificates.certificateHydration` | 2 |
| `PaymentCertificates.orderMatrixHydration` | 1 |
| `packageWorkspaceLaunch` | 1 |

## 14. Slices 0–2 hosted acceptance and Slice 3 implementation record (2 December 2026)

### 14.1 Slices 0–2 hosted acceptance (owner-reported)

The Product Owner deployed `068a935` (Category A; frontier 075) and reports hosted acceptance on Valhalla Homes Ltd, Welford Road, Boundary Fencing Contractors Ltd, subcontract S0016. This is owner-reported evidence, not an independent hosted database audit; no hosted access was used to record it.

| Evidence | Reported value |
|---|---|
| Certificate 3 draft positive ordered work | £504.58 |
| Correction | Plot 10 Gates/completion 100% → 50% (stage value £504.59), reason "Overpaid previously" |
| Correction credit | £252.29 |
| Certificate 3 revised gross / retention / net | £252.29 / £12.62 / £239.67 |
| Approved cumulative gross after Certificate 3 | £13,281.72 |
| Certificate 4 | 50% carried forward, recertified to 100%: gross £252.30, retention £12.61, net £239.69; unapproved certified gross £0.00 |
| Cumulative gross after Certificate 4 approval | £13,534.02 |
| CVR 5545 Plot Fencing | Site Start Budget £127,166.20; original order £125,894.54; formal VO £1,000.00; commitment £126,894.54; actuals/accruals £5,781.34; Uncommitted £271.66; CTC £121,384.86; EFC £127,166.20; EFC movement £0.00; development certified total £23,734.02 |

The Product Owner accepts the correction and recertification workflow. PO-001 as a whole remains open.

**Hosted usability findings**, recorded under existing Register IDs (no new IDs) and addressed alongside Slice 4 without interrupting Slice 3:

- **PO-001:**
  - Current-certificate positive progress looks the same as previously approved progress; it needs visual and symbolic differentiation.
  - Changed matrix cells should show current-period movement, not the full stage value.
  - Reducing progress through the Set % quick-action toolbar should direct the QS to the governed correction workflow.
  - Stage Details shows a misleading green Complete indicator when cumulative progress is below 100%.
- **PO-001, related to MAT-003:** a one-penny cumulative certification difference arose from the correction/recertification cycle. Rounding is reviewed within the valuation workstream; the rounding policy is not changed silently.
- **CVR-007, as scoped:** the Storyboard heading reads "Commitment changed; EFC unchanged" while its text says Commitment did not change.

**CE-003:** the Product Owner accepts CE-003 as a commercial launch requirement (Register Decisions Required #11 resolved). The next action remains the focused read-only discovery review, which has not started.

### 14.2 Slice 3: dormant contractual package identity (implemented locally; awaiting Codex review)

The slice is uncommitted, not deployed and has no hosted effect. Activation is off by default for every tenant, and there is no activation route; activation is Slice 7. Mixed valuation methods, multi-code certificate schedules and variation grouping are not started.

**Identity and membership:**

- A contractual package is keyed by its governing order: `<development>::<supplier>::po:<governing PO>`.
  - It is recorded with `identity_basis = 'contract'`, its governing PO number and an open account state.
  - Single-code and multi-code orders use the same path. The package's recorded `cost_code` is the canonical code of the largest priced line (the first such line on a tie). Legacy readers use it, and for a single-code package it is that code.
- Membership is exclusive per tenant: one row per client + PO, with roles `governing` and `joined`.
- Approved order lines are frozen with:
  - their line class (`financial` or `descriptive`; §14.3);
  - the canonical `cost_code_id` (financial lines only);
  - the code snapshot and key;
  - the description;
  - the net value.
- Every financial (commercial) line must resolve, through the existing `resolveCanonicalCostCode`, to exactly one active tenant code. Label-form references such as "5580 — Topsoil" resolve as hosted data stores them. The lines must reconcile to the order's committed net in pence; otherwise approval is refused with line-level detail.
- Subsequent orders join only on a deliberate request at submission (`contractPackage: { joinPackageId, reason }`), which is decided at approval. There is no automatic merging by supplier, development or cost code.

**Approval-time integrity.** All of the following happens inside the existing approval transaction:

- The PO row is locked `FOR UPDATE`.
- The terms are bound by the existing `bindOnApproval`.
- Activation is re-read under a shared advisory lock; activation changes take the exclusive lock.
- Supplier and development are revalidated through the existing eligibility builder.
- The package row is locked `FOR UPDATE` for a join.
- The account must be open.
- The joining order's bound `terms_version_id` must be non-null and identical to the governing order's binding.
- Package, membership, frozen lines and the `package_purchase_orders` mirror are written atomically.

Any failure rolls back the approval and its terms binding, and the order stays Issued/Pending. A replayed approval returns the original outcome through the existing approved-PO replay path. Concurrent approvals of one order produce one membership, backed by the unique constraint. Concurrent joins of different orders are serialised on the package row.

**Continuity:**

- A governing order's membership can be cancelled through a service-level, audited transition (active → cancelled, with actor and reason). The package keeps its key.
- Frozen lines remain history. Commitment changes only through the existing governed VO/omission route.
- A replacement order joins as a new membership.
- There is no PO cancellation route in this slice.

**Activation contract (§9 final decision 2, §10 B2):**

| Path | Behaviour |
|---|---|
| Submission, activation off | A join request is rejected (409 `contract-activation-off`) and the order stays Draft. Any other subcontract order is recorded with intent `legacy_cost_code`; legacy behaviour, including multi-line orders, is unchanged. |
| Submission, activation on | Subcontract orders are recorded with intent `contract`, plus any join request and the submitted terms revision. |
| Approval with no intent (submitted before 076) or intent `legacy_cost_code` | Legacy materialisation, unchanged. |
| Approval with intent `contract`, activation now off | 409 with an actionable message. The order stays pending and there is no legacy fallback. |
| Bulk materialisation and `materialise-from-po` | Contract orders, by membership or by contract intent, are skipped (`contract-package-member`). Single-order materialisation is refused. `upsertPackageWithMembership` refuses contract packages. |
| Direct SQL writes | Contract packages, memberships and lines can only be inserted under the transaction-local approval marker, and memberships and lines can never be deleted. |
| Established records | They keep their contract interpretation regardless of activation state, and remain readable through the package API (`identityBasis`, `governingPoNumber`, `contractAccountState`) and the CVR. |

**CVR (contract mode, server close engine):**

- `loadPurchaseOrders` attaches memberships and frozen lines from Postgres as non-enumerable in-memory facts, together with the tenant Cost Code Master. Nothing is written to payloads or snapshots.
- `buildSubcontractOrders` groups contract orders by contract key. Memberships are authoritative, including cancelled ones.
- Commitment uses the Slice 1 engine in contract mode, and values are adopted only after `requireReconciledSchedule`. An unreconciled schedule, or a payload claiming membership without database facts, blocks the close (notReady); it is never regrouped or guessed.
- Single-code contract packages certify to their code. An approved certificate on a multi-code contract package blocks the close until Slice 5.
- There is no parallel commitment ledger. The Site Start Budget, Uncommitted, System/Final Forecast and Projected Adjustment formulas are unchanged.

`parseSubcontractOrderKey` returns no cost code for a contract key, so the contra-charge recovery path uses the package's recorded code rather than `po:<number>`.

**Migration `076_contract_package_identity.sql`** (local implementation and testing only; not run on any hosted database):

- **`packages`:**
  - New columns: `identity_basis` (NOT NULL DEFAULT `legacy_cost_code`), `governing_po_number` and `contract_account_state` (DEFAULT `open`).
  - New CHECK constraints, added NOT VALID then validated.
  - A partial unique index ensures one contract package per governing PO.
  - Identity trigger: contract packages are created only by approval; the basis is permanent (no legacy → contract conversion); key, tenant, development, supplier and code are immutable for contract packages; label refreshes are still allowed.
- **New tables:**
  - `package_contract_activation_events`: append-only; the latest event is the state, and no row means off.
  - `purchase_order_package_intents`: permanent once the order is approved.
  - `package_contract_memberships`: unique per client + PO; one governing membership per package; immutable except active → cancelled.
  - `package_order_lines`: immutable; persisted `line_kind`; a financial line must carry a canonical code and a descriptive note can carry neither code nor value (§14.3).
  - All are tenant-scoped, with composite FKs to `purchase_orders`.
- **Guard on `package_purchase_orders`:**
  - A legacy regrouping insert of a contract order into another package is skipped, not failed, so legacy rebuilds (including by older code) keep working for the other orders.
  - A contract membership mirror cannot be deleted.
  - A contract package cannot gain members except by approval.

**Classification: Category B (routine additive).**

Verified locally on PostgreSQL 18.6:

- Fresh application to a pre-076 schema.
- Repeat application, which is idempotent.
- All 162 existing local packages backfilled as `legacy_cost_code`, with no rewrite of existing rows.

Locks:

- `ALTER TABLE packages ADD COLUMN ... DEFAULT` is metadata-only; constraint validation scans `packages` briefly under SHARE UPDATE EXCLUSIVE.
- Trigger and FK creation take SHARE ROW EXCLUSIVE on `packages`, `package_purchase_orders`, `purchase_orders`, `cost_codes` and `clients`, inside the runner's single transaction.

Compatibility:

- Old API on the new schema is compatible while no contract record exists.
- With activation off, none can be created.

Rollback (§9 final decision 2):

- Before any contract record exists, rollback to `068a935` is supported.
- After contract records exist, rollback is only to a compatible post-076 version.
- This must be stated in the Operations Manual release note for the release that carries 076.
- Migrations 077 and 078 are not implemented.

**Tests:** database-backed, real routes, production-shaped label-form fixtures; `server/test/po001ContractPackageIdentity.test.js`.

| Scenario | Independent expected | Actual |
|---|---|---|
| S14 original System Forecast | £2,030,000 | £2,030,000 |
| S14 Topsoil Uncommitted headroom before join | £10,000 | £10,000 |
| S14 joined order | £75,000 (Topsoil 5580 £60,000; External works 5571 £15,000; identical revision) | £75,000; frozen lines 5580 £60,000, 5571 £15,000; both memberships on revision 3 |
| S14 revised commitment | £2,075,000 | £2,075,000 |
| S14 5580 commitment / Uncommitted / System | £110,000 / £0 / £110,000 | £110,000 / £0 / £110,000 |
| S14 5571 commitment / System | £115,000 / £115,000 | £115,000 / £115,000 |
| S14 revised System Forecast | £2,095,000 | £2,095,000 |
| S14 unjoined order / different revision | separate package / cannot join | separate package keyed by its own PO / 409 `join-terms-mismatch` |
| S16 single-code contract package | commitment £10,000; certified £10,000 | £10,000; £10,000 |
| S22 concurrent and replayed approval | 1 membership | 1 membership, 2 lines, 1 mirror; replay returns the original outcome; duplicate insert rejected by the database |
| S23 terms change (revision 3 → 4) | join rejected transactionally | 409; order Issued/Pending; 0 membership, lines, mirror or binding |
| S24 activation off | rejected | join at submission 409; approval of contract intent 409 with no legacy fallback; materialisation refused or skipped; direct inserts rejected; existing contract package readable and in CVR |

The suite also covers:

- closed account, other supplier and other development joins rejected;
- unresolvable priced line refused with line detail;
- pre-activation submissions keep the legacy route;
- every immutability trigger;
- cancellation keeping the key, followed by a replacement join;
- legacy regroup skip;
- CVR blockers for unreconciled attribution, missing facts and multi-code certificates;
- key parsing.

TEST-002 statuses: S14, S16, S22 and S23 are executable. S24 is partial: the activation route and later-slice behaviour while off await Slices 4–7. S25 remains with Slice 7.

**Remaining limitations:**

- **Client parity:** the browser CVR (`client/src/cvr/cvrEngine.js`) and the client package grouping and key parsing (`subcontractOrders.js`, `packageKeyMigration.js`) still group by legacy key. Contract-aware client parity is required before activation (Slice 7). Until then a contract package would show differently in the browser CVR, which activation off prevents.
- **QS user interface:** there is no join request control and no activation control. The server contract exists; the user interface is Slices 4–7.
- **Membership cancellation** is service-level only, with no route.
- **Contract-mode commitment** needs every qualifying CE and VO on the package to carry an attributable code; otherwise the close is blocked, by design (Slice 6 adds multi-code variation grouping).
- **Multi-code contract packages** with approved certificates block the server CVR close until Slice 5.
- **Recovery attribution** on multi-code contract packages is a mandatory pre-activation safeguard (§14.3).

### 14.3 Slice 3 targeted closeout: Codex P1 and later-slice recovery safeguard (2 December 2026)

Codex independent review accepted the following: contractual identity, exclusive membership, joining, transactional approval, concurrency and replay; the dormant activation controls; legacy compatibility; and the Category B classification of 076, which must precede the matching API. Its S14 reconciliation shows £2,075,000 commitment, £20,000 Uncommitted and £2,095,000 System Forecast. Codex returned STOP pending one bounded correction.

**P1: legitimate unpriced note lines blocked authoritative CVR adoption.** `freezeOrderLines()` accepted an unpriced descriptive note without a cost code. Commitment attribution then treated that frozen row as missing financial attribution.

Reproduction (Codex, confirmed): an order with code 5510 £100 and a note with no code and £0 approved successfully. Its commitment schedule then reported `reconciled = false`, with a `missing` issue on the £0 note, and `addContractCommitment()` rejected it.

**Correction.** Each line is classified once, at approval, and the class is persisted in `package_order_lines.line_kind`. Every consumer reads the persisted class; none re-derives it.

| Class | Rule | Treatment |
|---|---|---|
| `descriptive` | No cost-code reference, no value and no rate | Frozen as immutable approved evidence: line number, description, no code, £0. Carried with the CVR order as `descriptiveLines`. Never enters financial attribution. |
| `financial` | Every other line, including priced, signed (credit) and zero-value commercial lines. A line that names a cost code or carries a rate is commercial even at £0. | Must resolve to exactly one active canonical tenant code, or approval is refused with line-level detail. It is attributed through the Slice 1 engine. |

Safeguards:

- The `chk_package_order_line_attribution` CHECK enforces the classes. A financial line always carries a canonical code, snapshot and key. A descriptive line can never carry a code, snapshot, key or value.
- `requireReconciledSchedule()` and the canonical cost-code safeguards are unchanged.
- The engine still reports any financial line without attribution as an issue.
- A zero-value line that names an unknown code, a priced line with no code, and a rated line with no code all remain blocked.

Migration 076 was edited in place, since it has not been released: `line_kind` is added to `package_order_lines`.

**Corrected result** (database-backed: approval → persistence → authoritative CVR; expected values independently calculated):

| Case | Expected | Actual |
|---|---|---|
| 5510 £100 + descriptive note | Both lines frozen; 5510 £100; no attribution issue; close candidate ready | Lines 1 `financial` 5510 £100 and 2 `descriptive` (description kept); commitment {5510: £100}; no blockers; production `buildCvrCloseCandidate` ready |
| Mixed order: 5510 £300, 5520 £200, three notes | 5510 £300; 5520 £200; total £500 | Same; classes descriptive, financial, descriptive, financial, descriptive |
| Missing attribution on commercial lines | Blocked | 409 with detail on line 2 (priced, no code: `blank`), line 3 (£0 naming unknown code 9999: `missing`) and line 4 (rate £12.50, no code: `blank`). The order stays pending and nothing is frozen. The genuine note is not reported. |
| Zero-value commercial line on 5530 beside 5510 £100 | 5510 £100; 5530 £0 (financial, not a note) | Same |
| Signed: 5510 £1,000, 5520 −£250, plus a note | 5510 £1,000; 5520 −£250; total £750 | Same |
| Database CHECK constraint | A note with a code or a value, and a financial line without a code, are rejected | All three rejected |

Single-code (S16), legacy (S24 multi-line legacy route, pre-activation submissions) and S14/S22/S23 coverage is unchanged and passing.

**Later-slice recovery attribution safeguard (mandatory before activation; cross-reference CE-003).**

- For a contractual package key, `parseSubcontractOrderKey()` returns no cost code. `commercialEventRepository` contra-charge recovery creation therefore falls back to the package's recorded `cost_code`. For a multi-code contractual package, that is only its primary display code (the largest priced line).
- This fallback must not become authoritative multi-code recovery attribution. Recovery deductions and recovery forecasts must ultimately use governed source-level cost-code attribution, as the Slice 1 engine already does for certificate recovery lines, not an arbitrary package display code.
- Until that is delivered, contract-package activation (Slice 7) must not proceed. This joins the existing pre-activation gates:
  - contract-aware client CVR, package grouping and key parsing;
  - capability-aware rollback.
- The wider recovery workflow is not implemented here, and the CE-003 discovery review has not started. That review should take this safeguard into account.

### 14.4 Slice 3 independent acceptance (Codex final GO, 2 December 2026)

Codex issued final GO for committing Slice 3 after verifying the P1 correction:

- The descriptive-line attribution defect is resolved. £100 of priced work on 5510 plus an unpriced note produces a reconciled £100 commitment and a ready authoritative CVR candidate.
- Financial and descriptive lines both remain frozen evidence, and the persisted `line_kind` controls downstream attribution.
- Priced, rated, zero-value commercial and signed financial lines retain their attribution requirements.
- Migration 076 remains Category B.
- The mandatory pre-activation recovery attribution safeguard is recorded (§14.3) and cross-referenced to CE-003.
- Codex independently ran 24/24 Slice 3 tests and 12/12 TEST-002 executable tests, with 18 explicit later-slice todos, zero failures and a clean diff check.

The Product Owner approved committing and pushing Slice 3. Migration 076 is committed but not deployed and has not been run on any hosted database; activation remains off. Slice 4 starts from the committed Slice 3 baseline.

## 15. Slice 4 implementation record: mixed valuation methods (2 December 2026; Codex P1 corrections §15.7; Codex final GO and commit §15.8)

Slice 4 starts from the committed Slice 3 baseline `bf8938e`. The deployed application remains `068a935` with migration frontier 075. It is left uncommitted in the main checkout for independent review. Nothing has been committed, pushed, deployed or migrated on any hosted system. No email was sent, and activation is off.

### 15.1 What Slice 4 delivers

One contractual package can now value plot-by-stage work, percentage-complete items, measured quantity × agreed rate items and non-plot agreed stages in the same cumulative certificate. All four use the existing matrix and frozen-cell mechanism; there is no second valuation engine (§4).

- **Matrix extension (`valuationModel: 2`).** This adds stable `stageIds`, optional `stageCostCodes`, and `items[]`. Each item has a stable id, a label, a basis (`percent`, `quantity` with unit, contract quantity and agreed rate, or `stages` with stable item-stage ids) and an optional cost code.
- **Cell identities.** Plot cells keep `plot id × stage id`. Items are `item:<id> × whole` or `item:<id> × <item-stage id>`.
- **Legacy matrices.** Labels, keys and frozen cell shape are unchanged.
- **Stable identity through revisions.** Renames, reordering and revisions keep identities. Certified history is protected:
  - a certified item cannot be removed;
  - its quantity cannot fall below the certified quantity;
  - its rate and unit are frozen;
  - the identity scheme cannot change.
- **Quantity × rate.** The QS enters the cumulative measured quantity; BuildLite records the signed movement (3 dp).
  - Cumulative quantity is bounded by 0 and the contract quantity.
  - Over-measure is refused, with directions to the Variation Account.
- **Signed corrections (§10 B4).** These apply to every basis. A reduction needs a reason, which is frozen with the cell. Slice 2 restoration of ordered authority applies unchanged.
- **Governed cost-code attribution.** It comes from the frozen approved order lines (`package_order_lines`).
  - One financial code: every cell inherits it.
  - Several codes: each stage column and item must declare one of the order's codes.
  - Ambiguous, unknown or missing attribution blocks only the affected cells (S15).
  - Cumulative certified ordered work per code stays within that code's formal order-line scope, whatever the matrix says or any accepted variance. Additional scope goes through the Variation Account.
- **Per-code matrix reconciliation (§5).** The reconciliation runs per code and in total. A matching total never hides offsetting per-code differences.
- **Variance acceptance.** It is append-only, per code, with actor, reason and time. It binds to:
  - matrix id and version;
  - the sha256 fingerprint of the frozen order lines;
  - the exact variance.

  It lapses automatically when the matrix or order lines change.
- **Submit and lock gate.** Submission and lock are refused only for codes with movement on the certificate whose variance is unaccepted (409 `matrix-variance-unaccepted`, naming the code). Acceptance changes no commitment, budget, forecast or authority.
- **Dormancy.** Mixed matrices are accepted only for contractual packages (`identity_basis = 'contract'`); otherwise 409 `mixed-valuation-unavailable`. Legacy packages value exactly as before, apart from the rounding rule in §15.3.

### 15.2 Usability fixes A–D (hosted findings, §14.1)

- **A. History versus current.** Cell states are distinguished by colour and symbol: previously certified (green), complete at 100% (green ✓), current positive movement (blue, "+"), correction (amber, "↓") and never certified (neutral). A legend is shown above the grid.
- **B. Movement value.** Changed cells show the current-period movement value (for example "+£252.29"), not the stage value.
- **C. Set %.** Quick actions never create ungoverned reductions. Cells already certified above the requested value are left unchanged, and a notice names how many and directs the QS to Stage Details, where a correction needs a reason.
- **D. Complete indicator.** Stage Details shows a neutral "Set to 100%" action, disabled at 100%, and a status chip. Only 100% reads "✓ Complete"; below 100% it reads "In progress · n%".

Non-plot works sit in a table below the plot grid. The QS enters the cumulative position, sees the movement and money, and is given a correction block that requires a reason. A locked certificate shows it read-only. The order matrix setup shows the item editor and the per-code reconciliation panel, with accept-with-reason, for contractual packages only. Stage code selectors appear only where the order has more than one code.

### 15.3 Rounding: investigation, Product Owner decision and implementation

**Finding (S0016, owner-reported §14.1; reproduced locally).** Under the existing convention, each movement is rounded independently and half toward +∞. This version is now recorded as `cell_movement_v1`.

| Step | Movement | Value |
| --- | --- | --- |
| Certify £504.59 cell | 100% | £504.59 |
| Correct | −50% | round(−252.295) = −£252.29 |
| Recertify | +50% | round(252.295) = +£252.30 |

Each correct/recertify cycle gains 1p: the sum of movements is £504.60 after one cycle and £504.61 after two. The frozen certified-to-date entitlement stays £504.59. Hosted S0016 Plot 10 Gates already carries this £504.60 actual history (Certificates 1, 3 and 4).

**Product Owner decision (2 December 2026).** Current-period ordered-work movement reconciles to the rounded cumulative monetary entitlement, less the actual previously certified monetary value for the same stable valuation identity. Independent per-cell rounding is preserved. Locked history is never recalculated.

**Implemented as `cumulative_entitlement_v1`.**

- Movement value = `round(contract × cumulative %)` (or `round(cumulative quantity × rate)`) − the actual frozen value previously certified for that identity. The actual frozen value is the sum of `thisCertificateValue` from prior locked snapshot cells.
- `previousValue` and `certifiedToDateValue` remain the rounded cumulative entitlements. Only the movement changes.
- A zero movement certifies nothing, so matrix revisions or historic drift never self-certify.
- Where actual prior consumption differs from the previous rounded entitlement (historic drift being recovered), it is frozen on the cell as `previousCertifiedValue`. Otherwise the cell shape is unchanged; the legacy frozen-cell key set is unchanged.
- **Fallback: withdrawn (Codex P1-1/P1-2, §15.7).** The original implementation substituted the previous rounded entitlement where frozen history could not prove actual consumption, or where the basis had been revised. That substitution is removed. The actual previously certified value is always used once corroborated. A revised basis is disclosed, and uncorroborated evidence blocks movement for the affected identity.
- **Versioning.**
  - The version is frozen in the snapshot (`roundingVersion`) and in `package_payment_certificates.valuation_rounding_version`. New drafts record it, and lock stamps it.
  - Existing rows take the migration default `cell_movement_v1`, which is how they were valued.
  - The rule applies to every new valuation, legacy packages included: the 1p drift exists on hosted legacy packages, and the decision covers legacy histories.
- **Client mirror.** `applyCumulativeEntitlement` and `previousCertifiedValue` mirror the server, so draft totals and correction previews equal the values frozen at lock.

**Independent expected results (literals worked from the rule).**

| Case | Movements | Result |
| --- | --- | --- |
| £504.59, three cycles | 100, −50, +50, −50, +50, −50, +50% | +504.59, −252.29, +252.29, −252.29, +252.29, −252.29, +252.29; every cycle totals £504.59 |
| Legacy v1 history 504.59, −252.29, +252.30 (actual £504.60 at 100%) | −50%, then +50% | −£252.30 (frozen `previousCertifiedValue` 504.60), then +£252.29; total £504.59 |
| Legacy v1 history at 50% with drift (actual £252.31) | +50% | +£252.28; total £504.59 |
| S21: three £33,333.33 cells | 50% each | £16,666.67 each; gross £50,000.01 (unchanged) |
| Quantity at £0.25/m | 10.5 m → 10 m → 10.5 m | +£2.63, −£0.13, +£0.13; total £2.63 (v1 would give −£0.12, total £2.64) |
| Contract revised £1,000.01 → £1,200 after 50% certified at £500.01 | +50% | £1,200 − £500.01 = £699.99, with £99.99 disclosed as a basis adjustment (§15.7; replaces the withdrawn £600 fallback); zero movement certifies £0 |
| Retention across a −50% / +50% cycle | — | Cumulative retention reconciles to round(5% × cumulative gross) at the same gross; no retention drift |

**Compatibility review. No material conflict was found.**

- Legacy and locked certificates are read, never rewritten.
- Stable identities key the frozen lookup.
- Changed matrix values fall back safely.
- Percentage, quantity and staged cells share the rule.
- Signed corrections, Slice 2 ordered-authority restoration (which uses frozen cell values), and per-code and package reconciliation work on the actual frozen values.
- The document schedule's rounding bridge verifies each certificate under its frozen version:
  - `cell_movement_v1` certificates are verified exactly as before;
  - `cumulative_entitlement_v1` cells are recomputed under the new rule;
  - a frozen `previousCertifiedValue` must equal the locked-history cash total, or the schedule is refused;
  - the bridge row for a drift-recovering movement shows the recovered penny explicitly.

Two edge cases are recorded, not adjusted:

1. While historic drift is being recovered, a very small movement can carry a penny of the opposite sign. For example, +0.01% on a cell whose history is 1p over.
2. (Superseded by §15.7.) After a matrix revision, the next movement reconciles to the actual previously certified value, and the difference is disclosed.

### 15.4 Migration 077 (Category B)

`077_matrix_valuation_reconciliation.sql` is additive:

- **`package_matrix_variance_acceptances`.** The table is append-only, enforced by a protective trigger. Its foreign keys are RESTRICT to packages, matrices and cost codes, and CASCADE from clients. It requires a contractual package and the current matrix version, and validates its fields with CHECK constraints.
- **`package_payment_certificates.valuation_rounding_version`.** A `TEXT NOT NULL DEFAULT 'cell_movement_v1'` column with CHECK `IN ('cell_movement_v1', 'cumulative_entitlement_v1')`.

**Lock analysis:**

- `CREATE TABLE` locks only the new table, plus brief SHARE ROW EXCLUSIVE locks on referenced tables for the FKs.
- `ADD COLUMN` with a constant default is metadata-only, with no rewrite.
- The CHECK is added `NOT VALID`, then validated under SHARE UPDATE EXCLUSIVE, which does not block reads or writes.

**Release order.** Migrate before selecting the matching Render commit. The new API writes the column at create and lock, so it requires 077. The previous API ignores the column and the new table, so rollback to `068a935` remains schema-compatible. 077 has not been run on any hosted database. The CHECK was amended during Slice 4 to admit `cumulative_entitlement_v1`; it was never hosted.

### 15.5 Verification

Verification ran on the guarded local test database only.

- **Server PO-001, TEST-002 and rounding suites:** 110 tests, 97 pass, 0 fail, 13 explicit later-slice todos. The files are:
  - `po001RoundingRule` 10 (new);
  - `measuredValuation` 8;
  - `po001MixedValuation` 12 (S12, S13, S15, S19, S20, S21, fencing 120 → 110 → 150 m at £40, % and quantity to zero then recertified, stable identities, rounding cycles, dormancy, 077);
  - `po001ContractPackageIdentity`;
  - `po001AttributionDiagnostic`;
  - `test002CommercialIntegrity`;
  - payment certificate calculations and financials.
- **Client:** `measuredValuationClient` 12, including the rounding mirror, and `paymentCertificateServerMutations` 9, including the reasoned-409 mapping. Wider payments and certificate components: 508 pass, 4 fail. All 4 failures are pre-existing on `bf8938e` (TEST-003 evidence, not repaired):
  - `packageWorkspaceLaunch` "keeps Commercial Events…";
  - `orderMatrixHydration` "empty/import state";
  - `certificateHydration` × 2.
- **Production build:** passed.

**Browser verification.** This used the local API on the test database, with the local harness limitations in §15.6. Fencing package (single code 5545):

- history and current visuals;
- movement display;
- bulk-reduction notice;
- neutral Set to 100% and the status chip;
- plot correction with reason and audit entry;
- pond quantity correction (−£400);
- acoustic % increase;
- over-measure refusal;
- persistence after reload;
- the locked items view read-only;
- single-code setup without code selectors, reconciled;
- **rounding:** with C2 locked at −50% under `cumulative_entitlement_v1`, recertifying P1 Gates in the browser showed +£252.29 (v1: +£252.30). The client draft equalled the server values, and "following approval" equalled the original £7,554.59.

Groundworks package (codes 5510, 5520, 5110, 5120):

- per-code reconciliation showed 5110 and 5120 reconciled and 5510 +£5,000 / 5520 −£5,000, with the "totals agree but individual codes do not" warning;
- the Accept button stays disabled until a reason is entered;
- after accepting 5510 with a reason, submission of a certificate moving 5510 and 5520 was refused, naming 5520 only;
- after accepting 5520, the certificate submitted.

Legacy single-code package (dormant):

- the plain plot × stage matrix with no mixed setup or reconciliation panel;
- history visuals;
- Plot 2 Footings 50% → 100% gave +£1,000, retention £50, net £950, persisted after reload.

**Defect found and fixed during browser verification.** A reasoned 409 (unaccepted variance) was shown as "Payment certificate was changed elsewhere". The route now returns the `reason`, and the client shows the server's explanation for reasoned refusals. Version conflicts are unchanged.

### 15.6 Limitations, deferred work and harness

- **Local harness only, not product functionality, never committed:**
  - a Clerk stub alias;
  - a local-only shim that lets the client open a contractual package by its PO numbers.

  The second exists because the client package-grouping gap is the documented Slice 7 client-parity requirement, and it remains a **mandatory pre-activation requirement**.
- **Excel matrix import covers plots only.** Items, stage ids and stage codes are preserved across re-import and edited in the setup panel.
- **Not started:**
  - Slice 5: per-code certificate attribution schedules (S9), now implemented in §16;
  - Slice 6: variation grouping (migration 078);
  - Slice 7: activation, client CVR parity and package grouping;
  - CE-003 recovery discovery;
  - contractual notice Slice 4.
- **Unchanged:** both notice dispatch suspensions remain enabled, and Wave C3 remains paused.
- Pre-existing TEST-003 baseline failures are recorded, not repaired.

### 15.7 Codex P1 corrections: commercial integrity (2 December 2026; uncommitted; awaiting Codex review)

Codex returned STOP on the original Slice 4 implementation with three P1 findings. The corrections are bounded to those three findings, their tests and this record. Areas Codex accepted are not reopened: 077 as a Category B migration preceding the API, mixed valuation on frozen cells, variance acceptance separate from authority, ordinary cumulative rounding and the Slice 2 scenarios, and no new Payment Authority workflow. **Migration implications: none.** There is no schema change, and 077 is unchanged.

**P1-1: changed valuation basis.**

- **Root cause.** Where a nonzero value had been certified at a different contract value (or rate), `previousCertifiedValue` returned null. The movement then fell back to the previous entitlement *at the revised basis*, so the actual certified money was silently replaced by a theoretical figure.
- **Codex reproduction.** £1,000.01 was certified at 50% (£500.01). The basis was revised to £1,200 and assessed at 100%. The movement was £600, the actual cumulative £1,100.01 against a displayed £1,200, an undisclosed £99.99, and the result was accepted.
- **Product Owner decision.** The actual previously certified value is an immutable financial fact and is never replaced.
- **Correction.**
  - Movement = round(current cumulative entitlement) − the corroborated actual previously certified value, whatever the basis history.
  - Where the basis changed after money was certified, the cell carries a `valuationBasisChange` disclosure: `basis`, `previousBasisValue`, `previousBasisCertificateNumber`, `currentBasisValue`, `actualPreviousCertifiedValue`, `previousEntitlementAtCurrentBasis`, `basisAdjustment` and `includedThisCertificate`.
  - The disclosure is frozen with the cell and shown in the grid and the items table. It is verified by the document schedule, which refuses a missing or inconsistent disclosure. The PDF presents previous = actual certified, movement and basis wording.
  - A basis increase confers no authority. Cumulative certified ordered work per code (using actual values) stays within the code's formal order-line scope (contract packages). On legacy packages, any excess over Slice 2 PO source authority is an exception.
  - Nothing is automatically adjusted, varied or authorised, and locked history is not rewritten.
- **Corrected outcome.** £1,200.00 − £500.01 = **£699.99**, with £99.99 disclosed. An unmoved revised identity certifies £0 and shows the pending £99.99.
- **Redistribution versus additional liability.** A basis change on one identity is not netted against others. Additional liability beyond the order scope still goes through the Variation Account.

**P1-2: prior monetary evidence corroborated before use.**

- **Root cause.** Frozen cell values were summed without corroboration. A frozen gross of £500 with a £900 cell (50% of £1,000) moving to 60% gave an accepted −£300.
- **Correction.** `priorCertifiedEvidence` (server; mirrored on the client) reuses the Slice 2 corroboration helpers (`cellIdentity`, `evidenceFingerprint`, `lockedMatrixGross`, `reconciledCells`). It checks each locked certificate in certificate-number order:
  - **Duplicates.** Identical duplicates count once. Conflicting duplicates and unnumbered records are contradictory.
  - **Record agreement.** Frozen totals must agree with the locked record (`matrixGross`, `grossValue`).
  - **Reconciliation.** Unique frozen cell identities must reconcile exactly to the frozen *ordered-work* gross, not a total gross including variations or recoveries.
  - **Cell checks.** The cell must use the same valuation method, a well-formed value and a recorded basis.
  - **Engine replay.** Each frozen value must be reproduced to the penny by the engine under that certificate's own rounding version, from its frozen progress and basis and the earlier certified values. `cell_movement_v1` history replays per movement, so legitimate legacy rounding (504.59, −252.29, +252.30) is trusted and recovered, not called contradictory.
- **Outcomes.**
  - *Trusted* evidence gives the actual value.
  - *Unavailable* evidence (progress without a frozen value, or a missing basis) and *contradictory* evidence block movement for that identity only. The QS sees an explanation naming the certificate and the reason.
  - Unmoved untrusted identities carry a `priorEvidenceIssue` notice and certify nothing.
  - On a certificate whose evidence does not reconcile, only identities that moved or hold value there are contained. Idle identities remain usable.
  - Nothing is repaired and no new adjustment is created.
  - Submission and approval re-value through the same path, so neither can bypass the block. The PDF verifier is an additional check, not a substitute.

**P1-3: certified identities cannot be reassigned to another cost code.**

- **Root cause.** `protectCertifiedHistory` protected removal, quantity, rate and unit, but not cost-code attribution.
- **Correction.**
  - `certifiedIdentityPositions` records each certified identity's frozen code, including identities corrected to zero. Matrix save compares the canonical attributed code (cost-code id where both sides have one, otherwise the normalised key) of every certified identity, explicit or inherited, against its certified code.
  - This covers every save path, since all of them pass through the repository's `upsertMatrixForPackage`: matrix editing, direct API, Excel re-import, measured items, stage and item replacement, and inherited stage-code changes.
  - At valuation time, an identity whose current attribution differs keeps its certified code and is disclosed. If it moves, it is blocked: "this work was certified against cost code X and cannot be attributed to Y. Certified work cannot be reallocated between cost codes".
  - Renaming, reordering and label-form references are allowed. Uncertified identities can be reassigned freely.
  - There is no governed reallocation mechanism in this slice.

**Independent expected versus actual (all pass).**

| Case | Expected (worked) | Actual |
| --- | --- | --- |
| Codex P1-1 reproduction | £1,200.00 − £500.01 = £699.99; adjustment 600.00 − 500.01 = £99.99 | £699.99; disclosure £99.99; DB: retention 5% £35.00, net £664.99; authority prior £500.01, positive £699.99, excess £0 |
| Reduced basis £1,000.01 → £800, +10% | 60% × £800 = £480 − £500.01 = −£20.01; adjustment −£100.01 | −£20.01; −£100.01 |
| Rate £40 → £45, 10 m certified, +20 m | 30 × £45 − £400 = £950; adjustment 10 × 45 − 400 = £50 | £950; £50 (client) |
| Per-code bound | Actual cumulative £2,200 > £2,000.01 scope | Blocked |
| Route test 21 (legacy, £10,000 → £15,000 after 40%) | £15,000 − £4,000 = £11,000; adjustment £2,000 | £11,000; £2,000. The former expectation of £9,000 encoded the rejected £2,000 non-disclosure and was corrected |
| Codex P1-2 £500 / £900 reproduction | No −£300; contradictory | Blocked: "do not reconcile to its frozen ordered-work gross of £500.00" |
| Consistent £900 forgery | 50% × £1,000 = £500.00 expected | Blocked "(£500.00 expected)" |
| Mixed valid and invalid history | P1 60% × £1,000 − £500 = £100; P2 contained | P1 £100; P2 blocked when moved, notice when not; in the DB, save and submit are blocked for P2 while P2-free work certifies £100 |
| Approval bypass | Refused; status stays submitted | Refused; submitted |
| Legacy v1 rounding 504.59, −252.29, +252.30, then −50% | Trusted £504.60; £252.30 − £504.60 = −£252.30 | −£252.30 |
| Codex P1-3 reproduction 5510 → 5520 | Rejected | Rejected (matrix save, direct API and re-import) |
| Inherited fencing stage code 5545 → other | Rejected | Rejected |
| Retained acceptance | £504.59 cycles; S21 £50,000.01; fencing −£400 / +£1,600; Slice 2 restoration and unsupported-credit safeguards; per-code variance acceptance | All unchanged and passing |

**Targeted tests (guarded local test database, run sequentially, no concurrent database use).**

- **Server, 18 targeted files:** 240 tests, 232 pass, 8 fail. The eight failures are the 7 valuation-schedule mock failures ("Unexpected query: SELECT id,name FROM clients") and route test 27 (timetable reason). Both sets were failing before these corrections. They have not all been independently established as `bf8938e` baseline failures.
  - New `po001CommercialIntegrity` (14 pure tests).
  - Seven database-backed "Codex P1-…" tests in `po001MixedValuation`.
  - Route test 21 expectation corrected as above.
  - The full server suite was not rerun.
- **Client:** new `priorValuationEvidence.test.js` (8 parity tests), and `measuredValuationClient` histories made production-shaped (frozen totals, record gross, rounding version). These four valuation files give 35/35 pass.
  - Wider `src/payments` and `src/components`: 1,155 pass, 7 fail.
  - The 7 failures are in `PaymentApprovalRun` (2), `certificateHydration` (2), `orderMatrixHydration`, `workflowNavigationSmoke` and `packageWorkspaceLaunch`. They are live-API mock gaps and text or source assertions unrelated to the corrected modules. Four of them were recorded in §15.5 as failing on `bf8938e`. The other three have **not** been independently established as baseline failures, and were not repaired (TEST-003).
- **Production build:** passed.
- **Browser verification** of the new notices was not repeated in this correction pass.

**Material limitations.**

- Movement is blocked for any identity whose locked history is uncorroborated or contradictory, including hosted legacy history with progress but no frozen values. A guarded read-only hosted certificate-history inventory is **MANDATORY** before deployment of the new rounding methodology (§15.8).
- Where a locked certificate's frozen cells do not reconcile to its ordered-work gross, every identity that moved or holds value on it is contained. There is no partial trust.
- Basis increases confer no authority. They rely on the existing per-code order scope (contract packages) or Slice 2 PO source authority (legacy). Neither creates new Payment Authority.
- There is no governed cost-code reallocation. Correcting a mis-coded certified identity requires a future governed mechanism.
- The client mirror reproduces the server rules for previews. The server remains authoritative.

**Mandatory pre-activation safeguards (retained, unchanged).**

1. Client package identity and financial parity (Slice 7).
2. Complete multi-code certificate attribution (Slice 5).
3. Governed recovery attribution on multi-code contract packages (§14.3; cross-referenced to CE-003).
4. Capability-aware rollback (§9 final decision 2).

**Unchanged.** Activation is off. Both notice dispatch suspensions remain enabled. Wave C3 remains paused. Slices 5–7, migration 078, CE-003 recovery discovery and contractual notice Slice 4 are not started. Nothing has been committed, pushed, deployed or migrated, and no email was sent.

### 15.8 Slice 4 independent acceptance (Codex final GO, 2 December 2026)

Codex issued final GO for committing Slice 4. All three P1 findings are independently resolved:

- A changed valuation basis uses the actual previous certification, with explicit basis-change disclosure.
- Contradictory prior monetary evidence is rejected before financial adoption.
- Certified canonical cost-code attribution is protected, including inherited attribution and work later corrected to zero.

**Independent acceptance evidence.**

- Server: 63/63 tests passed.
- Focused client: 32/32 tests passed.
- Five wider client suites: 57 passed and 5 failed, identically on the working tree and on clean `bf8938e`. The two `PaymentApprovalRun` failures reported in §15.7 did not reproduce on either version; their original cause remains unverified.
- Diff check passed.
- Migration 077 remains Category B. No additional schema requirement arose from the P1 corrections.
- Revised legacy route test 21 is independently accepted: £15,000 entitlement less £4,000 actually certified = £11,000 current movement, including the disclosed £2,000 basis adjustment.

**Release requirements added by this acceptance (both outstanding).**

1. **Mandatory hosted certificate-history inventory.** Before deployment of the new rounding methodology (`cumulative_entitlement_v1`), a guarded read-only inventory of hosted locked certificate history must identify:
   - potentially affected legacy histories;
   - missing or contradictory monetary evidence;
   - the affected package and certificate identities.

   It has not been run. It requires separate approval for guarded read-only hosted access.
2. **Browser acceptance of the valuation-basis disclosure notices.** Actual browser acceptance of the new disclosure and prior-evidence notices remains an outstanding release requirement.

**Commit.** The Product Owner authorised commit and push of the complete Slice 4 implementation, migration 077, tests and documentation. This was done from the `buildlite-V1-1` main checkout on 2 December 2026. It is not deployed, and 076 and 077 have not been run on any hosted database. Activation remains off.

## 16. Slice 5 implementation record: multi-cost-code certificate attribution (2 December 2026; Codex P1 corrections §16.7; final reporting-identity correction §16.7.5; Codex final GO and commit §16.8)

Slice 5 starts from the committed Slice 4 baseline `4e890f4`. The deployed application remains `068a935`, and the migration frontier is 075 hosted and 077 in the repository. Slice 5 is left uncommitted in the main checkout for independent review. Nothing has been committed, pushed, deployed or migrated on any hosted system. No email was sent, and activation is off.

### 16.1 What Slice 5 delivers

One contractual package keeps **one** cumulative payment certificate. Its movements are attributed to canonical cost codes as two separate schedules, gross certification and signed recovery deductions (§10 B1). Each schedule reconciles exactly, in integer pence, to the certificate's own authoritative total. The CVR's certified position per code is their combination. Retention, VAT and net payment stay package-level and are never allocated, and there are no per-code certificates.

- **Reuse, no parallel ledger.** Each schedule is built from the existing frozen valuation cells, the certificate commercial lines and the existing certificate financials, through the Slice 1 identity engine (`resolveFactIdentity` in frozen mode, `buildMasterIndex`, `toPence`). The new module is `server/services/certificateCostCodeSchedule.js`, schedule version `certificate_attribution_v1`.
- **Per-code lines.** Each line shows:
  - previous certified;
  - current signed movement;
  - following cumulative;
  - the component basis (ordered work, Variation Orders, Commercial Events, Variation Account, payment-discovered, recoveries).
- **Source-level facts.** Every attributed amount is a fact that keeps three identities distinct:
  - the permanent source identity (cell id, VO line id, CE id, item id);
  - the canonical Cost Code Master identity (`costCodeId`);
  - the reporting key and frozen code snapshot.

  Facts are frozen with the schedule so consumers can re-verify it.
- **Governed sources only.** Codes come from four sources:
  - frozen order-line codes on cells (Slice 4);
  - Issued VO line authority (`costCodeId`, migration 062);
  - a Commercial Event whose cost code was recorded deliberately;
  - the single order code of a single-code package.

  The rules exclude everything else:
  - Package display codes are never authoritative on a multi-code package.
  - Nothing is inferred from descriptions, supplier names or coincidental amounts.
  - Zero-value facts carry no money and are omitted.
- **Commercial Event code selection.** Superseded by the Codex P1-1 correction (§16.7.1). A single server-owned `costCodeSelection` record, validated against the tenant's Cost Code Master, is now the only explicit provenance. Events with no selection record are not trusted on multi-code packages. Commercial Events remain optional, and CE-003 is not started.
- **Containment.** Any fact that is unestablished, missing, unknown, cross-tenant, ambiguous or conflicting is reported as an issue with its reference, reason and amount. It is never allocated. Submission and lock of a contractual package's certificate are refused with 409 `certificate-attribution-incomplete`, naming each source, until the source records a governed code. A zero package-level difference cannot hide a code-level offset.
- **Frozen atomically at lock.** The reconciled schedule is written into the certificate's existing immutable valuation snapshot (`payload.valuationSnapshot.costCodeAttribution`) in the same transaction as approval and lock. It is built by the same `prepareApprovalInputs` that revalidates the certificate at lock. There is no migration.
- **History.** Previous and cumulative positions come only from verified frozen schedules of earlier Locked certificates. If any earlier certificate lacks one (pre-Slice 5 history), previous and cumulative are recorded as unavailable (`history.complete = false`). Current amounts remain complete. Locked certificates are never rewritten.
- **Verification before adoption.** `verifyFrozenCertificateSchedule` checks:
  - the version;
  - that the facts are well-formed;
  - that each schedule reconciles to the certificate's frozen gross and recovery totals;
  - that ordered-work facts equal the frozen matrix gross;
  - that each code line equals its facts;
  - that combined equals gross plus recovery.

  Unverifiable evidence is presented as unavailable, never as reconciled. The Codex P1-2 correction (§16.7.2) extends verification to corroborate every fact against independently frozen evidence and verified earlier history.
- **Legacy unchanged.** Legacy packages freeze no schedule and keep the established single-code CVR path. A single-code contractual package freezes a one-line schedule and shows no breakdown.

### 16.2 CVR adoption

`buildCertifiedByCostCode` adopts a contractual package's approved certificates per code only from verified frozen schedules (combined gross + recovery). This removes the Slice 3 multi-code blocker exactly where a valid schedule exists:

- A multi-code certificate without a schedule still blocks the close (`contract-multi-code-certificate-attribution-unavailable`).
- A schedule that fails verification blocks the close (`contract-certificate-attribution-not-reconciled`).
- A single-code contractual certificate without a schedule keeps the single-code treatment.

The certified evidence drill-down (`cvrCommercialEvidence`) lists one item per certificate per code from the same adopted amounts, so evidence totals reconcile per code.

Verified by database-backed tests:

- each code receives only its attributable certification;
- corrections and recoveries reduce the correct codes;
- joined orders are certified once per code;
- gross and recovery are not double-counted;
- no residual is allocated.

Site Start Budget, Uncommitted, System Forecast, Commercial Adjustment, Final Forecast and Cost to Complete are unchanged by certification.

### 16.3 Certificate panel and PDF

- **Client.** The new `CertificateCostCodeBreakdown` component shows the gross and recovery tables by code, with previous, this certificate and to date. Where it appears:
  - Locked certificates show the frozen schedule.
  - Reconcile, release and submitted stages show the server's live preview, with each unattributed source named and the blocked state stated.
  - Single-code and legacy certificates show nothing.
  - A schedule that does not match the certificate totals is flagged and not relied upon.
- **PDF.** The certificate valuation schedule partial adds "Gross certified by cost code" and a separate recovery table. They render only for multi-code certificates, from the verified frozen schedule (`presentCertificateCostCodeSchedule`). Unavailable history shows dashes, and unverifiable evidence shows an explicit unavailability statement. The existing valuation schedule and its rounding and basis-change bridges are unchanged.

### 16.4 Persistence

There is no migration, and the frontier stays at 077; 078 was not implemented. The schedule reuses the existing frozen valuation snapshot written at lock. It needs no new table, column, constraint or trigger.

### 16.5 Verification (independent literals in `test/fixtures/test002ExpectedResults.js`)

The new suite `server/test/po001CertificateAttribution.test.js` has 18 tests: 10 pure engine and template tests, and 8 database-backed tests through the real API on the guarded local test database, run sequentially.

| Scenario | Expected (independent) | Actual |
|---|---|---|
| S17 | gross 100,000; recovery −3,000; combined 97,000 (5510 60,000; 5520 37,000); net before VAT 92,000 | equal; a display-fallback recovery is refused with 409 `certificate-attribution-incomplete` |
| S21 | three £16,666.67 cells; gross and 5510 schedule 50,000.01; no penny adjustment | equal; three facts, difference 0 |
| Six-code example | previous 505,000; current 195,000; cumulative 700,000; retention 9,750; net before VAT 185,250; per code as briefed | equal through two locked certificates, PDF payload and CVR close (certified per code = cumulative; evidence reconciled) |
| Corrections | C1 140,000 (5510 90,000; 5110 50,000); C2 62,500 (5510 −2,500; 5110 −5,000; 5520 +70,000); cumulative 202,500 | equal; budgets, forecasts and cost to complete unchanged |
| Joined order | gross 150,000 (5510 50,000; 5520 100,000); commitment 5510 100,000, 5520 150,000 | equal; one membership, one certificate |
| Fencing | 6,804.59 → −400 → +1,600 on 5545; cumulative 8,004.59; no Payment Authority | equal; no breakdown clutter |
| S9 | certificate 1 5510 90,000; 5520 70,000; 5110 50,000 unchanged after cost-code rename/deactivation and matrix label revision | equal; locked row, API and PDF payload unchanged |

Also verified:

- multiple methods and sources in one code;
- zero-net certificates with code offsets;
- missing, unknown, cross-tenant and contradictory attribution;
- inactive historical codes;
- stale, concurrent and replayed approval (frozen exactly once);
- tampered frozen evidence;
- legacy parity.

TEST-002 changes:

- S9 is now executable (Slice 5).
- S12, S17 and S21 notes record the Slice 5 coverage.
- S5–S8, S11 and S26–S29 (Slice 6) and S25 (Slice 7) remain todos and are not reported as passing.
- The Slice 5 examples are separate exports, so the S1–S29 inventory is unchanged.

**Regression (sequential, guarded local test database).**

- The targeted server set ran 483 tests: 463 passed, 8 failed, 12 todo. It covered all `po001*` tests, TEST-002, all `paymentCertificate*` and `commercialEvent*` tests, commercial documents, the CVR close engine, formulas, commercial close and evidence, draft live evidence, expected liability close, period approve snapshot and cost-code attribution.
- The 8 failures are baseline (TEST-003): route test 27 and seven `paymentCertificateValuationSchedule` mock tests ("Unexpected query: SELECT id,name FROM clients"). The same 8 failed identically on a clean `4e890f4` checkout.
- The new suite passed 18/18.
- Client: the new breakdown tests, `PaymentCertificateLockedRecord`, `PaymentCertificateDetail` and the server mapper tests passed 37/37. The Vite production build succeeded.

### 16.6 Dependencies, limitations and remaining pre-activation requirements

- **Slice 6 dependency.** Variation Account items and payment-discovered items carry only the package display code today. On a multi-code package they are refused as unestablished, with an actionable reason. Their governed codes arrive with Slice 6 allocation lines (migration 078). Single-code packages are unaffected.
- **Client CVR parity gap (Slice 7).** The server CVR close adopts the schedules. Client-side CVR draft presentation and package grouping for contractual packages remain the documented Slice 7 parity requirement.
- **Browser verification.** The breakdown panel is verified by jsdom component tests and the PDF partial by render tests. It has not been exercised in a real browser: the client cannot yet open a contractual package without the Slice 7 grouping (§15.6). Browser acceptance is therefore an outstanding release requirement, alongside the Slice 4 disclosure notices.
- **Pre-activation requirements (all outstanding):**
  - client contractual package identity and financial parity (Slice 7);
  - complete certificate cost-code attribution, including Slice 6 Variation Account and payment-discovered codes;
  - governed recovery attribution in hosted data (legacy events lack provenance);
  - capability-aware rollback (S25);
  - the mandatory hosted certificate-history inventory (§15.8);
  - browser acceptance of the disclosure notices and the cost-code breakdown.
- **Unchanged:** both notice dispatch suspensions remain enabled; Wave C3 remains paused; contractual notice Slice 4 and CE-003 are out of scope. TEST-003 baseline failures are recorded, not repaired.

### 16.7 Codex P1 corrections: commercial integrity (2 December 2026; P1-1 and original P1-2 accepted by Codex; final correction §16.7.5)

Codex returned STOP on two P1 findings. Both are corrected within Slice 5, with no migration, no new payment authority and no weakened guard. The accepted areas (S17, the six-code example, S21, fencing, joined orders, authority, rounding, no migration) are not reopened.

#### 16.7.1 P1-1: Commercial Event cost-code provenance could be forged

**Root cause.**

- The Commercial Event mapper spreads the stored payload into the event document.
- Draft update preserved arbitrary client payload keys, including a nested `payload` object.
- `governedEventCode` trusted `costCodeProvenance` from that payload, plus a heuristic that treated "code differs from the package display code" as deliberate.
- Create treated any supplied code as explicit, although the client resends `costCode` on every edit.

**Original reproduction.** A PUT of `{ payload: { costCodeProvenance: 'explicit' } }` to a legacy recovery without provenance made that recovery governed. Its package display code was then attributed on a multi-code package, and submission succeeded.

**Correction (`server/services/commercialEventRepository.js`, `certificateCostCodeSchedule.js`).**

- **One server-owned record.** Provenance now lives only in the top-level stored field `payload.costCodeSelection`: `{ provenance, costCodeId, costCodeKey, selectedBy, selectedAt }`.
- **Client fields stripped everywhere.** `costCodeSelection`, `costCodeProvenance` and `selectCostCode` are removed recursively, at every depth and inside arrays, from client input. This applies on create, draft update, nested payload merges, linked recovery and import. The client cannot write the record by any path.
- **Explicit requires a deliberate, validated selection.** One of the following must be present:
  - an explicit `selectCostCode` instruction;
  - on create or edit, a supplied code whose normalised key differs from the package or existing code;
  - on linked recovery, a supplied `costCode`.

  The code must resolve to exactly one active code in the authenticated tenant's Cost Code Master, and the record stores its canonical `costCodeId`. An invalid or other-tenant code given as an instruction is refused with 400 ("…is not an active cost code in this company's Cost Code Master."). An unresolvable incidental code stays `unverified`.
- **No promotion by edits.** Unrelated edits keep the existing record, or its absence. Resending the inherited code is not a selection. A legacy event without a record stays unconfirmed.
- **Consumer.** `governedEventCode` accepts a Commercial Event on a multi-code package only when all of these hold:
  - the record is `explicit`;
  - it carries a `costCodeId`;
  - the event's current code normalises to the selected key.

  Otherwise the event is contained with "Commercial Event X has no confirmed cost code selection on this multi-code package. Select the cost code this recovery/event belongs to." Single-code packages keep the sole order code.
- **No bypass.** Submit and lock both rebuild attribution from current records through `prepareApprovalInputs`. A selection lost after submission is therefore refused at lock with 409 `certificate-attribution-incomplete`, and nothing is frozen.

**Corrected outcome.** Codex's exact reproduction, top-level forgeries, deeper nested and array forgeries, and merge paths all leave the legacy recovery unconfirmed with nothing stored. It stays unreconciled, and submission returns 409 `certificate-attribution-incomplete`, naming the event with the actionable message above.

#### 16.7.2 P1-2: the verifier did not corroborate independent frozen evidence

**Root cause.** `verifyFrozenCertificateSchedule` checked schedule lines only against the facts embedded in the same schedule. A schedule and its facts altered together could pass. Codex's example swapped 5510 £60,000 and 5520 £40,000 to 40,000 and 60,000: it still balanced to the £100,000 gross and verified.

**Correction: corroboration approach.**

- **Additional evidence frozen atomically.** At lock, `prepareApprovalInputs` writes `attributionSourceEvidence` (version `certificate_attribution_sources_v1`) into the same immutable valuation snapshot and transaction as the schedule. It is captured from the source records, independently of attribution:
  - client and package scope;
  - the package's order codes (`costCodeId`, key, snapshot);
  - for each certified commercial line, its source identity, type, basis, canonical code and source version: Issued VO lines from VO line authority, and Commercial Events only with an explicit selection.

  There is no parallel ledger and no migration.
- **Verification (`corroborateFacts`).** Each fact must agree with frozen evidence that the schedule does not control:
  - *Scope:* the evidence and schedule tenant and package equal the certificate's. The CVR also checks the contract context's tenant.
  - *Identity:* each (schedule, source, id) is unique. Each fact's reporting code normalises to its key. Each key has exactly one canonical `costCodeId`.
  - *Ordered work:* the facts correspond one-to-one with the non-zero frozen valuation cells, matching cell id, signed amount, `costCodeId` and frozen reporting code.
  - *Commercial lines (VO lines, Commercial Events, recoveries):* the facts correspond one-to-one with the frozen certificate commercial lines, matching signed amount and gross-versus-recovery class. They also match the frozen source evidence (id, `costCodeId`, key), or the sole order code on a single-code package.
  - *Variation Account and payment-discovered items:* accepted only with the sole order code. Their gross is corroborated against the frozen `commercialEventGrossThisCertificate` (see limitations).
  - *Unsupported sources* are rejected.
- **History (`verifyHistory`).**
  - Incomplete history must record previous and cumulative as null.
  - Cumulative must equal previous plus current, per line and in total.
  - Previous must equal the sums of earlier Locked certificates' current movements, and those certificates must themselves verify.
  - No code present earlier may be dropped.
  - A schedule that claims complete history over unverifiable priors is rejected.
  - Unavailable history stays unavailable.
- **Consumers.** The CVR (`addContractCertificates`), the certificate API (`costCodeAttributionVerification` on Locked rows) and the PDF (`presentCertificateCostCodeSchedule`) use only verified schedules. A contradicted schedule blocks the CVR close (`contract-certificate-attribution-not-reconciled`). The PDF prints an unavailability statement. The Locked panel shows "Cost-code breakdown unavailable: … No allocation has been inferred." with no tables. Previous and to-date figures show only when the server verified history. Locked certificates are never rewritten.

**Corrected outcome.** The 60k/40k swap is refused because the 5510 fact contradicts the frozen cell evidence. The other tampering cases below are refused the same way.

#### 16.7.3 Verification

The suite `server/test/po001CertificateAttribution.test.js` now has 29 tests, all passing: 14 pure tests with independent literals, and 15 database-backed tests through the real API on the guarded local test database, run sequentially.

- **P1-1 (database, through the API):**
  - Codex's exact reproduction;
  - top-level, nested, array and merge-path forgeries;
  - legacy absent provenance;
  - the package-default record;
  - an inherited display code that is not a selection;
  - unrelated edits that preserve state;
  - a deliberate valid selection carrying the canonical `costCodeId`;
  - invalid and cross-tenant selections refused (a temporary second tenant owns 5599);
  - linked recovery: valid code explicit, invalid code and other-tenant code refused, no code defaulting to the package;
  - lock refusing a selection lost after submission;
  - single-code legacy compatibility.
- **P1-2 (pure, independent literals):**
  - the 60k/40k swap;
  - schedule and facts altered together;
  - offsetting misallocation;
  - correct display code with the wrong canonical id;
  - wrong reporting code;
  - duplicate sources;
  - gross and recovery that balance but misattribute or misclassify;
  - wrong scope;
  - no source evidence;
  - wrong previous and cumulative;
  - invented history over missing priors;
  - signed corrections and zero-net certificates;
  - inactive historical codes;
  - the six-code example verified against its earlier certificate;
  - single-code parity;
  - PDF rejected-evidence presentation.
- **P1-2 (database):** a Locked certificate whose frozen schedule and facts were altered together in the row (to balance but contradict the frozen cells) is blocked in the CVR close and reported `ok: false` by the API. The PDF shows it as unavailable. S9 covers live renaming and deactivation after lock, and the joined-order test covers joined orders.
- **Retained acceptance:** the original Slice 5 tests (S17, S21, six-code, corrections, joined order, fencing 6,804.59 → −400 → +1,600, S9, stale and replayed approval, legacy) pass unchanged in substance. S17 now uses the server-owned selection.
- **Client:** the breakdown tests add rejected and absent verification (unavailable, no tables) and unverified history (dashes). Results are below.

**Regression (sequential, guarded local test database).**

- The targeted server set ran 498 tests: 476 passed, 10 failed, 12 todo. It covered all `po001*` tests, TEST-002, all `paymentCertificate*`, `commercialEvent*` and `cvrCommercial*` tests, commercial documents, the CVR close engine and formulas, draft live evidence, expected liability close, period approve snapshot and cost-code attribution.
- All 10 failures are baseline and fail identically on a clean `4e890f4` checkout. Eight are TEST-003 (route test 27 and seven `paymentCertificateValuationSchedule` mock tests). Two are `cvrCommercialHierarchyAuthority` tests ("Permission required: cvr.submit"; label assertion); this set was added to the targeted run for this correction.
- The new suite passed 29/29.
- Client: `CertificateCostCodeBreakdown`, `PaymentCertificateLockedRecord`, `PaymentCertificateDetail` and the server mapper tests passed 39/39. The Vite production build succeeded.

#### 16.7.4 Persistence, migration and limitations

- **Persistence.** There is no migration, and the frontier stays at 077. `costCodeSelection` lives in the existing Commercial Event `payload` JSONB. `attributionSourceEvidence` lives in the existing certificate valuation snapshot, frozen in the lock transaction.
- **Existing data.** Hosted Commercial Events have no selection record, so on multi-code packages they stay unconfirmed until a QS selects the code. Single-code packages are unaffected. No existing Locked certificate carries a Slice 5 schedule, so none is affected.
- **Limitations.**
  - Variation Account and payment-discovered gross is corroborated in aggregate against the frozen commercial gross, not per item. Such items are accepted only on single-code packages until Slice 6 allocation lines exist.
  - The CVR tenant check relies on the contract context's `clientId`.
  - Browser acceptance of the Slice 4 disclosures and the Slice 5 breakdown remains outstanding.
- **Retained pre-activation safeguards (all outstanding):**
  - client contractual package identity and financial parity (Slice 7);
  - complete certificate cost-code attribution;
  - governed recovery attribution in hosted data;
  - Slice 6 Variation Account and payment-discovered attribution;
  - capability-aware rollback (S25);
  - the mandatory guarded read-only hosted certificate-history inventory (not started);
  - actual browser acceptance of the Slice 4 disclosure notices and the Slice 5 breakdown.
- **Unchanged:**
  - Activation is off, and both notice dispatch suspensions remain enabled.
  - Wave C3 remains paused.
  - Contractual notice Slice 4, CE-003 discovery, Slice 6, migration 078 and Slice 7 were not started.
  - TEST-003 baseline failures are recorded, not repaired.

#### 16.7.5 Final P1-2 correction: reporting-row identity (2 December 2026; accepted by Codex final GO, §16.8)

Codex accepted P1-1 and the original P1-2 corrections, then returned STOP on one remaining reporting-identity defect.

**Root cause.** `verifyScheduleInternals` matched reporting rows to facts by `costCodeKey` and amount only. A row's `costCode` (display code) and `costCodeId` (canonical identity) were never compared with the corroborated facts. Previous-position labels were also taken from the persisted rows of earlier certificates.

**Original reproduction (Codex, isolated local fixture).**

- Frozen cells and facts stayed 5510 £60,000 and 5520 £40,000.
- Only the 5510 gross row's display code and canonical ID were changed to 5520.
- The API returned `ok: true, historyVerified: true`.
- The PDF showed 5520 £60,000 and 5520 £40,000.
- The CVR raised no blocker.

This was deliberate corruption of a fixture, not a client write path.

**Correction (`server/services/certificateCostCodeSchedule.js`; no schema or persistence change).**

- **Identities derived from frozen evidence.** Verification derives, per key, the set of (canonical `costCodeId`, frozen reporting `costCode`) pairs carried by the corroborated frozen facts. Those facts are already checked against frozen cells and frozen source evidence. Labels for rows with only historical movement now come from earlier certificates' verified facts, not their persisted rows.
- **Every reporting row is checked.** `verifyReportingIdentities` covers gross, recovery and combined rows. Each row's pair must equal a pair carried by:
  - this certificate's verified facts for that key; or
  - for a row with only historical movement, the verified facts of the earlier Locked certificates.

  A contradiction rejects the whole schedule: "the {kind} reporting row for cost code X contradicts the canonical identity or frozen reporting code of its verified source facts". A row with no corroborating fact is rejected when history is verified.
- **History-only rows when history is unverified.** If earlier certificates are not supplied, a row with no current movement cannot be corroborated. It carries no presentable amount and is withheld (`unverifiedKeys`). The PDF omits it, and the client shows such rows only when the server verified history.
- **No live labels.** Live Cost Code Master labels are never consulted. A valid frozen identity survives live renaming or deactivation.
- **CVR.** The CVR keeps adopting numeric keys only. A schedule that fails identity verification is not adopted, and the close is blocked (`contract-certificate-attribution-not-reconciled`).

**Corrected outcome.** Codex's exact challenge now returns `ok: false` from the API with the contradiction reason. The PDF states "Cost-code breakdown unavailable … No allocation has been inferred." with no rows. The CVR close is blocked, and restoring the frozen evidence verifies again.

**Targeted tests.**

- **Pure test (independent literals):**
  - Codex's challenge;
  - correct amount and key with a wrong canonical ID;
  - a wrong reporting code (another code's label, or a label never frozen);
  - both changed together;
  - a null ID.

  These run across gross, recovery and combined rows. They also cover:
  - historical-only rows contradicting earlier facts, in gross, recovery and combined;
  - historical-only rows withheld when history is unverified;
  - an orphan row;
  - a valid certificate 2 built from a cell frozen after a label revision, whose historical 5520 row keeps certificate 1's frozen identity (previous 40,000, current 0, cumulative 40,000).
- **Database-backed test through the API:**
  - Certificate 1 is 5510 £60,000 and 5520 £40,000.
  - 5520 is then renamed and deactivated live.
  - Certificate 2 moves 5510 by £20,000 only.
  - Both certificates verify, with the frozen 5520 identity preserved. The PDF shows 5510 60,000 / 20,000 / 80,000 and 5520 40,000 / 0 / 40,000, and the CVR certifies 5510 80,000 and 5520 40,000.
  - Six row-identity challenges are then applied in the row and each restored afterwards: Codex's exact challenge; ID only; code only; a combined row; a historical-only gross row; a historical-only combined row. Each gives API `ok: false`, PDF unavailable, a CVR `contract-certificate-attribution-not-reconciled` blocker and a close that is not ready.
- **Client:** a historical-only row is shown only when the server verified history.

**Results (sequential, guarded local test database).**

- Attribution suite: 31/31 passed (15 pure, 16 database-backed).
- Targeted set: 161 tests, 149 passed, 0 failed, 12 explicit TEST-002 todos. It covered `po001*`, TEST-002, the CVR close engine, CVR commercial close and evidence, and commercial documents.
- Client: breakdown, Locked record, certificate detail and server mapper tests passed 40/40.

Existing financial results and accepted safeguards are unchanged, there is no migration, and all retained pre-activation and release requirements in §16.7.4 stand.

### 16.8 Slice 5 independent acceptance (Codex final GO, 2 December 2026)

Codex issued final GO for committing Slice 5. Both original P1 findings and the subsequent reporting-identity defect are resolved:

- Commercial Event cost-code provenance forgery is blocked.
- Frozen attribution is corroborated against independent frozen source evidence.
- Each reporting row's canonical identity and frozen reporting code are verified.
- Gross, recovery and combined schedules remain separately governed.
- Rows with only previous movement use verified historical facts.
- Unavailable historical attribution is withheld, never represented as zero.
- Valid frozen identities survive live renaming and deactivation.

The final reporting-identity challenge gives an API verification of `ok: false`, an explicitly unavailable PDF breakdown, the CVR blocker `contract-certificate-attribution-not-reconciled`, and a blocked authoritative CVR close.

**Independent tests.**

- Attribution suite: 31/31.
- Additional original-reproduction test: 1/1.
- Focused client tests: 12/12.
- Diff check passed.
- No material regression was identified, and no additional migration is required.

**Commit.** Slice 5 (implementation, tests and documentation) is committed and pushed from `buildlite-V1-1` on 2 December 2026, with no migration; the frontier is 077 in the repository and 075 on hosted. It is not deployed, activation is off, and both notice dispatch suspensions remain enabled. Wave C3 remains paused, and contractual notice Slice 4 and CE-003 discovery are out of scope.

**Next development assignment (not commenced):** PO-001 Slice 6, multi-cost-code variation grouping and governed Variation Account and payment-discovered attribution, including planned migration 078. It starts only on its separate implementation prompt.

- **Outstanding release and pre-activation requirements (all retained):**
  - client contractual package identity and financial parity (Slice 7);
  - complete governed Variation Account and payment-discovered attribution (Slice 6, migration 078);
  - governed recovery attribution in hosted data;
  - capability-aware rollback (S25);
  - a MANDATORY guarded read-only hosted certificate-history inventory before deploying the new rounding methodology (not started);
  - actual browser acceptance of the Slice 4 valuation-basis disclosures;
  - actual browser acceptance of the Slice 5 certificate breakdown;
  - the remaining TEST-002 acceptance scenarios;
  - full end-to-end independent hosted UAT.

CE-003 (proactive responsibility and contra-charge recovery) remains an outstanding commercial launch requirement. Its focused discovery review is scheduled after PO-001.
