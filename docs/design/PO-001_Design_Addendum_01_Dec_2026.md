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
