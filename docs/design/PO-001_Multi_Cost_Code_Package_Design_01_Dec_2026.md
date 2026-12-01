# PO-001 multi-cost-code subcontract packages: design gate (1 December 2026)

Design only, for Product Owner approval and Codex review. No application, schema, hosted or configuration change accompanies this document. Baseline `ad71f13` (hosted `bf96766`, frontier 075). Register: PO-001 (launch blocker), TEST-002 (developed alongside), with CE-002, VA-001, CERT-002, MAT-002, CVR-005 linked. Builds on `Phase_2C_Multi_Cost_Code_Discovery_01_Dec_2026.md`.

**Status:** approved by the Product Owner on 1 December 2026, as amended by `PO-001_Design_Addendum_01_Dec_2026.md`, which governs where they differ: design-gate corrections B1–B4 (addendum §10) and the final rounding and activation/rollback decisions (addendum §9). Slices 0 and 1 authorised.

**Objective:** one subcontractor, one subcontract order, one commercial account, many cost codes, with attribution flowing once from source facts into certification and CVR, and no routine cost-code reselection by the QS.

## 1. Current position

### Reusable capabilities

- **PO lines** already carry a per-line `costCode` in the PO payload; the PO PDF prints lines; approval, terms binding and numbering are per PO and are unaffected by codes.
- **Canonical identity:** `costCodeIdentity` (f823be8) resolves label-form references to one active tenant Cost Code Master record using the CVR key rule. Reuse for every new attribution.
- **VO lines** already hold canonical `cost_code_id` per line with signed values, Additional/Replaces allocation, substitution and issue lifecycle.
- **Commercial Events** carry `cost_code`; recovery deductions on certificates come from CE sources, so recoveries are already attributable.
- **Variation Account** items carry an immutable `cost_code` (migration 033 trigger forbids change), identity-local Payment Authority, credit retirement and substitution (074/075). Attribution per VA item is therefore already a stable identity.
- **Certificates** freeze a valuation snapshot of every matrix cell (plot, stage, contract, previous, this certificate) at lock; VA assessments, CE/VO commercial lines and recoveries are separately evidenced. A per-code breakdown can be derived from frozen facts without re-entry.
- **CVR** already works per cost code (budget, R/U/S, change exposure, Projected Adjustment, movements, worksheet). Its methodology does not change; only the attribution of package facts to codes does.
- **Ledger** actuals and accruals are already resolved to canonical codes (migration 061). No change.
- **Development applicability:** `cvrMembershipService` / `cvrForecastOnboardingService` govern which codes belong to a development's CVR; reuse rather than create a new gate.

### Single-cost-code assumptions and their consequences

| Assumption | Where | Consequence today |
| --- | --- | --- |
| Package identity = development + supplier + **one** cost code (`order_key`), from `getPoCostCode` (header or first line) | `packagePoExtract`, `packageMaterialisation`, `packageKey`, client `subcontractOrders` | A £2m groundworks order is filed under its first line's code. Separate orders to the same supplier on the same code are merged into one package. |
| PO form writes the header code onto every line | `POForm.jsx` | Multi-code lines cannot be created in the UI; only imported or API data has them. |
| CVR commitment = whole order value to the package code; VOs and CEs grouped by `orderKey` | `cvrCloseEngine.buildCommitmentsByCostCode`, client `cvrEngine` | Original commitment and formal changes all land on one code: roads, sewers and foundations would be reported as one line. |
| CVR certification = whole certificate gross to the package code | `cvrCloseEngine.buildCertifiedByCostCode` | Certified cost and the R floor are misattributed by code; package totals reconcile but code totals do not. |
| Matrix is plot × stage only; stages are labels without codes; one matrix per package | migration 007, `orderMatrixValidation` | No governed code per stage and no non-plot infrastructure items (roads, sewers) except as pseudo-plots. |
| VA items take the package code; `cvrVariationExposure` flags item/package mismatch as ambiguous | `certificateVariationWorkflow`, `cvrVariationExposure` | A variation to roads in a multi-code package cannot be attributed to roads. |
| Direct VO alternative codes withheld (Phase 2C containment) | `variationOrderRepository.assertDirectCostCodeScope` | Correct today; must be replaced by package/development-governed validation, not simply removed. |

Twenty-six server services reference `order_key`; it must remain the stable package key for existing packages.

## 2. Proposed model

### 2.1 Contractual package identity

- A package represents **one subcontract (governing PO)**, not one cost code.
- **Existing packages keep their `id`, `order_key` and `cost_code` unchanged** and keep today's behaviour (attribution mode `single_code`).
- A newly approved subcontract PO whose lines resolve to more than one canonical code materialises a **multi-code package** keyed by the contract: `order_key = <development>::<supplier>::po:<PO number>` (no code component). `packages.cost_code` holds the primary code (largest line value, ties by line order) for legacy display only; no financial calculation reads it for multi-code packages.
- Single-code orders stay exactly as now (same key format, same merging), so routine single-code work is unchanged.

### 2.2 Attribution model: attribute once at the source fact, inherit downstream

| Fact | Attribution | Set by | QS effort |
| --- | --- | --- | --- |
| Original order line | canonical `cost_code_id` per line, frozen at PO approval into `package_order_lines` | PO line cost code (header code defaults every line) | Pick a code only when splitting an order |
| Matrix stage (plot work) | `costCodeId` per stage column | Defaults from PO lines by name match, confirmed once at matrix setup/import | Once per matrix |
| Matrix infrastructure item (non-plot) | `costCodeId` per row | Same | Once per matrix |
| Matrix cell progress | inherits row (infrastructure) or column (plot) code | — | None |
| VA item | one canonical code per item (existing immutable column, plus `cost_code_id`) | Defaults: single-code package → package code silently; multi-code → chosen at creation, or inherited from the linked CE/VO | Once per variation, only in multi-code packages |
| Claims, assessments, PA, credit retirement, substitution | inherit the VA item code | — | None |
| CE | `cost_code` (existing) | Defaults as VA | Once, only when not inferable |
| VO line | `cost_code_id` (existing) | Defaults from the linked VA item / CE; otherwise package or development codes | None when linked |
| Certificate gross by code | derived at lock from frozen cells, VA assessments and CE/VO valuation lines (recoveries excluded); stored in lock evidence; must sum to certificate gross in pence | System | None |
| Certificate recoveries by code | separate signed schedule of recovery deductions by source CE code; must sum to the certificate's signed recovery total in pence (B1) | System | None |
| CVR commitment, certification, exposure by code | read from the facts above | System | None |

Allowed codes for new attribution: the package's order-line codes plus codes that are members of the development's CVR (existing membership/onboarding services, zero budget permitted). A code outside the development requires the existing governed onboarding route first. No positive-budget gate.

### 2.3 Consistency across VA, CE, VO, certification and CVR

- **One identity per liability:** a VA item, its claims, assessments, PA and retirements, and any VO line that formalises it, must share one code. The existing identity check (VO line code must equal linked VA code) already rejects cross-code formalisation; it becomes the deliberate rule rather than a containment.
- **No duplicated exposure:** formalisation remains identity-local, so partial/full Replaces reduce that VA item's exposure on the same code by the formalised amount.
- **Commitment:** original order lines by code + VO lines by their own code + qualifying CE contract changes by CE code (replacing today's grouping by package code).
- **Certification:** two separate signed per-code schedules (addendum §10, B1): gross (ordered cells by cell code; VA assessments by item code; CE/VO valuation lines by their code) and recovery deductions (by source CE code). Contractual gross excludes recoveries, as in `paymentCertificateFinancials.js`. The CVR's combined certified position (gross plus signed recoveries, as `getApprovedCertificateValue` does today) is derived per code from the two schedules. Retention, VAT, net payment, Payment Authority totals and notices remain package-level and unchanged.
- **CVR:** R/U/S, change exposure, Projected Adjustment, previous-period movement and worksheet consume the per-code facts; package totals reconcile exactly to the sum of codes. Accounting/variation overlap stays disclosed QS judgement.
- **Server and client parity:** the client `cvrEngine` must consume the same attribution (or server results) so screens and reports agree.

## 3. Schema (one additive Category B migration, 076)

1. `package_order_lines`: client, package, PO number, line number, canonical `cost_code_id` and code snapshot, description, signed net value, created at approval; immutable trigger; unique per PO line.
2. `packages.attribution_mode` (`single_code` default, `multi_code`).
3. `package_variation_account_items.cost_code_id` (nullable; existing text code retained and still immutable).
4. No table for certificate breakdown: stored in the existing immutable lock evidence (valuation snapshot / source authority) with sum validation.
5. Matrix: no column change; payload gains stage `costCodeId` and typed infrastructure rows (validation and mapper change, existing `plot-stage` layout extended compatibly).

## 4. User experience

- **Order creation:** single-code orders unchanged. A "Split across cost codes" action reveals a per-line code column (searchable canonical picker limited to package/development codes) and live subtotals by code and in total. Lines paste from Excel. One order, one approval, one terms binding, one document; the PDF shows a cost-code summary.
- **Valuation matrix:** two sections in one matrix: *Plot works* (plots × stages, each stage tagged with a code) and *Infrastructure* (rows such as Roads – base course, Sewers – foul, each with a code and a value). Import maps columns/rows once; codes default from the order lines and are remembered. A reconciliation strip shows matrix versus order by code and in total. Progress entry is unchanged (value or %), so monthly assessment is no slower than today.
- **Variations:** in single-code packages nothing changes. In multi-code packages, Add Variation asks for the code once (defaulting from the linked CE or from the package's most recent code choice); everything after is inherited.
- **Certificates:** no redistribution. A read-only "By cost code" panel and PDF appendix show this certificate and cumulative gross by code.
- **CVR:** existing screens, now with correct code lines; package drill-through lists contributing order lines, matrix items and variations.

## 5. Historical compatibility and migration approach

- Migration 076 is additive; existing packages default to `single_code` and every existing calculation continues to use today's package-code rule for them, so locked CVRs, certificates, issued documents and identities are unchanged.
- **Read-only diagnostic before any hosted migration:** list approved subcontract POs whose lines resolve to more than one canonical code, with their package, certificates and locked CVR periods. These are explicitly *ambiguous historical attribution*; nothing is redistributed.
- **New multi-code orders** use the new model from approval onwards.
- **Conversion of an existing package** to `multi_code` is a governed, audited action only where the Product Owner decision in §8 permits it; prior locked certificates keep their single-code evidence, and any opening split of previous certification must be entered once with reason and reconcile to the prior total.

## 6. Independent numerical acceptance scenarios (TEST-002)

Hand-calculated from the accepted methodology, not from the implementation. Synthetic codes: 5510 Roads, 5520 Sewers, 5110 Foundations, 5120 Oversites and slabs, 5530 Plot drainage, 5571 External works, 5580 Topsoil, 5590 Attenuation (new). Retention 5% at package level; amounts net of VAT; 100 plots.

**Order (£2,000,000) and matrix.** Plot works: Foundations 100 × £5,000 = £500,000; Oversites 100 × £4,000 = £400,000; Plot drainage 100 × £1,500 = £150,000. Infrastructure: Roads £450,000 (base course £250,000, binder £120,000, surface £80,000); Sewers £350,000 (foul £200,000, storm £150,000); External works £100,000; Topsoil £50,000. Matrix reconciles to the order by code and in total.

**Site Start budget:** 5510 £450,000; 5520 £350,000; 5110 £520,000; 5120 £380,000; 5530 £160,000; 5571 £100,000; 5580 £60,000; 5590 £0.

| # | Scenario | Independent expected result |
| --- | --- | --- |
| S1 | Original commitment by code | R = 450,000 / 350,000 / 500,000 / 400,000 / 150,000 / 100,000 / 50,000 (total 2,000,000). U = 0 / 0 / 20,000 / 0 / 10,000 / 0 / 10,000 (40,000). S = 450,000 / 350,000 / 520,000 / 400,000 / 160,000 / 100,000 / 60,000 (2,040,000). |
| S2 | Cert 1 ordered work | Roads base 36% = 90,000; Sewers foul 35% = 70,000; Foundations 10 plots = 50,000. Gross 210,000; retention 10,500; net 199,500. |
| S3 | Cert 2 cumulative with exceptional PA | Cumulative ordered: Roads 200,000; Sewers 150,000; Foundations 125,000; Oversites 20 plots = 80,000. VA-0002 (Sewers, forecast 8,500) assessed 6,000 under Payment Authority. This cert 351,000 (110,000 / 86,000 / 75,000 / 80,000 incl. 6,000 variation on Sewers); cumulative 561,000; retention 17,550; net 333,450. |
| S4 | Cert 3 with credit, retirement and signed correction | VA-0002 cumulative 6,000 → 4,000 (credit −2,000, PA retirement −2,000, effective PA 4,000). Foundations correction 125,000 → 120,000 (−5,000). Roads 260,000 (+60,000); Oversites 37 plots = 148,000 (+68,000); Plot drainage 20 plots = 30,000 (+30,000). This cert 151,000; cumulative 712,000 = 260,000 / 154,000 / 120,000 / 148,000 / 30,000; retention 7,550 (cumulative 35,600 = 5% of 712,000); net 143,450. Code totals sum to package totals in every certificate. |
| S5 | Variations on different codes | VA-0001 Roads forecast 12,000 → Roads EFC 462,000; VA-0002 Sewers 8,500 → Sewers EFC 358,500. |
| S6 | New development code | VA-0003 Attenuation (5590, budget 0) forecast 25,000 → 5590 EFC 25,000; certifying 10,000 under PA leaves EFC 25,000 (certified variation counted once, as accepted Phase 2B scenario A). |
| S7 | Partial then full formalisation | VO-0001 Roads 7,000 replacing part of VA-0001: Roads commitment 457,000, remaining exposure 5,000, EFC 462,000. VO-0002 Roads 5,000: commitment 462,000, exposure 0, EFC 462,000. No duplication at any step. |
| S8 | CVR movement by code | P01 total EFC 2,040,000. P02 after S5–S6: 5510 +12,000, 5520 +8,500, 5590 +25,000 → 2,085,500. P03 after S7 and S4 credit: movement 0 on 5510 and 5520. |
| S9 | Locked history | Cert 1 breakdown and the P01 locked CVR are unchanged after Certs 2–3, VOs and any later attribution change. |
| S10 | Single-code regression | Existing Welford S0017 (5571) values unchanged: package certification £4,000 after Certificate 5, code 5571 EFC £21,000, change exposure £11,000. |

Budgets for Roads and Sewers equal commitment so that formalisation cases do not depend on budget-headroom absorption; headroom cases already covered by the accepted Phase 2A scenario F remain separate.

## 7. Implementation slices (each independently verifiable and releasable)

1. **Acceptance harness and diagnostic** — TEST-002 fixture as complete-engine tests (initially failing where unsupported) plus the read-only hosted diagnostic of multi-code POs. No behaviour change.
2. **Contract identity and order lines** — migration 076; multi-code package materialisation; PO form line codes and subtotals; frozen order lines; CVR commitment by order line (server and client). Passes S1 and S10. Category B.
3. **Matrix attribution** — stage codes, infrastructure rows, import mapping, reconciliation strip. Passes the order/matrix reconciliation. Category A.
4. **Certificate breakdown and CVR certification** — per-code breakdown frozen at lock, panel and PDF appendix, CVR certification by code. Passes S2–S4 and S9. Category A.
5. **Variation attribution** — VA item codes, CE defaults, VO line validation against package/development codes (replacing the Phase 2C containment), exposure by item code. Passes S5–S8. Category A.
6. **Governed conversion of existing packages** — only if approved (§8). Category A or B depending on decision.
7. **Hosted UAT** on a realistic groundworks package, then register closeout.

## 8. Product-owner decisions

1. **Contract grouping:** confirm that a multi-code package is identified by its subcontract order, and that a later order to the same subcontractor joins that package only by explicit QS selection (never automatic merging by supplier).
2. **Matrix versus order reconciliation:** should a by-code mismatch between matrix and order block certification, or be shown as a disclosed variance the QS accepts (current MAT-002 approach)?
3. **Existing packages:** leave existing single-code packages as they are until closed, or permit a governed conversion with a one-off opening split of previous certification by code entered with reason?
4. **Variations spanning several codes:** confirm one cost code per Variation Account item (a variation affecting roads and sewers is recorded as two items), keeping claims, assessments and authority identity-local.
5. **Additional development codes:** confirm that new attribution may use any code that is a member of the development's CVR (zero budget allowed), and that codes outside the development must first go through the existing onboarding route.

Assumptions (not decisions): retention, VAT, notices and Payment Authority totals stay package-level; recoveries are attributed through their source CE code; the CVR methodology, Site Start Budget, Uncommitted rule and QS Projected Adjustments are unchanged.
