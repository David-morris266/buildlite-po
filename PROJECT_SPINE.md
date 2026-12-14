# BuildLite Project Spine

## Current checkpoint - 14 December 2026 (hosted Valhalla UAT checkpoint; next priority CE-003)

Read this section first; dated sections below are historical. Status detail is in the `CURRENT_STATE.md` current checkpoint.

- **Release:** `0f7f7c0` on `buildlite-V1-1`, deployed manually (Category A; frontier 079). It contains:
  - the two-section variation account with valuation before release;
  - the full-width certificate workspace;
  - the light/dark theme and favicon;
  - company-wide variation cost-code selection;
  - test database guard isolation.
  - Codex final GO.
- **Hosted checkpoint passed:** S0019 Payment Certificate 2 (Brookfield Drainage Ltd, Welford Road), gross £112,106.66, net £109,303.99. The CVR reconciles: certified +£112,106.66, EFC +£3,500 on 5001. Not exhaustive acceptance of every variation or notice scenario.
- **Backlog:** Master Improvement Register v1.2 (`docs/Improvement Register/BuildLite_Master_Improvement_Register_v1_2.xlsx`), accepted by the Product Owner 14 December 2026; v1.1 retained as history.
- **Outstanding:** carried under existing Master Improvement Register IDs, recorded in v1.2. Includes Payment Approval certificate review, certificate presentation, terminology, light-theme refinement, governed save-evidence recovery, the test-ledger discrepancy and further variation scenario testing.
- **Unchanged:** Valhalla's activation and both notice dispatch suspensions; Locked certificates and CVR snapshots.
- **Next:** **CE-003**, responsibility, contra-charges and commercial recovery. The approved variation and recovery prototype is the target experience. Not commenced. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 9 December 2026 (S0019 grouped variation certification)

Read this section first; dated sections below are historical. Status detail is in the `CURRENT_STATE.md` current checkpoint.

- **S0019 grouped variation certification (PO-001):** Codex final GO on 9 December 2026; committed and pushed on `buildlite-V1-1` (no migration, frontier 079).
  - A grouped contractor variation is claimed once and assessed per cost-code line within the certificate Variations table, through the existing group claim mechanism.
  - Separate application claim lines for grouped items are refused; genuine duplicate-reference protection is preserved.
  - The existing hosted S0019 Certificate 2 draft is completed by **Record revised application** in Stage 1, then **Claim and assess CV-0001** (claim £4,000; £1,500 / £2,500).
- **Release:** Category A, application only. The Product Owner deploys manually: Render commit selection, then Netlify publication.
- **Unchanged:** existing Locked certificates and locked CVR snapshots; the Site Start Budget and Projected Adjustments; Valhalla's activation state and both notice dispatch suspensions.
- **Retained observations (not developed):** as listed in the 7 December CVR checkpoint below.
- **Next:** manual deployment, hosted completion of the S0019 Certificate 2 draft, then resumed independent Valhalla UAT. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 7 December 2026 (S0019 CVR formal variation overlap)

Historical except where the 9 December grouped variation checkpoint above changes it.

- **S0019 CVR formal variation overlap (PO-001):** Codex final GO on 7 December 2026; committed and pushed on `buildlite-V1-1` (no migration, frontier 079).
  - Formalising an identified variation moves it from unresolved exposure to commitment without consuming the uncommitted budget allowance, so the EFC is unchanged on issue.
  - Explicit Site Start absorption, payment-discovered certification and actual cost keep their existing rules.
  - Lock reconciliation recomputes the recorded release; historical snapshots are unchanged.
- **Release:** Category A, application only. The Product Owner deploys manually: Render commit selection, then Netlify publication.
- **Unchanged:** existing draft and Locked certificates and locked CVR snapshots; the Site Start Budget and Projected Adjustments; Valhalla's activation state and both notice dispatch suspensions.
- **Retained observations (not developed):**
  - Raise VO is still visible on fully formalised variations.
  - Actual VO PDF output is for independent hosted UAT.
  - House type in the certificate grid.
  - "Unknown Development" package header.
  - Bulk plot selection usability.
- **Next:** manual deployment, then resumed independent Valhalla UAT. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 7 December 2026 (S0019 multi-code Variation Order)

Historical except where the CVR formal variation overlap checkpoint above changes it.

- **S0019 multi-code Variation Order (PO-001):** Codex GO on 7 December 2026; committed and pushed on `buildlite-V1-1` (no migration, frontier 079).
  - One formal VO may span several active company cost codes.
  - Raise VO formalises an existing multi-code variation with one linked line per Variation Account line (per-line `lineLinks`). Issued authority replaces the forecast exposure without double counting.
  - Direct VOs need no VA or CE.
  - The variation form lifecycle protects unsaved entries.
- **Release:** Category A, application only. The Product Owner deploys manually: Render commit selection, then Netlify publication.
- **Unchanged:** existing draft and Locked certificates; Valhalla's activation state and both notice dispatch suspensions.
- **Retained observations (not developed):**
  - Raise VO is still visible on fully formalised variations.
  - Actual VO PDF output is for independent hosted UAT.
  - House type in the certificate grid.
  - "Unknown Development" package header.
  - Bulk plot selection usability.
- **Next:** manual deployment, then resumed independent Valhalla UAT. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 7 December 2026 (S0019 exact monetary assessment)

Historical except where the multi-code Variation Order checkpoint above changes it.

- **S0019 exact monetary assessment (PO-001):** Codex final GO on 7 December 2026; committed and pushed on `buildlite-V1-1` (no migration, frontier 079).
  - Percentage-valued non-plot items accept % or an exact cumulative £, held as integer pence under `cumulative_assessment_v1`.
  - The % beside a £ assessment is indicative only.
  - The server refuses a £ assessment on unsupported valuation methods before anything is saved.
  - Historical certificates keep their original rules.
- **Release:** Category A, application only. The Product Owner deploys manually: Render commit selection, then Netlify publication.
- **Unchanged:** existing draft and Locked certificates; Valhalla's activation state and both notice dispatch suspensions.
- **Retained UAT observations (not developed):** House type in the certificate grid; "Unknown Development" package header; bulk plot selection usability.
- **Next:** manual deployment, then resumed independent Valhalla UAT. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 7 December 2026 (S0019)

Historical except where the monetary assessment checkpoint above changes it.

- **S0019 mixed valuation setup (PO-001):** Codex final GO on 7 December 2026; committed and pushed on `buildlite-V1-1` (no migration, frontier 079).
  - Plot matrix import with House type and the Cost Code row; cost-code text identity is preserved.
  - Remaining approved order scope is adopted without re-keying.
  - Valuation basis reconciles to the order (£858,000 across five codes).
  - PO form note explaining contractual activation.
- **Release:** Category A, application only. The Product Owner deploys manually: Render commit selection, then Netlify publication.
- **Unchanged:** Valhalla's activation state and both notice dispatch suspensions.
- **Retained UAT observations (not developed):** House type in the certificate grid; "Unknown Development" package header; bulk plot selection usability.
- **Next:** manual deployment, then resumed independent Valhalla UAT. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 7 December 2026

Historical except where the S0019 checkpoint above changes it.

- **Hosted Valhalla UAT corrections (PO-001):** Codex GO on 7 December 2026; committed and pushed on `buildlite-V1-1` (no migration, frontier 079).
  - Company-master procurement eligibility.
  - CVR recognition of unbudgeted commitments.
  - Multiple cost codes only on contractual subcontract orders.
  - CVR description fallback.
  - Picker usability fixes.
- **Release:** Category A, application only, deployed manually by the Product Owner: Render commit selection, then Netlify publication. Until then the deployed baseline is `9c7bb9d`.
- **Unchanged:** Valhalla's activation state and both notice dispatch suspensions.
- **Next:** manual deployment, then resumed independent Valhalla UAT. Start new assignments from the current `buildlite-V1-1` head.

## Previous checkpoint - 4 December 2026

Read this section first; dated sections below are historical. Status detail is in the `CURRENT_STATE.md` current checkpoint.

- **Baseline:** `9c7bb9d` (PO-001 Slices 3-7B) deployed by the Product Owner on 4 December 2026 as a Category B release.
  - Render was selected manually, then `npm run migrate` applied 076-079, then Netlify was published manually.
  - Frontier is **079**. Read-only verification passed: 17/17 protection triggers enabled.
  - Contractual activation was off at deployment, and both notice dispatch suspensions are enabled.
  - Start new assignments from the current `buildlite-V1-1` head.
- **Authorised:** contractual subcontract account activation for Valhalla Homes Ltd only. The Product Owner does this through Administration → Company → Contractual Subcontract Accounts.
- **Next:** Product Owner independent Valhalla UAT of PO-001.
  - No further development, deployment, migration or broad regression is authorised.
  - Rollback to `068a935` is excluded; forward correction is the recovery route.

## Previous checkpoint - 3 December 2026

Read this section first; dated sections below are historical. Status detail is in the `CURRENT_STATE.md` current checkpoint; the prioritised backlog is the Master Improvement Register v1.1 (`docs/Improvement Register/BuildLite_Master_Improvement_Register_v1_1.xlsx`); evidence is in the dated UAT supplement.

- **Baseline:** deployed baseline `068a9354053d89ddb9a24b29c93cd2245db5f02d` (PO-001 Slices 0–2, Category A) on Render and Netlify, deployed by the Product Owner on 2 December 2026; migration frontier **075**. Start new assignments from the current `buildlite-V1-1` head.
- **Completed:** the Phase 2A, 2B and 2C commercial programme (certification and authority integrity, credit retirement, cumulative variation certification, governed forecast minimums, unified Variation Account and certificate presentation). Accepted on the Valhalla Welford Road pilot. The direct VO cost-code correction recovered and issued hosted S0017/VO-0001 for GBP 1,750 against cost code 5571.
- **Completed:** the Phase 1–3 polishing programme; Phase 3 Outbox and email presentation accepted on hosted 1 December 2026 (controlled delivery verification of the revised wording outstanding, CERT-008).
- **Next:** PO-001 multi-cost-code subcontract orders and packages, the next major development workstream, on its separate development brief, with TEST-002 independent numerical acceptance scenarios developed alongside it. Master Improvement Register v1.1 accepted 1 December 2026 with milestones: controlled customer pilot, commercial launch and future product development.
- **Commercial launch requirement:** PO-001, multi-cost-code subcontract packages (in progress). Design approved 1 December 2026; Slices 0–1 (TEST-002 expected results, read-only attribution diagnostic, attribution engine in legacy mode) accepted by Codex independent GO on 1 December 2026. Slice 2 (signed cumulative valuation corrections; governed corrections restore corroborated ordered authority; unsupported credits never release it) was independently approved by Codex final GO on 2 December 2026 and committed with Slices 0–1. Slices 0–2 hosted acceptance (owner-reported) was recorded on 2 December 2026 on S0016 Certificates 3–4 and CVR 5545; hosted usability findings are mapped to existing Register IDs for Slice 4. Slice 3 (dormant contractual package identity, migration 076, Category B) was accepted by Codex final GO and committed and pushed on 2 December 2026; it is not deployed and activation is off. Slice 4 (mixed valuation methods, per-code matrix reconciliation and variance acceptance, usability fixes A–D, migration 077 Category B) was accepted by Codex final GO and committed and pushed on 2 December 2026 (addendum §15, §15.8); not deployed. It also implements the Product Owner rounding decision as frozen version `cumulative_entitlement_v1`: movement = rounded cumulative entitlement less actual frozen prior value, so correction cycles no longer drift by a penny and locked history is never rewritten. The three Codex P1 findings (changed valuation basis, prior evidence corroboration, certified cost-code reassignment) were independently resolved (addendum §15.7). Before deploying the new rounding methodology, a guarded read-only hosted certificate-history inventory is MANDATORY, and browser acceptance of the valuation-basis disclosure notices is outstanding. Slice 5 was accepted by Codex final GO and committed and pushed on 2 December 2026 (addendum §16, §16.8). It attributes one cumulative certificate to canonical cost codes as separate gross and recovery schedules, frozen at lock in the existing valuation snapshot, with no migration. The schedules are corroborated against independent frozen evidence before CVR, API or PDF use, and Commercial Event codes are governed by server-owned selection. It is not deployed. **Slice 6 status:** Slice 6 (multi-cost-code variation grouping and governed Variation Account and payment-discovered attribution, migration 078 Category B) was implemented locally on 3 December 2026 and, after Codex final GO, committed and pushed the same day (§17.14). Codex had returned STOP; the three authorised corrections (P1 cross-code CE linkage; P2a complete revised allocations; P2b exact-payload uncertain-save recovery) were accepted by Codex. A final client correction (uncertain-save recovery bound to its originating form, with form switching blocked and navigation protection) was accepted by Codex (addendum §17.9, §17.11). An asynchronous operation ownership correction (a late response from an older operation may no longer clear, overwrite or unlock a newer one) was accepted by Codex (addendum §17.12). A retry-attempt ownership correction (§17.13) was accepted too. **Slice 6 received Codex final GO and was committed and pushed on `buildlite-V1-1` on 3 December 2026 (§17.14); it is not deployed (development frontier 078, Category B). Slice 7A (client contractual identity and parity, PO join choice and per-line order codes, certificate-mode multi-code variations, certificate-status safeguard) received Codex final GO and was committed and pushed on `buildlite-V1-1` on 3 December 2026 (§18.10); it is not deployed (development frontier 079, Category B). The application-line ↔ group linkage defect is corrected by migration 079 (Category B, authorised 3 December 2026 for local implementation and testing only; not run on any hosted system): a line is resolved once, atomically, into one group claim, and every alternative route refuses it (§18.8). The Product Owner picker decision (development-established codes only, server-enforced) and the 1,000–1,280 px form decision are implemented. Development frontier 079 (local). Codex STOP (one P1: approval bypassed development cost-code eligibility, so an approval could establish its own codes) is corrected: approval-time revalidation for new contractual multi-code commitments, excluding the candidate's own evidence, with nothing committed on refusal (§18.9). Codex final GO accepted it. Codex P2 (dormant VO regularisation) is a recorded pre-exposure requirement. Slice 7B (application variation entry UI, a complete payment-application workflow, S25, remaining S4, S24) followed and is committed (addendum §19.15).** Before release, the dormant VO payment-discovered regularisation branch must enforce cost-code compatibility before exposure, and the hosted inventory must include contradictory CE/VA linkages. PO decisions A–D are resolved (§17.8). Outstanding TEST-002 for Slice 7: S25, S4, S24. A direct payment-application multi-code allocation interface is a MANDATORY pre-activation requirement for Slice 7. TEST-002 S5–S8, S11 and S26–S29 are executable. It is not deployed, and activation is off. Outstanding release and pre-activation requirements are listed in CURRENT_STATE. Slice 5 certificate attribution of Variation Account and payment-discovered items on multi-code packages now relies on the Slice 6 governed codes (item-level evidence). PO-001 is not complete.
- **PO-001 Slice 7B (3–4 December 2026): Codex final GO; committed and pushed on `buildlite-V1-1` on 4 December 2026** (addendum §19, §19.15). All planned PO-001 local development and independent commercial acceptance are complete. S4 and S24 accepted; S25 accepted subject to the binding rollback restriction: rollback to `068a935` is excluded until enforced write quiescence is independently established; forward corrective release is the normal recovery; Category C needs separate approval. Slice 7C (release) awaits separate authorisation, and CE-003 follows PO-001. No migration (frontier 079); not deployed; activation off. It delivers Draft-certificate application variation entry; governed explicit recovery attribution on multi-code accounts; a permissioned, attributed activation and suspension control; and capability-aware rollback inventory through 079. TEST-002 S4, S24 and S25 are executable and passing, with no TEST-002 todos left. The local browser acceptance and the Slice 7C release plan (plan only, nothing authorised) are recorded in addendum §19.7 and §19.10. **Codex STOP (4 December 2026), corrected locally and awaiting Codex review (§19.13):**
  - P1: one contractor reference is one source claim per application, enforced transactionally on every line-creating path, with durable request-ID replay and client uncertain-outcome recovery.
  - P2: S25 rollback is activation-aware (enabled refuses; suspended history explicit; fail-closed; database-wide).
  - Both are independently accepted by Codex. Its follow-up STOP is corrected locally and awaits review (§19.14):
    - client operation/attempt ownership, reusing the Slice 6 model;
    - reference semantics: trim and case only, inner whitespace significant;
    - rollback to `068a935`: now excluded by the binding decision above (the read-only default procedure is not an approved write barrier);
    - older entry screens: their missing request identity is an accepted pre-exposure limitation.

  No migration; uncommitted in main.

**Final bounded completion** (addendum §19.11–§19.12):
- Product Owner decisions A–D are resolved:
  - activation authority is `company_settings.manage` (admin and commercial director only);
  - explicit governed attribution is required before a multi-code recovery or CE is submitted;
  - recovery inclusion in a Draft certificate is restored on the existing `commercialLines` mechanism.
- Presentation fixes: Draft recovery status; the multi-code account label in place of one display code; grouping only on multi-code accounts.
- Browser acceptance of recovery deduction (A), pro-rata (B), matrix extension (C) and valuation-basis disclosure (D) matched the expected figures exactly.
- No migration.

Next: Codex review of 7B, then Product Owner authorisation for 7C.
- **Core commercial requirement recorded (CE-003, 2 December 2026):** proactive responsibility identification and contra-charge recovery ("Whose fault is it, and can we recover the cost?"). Before any implementation is specified, a focused read-only review will compare the original Commercial Events intentions with current functionality. The review will not interrupt PO-001, and Commercial Events remain optional. The Product Owner confirmed it as a commercial launch requirement on 2 December 2026; the review has not started.
- **Parked or scheduled separately:** Wave C3 PAUSED pending a targeted assessment; Slice 4 (CERT-009) outstanding, required for a complete automated notice solution but not a controlled-pilot blocker; notice dispatch suspended; operational verification scheduled proportionately. Master Improvement Register v1.0 preserved; v1.1 is current.
- **Commercial authority is unchanged.** It is defined in `docs/PRODUCT_CONSTITUTION.md` (fixed Site Start Budget, factual System Forecast, Final Forecast = System Forecast + CE Expected Liability + Commercial Adjustment, immutable locked evidence, client-owned cost codes), plus the accepted Phase 2A/2B forecast methodology recorded in the UAT supplement.

## Established deployment controls - 26 November 2026

Established hosting control (Product Owner confirmed 26 November 2026): Render is ALWAYS deployed manually by selecting a specific commit. Netlify builds automatically after a push, but publication is manual. A push or successful Netlify build is not a live release. For schema releases, migrate before selecting the new Render commit, then manually publish the matching Netlify build after API readiness. Follow Operations Manual section 8 Category B for migration 073; no fresh restore or exhaustive comparisons. No hosted action is performed by this documentation update.


## 26 November 2026 - release procedure and Main checkpoint

The [Technical Operations Manual, section 8](docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback) is the single authoritative A/B/C release procedure. Routine additive migrations require current backup/recovery availability, not a fresh isolated restore and exhaustive source comparison every time.

Product Owner confirms successful Main release `d0cb885231596dababbcc079c47e18d41c363425`: Render/Netlify aligned, `buildlite_pilot` frontier 072, API ready, notice preparation disabled (false/unset). No new hosted inspection performed for this documentation update. Automatic preparation and Slice 3 are not authorised. Wave C3 remains PAUSED. Earlier dated checkpoints below remain historical evidence.

## 28 October 2026 programme checkpoint

The programme at that date is governed by `docs/Continuity and handovers/BuildLite_Continuity_Handover_28_Oct_2026.md` and Master Improvement Register v0.8. This is additive to the 24 October checkpoint and the detailed persistence history below.

- Git `buildlite-V1-1` is last confirmed pushed at `02d9856`, 0 ahead / 0 behind at the checkpoint. Exact live Main Render/Netlify SHAs were not separately captured; push, build, download and deployment are distinct evidence.
- Wave C1, Wave C2 and safe Plot Master update remain implemented. **Wave C3 remains PAUSED and its discovery prompt has not been sent.** C4/C5 remain queued.
- Levison Poplar Road retrospective onboarding/reporting is delivered with P01 Draft EFC £767,712.02 and Actual Cost £405,569.54. It remains provisional, not approved evidence or proof of loss. Do not reset the successful development without explicit authority.
- Migration 070, current-month CVR Draft creation, governed Forecast Onboarding and the full A3 CVR Worksheet Excel export are implemented. Prevent recurrence of mixed browser-local Ledger and server CVR authority.
- Active pilot priorities are Valhalla Welford Road Revenue/end-to-end UAT, outstanding JB PO204, the unresolved John Burke membership discrepancy and common Excel importer standardisation.
- Optional per-user Light/Dark mode remains discovery only; dark charcoal/emerald remains default.
- Commercial authority is unchanged: fixed Site Start Budget, no rolling Current Budget or P00, factual System Forecast, auditable QS judgement in Final Forecast, immutable Locked evidence and client-owned Cost Codes.

The following 24 October programme checkpoint is retained for historical context.

## Historical 24 October 2026 programme checkpoint

The current product programme is governed by `docs/Continuity and handovers/BuildLite_Continuity_Handover_24_Oct_2026.md` and the Master Improvement Register v0.7. This checkpoint is additive; the detailed persistence history below remains valid.

- Git `buildlite-V1-1` is last confirmed pushed at `de3331a`. Main is last confirmed deployed at `a1a947c`; JB Homes is confirmed at `de3331a`. Do not confuse push state with deployed state.
- Wave C1 Commercial Readiness, Wave C2 Certificate Register and the safe Plot Master update are implemented. The JB frontend/API mismatch is resolved.
- **Wave C3 Action Safety is PAUSED and its discovery prompt has not been sent.** C4 and C5 remain queued.
- Active pilot priorities are the outstanding JB PO204 investigation, unresolved John Burke membership discrepancy, Levison Rose appraisal recovery, Valhalla Welford Road Revenue reconciliation and common Excel importer experience.
- New product discovery includes an optional per-user Dark/Light preference. Dark charcoal/emerald remains the established identity.
- The commercial authority in the Product Constitution is unchanged: fixed Site Start Budget, no rolling Current Budget or P00, fact-based System Forecast, auditable QS judgement in Final Forecast, immutable locked evidence, and client-owned Cost Codes.

## Product Vision

BuildLite is a lean commercial-control platform for SME housebuilders and residential developers.

The platform focuses on:

- Commercial Governance
- Commitment Control
- Payment Compliance
- Forecasting
- CVR Reporting

BuildLite is NOT an accounting package.

Founding Product Principles (SME first; one capable QS; faster than Excel; client cost codes are identity; facts flow once; Final Forecast is expected outturn; System Forecast remains fact-based; QS judgement is first-class and auditable; never destroy the fact) are authoritative in `docs/PRODUCT_CONSTITUTION.md` §1.

---

## Core Commercial Backbone

Budget

↓

Purchase Order

↓

Approved Commitment

↓

Potential Liability

↓

Forecast Liability

↓

Measurement Schedule

↓

Certificate

↓

Payment Notice / Pay Less Notice

↓

Approved Payment

↓

CVR

↓

Management Reporting

---

## Development Principles

1. Existing working functionality must not be rewritten unless specifically instructed.

2. New modules must integrate with existing modules.

3. Purchase Orders remain the foundation of the platform.

4. Cost-code **identity** is client-owned and must be controlled as a Master. BuildLite must not impose its own numbering chart.

5. Measurement Schedules remain flexible.

6. Approved commitments drive **System Forecast**. They do not, by themselves, equal expected outturn.

7. Potential liabilities remain visible before approval.

8. QS expected-liability treatment and other forecast adjustments remain visible, auditable, and must not rewrite the underlying fact. **HD-001 resolved:** submitted CE expected liability defaults to full submitted value and feeds **Final Forecast**, not System Forecast. **HD-038-2:** Final Forecast = System Forecast + CE Expected Liability + Commercial Adjustment. **BL-038C BANKED** at `b036bc9`; human UAT + forensic PASS.

9. Commercial Governance overrides convenience.

10. Auditability is mandatory.

11. Client cost-code identity is authoritative. BuildLite classification is metadata. Test Site 1 `5231` / `5400` are UAT examples, not a mandatory chart.

---

## Historical development priority (Doc 67 persistence programme)

Historical record only. The current priority is in the "Current checkpoint" section at the top of this file.

Doc 67 persistence migration on branch `buildlite-V1-1`.

Complete: BL-027A Developments, BL-027B Packages, BL-028 Commercial Events (including BL-028B.3 server-authority cutover), BL-029 Order Matrix Persistence (including BL-029D server-authority cutover), BL-030 Payment Certificate Persistence (including BL-030C server-authority cutover and passed historical-freeze UAT), **BL-031A–F** CVR/ledger persistence including immutable snapshots and next-period carry-forward. **BL-030 is fully complete.** **BL-031E is COMPLETE** (Test Site 1 snapshot creation UAT **PASSED**; historic freeze UAT **PASSED**). **BL-031F is COMPLETE** (P02 monthly-cycle UAT **PASSED**). **BL-032A is COMPLETE** (development revenue settings persistence; Test Site 1 authority-on UAT **PASSED**). **BL-032B is COMPLETE** (private plot Secured Revenue lifecycle; same-price and differing-price Plot 31 UATs **PASSED**; Selling Price HTML `step` corrected to `0.01`). **BL-032C is COMPLETE** (live Draft/Submitted CVR Revenue + GP; Test Site 1 P03 Draft UAT **PASSED**). **BL-032D is COMPLETE** (schema-v2 whole-CVR Revenue snapshot; Test Site 1 P03 lock/freeze UAT **PASSED**; migration `012` applied to `buildlite_clone`). **BL-033A design is ACCEPTED.** **BL-033B is COMPLETE** (tenant cost-code semantic classification; Test Site 1 `5231` → PRELIMS + STANDARD_CVR; CVR money unchanged; migration `013` applied to clone). **BL-033C is COMPLETE** (typed `development_programme`; Test Site 1 programme UAT **PASSED**; migration `014` applied to clone). **BL-033C.1 is COMPLETE** (explicit CVR reporting-month selection; Test Site 1 reporting-month UAT **PASSED**). **BL-033D.1 is COMPLETE** (calculation-only TIME / LUMP_SUM Prelims proposal; Test Site 1 Prelims UAT **PASSED**; migration `015` applied to `buildlite_clone`). **BL-033D.x.1 is COMPLETE** (BuildLite Standard v1 + company-owned template copy; company-template UAT **PASSED**; migration `016` applied to clone). **BL-033D.x.2A.1 is IMPLEMENTED AND BANKED** (tenant Cost Code Master server foundation). **BL-033D.x.2A.2 is IMPLEMENTED AND BANKED** (Admin Cost Codes server-authority UI behind the flag). **BL-033D.x.2A.3 is COMPLETE** (Test Site 1 Cost Code Master cutover UAT **PASSED**; `017` applied on `buildlite_clone`; 98 rows / 98 active; flag-ON Admin proven; repo flag default remains OFF). **BL-033D.x.2 is COMPLETE** (company template mapping UAT **PASSED**; canonical many-to-one mapping; 26 lines / 2 mapped to `5231`; no money defaults; no development instantiation). **BL-033D.x.3 is COMPLETE** (development Prelims setup worksheet + `018` provenance; Test Site 1 setup UAT **PASSED** on `buildlite_clone`; four development Prelims rows; resolved proposal **£59,000** + unresolved FIRST_COMPLETION; no CVR adoption). **BL-033D.x.3R is COMPLETE** (flexible Prelims timing + setup UX: signed month offsets via `019`, FIXED_DATE overrides, development TIME↔LUMP_SUM driver override, searchable Cost Code Master picker, compact worksheet; human UAT **PASSED**; deferred basis-select clipping note). **BL-033D.x.4A is COMPLETE** (Prelims adoption compare engine + metadata contract; fingerprint includes offsets; pure logic; no CVR writes). **BL-033D.x.4B is COMPLETE** (read-only Prelims Review against CVR; GET-only preview; replacement-adjustment semantics; human UAT **PASSED**; no CVR writes). **BL-033D.x.4C.1 is BANKED** (server Prelims → Draft CVR adoption command + transactional consistency). **BL-033D.x.4C.2 is COMPLETE** (explicit selection + confirmation Adopt UI; human UAT **PASSED**; forensic clone UAT **PASSED**; controlled 5231 → Draft P04 adoption proven). **BL-033D.x.5 is COMPLETE** (Prelims landing UX consolidation: Set up/Manage primary; site-specific add secondary; forecast landing retained; human visual UAT **PASSED**). Repo CVR/ledger/revenue/cost-code flag defaults remain OFF.

1. **NEXT:** **Bank BL-038E only after explicit approval.** Implementation, automated verification, controlled human UAT, and SELECT-only forensic verification pass. Do **not** silently start Hawthorn, Detailed Selling Costs, another slice, or a Hawthorn remap. Keep Test Site 1 P04 Draft; do not Submit or Approve & Lock it, create P05, or Adopt UAT-CC-001.
2. **BL-038D DEFERRED pending pilot evidence:** remaining CE/CVR drilldown and detail UX is not a pre-pilot blocker. Also deferred: broader CVR navigation/application UX review. Durable parked list and human decisions: `docs/PRODUCT_CONSTITUTION.md`.
3. See `CURRENT_STATE.md` for implementation/UAT status. See `docs/PRODUCT_CONSTITUTION.md` **before planning a new product slice** (founding principles, intent, deferred register, internal vs hosted-trial sequencing).

The backbone diagram above is **original design intent**. **HD-001** settles: Potential Liability stays visible; System Forecast stays approved facts; expected liability feeds Final Forecast. **HD-038-2** settles the live identity: Final Forecast = System + CE Expected + Commercial Adjustment. Payment Notice / Pay Less is not implemented. Built vs deferred is in the constitution, not in this spine.

---

## Important Instruction

Do not redesign or rewrite existing working modules without explicit approval.

Read `docs/PRODUCT_CONSTITUTION.md` before planning product slices. Where original Master Documentation conflicts with banked behaviour, surface the conflict; do not silently pick a side.
