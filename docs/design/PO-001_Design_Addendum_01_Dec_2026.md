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

## 17. Slice 6 implementation record: multi-cost-code variation grouping and governed VA / payment-discovered attribution (3 December 2026; Codex final GO; committed and pushed on buildlite-V1-1 (§17.14); not deployed)

Implemented from baseline `6fa9cb8` (Slice 5). Accepted by Codex final GO, then committed and pushed on 3 December 2026 (§17.14). It is not deployed, no hosted system was accessed, migration 078 has run only on the guarded local `buildlite_test` database, and activation remains off.

### 17.1 What Slice 6 delivers

- **One contractor variation, entered once.** A *variation group* (`CV-0001`, …, per package) carries one contractor reference and description. It appears as one package-level Variation Account entry and expands to its lines.
- **Permanent allocation lines.** Each line is an ordinary Variation Account item (`VA-xxxx`) with an explicit canonical `cost_code_id`, its group and its line number. All three are immutable once set (database trigger). A line is never re-attributed; a grouped line is never a disposable draft.
- **The group is presentation only.** Every amount the group shows is the sum of its lines' own facts. It adds no exposure, authority or certification. CVR, certificates and authority continue to read the lines.
- **Distinct facts kept distinct.** These are kept apart:
  - the contractor claim (append-only claims per group);
  - the QS anticipated liability (each line's QS forecast; blank = pending, never zero);
  - the certificate assessment (the existing per-line VA certificate assessment);
  - formal commitment (VO lines);
  - previous and current certification;
  - the remaining forecast.

  A claim-only save records the claim and manufactures no allocation or assessment. Zero and rejection semantics are unchanged: a zero assessment still needs an explicit decision. CEs and VOs remain optional.
- **Claim allocation.** A claim is allocated across lines by one of four bases:
  - contractor breakdown;
  - QS allocation (reason required);
  - pro-rata proposal accepted;
  - pro-rata proposal amended (reason required).

  Allocation sets are append-only revisions. A deferred database constraint guarantees each set has at least one line and sums exactly to its claim. Each allocated line receives a contractor position (`manual_reconciliation`, source `variation-group-claim-allocation:<id>`); the QS forecast is untouched.
- **Pro-rata proposals** (`largest_remainder_pence_v1`):
  - weights are the approved QS forecasts, shown with the proposal;
  - integer pence, largest remainder, ties by line order;
  - credit claims are distributed on their magnitude.

  The server recomputes the proposal and compares its fingerprint, so a stale proposal is refused (`pro-rata-stale`). "Accepted" must equal the proposal exactly. The weights and line versions are frozen in the set's provenance, and a later forecast change never alters an accepted allocation. Zero, signed or unknown bases give no proposal; the QS allocates manually instead.
- **Allowed codes.** Active tenant canonical codes that are part of the development, through one of three bases:
  - on the package order;
  - in the development budget;
  - in the development's CVR cost-code membership (zero budget allowed).

  A code outside the development is refused with an actionable governed-onboarding message (`cost-code-onboarding-required`). The package display code is never substituted.
- **Single governed items.** On a contractual package, "Add Variation" and CE-sourced items carry an explicit canonical code. A single-code contract package defaults to its sole order code; a multi-code package requires a selection. Legacy packages are unchanged and refuse a code selection.
- **Payment-discovered.** A PD item on a contractual package takes a governed code inside the certificate workflow, fixed at creation (trigger). The certificate workflow's own new-variation path does the same.
- **Atomic save** (`POST /api/variation-account/groups/save`). One transaction does all of the following:
  - package lock;
  - tenant and package isolation;
  - actor attribution;
  - optimistic version (`stale-group`);
  - creation or amendment, with the "add cost code" source item kept as line 1 unchanged;
  - lines, claim, allocation and optional certificate assessments (through the existing `saveAssessmentInTransaction` and certificate integrity validation);
  - an idempotency receipt.

  An identical replay returns the recorded result once. A different payload under the same request is refused (`request-conflict`). Any failure rolls everything back, leaving no orphan groups, lines, claims, allocations, receipts or consumed references.
- **Certificates.** Item-level source evidence (`certificate_attribution_sources_v2`) freezes each VA assessment's and PD item's governed code and amount. v1 evidence on earlier certificates remains verifiable. Verification corroborates each VA/PD fact one-to-one against its frozen item source (code and pence). Without item evidence only a single-code package's sole order code is governed. The Slice 5 multi-code blocker is therefore removed **only** where governed item evidence exists; an ungoverned item stays blocked with an actionable message. Gross and recovery remain separate schedules, with no parallel ledger.
- **CVR.** Governed items on contractual packages are attributed to their own code; the `cost_code_mapping_ambiguous` exception applies only to ungoverned items. Issued VO facts now carry their lines (`id`, canonical code, value). Contract-mode commitment is therefore attributed per VO line rather than left unattributed, which closes a latent Slice 5 gap for contractual packages. Legacy mode is unchanged.
- **Authority.** No new Payment Authority semantics. Groups, claims and allocation acceptance confer no authority. Formal VO authority, exceptional PA, Additional/Replaces, partial formalisation, credit retirement and signed cumulative assessments operate per line exactly as before. A VO line on another code can never formalise a line.
- **QS UI.** A "Multi-code variations" panel in the package Variation Account, in the existing visual language, with:
  - the variation entered once, with its cost-code lines (governed picker grouped "On this order" / "Other company cost codes (development onboarding required)");
  - claim, allocation and certification shown together;
  - expandable lines;
  - a pro-rata proposal with weights, requiring explicit acceptance or an amendment reason;
  - a live unallocated figure, with Save disabled until reconciled;
  - a stable request identity across an uncertain retry.

  "Add Variation" gains the governed code picker on contractual packages. No light-theme work was started.

### 17.2 Migration 078 (Category B, additive)

Classified Category B under Operations Manual §8 after inspecting the 033/043 constraints and triggers.

- **New tables:**
  - `package_variation_group_sequences`;
  - `package_variation_groups` (identity permanent, no delete);
  - append-only `package_variation_group_claims`, `…_claim_allocation_sets` and `…_claim_allocations`;
  - `package_variation_group_requests` (idempotency receipts).
- **Nullable columns:**
  - `package_variation_account_items.variation_group_id`, `variation_group_line` and `cost_code_id`, with a CHECK added NOT VALID then validated, and a partial unique index;
  - `package_payment_discovered_items.cost_code_id`.
- **Redefined:** `protect_variation_account_identity()` and `protect_payment_discovered_locked_fact()`. All prior checks are retained verbatim; the new columns may only go NULL→value. Tenant/package guards prevent another tenant's code or another package's group being referenced.
- **VA immutability triggers are not weakened.**
- **No destructive conversion.** Existing rows are untouched.
- **Old-API compatibility.** The old API ignores the new nullable columns, so the migration precedes the API.
- **Release order and status:** release order and locks are in `server/migrations/README.md`. No hosted migration is authorised.
- **Defect found and fixed in local testing:** the deferred reconciliation trigger first used one `CASE` naming both `NEW.id` and `NEW.allocation_set_id`. PL/pgSQL resolves every field in the expression, so inserts into the sets table failed. It is now split with `IF`. The local test database was reset and re-applied, and an idempotent re-run was checked.

### 17.3 Verification

DB-backed suites ran sequentially (`--test-concurrency=1`) on the guarded local `buildlite_test` database only. Fixtures are production-shaped:
- a seven-code £2,000,000 groundworks package created through PO approval with label-form order-line codes;
- complete payment terms;
- the TEST-002 budget per code.

Expected values are the independent TEST-002 literals.

- `po001VariationGrouping.test.js`: **11/11 passed.**
  - **S5/S8:** EFC 5510 £462,000 and 5520 £358,500. The package code is never assumed; another tenant's code is refused.
  - **S6/S8:** 5590 needs governed onboarding. EFC £25,000 stays £25,000 after certifying £10,000 under exceptional PA. Totals £2,030,000 → £2,075,500, with movement 12,000 / 8,500 / 25,000. The locked certificate's v2 item evidence attributes 5590 and verifies.
  - **S7:** partial then full formalisation by VO moves commitment by code with exposure to zero. A cross-code VO line is refused.
  - **S11:** 6,500 + 12,000 = 18,500, assessment 6,500 + 9,000 = 15,500, EFC by code. A two-line VO gives commitment 456,500 / 162,000 with exposure 0.
  - **S26:** see §17.4.
  - **S27:** pro-rata 3,333.34 / 3,333.33 / 3,333.33.
    - An "accepted" allocation that differs from the proposal is refused.
    - Provenance is frozen, and a later forecast change leaves the accepted allocation unchanged.
    - A stale fingerprint is refused, and an amendment becomes revision 2.
    - Zero or signed bases give no proposal.
  - **S28:** a claim-only save creates 0 allocations and 0 assessments. Pending forecasts are not shown as zero; manual allocation is required; zero needs an explicit decision.
  - **S29:** CV-0027, VA-0031 by VO (VO authority 6,500) and VA-0032 by exceptional PA 9,000 then credit −2,000. Effective PA on VA-0032 is **7,000**, and the retirement affects only VA-0032.
  - **Boundaries:**
    - legacy parity, and legacy grouping refused;
    - cross-tenant, cross-package and foreign-line requests refused;
    - missing request identity refused;
    - duplicate code refused;
    - direct-write bypass refused by triggers.
  - **"Add cost code":** the existing item becomes line 1 unchanged, and a source-code mismatch or stale source is refused.
  - **PD and certificate:**
    - governed PD code, immutable;
    - gross by code 5510 £6,500 / 5530 £9,000 / 5571 £800, reconciled;
    - frozen item evidence verified;
    - recoding, revaluing or forging item evidence is refused;
    - the CVR certified figure by code matches;
    - an ungoverned item stays blocked.
- `po001VariationProRata.test.js` (pure): **8/8 passed.**
- Client (vitest, run in the main checkout): `PackageVariationGroups` 9, `PackageVariationsWorkspace`, `PackageVariationAccount` and `DevelopmentVariationAccountRegister`: **43/43 passed.**
- Targeted regression: targeted sequential regression (32 files: VA, PA, CVR close and exposure, certificate VO lines, all PO-001 suites, TEST-002) 437 tests, 434 passed, 0 failed, 3 later-slice todos; Slice 6 grouping suite 11/11, pro-rata 8/8; client 43/43 for the grouping panel and VA workspace (4 further client failures in two untouched suites reproduce identically on the baseline code and are pre-existing TEST-003)
- **TEST-002:** S5–S8, S11 and S26–S29 are marked executable (suite `po001VariationGrouping.test.js`; S27 also `po001VariationProRata.test.js`). S25 remains Slice 7.

### 17.4 Atomicity, concurrency and replay (S26)

- **Rollback:** each of the following saves nothing at all (counts of groups, items, claims, allocations, assessments, receipts and the VA sequence are unchanged):
  - a second line on an un-onboarded code;
  - an allocation 1p short;
  - an assessment exceeding a line's forecast in the final step, after the first line's assessment succeeded.
- **Database guarantees** independent of the service:
  - an unbalanced allocation set cannot commit;
  - claims are append-only;
  - `cost_code_id` and group membership cannot change or be cleared;
  - groups cannot be deleted.
- **Concurrency:** a stale `expectedVersion` is refused. Two concurrent amendments from the same version give exactly one 200 and one 409, and only one claim is recorded.
- **Replay:** the identical request returns `replayed: true` with the original result, and nothing is duplicated. A different payload under the same request identity is refused.

### 17.5 Browser evidence and harness disclosure

The client still cannot open a contractual package before the Slice 7 package grouping (§15.6), so the panel cannot yet be reached in the real application. Browser verification therefore used a **local-only harness, removed afterwards and never committed**. A Vite page mounted the real `PackageVariationGroups` component with a `window.fetch` shim. The shim implemented the four grouping endpoints in memory (sessionStorage), including simulated 409/504 responses. The application's global stylesheet other than `po-module.css` was not loaded, so button and input chrome differs from the app. The following were verified in the in-app browser:

- **S11 entry:** a 1p-short allocation showed "Unallocated £0.01" with Save disabled. After correction it saved as CV-0027, expanded to VA-0031 (5510) and VA-0032 (5530).
- **Reload:** the saved state persisted across reload.
- **S27:** the proposal showed weights of 33.33% and 3,333.34 / 3,333.33 / 3,333.33, with Save disabled until accepted. Amending hid "accept" and required a reason; it saved as "Pro-rata proposal amended" with frozen weights.
- **QS allocation:** on an existing group, a new claim of £19,000 needed a reason. A simulated lost response (recorded, then 504) showed "Save outcome needs verification". The retry returned "already recorded" with exactly one new claim.
- **Onboarding:** the governed-onboarding refusal was shown without losing the entry.
- **Phone width (375px):** no page-level horizontal scroll; the table scrolls inside its wrapper like the existing VA table.

API behaviour itself is covered by the DB-backed suite, not the shim. **Actual browser acceptance in the real application remains a pre-activation requirement** (Slice 7 client grouping).

### 17.6 Test-database hygiene and harness findings (local only)

- **078 re-application.** `applicationVariationReconciliation.test.js` re-applies migration 033 during setup. That restores the pre-078 body of `protect_variation_account_identity()`, and similarly for the PD function, for every later suite in the same run. 078 detection in `integrationTestSetup.js` now requires the Slice 6 marker on all three functions 078 defines or redefines, and re-applies 078 (idempotent) otherwise. The immutability assertions failed in a combined run before this fix and pass after it. Hosted migration order is monotonic, so this is a test-harness gap, not a product defect.
- **Pre-existing trigger toggling.** Several pre-existing suites disable triggers by DDL in their own teardown. After a complete targeted run, three triggers are left disabled on `buildlite_test`:
  - `trg_va_certificate_assessment_guard`;
  - `trg_va_certificate_assessment_audit_immutable`;
  - `trg_application_variation_line_guard`.

  They were re-enabled before each run reported here (script guarded to `buildlite_test`). This weakens evidence from any later run that does not re-enable them. It is recorded as a pre-existing test-hygiene finding and was not repaired (outside Slice 6).
- **Residue from aborted runs.** Early aborted runs of the new suite left eight cost codes, which were removed. The new suite's teardown is now an FK-aware sweep scoped to its own packages, under a transaction-local `session_replication_role = replica`, so it cannot leave triggers disabled.
- **No other database** was touched.

### 17.7 Limitations and pre-activation requirements

*As first implemented; superseded by §17.10 after the Codex corrections.*


- Activation stays off; there are no alternative API, import or materialisation routes. Groups exist only on contractual packages, so they are dormant until Slice 7.
- **Required before activation:**
  - Slice 7 client package grouping and CVR parity;
  - real-application browser acceptance of the grouping panel, the Slice 5 breakdown and the Slice 4 disclosures;
  - S25 capability-aware rollback;
  - the mandatory hosted certificate-history inventory;
  - full independent hosted UAT.
- **Not implemented here:**
  - claim allocation from a payment application (the schema accepts `source_type = 'payment_application'`, but only manual entry is wired);
  - an amend-description or withdraw-group action;
  - bulk import.
- CE-003 discovery was not started. Both notice dispatch suspensions remain enabled. Wave C3 remains paused, and contractual notice Slice 4 remains outside scope.

### 17.8 Product Owner decisions (resolved 3 December 2026)

1. **A. Allocation gate.** Development cost-code membership is the allocation gate. Zero-budget codes are permitted; a code outside the development needs governed onboarding. Implemented as described in §17.1.
2. **B. Contractor position source.** `manual_reconciliation` is accepted, provided frozen provenance distinguishes the four bases. It does: each position's `source_id` names its allocation row (`variation-group-claim-allocation:<id>`), and that row's append-only allocation set records the basis:
   - `contractor_breakdown`: contractor breakdown;
   - `qs_allocation`: QS manual allocation, with its reason;
   - `pro_rata_accepted`: accepted pro-rata, with frozen weights, fingerprint and line versions;
   - `pro_rata_amended`: amended pro-rata, with frozen weights and the amendment reason.
3. **C. Stored code form.** Canonical code `5510` is accepted. The QS UI keeps meaningful descriptions: the governed picker, the expanded line table and the allocation table show "5510 — Roads" wherever the canonical record is known.
4. **D. VO line commitment.** Per-VO-line CVR commitment is accepted in Slice 6.

### 17.9 Codex STOP: targeted commercial-integrity corrections (3 December 2026)

Codex's review of the Slice 6 implementation returned STOP on one P1 and two P2 findings. All three are corrected within Slice 6. Each was reproduced on the pre-correction Slice 6 code before it was corrected: the test was run with the pre-correction files temporarily restored, then the corrected files were put back. The accepted areas listed in the review were not reopened.

#### P1: cross-code Commercial Event linkage silently transferred forecast exposure

- **Reproduction (API, `buildlite_test`):**
  - A submitted £8,000 CE on 5520.
  - `POST /api/variation-account` for a VA on 5510 with a £2,000 QS forecast, linked to that CE. Pre-correction code: **201 Created** (as Codex reported).
- **Root cause:**
  - No route that records a CE link compared the CE's cost code with the variation's.
  - CVR change exposure (`cvrChangeExposure.js`) keys a linked pair's deoverlapped envelope on the VA's code.
  - A link across codes therefore moved the CE's expected exposure to the VA's code.
- **Origin:** by inspection, the mechanism predates Slice 6.
  - Baseline `6fa9cb8` already links any same-package CE without a code check, and keys the linked envelope on the VA code. The VA took the package code, while a CE can carry a Slice 5 explicit selection.
  - Slice 6's explicit VA code selection made it directly reachable.
  - It was not separately reproduced on a baseline build.
- **Correction:**
  - **One compatibility rule** (`variationCostCodeGovernance.linkedCommercialEventConflict`):
    - compare canonical Company Cost Code record ids (the CE's server-owned explicit selection; the item's governed `cost_code_id`);
    - otherwise resolve the recorded reference to exactly one active tenant record;
    - fall back to the normalised key only where a side cannot be resolved.
    - Label variants of one record ("5510 — Roads" / "5510") are one code; one printed code under two records is not.
  - **Refusal:** 409 `linked-cost-code-conflict` with an actionable explanation: which code each side is on, that the link would move exposure, and that redistribution needs a deliberate governed allocation. Nothing is saved.
  - **Applied on every linking route:**
    - direct VA creation;
    - the change-identity amendment;
    - re-coding a linked draft CE (refused while a variation retains it);
    - adopting an existing item into a group (which freezes its canonical code);
    - payment-discovered regularisation by a CE.
  - **CE-to-VA creation** already takes the CE's own governed selection, so it is compatible by construction.
  - **Concurrency:** the link routes hold `FOR SHARE` on the event row, and the CE re-code takes `FOR UPDATE` before checking links, so a concurrent link and re-code serialise.
  - **Independent CVR containment:** a persisted contradictory link (written before this control, or outside the governed routes) is never adopted.
    - The CE's exposure stays on its own code.
    - The contradictory VA contributes nothing.
    - A `linked_exposure_cost_code_conflict` blocker makes the CVR candidate not ready until a QS resolves the link.
    - Exposure is never moved to reconcile totals.
  - Same-code linkage and the established deoverlap envelope are unchanged. Tenant and package isolation still apply first. No CE redistribution workflow was added.
- **Corrected outcome (exact reproduction through the API):**
  - 409, with no VA, reference, sequence, forecast history, lifecycle or change-identity audit row.
  - CVR 5520 keeps +£8,000 and 5510 is unchanged.
  - The same VA saved unlinked stands at +£2,000 on 5510 beside the CE.
- **Expected vs actual (TEST-002 budget per code):**

  | Position | Expected | Actual |
  |---|---|---|
  | Codex reproduction, after refusal | 5510 +£0, 5520 +£8,000 | as expected |
  | Unlinked VA alongside the CE | 5510 +£2,000, 5520 +£8,000 | as expected |
  | Same-code link (CE £8,000 + VA £2,000 on 5510) | 5510 +£8,000 once | as expected |
  | Unlinked same-code pair | 5510 +£10,000 | as expected |
  | Grouped split: linked VA line 1 (5510) + governed 5520 line £3,000 | 5510 +£8,000, 5520 +£3,000 | as expected |
  | Contradictory persisted link | CVR not ready with the blocker naming CE 5520 / VA 5510 | as expected |
  | After the link is resolved through change identity | readiness restored, 5510 +£10,000, 5520 +£11,000 | as expected |

#### P2a: revised allocations retained stale contractor positions

- **Reproduction:**
  - Claim £10,000 allocated 6,000 / 4,000.
  - Revised claim £5,000 allocated to line 1 only. Pre-correction code: **200**, and positions then summed to 9,000.
- **Root cause:** `recordAllocation` wrote positions only for the lines named in the instruction. Unnamed lines silently kept the previous claim's position.
- **Correction:**
  - **Complete instructions:** every active line of the group needs a deliberate instruction, including lines added in the same save. Otherwise the save is refused with 400 `allocation-incomplete`, naming each missing line (for example "line 2 (VA-0002, 5520)"); nothing is saved.
  - **Explicit zero:** 0 is allowed. It records a zero contractor position and keeps the line, its identity and its history.
  - **Explicit position status:** the group view now carries a `positions` record (`basisClaimSequence`, `current`, `allocationPending`, `supersededByClaimSequence`, `reconciled`) and `totals.contractorPositions`. After a claim-only revision, the positions still shown are explicitly labelled as from the superseded claim; they are never presented as the current breakdown.
  - **Unaffected:** QS forecasts, assessments, commitment, certification and Payment Authority. There is no automatic QS liability reduction.
  - **Unchanged:** atomicity, stale protection and idempotency.
- **Corrected outcome:**
  - **Revision 10,000 → 6,000 / 4,000 → 5,000 / 0:** current positions are 5,000 / 0 = £5,000 = claim = allocation. The historical 6,000 / 4,000 allocation and claim 1 remain. Line 2's position history is 4,000 then 0. Forecasts stay 6,500 / 4,000 and EFC is unchanged.
  - **Repeated amendment:** £7,000 → 3,000 / 4,000.
  - **Claim-only revision:** shown as superseded (basis claim 3, superseded by claim 4); an incomplete allocation of claim 4 is refused.
  - **Certified line to zero:** a certified line (£4,000 certified) reduced to 0 while a 5530 line is added gives positions 6,500 / 0 / 2,500 = £9,000, reconciled. Certification stays £4,000 and the assessments are byte-identical. EFC moves only by the new line's £2,500.
  - **Replay, concurrency and rollback:**
    - a replay returns the original once;
    - the same request ID with a different payload is refused;
    - two concurrent complete revisions give one 200 and one 409, and the winner reconciles;
    - a complete revision whose assessment step fails persists nothing.
- **QS UI:**
  - The allocation table lists every existing line with its current contractor position.
  - A blank is never sent as zero.
  - Save stays disabled, with a note naming the lines still needing a value ("including 0 where this claim no longer includes it").

#### P2b: client uncertain-save recovery rebuilt the retry from edited form state

- **Root cause:** after an uncertain outcome the retry reused the request ID but rebuilt the payload from the current form. Edits made in between changed the digest (a `request-conflict`), or would have been recorded under the original operation's identity.
- **Correction (`PackageVariationGroups.jsx`):**
  - **Capture at save start:** the exact payload, its request ID and a copy of the form are captured.
  - **Uncertain outcomes:** no response, 5xx, or `request-in-flight`. The operation is kept as pending, and a recovery notice appears: the save "may already have been recorded"; retry the original, which "is sent exactly as submitted and cannot be recorded twice"; later edits are kept; the attempt count is shown.
  - **Retry:** "Retry original save" resends the identical payload and ID. Save is disabled while an operation is pending, so no new request ID can be created for an unknown outcome.
  - **Once the original is known recorded** (first time or replay):
    - an unchanged form closes;
    - otherwise the edits stay as a new operation on the saved group, with a new request ID and the group's current version;
    - lines created by the original become existing lines, with allocation references remapped;
    - a claim left exactly as sent is not resent.
  - **Definite refusals** (4xx, for example `stale-group`) clear the pending state and keep the entry; the next save is a new operation.
  - Server digest and replay protection are unchanged. An ordinary save is still one click.
- **Evidence:**
  - Client tests cover:
    - creation and amendment recovery;
    - repeated uncertainty (network error, then 502, then success, all three requests identical);
    - edits retained;
    - the next save under a new ID at the correct revision;
    - a stale revision after recovery.
  - Local-only harness (§17.5 disclosure applies; removed afterwards):
    - a revised £5,000 with line 1 only showed the incomplete-allocation note with Save disabled;
    - with 5,000 / 0, the save was committed but the response was lost (504);
    - the QS edited the claim to £5,500;
    - the retry sent the identical payload and ID and replayed it (claims 10,000 / 5,000, no duplicate);
    - the edit was kept and saved under a new ID at revision 3 (claims 10,000 / 5,000 / 5,500, positions 5,500 / 0);
    - the state persisted across reload, with line 2's £4,000 certification unchanged.
  - This is harness evidence, not application acceptance.

#### Verification of the corrections

DB suites ran sequentially (`--test-concurrency=1`) on the guarded `buildlite_test` database only. The 078 function markers were verified, and no triggers were disabled, before and after the runs.

- `po001VariationGrouping.test.js`: **17/17 passed** (the 11 original tests, 4 for P1 and 2 for P2a)
- `po001LinkedAttribution.test.js` (pure CVR containment, id/label/legacy variants): 6/6.
- `po001VariationProRata.test.js`: 8/8.
- Targeted regression: targeted sequential regression (26 files: VA, CE routes, CVR change and variation exposure, certificate workflow and assessments, PD, all PO-001 suites, TEST-002): 324 tests, 320 passed, 1 failed, 3 Slice 7 todos. The failure was S27's zero-basis refusal: the new P2a completeness check ran before `pro-rata-unavailable`. The check now runs after the pro-rata checks, and the grouping, linked-attribution and pro-rata suites were rerun: 31/31. After the targeted run, `cvrVariationExposureLifecycleDb.test.js` had re-applied the pre-078 function bodies and three triggers were left disabled (the pre-existing hygiene finding in §17.6). Both were restored and re-verified before and after the rerun.
- Client (vitest, main checkout): `PackageVariationGroups` 14, `PackageVariationsWorkspace`, `PackageVariationAccount` and `DevelopmentVariationAccountRegister`: **48/48 passed.**
- **Migration implications:** none. The corrections are service, route, CVR projection and client changes only. Migration 078 is unchanged and remains Category B.

#### Outstanding TEST-002 todos (Slice 7; not passing)

- **S25:** capability-aware rollback.
- **S4:** the remaining combined credit workflow.
- **S24:** activation and API-bypass completion.

#### Mandatory pre-activation requirement: direct payment-application multi-code allocation

A QS must ultimately be able to enter and allocate a contractor variation within the payment certificate workflow, without leaving the certificate or creating a mandatory Commercial Event. This is a **mandatory pre-activation requirement** and part of the Slice 7 assignment. It is not implemented in Slice 6: the schema accepts `source_type = 'payment_application'`, but only manual group entry is wired.

### 17.10 Limitations and retained pre-activation and release requirements (after the corrections)

- **Contradictory links in hosted data are unknown.** Contradictory CE links already persisted in hosted data (pre-Slice 6) cannot be inventoried without hosted access. The CVR containment blocks such a CVR from adoption until a QS resolves the link. The mandatory guarded read-only hosted inventory should include a count of linked VA/CE pairs on different codes, so the effect on hosted CVR readiness is known before release.
- **A VO regularising a payment-discovered item is not code-checked.** VO lines carry their own codes; only CE regularisation is checked. The service is currently not exposed by any route.
- **Superseded positions are labelled, not rewritten.** A claim-only revision leaves the earlier positions in place, labelled as superseded, until the QS allocates the new claim.
- **Retained pre-activation and release requirements:**
  - client contractual identity and parity (Slice 7);
  - complete governed attribution;
  - the direct payment-application multi-code allocation interface;
  - governed recovery attribution;
  - capability-aware rollback (S25);
  - the mandatory guarded read-only hosted certificate-history inventory;
  - browser acceptance of the Slice 4 disclosures and the Slice 5 breakdown;
  - integrated Variation Account browser acceptance in the real application;
  - full independent hosted UAT.
- CE-003 remains a launch requirement, with discovery after PO-001 (not started).
- Activation remains off. Both notice dispatch suspensions remain enabled. Wave C3 remains paused, and contractual notice Slice 4 remains outside scope.

### 17.11 Codex re-review and the final uncertain-save correction (3 December 2026)

**Accepted by Codex (not reopened):**
- **P1** cross-code CE linkage is resolved. The contradictory link returns 409 `linked-cost-code-conflict`, the original £8,000 stays on 5520, and there is no partial VA, sequence or audit evidence.
- **P2a** revised contractor allocations are resolved. The explicit £5,000 / £0 allocation reconciles and keeps the historical £6,000 / £4,000.
- **Also passing:** same-code linkage, grouped variations, certified-line claim reductions, pro-rata validation, replay and rollback.
- **Codex's own runs:** grouping, linked attribution and pro-rata 31/31; focused client 34/34.
- **Schema and hygiene:** relevant triggers enabled; all three 078 function markers present; 078 Category B; diff check clean.
- **Not repeated:** the earlier wider run (320 passed, 1 failed). The corrected S27 path passed in the targeted rerun.

**Remaining P2 (Codex STOP): form switching during recovery.**
- **Reproduction:** with the real component and a mocked API:
  1. Save variation A; the response is 504.
  2. "New multi-code variation" is still enabled; enter variation B.
  3. Retry A's original save. The retry is correct (identical payload and request ID).
  4. Save the retained form. It goes out as an **amendment of A** (`groupId` of A, revision 1) carrying B's lines, and B's description is lost.
- **Reproduced locally** before the correction: a temporary component test asserting exactly this passed on the pre-correction component.
- **Root cause:** `recorded()` rebased whatever form was on screen onto the recovered group, and nothing stopped the QS replacing the originating form while recovery was pending.

**Correction (`PackageVariationGroups.jsx`; product-owner decision: the simplest safe workflow, no multi-form architecture):**
- **Bound identity.**
  - Every form has a `formId`. The pending operation records its `packageId`, `formId`, exact payload, request ID and the form it came from.
  - `recorded()` only carries forward the originating form; any other form is never attached to the recovered group.
  - A definite refusal only renews the request ID of the originating form.
- **Switching blocked while unresolved.**
  - "New multi-code variation", every "Claim / add code" and Cancel are disabled (and guarded in their handlers).
  - The recovery notice explains that the form stays on this variation until the original is confirmed.
  - Edits to the same form remain possible and are kept separately from the pending payload.
- **Late responses.** A response arriving after the package changed updates only that package's stored recovery; it never touches the form or state then on screen.
- **Navigation protection.**
  - While unresolved, the operation registers with the application's existing unsaved-change protection (`registerUnsavedChanges`: "Variation save not yet confirmed") and the browser's leave/reload warning (`beforeunload`).
  - Both are cleared when the outcome is known: recorded, replayed, or definitively refused.
- **Unpreventable navigation or reload.**
  - The operation is kept in session storage per package (`buildlite.variationGroups.pendingSave.<packageId>`) from the moment it is sent until its outcome is known.
  - On return to the package, recovery is offered again with the original form, and the retry sends the original payload and ID.
  - Session storage is per tab: a closed tab ends local recovery. The server receipt remains, so a later identical retry is impossible but harmless.
- **Unchanged:** server digest, idempotency and replay protection. An ordinary successful save is still one request, with no prompt and no lingering protection.

**Focused verification (vitest, main checkout):**
- `PackageVariationGroups`: **19/19**, including:
  - Codex's exact challenge: B cannot be started or opened; the retry is identical; edits to A are kept; the next save targets A's group at its current revision with a new ID; B is then a creation of its own;
  - navigation protection registered and cleared, with repeated uncertainty and then a definite refusal restoring ordinary editing;
  - remount recovery with the original payload and ID;
  - a late response after a package change leaving the new package's form untouched;
  - an ordinary save as one request.
- With `PackageVariationsWorkspace`, `PackageVariationAccount`, `DevelopmentVariationAccountRegister` and `UnsavedChangesContext`: **55/55**.
- No server or migration change. No browser harness was rerun, as the component tests drive the real component; real-application acceptance remains a pre-activation requirement.

**Limitation:** the application's unsaved-change provider holds one registration at a time (the most recent). If another editor on the same screen registers after the recovery, its prompt text is shown instead. Navigation is still blocked, and the recovery is still kept in session storage.

**Mandatory release requirements recorded with this correction:**
1. **VO / payment-discovered regularisation.** The unchecked Variation Order branch of `linkPaymentDiscoveredRegularisation` is exported but has no production caller or route. It is dormant and not a current Slice 6 blocker. Canonical cost-code compatibility **must** be enforced on it before that branch is exposed or activated. It was not implemented in this correction.
2. **Mandatory guarded read-only hosted inventory.** It must include contradictory CE/VA cost-code linkages alongside the historical certificate evidence. No hosted access was performed.
3. **TEST-002 outstanding (exactly three):**
   - S25 capability-aware rollback;
   - S4 remaining combined-credit workflow;
   - S24 activation / API-bypass completion.
4. **Direct multi-code payment-application allocation** remains mandatory for Slice 7, before activation.

All other client parity, governed attribution, recovery governance, rollback, browser acceptance and end-to-end hosted UAT requirements in §17.10 are retained.

### 17.12 Codex re-review and the asynchronous operation ownership correction (3 December 2026)

**Accepted by Codex (not reopened):** the form-switching correction of §17.11. Codex's runs: `PackageVariationGroups` 19/19; five client suites 44/44.

**Remaining P2 (Codex STOP): an older operation could clear a newer one.**
- **Reproduction (Codex):**
  1. Submit variation A and leave its response pending.
  2. Navigate to another package and back.
  3. Recover A with an identical retry (it succeeds).
  4. Start saving variation B and leave B pending.
  5. Deliver A's original delayed success.
- **Result:** B's session-storage recovery disappeared, Save became enabled while B was still in flight, and a reload lost B's identity.
- **Reproduced locally** before the correction: a temporary component test asserting that, after step 5, the stored recovery was gone and Save was enabled passed on the pre-correction component. The temporary test was then removed.
- **Root cause:** every response handler cleared storage by package key and cleared `pending` and `busy` unconditionally. A's first attempt, still awaiting after A had been recovered by a second attempt, therefore treated B's state as its own. Package identity alone is not ownership.

**Invariant:** an asynchronous operation may only modify or clear recovery state that it still owns. Ownership is the durable request ID (with its package and form identity), not the package.

**Correction (`PackageVariationGroups.jsx` only; local, no general async framework):**
- **Owner and attempt.** The component keeps the current owner (`packageId`, `requestId`, `formId`) and the latest attempt number. Each send of an operation (first save or retry) records them. The restore on package change re-establishes the owner from stored recovery, or clears it.
- **Owns / latest.** A response may touch on-screen state only if the component is mounted, the package is still the operation's package and the owner is still its request ID. Busy and pending are restored only by the *latest* attempt of that operation.
- **Storage.** A new operation is stored only if no other unresolved operation is stored for the package; if one is, the save is refused with an instruction to recover it first (normally unreachable, because switching is blocked). Attempt counts are updated, and storage is removed, only when the stored request ID matches the operation (`updateStoredPendingIfOwned`, `clearStoredPendingIfOwned`). A late answer cannot recreate resolved recovery.
- **Paths covered:**
  - success and replay (`recorded()`: rebase only the originating form, by `formId`);
  - definite refusal (request ID renewed only on the originating form);
  - uncertain response and exception (attempt count only on owned storage; pending and busy only for the latest attempt);
  - pending clearing, busy, and storage writes and removal;
  - form rebasing;
  - navigation protection (it follows `pending`, which only an owner can clear).
- **Unchanged:** form-switching protection, the exact original retry, later edits, `groupId` and revision, new IDs for deliberate saves, same-tab navigation and reload recovery, refusal handling, the unsaved-change integration, `beforeunload`, and the single-request ordinary save. No server or migration change.

**Evidence (vitest, main checkout; deterministic deferred promises settled explicitly by each test):**
- `PackageVariationGroups`: **28/28** (19 existing plus 9 new). The new tests assert payload, request ID, stored recovery, busy state and the next operation:
  - **Codex's exact challenge.** After A's delayed success:
    - B's stored request ID and exact payload remain;
    - Save still shows "Saving variation" and is disabled;
    - a forced second submit sends nothing;
    - B's form is unchanged.

    A remount during B restores B's recovery, and the retry sends B's original ID and payload. B's own late first answer afterwards recreates nothing.
  - **Delayed answers from A:** a definite refusal (409), an uncertain response (504), an exception (`TypeError`) and an empty rejection each leave B's recovery, busy state and form untouched, with no error shown.
  - **Multiple attempts of A in reverse order:**
    - an older attempt's uncertain answer does not unlock the newer attempt in flight;
    - the attempt count is kept;
    - a third identical attempt succeeds;
    - duplicate late answers (success and 504) for the resolved operation neither recreate storage nor reopen recovery.
  - **Navigation to a different package:** A answering while package 2 has its own save in flight clears only package 1's recovery, and package 2's request ID, busy state and form are kept.
  - **Creation followed by amendment:**
    - the kept later edit becomes an amendment (`groupId` of the created variation, revision 1, new ID) and is left in flight;
    - navigation away and back to the same package restores it;
    - A's late creation answer neither rebases nor clears it;
    - B's own original attempt then resolves it.
  - **Ordinary saves:** consecutive saves are one request each, with fresh IDs and no lingering stored recovery.
- **Against the pre-correction component** (reverse-applied to a temporary copy, then restored and verified byte-identical): **7 of the 9 new tests fail.** These are the challenge, all four delayed-answer variants, the reverse-order test and the creation/amendment test. The different-package and ordinary-save tests pass on both, as regression guards.
- With `PackageVariationsWorkspace`, `PackageVariationAccount`, `DevelopmentVariationAccountRegister` and `UnsavedChangesContext`: **5 files, 64/64**.
- The server regression programme was not repeated (no server change). No browser harness was rerun; integrated browser acceptance remains a pre-activation requirement.

**Limitations:**
- The unsaved-change provider holds one registration at a time (§17.11; known, nonblocking, not redesigned).
- Recovery is per tab (session storage); there is no cross-session or offline recovery.
- Changes made to the form before navigating away, other than the stored original, are not kept across navigation (only the unresolved original is recoverable).

**Retained release requirements (unchanged from §17.10 and §17.11):**
- 078 is Category B.
- Canonical cost-code compatibility must be enforced on the dormant VO / payment-discovered regularisation branch before it is exposed.
- The guarded read-only hosted inventory is mandatory: contradictory CE/VA linkages plus the historical certificate evidence.
- Direct multi-code payment-application allocation is mandatory before activation.
- TEST-002 S25, S4 and S24 remain outstanding.
- Also retained:
  - client contractual identity and parity;
  - governed recovery attribution;
  - capability-aware rollback;
  - integrated browser acceptance;
  - full independent hosted UAT.
- CE-003 remains a launch requirement, with discovery after PO-001.

### 17.13 Codex re-review and the retry-attempt ownership correction (3 December 2026)

**Accepted by Codex (not reopened):** the A/B late-response correction of §17.12 (Codex's original A/B race and nine maintained ownership tests passed).

**Remaining defect (Codex): an older attempt of the same operation could end it.**
- **Reproduction (Codex):**
  1. Submit operation A and leave its original response pending.
  2. Navigate away and return.
  3. Retry A with the identical payload and request ID, and leave that newer retry pending.
  4. Deliver the original attempt's delayed 409.
- **Result:** recovery storage was cleared, Save and New Variation were enabled, and the form received a fresh request ID while the newer retry was still in flight. That retry could legitimately commit, so a fresh submission could duplicate it. No duplicate persisted financial records were demonstrated.
- **Reproduced locally** before the correction, as a component test of the exact sequence. After the delayed 409:
  - stored recovery was `null`;
  - recovery and navigation protection were gone;
  - a new variation could be entered and submitted with a fresh request ID while the retry was still pending (3 save calls).
- **Root cause:** the definite-outcome path checked operation ownership (`owns()`) but not attempt ownership (`latest()`), contrary to the §17.12 rule that only the latest attempt may end pending or busy state.

**Correction (`PackageVariationGroups.jsx`, definite-outcome path only; no redesign):** durable operation identity (request ID and payload) is now distinct from the attempts that carry it.
- **Recorded or replayed** is authoritative for the whole operation, whichever attempt carried it. A newer identical attempt can only replay it, so this valid success evidence is preserved. Storage is cleared only if it still holds this operation.
- **A definite refusal** ends the operation only when it answers the *latest* attempt (`latest()`). An older attempt's refusal is not evidence about a newer attempt that may yet commit, nor about one whose outcome was uncertain. It changes nothing:
  - recovery storage;
  - pending and busy state;
  - the request ID;
  - form switching and navigation protection;
  - the form itself.
- **Not stranded:** the operation stays recoverable by an identical retry, whose answer is authoritative.
- **Uncertain responses and exceptions:** already latest-attempt-gated (§17.12), and unchanged.

**Test-run qualification:**
- §17.12 reported the five focused client suites as 64/64. That run **exited unsuccessfully (exit code 1)** with one unhandled rejection, which the filtered output did not surface. It should not have been described as fully passing.
- **Cause:** the P2b creation test's final deliberate save had no configured response, so the save mock returned `undefined` and the component read `.group` of it after the test ended. The test now configures that response and asserts its outcome. No component change was needed for this.

**Evidence (vitest, main checkout; deterministic deferred promises settled explicitly by each test):**
- `PackageVariationGroups`: **37/37** (28 existing plus 9 new). The new tests assert request IDs, payloads, stored recovery, protection registration and state transitions:
  - **Codex's exact challenge.** After the original attempt's delayed 409:
    - the original request ID and payload remain stored;
    - recovery, its disabled retry, and blocked New / Claim / Cancel remain;
    - no error is shown, and navigation protection stays registered;
    - a forced form submit and retry send nothing.

    The newer retry then completes: one operation recognised (`[A, A]` request IDs), storage cleared, protection removed, no refusal shown. The next deliberate variation gets a new ID.
  - **Older uncertain (504), exception and empty rejection:** the newer retry, its storage and protection are untouched, and the retry later completes with exactly two calls.
  - **Older success:** authoritative. The operation resolves once, and the newer attempt's later 409 neither touches the next variation's form nor recreates storage. The next save is a creation with a new ID.
  - **Current attempt's definite refusal:**
    - ends the operation: storage cleared, protection removed, entry kept, error shown;
    - the superseded original's late 504 recreates nothing;
    - the next save carries the same content with a new ID.
  - **Reverse order:** the retry succeeds first and the original 409 arrives afterwards; nothing changes.
  - **Stale 409 after the newer attempt was uncertain:** the operation stays recoverable with the original ID and payload, and a further identical retry completes it (`[A, A, A]`).
  - **Reload while the retry is unsettled:** the operation is restored with the original ID and payload. The pre-reload attempt's late 409 changes nothing, and recovery uses the original ID and payload.
- **Against the pre-correction definite-outcome path** (temporary copy, restored and verified byte-identical): the three stale-refusal tests fail (Codex's challenge, the stale 409 after uncertainty, and the reload). The other six pass on both, as regression guards.
- **Focused command:** `vitest run` of `PackageVariationGroups`, `PackageVariationsWorkspace`, `PackageVariationAccount`, `DevelopmentVariationAccountRegister` and `UnsavedChangesContext`. Result: **5 files, 73/73, exit code 0, no unhandled errors.** All §17.11 and §17.12 tests remain passing.
- No server change and no migration change; the server regression was not repeated. No browser harness was rerun.

**Limitations (unchanged):**
- The single-registration unsaved-change provider (§17.11).
- Per-tab session-storage recovery only; no cross-session or offline recovery.
- Edits made before navigating away are not kept, other than the unresolved original.
- The recovery notice's attempt count counts only attempts that answered as uncertain.

**Retained release requirements (unchanged from §17.10–§17.12):**
- 078 is Category B.
- Canonical cost-code compatibility must be enforced on the dormant VO / payment-discovered regularisation branch before it is exposed.
- The guarded read-only hosted inventory is mandatory: historical certificate evidence plus contradictory CE/VA links.
- Direct multi-code payment-application allocation is mandatory before activation.
- TEST-002 outstanding:
  - S25 capability-aware rollback;
  - the remaining S4 combined-credit workflow;
  - S24.
- Also retained:
  - client contractual package identity and financial parity;
  - governed recovery attribution;
  - capability-aware rollback;
  - integrated browser acceptance and full independent hosted UAT.
- CE-003 focused discovery takes place after PO-001.

### 17.14 Final independent acceptance and commit (3 December 2026)

**Codex final GO for committing Slice 6.** All independent findings are resolved:
- cross-code CE linkage (§17.9 P1);
- revised contractor allocation reconciliation (§17.9 P2a);
- uncertain-save payload preservation (§17.9 P2b);
- form identity protection (§17.11);
- asynchronous operation ownership (§17.12);
- retry-attempt ownership (§17.13).

**Codex's final verification:**
- Five focused client suites: 73/73.
- `PackageVariationGroups`: 37/37.
- An additional independent delayed-refusal reproduction: 1/1.
- Both processes exited 0 with no unhandled errors, and the diff check passed.
- No directly related material regression was identified.

All previously accepted commercial, financial, attribution and migration findings remain accepted.

**Commit:** the complete Slice 6 inventory (33 files: implementation, migration 078, tests and this documentation) was committed on `buildlite-V1-1` with Product Owner authorisation and pushed to `origin/buildlite-V1-1`. The commit hash is recorded in the closeout report and in git history. It is **not deployed**:
- the hosted application remains `068a935`, frontier **075**;
- the new development frontier is **078** (Category B), applied only to the guarded local test database;
- no hosted migration, hosted access or email dispatch took place;
- activation remains off.

**Retained limitations and mandatory release requirements (unchanged):**
- client contractual package identity and financial parity;
- direct multi-code payment-application allocation;
- governed recovery attribution;
- canonical cost-code compatibility before the dormant VO / payment-discovered regularisation branch is exposed;
- TEST-002 S25, the remaining S4 combined-credit workflow, and S24 activation / API-bypass completion;
- capability-aware rollback;
- the mandatory guarded read-only hosted inventory (historical certificate evidence and contradictory CE/VA linkages);
- actual browser acceptance of the Slice 4 disclosures and of the Slice 5 certificate breakdown;
- integrated Variation Account browser acceptance;
- full end-to-end independent hosted UAT.

The client-side limitations of §17.11–§17.13 also stand:
- the single-registration unsaved-change provider;
- per-tab recovery only;
- edits made before navigating away are not kept.

CE-003 (proactive responsibility and contra-charge recovery) remains a commercial launch requirement, with focused discovery after PO-001.

**Next assignment:** PO-001 **Slice 7A**, under its separate implementation prompt. It has **not started**.


## 18. Slice 7A implementation record: client contractual identity and parity, certificate-status safeguard, application-line linkage and local browser acceptance (3 December 2026; uncommitted in main; awaiting Codex review)

Baseline `f94337a389eb752946378d8d532aa4f066722084`. The hosted application stays `068a935` at frontier **075**. The development frontier moves to **079**: the linkage correction (§18.8) adds migration 079, which the Product Owner authorised on 3 December 2026 for **local implementation and testing only**. It has not been run against any hosted system. Nothing is committed, pushed or deployed, and contractual activation is off (the local test database was returned to off after acceptance). §18.1–§18.5 record the first Slice 7A pass; §18.8 records the linkage correction and supersedes §18.3's proposal and the open items in §18.4, §18.6 and §18.7.

### 18.1 What Slice 7A delivers

**Server**
- `GET /api/packages/contract-activation`: a read-only, tenant-scoped report of the activation switch, with `Cache-Control: no-store`. There is no write route. Approval still re-reads activation inside its own transaction, whatever the client was shown.
- `GET /api/po` and the PO detail read overlay contractual package identity from **persisted membership only** (`attachContractPackageAuthority`). Governing and joined orders share one package key; a forged payload copy is stripped. A submitted join request is reported as intent only.
- The package read carries the contractual account: its orders, its canonical codes with descriptions, the ordered value per code, the governing order and the bound terms (`loadContractAccounts`).
- The dormant VO payment-discovered regularisation branch now enforces canonical cost-code compatibility before exposure. A VO can regularise an item only through a line on the item's own Cost Code Master record. Label variants of one record are the same code; the same printed code under a different record is not. This closes the item retained in §17.14.
- The certificate-status safeguard for group routes (§18.2).

**Client**
- **PO form, subcontract account choice.** Shown only when activation is on and the order is a subcontract order. A new account is the default. Joining is deliberate: the QS chooses an open account of the same supplier and development and gives a reason. The server records the request at submission and decides it at approval.
- **PO form, "Split across cost codes".** This element of approved design §3 had never been implemented; browser acceptance found the gap (§18.4). A per-line cost code sits under each line's description, with live net subtotals by code and in total. It is off by default, so a single-code order is unchanged and every line carries the header code. A line without its own code keeps the header code. Loading an existing order restores the per-line codes. The server already persisted per-line codes, so no server change was needed.
- **Package overview.** A Subcontract account summary lists each code, the orders on it and its ordered value, the account total and the governing terms.
- **Labels.** A multi-code account is never labelled with its governing order's first code in the packages table, the open-package label or the Variation Account context line ("Subcontract account across N cost codes"). A single-code or legacy package keeps its established code display.
- **Client CVR parity.** For a contractual multi-code account, `cvrEngine` marks every account code unavailable to the client-side commitment and certified fallback. The client shows the authoritative server figures and withholds the unavailable fallback.
- **Grouping keys.** The client package grouping keys (`subcontractOrders`, `packageKeyMigration`) group joined orders under the contractual account key.
- **Draft certificate.** The multi-code variation panel is mounted in certificate mode inside the Draft certificate (claim, allocation and line assessments on each line's own code). It keeps the invalid-number guard: a browser-sanitised entry is refused, never read as zero.

### 18.2 Certificate-status safeguard (Product Owner requirement)

**Defect, reproduced first.** On the certificate-linked group claim path, `saveGroup` only checked that the certificate existed: it read `id, status` with no status test and no lock. A submitted, approved or locked certificate could therefore acquire new claim evidence through the group route. With the f94337a `variationGroupRepository.js` temporarily restored, the new test failed (exit 1). The corrected file was then restored and verified byte-identical.

**Correction (bounded, existing mechanisms).** `lockDraftCertificate(db, clientId, packageId, certificateId)`:
- reads the certificate `FOR UPDATE`, scoped to the same tenant **and** package; a missing or foreign certificate returns 404;
- refuses anything but `draft` with 409 `certificate-not-editable` ("nothing has been saved");
- runs **after** the receipt replay, so a replay of an accepted request still returns its original result;
- runs **before** any write, for every distinct certificate the request names;
- refuses a request whose claim and assessments name different certificates (400).

The lock order matches certificate submission (package, then certificate), so a concurrent submission is serialised rather than bypassed. `saveAssessmentInTransaction` already locked the certificate and refused non-Draft, and is unchanged. Ordinary Variation Account administration that names no certificate (for example a manual claim amendment) is unaffected. No frozen evidence is touched, and the certificate lifecycle is not redesigned.

**DB-backed test** (`po001VariationGrouping.test.js`, "Slice 7A: group claims and assessments need a Draft certificate…"):
- a valid Draft save with claim, allocation and assessments of £6,500 / £9,000;
- a mixed-certificate request is refused (400);
- a cross-package certificate is refused (404);
- after submission, a replay returns 200 `replayed` with unchanged counts;
- a late claim, a late assessment and a late new group are each refused (409 `certificate-not-editable`), and counts and assessments are unchanged;
- a manual claim naming no certificate still succeeds (200, amendment);
- after Lock, the request is refused (409);
- **race:** a holder transaction locks the package, submission waits, the group save waits behind it (observed through `pg_stat_activity` lock waits), then the holder commits. Result: submit 200, save 409, and no raced group exists.

### 18.3 Application variation line ↔ variation group linkage: original defect (corrected by migration 079, §18.8)

**Reproduction** (guarded local database):
1. A Draft certificate's payment application carries variation line CV27 for £18,500.
2. The QS records CV27 as multi-code group CV-0001 with assessments of £6,500 (5510) and £9,000 (5520).
3. The application line stays `unresolved`, and the cumulative register still lists it as an unmatched claim.
4. The existing reconcile route (`…/variation-lines/:line/assess`, candidate `new`) accepts it and creates a second governed VA, VA-0003, with a £15,500 assessment.
5. The certificate then carries **£31,000 assessed for one £18,500 claim**, and submission succeeds.

**Missing relationship.** An application variation line (migration 034) can link to exactly one Variation Account item (`variation_account_item_id`). It has no link to a variation group or a group claim. The group claim records only `source_type` and `source_certificate_id`.

**Why existing provenance is insufficient.**
- A line-to-one-item link cannot express one claim allocated across several codes.
- Certificate-level provenance cannot say which application line a group claim settles.
- Matching on value or text would be inference, not fact.

**Commercial failure.** The same contractor claim can be assessed twice, inflating certification and the CVR change exposure. Nothing marks the line as dealt with.

**Smallest safe solution (proposed, not implemented).** Migration 079 (Category B, additive):
- add a nullable `variation_group_claim_id` on `subcontract_payment_application_variation_lines`, restricted to the same tenant and package;
- add a `grouped` state, where grouped means the claim is set and the item is null;
- in certificate mode, `saveGroup` accepts `applicationVariationLineId` and atomically marks the line grouped, with the group claim reconciled to the line's claimed value;
- `matchLine`, `createVariation` and `reconcileAndAssess` refuse a grouped line;
- `unmatchedClaims` excludes grouped lines and shows the group reference;
- later applications' lines are grouped the same way.

**Possible interim alternative (Product Owner decision, not implemented):** a validation block on submitting a certificate that has unresolved application variation lines while multi-code groups exist on it.

At the time of the first pass, the duplicate route was retained as an explicit blocker. **Resolved:** the Product Owner authorised migration 079 and declined the submission-only blocker as a substitute; the corrected relationship, its atomic grouping and the closed routes are in §18.8.

### 18.4 Local application acceptance (actual client and API)

**Environment**
- The real client, Vite from the main checkout.
- The real local API, running worktree code against the guarded `buildlite_test` database, with SMTP blanked and no notice runners.
- A local sign-in stub; the test-auth principal was bound to the seeded active tenant so the tenant-scoped routes resolve.
- No package-opening shim and no simulated financial responses.
- Fixtures were created through the real routes (development, budget authority, order request and approval, matrix and group save), with production-shaped label-form cost codes ("5510 — Roads").
- Navigation was by the application's own menus and links.

**Evidence.** Figures were compared on screen, against the server response and against the independent TEST-002 literals.

| Check | Expected (independent) | Screen | Server |
|---|---|---|---|
| **Joined order raised in the New PO form**<br>S0001; header 5580; split lines 5580 £60,000 + 5571 £15,000; "Add this order to an existing subcontract account" S7ASK35-8 with a reason | live subtotals £60,000 / £15,000 / £75,000 | as expected | stored lines `5580 — Topsoil` £60,000 and `5571 — External works` £15,000; join intent recorded with its reason and terms revision |
| **Approval in Purchase Orders** | one package, two orders | S0001 Approved; one package with two linked orders | `package_purchase_orders`: S7ASK35-8 and S0001 on one package; one package on the development |
| **Account summary (S14)** | 5571 £115,000; 5580 £110,000; total £2,075,000; 7 codes across 2 orders | as expected; headline Original order and Current contract £2,075,000 | — |
| **Packages table, open label, VA context** | never "5110" for the account | "7 cost codes"; "Open package for … 7 cost codes"; "Subcontract account across …" | — |
| **Order Matrix** | mixed methods | plot × stage, measured (5,000 m² × £50) and % complete shown with "Valued by" | — |
| **Matrix against order** | 5571 −£15,000 and 5580 −£60,000 unreconciled | shown as variances that **block certification of those two codes** until the matrix is extended or the variance is accepted | — |
| **Variation Account** | CV31 grouped claim | CV-0001 (CV31) on 5510 / 5520, claim £4,200, forecast pending | — |
| **Draft Certificate 1, new multi-code variation CV27**<br>claim £18,500; allocation £6,500 / £12,000; assessment £6,500 + £9,000; with basis | gross £15,500; retention 5% £775; net £14,725 | CV-0002 saved; assessment £15,500; retention £775; net £14,725 | — |
| **Certificate cost-code breakdown** | 5510 £6,500; 5520 £9,000; total £15,500 | as expected | — |
| **CVR P01 (December 2026) worksheet** | committed £2,075,000 (5571 £115,000, 5580 £110,000); uncommitted £20,000 (5110); System Forecast £2,095,000 | as expected; change exposure 5510 £6,500 and 5520 £9,000 on their own codes; EFC £2,110,500 | live evidence: `committed` 2,075,000; `uncommittedForecast` 20,000; `systemForecast` 2,095,000; `changeExposure` 15,500; `finalForecast` 2,110,500; `currentBudget` 2,010,000 |
| **Legacy single-code regression** | unchanged | "Open package for … cost code 5110 — foundations"; no account section; no multi-code panel; VA "Package cost code 5110 — foundations" | — |

In the Draft certificate row, Save was correctly withheld while the allocation did not reconcile.

**Defects found and corrected during acceptance (client only):**
- the missing per-line cost codes in the PO form (above);
- the per-line picker dropdown was clipped by the lines card;
- the account-choice radios rendered as large stacked circles under the form's global input styles;
- the Variation Account context line read "Package cost code 5110" on a seven-code account.

Each correction has a focused test.

**Harness artefact, not a product defect.** One ref-targeted click landed on a number input's spin button (step 0.01), producing "−0.01" before typing. It was corrected by selecting and retyping.

**Not exercised or limited in the browser (disclosed):**
- Submission, approval and lock of the groundworks certificate. These are covered by the DB-backed safeguard test, not the browser.
- Recording a payment application with a variation line. This was the §18.3 blocker route; it is now exercised in §18.8.
- Extending the matrix for the joined order.
- A pro-rata allocation.
- The per-line PO cost-code picker listed all active company codes. **Resolved by Product Owner decision (§18.8):** development-established codes only, server-enforced. *Superseded for procurement on 7 December 2026 (§20).*
- Below about 1,000 px the multi-code variation form's two columns left narrow numeric inputs. **Resolved by Product Owner decision (§18.8)** for about 1,000–1,280 px.
- The Developments list shows "Packages: Unavailable" for every row, legacy included. This is pre-existing and not Slice 7A.

**Restoration.** The servers were stopped. The local Vite configuration, sign-in stub and launch configuration were removed. Activation was returned to off. All S7A local fixtures were removed in one guarded transaction (developments `dev-s7a-%` with their packages, orders, suppliers, terms, budget authority, CVR period, certificates, variation records and audit rows, plus the eight seeded cost codes). Afterwards the 078 markers were true and no triggers were disabled.

### 18.5 Verification (sequential, guarded `buildlite_test`)

**Server**
- PO-001 suites (10 files): 139/139 passed, exit 0, no unhandled errors. This includes the certificate safeguard test; the grouping suite is 18/18.
- TEST-002: 16 tests, 13 passed, 0 failed, 3 todo, exit 0.
- PO-001 plus TEST-002 together: 155 tests, 152 passed, 3 todo. The earlier figure was 151 + 3 todo; the difference is the new safeguard test.
- Related route and Variation Account suites (`packageRoutes`, `poApprovalPackage`, `purchaseOrderTenantNumbering`, `paymentCertificateRoutes`, `variationOnlyCertificate`, four `variationAccount*`, `criticalApplicationContainment`): 123 tests, 122 passed, 1 failed (exit 1).
  - The failure is `paymentCertificateRoutes` test 27 ("A reason is required to change an already recorded contractual valuation date"). It fails identically on a clean f94337a checkout, so it is pre-existing and not repaired here.
  - That run re-applies older migration SQL and leaves three guards disabled, as before. The 078 state was restored and re-verified afterwards.
- An earlier PO-001 run in this session failed at fixture cleanup because the S7A local fixtures (contract packages, a submitted certificate's immutable deadline snapshot, and Variation Account items) were still present. The suites passed once those fixtures were removed. Results from the polluted run are not evidence.

**Client**
- Focused suites (16 files): 139/139 passed, exit 0. They include `POForm.supplierOrderType` 13/13, `PackageVariationsWorkspace` 21/21, `developmentPackageTableDisplay` 6/6, `PackageVariationGroups`, `CumulativeCertificateVariations`, `ContractAccountSummary`, `cvrEngine.contractAccount`, `contractPackageGrouping`, `SubcontractPackage*` and `cvrEngine*`.
- Full client run in main: 336 files and 2,631 tests; 8 tests failed in 6 files.
  - Seven of the failures, in five files, fail identically on a clean f94337a checkout.
  - The eighth (`hawthornRecoveryFixture`) belongs to untracked, unrelated material in main and fails on a stale manifest.
  - None relates to Slice 7A.

### 18.6 Migration implications

Slice 7A adds migration **079** (`server/migrations/079_application_variation_grouping.sql`), Category B (routine additive), authorised for local implementation and testing only (§18.8). It has not been run against any hosted system. The hosted frontier stays 075, and a future release would carry 076–079 together under the Technical Operations Manual section 8 procedure, after separate release approval. No further migration may be added without separate approval.

### 18.7 Blockers, retained requirements and next steps

**Blocker resolved:** the application variation line ↔ group linkage (§18.3) is corrected by migration 079 and atomic grouping (§18.8). Slice 7A carries no open blocker; it awaits independent Codex review.

**Retained for Slice 7B and release:**
- TEST-002 S25, the remaining S4 combined-credit workflow, and S24 activation / API-bypass completion;
- direct multi-code payment-application allocation;
- a Draft-certificate UI control to record a free-standing contractor application variation line (§18.8 limitation);
- governed recovery attribution;
- capability-aware rollback, now including 079 (§18.8);
- the mandatory guarded read-only hosted inventory of historical certificate evidence and of contradictory CE/VA linkages;
- integrated browser acceptance, including certificate submission and approval, the matrix extension for a joined order, and the remaining Slice 4 / 5 disclosures not yet exercised;
- full hosted Valhalla UAT.

**Product Owner choices: decided (3 December 2026) and implemented in §18.8:**
- the per-line PO code picker offers development-established codes only (including zero-budget CVR codes), with server enforcement and governed onboarding for other codes (*superseded for procurement on 7 December 2026, §20*);
- the multi-code variation form must be usable at about 1,000–1,280 px, without a wider redesign.

The Developments list's "Packages: Unavailable" is recorded against existing evidence as pre-existing; it is not a Slice 7A defect.

CE-003 remains a commercial launch requirement, with discovery after PO-001. Hosted activation stays off, both notice dispatch suspensions stay enabled, Wave C3 stays paused, and contractual notice Slice 4 stays outside scope.

### 18.8 Linkage correction: migration 079 and atomic application-line grouping (3 December 2026)

The Product Owner confirmed that the duplicate assessment in §18.3 is material and authorised migration **079** for **local implementation and testing only** (not hosted). The underlying relationship is fixed; there is no submission-only blocker in its place. §18.3 records the original defect; this section supersedes its proposal and the interim alternative.

**Relationship design (`server/migrations/079_application_variation_grouping.sql`)**
- `subcontract_payment_application_variation_lines` gains two nullable foreign keys: `variation_group_claim_id` (the specific append-only group claim the line evidences) and `variation_group_id` (its permanent group). Existing rows stay NULL.
- **Why the claim and the group.**
  - The claim reference fixes which claim revision the line settles. The claim's allocation sets and allocations stay reachable through it, so the original claim and its accepted allocation remain traceable after later revisions.
  - The group reference makes "one grouped line per application per group" enforceable and lets the database prove claim–group consistency.
  - Neither moves money: the group stays non-financial and there is no parallel ledger.
- **Explicit state.** A fourth reconciliation state, `grouped`, is added. The two 034 CHECK constraints are widened, NOT VALID then VALIDATE (every existing row satisfies them):
  - `grouped` requires the group and claim and **no** Variation Account item;
  - `matched` / `unresolved` / `new` require no group linkage.

  A line is single-code matched or grouped, never both.
- **Exclusivity.** A partial unique index on the claim (one line per claim) and a partial unique index on (tenant, application, group).
- **Integrity trigger** `guard_application_variation_group_linkage()`. This is a new trigger; the 034/043 guard is not redefined. It enforces:
  - the claim belongs to the same tenant, its group to the same tenant and package, and the claim to the stated group;
  - the claim's source is this line's recorded application's certificate (`payment_application`);
  - the claim equals the line's cumulative claim;
  - a matched line can never become grouped, so no Variation Account match is silently detached;
  - once grouped, the line's state, linkage and claim values cannot be changed, cleared or re-matched. Correction is a later governed claim, never an unlink.

  The 043 guard still confines changes to a recorded application on a Draft certificate.
- **Classification: Category B (routine additive), confirmed from the DDL.**
  - Two nullable columns are added without defaults.
  - Two CHECKs are widened; existing rows already satisfy them.
  - Two partial unique indexes are built over all-NULL columns.
  - One new trigger is added.
  - There is no backfill, conversion or rewriting of locked evidence, and the migration is transactional.
  - Applied twice to the guarded test database (idempotent); both CHECKs validated, and 078 markers true before and after.
- **Capability-aware rollback.**
  - A pre-079 API never writes the new columns or state, so rolling the API back is schema-compatible.
  - Once grouped lines exist, a pre-079 API would show them as unmatched again (it filters only on the item). Any attempt to reconcile them is refused by the 079 trigger, so no duplicate liability can arise, but the grouped view is lost until re-release.
  - Removing 079 itself would discard linkage evidence and is not a routine rollback.
  - The test setup re-applies 079 when its marker, trigger or widened CHECK is missing or the trigger is disabled. One existing suite's teardown disables all user triggers on the lines table and re-enables only its own guard by name.

**Atomic operation (`variationGroupRepository.saveGroup`).** In certificate mode, `claim.applicationVariationLineId` makes one governed transaction under one durable request ID do all of the following:
1. establish or amend the group;
2. record the claim from the line (contractor reference and, for a new group, description default from the line);
3. allocate it;
4. assess the lines on the Draft certificate;
5. resolve the line as `grouped` against that claim, with an append-only `grouped` audit row.

This is not a client-side loop.
- **Lock order:** package fence, then the Draft certificate, then the line `FOR UPDATE`. This is the same order the ordinary reconcile route uses, so a concurrent single-code reconciliation and the grouping serialise: one wins and the other is refused.
- The line must be unresolved, on the recorded application of the claim's Draft certificate, and of this package.
- The claim must equal the line's cumulative claim (409 `application-line-claim-mismatch`).
- Any failure rolls everything back, leaving the line unresolved with no audit and no group.
- Exact replay returns the original result; a changed payload under the same ID is refused (409 `request-conflict`). Stale group versions are refused as before.

**Alternative routes inspected and closed:**

| Route | Result for a grouped line |
|---|---|
| `…/variation-lines/:line/assess` (new VA, existing VA, formal source) | 409 "resolved into CV-xxxx (claim n)", nothing written |
| `…/variation-lines/:line/match`, `/create-variation` | 409 |
| `…/confirm-contractor-position` | 409 |
| Draft certificate "Existing claim recovery" panel (calls the assess route) | the server refuses with 409; the panel no longer offers a grouped line (client filter, found in browser acceptance) |
| `POST …/variation-assessments` with the line | 400: the line has no VA item |
| cumulative register save on a group line whose application claim is grouped | 409 "record its claim and assessment through the variation group", so no second claim line is created |
| direct SQL detach, re-match or claim edit | refused by the 079 trigger |
| payment-discovered conversion | no route takes an application line, and none was found |

- The cumulative register lists grouped lines under `groupedClaims` with their group reference and claim sequence, not under `unmatchedClaims`.
- Legitimate later claims are unaffected: a later application's line is grouped as the next claim of the same group.
- There is no fuzzy matching on description or amount.

**Reproduction and corrected outcome** (DB test "Slice 7A linkage reproduction…"):
- **Setup.** One application line CV27 of £18,500. The QS groups it into CV-0001:
  - lines VA-0001 (5510) and VA-0002 (5530);
  - allocation £6,500 / £12,000;
  - assessments £6,500 / £9,000 = £15,500.
- **Persisted relationships.** The line is `grouped`, references the group and claim 1, and has no VA item. Claim 1 is £18,500, `payment_application`, from the certificate, CV27. The allocation rows are VA-0001 £6,500 and VA-0002 £12,000. The audit reads `recorded` then `grouped`.
- **Alternative routes.** Every route above is refused, with unchanged counts and one application line.
- **Certificate and CVR.** Locked certificate gross £15,500, retention £775, net £14,725. EFC is 5510 £456,500 and 5530 £162,000. **Never £31,000.**

**Scenarios covered by DB tests:**
- grouping into an existing group (claim 2, with the manual claim 1 kept);
- claim-only (no allocation or assessment manufactured; description and reference default from the line);
- later allocation with a partial assessment (£2,000) and an explicit zero (rejected);
- failed-transaction rollback;
- claim mismatch;
- a line without its certificate's claim (400);
- the same application's second line into the same group (409);
- regrouping a grouped line (409);
- a matched line (409, match kept; trigger refuses regrouping);
- cross-package line or certificate (404; trigger refuses cross-package linkage);
- a submitted certificate (409 `certificate-not-editable`);
- **concurrency** in both orders, forced through a held package lock: grouped first gives 201 / 409, single first gives 200 / 409, with one assessment per line;
- a later certificate's revised cumulative claim of £20,500:
  - line 2 is grouped as claim 2, allocated £6,500 / £14,000;
  - claim 1 keeps line 1 and its original £6,500 / £12,000 allocation;
  - the locked line 1 is immutable;
  - certificate 2 assesses drainage +£3,000;
  - VO formalisation of the roads line continues;
- **single-code parity:** on a legacy package the ordinary reconcile still matches the line, and grouping is refused.

**Lifecycle and authority semantics preserved.** Draft-only, the submitted and locked protections, isolation, the package fence, replay, ordinary VA administration, claim vs assessment, explicit zero and rejection, signed cumulative assessment, formal and exceptional Payment Authority, Additional vs Replaces, credit retirement, frozen attribution and the separate gross and recovery schedules are all unchanged. A claim or allocation confers no authority to certify.

**Product Owner decision: multi-code order and variation pickers.** *The order-picker and order-save parts below are superseded by the 7 December 2026 procurement eligibility decision (§20); the variation allocation gate is unchanged.*
- New `GET /api/po/development-cost-codes?developmentId=` lists the codes established in the development:
  - its budget authority lines;
  - its CVR cost-code members, including zero-budget codes;
  - codes on its approved orders.

  Never every company code. A printed code shared by two active records is not offered.
- The PO form's per-line picker ("Split across cost codes") offers only these codes, with codes already on the order first. A note directs other codes to the development's CVR cost codes (governed onboarding).
- **Server enforcement** on `POST /api/po` and `PUT /api/po/:n`. An order is split when its header and lines carry two or more distinct codes. Each line code other than the header must then be established, otherwise 409 `cost-code-onboarding-required`, and nothing is saved.
- **Unaffected:**
  - single-code orders and the header code (initial development code establishment);
  - orders without a development (job-based);
  - draft orders created before this rule (approval is unchanged).
- The variation allocation picker already offered only development codes (`availableCodes`, server-enforced by `resolveGovernedCode`). Its second group was mislabelled "Other company cost codes…" and now reads "Other cost codes established in this development".

**Product Owner decision: multi-code variation form at about 1,000–1,280 px.**
- Each section spans the full form width.
- Cost-code rows wrap their fields (and below 1,100 px place Remove on its own row).
- Wide tables scroll inside their own section, never the page.
- There is no wider responsive redesign.

**Client.**
- In a Draft certificate the panel lists "Application lines awaiting reconciliation", each with "Group across cost codes".
- The form offers "From the contractor's application". The claim is then the line's cumulative claim (read-only), with a note that saving resolves the line.
- Lines already grouped are shown "resolved into CV-xxxx (claim n)" and are not offered.
- The register's unmatched notice points to this route.
- The "Existing claim recovery" panel (`LegacyCertificateVariationEvidence`) excludes grouped lines from its unresolved list.

**Browser acceptance (§11)**: real client (Vite from main) and real local API (worktree code) against the guarded `buildlite_test` database, local sign-in stub only, no shims or simulated responses; fresh fixture run QH24 created through the real routes (seven-code groundworks order S7AQH24-4 £2,000,000 with label-form codes, opening budget, matrix, Draft Certificate 1); activation on for the run and returned to off.

| Step (actual navigation) | Result |
|---|---|
| **§9** New Purchase Order → supplier and development S7A-QH24-1 → "Split across cost codes" → line picker | Offers only 5110, 5120, 5510, 5520, 5530, 5571, 5580 (the development's established codes); 5590 and other company codes absent; the onboarding note is shown |
| Developments → S7A Linkage Groundworks → Packages → Open package → Certificates → Certificate 1 → Stage 1 | Application APP-S7A-01 recorded, current-period gross £18,500 (Saved · Revision 1) |
| Application variation line CV27 £18,500 | Recorded through the real `POST …/variation-lines` API on the running server. The Draft certificate has **no UI control that records a free-standing unmatched line** (the register's "Add variation" matches immediately; the legacy capture form is reachable only in recovery mode); disclosed as a limitation |
| Stage 3 Variations | "Application lines awaiting reconciliation: CV27 · Additional drainage and road works · £18,500.00 — Group across cost codes"; register notice "1 existing claim(s) need matching" |
| **§10** Group across cost codes at **1,280 px** and **1,000 px** | Description and contractor reference prefilled from the line; claim read-only £18,500 with the resolution note; at 1,000 px the form is 616 px wide, its scroll width equals its width, the page has no horizontal overflow and Remove wraps to its own row |
| Group: 5510 / 5530, forecast £6,500 / £12,000, allocation £6,500 / £12,000, assessment £6,500 / £9,000, basis → Save variation | "CV-0001 saved"; "CV27 … resolved into CV-0001 (claim 1)"; VA-0001 5510 £6,500 and VA-0002 5530 £12,000 allocated; the awaiting list and the "need matching" notice are gone |
| Persisted (guarded read) | One line, CV27, `grouped`, group and claim set, no VA item; claim 1 £18,500 `payment_application` from this certificate, reference CV27; audit `recorded` → `grouped`; exactly two Draft assessments |
| **Alternative route 1:** register row VA-0001, claim to date £6,500 → Save row | Refused: "VA-0001 is a line of a variation group whose application claim is resolved against the group. Record its claim and assessment through the variation group; nothing has been saved." |
| **Alternative route 2:** Existing claim recovery → CV27 → New / unapproved, £15,500 → Save QS assessment | Refused by the server: "This application variation line is resolved into CV-0001 (claim 1)… Nothing has been saved." Assessment stays £15,500. **Defect found:** the recovery panel still offered the grouped line; corrected (client filter excludes grouped lines, with a focused test) and re-verified after reload: "No unmatched application evidence." |
| Stage 4 Reconcile (certificate breakdown) | Application £18,500; variation assessments +£15,500; gross £15,500; retention (5%) −£775; net £14,725; difference −£3,000; "£15,500 requires commercial approval". **Never £31,000** |
| CVR → Create P01 → Worksheet | 5510 budget £450,000, committed £450,000, change exposure £6,500, **EFC £456,500**; 5530 £150,000 / £150,000, exposure £12,000, **EFC £162,000**; totals committed £2,000,000, uncommitted £30,000, change exposure £18,500 (counted once), EFC £2,048,500 |

**Restoration:** servers stopped; local Vite configuration, sign-in stub and launch configuration removed; activation off; the QH24 fixtures (development, package, order, supplier, terms, budget authority, CVR period, certificate, application, line, group, claims, allocations, assessments, audits and the eight seeded cost codes) removed in one guarded transaction; afterwards 078 markers true, no disabled triggers, and every 079 marker true. The viewport was reset.

**Verification (sequential, guarded `buildlite_test`)**
- **Server.** PO-001 suites (10 files) plus TEST-002: 160 tests, 157 passed, 0 failed, 3 todo, exit 0, with no unhandled errors. The grouping suite is 24/24, including the linkage reproduction, the scenario test, concurrency in both orders, later revision and legacy parity, and the picker decision.
- **Related suites** (`packageRoutes`, `poApprovalPackage`, `purchaseOrderTenantNumbering`, `paymentCertificateRoutes`, `variationOnlyCertificate`, four `variationAccount*`, `criticalApplicationContainment`): 123 tests, 122 passed, 1 failed (exit 1). The failure is the pre-existing `paymentCertificateRoutes` test 27, unchanged from §18.5.
  - During this work the picker rule first failed six `purchaseOrderTenantNumbering` tests (a blank header was read as a split). It was refined (≤ 1 distinct code, or no development, is outside the rule) before the recorded run.
- **Migration state.** 078 markers and the 079 function, enabled trigger, widened CHECKs and both indexes were verified before and after each run. One related suite's teardown disables every user trigger on the lines table, and `paymentCertificateRoutes` re-applies pre-078 bodies, so the 078 state was restored and 079 re-applied after the related run. Afterwards no trigger was disabled.
- **Client.**
  - Focused set (17 files, including `PackageVariationGroups`, `CumulativeCertificateVariations`, `POForm.supplierOrderType`, `PaymentCertificateVariationsWorkspace` and `PackageVariationsWorkspace`): 177/177, exit 0.
  - Full run in main: 336 files and 2,636 tests; 8 failed in 6 files (exit 1). These are the seven baseline failures confirmed on f94337a in §18.5, plus the untracked `hawthornRecoveryFixture`.
- **Tooling.** No run overlapped another: database suites ran with `--test-concurrency=1`, and browser acceptance and fixture cleanup ran only after the suites finished.

**Limitations.**
- The Draft certificate has no UI control to record a free-standing contractor application variation line (§18.8 browser acceptance), so CV27 was recorded through the real API. A control is retained for Slice 7B.
- The certificate was not submitted or locked in the browser; the locked outcome is covered by the DB-backed reproduction.
- The picker rule checks codes as established at save time. A draft order created before the rule is not re-validated at approval.
- The hosted frontier is unchanged (075), and 076–079 await a separate release decision.

**Changed-file inventory (Slice 7A complete, uncommitted in main).**
- New: `server/migrations/079_application_variation_grouping.sql`, `server/services/developmentEstablishedCostCodes.js`, `server/test/po001VoRegularisationCostCode.test.js`, `client/src/components/ContractAccountSummary.jsx` (+ test), `client/src/components/ContractPackageJoinChoice.jsx`, `client/src/cvr/cvrEngine.contractAccount.test.js`, `client/src/payments/contractPackageGrouping.test.js`.
- Server: `routes/packageRoutes.js`, `routes/poRoutes.js`, `services/applicationVariationRepository.js`, `services/certificateVariationWorkflow.js`, `services/contractPackageIdentity.js`, `services/cumulativeCertificateVariations.js`, `services/packageRepository.js`, `services/paymentDiscoveredRepository.js`, `services/variationGroupRepository.js`, `test/integrationTestSetup.js`, `test/po001ContractPackageIdentity.test.js`, `test/po001VariationGrouping.test.js`.
- Client: `api/packages.js`, `components/CostCodeSelect.jsx`, `components/CumulativeCertificateVariations.jsx` (+ test), `components/DevelopmentOverview.jsx`, `components/LegacyCertificateVariationEvidence.jsx`, `components/POForm.css`, `components/POForm.jsx`, `components/POForm.supplierOrderType.test.jsx`, `components/PackageVariationGroups.jsx` (+ test), `components/PackageVariationsWorkspace.jsx` (+ test), `components/PaymentCertificateVariationsWorkspace.test.jsx`, `components/SubcontractPackageOverview.jsx`, `cvr/cvrEngine.js`, `developments/developmentPackageTableDisplay.js` (+ test), `payments/packageKeyMigration.js`, `payments/subcontractOrders.js`, `styles/po-module.css`.
- Documentation: this addendum, `CURRENT_STATE.md`, `PROJECT_SPINE.md` and the dated UAT supplement. Master Improvement Register v1.1 is unchanged.

### 18.9 Codex review: STOP for one P1, and the approval-time eligibility correction (3 December 2026)

**Accepted by Codex (not reopened):**
- persisted contractual membership, separate contractual accounts, pending join intent, joining and exact terms identity, and frozen membership;
- client multi-code fallback safeguards;
- 079's additive Category B classification, grouped-line exclusivity and immutable linkage;
- atomic rollback, concurrent reconciliation and replay;
- Draft-only certificate writes, certificate submission locking and historical replay;
- client operation and retry ownership.

Codex reproduced the duplicate-assessment correction independently: claim £18,500, gross £15,500, retention £775, net £14,725; a later reconciliation returns 409, and an identical replay creates nothing. It confirmed S14 (commitment £2,075,000; 5571 £115,000; 5580 £110,000; System Forecast £2,095,000). Its own runs: 16 maintained server tests and 145 client tests, both exit 0; 079 executed twice in a rolled-back transaction; 078/079 markers and enabled triggers verified; diff check passed.

**P1 (Codex): development cost-code eligibility bypassed at approval.**
- The §18.8 picker rule ran only when an order was saved.
- A multi-code Draft saved before the rule, with established 5510 and unestablished 5590, could be submitted and approved into a new contractual package.
- 5590 then appeared established through the newly approved order: the approval established the code that should have refused it.

**Reproduction, run first on the pre-correction code** (the three corrected source files were temporarily replaced by the pre-correction copies in main, then restored byte-identical):
- **Setup:** the TEST-002 groundworks development with seven established codes, 5590 not established; the order pending approval as the pre-correction request-approval left it.
- **Pre-correction result:** approve **200**; a new governing contractual package; one membership; two frozen order lines; a terms binding; one APPROVED history entry; 5590 listed as established. The test failed (exit 1).

**Product Owner decision.**
- New contractual multi-code commitments must meet governed development cost-code eligibility at approval.
- An approval must not establish an otherwise ineligible code and so satisfy its own check.
- Single-code establishment, legitimate legacy workflows, historical approved evidence, frozen evidence, zero-budget established codes and governed onboarding are preserved.

**Correction (no migration).** It reuses the existing canonical eligibility service (`developmentEstablishedCostCodes`).
- **Self-exclusion.** `establishedCodes(..., { excludePoNumber })` removes one order's own evidence. `assertOrderCodesEligible` applies it to the candidate order, so the order can never count toward its own eligibility.
- **Authoritative check.** It is inside `approveContractPackage`, the only contractual approval path, and covers both a new account and a join. It runs after the existing canonical line freeze (so existing refusal reasons keep precedence) and before any package, membership, frozen-line or package-order write.
  - The order is already marked Approved inside the approval transaction at that point, so the self-exclusion is what stops it satisfying its own check.
  - A refusal is a 409 with reason `cost-code-onboarding-required` and `detail.costCodes`.
  - The whole approval transaction rolls back. The order stays Issued / Pending, with no APPROVED history, package, membership, frozen lines, terms binding or newly established code.
- **Early check at request-approval**, for contractual submissions only. It refuses before the order leaves Draft, and the recorded intent rolls back with the transaction.
  - It leaves a code with no unique active Company Cost Code to the existing canonical gate at approval, so that gate's actionable reason is unchanged.
  - Approval-time revalidation remains mandatory.
- **What counts as established** is unchanged and authoritative: posted budget authority lines, CVR cost-code membership (zero-budget included), and other approved orders of the same tenant and development.
  - Drafts and pending orders never count, and nor does the candidate itself.
  - The queries are tenant- and development-scoped.
- **Unchanged:** the save-time rule, PO numbering and the approval architecture. Locking, joining, terms identity, exclusivity and replay safeguards are untouched, and an already completed approval still replays as 200 with nothing further recorded.
- **Messages name the codes and the route.** Example at approval: "Cost code 5590 is not yet part of this development. Add it to the development's CVR cost codes (governed onboarding), or reject the order and amend those lines onto its header code. The order has not been approved: no package, membership or commitment was recorded."

**Independent expected versus actual (corrected code)**

| Scenario | Expected | Actual |
|---|---|---|
| Codex reproduction (pending, 5510 + 5590) | refused; nothing committed; 5590 unestablished; actionable message | 409 `cost-code-onboarding-required`, `costCodes: ['5590']`; Issued / Pending; 0 APPROVED history, packages, memberships, package orders, frozen lines, terms bindings; 5590 not listed |
| Candidate satisfying its own check | impossible | inside a rolled-back transaction with the order marked Approved: unexcluded evidence lists 5590; excluded evidence does not; `approveContractPackage` refuses (409) |
| Other unapproved orders on 5590 (a Draft and a pending order) | do not establish | not counted; the order is still refused |
| Fresh submission of an ineligible order | refused early | 409 at request-approval; stays Draft; no intent recorded |
| Governed onboarding of zero-budget 5590, then approval | approves | 200, a new governing account; a replay returns 200 with one APPROVED history entry, one package and one membership |
| Join with an unestablished code | refused at submission and approval | 409 at both; no membership added to the account |
| Join with established codes | unchanged | 200, role `joined`, same account |
| New account with established codes | unchanged | 200 |
| Eligibility withdrawn between submission and approval | approval revalidates | submission 200; approval 409; nothing committed |
| Development and tenant isolation | no cross-establishment | 5590 onboarded in another development, and an approved order of another tenant naming this development, establish nothing here (409) |
| Single-code initial establishment (empty development) | unchanged | 200; the approved order establishes 5520 |
| Historical approved order with 5590 | not invalidated | stays Approved with its lines; replay 200; its codes still count as approved evidence in its development |
| Legacy approval (activation off), multi-code | legacy route unchanged | 200; legacy package; no contractual commitment |
| S14 joined-order commitment (`po001ContractPackageIdentity`) | unchanged | passes (£2,075,000; 5571 £115,000; 5580 £110,000) |

**Production-shaped fixtures.** The PO-001 suites previously approved seven-code contractual orders in empty developments, which the save-time rule already prevents in production. A shared helper (`server/test/helpers/developmentCodeEstablishment.js`) now establishes a multi-code fixture order's codes through governed CVR cost-code membership on one open Draft period before submission, and removes it at teardown.
- It is wired into the draft-insertion helpers of `po001VariationGrouping`, `po001ContractPackageIdentity`, `po001CertificateAttribution` and `po001MixedValuation`.
- The grouping suite's `onboardCode` now reuses the development's open period.
- No expected value changed.

**Verification (sequential, guarded `buildlite_test`):**
- Targeted run: all ten PO-001 suites, TEST-002, `poApprovalPackage`, `purchaseOrderTenantNumbering`, `criticalApplicationContainment` and `rbacIdentityFoundation`. Result: 216 tests, 213 passed, 0 failed, 3 todo; exit 0; no unhandled errors. The grouping suite is 26/26, including the two new P1 tests.
- An intermediate probe that also applied the check to legacy multi-code approvals failed S24 and the unestablished fixtures (64 of 154). The check was confined to contractual approvals, and the fixtures were made production-shaped, before the recorded run.
- 078 markers and every 079 marker were true before and after, with no disabled triggers.
- No onboarding periods were left behind. 38 `C6` orders created on 2–3 December before this work remain in the test database, untouched.
- Full server and client regression programmes were not repeated (client code is unchanged by this correction).

**P2 (Codex), dormant VO payment-discovered regularisation: a pre-exposure requirement, not a Slice 7A blocker.**
- `linkPaymentDiscoveredRegularisation()` enforces canonical cost-code compatibility, and different canonical identities are rejected. It does not establish a specific formalisation relationship, a corresponding amount or a direction.
- The branch has no production caller and is not exposed. Before any future exposure it must require:
  - reliable source-line identity;
  - a formalisation relationship;
  - amount and direction compatibility;
  - appropriate authority and substitution safeguards.
- No wider regularisation workflow was implemented.

**Limitations**
- With activation off, a multi-code order keeps the legacy approval route unchanged (S24 legacy compatibility). It forms no contractual commitment, but its approved line codes count as approved-order evidence for that development, as before this correction. Restricting legacy approvals is a Product Owner decision; it was not made here.
- Eligibility is read inside the approval transaction. A concurrent governed onboarding that commits first legitimately makes a code eligible. Withdrawal of membership between submission and approval is caught by the revalidation.

**Slice 7B requirements retained (mandatory):**
- a Draft-certificate application variation entry UI;
- a complete payment-application workflow without manual API intervention;
- TEST-002 S25, the remaining S4 and S24;
- governed recovery attribution;
- capability-aware rollback through migration 079;
- the remaining integrated browser acceptance;
- the mandatory guarded read-only hosted certificate-history inventory before the new rounding methodology is deployed;
- a hosted inventory of contradictory CE/VA cost-code linkages;
- full independent hosted Valhalla UAT.

CE-003 (proactive responsibility and contra-charge recovery) remains a commercial launch requirement, with focused discovery after PO-001.

**Files changed by this correction (all within the existing Slice 7A set, plus one new test helper):**
- `server/services/developmentEstablishedCostCodes.js`;
- `server/services/contractPackageIdentity.js`;
- `server/routes/poRoutes.js`;
- `server/test/po001VariationGrouping.test.js`, `po001ContractPackageIdentity.test.js`, `po001CertificateAttribution.test.js`, `po001MixedValuation.test.js`;
- new `server/test/helpers/developmentCodeEstablishment.js`;
- this addendum, `CURRENT_STATE.md`, `PROJECT_SPINE.md` and the dated UAT supplement.

No migration was added.

### 18.10 Codex final GO, commit and closeout (3 December 2026)

Codex issued final GO for Slice 7A. All material findings are resolved.

**Final P1 verification (independent):**
- approval returns 409 `cost-code-onboarding-required`;
- 5590 remains unestablished and the order remains Issued/Pending;
- rollback is complete: no successful approval history, terms binding, package, membership, package-order link or frozen lines survive the refusal;
- the candidate order cannot establish its own eligibility;
- new accounts and joins with established codes succeed;
- eligibility withdrawn after submission is detected;
- governed zero-budget onboarding permits a later approval;
- tenant and development isolation hold;
- ordinary single-code establishment, historical approved evidence and replay are preserved;
- contractual submissions cannot fall back to legacy when activation is suspended;
- genuine legacy compatibility is preserved.

**Independent evidence:** 13/13 focused maintained tests and 1/1 separate independent reproduction, both exit 0, with no unhandled errors. The relevant 078/079 markers and triggers are intact, no user triggers are disabled, and the diff check passed. S14 is independently preserved: commitment £2,075,000; 5571 £115,000; 5580 £110,000; System Forecast £2,095,000. All earlier accepted Slice 7A findings remain accepted (integration, migration 079, application-line linkage, duplicate assessment, certificate lifecycle, financial parity, client recovery).

**Committed and pushed** on `buildlite-V1-1` (48 files: implementation, migration 079, tests and documentation). It is not deployed: hosted `068a935`, hosted frontier 075, development frontier 079. Migration 079 remains Category B. Activation is off.

**Next development assignment: Slice 7B (not started).** Mandatory scope:
- the Draft-certificate application variation entry UI;
- a complete multi-code payment-application workflow without manual API intervention;
- governed recovery attribution;
- TEST-002 remaining S4 combined-credit workflow;
- TEST-002 S24 activation / API-bypass acceptance, including legacy-to-contract transitions;
- TEST-002 S25 capability-aware rollback through migration 079;
- remaining integrated browser acceptance: valuation-basis disclosures, matrix extension, certificate breakdown, pro-rata allocation, and certificate submission and locking.

**Retained release requirements:** a guarded read-only hosted certificate-history inventory before deploying the new rounding methodology; a hosted inventory of contradictory CE/VA cost-code linkages; controlled migration and deployment; full independent hosted Valhalla UAT.

The dormant VO / payment-discovered regularisation branch stays unexposed pending source-line identity, a formalisation relationship, amount and direction compatibility, and authority and substitution safeguards. The accepted genuine legacy compatibility decision is preserved, subject to complete S24 acceptance. CE-003 (proactive responsibility and contra-charge recovery) remains a commercial launch requirement, with focused discovery after PO-001.

## 19. Slice 7B implementation record: workflow completion and release readiness (3–4 December 2026; Codex final GO; committed and pushed on buildlite-V1-1 (§19.15); not deployed)

Baseline `e7c17da` (Slice 7A, development frontier 079). The hosted application stays `068a935` at frontier **075**. **No migration was added**: the development frontier stays 079, and no material architectural change was needed. Nothing was committed, pushed, deployed or migrated. Hosted activation stays off, both notice-dispatch suspensions stay enabled, and Wave C3 stays paused. No CE-003 discovery was undertaken.

### 19.1 Application variation entry in the Draft certificate (workstream A)

`ApplicationVariationLineEntry` is mounted in Stage 3 (Variations) of a Draft cumulative certificate. It needs `variation_account.create` and the current application revision.
- **Record a line.** The QS records the contractor reference, the description, and the cumulative amount claimed to date; the amount previously claimed defaults to 0. "This claim" is derived in integer pence.
  - The client refuses a blank description, malformed numbers, or a reference already on this application (case-insensitive). The message names the existing resolution, and nothing is recorded.
  - Recording uses the existing `addApplicationVariation` service and route. There is no new ledger, and no CE or VO is required.
  - The button is disabled while a save is in flight, so a double click records once. An uncertain response asks the QS to check the lines before recording again.
- **Show state.** Each line shows Awaiting reconciliation, Matched to VA-xxxx, or Grouped into CV-xxxx (claim n).
  - The table reloads whenever the certificate's reconciliation evidence changes, through either route (grouping or Existing claim recovery). A part-typed entry is kept.
- **Reconcile.** Single-code reconciliation uses the existing Existing claim recovery route. Multi-code grouping uses the existing 7A "Group across cost codes" action in `PackageVariationGroups`. Allocation and assessment happen in the certificate, as before.
  - All 079 safeguards are unchanged: atomic linkage, a single resolution, Draft-only, and refusal of re-reconciliation.
  - Zero, rejection and signed semantics are unchanged.
  - Claim-only remains possible.

### 19.2 Governed recovery attribution (workstream B)

- **Picker.** On a multi-code contractual account, the CE drawer offers "Recovery cost code (this subcontract account)". It lists only that account's canonical codes, from GET `/api/packages/:packageId/account-cost-codes`, which uses the active client.
  - There is no default. The display code is never selected silently.
  - The selection is recorded server-side as `costCodeSelection.provenance = explicit`. Client-sent selection fields stay server-owned and are stripped.
- **Unselected recoveries.**
  - A multi-code recovery created without a selection records no cost code (`""`) and cannot be certified. The existing Slice 5 attribution blocker reports it.
  - On update, an existing explicit code is kept. A display code is never adopted.
  - A selection outside the account returns 409 `recovery-cost-code-outside-account`.
  - Linked recoveries follow the same rules.
- **Actionable message.** In view mode the drawer shows the confirmed code. Otherwise it reads "Not confirmed. Edit this draft to select the cost code…". For a non-editable event it says why the event cannot be certified.
- **Single-code and legacy accounts** keep their code exactly as before, with no picker. Single-code stays simple.
- **No history is invented.** Existing approved recoveries without a selection are not re-attributed; this is the accepted Slice 5 behaviour.
- **Defect found and corrected during browser acceptance.** The client server-mapper (`normalizeServerCommercialEvent`) dropped `costCodeSelection`. A recovery explicitly attributed to 5520 was therefore shown as "Not confirmed" in the drawer.
  - The mapper now keeps the server evidence.
  - Mapper test added. The earlier drawer tests had passed only because they used hand-built events, not the server shape.

### 19.3 TEST-002 S4 combined credit workflow (workstream C): complete

DB test "Slice 7B S4" in `po001VariationGrouping.test.js`. It uses real certificate saves, submission, approval with exceptional Payment Authority, lock, a signed ordered-work correction, credit retirement, and a governed recovery, all through the real routes. Its literals are independent.

| Certificate | Expected | Actual |
|---|---|---|
| c1 | 210,000 / 10,500 / 199,500; by code 5510 90,000, 5520 70,000, 5110 50,000 | equal |
| c2 | 351,000 / 17,550 / 333,450, with VA-0002 6,000 under exceptional PA | equal |
| c3 (S4 literals) | gross 151,000, retention 7,550, net 143,450 | equal |
| c4 (combined) | gross 9,000, recovery −3,000, retention 450, net 5,550 | equal |

**c3 detail:**
- By code: 5510 60,000, 5520 −2,000, 5110 −5,000, 5120 68,000, 5530 30,000.
- Cumulative 712,000, by code 260,000 / 154,000 / 120,000 / 148,000 / 30,000. Cumulative retention 35,600.
- Signed correction −5,000 frozen in the source-authority snapshot (prior positive 555,000; unsupported 0).
- The credit retirement touches only VA-0002, leaving effective PA £4,000.

**c4 detail:**
- Plot 25 is restored (+5,000), with VA-0001 at 4,000 under VO authority and a recovery of −3,000 explicitly on 5520.
- Snapshot: prior positive 708,000, restored 5,000, positive 5,000, excess 0.
- Combined cumulative by code: 5510 264,000, 5520 151,000, 5110 125,000, 5120 148,000, 5530 30,000. The CVR certified value matches.

The fixture status moves S4 from partial to **executable**.

### 19.4 S24 activation and suspension (workstream D): complete

- **Mechanism.** GET/POST `/api/packages/contract-activation`. The POST requires `company_settings.manage` (manifest).
  - The actor comes from the authenticated principal; a forged actor or `clientId` in the body is ignored.
  - A reason is required. Unchanged state returns 409. An exclusive advisory lock is held.
  - Each change is recorded in the existing append-only `package_contract_activation_events`. The default is off.
- **UI.** Administration › Company › Subcontract Accounts (`ContractActivationPanel`) shows the status, the reason field, and the attributed history (name, user id, role, reason, time). Only managers see the history and the control.
- **Suspension** stops new contractual accounts and joins only.
  - A pending contractual order returns 409 `contract-activation-off`, with nothing committed. There is no legacy fallback.
  - Existing accounts, certificates, variations and CVR continue unchanged, and nothing is erased.
  - Reactivation then permits approval.
- **Tested:**
  - a QS gets 403;
  - validation 400s;
  - forged-actor rejection;
  - tenant isolation (each tenant's history is separate);
  - append-only rejection of UPDATE/DELETE;
  - suspension semantics.
- **Eligibility boundary.** The approval-time eligibility rule (§18.10) was re-challenged. A blanket restriction that would have refused historical evidence was tried and withdrawn: it contradicted the accepted 7A historical-evidence test and this brief. The accepted boundary is unchanged.
- The fixture status moves S24 to **executable**.

### 19.5 §7 dormant VO regularisation branch

A test asserts that no route file references `linkPaymentDiscoveredRegularisation` and that the permission manifest has no regularisation route. The branch stays unexposed.

### 19.6 S25 capability-aware rollback through 079 (workstream E): complete

**Inventory.** `server/services/po001RollbackCompatibility.js` (read-only) and `server/scripts/po001_rollback_compatibility_readonly.js` (READ ONLY transaction, with an expected-database guard). It inventories 11 persisted capabilities, by tenant or for the whole database:

| Migration | Capabilities |
|---|---|
| 076 | contract packages; joined memberships; frozen order lines; pending contractual intents |
| 077 | mixed valuation matrices; cumulative-entitlement certificates; variance acceptances |
| Slice 5 | frozen certificate attribution |
| 078 | variation groups; governed allocation lines |
| 079 | grouped application lines |

**Targets and modes:**
- **`068a935`** (deployed baseline, frontier 075). Supported only while no capability is in use, as `application_rollback_before_capability_use`: select the baseline Render commit and the matching Netlify publication; the schema stays at 079, and the baseline never reads the additive objects. Once any capability is in use it is **refused**, with one reason per capability (for example, a pre-079 API would show grouped lines as unmatched).
- **The Slice 7 release line** is supported as `current_or_forward_corrective_release`.
- **Database recovery** is never routine. Restoring the pre-release backup is Category C, needs explicit Product Owner approval, and discards later records. There is no schema downgrade and no evidence rewriting.
- Intermediate, undeployed Slice 3–7A commits are not rollback targets.

Local rehearsals only, in the DB test:
- a clean tenant is supported;
- after use, the baseline is refused with reasons;
- the release target is supported;
- the inventory is tenant-scoped and runs READ ONLY.

The fixture status moves S25 to **executable**.

### 19.7 Integrated local browser acceptance (workstream F)

**Setup.**
- The real main-checkout client, with a scratchpad-only Clerk stub alias (local only, never in the repository).
- The worktree API on port 3001 against the guarded `buildlite_test`, using the test principal.
- SMTP blanked: no email was sent and no notice was prepared or dispatched.
- No simulated responses or fetch shims.
- Fixtures created through the real routes (seed run 6UKS): a £2,000,000 seven-code groundworks account on the S12 matrix, and a £10,000 single-code fencing account (5571).

| Check | Result |
|---|---|
| Activation controls | Enable refused without a reason; enabled with a reason and attributed history (Test Commercial Manager, user id, role); suspended at the end through the panel. The suspended account still reads (certified £115,500; Certificate No. 2 available). |
| A: record a line | A blank description was refused with "Nothing has been recorded". CV27 "Road and drainage diversion" was recorded at £18,500 and shown as Awaiting reconciliation. |
| B: group, allocate, assess | Grouped from CV27 into CV-0001 (lines 5510 and 5530; QS forecast 6,500 / 12,000; contractor-breakdown allocation 6,500 / 12,000; assessment 6,500 / 9,000, with an assessment basis required for the under-assessment). The certificate shows application £118,500, assessment £115,500, variations £15,500, retention £5,775 and net £109,725. The claim counts once. |
| C: resolved and blocked | After the save: Grouped into CV-0001 (claim 1). Existing claim recovery shows "No unmatched application evidence"; re-recording CV27 was refused. Defect found and corrected: the entry table did not refresh until reload (§19.1 refresh key; test added). |
| D: pro-rata | Not exercised in the browser this slice. It is covered by `po001VariationProRata` (8/8) and S27 (3,333.34 / 3,333.33 / 3,333.33). |
| E: extend the matrix after a joined order | Not exercised in the browser (no joined order in the 7B fixture). Covered by the S14 DB tests (7A browser evidence remains). |
| F, I: reconcile by code; Slice 5 breakdown | Reconcile and Submit show 5510 £66,500 (ordered 60,000 + VA 6,500), 5520 £40,000, 5530 £9,000; total £115,500. The breakdown is frozen identically on the locked record. |
| G: valuation-basis change and Slice 4 disclosure | Mixed measured and percentage items valued correctly (roads base 1,200 m² = £60,000; sewers foul 20% = £40,000). A deliberate basis change was not exercised in the browser; it is covered by `po001MixedValuation` (18/18). |
| H: recovery attribution | A Contra Charge / Recoverable Deduction of £3,000. The picker offered only the 7 account codes, with no default; 5520 selected; server `provenance: explicit`. Submitted and approved in the drawer, and the drawer shows Recovery cost code 5520. **Not exercisable:** including that recovery in a Draft certificate through the UI (see the baseline gap below). The S17 combined literals stay proven by the DB test through the real save route. |
| J: submit, approve, lock | Submitted with confirmation, then approved in Payment Approval with explicit exceptional-authority decisions and reasons for VA-0001 (£6,500) and VA-0002 (£9,000). Payment Authority £109,725. The dialog disclosed 0 notices; no notice was prepared or sent. |
| K: locked record, PDF, CVR | The locked record is immutable, with per-line authority evidence and the frozen breakdown. PDF PC-1 (2 pages, sha256 `7686461a…`): gross £115,500, retention £5,775, net £109,725, recoveries £0.00, and a by-code table matching. The first PDF attempt returned 500 because Puppeteer's local browser cache path resolved to the worktree (environmental; corrected by pointing the local API at the installed browser). A draft CVR P01 (December 2026): Certified Not in Ledger £115,500 across 5510/5520/5530; change exposure 5510 +6,500 and 5530 +12,000, each on its own line code. |
| L: single-code | Fencing Certificate 1: 10% = £1,000, plus FV1 "Additional gate" £250 recorded, then reconciled through Existing claim recovery with no cost-code question. Matched to VA-0001 and shown immediately; assessment £1,250, retention £62.50, net £1,187.50. |

**Superseded by §19.12.** The recovery-inclusion gap, the Draft "Approved" badge, the single display code and the single-code grouping offer below were resolved in the final bounded completion. Rows D, E, G and H were then exercised in the browser (§19.12).

**Observations (not 7B defects; recorded for Codex and the Product Owner):**
- **Baseline gap: no recovery inclusion in a Draft certificate (pre-existing since `9b0600f`, 7 September 2026).** The editable recovery-deductions section was replaced by a read-only locked-record view. An approved recovery can therefore be attributed but not included in a certificate through the current UI; the save API still accepts it. This is the certificate-entry mechanism of CE-003 and was not restored here, because CE-003 is out of scope.
- **Recovery register status (pre-existing, `commercialEventRecoveryOverlay.js`).** The register shows a Draft recovery with nothing recovered as "Approved" (presentation only; the server status is draft).
- **Single display code for multi-code accounts.** The Payment Approval queue and the PDF header ("Package / cost code") show the account's display code (5110). The by-code breakdown is correct.
- **Grouping offered on single-code accounts.** "Group across cost codes" is also offered on a single-code account (7A panel, unchanged); the single-code route remains the simple path.
- **Layout.** The entry form is slightly cramped at narrow widths (minor CSS).

**Fixtures.** All 6UKS fixtures were removed by a guarded, scoped cleanup (`buildlite_test` only): one development, two packages, two POs, eight cost codes created by the seed, one terms family, the CVR period, the PDF, the two activation events of this run, and this run's 428 authorization-audit rows. The tenant has no activation events (off), and the 078/079 markers are unchanged.

### 19.8 Verification

The final verification after decisions A–D is in §19.12.

- **Server** (sequential, guarded DB, `--test-concurrency=1`, markers checked before and after):
  - PO-001 and TEST-002 targeted: 11 suites, 166/166, exit 0.
  - Wider regression: 15 suites, 325/325, every exit 0 (commercial event classification, expected liability and routes; commercial RBAC; critical application containment; Payment Authority combined approval, credit retirement and foundation; PO approval package; tenant numbering; RBAC identity; commercial documents; grouping; identity).
  - After the fixture status update: `test002CommercialIntegrity` 13/13, exit 0, with 0 todos (S4, S24 and S25 are no longer todos).
  - The 078/079 markers were unchanged before and after every run, and no triggers were disabled.
- **Client:**
  - Focused 7B suites: `ApplicationVariationLineEntry` 5/5, `ContractActivationPanel` 3/3, `CommercialEventDrawer.recoveryCode` 3/3, `commercialEventServerMapper` and `CumulativeCertificateVariations` passing.
  - Full suite: 2,648 tests, 8 deterministic failures. 7 are baseline (identical on a clean HEAD export: `commercialEventVariationAccountForecast` ×2, `PaymentCertificates.certificateHydration` ×2, `orderMatrixHydration`, `workflowNavigationSmoke`, `packageWorkspaceLaunch`). 1 is environmental (`hawthornRecoveryFixture`: untracked, unrelated material in main with a stale recovery manifest).
  - `PaymentApprovalRun` fails only under full-suite load and passes in isolation.
  - No new failures. Vite build exit 0.

### 19.9 Changed files (uncommitted; nothing staged)

The complete final inventory is in §19.12; the list below is the pre-decision position.

**Server:**
- `auth/routePermissionManifest.js`
- `routes/packageRoutes.js`
- `services/commercialEventRepository.js`
- `services/contractPackageIdentity.js`
- `services/contractAccountCostCodes.js` (new)
- `services/po001RollbackCompatibility.js` (new)
- `scripts/po001_rollback_compatibility_readonly.js` (new)
- `test/po001VariationGrouping.test.js`
- `test/fixtures/test002ExpectedResults.js`

**Client:**
- `api/packages.js`
- `api/paymentApplications.js`
- `commercialEvents/commercialEventServerMapper.js` (+ test)
- `components/ApplicationVariationLineEntry.jsx` (new, + test)
- `components/CumulativeCertificateVariations.jsx`
- `components/CommercialEventDrawer.jsx` (+ new `recoveryCode` test)
- `components/admin/ContractActivationPanel.jsx` (new, + test)
- `components/admin/AdminCompanyPage.jsx`
- `navigation/applicationRoute.js`
- `styles/po-module.css`

**Docs:** this addendum, `CURRENT_STATE.md`, `PROJECT_SPINE.md`, and the dated UAT supplement.

**Migration implications:** none. The frontier stays 079, and 076–079 remain Category B.

### 19.10 Slice 7C release plan (plan only; nothing here is authorised)

1. **Read-only hosted inventory** (guarded, approved, against `buildlite_pilot`; SELECT-only). It covers:
   - the historical certificate evidence needed before the new rounding methodology (cumulative-entitlement rounding, Slice 4);
   - contradictory CE/VA cost-code linkages, including cross-code linked VA/CE pairs;
   - multi-code orders that would form contractual accounts;
   - recoveries without an explicit selection;
   - application lines and variation evidence;
   - the S25 capability inventory (expected: none in use before release).
2. **Interpretation.**
   - Missing evidence is not proof of error: it is reported as unavailable or legacy and is never rewritten.
   - A proven error goes to the Product Owner with its source facts.
   - No automatic re-attribution, re-rounding or backfill.
3. **Migration sequence** 076 → 077 → 078 → 079, each Category B (routine additive, Operations Manual §8 B).
   - Dependencies: 078 depends on 076 (contract packages and frozen lines) and 077 (calculation version); 079 depends on 078 (groups and claims).
   - Run in order in one maintenance window, after the pre-release backup, verifying the markers after each step.
4. **Deployment** (established control):
   - Migrate first.
   - Then select the release commit on Render manually.
   - Verify API readiness.
   - Then publish the matching Netlify build manually.
   - Activation stays off.
5. **Recovery.**
   - Rollback to `068a935`: **excluded** (binding Product Owner decision, §19.15). The S25 inventory is mandatory evidence for any future proposal but does not authorise one.
   - After use: forward corrective release only.
   - Backup restore is Category C and needs explicit Product Owner approval.
6. **Controlled activation** is a separate Product Owner approval after deployment. It is enabled per tenant in Company › Subcontract Accounts with an attributed reason, and can be suspended there without erasing anything.
7. **Independent Valhalla UAT scope** (operated by the Product Owner; outcomes, not clicks):
   - a new multi-code account and a deliberately joined order;
   - mixed valuation and disclosure;
   - application line entry, grouping, allocation and assessment;
   - exceptional authority and lock;
   - the frozen by-code breakdown;
   - PDF and CVR by code;
   - an explicitly attributed recovery;
   - suspension behaviour;
   - single-code (Welford S0016/S0017) unchanged.

### 19.11 Product Owner decisions (resolved 3 December 2026) and retained requirements

**A. Activation authority: `company_settings.manage` accepted.** The actual mapping (migration 059, confirmed in the database) is that only `admin` and `commercial_director` hold it. `commercial_manager`, `qs`, `buyer`, `finance` and `site` do not, so no ordinary commercial or QS permission confers activation authority. A regression test pins this mapping. Actor attribution, the mandatory reason, tenant isolation and append-only history are unchanged.

**B. Recovery attribution before submission.** A multi-code recovery may stay incomplete while it is a Draft. Submission is refused with 409 `commercial-event-cost-code-required` until an explicit code among the account's own codes is selected, and approval re-checks it, so an approved recovery cannot be financially unattributed. The certification-stage Slice 5 validation is retained for any recovery approved before this gate.

**C. Non-recovery CEs on a multi-code account.** These now need a deliberate governed code before submission (same 409; approval re-checks).
- There is no silent display code: an unselected event records `""`.
- Eligibility is the existing Slice 7A development rule (budget line, CVR membership or an approved order code); a code outside it is refused with `commercial-event-cost-code-not-established`. The narrower recovery account rule is not imposed.
- Single-code and legacy accounts are unchanged, with no picker.
- No multi-code CE grouping and no CE-003.

**D. Recovery inclusion restored (mandatory PO-001 work).** See §19.12.

**Retained:**
- The dormant VO regularisation branch stays unexposed.
- Hosted inventory before release, and full independent hosted UAT (§19.10).
- Master Improvement Register v1.1 and its IDs are preserved; no new IDs were added.

### 19.12 Final bounded completion (3 December 2026; local, uncommitted in main, awaiting Codex review)

**Recovery inclusion in a Draft certificate (decision D).** This restores the smallest coherent QS interface on the existing governed mechanisms. There is no new ledger, no automatic deduction, no new Payment Authority semantics and no migration.
- `PaymentCertificateRecoveryDeductions` is mounted editable in Draft Stage 3 (Variations), below the variations workspace; the locked record keeps its read-only view.
- It lists only eligible approved recoveries of this package (existing `listEligibleRecoveryEvents`: approved, not closed, written off or fully recovered, remaining > 0, not already on the certificate). Each option shows the CE number, description, remaining amount and **cost code**.
- A preview shows the cost code, recovery value, previously recovered amount and amount available this certificate.
- The QS enters the amount deliberately and adds it; while editable, it can be amended on blur or removed. The table shows the CE, description, cost code, recovery value, previously recovered, this certificate and remaining.
- Every mutation goes through the existing `commercialLines` PATCH (Draft-only, version-checked). The server re-validates eligibility, the negative sign, duplicates and the remaining limit against locked certificates (`validateLinesAgainstEvents`). Gross, retention and VAT are unaffected: the deduction reduces net only.
- Attribution: the server resolves the recovery line from its governing CE's selected code. The separate gross and recovery schedules and the combined CVR attribution are the existing Slice 5 mechanism, and the certification-stage blocker still applies to an unattributed recovery.
- Nothing was materially incomplete.

**Submission safeguards (decisions B and C).**
- `contractAccountCostCodes.attributionRefusal` runs inside the workflow transaction after the fresh-version check, for both submit and approve. A refusal rolls back, so nothing changes.
- The create, update, submit and approve routes return the refusal `code`.
- GET `account-cost-codes` adds `developmentCodes` for the non-recovery picker.
- The drawer labels the picker "Recovery cost code (this subcontract account)" or "Cost code (this development)". Submit is disabled with an explanatory note until a code is confirmed.
- Defect found by test and corrected: the client `getAccountCostCodes` dropped `developmentCodes`, which would have left the non-recovery picker empty.

**Presentation fixes.**
- The recovery register badge shows a Draft, Submitted or Rejected recovery's actual status; the certificate-derived overlay applies only once the recovery is approved or closed.
- A multi-code account is presented as "Subcontract account spanning N cost codes: …" in the Payment Approval queue, the Payment Release worklist and the certificate and notice document header ("Package / Cost code"), instead of one display code. The by-code breakdown is unchanged, and single-code and legacy accounts keep their code.
- "Group across cost codes" and "New multi-code variation" are offered only on a multi-code account (new `multiCodeAccount` flag on the groups listing). `groupingAvailable` keeps its contract meaning. Existing groups stay visible as history.

**Defects found in the browser and corrected (each with a focused test).**
- **No "Edit draft" for a Draft recovery.** The drawer banner excluded every recovery event, so a Draft recovery saved without a code could not be completed. The banner now offers Edit draft to a Draft recovery only; Submitted and Approved recoveries are unchanged.
- **Editing a recovery was refused.** The error was "Recovery contra charge value must be negative": the form shows a magnitude, but the server validates the merged event before treatment. The drawer now sends the signed stored value on update (`normalizeRecoverableDeductionStoredValue`). Create was already correct.
- **Blank recovery reference on the certificate document.** Recovery lines store `sourceEventNumber`; the document payload read only `eventNumber`. The reference now falls back to `sourceEventNumber`, and the document shows CE-0005. This is asserted in `po001VariationGrouping`.

**Integrated browser acceptance (seed run I9IR).**

Setup:
- The real main-checkout client with the scratchpad-only Clerk stub; the worktree API on port 3001 against the guarded `buildlite_test`; test principal relabelled "Test Commercial Director" (role `commercial_director`).
- SMTP blanked. No simulated financial responses.
- Fixtures created through the real routes: a £2,000,000 seven-code groundworks account, a later joined order S7BI9IR-5 (£20,000 on 5510), and a single-code fencing account.
- Activation was enabled through Company › Subcontract Accounts with a reason, and suspended there at the end with a reason. Both events were attributed to the actor, user id and role.

| Scenario | Browser evidence | Expected | Actual |
|---|---|---|---|
| C. Matrix extension after a joined order | The matrix showed 5510 −£20,000 and blocked certification. Added "Additional kerbs (joined order S7BI9IR-5)" on 5510 for £20,000 and saved. | Every code reconciles; total £2,020,000 | All 7 codes Reconciled; £2,020,000 = £2,020,000. Account summary shows 5510 £470,000 across both orders |
| Decisions B/C | New CE drawer: a Variation offers "Cost code (this development)" with no default; a Contra Charge offers "Recovery cost code (this subcontract account)" with the 7 account codes. CE-0005 saved as a Draft without a code (stored `""`). Submit was disabled with a note, and an API submit returned 409 `commercial-event-cost-code-required`. After Edit draft, 5520 was selected (explicit, −£3,000); then submitted and approved with a reason. | Draft without a code allowed; submission refused until attributed | As expected; register showed Draft → Submitted → Approved (outstanding) |
| A. Recovery inclusion | Certificate 1, Stage 3: the panel listed "CE-0005 — … — £3,000.00 remaining — cost code 5520". | Over-limit refused; deliberate add, amend and remove; no double deduction | £3,500 refused ("cannot exceed the remaining recovery of £3,000.00"). £2,000 added (net £107,725; remaining £1,000; option withdrawn), then amended to £3,000 (net £106,725; remaining £0). API bypass: a duplicate line returned 400 ("appears more than once") and an over-limit line returned 400; version unchanged |
| A. Totals | Final review, then submit through the dialog. Payment Approval row: "Subcontract account spanning 7 cost codes: 5110, 5120, 5510, 5520, 5530, 5571, 5580". Approve & Authorise disclosed 0 notices. Locked. | Gross £115,500; recovery £3,000; retention £5,775; net £106,725 | Gross £115,500; recovery −£3,000; retention £5,775; net £106,725 (frozen) |
| A. Gross by code | Reconcile, Final review, frozen schedule | 5510 £66,500; 5520 £40,000; 5530 £9,000 | Exactly as expected |
| A. Combined by code | Frozen combined schedule; CVR P01 storyboards | 5510 £66,500; 5520 £37,000; 5530 £9,000; total £112,500 | Exactly as expected. CVR Certified £112,500; 5520 storyboard Certificate 1 +£37,000 "Reconciled to CVR"; 5510 +£66,500; 5530 +£9,000 |
| A. Locked record, PDF | The locked record is read-only, with the recovery row CE-0005 / 5520 / £3,000 (previous £0, this £3,000, remaining £0). PDF PC-1: 2 pages; header "Package / Cost code: Subcontract account spanning 7 cost codes…"; gross and recovery-by-code tables (5520 −£3,000) | Account label, not one display code | As expected. The recovery Reference was blank in that PDF; fixed above, and the rebuilt payload shows CE-0005 |
| A. No second deduction | Certificate No. 2, Stage 3 shows "No recovery or contra deductions apply to this certificate." CE register: CE-0005 Closed / Fully recovered; outstanding recoveries £0.00 | Not offered again | As expected |
| D. Valuation-basis change | Order Matrix re-measure within 5510: roads wearing course £200,000 → £190,000 and additional kerbs £20,000 → £30,000 (5510 still £470,000; all codes reconciled). Certificate No. 2 shows before movement "Valuation basis revised from £200000.00 to £190000.00 after £6500.00 was certified. £-325.00 … will be included when this work next moves." Moved to 5%. | This certificate £3,000 (5% × £190,000 = £9,500 less £6,500 actually certified; includes −£325) | Shown as previously certified 3.3% / £6,175 at the current basis; this certificate +1.8% / +£3,000; notice "This movement includes £-325.00 for previously certified progress". Frozen on lock: `valuationBasisChange` {previousBasisValue 200000, currentBasisValue 190000, actualPreviousCertifiedValue 6500, previousEntitlementAtCurrentBasis 6175, basisAdjustment −325, includedThisCertificate true} |
| B. Pro-rata | Certificate No. 2: "New multi-code variation" GW-V12 on 5510/5520/5530 with QS forecasts £4,000 each, contractor claim £10,000, basis "Pro-rata to QS forecast (proposal)", Show proposal. Save stayed disabled until "Accept the proposal as shown" was ticked (and the assessment basis was given). | 3,333.34 / 3,333.33 / 3,333.33; unallocated £0.00 | Exactly as expected; CV-0001 saved, "Pro-rata proposal accepted · proposal weights frozen when recorded". Assessed 2,000 / 1,500 / 1,000 |
| B/D. Certificate No. 2 lock | Final review by code; Payment Approval with an exceptional-authority decision and reason per VA line; locked | Gross £7,500 (5510 £5,000 = ordered £3,000 + VA £2,000; 5520 £1,500; 5530 £1,000); retention £375; net £7,125; cumulative gross £123,000 | Exactly as expected (frozen) |
| Single-code | The fencing account's Variations workspace offers no grouping or multi-code controls | No offer | As expected |

**Fixtures.** All I9IR fixtures were removed by a guarded, scoped cleanup (`buildlite_test` only, dry run first):
- the development, two packages, three POs, the eight seed cost codes and one terms family;
- both certificates, the CVR period, the PDF document, CE-0005 and the multi-code variation;
- activation events 3028/3029 and this run's 128 authorization-audit rows.

Afterwards: 079 markers intact, no disabled triggers, and the tenant has no activation events (off).

**Verification (final).**
- **Server** (sequential, guarded DB, markers checked before and after):
  - After decisions A–D: 21 targeted suites, 381/381, every exit 0.
  - After the final fixes: `po001VariationGrouping` 34/34, `po001CertificateAttribution` 31/31, `commercialDocumentFoundation` 6/6 and `commercialEventRoutes` 40/40, every exit 0.
  - Markers unchanged; no disabled triggers.
- **Client focused:**
  - The drawer (`recoveryCode` 8 tests), `PaymentCertificateRecoveryDeductions` (new, 3), `PaymentCertificateDetail`, `PackageVariationGroups` (46), the recovery overlay (test 14B), `commercialEventServerMapper` and `ApplicationVariationLineEntry`: 118/118, exit 0.
  - Earlier consumer suites: 110/110.
  - Vite build: exit 0.
- **Wider client folders** (components/PaymentCertificate*, CumulativeCertificateVariations, admin, commercialEvents, payments): 95 of 99 files pass. The 6 failures are the recorded baseline:
  - `PaymentCertificates.certificateHydration` ×2, `orderMatrixHydration` and `packageWorkspaceLaunch`, all identical on the e7c17da export;
  - `commercialEventVariationAccountForecast` ×2, failing on permission-gated content (`ce.edit`, Expected liability edit) that its mocked principal does not grant. The gates are unchanged by this slice.
  - Full-suite flakiness (`PaymentApprovalRun`) is unchanged.

**Changed files (complete Slice 7B inventory; uncommitted in main; nothing staged).**
- **Server:**
  - `auth/routePermissionManifest.js`
  - `routes/commercialEventRoutes.js`
  - `routes/packageRoutes.js`
  - `routes/variationAccountRoutes.js`
  - `services/commercialEventRepository.js`
  - `services/contractAccountCostCodes.js` (new)
  - `services/contractPackageIdentity.js`
  - `services/paymentAuthorityRepository.js`
  - `services/paymentCertificateDocumentPayload.js`
  - `services/paymentReleaseRepository.js`
  - `services/po001RollbackCompatibility.js` (new)
  - `services/variationGroupRepository.js`
  - `scripts/po001_rollback_compatibility_readonly.js` (new)
  - `test/fixtures/test002ExpectedResults.js`
  - `test/po001CertificateAttribution.test.js`
  - `test/po001VariationGrouping.test.js`
- **Client:**
  - `api/packages.js`
  - `api/paymentApplications.js`
  - `api/variationAccounts.js`
  - `commercialEvents/commercialEventRecoveryOverlay.js`
  - `commercialEvents/commercialEventCertificationRecoveryOverlay.test.js`
  - `commercialEvents/commercialEventServerMapper.js` (+ test)
  - `components/ApplicationVariationLineEntry.jsx` (new, + test)
  - `components/CommercialEventDrawer.jsx` (+ new `recoveryCode` test)
  - `components/CumulativeCertificateVariations.jsx`
  - `components/PackageVariationGroups.jsx` (+ test)
  - `components/PaymentCertificateDetail.jsx` (+ test)
  - `components/PaymentCertificateRecoveryDeductions.jsx` (+ new test)
  - `components/admin/AdminCompanyPage.jsx`
  - `components/admin/ContractActivationPanel.jsx` (new, + test)
  - `navigation/applicationRoute.js`
  - `styles/po-module.css`
- **Docs:**
  - this addendum
  - `CURRENT_STATE.md`
  - `PROJECT_SPINE.md`
  - `docs/Improvement Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md`

No migration; the frontier stays 079.

**Remaining limitations (accepted for Codex review; none blocks the slice).**
- "Recoveries: £-2,000.00" sign formatting in the certificate strip and PDF is pre-existing.
- The PDF header shows a leading "/" when a package has no description (pre-existing).
- The recovery table scrolls horizontally at narrow widths.
- The CVR storyboard's "Commitment authority" group lists whole-order records against each code. It reads "Does not reconcile to the CVR total" for a multi-code order; the certified group reconciles. This is pre-existing presentation and was not changed here.
- Leftover suite fixtures ("Variation Grouping Dev", "Certificate Test Dev") in `buildlite_test` are not from this run.
- CE-003 (wider CE certificate entry, multi-code CE grouping) remains out of scope. The dormant VO regularisation branch stays unexposed.
- **Retained for Slice 7C** (§19.10, unchanged): read-only hosted inventory; CE/VA linkage inventory; the missing-versus-contradictory interpretation; the 076→079 sequence; backup; matching API and client deployment; capability-aware rollback; separate activation approval; independent Valhalla UAT.
- No scenario is accepted independently until Codex has reviewed it.

### 19.13 Codex review STOP: targeted P1/P2 corrections (4 December 2026; local, uncommitted in main, awaiting Codex review)

**Codex acceptance findings (not reopened).** Codex accepted the following:
- application ownership (subject to P1);
- governed CE and recovery attribution;
- the recovery deduction workflow, limits and duplicates;
- the S4 combined-credit workflow;
- S24 (subject to S25);
- the dormant VO branch remaining unexposed;
- the browser evidence and the figures:
  - gross £115,500, recovery £3,000, retention £5,775, net £106,725;
  - gross attribution 5510 £66,500 / 5520 £40,000 / 5530 £9,000;
  - combined attribution 5510 £66,500 / 5520 £37,000 / 5530 £9,000;
  - S4 Certificate 3: gross £151,000, net £143,450;
  - S4 Certificate 4: gross £9,000, recovery £3,000, net £5,550.

The two `commercialEventVariationAccountForecast` client failures are independently confirmed baseline failures and were not investigated further.

**P1: duplicate application variation source lines.**
- **Reproduction (pre-correction code, `buildlite_test`).** The test "Codex P1 reproduction" ran with exit 1. CV27 was accepted twice on one application. Both lines grouped (201/201), and the certificate assessed £31,000 for one £15,500 claim. The concurrency test also created more than one line.
- **Rule.** Within one contractor application, a contractor reference identifies one source claim line. A later application (a new application row) may carry a revised cumulative claim under the same reference. There is no global prohibition and no fuzzy matching. The reference key is trimmed, its inner whitespace collapsed and its case ignored: `CV27`, ` cv27 `, `Cv27` and `CV27<tab>` are one reference; `CV 27` is a different one.
- **Transactional enforcement (no migration).** Every line-creating path takes the existing package lock (`lockPackage`, `FOR NO KEY UPDATE` on the package) before checking the reference within the same tenant, package and application, so concurrent attempts are serialised. There are two such paths:
  - `applicationVariationRepository.addLine`, which the Draft-certificate entry, legacy evidence and payment-application variations all use;
  - the cumulative variation register (`cumulativeCertificateVariations`), for new and existing items.
  Both refuse with 409 `application-line-reference-duplicate`; nothing is recorded. Lines with no reference are not deduplicated (a reference is the only stable identity). Existing duplicate history is untouched: nothing is merged, deleted or rewritten. Tenant isolation is preserved; another tenant's call returns 404.
- **Durable request identity (existing 075 receipt, no migration).**
  - `addLine` accepts an optional UUID `requestId`. The `recorded` audit row stores it as `workflow_request_id`, together with an operation digest (package, application and every payload field). The existing unique index `uq_application_variation_workflow_request (client_id, workflow_request_id)` is the durable receipt.
  - An exact retry replays the original line (200, `replayed: true`), including after the application is superseded or frozen.
  - A changed payload, another application or package, or a cross-operation reuse returns 409 `request-conflict`. A concurrent reuse that loses the unique index also returns 409 `request-conflict`.
  - Reference uniqueness is not used as a substitute for replay: an unreferenced line is protected by its request ID.
- **Client recovery (`ApplicationVariationLineEntry`).**
  - Each submission is one frozen operation (request ID, payload, originating form) bound to its package, certificate and application, and kept in session storage until its outcome is known (same-tab recovery after a remount or reload).
  - A network error or any 5xx (including 502, 503 and 504) is uncertain. The operation is kept, the entry is locked, the authoritative lines are refreshed, and "Retry the same submission" resends the exact payload and request ID.
  - A 4xx is a definite refusal (validation, duplicate reference or request conflict). The operation ends, the entry stays editable, and the next submission gets a new request ID.
  - Success or replay clears the operation and refreshes the lines.
  - "Set aside" abandons an unconfirmed operation without resending it.
  - Storage changes only while it still holds the same request ID. A late response after a certificate or application change, or from an older attempt, cannot clear, overwrite or unlock a newer operation.
  - The API error now carries the server's refusal `code`. The two other `addApplicationVariation` callers keep their behaviour and are protected by the server rule.
- **Corrected outcome.** One CV27 line per application: a second attempt returns 409, and one group gives £15,500. Three concurrent attempts return 201/409/409 with one line. A later application records CV27 as a revised cumulative claim (previous £18,500, current £2,000, cumulative £20,500, 201); a second CV27 there returns 409. The same reference on another package returns 201. Unreferenced, signed (−£400) and zero claims are recorded. The 079 grouping and exclusivity safeguards are unchanged.

**P2: S25 activation-aware rollback.**
- **Reproduction.** Run in a rolled-back transaction on `buildlite_test`: a clean tenant with one `enabled` activation event and no capabilities was reported by the pre-correction service as `supported: true`, `application_rollback_before_capability_use`. The corrected service reports `supported: false`, `refused`, naming the activation. The new test also fails on the pre-correction service (exit 1).
- **Correction (`po001RollbackCompatibility`, read-only).** The assessment now inventories `package_contract_activation_events` (076, append-only) for every tenant in scope. It reports the latest event (current state) separately from history: event count, ever enabled, currently enabled and last recorded.
  - Any tenant currently enabled: 068a935 is **refused**, with the tenant named and the reason (the baseline does not read governed activation, contractual intent or the contract-mode approval route).
  - Persisted capabilities, including pending contractual intent: refused, as before. Suspension does not clear them.
  - Never activated, no capability: `application_rollback_before_capability_use` (unchanged).
  - Previously activated, now suspended for every tenant, no capability: `application_rollback_after_suspension`, with an explicit safe operational position. Activation must remain suspended for every tenant; re-run the read-only inventory immediately before selecting the baseline Render commit and the matching Netlify publication. The append-only history is retained and ignored by the baseline. The schema stays at 079. After any later roll-forward, activation stays suspended until separately approved.
  - **Fails closed** with the specific reason (`refused_evidence_unavailable`): an unreadable schema frontier; non-contiguous 076–079 markers; 076 present without the activation table; any unreadable capability count or activation history.
  - A tenant-scoped report is labelled review evidence only (`deploymentDecision: false`). A deployment decision is the database-wide inventory, in which one enabled tenant among many refuses.
  - It never writes: no automatic suspension and no erasing of history. The forward corrective release remains supported; backup restore remains Category C only, and there is no destructive downgrade.
- **Acceptance (test "Codex P2").** It covers each of these cases:
  - a never-activated tenant;
  - an enabled clean tenant (Codex's case);
  - a database-wide report with one enabled tenant among several;
  - a previously activated, suspended tenant (two events, history distinct from the current state, nothing erased);
  - pending contractual intent after suspension;
  - a suspended tenant with capabilities;
  - unavailable activation evidence, an unreadable capability, a missing activation table, a marker gap and an unreadable frontier;
  - existing capability detection.

  No refused report marks the baseline supported. The S25 status is updated: **complete, including activation**.

**Verification.**
- Server: the targeted P1/P2/S25 run was 14/14, exit 0. Server: 10 focused suites run sequentially, 204/204, all exit 0. po001VariationGrouping 39/39 (after the Slice 7A fixture adaptation below; the first run was 38/1 on that fixture alone); applicationVariationReconciliation 5/5; existingVaApplicationClaim 4/4; paymentAuthorityCombinedApproval 95/95; cumulativeVariationPermissions 3/3; paymentNoticePreparation 5/5; test002CommercialIntegrity 13/13; variationAccountCertificateAssessment 4/4; variationAssessmentSaveContract 5/5; po001CertificateAttribution 31/31. The unmodified teardown of variationAccountCertificateAssessment leaves four user triggers disabled; they were re-enabled on buildlite_test and the markers match the pre-run state.
- Client: `ApplicationVariationLineEntry` 15/15. The focused client suites (entry, cumulative register, certificate detail, variation groups) were 99/99, exit 0. Vite build exit 0.
- Database protection:
  - Every database run used the guarded `buildlite_test`, sequentially (`--test-concurrency=1`), with nothing concurrent.
  - The 078/079 markers and triggers were checked before and after; they were unchanged.
  - The P2 reproduction rolled back.
  - Test activation events for the test tenants were removed in teardown.
- TEST-003 was not repaired, and the TEST-002 numeric literals are preserved.

**Changed files in this correction** (all already within the Slice 7B uncommitted set; nothing staged):
- `server/services/applicationVariationRepository.js` (reference refusal, request identity and replay);
- `server/services/cumulativeCertificateVariations.js` (reference refusal on both line-creating paths);
- `server/routes/packageRoutes.js` (`replayed` and refusal `code` in responses);
- `server/services/po001RollbackCompatibility.js` (activation evidence, fail-closed);
- `server/test/po001VariationGrouping.test.js` (Codex P1 ×4, Codex P2; one Slice 7A fixture that deliberately recorded CV31 twice on one application now asserts the 409 and exercises the 079 same-group safeguard with an unreferenced line);
- `client/src/api/paymentApplications.js` (refusal `code`; `recordApplicationVariationLine`);
- `client/src/components/ApplicationVariationLineEntry.jsx` and `.test.jsx` (durable operation);
- this addendum, `CURRENT_STATE.md`, `PROJECT_SPINE.md` and the UAT supplement.

The complete Slice 7B inventory is §19.12 plus nothing new.

**Migration implications.** None. Frontier 079. The request receipt reuses the 075 audit column and index. Reference uniqueness is enforced under the existing package lock, not by a new index, because existing duplicate history must be preserved and a partial unique index would need a migration and would fail on existing duplicates.

**Remaining limitations.**
- Reference uniqueness is enforced by every line-creating application path under the package lock. A direct SQL insert is not prevented (there is no database constraint without a migration).
- Lines without a contractor reference rely on request identity, not deduplication.
- The other two `addApplicationVariation` callers (legacy evidence, payment-application variations) do not yet send a request ID. They are protected against duplicate references but have no exact-replay recovery.
- Session-storage recovery is same-tab only.
- The rollback inventory is point-in-time and must be re-run immediately before any rollback.
- The CVR storyboard observation (the "Commitment authority" group lists whole-order records per code and reads "Does not reconcile" for a multi-code order) stays a presentation and UAT observation only (CVR-007 family). It is not changed.
- **Mandatory Slice 7C gates (unchanged, §19.10):**
  - a hosted historical certificate inventory before the rounding deployment;
  - a CE/VA linkage inventory;
  - the missing-versus-contradictory interpretation;
  - no automatic rewriting;
  - a backup checkpoint;
  - the 076→079 sequence;
  - matching API and client deployment;
  - capability-aware rollback, now including activation state and history (database-wide, fail-closed);
  - separate activation approval;
  - independent Valhalla UAT.
- CE-003 remains a launch requirement. Master Improvement Register v1.1 and its IDs are preserved.
- No commit, push, hosted access, migration, deployment, activation or email. Both notice dispatch suspensions remain enabled. Wave C3 remains paused. Contractual notice Slice 4 remains outside scope.

### 19.14 Codex review STOP: client operation ownership, reference semantics and rollback write quiescence (4 December 2026; local, uncommitted in main, awaiting Codex review)

**Independently accepted (not reopened).** Codex accepted the original server-side P1 and P2 corrections (§19.13):
- refusal of the CV27 duplicate (one £18,500 claim assesses £15,500, not £31,000);
- reference protection on both server creation paths;
- cross-path concurrency (one 201, one 409);
- atomic durable receipts, exact replay and changed-payload refusal;
- subsequent application claims;
- signed, zero and claim-only cases;
- the activation-aware, database-wide rollback inventory with suspended history, pending intent, capability detection and unavailable-evidence refusal;
- the previously accepted recovery, S4, S24 and CVR results.

Codex's own checks: 8 server tests, 2 database probes and 17 client tests, all exit 0; 078/079 intact; no disabled triggers; diff check clean. Its independent delayed-success race failed (exit 1), and that is the defect corrected here.

**1. Client operation ownership (`ApplicationVariationLineEntry`).**
- **Exact reproduction** (test "Codex reproduction", pre-correction code, exit 1):
  1. Operation A was submitted and its response held.
  2. The application scope changed and returned.
  3. A was recovered by an identical retry (replayed).
  4. Operation B was started.
  5. A's original delayed success was delivered.

  B's visible fields were cleared (`['', '', '']` instead of `['CV28', 'Gully relocation', '800']`), because the success path checked only the application scope.
- **Correction: the accepted Slice 6 model** (`PackageVariationGroups`, §17.12–§17.13), reused rather than reinvented:
  - `ownerRef` holds the request ID of the operation that owns the screen. It is set when an attempt starts and restored from same-tab recovery on a scope change.
  - `latestAttempt` holds that operation's latest attempt.
  - `aliveRef` guards unmount.
  - `owns()` means mounted, same scope, and the same request ID owns the screen. `latest()` means `owns()` and this is the latest attempt.
  - Ownership is checked at each mutation point:
    - **Success or exact replay:** clears storage only if storage still holds this request ID. It settles on-screen state (form, pending, busy, message, `onRecorded`) only if `owns()`. Any attempt of the owning operation may settle it, as in Slice 6. Otherwise only a scoped refresh of the authoritative lines happens.
    - **Uncertain outcome:** storage is updated only if it still holds this request ID. On-screen state changes only if `latest()`.
    - **Definite refusal:** acted on only if `latest()`. An older attempt's refusal never ends a newer retry.
    - **Set aside:** releases ownership.
  - Request IDs are created only when a new operation is submitted. No response rotates one.
- **Result.** A's delayed success, uncertain response or refusal after B begins leaves all of B intact: fields, stored payload and request ID, busy state, and no A message. B's own outcome then settles B. An older attempt's 409 while a same-ID retry is pending leaves the retry busy and recoverable, and the retry's replay settles it. After a scope change and return, the owned operation's original success settles it. Immutable payload, durable request ID, same-tab recovery, package/certificate/application isolation and definite-refusal handling are unchanged.

**2. Reference semantics (Product Owner instruction).** Surrounding whitespace is ignored and case is ignored; inner whitespace is significant.
- `referenceKey` is now trim plus lowercase, and the SQL comparison is `lower(regexp_replace(contractor_reference, '^\s+|\s+$', '', 'g'))`. Both server creation paths use the same `referenceRefusal` (the line service directly; the cumulative register through it), and the client pre-check `norm` uses the same rule.
- Results: `CV27`, `cv27`, ` CV27`, `CV27 ` and tab/newline-surrounded variants are one reference. `CV27`, `CV 27`, `CV  27` and `CV   27` are four distinct references.
- Unchanged: transactional protection under the package lock, application scope, later-application claims, stored history (references are never rewritten), request replay and the 079 safeguards.

**3. S25 enforced write quiescence (release and recovery procedure).** *Superseded by §19.15: Codex established that the procedure below is not an enforced write barrier (`BEGIN READ WRITE` overrides the default; suspension and termination do not prevent an overriding client from reconnecting). It is retained as a record only and is not an approved procedure.*
- **The gap.** Re-running the inventory does not stop writes between the inventory and the rollback.
- **Mechanisms inspected:**
  - BuildLite has no maintenance-mode feature, no background workers, scheduled jobs or cron (checked at 068a935 and the current code). Every mutation goes through the API: UI, activation, imports.
  - Notice dispatch is suspended.
  - The 068a935 API performs no writes at startup. `/health` only reads the migration ledger.
  - No API code sets `READ WRITE` or `transaction_read_only`.
- **Procedure.** Any rollback to an older application (`068a935`) requires an explicit Product Owner approval naming `buildlite_pilot` and these hosted actions:
  - **Q0. Preflight (read-only).** Confirm the connecting role owns the database, so that `ALTER DATABASE … SET` is permitted [VERIFY on Render]. Confirm that no other service, import or operator session is scheduled.
  - **Q1. Stop API mutations.** Suspend `buildlite-pilot-api` in Render. This stops UI, activation, import and API writes.
  - **Q2. Database write block.** Run `ALTER DATABASE buildlite_pilot SET default_transaction_read_only = on`. Then account for in-flight transactions: list `pg_stat_activity` for the database, terminate every other backend (`pg_terminate_backend`, which rolls back any open transaction), and confirm that none remain. In a new session, confirm `SHOW default_transaction_read_only` is `on`, and that a probe `BEGIN; UPDATE clients SET name = name WHERE false;` fails with `25006 read_only_sql_transaction` before it is rolled back.
  - **Q3. Final database-wide inventory** under this position: `node scripts/po001_rollback_compatibility_readonly.js buildlite_pilot` with no tenant argument. Proceed only if 068a935 is `supported`. If it is not, reset the database default (Q5), resume the current release and use a forward corrective release.
  - **Q4. Start and verify the rollback target while the write block holds.** Select 068a935 on Render manually and resume the service. Confirm `/health` is `ready` and authenticated read-only checks pass. Publish the matching Netlify baseline build manually.
  - **Q5. Release the position.** Run `ALTER DATABASE buildlite_pilot RESET default_transaction_read_only`. Restart the API so that its pool opens read-write sessions. In a new session, confirm `SHOW default_transaction_read_only` is `off`. Record the window in the maintenance log (Operations Manual §16.3).
- **Why this holds the position from Q3 until the target is verified:**
  - the API is suspended or is the read-only baseline;
  - the database refuses writes from every new session;
  - no session that predates the block remains;
  - activation changes and capability adoption are impossible, because they are writes;
  - the baseline cannot create PO-001 capabilities after the position is released.
- **Exclusion.** If any of Q0–Q2 cannot be performed and verified (for example the role cannot alter the database, backends cannot be terminated, or the probe write is not refused), **routine rollback to 068a935 is excluded**. A verbal instruction to users is never a substitute.
- Forward corrective release and separately authorised Category C recovery are retained. No wider maintenance-mode feature was introduced, and no hosted action is authorised.

**4. Older entry screens (Product Owner decision).** Codex found no active creation bypass:
- `LegacyCertificateVariationEvidence` is mounted in recovery-only mode;
- `PaymentApplicationVariations` has editing disabled.

Their missing request identities are accepted as a documented **pre-exposure limitation**. Before either creation control is exposed, it must have equivalent durable operation identity and recovery safeguards. Neither was modified.

**5. Verification (focused).**
- Client: `ApplicationVariationLineEntry` 21/21, exit 0, no unhandled errors. Before the correction it was 1 failed / 19 passed: Codex's reproduction.
- Server: targeted `po001VariationGrouping` (Codex, S25 and Slice 7A linkage tests) 19/19, exit 0, no unhandled errors. Server, full focused suites: po001VariationGrouping 40/40 and applicationVariationReconciliation 5/5, both exit 0, no unhandled errors. Two unmodified baseline teardowns (applicationVariationReconciliation, and variationAccountCertificateAssessment in §19.13) leave user triggers disabled, and the first re-applies older migration SQL over the 078 protect_variation_account_identity function. Both were restored on buildlite_test (triggers re-enabled; idempotent 078 re-applied, which 079 does not overlap), and the markers match the pre-run state.
- 078/079 functions and triggers were checked before and after; they were unchanged, with no disabled triggers.
- Guarded `buildlite_test` only, sequential. No migration (frontier 079).

**Changed files in this correction** (within the uncommitted Slice 7B set; nothing staged):
- `client/src/components/ApplicationVariationLineEntry.jsx` (ownership; reference `norm`);
- `client/src/components/ApplicationVariationLineEntry.test.jsx` (reproduction and variants; reference boundary);
- `server/services/applicationVariationRepository.js` (reference key and SQL; this also covers the cumulative register, which calls `referenceRefusal`);
- `server/test/po001VariationGrouping.test.js` (reference boundary on both creation paths);
- `docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md` §8.6 (write-quiescence condition);
- this addendum (§19.10 step 5, §19.14), `CURRENT_STATE.md`, `PROJECT_SPINE.md` and the UAT supplement.

**Remaining material limitations.**
- The write-quiescence procedure depends on the Render database role being able to `ALTER DATABASE` and terminate backends. This is unverified [VERIFY], and without it rollback to 068a935 is excluded.
- Reference uniqueness is enforced on the application creation paths, not by a database constraint.
- The older entry screens need durable operation identity before exposure.
- Session recovery is same-tab only.

**Mandatory Slice 7C gates (retained).**
- a guarded read-only hosted certificate-history inventory;
- a contradictory CE/VA linkage inventory;
- the missing-versus-contradictory interpretation;
- a backup and recovery checkpoint;
- the 076–079 sequence;
- matching API and client deployment;
- activation-aware and capability-aware rollback;
- **enforced write quiescence for any incompatible-version rollback** (now: rollback to `068a935` excluded until independently established, §19.15);
- separate explicit hosted activation approval;
- independent Valhalla UAT.

CE-003 remains a commercial launch requirement, with focused discovery after PO-001. Master Improvement Register v1.1 and all IDs are preserved. No commit, push, hosted access, migration, deployment, activation or email. Both notice dispatch suspensions remain enabled. Wave C3 remains paused. Contractual notice Slice 4 remains outside scope.

### 19.15 Codex final GO, binding rollback decision and commit (4 December 2026)

**Final independent acceptance (Codex final GO for committing Slice 7B).**
- The exact delayed-success reproduction passed, and operation and attempt ownership passed. Newer form fields, stored payload, request identity, busy/recovery state and feedback stay protected. Stale refusals and uncertain responses cannot end newer attempts.
- Reference semantics passed across both server creation paths and the client: surrounding whitespace and case are ignored, and internal whitespace stays significant.
- All previously accepted commercial and financial findings remain accepted (§19.13, §19.14).
- Codex verification:
  - client tests 41/41, exit 0;
  - focused server tests 5/5, exit 0;
  - the exact independent race reproduction passed, exit 0;
  - the 078/079 functions and triggers are intact, with no disabled user triggers;
  - diff check passed.
- No additional migration (frontier 079).
- **TEST-002:** S4 and S24 independently accepted. S25 (capability-aware and activation-aware inventory) independently accepted, subject to the rollback restriction below.
- All planned PO-001 local development and independent commercial acceptance are complete.

**Binding rollback decision (Product Owner, 4 December 2026).** Routine rollback to `068a935` is **excluded** until enforced write quiescence has been independently established and verified (Product Owner binding decision, 4 December 2026). The previously proposed read-only default procedure (Render API suspension, `default_transaction_read_only`, backend termination and a probe write) is **not** an approved write barrier: `BEGIN READ WRITE` overrides the default, and suspension plus termination does not prevent an overriding client from reconnecting. Forward corrective release is the normal recovery strategy. Category C database recovery requires separate explicit approval. The read-only compatibility inventory (`po001_rollback_compatibility_readonly.js`, database-wide) remains mandatory evidence for any future proposed older-version rollback, but does not authorise one on its own. §19.10 step 5, §19.14 item 3 and Operations Manual §8.6 are amended accordingly. No other rollback mechanism is developed or investigated now. This restriction did not block the Slice 7B commit.

**Commit.** The complete Slice 7B implementation, its tests and this documentation are committed and pushed on `buildlite-V1-1` (one commit on `e7c17da`; 46 files, listed in §19.9, §19.12, §19.13 and §19.14). Not deployed. Hosted `068a935`, frontier 075. Activation off.

**Slice 7C (outstanding; requires separate authorisation).** These gates are retained:
- a mandatory guarded read-only hosted historical certificate inventory before the new rounding methodology is deployed, covering:
  - historical monetary evidence and calculation versions;
  - missing or contradictory evidence, with the affected package and certificate identities;
- a contradictory CE/VA cost-code linkage inventory;
- interpretation of missing evidence versus proven financial errors;
- no automatic historical rewriting;
- an appropriate backup and recovery checkpoint;
- the controlled migration sequence 076, 077, 078, 079, all Category B;
- matching API and client deployment;
- health and readiness verification;
- the activation-aware and capability-aware recovery restrictions above;
- separate explicit hosted activation approval;
- independent Valhalla UAT.

Also retained:
- the CVR storyboard presentation observation, for UAT;
- the older entry screens' durable request identity requirement, before any future exposure;
- the dormant VO/payment-discovered regularisation pre-exposure safeguards.

CE-003 (proactive responsibility and contra-charge recovery) is the next commercial workstream after PO-001. Master Improvement Register v1.1 and all IDs are preserved. No hosted access, inventory, migration, deployment, activation or email. Both notice dispatch suspensions remain enabled. Wave C3 remains paused. Contractual notice Slice 4 remains outside scope.

## 20. Hosted Valhalla UAT corrections and procurement eligibility decision (7 December 2026; Codex GO, committed)

**Independent acceptance (Codex GO, 7 December 2026).** Codex accepted all four commercial requirements:
- company-master procurement eligibility without budget or CVR prerequisites;
- correct CVR recognition of unbudgeted commitments, preserving the locked Site Start Budget, and null budget values where the budget is unestablished;
- refusal of unsupported multi-code procurement routes, including activation suspension before approval;
- the CVR description fallback, with no financial or historical snapshot changes.

Independent verification passed 6 database tests, 1 label test and 19 client tests, all exit 0. The corrections are committed and pushed on `buildlite-V1-1` as a Category A application-only release, awaiting the Product Owner's manual Render and Netlify deployment.

**Product Owner decision (7 December 2026).** The company cost-code master is the authority for procurement eligibility, not the development budget. It supersedes the §18.8 development-established restriction for purchase orders.
- **Eligible codes.** Every active, unique Company Cost Code of the tenant may be used on single- and multi-code orders.
- **No prerequisites.** No development budget, CVR membership, previous order, onboarding action, mandatory reason or navigation to the CVR.
- **Retained.** Tenant isolation, canonical cost-code identity, active-code validation and PO approval authority.
- **Unchanged.** Variation, CE and VO allocation (the §A allocation gate) is not changed by this decision.

**Implementation.**
- **Server rule.** At save and amend, `multiCodeOrderRefusal` requires every distinct line code of a split order to resolve through `resolveCanonicalCostCode` to exactly one active Company Cost Code of the tenant. Otherwise it returns 409 `cost-code-not-active`, naming each code as not in Company Cost Codes, inactive, or ambiguous. Nothing is saved.
- **Approval checks.** At contractual submission and approval the existing canonical attribution gate keeps precedence: approval freezes canonical order lines (`freezeOrderLines`) and refuses any line without a unique active Company Cost Code with 409 `order-lines-not-attributable` and per-line detail. This includes a code deactivated after submission. Nothing is recorded.
- **Development list.** `establishedCodes` and `GET /api/po/development-cost-codes` remain, informational only, for recovery attribution. Their labels now carry the cost-code description.
- **Client.** Line pickers use the same company-master picker as the header: number, description, trade and element search; codes already on the order are listed first. There is no development fetch and no greyed or blocked codes.
- **Kept from the hosted UAT corrections.** The explicit Single / Multiple cost code choice in Order Details, description labels, and the fix for the lost first keystroke when typing over a chosen code.

**CVR recognition (existing mechanism reused; nothing new written).** The governed CVR engine builds its rows from the union of commitment, certificate, actual, input and budget keys. An approved commitment on any code therefore becomes a CVR row with no onboarding.
- **Development with an authority budget.** A code with no allowance takes original and current budget 0 from the live budget document, which is read only.
- **Development with no budget authority.** The budget stays null (unestablished); no zero budget is manufactured.
- **Unchanged.** Historical CVR snapshots and approved evidence.

**Verification (guarded `buildlite_test`).**
- **Saving orders.**
  - Any active code saves on an established development without onboarding.
  - On a development with no budget, CVR or orders, multi- and single-code orders save, and no CVR period or budget is created.
  - A missing, inactive or other-tenant code, or an amendment to one, returns 409 and nothing is saved.
- **CVR with a Site Start Budget** (5510 £100,000, 5520 £50,000), order 5510 £20,000 + 5590 £8,000 approved as a contractual account:
  - frozen lines are 5510 £20,000 and 5590 £8,000;
  - CVR 5510 is committed £20,000 against a £100,000 budget;
  - 5520 is £0 against £50,000;
  - 5590 is committed £8,000 against £0 original / £0 current budget;
  - budget authority is unchanged at 1 event, 2 lines, £150,000.
- **CVR with no budget,** 5520 £1,200 + 5590 £300: both are committed with a null budget, and there are 0 budget events.
- **Approval-time checks.** A code deactivated after submission is refused at approval by the canonical gate (`order-lines-not-attributable`), with nothing committed. The legacy route with activation off is unchanged.
- **Regression (sequential).**
  - `po001ContractPackageIdentity` 28/28, including the canonical-gate precedence tests 13 and 20;
  - `po001VariationGrouping` 40/40, `po001CertificateAttribution` 31/31, `po001MixedValuation` 18/18;
  - `poApprovalPackage` 15/15, `purchaseOrderTenantNumbering` 6/6, `rbacIdentityFoundation` 17/17;
  - `criticalApplicationContainment` 16/16 (an earlier run had one transient failure in its concurrency-race test).
  - Client: 31/31.
- **Local browser acceptance.** Real client and API on the guarded `buildlite_test`, with description-only codes shaped like the Valhalla chart:
  - **Single code, development with no budget and no CVR.** Searching "enabl" found 4101 — Enabling Works, which was selectable. Order S0093 for £12,000 was submitted and approved, and froze 4101 £12,000. The CVR register still says the first CVR cannot be started (unestablished). There are 0 budget events. The live CVR shows 4101 committed £12,000 with a null budget.
  - **Multiple codes, Site Start Budget on 5470 / 5545 / 5571 only (£125,000).** The line pickers offered 4110 — Demolition (not in the budget) and 5470 — Plot Drainage with no greying. "Net by cost code" showed 4110 £5,000 and 5470 £20,000. Order S0094 was approved; its frozen lines match.
  - **Draft CVR P01 worksheet for S0094.**
    - 4110: budget £0, committed £5,000, EFC £5,000, variance −£5,000.
    - 5470: budget £42,000, committed £20,000, uncommitted £22,000.
    - Totals: original budget £125,000 (unchanged), committed £25,000, EFC £130,000.
    - Budget authority is unchanged at 1 event, 3 lines, £125,000.
  - **Cleanup.** The harness and fixtures were removed, including the orders, packages, CVR period, budget, codes and the local activation event. Activation is back to its prior state (off).
- **Observation.** The CVR worksheet Description came only from manual CVR inputs or budget lines, so a code recognised only through a commitment showed "—" (here 4110). Corrected in §20.1.

**Known pre-existing limitation.** Non-contractual multi-code orders (materials or plant, or subcontract orders on the legacy route with activation off) are committed in the CVR to the order's header code. Only contractual accounts attribute commitment line by line. Resolved for this release by §20.1 (Multiple mode restricted).

### 20.1 Release closeout (Product Owner, 7 December 2026)

The procurement eligibility principle and the browser results above were accepted. Two bounded corrections were made, with no migration and no hosted data change.

**1. Multiple cost codes only on contractual subcontract orders.** Multiple mode is offered only where the CVR attributes commitment line by line: a subcontract order while contractual accounts are active.
- **Client.** The Single / Multiple choice appears only for such an order. Materials, plant, and subcontract orders while contractual accounts are off show the single cost-code picker, as before Slice 7A.
- **Existing split orders are never collapsed.** For example, an older draft, or a draft whose type is changed away from Subcontract. The lines keep their codes and the Multiple option is disabled. A message says Multiple is available only on contractual subcontract orders, and the user must put every line on one code and choose Single before saving. The existing Multiple → Single guard still refuses while lines differ.
- **Server** (`multiCodeModeRefusal` / `assertMultiCodeModeSupported`): a split order (two or more distinct codes) returns 409 `multi-code-not-supported` with an actionable message:
  - at save and amend, unless it is a subcontract order with contractual accounts active;
  - at submission, unless the recorded submission mode is contractual (the refusal rolls back the intent, and the draft is unchanged);
  - at approval, unless the pending order's intent is contractual. A split order already pending on the legacy route is therefore not approved into header-code attribution. It can still be rejected and amended, and nothing is rewritten.
- **Historical records.** Approved orders, packages and CVR snapshots are not re-checked or changed.
- **Unchanged.** Single-code orders, including multi-line orders on one code, keep their existing routes.
- **Future development.** Multi-code allocation for materials, plant and other non-contractual procurement is recorded as an Improvement Register candidate. The long-term intention is correct multi-code allocation on all appropriate order types.

**2. CVR description fallback.** A live CVR row with no manual input description and no budget description now takes the company cost-code master description. The engine reads it from the commercial hierarchy document it already receives: `costCodeLabel`, which is `cost_codes.description`.
- **Source of the description.** A Draft period uses the live company master. Lock uses the hierarchy document captured at submission. Locked snapshots are read as stored, so historical descriptions are preserved.
- **Unchanged.** Cost-code identity, the label, original budget and every financial value.

**Verification (focused, sequential, guarded `buildlite_test`).**
- **Server.**
  - `po001VariationGrouping` 41/41. A new allocation-mode test covers: materials and plant split saves refused; single-code multi-line orders unchanged; a contractual split order saves; with activation off, the save and the amendment of an existing split draft are refused with the draft unchanged.
  - The legacy block now covers: submission refused and the draft not collapsed; a pending legacy split order refused at approval with nothing committed, and still rejectable.
  - The CVR assertions check that 5590 (commitment only) shows the company description "Attenuation", that the 5510 budget description is kept, and that the values are unchanged.
  - `po001ContractPackageIdentity` 28/28. In S24 a single-code multi-line legacy order keeps the legacy route, and a multi-code one is refused at submission, unchanged, with no intent.
  - Also passing: `po001CertificateAttribution` 31/31, `po001MixedValuation` 18/18, `poApprovalPackage` 15/15, `cvrCloseEngine` 20/20, `cvrCommercialEvidence` 10/10, `cvrPeriodApproveSnapshot` 62/62, `cvrDevelopmentBudgetOverlay` 1/1.
  - `cvrCommercialHierarchyAuthority` 2/4: tests 3 and 4 fail on the test fixture's "Permission required: cvr.submit". This is identical with the committed engine, so it is pre-existing and not caused by this change.
- **Client.** 33/33. New tests cover: no allocation choice for materials or plant, or for subcontract orders with activation off; an existing split kept, Multiple disabled, an explanation shown and saving blocked after a type change; Single still refused while lines differ.
- **Local browser** (real client and API):
  - Materials and Plant show only the single cost-code picker. Subcontract with contractual accounts active offers Single / Multiple.
  - A split order (4110 £5,000 / 5470 £20,000) changed to Materials kept its lines and "Net by cost code". Multiple was disabled and the explanation shown. Save Draft was blocked with no request sent.
  - The Draft CVR worksheet for an approved contractual order showed 4110 "Demolition" (budget £0, committed £5,000) beside 5470 "Plot Drainage" (£42,000 / £20,000). Totals were £125,000 budget and £25,000 committed, unchanged.
  - Fixtures and harness removed; activation restored to off.

