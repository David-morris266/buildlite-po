# BuildLite Current State

## Current checkpoint - 14 December 2026 (hosted Valhalla UAT checkpoint passed; development closeout; next priority CE-003)

Read this section first. Earlier checkpoints below are historical except where this section changes them.

- **Operational release.** `0f7f7c0` on `buildlite-V1-1`, deployed manually by the Product Owner (Category A, application only). Migration frontier **079**.
  - The certificate variation account has two sections, issued VOs above application variations, with QS valuation before release, direct current-period entry, the revised assessment reason rule and "Outstanding claim balance".
  - Full-width certificate workspace.
  - Application-wide light/dark theme and favicon.
  - Variations and non-recovery Commercial Events may use any active, unique company cost code, with order codes listed first. An unbudgeted code reaches the CVR at zero budget without changing the approved budget.
  - Five variation test suites isolate and restore database guards, including on failure.
  - Independent commercial and test-harness assurance: Codex final GO.
- **Hosted UAT checkpoint (Product Owner).** Brookfield Drainage Ltd, S0019, Payment Certificate 2, Welford Road:
  - ordered works £105,773.33;
  - issued VO certification £3,000.00;
  - new unformalised foundation extra depth variation on 5001: QS assessment £3,500, certified £3,333.33 under Exceptional Payment Authority;
  - gross £112,106.66, retention £2,802.67, net £109,303.99; £166.67 assessed liability remains;
  - CVR: certified £187,693.96 → £299,800.62, EFC £19,063,545.77 → £19,067,045.77 (+£3,500); budget, committed and actual unchanged;
  - 5001: change exposure £3,500, EFC £796,181.69. Formal VO treatment on 3380 and 3410 is unchanged and correct.
  - A successful checkpoint, not exhaustive acceptance of every variation or notice scenario. Detail and arithmetic: UAT supplement, 14 December 2026 hosted checkpoint.
- **Unchanged.** Valhalla's contractual activation and both notice dispatch suspensions; existing Locked certificates and locked CVR snapshots; the Site Start Budget and Projected Adjustments. Rollback to `068a935` remains excluded.
- **Master Improvement Register v1.2.** The current prioritised backlog is the [Master Improvement Register v1.2](docs/Improvement%20Register/BuildLite_Master_Improvement_Register_v1_2.xlsx), consolidated from v1.1 and the dated UAT supplement through 14 December 2026 and **accepted by the Product Owner on 14 December 2026**. All 98 IDs preserved; no new IDs. Status changes: UX-016 Deliberately deferred → Partially implemented (per-user light/dark theme delivered; light-theme contrast refinement outstanding, now cosmetic priority); TEST-003 Outstanding → Partially implemented (test-harness guard isolation delivered; ledger discrepancy and baseline failures outstanding). CE-003 is identified as next. UX-007 remains Outstanding as a commercial launch blocker; Wave C3 remains paused; deferred items remain deferred. v1.1 is retained unchanged as historical evidence.
- **Governing documentation reconciled (Product Owner approved, 14 December 2026; documentation only).** Doc 43A v2.0 and Doc 50 v2.0 are adopted historical sources. Their enduring content is in `docs/PRODUCT_CONSTITUTION.md` (§1A product experience principles, §4A commercial foundations including the approved variation account model, §9 commercial terminology, §4 refreshed current backbone) and in `AGENTS.md` (roles: Claude default lead developer, Codex proportionate independent reviewer, ChatGPT commercial architecture and coordination, David Product Owner and final decision-maker; development sequence with Product Owner local acceptance before independent assurance and independent hosted UAT). The Constitution remains the governing commercial authority; this file remains the repository restart authority. User-facing terms EFC and Projected Adjustment are retained; calculation definitions are unchanged.
- **Outstanding (carried under existing Master Improvement Register IDs, recorded in v1.2; see its "Changes from v1.1" and Supplement Findings Map sheets):**
  - paperless certificate review from Payment Approval (CERT-004);
  - simplified submitted and approved certificate presentation (CERT-002);
  - natural commercial terminology (CERT-002/CERT-004);
  - light-theme contrast and visual refinements (UX-016);
  - governed recovery of committed but unreconciled save evidence (CERT-002/UX-007);
  - local test database migration ledger discrepancy (TEST-003, non-blocking);
  - further independent variation scenario testing (TEST-002/VA-001);
  - the retained 7 December observations.
- **Open register points (v1.2 Decisions Required).** Natural terminology stays mapped to CERT-002/CERT-004 with no dedicated ID (#13); development status editing is a candidate (#14); the PO-001 hosted usability findings (a) to (e) of 2 December are carried in PO-001 pending confirmation in future UAT.
- **Next development priority.** **CE-003: responsibility, contra-charges and commercial recovery.** The approved interactive variation and recovery prototype establishes the intended certificate experience. Not commenced; start only with explicit slice approval, from the current `buildlite-V1-1` head.

## Previous checkpoint - 9 December 2026 (S0019 grouped variation certification: Codex final GO, committed, awaiting manual release)

Read this section first. The 7 December and 4 December checkpoints below remain in force except where this section changes it.

- **What.** A correction to grouped (multi-code) variation certification, from hosted Valhalla UAT (PO-001, S0019 Certificate 2; Product Owner approval, 9 December 2026).
  - **Defect.** CV-0001 (contractor reference VO01) groups VA-0001 on 3380 (£2,500 VO authority) and VA-0002 on 3410 (£5,000). After VA-0001's £1,500 claim and assessment were saved from the certificate Variations table, VA-0002's £2,500 was refused as a duplicate VO01 claim.
  - **Root cause.** The duplicate safeguard was correct. The Variations table treated each grouped line as a single-code variation and created a separate application claim line per line, each inheriting VO01. The governed group claim mechanism (Slices 6 and 7A) existed but was not used by the table.
  - **Correction.** The certificate Variations table presents a grouped variation once, as a header row with its constituent VA cost-code lines. **Claim and assess** opens the existing grouped claim and assessment form in place. It records one cumulative contractor claim, allocates it across the lines and assesses each line, showing previous certification, this certificate and the cumulative assessment. Everything saves through the existing group save. The server refuses separate application claim lines for grouped items, and refuses a group claim while the application still holds a separate claim for one of its lines. Single-code rows are unchanged.
  - **Recovery of the existing hosted S0019 Certificate 2 draft (no database intervention).** In-place regrouping of the matched VO01 £1,500 line is forbidden by migration 079, so the route is the existing governed application revision:
    1. On Certificate 2, Stage 1 (Application), select **Record revised application**. The current application is superseded and kept as history with its VO01 £1,500 line; the saved £1,500 VA-0001 assessment is retained.
    2. In Stage 3 (Variations), select **Claim and assess CV-0001**. Enter the contractor claim £4,000, allocate £1,500 to 3380 and £2,500 to 3410, leave VA-0001 at its retained £1,500 and assess VA-0002 at £2,500, then save.
    - Until step 1 is done, the table shows an explanatory note and the group save is refused with the same guidance; nothing is saved.
    - Expected outcome after certification: remaining VO authority £1,000 on 3380 and £2,500 on 3410; formal contract, forecast liability and CVR exposure unchanged.
  - Detail: the 27 Nov UAT supplement, 9 December 2026 S0019 Certificate 2 section.
- **Independent acceptance.** Codex final GO on 9 December 2026. Accepted:
  - one £4,000 grouped claim with £1,500 and £2,500 allocations;
  - governed recovery of the partial draft through application revision, with superseded claim history and retained assessment evidence preserved;
  - successful submission, locking and subsequent cumulative certification;
  - correct remaining VO authority and CVR attribution;
  - genuine duplicate claims and separate grouped-line claims refused;
  - existing single-code assessment and permission safeguards preserved.
  - Codex ran 11 server and 68 client tests, all passing.
- **Commit.** Committed and pushed on `buildlite-V1-1`. No migration; the frontier stays at 079.
- **Release.** Category A, application only. The Product Owner manually selects the commit on Render and then publishes the matching Netlify build.
- **Unchanged.** Existing Locked certificates and locked CVR snapshots, the Site Start Budget and Projected Adjustments, Valhalla's contractual activation state and both notice dispatch suspensions are preserved. Rollback to `068a935` remains excluded.
- **Outstanding non-blocking observations (not developed):** as listed in the 7 December CVR checkpoint below.
- **Next.** Product Owner manual deployment, then completion of the hosted S0019 Certificate 2 draft through the recovery route above and resumed independent Valhalla UAT.

## Previous checkpoint - 7 December 2026 (S0019 CVR formal variation overlap: Codex final GO, committed, awaiting manual release)

Historical except where the 9 December grouped variation certification checkpoint above changes it.

- **What.** A correction to the development CVR's variation overlap, from hosted Valhalla UAT after `33aa69f` (PO-001, S0019; Product Owner decision, 7 December 2026).
  - **Defect.** After S0019/VO-0001 was issued, the draft CVR showed the formalised liability both as commitment and as change exposure: 3380 exposure £2,500, 3410 exposure £5,000.
  - **Root cause.** The overlap step restarted from the full VA envelope and removed the formalised part only when the system forecast exceeded budget. With budget headroom, the VO commitment consumed the uncommitted allowance instead. The 33aa69f acceptance fixture had zero budgets on those codes, so it did not show this.
  - **Correction.** Formal authority (an issued VO line or approved CE in the current contract) that formalises an identified variation, and the certification it covers, no longer consumes the uncommitted allowance. Unresolved exposure falls by that authority and the EFC is unchanged on formalisation.
  - **Unchanged by design.** Actual cost, payment-discovered certification without formal authority, held or excluded treatments and explicit Site Start absorption keep their existing rules. Additional/Replaces and signed correction safeguards are untouched.
  - **Recorded evidence.** The release is recorded in the row's overlap evidence. Lock-time reconciliation recomputes it independently, and the snapshot mappers read it back. Rows and snapshots without it behave exactly as before.
  - Detail: the 27 Nov UAT supplement, 7 December 2026 S0019 CVR variation overlap section.
- **Independent acceptance.** Codex final GO on 7 December 2026. Accepted:
  - positive-budget S0019 full and partial formalisation;
  - correct Uncommitted allowance, retirement of unresolved exposure and unchanged EFC;
  - subsequent certification, zero-budget, explicit absorption and payment-discovered cases;
  - client/server calculation parity;
  - actual CVR submission, approval, locking and repository read-back;
  - falsified release evidence rejected with `CVR_SNAPSHOT_RECONCILIATION_FAILED`;
  - historical snapshot compatibility;
  - unchanged Site Start Budget and Projected Adjustments.
  - Codex ran 29 server and 17 client tests, all passing, and `git diff --check` passed.
- **Commit.** Committed and pushed on `buildlite-V1-1`. No migration; the frontier stays at 079.
- **Release.** Category A, application only. The Product Owner manually selects the commit on Render and then publishes the matching Netlify build.
- **Unchanged.** Existing draft and Locked certificates and locked CVR snapshots, Valhalla's contractual activation state and both notice dispatch suspensions are preserved. Rollback to `068a935` remains excluded.
- **Outstanding non-blocking observations (not developed):**
  - Raise VO remains visible against fully formalised variations.
  - Actual VO PDF output remains for independent hosted UAT.
  - House type is missing from the certificate grid.
  - The package header shows "Unknown Development".
  - Review bulk plot selection usability during independent UAT.
- **Next.** Product Owner manual deployment, then resumed independent Valhalla UAT, including re-checking the S0019 draft CVR.

## Previous checkpoint - 7 December 2026 (S0019 multi-code Variation Order: Codex GO, committed, awaiting manual release)

Historical except where the CVR formal variation overlap checkpoint above changes it.

- **What.** Multi-code Variation Orders from Valhalla UAT S0019 (PO-001; Product Owner decision, 7 December 2026).
  - One formal VO may carry several cost-code lines on any valid active company cost code. Neither an existing budget nor an existing commitment is required.
  - It uses the existing VO mechanism, approval workflow and document.
  - **Raise VO** on a multi-code variation opens one pre-filled VO: one line per Variation Account line, on that line's governed code, at the QS forecast, with the contractor reference. Values remain editable.
  - Each linked VO line keeps its own VA identity and code. This is stored per line as `directInstruction.lineLinks`, with no migration.
  - The server validates tenant, package, active item, code identity and existing authority on create, update, submit and issue.
  - On issue, each line's formal authority replaces that VA line's forecast exposure, with no double counting.
  - Direct VOs still need no VA or CE and may also span several codes. A VO remains optional for variation certification.
  - Create Variation Order opens in one click.
  - The Claim / add code form no longer discards unsaved entries or shows obsolete success messages.
  - Detail: the 27 Nov UAT supplement, 7 December 2026 S0019 multi-code Variation Order section.
- **Independent acceptance.** Codex GO on 7 December 2026, with no material commercial defects. Accepted:
  - full and partial linked formalisation (S0019: formal £858,000 → £865,500, exposure £7,500 → £0, forecast £865,500);
  - per-code commitment and exposure attribution without double counting;
  - concurrent issue protection: 200/409/409, exactly two allocations totalling £7,500;
  - code deactivation after submission prevents issue;
  - direct multi-code VOs without VA, CE or original order-code prerequisites;
  - subsequent certification, and the existing Additional/Replaces and corrective safeguards.
- **Commit.** Committed and pushed on `buildlite-V1-1`. No migration; the frontier stays at 079.
- **Release.** Category A, application only. The Product Owner manually selects the commit on Render and then publishes the matching Netlify build.
- **Unchanged.** Existing draft and Locked certificates, Valhalla's contractual activation state and both notice dispatch suspensions are preserved. Rollback to `068a935` remains excluded.
- **Outstanding non-blocking observations (not developed):**
  - Raise VO remains visible against fully formalised variations. A second VO is refused at issue.
  - Actual VO PDF output remains for independent hosted UAT. Local verification confirmed only that Print / Save PDF fires.
  - House type is missing from the certificate grid.
  - The package header shows "Unknown Development".
  - Review bulk plot selection usability during independent UAT.
- **Next.** Product Owner manual deployment, then resumed independent Valhalla UAT.

## Previous checkpoint - 7 December 2026 (S0019 exact monetary assessment: Codex final GO, committed, awaiting manual release)

Historical except where the multi-code Variation Order checkpoint above changes it.

- **What.** An exact cumulative £ assessment, alongside % entry, for non-plot items valued by percentage complete (PO-001, Valhalla UAT S0019, Option A approved by the Product Owner on 7 December 2026).
  - A £ entry is held as exact integer pence. The % beside it is indicative only and never overwrites the £ amount.
  - Current certification = cumulative assessment − the amount actually certified before.
  - Assessed cells carry explicit, versioned calculation-basis metadata: `cumulative_assessment_v1`. Historical percentage-only cells keep their original rules.
  - The server validates every assessment against the approved valuation basis. It refuses a £ assessment for measured, staged and plot cells before anything is valued or saved, which closes the Codex P1.
  - Signed corrections, correction reasons, commitment authority, reconciliation and approval safeguards are unchanged.
  - Detail: the 27 Nov UAT supplement, 7 December 2026 S0019 monetary entry section.
- **Independent acceptance.** Codex final GO on 7 December 2026. Accepted:
  - the exact £12,500 through save, reload, submission, approval, lock and CVR;
  - 50% giving £75,000;
  - movements of +£7,500 and a governed −£2,000;
  - no rounding drift and historical compatibility;
  - CVR attribution.
  - Its unsupported-method challenge passed with exit 0.
- **Commit.** Committed and pushed on `buildlite-V1-1`. No migration; the frontier stays at 079.
- **Release.** Category A, application only. The Product Owner manually selects the commit on Render and then publishes the matching Netlify build.
- **Unchanged.** Existing draft and Locked certificates, Valhalla's contractual activation state and both notice dispatch suspensions are preserved. Rollback to `068a935` remains excluded.
- **Outstanding non-blocking UAT observations (not developed):**
  - House type is missing from the certificate grid.
  - The package header shows "Unknown Development".
  - Review bulk plot selection usability during independent UAT.
- **Next.** Product Owner manual deployment, then resumed independent Valhalla UAT.

## Previous checkpoint - 7 December 2026 (S0019 mixed valuation setup: Codex final GO, committed, awaiting manual release)

Historical except where the monetary assessment checkpoint above changes it.

- **What.** S0019 mixed valuation setup corrections from hosted Valhalla UAT (PO-001):
  - The Excel plot × stage importer reads a House type column as a plot attribute and the workbook's Cost Code row as stage cost codes, and excludes metadata and total rows. Cost codes keep their exact text identity.
  - Approved order scope not covered by the plot matrix can be adopted from the order lines by %, measured or staged valuation, without re-keying or duplicate allocation.
  - The Order Matrix tab now shows a valuation guide and a reconciliation of the valuation basis to the approved order.
  - The PO form explains that Multiple cost codes need contractual subcontract accounts.
  - Detail: the 27 Nov UAT supplement, 7 December 2026 S0019 section.
- **Independent acceptance.** Codex final GO on 7 December 2026, after its cost-code identity challenges passed with exit 0. Accepted results:
  - 75 plots and a £533,000 imported matrix, plus £325,000 of remaining scope: an £858,000 reconciled basis.
  - Certificate: £100,533.30 gross, £5,026.67 retention and £95,506.63 net.
  - Correct CVR attribution by cost code.
- **Commit.** Committed and pushed on `buildlite-V1-1`. No migration; the frontier stays at 079.
- **Release.** Category A, application only. The Product Owner manually selects the commit on Render and then publishes the matching Netlify build.
- **Unchanged.** Valhalla's contractual activation state and both notice dispatch suspensions are preserved. Rollback to `068a935` remains excluded.
- **Outstanding non-blocking UAT observations (not developed):**
  - House type is missing from the certificate grid.
  - The package header shows "Unknown Development".
  - Review bulk plot selection usability during independent UAT.
- **Next.** Product Owner manual deployment, then resumed independent Valhalla UAT.

## Previous checkpoint - 7 December 2026 (hosted Valhalla UAT corrections: Codex GO, committed, awaiting manual release)

Historical except where the S0019 checkpoint above changes it.

- **What.** Corrections from the Product Owner's hosted Valhalla UAT of PO-001:
  - an explicit Single / Multiple cost-code choice, code descriptions and word search in the pickers, and the fix for the lost first keystroke;
  - procurement eligibility from the company cost-code master, with no budget or CVR prerequisite (PO decision, 7 December 2026);
  - CVR recognition of unbudgeted commitments: £0 original budget against an established Site Start Budget, left unestablished where there is none;
  - Multiple cost codes restricted to contractual subcontract orders, refused server-side at save, amend, submission and approval, including activation suspension before approval;
  - the CVR description fallback from the company cost-code master.
  - Detail: PO-001 Design Addendum §20 and §20.1, and the 27 Nov UAT supplement (7 December 2026 section).
- **Independent acceptance.** Codex GO on 7 December 2026 accepted all four commercial requirements. Its independent verification passed 6 database suites, 1 label test and 19 client tests, all exit 0.
- **Commit.** Committed and pushed on `buildlite-V1-1` on 7 December 2026: 17 files, no migration (frontier stays 079).
- **Release.** Category A, application only. No migration, backup exercise or hosted diagnostic is required. The Product Owner manually selects the commit on Render and publishes the matching Netlify build. Until then the deployed baseline remains `9c7bb9d`.
- **Unchanged.** Valhalla's existing contractual activation state and both notice dispatch suspensions are preserved. Rollback to `068a935` remains excluded.
- **Next.** Product Owner manual deployment, then resumed independent Valhalla UAT.
  - Improvement Register candidates, recorded and not developed: multi-code allocation for non-contractual procurement, and editing development status.

## Previous checkpoint - 4 December 2026 (PO-001 Slices 3-7B deployed)

Historical for the deployed baseline, except where the 7 December checkpoint above changes it.

**Deployed baseline.** `buildlite-V1-1` at `9c7bb9d` (PO-001 Slices 3-7B, migrations 076-079) is deployed and is the current authorised development and deployed baseline. Product Owner-reported evidence, 4 December 2026:

- **Category B release (Operations Manual §8).** Backup checkpoint for `buildlite-pilot-db`: fresh manual export 4 December 2026 17:06 GMT, plus 3-day point-in-time recovery.
- **Order.** Render `9c7bb9d` was selected manually and went Live. `npm run migrate` from the deployed code then applied 076-079. `/health` returned ready with `requiredFrontier` 079. The matching Netlify build was then published manually.
  - The Product Owner approved this order for this release. Readiness reports but does not gate routes, the migrations are additive and tenants were inactive.
- **Read-only verification (`BL7C2 VERIFY`).**
  - Database `buildlite_pilot`, read-only.
  - Ledger 79, frontier `079_application_variation_grouping.sql`.
  - 17/17 protection triggers present and enabled.
  - 0 activation events and 0 tenants activated.
  - Environment notice dispatch suspension `true`.
  - 1/1 company notice policies suspended.
  - Commit `9c7bb9d`.
- **Pre-release hosted inventory (Slice 7C.1, read-only at 068a935/075): GO.**
  - Scope: 3 tenants, data only in Valhalla Homes Ltd (Welford Road): 18 packages, 12 certificates, 675 matrix cells evaluated.
  - Findings were grade A or B only; no C or D.
  - B items for UAT awareness:
    - S0016 certificates 3 and 4 have no contractual valuation date.
    - S0018 draft has no matrix or VO confirmation.
    - CE-0001 (approved, £750, S0004) and CE-0002 (draft, £8,500, S0014) are not linked to a Variation Account.
  - The S0016 Plot 10 Gates 1p drift is accepted (A).
  - No historical commercial data was rewritten.
  - The hosted extract and 7C diagnostic files are local evidence only and are never committed.

**Standing restrictions.**

- Both notice dispatch suspensions remain enabled.
- Routine rollback to `068a935` is excluded: the 076-079 schema is not reversed by redeploying old code.
- Forward corrective release is the normal recovery strategy.
- Category C recovery needs separate approval.

**Contractual activation.** Off at deployment. On 4 December 2026 the Product Owner explicitly authorised contractual subcontract account activation for **Valhalla Homes Ltd only**.

The Product Owner performs the activation in the application: Administration → Company → Contractual Subcontract Accounts → reason → Enable contractual accounts. This requires the company-settings permission, applies only to the signed-in company, and records an append-only event with actor and reason. It does not change either notice dispatch suspension. No other tenant is authorised.

**Next.** Product Owner independent Valhalla UAT of PO-001 on hosted.

No further development, deployment, migration or broad regression is authorised. Also parked: CE-003 discovery, Wave C3, contractual notice Slice 4 and email dispatch. Master Improvement Register v1.1 is unchanged.

## Previous checkpoint - 3 December 2026

Read this section first. Entries below it are dated history. The current prioritised backlog is the [Master Improvement Register v1.1](docs/Improvement%20Register/BuildLite_Master_Improvement_Register_v1_1.xlsx) (consolidated 1 December 2026). Detailed implementation and acceptance evidence remains in the dated UAT supplement [`BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md`](docs/Improvement%20Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md); this section summarises and references it rather than duplicating it.

**Previous baseline.** Branch `buildlite-V1-1` at `bf96766130571cea06258203feb8eea9625aacc0` (Phase 3) was the authorised baseline until `068a935` was deployed on 2 December 2026. Product Owner reports it deployed on Render (manual commit selection) and Netlify (manual publication); `buildlite_pilot` migration frontier **075**. Hosting controls are unchanged (see below and Operations Manual section 8).

**Deployed baseline (2 December 2026).** The Product Owner deployed `buildlite-V1-1` at `068a9354053d89ddb9a24b29c93cd2245db5f02d` (PO-001 Slices 0–2, Category A, no migration). It is now the current authorised development and deployed baseline; migration frontier remains **075**. PO-001 Slice 3 (migration 076) was accepted by Codex final GO and committed and pushed on 2 December 2026. Slice 4 (migration 077) was accepted by Codex final GO and committed and pushed at `4e890f4` on 2 December 2026. Neither is deployed, and no hosted migration is authorised. **PO-001 Slice 5** (multi-cost-code certificate attribution, no migration) was accepted by Codex final GO and committed and pushed on 2 December 2026 (addendum §16, §16.7, §16.8). Codex's two P1 findings and the later reporting-row identity defect are resolved. None of Slices 3–5 is deployed. **PO-001 Slice 6 (3 December 2026): accepted by Codex final GO and committed and pushed on `buildlite-V1-1` (addendum §17.14).** All independent findings are resolved: cross-code CE linkage, revised allocation reconciliation, uncertain-save payload preservation, form identity, asynchronous operation ownership and retry-attempt ownership (§17.9–§17.13). Codex's final runs were five focused client suites 73/73 and `PackageVariationGroups` 37/37, both exiting 0. **PO-001 Slice 7A (3 December 2026): accepted by Codex final GO and committed and pushed on `buildlite-V1-1` (addendum §18.10).** It delivers client contractual identity and parity, the deliberate subcontract-account join and per-line order cost codes in the PO form, multi-code variations inside the Draft certificate, cost-code compatibility on VO payment-discovered regularisation, and a server-side certificate-status safeguard for group routes. **Linkage correction (3 December 2026, §18.8):** the Product Owner authorised migration **079** for local implementation and testing only (Category B, additive; not run on any hosted system) and declined a submission-only blocker as a substitute. An application variation line can now be resolved once, atomically, into one multi-code variation group claim (explicit `grouped` state, claim and group references, integrity trigger, exclusivity indexes). Every alternative route refuses a grouped line, so the reproduced £31,000-for-£18,500 duplicate can no longer occur. The Product Owner's picker decision (split order lines limited to development-established codes, server-enforced, with governed onboarding) and narrow-width decision (multi-code variation form usable at about 1,000–1,280 px) are implemented. Local browser acceptance on the guarded test database matched the S14 figures, and the linkage run showed £15,500 / £775 / £14,725 with CVR EFC 5510 £456,500 and 5530 £162,000. Development frontier **079** (local only). **Codex review (§18.9):** STOP for one P1, corrected and accepted by Codex final GO (§18.10). A pre-existing multi-code Draft with unestablished 5590 could be approved into a new contractual package, which then made 5590 appear established. Approval now revalidates development cost-code eligibility for every new contractual multi-code commitment (new account or join) inside `approveContractPackage`, before any write, excluding the candidate order's own evidence. Submission refuses early. A refusal leaves nothing committed. Reproduced first on the pre-correction code (200, package created). The targeted run is 216 tests, 213 passed, 3 todo, exit 0. Codex's P2 (the dormant VO payment-discovered regularisation needs source-line identity, a formalisation relationship, amount and direction compatibility, and authority and substitution safeguards before any exposure) is recorded as a pre-exposure requirement. **PO-001 Slice 7B: Codex final GO; committed and pushed on `buildlite-V1-1` on 4 December 2026 (addendum §19.15); not deployed.** All planned PO-001 local development and independent commercial acceptance are complete. **Next: Slice 7C (release), only on separate authorisation.** Slice 6 delivers multi-cost-code variation grouping and governed Variation Account and payment-discovered attribution, with migration 078 (Category B, additive) (addendum §17). 078 and 079 have run only on the guarded local test database. Nothing is deployed (hosted `068a935`, frontier 075; development frontier 079 committed, Category B), and activation is off.

**Hosted infrastructure (1 December 2026 housekeeping, Product Owner-reported).** Main is the only hosted environment: Render project BuildLite - Production (`buildlite-pilot-api` and `buildlite-pilot-db`, Frankfurt, database `buildlite_pilot`), Netlify `app.buildlite.co.uk` (manual publication), the main Clerk application, and the existing Resend notice configuration. The JB Homes demo environment, the Oregon `buildlite-po` services and database, the original Netlify PO application, the demo Clerk application and the demo DNS records are permanently retired; ten Cloudflare DNS records remain. API health, sign-in and Welford Road operation were confirmed afterwards. No GitHub branches were deleted. Inventory: Operations Manual §3.

**Phase 2 commercial programme (Valhalla Homes / Welford Road pilot).** Evidence is in the supplement sections named here.

- **Phase 2A** (2A.1 certification and authority integrity; 2A.2 credit retirement at Lock, combined/lock-only approval consistency, zero-net safeguards, migration 074): independent closeout GO and CVR numerical acceptance recorded under "Phase 2A.1 accepted commit checkpoint" and "Phase 2A.2 independent closeout and commit checkpoint".
- **Phase 2B** (cumulative variation certification and governed forecast minimums, migration 075): independent closeout GO; hosted functional and usability acceptance at `a9a0d09`, frontier 075, recorded under "Phase 2B hosted acceptance and Phase 2C discovery/design - 30 November 2026". The accepted forecast methodology and Certificate 4 commercial bridge are recorded there and are not restated here.
- **Phase 2C** (unified Variation Account register, cumulative claim/assessment and claim amendment, historical certificate authority presentation, governed PO terms reference, Category A): owner-reported hosted UAT of Certificates 4 and 5 passed, including CVR/register reconciliation and verified Certificate 5 authority retirement (GBP 8,000 granted less GBP 7,000 retired = GBP 1,000 effective). See "Owner-reported hosted acceptance, 30 November and 1 December" and "final consolidated Phase 2C commit acceptance". Final Phase 2C hosted acceptance is concluding.
- **Direct VO cost-code correction (`f823be8`):** hosted S0017/VO-0001 was recovered without recreation, then approved and issued for GBP 1,750 against cost code 5571. The root cause, read-only hosted diagnostic and release record are under the two "1 December 2026" direct VO entries.

**Accepted limitations and outstanding improvements** are reconciled in the Master Improvement Register v1.1 under their existing IDs (see its Supplement Findings Map), with evidence in the supplement. They include commercial-only exceptional authority without cash, governed historical credit reconciliation, audited unwind of substituted authority, archived-PO terms wording, contractor references for existing variations, and the confirmed-badge presentation finding for inactive or ambiguous package authority.

**Next and parked work**

- **Phase 3 complete:** Outbox and email polishing (building on [Slice 3](docs/operations/Payment_Notice_Dispatch_Slice_3.md)) passed independent closeout and was deployed at `bf96766`. Product Owner accepted the hosted Outbox and settings presentation on 1 December 2026 (settings save feedback verified 16:32). Platform and company dispatch suspensions are confirmed active; no email was sent during acceptance, and controlled delivery verification of the revised wording remains outstanding (CERT-008). The Phase 1–3 polishing programme is concluded.
- **PO-001**, multi-cost-code subcontract packages, is a **commercial launch requirement**, in progress. The design (`docs/design/PO-001_Multi_Cost_Code_Package_Design_01_Dec_2026.md` and governing addendum `PO-001_Design_Addendum_01_Dec_2026.md`) was approved by the Product Owner on 1 December 2026. **Slices 0–1 accepted (Codex independent GO, 1 December 2026):** TEST-002 independent expected results for S1–S29, the read-only historical attribution diagnostic, and the source-level cost-code attribution engine (legacy mode only in production; contract mode distinguishes Cost Code Master identity, reporting code and frozen snapshot, and requires reconciled schedules). Independent results: identity attribution 30, TEST-002 12, diagnostic 4 passed, 0 failed, 23 later-slice todos; legacy parity including 100 synthetic comparisons against `ad71f13`. No schema, route, UI or hosted change; not deployed. Pre-existing baseline failures are recorded as TEST-003 evidence in addendum §12 (not endorsed by Codex). **Slice 2 independently approved (Codex final GO, 2 December 2026), awaiting hosted acceptance.** Slice 2 delivers signed cumulative valuation corrections with a required reason and audit, signed history within 0–100% cumulative, and the QS correction block in Stage Details. It also implements the Product Owner decision that a governed correction restores the ordered authority it previously consumed, corroborated chronologically per plot/stage cell from frozen Locked evidence. Ordered consumption is positive consumption less corroborated restoration, and unsupported credits never release authority (addendum §13).

  Codex final results:
  - P1 resolved. The combined reproduction returns £50,000 consumed and £50,000 remaining.
  - Historical replay and current classification share one aggregation function.
  - Malformed evidence, duplicates and unrelated credits stay conservative.
  - The reference-model and invariant tests are accepted.
  - Zero-cash Payment Authority approval remains rejected, and negative cash keeps its existing safeguards.
  - No historical evidence was rewritten.
  - 47/47 targeted tests passed, diff check passed, and no material blocker remains.

  Claude's verification: 205 executable targeted tests passed, 0 failed, 22 explicit later-slice TEST-002 todos.

  **Slices 0–2 hosted acceptance (owner-reported, 2 December 2026, at `068a935`).** On Welford Road, Boundary Fencing Contractors Ltd S0016, the Product Owner reports the following. This is not an independent hosted database audit.
  - **Certificate 3:** Plot 10 Gates/completion corrected from 100% to 50% (stage £504.59), reason "Overpaid previously". Correction credit £252.29 against draft positive ordered work £504.58. Gross £252.29, retention £12.62, net £239.67. Approved cumulative gross £13,281.72.
  - **Certificate 4:** recertified to 100%. Gross £252.30, retention £12.61, net £239.69, unapproved certified gross £0.00. Cumulative gross £13,534.02.
  - **CVR 5545 Plot Fencing:** Site Start Budget £127,166.20; commitment £126,894.54 (order £125,894.54 + formal VO £1,000); actuals/accruals £5,781.34; Uncommitted £271.66; CTC £121,384.86; EFC £127,166.20, movement £0.00; development certified £23,734.02.

  The correction and recertification workflow is accepted. PO-001 remains open.

  Hosted usability findings are recorded under existing Register IDs, with no new IDs, and are addressed alongside Slice 4 (addendum §14.1):
  - Current-certificate progress needs visual and symbolic differentiation from previously approved progress.
  - Changed cells should show the current-period movement.
  - The Set % quick action should direct reductions to the governed correction.
  - Stage Details shows a misleading Complete indicator below 100%.
  - A one-penny cumulative difference needs a rounding review, with no silent policy change (also MAT-003).
  - The Storyboard heading contradiction stays within CVR-007.

  **Slice 3 (contractual package identity, dormant foundation) was accepted by Codex final GO on 2 December 2026, after the descriptive-line P1 correction, and committed and pushed** (addendum §14.2–§14.4). Migration 076 is committed, undeployed and has not been run on hosted; activation is off. Slice 4 (mixed valuation methods, migration 077) is implemented locally and awaiting Codex review (below).
  - It delivers durable contract identity keyed by the governing order, exclusive tenant-scoped membership, and frozen canonical order lines.
  - Joins are decided at approval, with transactional revalidation of activation, supplier, development, identical terms revision and an open account.
  - The server activation contract defaults to off: intent is recorded at submission, approval never falls back to legacy, and materialisation and direct writes are guarded.
  - CVR commitment uses contract mode through reconciled schedules only.
  - Migration 076 is classified Category B and is not run on any hosted database.

  TEST-002 S14, S16, S22 and S23 are executable and passing; S24 was partial at Slice 3 and is complete in Slice 7B. Client CVR parity and the QS join and activation user interface are outstanding before activation (Slice 7). Alternative-code direct VO creation remains withheld pending its design (supplement, "Finding C").

  **Slice 4 (mixed valuation methods, migration 077, Category B) was accepted by Codex final GO on 2 December 2026 and committed and pushed** (addendum §15, §15.7, §15.8). It is not deployed, and 076 and 077 have not been run on hosted. Release requirements before deploying the new rounding methodology: a **MANDATORY** guarded read-only hosted certificate-history inventory (affected legacy histories, missing or contradictory monetary evidence, affected package and certificate identities), and actual browser acceptance of the valuation-basis disclosure notices. Neither has been done. The three Codex P1 findings were resolved (addendum §15.7): the actual previously certified value is never replaced, and a revised valuation basis is disclosed (£1,200 − £500.01 = £699.99); prior monetary evidence is corroborated before use, and uncorroborated or contradictory history blocks movement for that identity only; certified identities cannot be reassigned to another cost code. No schema change; 077 is unchanged. Independent acceptance: 63/63 server, 32/32 focused client; route test 21 (£11,000 including the disclosed £2,000) accepted.
  - One contractual package values plot-by-stage, % complete, measured quantity × agreed rate and non-plot agreed stages in one cumulative certificate, with stable identities, signed corrections with reasons, and governed cost-code attribution from frozen order lines.
  - Per-code matrix reconciliation is in place. A per-code variance acceptance is append-only, requires a reason and lapses when the matrix or order lines change. Submission is blocked only for moving codes with an unaccepted variance.
  - The capability is dormant for legacy packages.
  - Hosted usability findings A–D are addressed: current versus history visuals, movement display, governed Set % reductions, and Complete only at 100%.
  - **Rounding (Product Owner decision, 2 December 2026), implemented as frozen version `cumulative_entitlement_v1`:** movement = rounded cumulative entitlement less the actual frozen value previously certified for the same identity.
    - £504.59 correct/recertify cycles now total exactly £504.59.
    - Existing `cell_movement_v1` history is read, never rewritten, and its drift is recovered on the cell's next movement (hosted S0016 Plot 10 Gates is £504.60 actual).
    - S21 still produces £50,000.01.
    - The rule applies to every new valuation, legacy packages included.
  - TEST-002 S12, S13, S15, S19, S20 and S21 are executable and passing.
  - Verification: 110 server tests (97 pass, 0 fail, 13 later-slice todos); client 508 pass with 4 pre-existing baseline failures (TEST-003); production build passed. Local browser verification covered fencing, multi-code groundworks and legacy packages.
  - Outstanding before activation (at the Slice 4 commit): Slice 5 per-code certificate schedules (since committed), Slice 6 variation grouping (078), Slice 7 activation, and the client package-grouping gap (mandatory pre-activation).

  **Slice 5 (multi-cost-code certificate attribution, no migration) was accepted by Codex final GO on 2 December 2026 and committed and pushed** (addendum §16, §16.7, §16.8).
  - One cumulative certificate per contractual package is attributed to canonical cost codes as separate gross and recovery schedules. These are frozen at lock in the existing valuation snapshot, together with independent source evidence.
  - Every fact and reporting row is corroborated before CVR, API or PDF use. Contradictory or unverifiable evidence is unavailable, never reconciled.
  - Commercial Event cost codes are governed by a server-owned, tenant-validated selection record.
  - Independent acceptance: attribution 31/31, original reproduction 1/1, focused client 12/12.
  - Not deployed; activation is off.
  - **Outstanding release and pre-activation requirements (all retained):**
    - client contractual package identity and financial parity (Slice 7; delivered in Slice 7A with the migration 079 linkage correction, accepted by Codex final GO and committed, addendum §18, §18.8, §18.10);
    - TEST-002 S25, the remaining S4 combined-credit workflow and S24 activation / API-bypass completion (delivered in Slice 7B, awaiting Codex review; addendum §19.3, §19.4, §19.6);
    - capability-aware rollback now including 079: a pre-079 API would show grouped lines as unmatched again (the 079 trigger still refuses re-reconciliation), and removing 079 would discard linkage evidence (§18.8);
    - a Draft-certificate UI control to record a free-standing contractor application variation line, and a complete payment-application workflow without manual API intervention (delivered in Slice 7B, awaiting Codex review; addendum §19.1, §19.7);
    - before any exposure of the dormant VO payment-discovered regularisation branch: reliable source-line identity, a formalisation relationship, amount and direction compatibility, and authority and substitution safeguards (Codex P2, §18.9);
    - the accepted genuine legacy (activation-off) compatibility decision is preserved, subject to complete S24 acceptance (§18.10);
;
    - the Developments list "Packages: Unavailable" display is pre-existing (recorded against existing evidence, not a Slice 7A defect);
    - complete governed Variation Account and payment-discovered attribution (Slice 6, migration 078; committed, not deployed);
    - governed recovery attribution in hosted data;
    - capability-aware rollback (S25);
    - a MANDATORY guarded read-only hosted certificate-history inventory before deploying the new rounding methodology (not started);
    - actual browser acceptance of the Slice 4 valuation-basis disclosures;
    - actual browser acceptance of the Slice 5 certificate breakdown;
    - the remaining TEST-002 acceptance scenarios;
    - full end-to-end independent hosted UAT.
  **Slice 6 (multi-cost-code variation grouping and governed VA / payment-discovered attribution, migration 078 Category B) was implemented locally. After Codex STOP and the authorised corrections (§17.9–§17.13), it received Codex final GO and was committed and pushed on 3 December 2026** (addendum §17, §17.14).
  - **One contractor variation, entered once.** A permanent group (`CV-xxxx`) expands to permanent Variation Account lines. Each line has an explicit, immutable canonical cost code; the group total adds no exposure, authority or certification.
  - **Distinct facts.** Claim, QS forecast, assessment, commitment and certification stay distinct. Claim-only saves create no assessment.
  - **Allocation.** A claim is allocated by contractor breakdown, QS allocation (with reason) or a pro-rata proposal, which must be deliberately accepted or amended with a reason. The proposal uses integer pence, largest remainder and ties by line order, and its provenance is frozen.
  - **Governed codes.** Codes are governed through the order, the development budget or CVR membership. Codes outside the development go through governed onboarding.
  - **Atomic save.** The save is atomic and idempotent, with stale and concurrency protection. Item-level certificate evidence (`certificate_attribution_sources_v2`) replaces the Slice 5 multi-code VA/PD blocker only where governed evidence exists.
  - **TEST-002.** S5–S8, S11 and S26–S29 are executable and passing (S29: effective PA on VA-0032 = £7,000). S25 remains Slice 7.
  - **Verification:** targeted sequential regression (32 files: VA, PA, CVR close and exposure, certificate VO lines, all PO-001 suites, TEST-002) 437 tests, 434 passed, 0 failed, 3 later-slice todos; Slice 6 grouping suite 11/11, pro-rata 8/8; client 43/43 for the grouping panel and VA workspace (4 further client failures in two untouched suites reproduce identically on the baseline code and are pre-existing TEST-003)
  - **Browser.** The panel was browser-checked through a local-only, removed harness (the real component with a fetch shim). Real-application browser acceptance stays a pre-activation requirement.
  - **Product Owner decisions A–D resolved (addendum §17.8):**
    - A: development cost-code membership is the allocation gate, and zero-budget codes are permitted;
    - B: `manual_reconciliation` positions are accepted, with the basis frozen in the allocation set;
    - C: canonical code `5510` is accepted, with descriptions shown in the QS UI;
    - D: per-VO-line CVR commitment is accepted.
  - **Codex STOP corrections (addendum §17.9), each reproduced on the pre-correction code first:**
    - **P1:** a Commercial Event link can no longer move exposure to another cost code. Canonical-id compatibility is enforced on VA creation, change identity, linked-draft re-coding, group adoption and payment-discovered regularisation. A persisted contradictory link is contained by a CVR blocker and never moved.
    - **P2a:** a revised claim needs a complete allocation across every line (an explicit 0 is allowed). Current positions reconcile to the current claim, and superseded positions are labelled.
    - **P2b:** an uncertain client save retries the exact original payload and request ID, and later edits are kept and saved afterwards as a new operation.
    - No migration change.
  - **Corrections verification:** Server: targeted sequential regression (26 files: VA, CE routes, CVR change and variation exposure, certificate workflow and assessments, PD, all PO-001 suites, TEST-002): 324 tests, 320 passed, 1 failed, 3 Slice 7 todos. The failure was S27's zero-basis refusal: the new P2a completeness check ran before `pro-rata-unavailable`. The check now runs after the pro-rata checks, and the grouping, linked-attribution and pro-rata suites were rerun: 31/31. After the targeted run, `cvrVariationExposureLifecycleDb.test.js` had re-applied the pre-078 function bodies and three triggers were left disabled (the pre-existing hygiene finding in §17.6). Both were restored and re-verified before and after the rerun. Client 48/48.
  - **Outstanding TEST-002 at the Slice 6 commit (all delivered in Slice 7B, addendum §19):** S25 capability-aware rollback, S4 remaining combined credit workflow, S24 activation and API-bypass completion.
  - **MANDATORY pre-activation (Slice 7):** a direct payment-application multi-code allocation interface. A QS must be able to enter and allocate a contractor variation within the payment certificate workflow, without leaving the certificate or creating a mandatory Commercial Event.
  - **Pre-activation and release requirements retained:**
    - client contractual identity and parity;
    - complete governed attribution;
    - the direct payment-application allocation interface;
    - governed recovery attribution;
    - capability-aware rollback;
    - the mandatory guarded read-only hosted certificate-history inventory (to include a count of cross-code linked VA/CE pairs);
    - browser acceptance of the Slice 4 disclosures and the Slice 5 breakdown;
    - integrated Variation Account browser acceptance;
    - full independent hosted UAT.
  - CE-003 remains a launch requirement, with discovery after PO-001.
  - **Codex re-review (addendum §17.11):**
    - P1 and P2a are accepted (grouping, linked attribution and pro-rata 31/31; client 34/34; triggers and 078 markers intact).
    - The remaining P2 (switching forms during an unresolved save let recovery attach variation B to A's group) is corrected:
      - recovery is bound to its originating form and package;
      - starting or opening another variation, and cancelling, are blocked until the save is confirmed;
      - edits to the same form are kept;
      - late responses cannot touch another form;
      - the unresolved save registers with the existing unsaved-change protection and `beforeunload`, and is kept in session storage so it can be recovered after a reload.
    - Client: `PackageVariationGroups` 19/19, and 55/55 with the VA workspace and unsaved-change suites. No server or migration change.
  - **Codex re-review (addendum §17.12):**
    - The form-switching correction is accepted (19/19; five client suites 44/44).
    - The remaining P2 (A's delayed original success, after A was recovered, cleared B's stored recovery and unlocked Save while B was in flight) is corrected under one invariant: an asynchronous operation may only modify or clear recovery state it still owns (durable request ID, with package and form identity). Storage writes and removal are conditional on the stored request ID; pending, busy, rebasing and navigation protection change only for the owner (busy and pending only for its latest attempt).
    - Client: `PackageVariationGroups` 28/28 (9 new deterministic race tests, 7 of which fail on the pre-correction component); 64/64 with the neighbouring suites. No server or migration change.
  - **Codex re-review (addendum §17.13):**
    - The A/B late-response correction is accepted.
    - The remaining defect (the original attempt's delayed 409 ended the operation while a newer identical retry was in flight, clearing storage and permitting a fresh submission) is corrected: a definite refusal ends the operation only for the latest attempt; recorded or replayed evidence from any attempt stays authoritative; stale refusals change nothing and the operation stays recoverable.
    - Client: `PackageVariationGroups` 37/37 (9 new deterministic attempt-race tests, 3 of which fail on the pre-correction path); five focused suites 73/73 with exit code 0 and no unhandled errors. The earlier 64/64 run had exited with code 1 (an unconfigured save mock in a test, now fixed). No server or migration change.
  - **Mandatory release requirements (added 3 December 2026):**
    - The dormant VO branch of payment-discovered regularisation (exported, with no route or caller) must enforce canonical cost-code compatibility before it is exposed or activated.
    - The guarded read-only hosted inventory must include contradictory CE/VA cost-code linkages alongside the historical certificate evidence.
- **PO-001 Slice 7B (workflow completion and release readiness): Codex final GO; committed and pushed on `buildlite-V1-1` on 4 December 2026** (addendum §19, §19.15). The status notes below record the review rounds. Baseline `e7c17da`; **no migration** (frontier stays 079); not deployed; hosted `068a935` at 075; activation off.
  - **Application variation entry:** the QS records the contractor's lines (reference, description, cumulative claim) in the Draft certificate and reconciles each to one code or groups it across codes. State is shown as awaiting, matched or grouped. Existing services; no CE/VO required; 079 safeguards unchanged.
  - **Governed recovery attribution:** an explicit account-code picker for multi-code recoveries. There is no silent display-code default; a code outside the account returns 409; an unselected recovery cannot be certified and gets an actionable message. Single-code is unchanged.
  - **TEST-002:** S4 (combined credit through real operations), S24 (permissioned, attributed, tenant-isolated activation and suspension) and S25 (capability-aware rollback inventory through 079: `068a935` refused once capabilities are used) are **executable and passing**. `test002CommercialIntegrity` 13/13 with 0 todos.
  - **Activation:** Administration › Company › Subcontract Accounts. Requires `company_settings.manage`, takes a reason and is attributed; suspension erases nothing.
  - **Local browser acceptance** on the real client and API (guarded DB, no email): A, B, C, F, H (attribution), I, J, K, L and the activation controls passed. D, E and G are covered by the DB suites only. Two defects found and corrected: the entry-table refresh, and `costCodeSelection` being dropped by the CE mapper.
  - **Recorded baseline gap:** since `9b0600f`, a recovery cannot be included in a Draft certificate through the UI. That is CE-003's entry mechanism and was not restored.
  - **Verification:** server PO-001/TEST-002 166/166 and wider regression 325/325, all exit 0, markers unchanged. Client: no new failures (7 baseline, 1 environmental).
  - **Slice 7C release plan** (inventory, interpretation, 076→079 Category B sequence, deployment, recovery, controlled activation, Valhalla UAT scope): addendum §19.10.
  - **Product Owner decisions:** addendum §19.11.
  - **Final bounded completion (3–4 December 2026; addendum §19.12; uncommitted in main; awaiting Codex review; supersedes the "recorded baseline gap" and "D, E and G DB-only" notes above):**
    - **Decisions:**
      - A: activation stays under `company_settings.manage`, which only `admin` and `commercial_director` hold (pinned by a test).
      - B: a multi-code recovery may be a Draft without a code, but submit and approve are refused with 409 until it has an explicit account code.
      - C: a non-recovery CE on a multi-code account needs a deliberate code from the development-established codes before submission. Single-code is unchanged; no CE-003.
      - D: recovery inclusion is restored.
    - **Recovery inclusion:** an editable deductions panel in Draft Stage 3 lists eligible approved recoveries with their CE, cost code and remaining amount. The QS adds an amount deliberately and can amend or remove it. Every change goes through the existing `commercialLines` save, which validates eligibility, sign, duplicates and remaining limits. There is no new ledger, no automatic deduction and no migration.
    - **Presentation fixes:**
      - a Draft recovery shows Draft;
      - multi-code accounts show "Subcontract account spanning N cost codes: …" in the Payment Approval queue, the release worklist and the document header;
      - grouping is offered only on multi-code accounts.
    - **Browser defects fixed:** Edit draft for a Draft recovery; the signed value when editing a recovery; the blank recovery reference on the certificate document.
    - **Browser acceptance (guarded `buildlite_test`, real client and API, no simulated financial responses):** all match expected.
      - A, recovery deduction: gross £115,500; recovery £3,000; retention £5,775; net £106,725. Gross by code 5510 £66,500 / 5520 £40,000 / 5530 £9,000. Combined 5510 £66,500 / 5520 £37,000 / 5530 £9,000 = £112,500, through the locked record, PDF and CVR P01. £3,500 refused; no second deduction (Certificate 2 offers none; CE-0005 fully recovered).
      - B, pro-rata: 3,333.34 / 3,333.33 / 3,333.33, saved only after deliberate acceptance.
      - C, matrix extension after joined order S7BI9IR-5: reconciled £2,020,000.
      - D, valuation-basis change: wearing course £200,000 → £190,000 after £6,500 certified. Disclosure −£325; movement £3,000; frozen on lock.
      - Certificate 2: £7,500 gross / £375 retention / £7,125 net.
      - Fixtures removed; markers unchanged.
    - **Tests:**
      - Server: 21 targeted suites 381/381, then 4 suites 111/111 after the final fixes, all exit 0.
      - Client focused: 118/118, exit 0, plus consumer suites 110/110.
      - Vite build: exit 0.
      - Remaining client failures are the recorded baseline (`certificateHydration` ×2, `orderMatrixHydration`, `packageWorkspaceLaunch`, and `commercialEventVariationAccountForecast` ×2 on permission-gated content).
    - **Retained for Slice 7C** (unchanged, §19.10): hosted read-only inventory; CE/VA linkage inventory; the missing-versus-contradictory interpretation; the 076→079 sequence; backup; matching API and client deployment; capability-aware rollback; separate activation approval; independent Valhalla UAT.
    - No scenario is accepted until Codex has reviewed it.
  - **Codex review STOP: targeted P1/P2 corrections (4 December 2026; addendum §19.13; uncommitted in main; awaiting Codex review).** Codex accepted the rest of Slice 7B: ownership, recovery attribution and workflow, S4, S24, the browser evidence and every figure above. The `commercialEventVariationAccountForecast` ×2 client failures are confirmed baseline.
    - **P1, duplicate application source lines:** reproduced first: CV27 was recorded twice on one application, both grouped, £31,000 for £15,500. Now one contractor reference is one source claim per application (trimmed, whitespace-collapsed, case-insensitive), enforced on every line-creating path under the package lock (409 `application-line-reference-duplicate`). Concurrent attempts are serialised; later applications may carry a revised cumulative claim; existing duplicates are preserved. A durable request ID uses the existing 075 receipt: an exact replay returns the original line, and a changed payload returns 409 `request-conflict`. The client keeps network-error and 5xx outcomes as a frozen operation (session storage, same tab), retries it exactly, treats 4xx as definite, and ignores stale responses.
    - **P2, S25 activation-aware rollback:** reproduced first: an enabled clean tenant was reported as rollback-supported. The inventory now includes activation state and history for every tenant. An enabled tenant refuses. A suspended tenant with history and no capability is supported only with an explicit safe operational position. Pending intent and capabilities still refuse after suspension. Missing or inconsistent evidence fails closed with its reason, and a tenant-scoped report is not a deployment decision. Read-only. **S25 complete, including activation.**
    - **Tests:** Server: 10 focused suites run sequentially, 204/204, all exit 0. po001VariationGrouping 39/39 (after the Slice 7A fixture adaptation below; the first run was 38/1 on that fixture alone); applicationVariationReconciliation 5/5; existingVaApplicationClaim 4/4; paymentAuthorityCombinedApproval 95/95; cumulativeVariationPermissions 3/3; paymentNoticePreparation 5/5; test002CommercialIntegrity 13/13; variationAccountCertificateAssessment 4/4; variationAssessmentSaveContract 5/5; po001CertificateAttribution 31/31. The unmodified teardown of variationAccountCertificateAssessment leaves four user triggers disabled; they were re-enabled on buildlite_test and the markers match the pre-run state. Client: entry 15/15; focused suites 99/99; build exit 0. Markers unchanged. **No migration** (frontier 079).
    - Mandatory 7C gates unchanged (§19.10), with rollback now activation-aware. The CVR storyboard observation stays a presentation/UAT item. CE-003 remains a launch requirement; Register v1.1 is unchanged.
  - **Codex review STOP: ownership, reference semantics and rollback quiescence (4 December 2026; addendum §19.14; uncommitted in main; awaiting Codex review).** Codex independently accepted the server P1 and P2 corrections (§19.13).
    - **Client ownership:** reproduced Codex's delayed-success race (A pending; scope away and back; A replayed; B started; A's original success cleared B's fields). The entry now reuses the accepted Slice 6 operation/attempt ownership model, checked at every mutation. A's late success, uncertain outcome or refusal leaves B's fields, payload, request ID and busy state intact, and an older refusal never ends a newer retry.
    - **Reference semantics:** surrounding whitespace and case are ignored and inner whitespace is significant (`CV27` = ` cv27 `; `CV27` ≠ `CV 27` ≠ `CV  27`), on both server creation paths and the client.
    - **S25 write quiescence:** a rollback to `068a935` requires an enforced write block held from the final database-wide inventory until the target is verified: Render API suspended, database `default_transaction_read_only`, other backends terminated, probe write refused. Otherwise routine rollback to it is excluded (Operations Manual §8.6). *(Superseded by the binding rollback decision below: this read-only default procedure is not an approved write barrier.)*
    - **Older entry screens** (legacy evidence, payment-application variations) are not exposed. Their missing request identity is an accepted pre-exposure limitation.
    - **Tests:** client 21/21; Server, full focused suites: po001VariationGrouping 40/40 and applicationVariationReconciliation 5/5, both exit 0, no unhandled errors. Two unmodified baseline teardowns (applicationVariationReconciliation, and variationAccountCertificateAssessment in §19.13) leave user triggers disabled, and the first re-applies older migration SQL over the 078 protect_variation_account_identity function. Both were restored on buildlite_test (triggers re-enabled; idempotent 078 re-applied, which 079 does not overlap), and the markers match the pre-run state. Markers unchanged; no migration.
    - **Mandatory 7C gates** now also include enforced write quiescence for any incompatible-version rollback.
  - **Final independent acceptance (4 December 2026, §19.15):**
    - Codex final GO: client 41/41, focused server 5/5, exact race reproduction passed, all exit 0; 078/079 intact; no disabled triggers; diff check passed; no migration.
    - S4 and S24 accepted. S25 accepted, subject to the rollback restriction below.
  - **Binding rollback decision:** Routine rollback to `068a935` is **excluded** until enforced write quiescence has been independently established and verified (Product Owner binding decision, 4 December 2026). The previously proposed read-only default procedure (Render API suspension, `default_transaction_read_only`, backend termination and a probe write) is **not** an approved write barrier: `BEGIN READ WRITE` overrides the default, and suspension plus termination does not prevent an overriding client from reconnecting. Forward corrective release is the normal recovery strategy. Category C database recovery requires separate explicit approval. The read-only compatibility inventory (`po001_rollback_compatibility_readonly.js`, database-wide) remains mandatory evidence for any future proposed older-version rollback, but does not authorise one on its own.
  - **Slice 7C (separate authorisation) retains every gate:**
    - the guarded read-only hosted historical certificate inventory before the rounding deployment (monetary evidence, calculation versions, missing or contradictory evidence with package and certificate identities);
    - the CE/VA linkage inventory;
    - the missing-versus-proven-error interpretation;
    - no historical rewriting;
    - a backup checkpoint;
    - 076→079, all Category B;
    - matching API and client deployment;
    - health and readiness;
    - activation-aware and capability-aware recovery restrictions;
    - separate activation approval;
    - Valhalla UAT.

    Also retained: the CVR storyboard observation (UAT), the older entry-screen request identity requirement and the dormant VO regularisation safeguards. CE-003 is the next commercial workstream after PO-001.
- **Wave C3** remains PAUSED pending a targeted assessment of its outstanding scope. **Slice 4** (Pay Less and exceptional pre-approval notice authority, CERT-009) remains outstanding and is required before BuildLite offers a complete automated contractual notice solution; it need not prevent a controlled pilot using appropriate existing manual contractual workflows. **Notice dispatch** remains suspended (platform and company).
- **Proactive contra charging and commercial recovery (CE-003, recorded 2 December 2026): a significant core commercial requirement.** The Product Owner is concerned that a fundamental part of BuildLite's original Commercial Events philosophy may have been lost or weakened. That philosophy is to prompt the QS, whenever additional expenditure or a variation arises, to ask "Whose fault is it, and can we recover the cost?" and so actively protect development margin, rather than merely record deductions.

  The intended capability:
  - Identify responsibility, and keep it distinct from contractual entitlement to recover.
  - Identify contra charges and other recoveries.
  - Link liability on one package to recovery against another responsible party or package.
  - Keep liability and recovery positions separate.
  - Track identified, notified, disputed, agreed, deducted and outstanding recovery amounts.
  - Highlight unresolved responsibility and missed recoveries.
  - Apply notification, evidence and authority safeguards.
  - Give accurate CVR treatment, with no duplicated or premature recovery.

  Example: a groundworker claims £4,500 for repairing drainage damaged by another contractor. The QS assesses a £4,000 liability and identifies a potential £4,000 recovery against the responsible contractor. The groundworker's entitlement stays independent of whether that recovery succeeds.

  Commercial Events remain optional: there is no mandatory CE creation and no added routine QS administration. Next, a focused read-only review will compare the original CE and contra-charge intentions with current functionality (retained, lost, weakened or bypassed) before any implementation is specified. That review must not interrupt PO-001, and it was not undertaken in the Slices 0–2 closeout.

  CE-003 is a new ID: no existing item covered this, CE-001 covers expected-liability controls, and certificate recovery deductions are only an entry mechanism. Status: Outstanding. **Decided 2 December 2026:** the Product Owner accepts CE-003 as a commercial launch requirement (1 Commercial launch blocker, Commercial launch milestone, workstream B; Register Decisions Required #11 resolved). The next action remains the focused read-only discovery review, which has not started.
- **Master Improvement Register v1.1** (`docs/Improvement Register/BuildLite_Master_Improvement_Register_v1_1.xlsx`) was consolidated and **accepted by the Product Owner on 1 December 2026**. 97 items: 94 preserved IDs plus TEST-002, TEST-003 and CERT-009; v1.0 is preserved. On 2 December 2026 CE-003 was added, giving 98 items (12 launch blockers; Commercial launch milestone 14), and PO-001 Slice 2 evidence was recorded. The milestone counts below are those of the 1 December consolidation. Open items are assigned to three milestones: controlled customer pilot (34), commercial launch (13) and future product development (42); not every open item is a launch prerequisite. Decisions: **PO-001 is the next major development workstream**, starting on its separate development brief; TEST-002 (Commercial Integrity Acceptance Programme) is a commercial launch requirement, with its independent numerical scenarios developed alongside PO-001; CVR-008 locked CVR Summary PDF is elevated to essential pilot readiness and must use frozen reporting-period evidence; the disclosed QS judgement approach to accounting/variation overlap is retained (no mandatory attribution workflow); optional light/dark theme stays desirable; AI, tendering, supplier portal and expanded cash flow are not launch prerequisites; outstanding operational verification (controlled email delivery, recovery evidence, hosted authority checks) is retained and scheduled proportionately without delaying PO-001.
- **User handbook:** location remains unconfirmed; it must be located and updated before wider customer onboarding (DOC-001, commercial launch milestone). No replacement handbook has been created.

## Established deployment controls - 26 November 2026

Established hosting control (Product Owner confirmed 26 November 2026): Render is ALWAYS deployed manually by selecting a specific commit. Netlify builds automatically after a push, but publication is manual. A push or successful Netlify build is not a live release. For schema releases, migrate before selecting the new Render commit, then manually publish the matching Netlify build after API readiness. Historical migration 073 instructions below are superseded by the owner-reported 27 November checkpoint: e99576907426e9acd7e3f5e60e1487f0a0cf37eb deployed, frontier 073 and API healthy. Controlled UAT subsequently demonstrated automatic preparation; both dispatch suspensions remain enabled and provider approval remains false. No hosted action or activation is performed by this documentation/document-correction commit.


## 26 November 2026 - Slice 3 final closeout and controlled commit/push

Authorised locally: approval-led initial notice issue, company email adapter, versioned dispatch settings, verified contractual recipients and Notice Outbox. Draft additive migration 073 tested only on guarded `buildlite_test`; hosted frontier remains the reported 072. Controlled commit/push authorised after final corrections and tests. No hosted/provider changes, live emails, deployment or activation authorised. All preparation/dispatch activation remains disabled; Wave C3 remains PAUSED.

Review corrections B1-B4 implemented locally: fenced manual issue-failure recovery without Payment Authority reversal; definitive provider rejection versus uncertainty and governed retry; visible/frozen approval recipient and authorised change confirmation; no actionable not-required/existing-notice jobs. Automatically issued notices remain service-unverified and cannot establish Pay Less authority.

Final closeout: issue-stage failures use the claimed `issuing` state (including revoked authority and expired deadlines); later-revision pre-send failures use `window_started_at` while preserving historical submission evidence and permanent uncertainty safeguards. Outbox prioritises issue_failed/rejected. Migration 073 unchanged by closeout.

Verification: earlier comprehensive 83-server/59-client pass; final affected 54-server/59-client tests, production build and diff check passed; real Chromium preparation/final issue exercised; actual Outbox component at 1366/1600px (100% scale) had no page overflow and 62px rows. Existing authority and financial lifecycles retained. [Implementation/operations and production gates](docs/operations/Payment_Notice_Dispatch_Slice_3.md). Controlled commit/push authorised. No deployment or hosted migration 073 yet; migration must precede API activation under Operations Manual section 8 Category B. Preparation, dispatch and provider-approval flags remain false/unset; provider, operational and specialist legal gates remain outstanding.

## 26 November 2026 - release procedure and Main checkpoint

The [Technical Operations Manual, section 8](docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback) is the single authoritative A/B/C release procedure. Routine additive migrations require current backup/recovery availability, not a fresh isolated restore and exhaustive source comparison every time.

Product Owner confirms successful Main release `d0cb885231596dababbcc079c47e18d41c363425`: Render/Netlify aligned, `buildlite_pilot` frontier 072, API ready, notice preparation disabled (false/unset). No new hosted inspection performed for this documentation update. Automatic preparation/dispatch activation is not authorised. Wave C3 remains PAUSED. Earlier dated checkpoints below remain historical evidence.

## Authoritative continuity checkpoint — 28 October 2026

The planning checkpoint at that date is governed by `docs/Continuity and handovers/BuildLite_Continuity_Handover_28_Oct_2026.md` and Master Improvement Register v0.8. The 24 October checkpoint and detailed implementation/UAT history below remain authoritative historical evidence.

- Repository `buildlite-V1-1` was last confirmed pushed at `02d985615381977b20e73ca8927b7e2b9676d93a`, 0 ahead / 0 behind at the checkpoint. Push is not deployment.
- Main database evidence records PostgreSQL 18.6 and migration frontier 070. Exact live Render and Netlify SHAs after the latest trial were not separately captured; reverify application tiers and authority variables before release operations.
- Levison Rose Poplar Road `DEV-002` retrospective onboarding/reporting is delivered: October P01 remains **Draft/provisional**, EFC **£767,712.02**, Actual Cost **£405,569.54**, CTC **£362,142.48**, with directors' PDF and full Excel Worksheet sent to Matt. Do not present it as approved or proof of commercial loss.
- The earlier Levison recreate/reset proposal is no longer the immediate action. Preserve it as historical context and do not delete or rebuild the successful development without explicit authority.
- Main's missing ledger server-authority flag caused the first Sage import to be browser-local while the server CVR remained PostgreSQL-authoritative. The flag was enabled and the 374 / £405,569.54 import repeated into PostgreSQL. Product safety must prevent future silent mixed-authority states.
- Migration 070, current-month Draft creation, governed Forecast Onboarding and the full CVR Worksheet Excel export are implemented through `02d9856`. The Worksheet export is A3 landscape and exact-pence reconciled; Draft/Submitted remain provisional and Locked uses immutable evidence.
- Valhalla Welford Road is next: preserve its existing 75-plot state, reconcile selling prices/Revenue, then continue realistic end-to-end commercial UAT.
- JB PO204 remains unproven; John Burke's membership audit still contains activation only and no deactivation event. Both investigations remain open.
- Optional per-user Light/Dark mode and common Excel importer standardisation remain open. Dark remains the default identity.
- **Wave C3 Action Safety remains explicitly PAUSED; its discovery prompt has not been sent.** C4/C5 remain queued.

Unresolved evidence: the Sage source/import difference is £648.70; movement attribution differs from the Projected Adjustment total by £0.19; exact current hosted application SHAs remain unverified. No financial rewrite is authorised by these discrepancies.

The following 24 October checkpoint is retained as historical continuity and must not be read as the current next-action list.

## Historical continuity checkpoint — 24 October 2026

This dated checkpoint supersedes older “next action” statements for current planning only. The detailed implementation and UAT history below remains authoritative historical evidence and must not be shortened or discarded. The governing commercial model remains: immutable Land Purchase Appraisal → fixed approved Site Start Budget → monthly CVR P01, P02, P03, etc.; there is no rolling Current Budget and no P00. P01 movement is from Site Start and later movements are from the preceding Locked monthly CVR. System Forecast remains factual; Final Forecast is System Forecast + CE Expected Liability + Commercial Adjustment. Frozen Plot Master GIA and Revenue NIA are distinct authorities. Locked evidence is never rewritten.

### Repository and hosted state

- Repository branch: `buildlite-V1-1`; local and last confirmed pushed SHA: `de3331a92d2f0895fcb71444512cf4f02b913469` (23 October 2026). Reverify before any Git operation.
- Main / Owner-UAT: `app.buildlite.co.uk`; Netlify `buildlite-pilot`; Render API `buildlite-pilot-api`; database `buildlite_pilot`. Last confirmed matched frontend/API release is `a1a947c`; `/health` was ready at migration frontier `069`. `de3331a` is pushed but is **not confirmed deployed to Main**.
- JB Homes demo: `demo.buildlite.co.uk`; Netlify `buildlite-demo-jb`; Render API `buildlite-demo-jb-api`; database `buildlite_demo_jb_homes`. Frontend and API are confirmed at `de3331a`; `/health` ready at migration frontier `069`.
- The JB frontend/API mismatch is resolved. A Git-triggered frontend moved ahead while the API remained at `71c103f`, causing `GET /api/certificates` to return 404. Matching both tiers at `de3331a` restored the Certificate Register. Treat frontend, API and migration frontier as one release pair; a pushed SHA is not proof of a deployed SHA.
- JB Netlify builds were manually stopped after the unintended publication. Main Netlify auto-publishing is locked. Main Render auto-deploy was confirmed off at the release checkpoint; verify controls again before a future release.

### Active pilot evidence and open work

1. **JB Homes PO204 — outstanding.** John Burke believes he created PO204, but a saved PO has not been established. Check the company-wide register with filters cleared and archived records included before seeking separately authorised tenant-scoped database evidence. Current UI does not make creator/time provenance or archived/deleted-Draft numbering history sufficiently visible. Do not infer that a failed or abandoned create saved a PO.
2. **John Burke membership — cause unresolved.** John lost JB tenant access because the BuildLite membership appeared Inactive; this was not a Clerk lock. The guarded read-only audit found only `invitation_accepted` and `membership_activated` at 2026-10-21 09:09:35 UTC, attributed to John through `invitation.accept`. It found no deactivation or reactivation event, surrounding administration event, or nearby migration. BuildLite has no normal inactivity-deactivation path. Do not attribute the discrepancy to inactivity, deployment or an administrator without evidence.
3. **Optional light theme.** Retain the dark charcoal/emerald identity, but investigate a per-user Dark/Light preference with accessible contrast across tables, charts, forms and commercial documents. This is not implemented.
4. **Levison Rose appraisal recovery.** A headerless source omitted the first financial row (about £60k land cost); a Site Start Projected Adjustment was used as a temporary demonstration workaround. `de3331a` fixes headerless/multi-sheet review and mandatory immutable-capture reconciliation. Before recovery, verify Site Start lifecycle and every downstream dependency. Preserve the original development as clearly superseded and create a reconciled replacement; do not edit immutable evidence, direct-delete the development, or label it Complete merely to hide it.
5. **Valhalla Homes — Welford Road trial.** The 75-plot safe update matched all 75 plots and changed 65 while preserving IDs and commercial fields. Product Owner checks reconciled total ft² and House Type areas. Selling values and Revenue remain to be entered/reconciled. Compatibility-derived NIA warnings are valid but need less repetitive presentation.
6. **Excel importer standardisation.** Land Appraisal, Plot Master, Sales Register and Order Matrix support worksheet selection; Cost Code Master and CVR Budget remain first-sheet only. Plot Master and Sales Register still lack an explicit headerless mode. Standardise worksheet selection, header mode, mapping, preview, counts/totals and safe error states without replacing module-specific authority.
7. **Wave C status.** C1 Commercial Readiness, C2 company-wide Certificate Register and safe Plot Master bulk update are implemented and included in the confirmed Main release `a1a947c`; JB runs the later `de3331a` release. **Wave C3 Action Safety is explicitly PAUSED; its discovery prompt has not been sent.** C4 and C5 remain queued.

Historical dated handover for that checkpoint: `docs/Continuity and handovers/BuildLite_Continuity_Handover_24_Oct_2026.md`. Its planning authority was Master Improvement Register v0.7, which preserves the 76-item v0.6 baseline and adds the separately identified 24 October requirements.

## GP-PILOT-05 CVR approval transaction-consistency closeout (14 October 2026)

The bounded transaction-consistency correction at `0369d66` is deployed successfully to the owner-only Render API. CVR Approve & Lock now establishes one PostgreSQL `REPEATABLE READ` transaction for all financial source reads, immutable snapshot persistence, status transition and approval audit. The existing period `FOR UPDATE` and optimistic-version controls remain in place. A transaction-local 10-second lock timeout prevents indefinite row-lock waits; serialization (`40001`), lock-timeout (`55P03`) and deadlock (`40P01`) conflicts roll the transaction back and return controlled HTTP 409 refresh/retry guidance. Approval is never retried automatically with a different financial view.

The hosted release uses API commit `0369d66`, PostgreSQL major version 18 and Node.js `22.17.0`. No schema migration, seed or Netlify deployment accompanied the release. Immutable snapshot structure, historic evidence and authoritative financial formulas are unchanged.

Local guarded verification against `localhost:5432/buildlite_test` on PostgreSQL `18.6` completed with 126 server tests passing and zero failures or skips; 26 client movement/Summary tests and the production Vite build also passed. These are local regression results, not a claim that a new hosted CVR was approved. Post-deployment checks confirmed the existing Ashfield Rise locked Site Start figures and Oakfield Rise P01 Draft figures remained unchanged; no hosted CVR approval was performed for release testing.

BuildLite is **not externally pilot-ready**. Outstanding work includes the tenant-scoped PO/supplier identity migration, wider Commercial Event and certificate RBAC review, five stale Development Budget integration fixtures, deferred hosted commercial-document PDF acceptance, and previously recorded UX/UAT issues and technical debt.

## GP-PILOT-04 P0-06 snapshot-reconciliation closeout (14 October 2026)

The three committed P0-06 corrections through `4d9e454` are deployed to the owner-only Render API. Snapshot persistence now verifies each Cost Code with the shared authoritative forecast functions, preserves the recognised-obligation floor at Cost Code level, and reconciles monetary evidence in integer pence. Negative-evidence coverage proves manipulated rows and headers fail closed; the governed Site Start regression proves reconciliation failure returns HTTP 409, leaves the period Submitted, and rolls back snapshot rows, plots, approval audits and the Site Start milestone.

Post-deployment read-only checks confirmed that Ashfield's existing locked Site Start figures and Oakfield's existing P01 Draft figures are unchanged. No hosted CVR was newly approved merely to test the release. The release required no migration, seed, Netlify deployment, schema change, historical snapshot rewrite or authoritative forecast-formula change.

The five stale new-development readiness fixtures in `cvrDevelopmentBudgetIntegration.test.js` remain documented debt and were not concealed or weakened. Hosted commercial-document PDF rendering also remains deferred until certificate UAT can use an existing commercial document.

## GP-PILOT-03 hosted dependency-security closeout (14 October 2026)

The four committed dependency-security corrections through `7c6d275` are deployed to the owner-only Render API. Netlify was unchanged and no database migration was required; the hosted migration frontier remains `067`. Render deployment completed successfully, API health and PostgreSQL readiness reported ready, and an existing hosted approved PO PDF was generated and visually inspected successfully.

The released boundary uses Express `4.22.3`, Handlebars `4.7.10`, Sharp `0.35.5` and Puppeteer `25.13.0`; Puppeteer targets Chrome for Testing `155.0.8059.39`. Nodemailer and the dormant SMTP module are removed. Server and repository-root production npm audits reported zero findings. Render has Node `22.17.0` configured, but neither the exact hosted Node runtime nor the exact hosted Chrome runtime was independently observed in deployment logs.

**Deferred acceptance:** Hosted commercial-document PDF rendering remains unverified because the owner-only UAT environment currently has no certificate or payment notice. Verify it during certificate UAT with an existing document; do not manufacture financial evidence for an infrastructure test.

This closeout does **not** make BuildLite externally pilot-ready. P0-06 snapshot reconciliation is subsequently closed by GP-PILOT-04 above. Remaining release blockers include the tenant-scoped PO/supplier identity migration (including tenant-local numbering on the legacy global identity model), wider Commercial Event and certificate RBAC review, and the other pilot-readiness, hosted-UAT and financial edge-case findings already recorded in the programme register. GP-PILOT-03 closes dependency remediation only.

## Purpose

This document is the in-repo status snapshot for a clean Cursor session. It records the actual position after **Doc 67 persistence migration** through **BL-030**, **BL-ASUS-001**, **BL-031A–F**, **BL-032A**, **BL-032B**, **BL-032C**, **BL-032D**, **BL-033B**, **BL-033C**, **BL-033C.1**, **BL-033D.1**, **BL-033D.x.1**, **BL-033D.x.2A.1**, **BL-033D.x.2A.2**, **BL-033D.x.2A.3**, **BL-033D.x.2**, and **BL-033D.x.3**. **BL-031E is COMPLETE.** **BL-031F is COMPLETE.** **BL-032A is COMPLETE.** **BL-032B is COMPLETE.** **BL-032C is COMPLETE.** **BL-032D is COMPLETE.** **BL-033A design is ACCEPTED.** **BL-033B is COMPLETE.** **BL-033C is COMPLETE.** **BL-033C.1 is COMPLETE.** **BL-033D.1 is COMPLETE.** **BL-033D.x.1 is COMPLETE.** **BL-033D.x.2A.1 is IMPLEMENTED AND BANKED.** **BL-033D.x.2A.2 is IMPLEMENTED AND BANKED.** **BL-033D.x.2A.3 is COMPLETE** (Test Site 1 Cost Code Master cutover UAT **PASSED**). **BL-033D.x.2 is COMPLETE** (company template mapping UAT **PASSED**). **BL-033D.x.3 is COMPLETE** (development Prelims setup worksheet + `018` provenance; Test Site 1 setup UAT **PASSED** on `buildlite_clone`; four development Prelims rows including one template-instantiated custom line; no CVR adoption). Test Site 1 development programme UAT **PASSED**. Test Site 1 classification UAT **PASSED** (`5231` Cleaning → PRELIMS + STANDARD_CVR; CVR money unchanged). Test Site 1 P03 is the first schema-v2 whole-CVR snapshot. Test Site 1 reporting-month UAT **PASSED**: P04 is **Draft** v1 with explicit `reporting_month` **2026-08**; P01/P02/P03 remain NULL. Test Site 1 Prelims UAT **PASSED**: calculation-only TIME / LUMP_SUM proposal, multiple lines per cost code, unresolved FIRST_COMPLETION, no CVR adoption. Test Site 1 Prelims setup UAT **PASSED**: commercial worksheet preview, preview-only mapping, transactional apply with provenance/idempotency, resolved proposal **£59,000** + unresolved FIRST_COMPLETION. Company-template UAT **PASSED**: one company-owned copy of BuildLite Standard v1, now tailored/mapped (**26** lines / **2** mapped to canonical `5231`, no £ defaults). `recognitionPolicy=exchange` is **not** live CVR/accounting behaviour. Repo authority-flag defaults remain OFF; local UAT used `client/.env.local` (do not commit it).

Historic Phase 0 / BL-006 schema notes remain in `docs/DATABASE.md` and `docs/phase0/`. Do not treat those files as the current programme.

Authoritative persistence architecture: **Doc 67** in BuildLite Master Documentation.

**Before planning a product slice**, read `docs/PRODUCT_CONSTITUTION.md` (durable intent, parked register, human decisions, internal vs hosted-trial sequencing). This file remains the implementation/UAT status log. Do not treat chats or the external Master Documentation folder as programme authority unless promoted into the repo.

---

## Repository / programme

| Item | Value |
|------|-------|
| Branch | `buildlite-V1-1` |
| Repository | `buildlite-po` (historic GitHub name: `dmcc-cvr-system`) |
| Programme | Doc 67 — Persistence Architecture & Migration Blueprint |
| Last completed product slice | **BL-033D.x.5 COMPLETE** (Prelims landing UX consolidation). Human visual UAT **PASSED**. |
| Last persistence slice implemented | **BL-038E IMPLEMENTED; automated verification, human UAT, and SELECT-only forensic verification PASS; SAFE TO BANK.** Schema-v3 snapshots explicitly freeze CE Expected Liability and lock-time provenance; older snapshots remain Expected-unavailable. Migration `022` is applied to `buildlite_clone`. |
| Last design-authority slice | **HD-038-1 / HD-038-2 / HD-038-3 RESOLVED** (docs only, after BL-038A). HD-001 / HD-002 / HD-008 remain **resolved**. Detailed Selling Costs remains unstarted. **BL-038C BANKED** at `b036bc9`. |
| Test isolation | BL-028B.3a — server tests fail closed unless `TEST_DATABASE_URL` is a separate database |
| Housekeeping checkpoint | BL-ASUS-001 (this document) |
| Durable intent / deferred decisions | `docs/PRODUCT_CONSTITUTION.md` |
| **NEXT** | **Bank BL-038E only after explicit approval.** Human UAT and forensic verification pass. Do not start Hawthorn or another slice silently. BL-038D remains deferred pending pilot evidence. |

---

## Persistence programme (Doc 67 §25)

| ID | Domain | Status |
|----|--------|--------|
| BL-027A | Developments → Postgres | **Complete** — server authority |
| BL-027B | Packages → Postgres | **Complete** — server authority; materialised on subcontract PO approval |
| BL-028 | Commercial Events → Postgres | **Complete** — schema/API (BL-028A), cache/overlays (BL-028B.1–2), **server-authority cutover (BL-028B.3)** |
| BL-028B.3a | Isolated server test database | **Complete** — `TEST_DATABASE_URL` / `buildlite_test`; must not use `buildlite_clone` |
| **BL-029** | Order Matrix Persistence | **Complete** — schema/API (BL-029A), cache/hydration (BL-029B), **server-authority cutover (BL-029D)** |
| **BL-030** | Payment Certificate persistence & atomic approval | **Complete** — schema/API (BL-030A), cache/hydration (BL-030B), **server-authority cutover (BL-030C)**, historical-freeze UAT **PASSED**. |
| **BL-031** | CVR & Ledger persistence | **BL-031A–F complete.** Authority-on live CVR/ledger (**D**), immutable snapshots (**E**), next-period carry-forward (**F**). Snapshot creation UAT **PASSED**. Historic freeze UAT **PASSED**. P02 monthly-cycle UAT **PASSED**. P03 Draft UAT **PASSED** under BL-032C. |
| **BL-032A** | Revenue settings persistence (foundation) | **COMPLETE.** `development_revenue_settings` + GET/PUT. Authority-on UAT **PASSED** on Test Site 1. `VITE_REVENUE_SERVER_AUTHORITY` default OFF. Plot commercial fields remain on `developments.payload`. Categories remain local. Not in CVR. `recognitionPolicy=exchange` is stored only; it is not live behaviour. |
| **BL-032B** | Private plot revenue lifecycle / Secured Revenue | **COMPLETE.** Same-price and differing-price Plot 31 UATs **PASSED**. Available/Reserved forecast-only; Exchanged/Completed secured at contractual `sellingPrice`; Completion is not a second money event; differing exchange price substitutes forecast (−£5,100 proven). Dashboard: Forecast / Secured / Remaining. Payload dates `reservedAt` / `exchangedAt` / `completedAt`. Selling Price HTML `step` `0.01`. |
| **BL-032C** | Live CVR Revenue + Gross Profit | **COMPLETE.** Live Draft/Submitted CVR Summary composes the existing Revenue engine with existing CVR `finalForecast`. Shows Forecast / Secured / Remaining Revenue, Forecast Cost, Gross Profit, Gross Margin % (1 d.p.), Plots Sold. GP = Forecast Revenue − `finalForecast`. Locked v1 P01/P02 remain Revenue/GP/Margin unavailable (no live fallback, no £0). Revenue/GP movement vs v1 previous is unavailable; cost movement continues. Submit is not blocked if Revenue is unavailable. Close-engine keys remain cost-only. Portfolio remains cost-only. Test Site 1 P03 Draft UAT **PASSED**. P03 was later locked under BL-032D. |
| **BL-032D** | Whole-CVR Revenue-bearing snapshot | **COMPLETE.** New locks are schema **v2** or they do not lock. Server Revenue close + GP/Margin freeze into `cvr_period_snapshots` plus plot rows in `cvr_period_snapshot_plots`. Migration `012` additive; applied on `buildlite_test` and local `buildlite_clone`. Historic v1 remains Revenue unavailable. Historic v2 uses snapshot only. Portfolio remains cost-only. Test Site 1 P03 lock/freeze UAT **PASSED**. |
| **BL-033A** | Prelims / semantic classification design | **ACCEPTED** with UNCLASSIFIED default and deferred adoption formula. Commercial Head remains tenant reporting hierarchy. Semantic Group is BuildLite engine taxonomy. |
| **BL-033B** | Cost-code semantic classification | **COMPLETE.** `cost_code_classifications` tenant mapping `(client_id, cost_code_key)` → `semantic_group` + `forecast_driver`. Unmapped = UNCLASSIFIED + STANDARD_CVR (no row). OTHER is explicit. No CVR formula change. No Prelims engine. Migration `013` applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 classification UAT **PASSED**: `5231` Cleaning → PRELIMS + STANDARD_CVR; CVR money did not move. `forecast_driver` is a default/suggested driver only; a future Prelims line will own its actual driver. |
| **BL-033C** | Development programme + calendar months | **COMPLETE.** Typed `development_programme` (GET seed from payload without write; PUT optimistic version). Inclusive calendar-month helpers (no proration). Test Site 1 programme UAT **PASSED**: one row `9ff45e90-8412-4e3e-a6d9-45a0d6abd177` v1, site start 2026-09-01, first completion NULL, final completion 2029-10-01, 31 plots, 38 months. Payload unchanged. P01–P03 / 5231 / snapshots unchanged. Migration `014` applied on `buildlite_test` and local `buildlite_clone`. |
| **BL-033C.1** | Explicit CVR reporting-month selection | **COMPLETE.** Create Next shows a YYYY-MM dialog before creating a new period. Prefill previous+1 when safe; otherwise require an explicit choice. No today default. No period-key / historic inference. Selected month persists on the new period only. Test Site 1 reporting-month UAT **PASSED**: P04 Draft `0f513191-cd25-4812-834f-37dcf66487e0` v1, `reporting_month` **2026-08**; P01/P02/P03 remain NULL. No schema change. No Prelims / TIME engine. |
| **BL-033D.1** | Development Prelims TIME / LUMP_SUM proposal | **COMPLETE.** Calculation-only proposal/assumption layer. Multiple lines per customer cost code. TIME and LUMP_SUM only. Add and Edit are separate (POST vs PUT). Does not change CVR money, snapshots, classification, or programme. No Review & Adopt. Migration `015` applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 Prelims UAT **PASSED**. |
| **BL-033D.x.1** | Company Prelims templates + BuildLite Standard | **COMPLETE.** Product-owned BuildLite Standard v1 (25 lines); tenant-owned copies; multiple named templates per client; at most one default. Migration `016` applied on `buildlite_test` and local `buildlite_clone`. Company-template UAT **PASSED**. No development instantiation. No silent Standard upgrades. No CVR adoption. |
| **BL-033D.x.2A.1** | Tenant Cost Code Master server foundation | **IMPLEMENTED AND BANKED.** Additive `017_cost_codes_tenant_master.sql` evolves existing `cost_codes`. `VITE_COST_CODE_SERVER_AUTHORITY` default OFF. Cutover/UAT is **BL-033D.x.2A.3 COMPLETE**. |
| **BL-033D.x.2A.2** | Admin Cost Codes server-authority UI | **IMPLEMENTED AND BANKED.** Flag-controlled Admin path. Default **OFF**. ON uses `/api/cost-codes` only (no localStorage fallback/dual-write). Commercial Structure catalog remains browser-local. Cutover/UAT is **BL-033D.x.2A.3 COMPLETE**. |
| **BL-033D.x.2A.3** | Cost Code Master cutover UAT | **COMPLETE.** Test Site 1 clone: `017` applied; 98 rows / 98 active / 0 collisions; 1110 and 2300 added from proven commercial use; historic strings untouched; flag-ON Admin and second-session UAT **PASSED**. Repo default remains OFF. Local `.env.local` may leave the flag ON. |
| **BL-033D.x.2** | Company Prelims template tailoring + cost-code mapping | **COMPLETE.** Mapping UAT **PASSED**. No migration 018. Uses existing 016 APIs. Many lines may map to one canonical code. Mapping persists `cost_code_key` only. PRELIMS classification warns but does not block. Custom `co.prelims.*` lines and non-destructive disable/re-enable proven. No money defaults. No development instantiation. No CVR adoption. Live Test Site 1 template is **26 lines / 2 mapped** to `5231`. |
| **BL-033D.x.3** | Development Prelims setup from company template | **COMPLETE.** Additive `018` provenance + read-only preview + transactional apply + commercial setup worksheet. Test Site 1 setup UAT **PASSED** on `buildlite_clone`. Four development Prelims rows. No CVR adoption. |
| **BL-033D.x.3R** | Flexible Prelims timing + setup UX | **COMPLETE.** Development-owned signed calendar-month offsets (`019`); FIXED_DATE setup overrides; development TIME↔LUMP_SUM driver override (template unchanged); searchable canonical Cost Code Master picker; compact two-tier setup worksheet. Human UAT **PASSED**. Deferred: basis-select text can clip slightly at some viewport widths. |
| **BL-033D.x.4A** | Prelims adoption compare engine | **COMPLETE.** Pure cost-code compare + fingerprint + `display_metadata.prelimsAdoption` contract. Fingerprint includes offsets. No UI. No CVR writes. |
| **BL-033D.x.4B** | Prelims Review against CVR (read-only) | **COMPLETE / BANKED.** GET-only preview UI. Proposed adjustment **replaces** current CVR adjustment. Unresolved Prelims excluded (not £0). Codes not on current CVR shown separately and **not** created. No Adopt/Apply. No CVR writes. Human UAT **PASSED**. |
| **BL-033D.x.4C** | Prelims Adopt into CVR | **x.4C.1 / x.4C.2 COMPLETE / BANKED** (server adopt + UI). Controlled Test Site 1 5231 adopt preserved as UAT evidence. |
| **BL-033D.x.5** | Prelims landing UX consolidation | **COMPLETE / BANKED.** Template/Manage primary; site-specific add secondary. |
| **BL-034A** | Selling Costs design / preflight | **COMPLETE (read-only).** Simple % × live Forecast Revenue; proposal-before-CVR; destination configurable (standard hint **5400**); incentives deferred. |
| **BL-034B** | Simple Selling Costs proposal | **COMPLETE / BANKED** at `b34ea60`. Migration `020` + GET/PUT `/selling-costs` + workspace tab. Default **2.00%** / saved assumption; £ derived from live Forecast Revenue; no CVR writes. Test Site 1 human UAT **PASS** (saved **1.75%** → **£182,780.64**). Destination **5400** classified **SELLING / STANDARD_CVR**. **HD-008 resolved:** BL-034C = Review (read-only); BL-034D = Adopt (write). Detailed is later, not 034D. UX follow-up only: optional live preview of unsaved % (not implemented). |
| **BL-034C** | Selling Costs Review against CVR | **COMPLETE / BANKED** at `e06a86c`. Read-only GET `/selling-costs/review`. Human UAT **PASS**. Forensic SELECT-only **PASS**. HD-002 / HD-008 remain **resolved**. |
| **BL-034D** | Selling Costs Adopt into Draft CVR | **COMPLETE / BANKED.** Human UAT **PASS** on Test Site 1 P04 / 5400. Server-authoritative `POST .../selling-costs/adoption`. HD-002 replacement adjustment only. Detailed Selling Costs remains unstarted. |
| **BL-037A** | Authoritative Draft CVR membership command | **COMPLETE / BANKED** at `f2b6e56`. `POST .../cost-code-members`. Empty overlay from active Master. Audit `cost_code_added`. |
| **BL-037B** | Budget Import + Manual Cost Code Master picker | **COMPLETE / BANKED** at `cb356df`. Server `POST .../budget-import` + Draft Master picker. Both consume 037A. Human UAT **PASS**. |
| **BL-037C** | Controlled missing-line CVR integration | **COMPLETE / BANKED** at `c5f4c73`. Prelims Draft **Add to CVR**; first QS overlay edit on fact-only auto-rows uses 037A. Mixed-case overlay identity corrected during UAT. Adopt remains a separate action. Selling Costs adoption **not started**. |
| **BL-038A** | CE-linked expected liability design preflight | **COMPLETE (docs/design).** HD-001 plus HD-038-1/2/3 settled. No product code. |
| **BL-038B** | CE expected-liability model / override / audit foundation | **BANKED.** Implementation PASS. Automated verification PASS. Human UAT PASS. Forensic PASS. Migration `021` on `buildlite_test` and local `buildlite_clone`. Compact CE treatment control. |
| **BL-038C** | CE Expected Liability in authoritative CVR Final Forecast | **BANKED at `b036bc9`. HUMAN UAT PASS; SELECT-only forensic PASS.** Final = System + CE Expected + Adjustment. Expected fact-only rows need no overlay. Snapshot schema/lifecycle unchanged. |

BL-030 is fully complete. **BL-031D** cut CVR/ledger runtime to Postgres when local flags are ON, and applies the live commercial formulas on the CVR. **BL-031E** freezes that position onto an immutable snapshot at Approve & Lock. **BL-031F** copies persisted QS period inputs into the next Draft period. Persistence sprints must not add unrelated product features (Doc 67 §28).

---

## Current persistence boundary

### Postgres / server authority

- Clients, brand profiles, jobs
- Cost codes, suppliers, purchase orders (`payload` JSONB)
- **Developments** (`004_developments.sql`)
- **Packages** + PO membership (`005_packages.sql`)
- **Commercial Events** + CE audit (`006_commercial_events.sql`) plus **BL-038B** additive expected-liability columns (`021_commercial_event_expected_liability.sql`). **BL-038C** consumes derived Expected in Final Forecast only.
- **Order matrices** (`007_package_order_matrices.sql`) — plot-stage structure, committed value, versioned PUT
- **V1 Payment Certificates** (`008_package_payment_certificates.sql`) — draft progress, commercial/recovery lines, submit/reject/approve, frozen snapshots
- **CVR periods + purchase ledger tables** (`009_cvr_and_purchase_ledger.sql`) — **BL-031A–D**. Runtime CVR/ledger use Postgres when `VITE_CVR_SERVER_AUTHORITY` / `VITE_LEDGER_SERVER_AUTHORITY` are ON.
- **CVR snapshots** (`010_cvr_period_snapshots.sql`) — **BL-031E COMPLETE**. Approve & Lock persists an immutable snapshot atomically. Locked periods render from that snapshot (or explicit historic-unavailable if none). Test Site 1 snapshot creation UAT **PASSED**. Historic freeze UAT **PASSED**. **BL-031F COMPLETE**: P02 monthly-cycle UAT **PASSED** (two independent locked snapshots on Test Site 1).
- **Development revenue settings** (`011_development_revenue_settings.sql`) — **BL-032A COMPLETE**. Typed strategy/settings row per development. Runtime uses Postgres only when `VITE_REVENUE_SERVER_AUTHORITY=true`. Default remains OFF. Migration `011` is applied on local `buildlite_clone` (additive; no backfill). Plot Master commercial fields stay on `developments.payload`.
- **Whole-CVR Revenue snapshot** (`012_cvr_period_snapshot_revenue.sql`) — **BL-032D COMPLETE**. Additive nullable Revenue/GP columns on `cvr_period_snapshots` plus `cvr_period_snapshot_plots`. Applied on `buildlite_test` and local `buildlite_clone`. New Approve & Lock writes schema **v2** or does not lock. Historic v1 rows stay NULL (no default £0, no backfill). Test Site 1 P03 is the first v2 snapshot.
- **Cost-code semantic classification** (`013_cost_code_classifications.sql`) — **BL-033B COMPLETE**. Tenant-level mapping only. Unmapped codes resolve as UNCLASSIFIED + STANDARD_CVR without inserting a row. Applied on `buildlite_test` and local `buildlite_clone`. Does not enter CVR close or snapshots. Test Site 1: `5231` is PRELIMS + STANDARD_CVR; **`5400` is SELLING + STANDARD_CVR** (BL-034B UAT prep). `forecast_driver` is a default/suggested driver only.
- **Development programme** (`014_development_programme.sql`) — **BL-033C COMPLETE**. Typed site start / first completion / final completion / plot count + version. GET seeds from `payload.startDate` / `targetCompletion` / `plotCount` without inserting until PUT. PUT is optimistic. Applied on `buildlite_test` and local `buildlite_clone`. Does not dual-write payload. Does not enter CVR close or snapshots. Test Site 1 has one programme row (version 1). **BL-033C.1 COMPLETE** (no migration): Create Next requires an explicit YYYY-MM; Test Site 1 P04 is Draft with `reporting_month` **2026-08**.
- **Development Prelims items** (`015_development_prelims_items.sql`) — **BL-033D.1 COMPLETE**. TIME / LUMP_SUM proposal lines beside the CVR. Applied on `buildlite_test` and local `buildlite_clone`. GET does not mutate programme, CVR, or classification. Calculated months/money are derived live. Not adopted into the CVR. **BL-033D.x.3 COMPLETE:** nullable template provenance via `018` on clone. Setup preview is a read-only commercial worksheet. Apply copies selected ready lines as independent development rows with provenance/idempotency. No live link back to the company template.
- **Company Prelims templates** (`016_client_prelims_templates.sql`) — **BL-033D.x.1 COMPLETE**. Tenant-owned headers + lines. BuildLite Standard is a product-owned application definition, not tenant rows. Applied on `buildlite_test` and local `buildlite_clone`. Company-template UAT **PASSED**. Does not write `development_prelims_items`. Does not enter CVR. **BL-033D.x.2 COMPLETE** (no schema change): company header/line tailoring, custom `co.prelims.*` lines, enable/disable, and canonical `cost_code_key` mapping against `/api/cost-codes`. Mapping UAT **PASSED**. Live Test Site 1 copy is **26 lines / 2 mapped** to canonical `5231`.
- **Tenant Cost Code Master columns** (`017_cost_codes_tenant_master.sql`) — **BL-033D.x.2A.3 COMPLETE.** Additive Admin-master fields on existing `cost_codes`. Unique `(client_id, lower(btrim(code)))`. Applied on `buildlite_test` by tests and on local `buildlite_clone` by the controlled cutover. Test Site 1: **98** rows / **98** active / **0** `lower(btrim(code))` collisions (97 canonical + `UAT-CC-001` evidence). **BL-033D.x.2A.2** wired Admin Cost Codes to this table when `VITE_COST_CODE_SERVER_AUTHORITY=true`. Repo default remains OFF. Local Test Site 1 UAT left the flag ON in ignored `.env.local`. Browser `buildlite_cost_codes_master_v1` remains 95-row leftover evidence and is not authoritative while the flag is ON.
- **Development Prelims template provenance** (`018_development_prelims_item_provenance.sql`) — **BL-033D.x.3 COMPLETE.** Nullable `source_template_id` / `source_template_version` / `source_template_line_id` / `source_template_key` on `development_prelims_items`. Partial unique `(development_id, source_template_id, source_template_key)` where provenance is present. No unique on `cost_code_key`. Applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 setup UAT **PASSED**. Existing D.1 manual rows stay NULL; fourth template-instantiated row has provenance.
- **Development Prelims TIME offsets** (`019_development_prelims_time_offsets.sql`) — **BL-033D.x.3R COMPLETE.** Additive `start_offset_months` / `end_offset_months` INTEGER NOT NULL DEFAULT 0 with CHECK −60…60 on `development_prelims_items` only. Existing rows remain commercially identical at `0/0`. Applied on `buildlite_test` and local `buildlite_clone` (controlled UAT prep). Company template schema unchanged.
- **Development Selling Costs settings** (`020_development_selling_costs_settings.sql`) — **BL-034B COMPLETE / BANKED.** Simple mode assumption `%` + optional destination key; calculated £ is never persisted as authority. Applied on `buildlite_test` by tests and on local `buildlite_clone` during controlled UAT. Does not write CVR. Recommended destination hint **5400** (not an engine hard-code). **5405** forbidden as Simple destination. Sales Incentive Revenue Treatment deferred. See `docs/PRODUCT_CONSTITUTION.md`.
- **CE expected-liability treatment** (`021_commercial_event_expected_liability.sql`) — **BL-038B BANKED.** Default Expected is derived. **BL-038C implemented:** close/read models expose aggregate Expected; no `cvr_cost_code_inputs` expected money or overlay membership is required.
- Local client uses `VITE_CE_SERVER_AUTHORITY`, `VITE_MATRIX_SERVER_AUTHORITY`, `VITE_CERTIFICATE_SERVER_AUTHORITY`, `VITE_CVR_SERVER_AUTHORITY`, `VITE_LEDGER_SERVER_AUTHORITY`, `VITE_REVENUE_SERVER_AUTHORITY`, and `VITE_COST_CODE_SERVER_AUTHORITY` for cutover (see `client/.env.example`). Repo defaults remain OFF. Local UAT uses `.env.local`. Do not commit `.env.local`.

### Browser / localStorage authority (not yet migrated)

- CVR periods / cost centres (`buildlite_cvr_v1`) and purchase ledger (`buildlite_purchase_ledgers_v1`) — backup/rollback evidence after BL-031D. Runtime uses Postgres when the CVR/ledger flags are ON (no localStorage fallback or dual-write).
- Also still local: revenue categories / administration master data, setup drafts, Commercial Assistant dispositions. Development revenue **strategy/settings** use Postgres when `VITE_REVENUE_SERVER_AUTHORITY=true` (no localStorage fallback). They remain localStorage (`buildlite_revenue_v1`) when the flag is OFF. Plot-level commercial fields remain on Plot Master / `developments.payload` (including BL-032B lifecycle dates). Dashboard Secured Revenue is status/`sellingPrice` derived and is **not** driven by `recognitionPolicy`. Internal `calculateRecognisedRevenue` remains Completed-only for compatibility. `recognitionPolicy=exchange` is not live CVR/accounting behaviour. Live Draft/Submitted CVR shows Revenue/GP (BL-032C COMPLETE). New locked snapshots are schema v2 whole-CVR (BL-032D COMPLETE). Locked v1 snapshots do not store Revenue.
- Cost-code **master records** use Postgres when `VITE_COST_CODE_SERVER_AUTHORITY=true` (**BL-033D.x.2A.3 COMPLETE** on Test Site 1 clone; no localStorage fallback/dual-write). They remain browser `buildlite_cost_codes_master_v1` while the flag is OFF (repo default). The leftover 95-row browser master was not rewritten by flag-ON UAT. Commercial Structure Head/Family/Reporting Group catalog remains browser-local — do not Save migrated Admin rows whose server `reporting_group` is absent from that local dropdown catalog. BL-033B classification metadata is **server-authoritative** (`cost_code_classifications`) and is not stored in the cost-code master.

`buildlite_order_matrices_v1` is backup/rollback evidence only after BL-029D. Runtime matrix reads/writes use Postgres when `VITE_MATRIX_SERVER_AUTHORITY=true`.

`buildlite_subcontract_packages_v1` certificate arrays are backup/rollback evidence only after BL-030C. Runtime certificate reads/writes use Postgres when `VITE_CERTIFICATE_SERVER_AUTHORITY=true`.

The legacy Postgres `payment_certificates` table is **not** the BuildLite V1 certificate engine (Doc 67 §21). Do not merge those models during persistence work.

---

## BL-029D local UAT (passed)

Authority ON locally via `client/.env.local` (`VITE_MATRIX_SERVER_AUTHORITY=true`). Test Site 1 / Wipe It Cleaners / PO S0012. Hawthorn Gardens was not imported.

| Check | Result |
|-------|--------|
| First import | Created one `package_order_matrices` row |
| Hard refresh | Matrix restored from the server |
| Payment Certificates route | Same server-backed matrix |
| Re-import | Same DB row; version incremented to 2 |
| Two-tab stale update | User-facing 409: “This order matrix was changed elsewhere. Refresh and retry.” |
| Matrix localStorage | `buildlite_order_matrices_v1` did not exist on `localhost:5173` after server-authority imports |
| API stopped + refresh | Visible error; no matrix localStorage fallback |
| API restored + refresh | Server matrix restored |
| Draft Cert 1 overlay | Plot 1 / Joists 50% survived full browser refresh; matrix stage value remained £750; certificate valuation remained £376 |

BL-029 boundary confirmed: server-authoritative matrix structure. Certificate progress is server-authoritative after BL-030C.

---

## BL-030C local UAT (passed)

Authority ON locally via `client/.env.local` (`VITE_CERTIFICATE_SERVER_AUTHORITY=true`, with CE and matrix flags also ON). Test Site 1 / Wipe It Cleaners / package `c71ac6fa-63f6-403e-992d-a25f8fe88752`. Hawthorn Gardens was not imported or touched. Certs 1–4 were locked against matrix version 3; the live matrix was later replaced under the freeze check below.

### Package position after Certs 1–4

| Item | Result |
|------|--------|
| Original order | £50,000 (S0012) |
| Approved positive CE | CE-0020 Variation +£250 |
| Current contract | £50,250 |
| Approved direct recovery | CE-0021 Contra Charge £100 |
| Gross certified | £2,250 |
| Gross remaining | £48,000 |
| Net / CVR certified | £2,150 (£2,250 gross less £100 recovery) |

### Certificate lifecycle

| Cert | Result |
|------|--------|
| **1** | Server-created draft. Plot 2 Joists 50% = £375; Plot 3 Roof 100% = £1,250; gross £1,625. Submit, reject (progress preserved), resubmit, approve/lock. Hard refresh preserved frozen snapshot. |
| **2** | Opening previous certified £1,625. Plot 2 Joists previous 50%; +25% this cert → 75% cumulative; Complete then certified **only the remaining 50%** (£375), not the full cell again. Cumulative gross £2,000. Submit / approve / hard refresh passed. |
| **3** | CE inclusion £250; matrix valuation £0; gross this certificate £250; certified to date £2,250; remaining £48,000. Hard refresh preserved the CE line. Submit / approve passed. |
| **4** | Recovery −£100 did **not** reduce gross works. Matrix £0; gross this certificate £0; certified gross to date £2,250; remaining £48,000; net payment −£100. Package recovery showed £100 recovered / £0 outstanding. Submit / approve / lock passed. |

### CVR hydration

Test Site 1 CVR loaded from server-backed certificate histories. Cost code 5231 Cleaning showed Certified **£2,150**. Wipe package drawer also showed £2,150. No false £0 loading state observed.

### Live defect fixed during BL-030C

Authority-on Stage Details Set % / Complete initially failed: the client API wrapper injected `createdBy`/`updatedBy` onto PATCH via `withActor`; the server correctly rejected those forbidden keys (400). Progress did not persist and the UI showed no error. Fix: PATCH/submit/reject/approve/delete send `actor` only; create may send `createdBy`; progress errors surface on the certificate page; Stage Details keeps the typed value until save succeeds; a real UI authority-on regression was added. After the fix, Set %, Complete, and hard-refresh persistence passed live.

### Historical-freeze UAT (PASSED)

Controlled replacement of the live Wipe It Cleaners matrix after Certs 1–4 were locked. Same matrix id `3ecc8395-17d4-4e05-99c4-947d1220dd69`: version **3 → 4**, committed still £50,000, 30 plots / 7 stages. Plot 2 / Joists **£750 → £999**. Stages reordered to Type, Roof, Joists, Low Levels, 1st fix, 2nd Fix, Finals. Plot 2 id stayed `plot-1-2`; Joists label unchanged. Hawthorn Gardens, Certs 1–4, CE-0020 / CE-0021, and authority flags were not altered.

Locked result: Cert 1 still v9 £1,625 / £1,625, snapshot matrix **v3**, Plot 2 / Joists historic **£750 / 50%**, Plot 3 / Roof historic **£1,250 / 100%**. Cert 2 still v6 £375 / £375, Joists historic **£750** (previous 50 / this 50 / cumulative 100). Cert 3 still CE £250 / gross £250. Cert 4 still recovery −£100 / gross £0 / net −£100. Live £999 does not appear in locked history. Package gross certified remained **£2,250**; CVR net certified remained **£2,150**.

Disposable draft **Cert 5** `8c040bd3-7faf-499d-8f1f-f43f1c5c1050` was created to prove future work uses the new matrix, then deleted from `buildlite_clone` via the V1 certificate API before BL-031. It is not business evidence. While it existed: live Plot 2 / Joists **£999**, previous progress **100%** via `plot-1-2` + `Joists`, this cert 0, remaining 0. Stage reorder did not move historic progress onto Roof. Wipe now has locked Certs 1–4 only.

Local freeze-test xlsx and other Test Site 1 spreadsheet copies are UAT artefacts — do not stage or commit them.

### Non-blocking UX observations (do not change in BL-030)

- Package summary top cards show Certified Gross / Remaining; recoveries are visible lower down. A future UX pass may add Recoveries / Net Certified headline cards.
- CVR “Outstanding Certified” currently displays the same £2,150 certified value and may need wording review.

---

## UAT / test data

See `docs/test-data/README.md`.

| Pack | Role |
|------|------|
| **Hawthorn Gardens** (`docs/test-data/Hawthorn Gardens UAT/`) | **Retained** clean fictional known-answer end-to-end UAT for a **different SME/client cost-code structure**. Permanent regression/UAT material. **Not imported.** Do **not** discard. Do **not** remap onto Test Site 1 (`5231` / `5400`). Technical artefacts may be stale; commercial intent remains valuable (client-owned chart; CCV ≠ pending ≠ FFC; pending visible; PO/matrix; cert/recovery; ledger ≠ certified; known-answer month-end; negative import tests; eventual multi-period). Recovery is later UAT, not the next code slice. |
| **Test Site 1** (`docs/test-data/Test Site 1/`) | **Legacy / current historical test evidence.** Keep. Do not treat as the new clean commercial test model. Used for BL-029D, BL-030C, BL-031C–F (including **BL-031E** snapshot/freeze UAT and **BL-031F** P02 monthly-cycle UAT), **BL-032C** P03 Draft UAT, and **BL-032D** P03 whole-CVR lock/freeze UAT. |

---

## ASUS development-machine checkpoint (BL-ASUS-001)

Verified on the new ASUS PC after migration from the previous Windows laptop:

- PostgreSQL 18.6 installed
- Local `buildlite_clone` restored from the previous machine (UAT/dev data — **do not run automated tests against it**)
- Isolated `buildlite_test` created and initialised
- Server automated tests: **93 tests, 0 failures** (isolated to `TEST_DATABASE_URL`)
- Local server ran on `localhost:3001`
- Vite client ran on `localhost:5173`

---

## Working commercial chain (implemented)

Development → Purchase Order → Subcontract Package → Commercial Events → Current Contract Value → Payment Certificate (matrix valuation, CE value inclusions, recovery deductions) → Certificate approval

Purchase Orders remain the foundation. Commercial Events record why a package value changed; they are not additional POs.

Login remains mock (`localStorage` identity). No production-grade authentication.

---

## Module snapshot (high level)

| Area | Status |
|------|--------|
| Purchase Orders | Working — Postgres JSON payload |
| Developments / Plot Master | Working — developments are server-backed |
| Packages / order matrices | Working — package identity and **order matrices are server-backed** after BL-029D |
| Commercial Events | Working — **server authority** after BL-028B.3 |
| V1 Payment Certificates | Working — **server authority** after BL-030C when `VITE_CERTIFICATE_SERVER_AUTHORITY=true`. Historical freeze vs later matrix replacement **PASSED**. |
| CVR / ledger / revenue | Working — **CVR/ledger server authority** after BL-031D when flags are ON. **Historic locked CVRs** render from immutable snapshots after BL-031E. **Create Next Period** copies persisted QS inputs after BL-031F. Live Draft/Submitted Revenue/GP after BL-032C. New locks freeze schema-v2 whole-CVR Revenue after BL-032D. |
| Administration / Setup Assistant | Working — largely localStorage master data |
| Commercial Assistant | Working foundation — local dispositions |
| User login / RBAC | Mock only |
| Payment notices / Pay Less | Not built |

---

## Non-blocking technical debt (recorded only — do not fix in persistence housekeeping)

| Item | Note |
|------|------|
| `GET /health` | `server/services/health.js` exists; route is not mounted in `app.js`. README historically documented it. |
| Missing `docs/uat/` export | CE import scripts default to `docs/uat/test-site-1-commercial-events-export.json`; that path does not exist. |
| `server/routes/supplierRoutes.js` | Unmounted orphan; file content is not a live Express router. |
| Stale historic documents | `docs/phase0/migration-run-log.md` is an empty template; Master Documentation index and Doc 49 predate BL-028. Preserve as historic. |
| Dual persistence | Matrices, V1 certificates, CVR periods and purchase ledger are shared when their server-authority flags are ON. Two browsers can still diverge if those flags are OFF, or on revenue / admin / assistant data that remains local. |
| API-outage matrix message | With the API stopped, matrix refresh shows a visible generic **Failed to fetch** state and does not fall back to localStorage. Intended fail-closed behaviour; wording is the raw fetch error rather than a matrix-specific sentence. Non-blocking. |
| Package summary cards | Top cards show Certified Gross / Remaining. Recoveries are visible lower down. Future UX may add Recoveries / Net Certified headline cards. Non-blocking. |
| CVR “Outstanding Certified” | Currently displays the same net certified figure (Wipe UAT: £2,150) and may need wording review. Non-blocking. |
| Mock authentication | Actor fields are not proof of identity (Doc 67 §26). Dedicated auth programme later; do not block persistence. |
| Root `package-lock.json` `name` | npm infers folder name because root `package.json` has no `name`. Reverted at BL-ASUS-001; a root `npm install` may rewrite it. Install from `client/` and `server/` to avoid churn. |

---

## BL-031A (server foundation)

Implemented: Postgres schema + server API for CVR periods, per-cost-code QS inputs (`manual_accrual` included), and purchase ledger import batches/transactions. Automated tests use `localhost:5432/buildlite_test` only.

**Not in BL-031A:** React/server cache, authority flags, localStorage cutover, clone migration, CVR snapshots, live calculation formula changes, accrual UI, revenue.

Agreed commercial rules (applied in **BL-031D**; historic snapshots delivered in **BL-031E**):

- Current commitment = approved PO net + approved value-changing Commercial Events (recovery-classified CEs excluded)
- CVR certified cost = frozen gross works + signed recovery (exclude retention and VAT; do not use `netValue`)
- Ledger actual for CVR = SUM(net)
- `manual_accrual` is a genuine QS input on current cost / CTC, distinct from outstanding certified
- Approve & Lock records workflow only in BL-031A; **BL-031E** now persists the immutable snapshot atomically. V1 will not reopen locked CVRs

## BL-031B (client cache / hydration / readiness)

Implemented: client API modules, camelCase mappers, per-development CVR/ledger caches, read facades, engine/UI readiness, and authority-ON tests. Vite test env forces `VITE_CVR_SERVER_AUTHORITY` and `VITE_LEDGER_SERVER_AUTHORITY` OFF. Live UI still reads `buildlite_cvr_v1` / `buildlite_purchase_ledgers_v1`. Mutation wrappers exist but are unwired.

**Not in BL-031B:** authority cutover, localStorage import, live API writes, formula changes, accrual UI, snapshots, BL-031C.

## BL-031C (server-write + migration preparation)

Implemented: unwired CVR/ledger mutation facades, cache patch helpers, deterministic localStorage→server mappers, and a developer-only preflight/execute migration tool (`window.buildliteCvrLedgerMigration` in Vite DEV). Live UI still reads/writes `buildlite_cvr_v1` / `buildlite_purchase_ledgers_v1`. Authority flags remain OFF. Live CVR formulas are unchanged (commitment = PO net; certified = certificate net; manualAccrual unused).

**Not done in BL-031C:** authority cutover, dual-write, snapshots, formula correction, Hawthorn Gardens.

### Live Test Site 1 migration (PASSED)

Executed from the real browser store against `buildlite_clone` for `dev-1785599776666-zck5pl`. Do not re-execute as new work; do not flip authority flags.

| Table | Count |
|-------|-------|
| `cvr_periods` | 1 |
| `cvr_cost_code_inputs` | 9 |
| `cvr_period_audit` | 2 (`created`, `inputs_upserted`) |
| `ledger_import_batches` | 0 |
| `ledger_transactions` | 0 |

P01 is `draft` (workflow version later advanced by BL-031D submit/reject UAT). Nine unique active inputs (`1110`, `2300`, `5105`, `5206`, `5212`, `5213`, `5215`, `5218`, `5231`). No local ledger existed at migration, so no batches were created then. Other developments (including `dev-1785843994416-19t8ha`) have 0 CVR periods.

## BL-031D (authority cutover + live formulas) — BANKED

Test Site 1 **authority-on UAT PASSED**. Server cache/API is the runtime store when flags are ON (no localStorage fallback, no dual-write). Repo `.env.example` defaults remain OFF. Local UAT used `client/.env.local`. Do not commit `.env.local`.

Live commercial facts / forecast overlays:

- **Committed** = approved subcontract PO net + approved/closed contract-value CEs. Recovery-relationship events (including CE-0021) excluded. No PO/CE double count. Unresolved CE/package data stays unavailable (not silent £0). Wipe 5231: **£50,250**. Development: **£2,364,873**.
- **Certified** = frozen gross works + signed recovery. Does **not** use certificate `netValue`, VAT, or retention. Wipe 5231: **£2,150**.
- **Actual** = SUM(ledger `net_amount`). VAT/gross are evidence only.
- **Current cost** = actual + **manualAccrual**. Accrual does not change committed, certified, or ledger actual.
- **System forecast** = commitment if > 0, else non-zero current budget, else actual > 0, else 0.
- **Final forecast** = system forecast + commercial adjustment (reason required when non-zero; adjustment history audited).
- **Cost to complete** = final forecast − current cost.
- **Outstanding certified** = max(0, certified − actual).
- **Variance** = current budget − final forecast.

UAT also covered worksheet Accrual / Current Cost columns, explicit **Save accrual** / **Save commercial adjustment** (no blur-write; dirty/clean button state), post-save commitment hydration (CE cache stays ready), summary KPIs, server-authority ledger import + supported reversal (offsetting row, no delete), and **Draft → Submit → Reject → Draft**. At the close of BL-031D, Approve & Lock had not been used. Snapshots were delivered in **BL-031E**.

### Test Site 1 clone evidence after UAT (do not delete)

| Check | Result |
|-------|--------|
| P01 | `draft`; submitted/approved fields null after Reject |
| Audit | `created`, `inputs_upserted`, `submitted`, `rejected` (`BL-031D UAT lifecycle test`) |
| P02 | **not created** |
| 5231 overlay | accrual **£100**, adjustment **+£500**, reason `BL-031D UAT test adjustment` |
| Ledger | 1 batch (`BL031D-UAT-001.csv`); 2 transactions (+£25 origin, −£25 reversal); net/VAT/gross **£0**; 5231 actual **£0** |
| Wipe certs 1–4 | locked 1625 / 375 / 250 / 0 (cert 4 net −£100) |
| CE-0020 / CE-0021 | approved +£250 / approved −£100 recovery |

## BL-031E (immutable CVR snapshots) — COMPLETE

**Snapshot creation UAT — PASSED. Historic freeze UAT — PASSED.**

Implemented:

| Slice | What it did |
|-------|-------------|
| **E.1 / E.2** | Migration `010_cvr_period_snapshots.sql`. Server close engine. Authoritative close candidate. Readiness/blocker model. BL-031D formula parity. Calculate-only until Approve & Lock. |
| **E.3** | Approve & Lock creates the immutable snapshot. Close candidate + snapshot INSERT + `submitted → locked` + audit occur atomically on one Postgres transaction / one transaction-scoped connection. Rollback on failure. One snapshot per period. |
| **E.4** | Locked periods render from the snapshot only. Draft/submitted periods remain live. Locked legacy period without a snapshot is historic-unavailable. No live PO/CE/certificate/ledger fallback for locked historic financials. |

Approve & Lock remains one-way. V1 does not reopen locked CVRs.

### Test Site 1 snapshot creation UAT (PASSED)

P01 Submit for Approval → Approve & Lock on `buildlite_clone` (`dev-1785599776666-zck5pl`).

| Check | Result |
|-------|--------|
| Period id | `a2d5f821-d43a-4fb0-8a77-44fac88bebfb` |
| P01 | **locked** version **5** |
| Snapshot id | `aa6839cc-eace-40dd-a011-6ca90afa7980` |
| Schema version | **1** |
| Headers / rows | **1** snapshot header; **9** snapshot rows |
| P02 | **not created** |

Frozen P01 development: committed **£2,364,873**; certified **£2,150**; actual **£0**; accrual **£100**; current cost **£100**; system forecast **£2,364,873**; adjustment **+£500**; final forecast **£2,365,373**; CTC **£2,365,273**; outstanding certified **£2,150**; variance **−£2,365,373**.

Frozen P01 5231: committed **£50,250**; certified **£2,150**; actual **£0**; accrual **£100**; current cost **£100**; system forecast **£50,250**; adjustment **+£500**; final forecast **£50,750**; CTC **£50,650**; outstanding certified **£2,150**; variance **−£50,750**.

Ledger, Wipe certs 1–4, CE-0020 / CE-0021, live Wipe matrix, and the P01 5231 overlay were not rewritten by the lock.

### Historic freeze UAT (PASSED)

After P01 was locked, approved live commercial event **CE-0022** (Variation, `BL-031E historic freeze UAT`, **+£10**, Wipe It Cleaners / 5231). Approved after the P01 snapshot was created.

Authoritative **current live** commitment moved:

| | At lock | After CE-0022 |
|--|---------|----------------|
| 5231 committed | £50,250 | **£50,260** |
| Development committed | £2,364,873 | **£2,364,883** |

The locked P01 snapshot **did not move**. Same snapshot id, created timestamp, 1 header and 9 rows. Frozen 5231 committed remained **£50,250**; frozen development committed remained **£2,364,873**.

This proves subsequent live commercial changes do not rewrite historic locked CVRs.

## BL-031F (next-period CVR carry-forward) — COMPLETE

**P02 monthly-cycle UAT — PASSED.** Functional fix banked at `007c0baa091c40399b9d98ce653018d7a7b392e9` (*BL-031F - Fix next-period CVR carry-forward*).

Create Next Period now sources **persisted QS period inputs**, not the locked period's empty `costCentres` list shape. Empty locked-period `costCentres` no longer suppress carry-forward.

| Behaviour | Result |
|-----------|--------|
| Source | Persisted `cvr_cost_code_inputs` on the locked period |
| Carried fields | Manual accrual, commercial adjustment, reason, notes |
| Adjustment history | Resets empty on the new Draft period |
| Live commercial facts | Remain derived from current PO/CE/certificate/ledger sources; not copied as historic money |
| Empty Draft recovery | Supported (Open Draft CVR / Create Next Period recovery PUT) |
| Create/copy failure | Fails visibly; does not report success with empty inputs |
| Navigation | Summary and Worksheet return to CVR Register after successful create/recovery |

### Recurring monthly CVR lifecycle (proven end-to-end)

locked P01 → continued commercial activity → Create Next Period → Draft P02 → carried QS opening state → current live commercial facts → P02-specific QS judgement → movement vs frozen P01 → Submit → Approve & Lock → independent immutable P02 snapshot.

P03 Draft UAT **PASSED** under BL-032C. P03 was later **locked** under BL-032D as the first schema-v2 whole-CVR snapshot. P04 was later created under **BL-033C.1** as Draft with explicit `reporting_month` **2026-08**.

### Test Site 1 P02 monthly-cycle UAT (PASSED)

`buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). Wipe It Cleaners / cost code **5231**. Clone snapshot totals after lock: **2** headers / **18** rows.

**P01** (unchanged by P02 close):

| Check | Result |
|-------|--------|
| Period | **locked** version **5** |
| Snapshot id | `aa6839cc-eace-40dd-a011-6ca90afa7980` |
| Snapshot rows | **9** |
| Frozen development committed | **£2,364,873** |
| Frozen development final forecast | **£2,365,373** |
| Frozen 5231 committed | **£50,250** |
| Frozen 5231 accrual | **£100** |
| Frozen 5231 adjustment | **+£500** |
| Frozen 5231 final forecast | **£50,750** |

**P02:**

| Check | Result |
|-------|--------|
| Period id | `82454b78-04e5-4f89-8289-406f2ce3e1fa` |
| P02 | **locked** version **3** (Draft v1 → Submitted v2 → Locked v3) |
| Snapshot id | `e8dea429-ff33-4218-81e6-5102bd110a7f` |
| Snapshot rows | **9** |
| Distinct from P01 | yes |

**P02 month activity:**

- **CE-0022** approved Variation **+£10** after P01 lock (`BL-031E historic freeze UAT`)
- **CE-0023** approved Variation **+£20** during P02 (`BL-031F P02 monthly-cycle UAT`)
- Live 5231 commitment reached **£50,280**
- Live development commitment reached **£2,364,903**

**P02 QS overlay** (period-owned inputs retained after lock): accrual **£120**; adjustment **+£520**; reason `BL-031F P02 monthly-cycle overlay`; adjustment history **one** P02 entry **£500 → £520**.

**P02 frozen 5231 snapshot:** committed **£50,280**; certified **£2,150**; actual **£0**; accrual **£120**; current cost **£120**; system forecast **£50,280**; adjustment **+£520**; final forecast **£50,800**; CTC **£50,680**; outstanding certified **£2,150**; variance **−£50,800**.

**P02 frozen development snapshot:** committed **£2,364,903**; certified **£2,150**; actual **£0**; accrual **£120**; current cost **£120**; system forecast **£2,364,903**; adjustment **+£520**; final forecast **£2,365,423**; CTC **£2,365,303**; outstanding certified **£2,150**; variance **−£2,365,423**.

**Movement vs frozen P01:** Forecast Cost **+£50**; CTC **+£30**.

P01 and P02 remain independent immutable historic snapshots. Locked P02 renders from its snapshot, not the live model. Wipe locked certs 1–4 and the ledger origin/reversal pair were not rewritten. **BL-032C later created P03 Draft** from this locked P02; P01/P02 snapshots and P02 QS overlay/history were not rewritten.

## BL-032A (development revenue settings) — COMPLETE

**Authority-on UAT — PASSED** on `buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). Implementation was banked at `f6a6a42d5e789e4363b27b114ce9a27f2447abe5` (*BL-032A - Persist revenue settings with server authority*).

### What BL-032A does

- Development Revenue **strategy/settings** can be Postgres-authoritative when `VITE_REVENUE_SERVER_AUTHORITY=true`
- Server persistence and optimistic versioning proven (GET does not INSERT; PUT creates on first write)
- No browser-only strategy authority when the flag is ON (no `buildlite_revenue_v1` fallback)
- Hard-refresh and second-session persistence proven

### What BL-032A does **not** do

Not yet implemented. Do **not** imply any of these are live:

- Exchange recognition (`recognitionPolicy=exchange` may be stored; it is **not** applied)
- Secured / exchanged Revenue lifecycle
- Revenue in CVR
- Gross Profit / Margin
- HA package revenue
- Discounts / physical incentives / customer extras
- Selling cost engine
- Prelims engine
- Overhead / finance / PBT
- Whole-CVR snapshot revenue fields

Recognised revenue remains **Completed-only**. Historic P01/P02 Revenue remains unavailable. Do not backfill snapshots with revenue or £0.

### Clone schema cutover

Migration `011_development_revenue_settings.sql` was applied to local `buildlite_clone`. Table `development_revenue_settings` exists. Additive only: no destructive effect and no P01/P02 snapshot backfill.

### Initial Test Site 1 state

- No local `buildlite_revenue_v1` payload
- Live browser helper: `listLocalDevelopmentIds() → []`; `preflight(Test Site 1) → NO_LOCAL`
- No localStorage migration was required or executed
- Initial server GET: `exists: false`, `version: 0`, `recognitionPolicy: completion`
- Defaults matched prior BL-019 behaviour (OM £350/ft², existing AH percentages, garage £0 / £12,500 / £22,500, empty house-type pricing / adjustments / recognitionSettings)

### Authority cutover

`VITE_REVENUE_SERVER_AUTHORITY=true` was set in ignored `client/.env.local` only. Repo `client/.env.example` default remains OFF. Do not commit `.env.local`.

RevenueWorkspace loaded from server authority. No localStorage fallback. Initial GET/load did **not** create a server row. Authority-on values matched the prior BL-019 defaults. Plot-level data still came from `developments.payload`.

### First write UAT

Open Market £/ft² **£350 → £351** through the normal Revenue UI. **Save Strategy → No** (settings only; no Auto-priced plot payload application).

First server row:

| Check | Result |
|-------|--------|
| id | `b2157b36-a243-414e-9169-2d192dad8301` |
| version | **1** |
| recognitionPolicy | **completion** |
| OM rate | **351** |
| Plot Master payload | unchanged |
| Plot 31 stored `forecastSellingPrice` | **£255,100** |
| Recognised revenue | **£0** (Completed-only) |

### Persistence proof

Hard refresh returned OM **351** from Postgres. A second browser session also showed **351**. `buildlite_revenue_v1` remained **null**. GET after read-only refresh stayed **version 1**.

### Restore

OM **£351 → £350** through the normal Revenue UI (**Save Strategy → No**). Same row advanced to **version 2**. Hard refresh returned the original baseline.

### Final Test Site 1 revenue settings (leave in place)

Exactly **one** `development_revenue_settings` row. Do **not** delete it; it is BL-032A authority-on UAT evidence.

| Check | Result |
|-------|--------|
| id | `b2157b36-a243-414e-9169-2d192dad8301` |
| version | **2** |
| recognition_policy | **completion** |
| OM rate | **350** |
| AH % | 58 / 72 / 70 / 65 / 70 / 100 |
| Garage premiums | 0 / 12500 / 22500 |
| house_type_pricing | `{}` |
| revenue_adjustments | `[]` |
| recognition_settings | `{}` |

Revenue baseline after restore: **31** plots, all **Available**; recognised revenue **£0**; forecast/GDV **£10,444,608**; Plot 31 stored `forecastSellingPrice` **£255,100** unchanged.

### Historic CVR protection (read-only confirmation)

| Check | Result |
|-------|--------|
| P01 | **locked** v5; snapshot `aa6839cc-eace-40dd-a011-6ca90afa7980` |
| P02 | **locked** v3; snapshot `e8dea429-ff33-4218-81e6-5102bd110a7f` |
| Snapshots | **2** headers / **18** rows; schema v1; unchanged |
| P03 | **absent at this UAT**; later created as Draft under BL-032C without changing these snapshots |
| Historic Revenue | still unavailable; not backfilled |

CE-0022 / CE-0023, Wipe locked certs 1–4, and the ledger origin/reversal pair were not rewritten.

### Deferred UI/UX observations (not this slice)

- Dashboard Average OM £/ft² can differ from the strategy rate because of plot premiums
- Hard refresh currently drops SPA navigation to New PO
- Revenue save distinguishes strategy save from applying values to Auto-priced plots (**Save Strategy → No** vs **Yes**)
- Broader CVR/navigation review remains deferred

Do not fix these here.

### Deferred UI/UX (not this slice)

CVR navigation is functionally working but not intuitive across CVR Register, Summary, Worksheet, Open Draft CVR, Continue to CVR, Back, and period navigation. Defer to the broader application UI/UX review. Do not redesign it here.

## BL-032B (private plot secured revenue lifecycle) — COMPLETE

Implementation was banked at `de1a9da549bc475261fc18e74cf5580b16c3716e` (*BL-032B - Add private plot secured revenue lifecycle*). Selling Price HTML `step` fix was banked at `3ad984adaab3f6b482ee614d92cb29749bd24180` (*BL-032B - Bank private revenue lifecycle UAT*). Same-price and differing-price Plot 31 human UATs **PASSED** on `buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). Plot 31 was restored to its Available baseline after both proofs.

### Proven commercial rules

| Status | Forecast Revenue | Secured Revenue |
|--------|------------------|-----------------|
| Available | derived forecast | £0 |
| Reserved | derived forecast | £0 |
| Exchanged | contractual `sellingPrice` | contractual `sellingPrice` |
| Completed | same contractual `sellingPrice` | unchanged from Exchange |
| Cancelled | £0 (excluded) | £0 (excluded) |

Development: Forecast Revenue = sum of status-aware plot Forecast; Secured Revenue = sum of Exchanged + Completed contractual values; Remaining Forecast = Forecast − Secured. `plotsSold` = Exchanged + Completed. Exchange at a different price legitimately **moves** development Forecast (substitution, not addition).

### Selling Price UAT defect (pre-existing; fixed during BL-032B UAT)

Native HTML `type="number"` Selling Price used `step="1000"`. The browser rejected **£255,100** (“nearest valid values are 255000 and 256000”). This was a pre-existing UI defect, not a BL-032B calculation defect. Corrected to `step="0.01"` in `3ad984adaab3f6b482ee614d92cb29749bd24180` so contractual selling prices accept GBP pence. App `validatePlot` already accepted 255100; the form never submitted.

### Same-price Plot 31 UAT (PASSED)

Save Strategy → **No**. Contractual exchange **£255,100** equalled stored forecast.

| Step | Result |
|------|--------|
| Available | Forecast £255,100; Secured £0 |
| Reserved | Forecast-only; stray/absent sellingPrice did not secure |
| Exchanged at £255,100 | Secured **£255,100**; development Forecast **unchanged**; Remaining reduced by £255,100; Plots Sold **1**; exchange date persisted |
| Completed at £255,100 | Secured **unchanged** £255,100; not a second money event |
| Hard refresh / second session | lifecycle state survived |
| Restore | Plot 31 returned to Available sales baseline |

### Differing-price Plot 31 UAT (PASSED)

Save Strategy → **No**. Baseline Plot 31 forecast **£255,100**. Contractual exchange **£250,000**.

| Position | Forecast | Secured | Remaining | Plots Sold |
|----------|----------|---------|-----------|------------|
| Before | £10,444,608 | £0 | £10,444,608 | 0 |
| Exchanged at £250,000 | **£10,439,508** | **£250,000** | **£10,189,508** | **1** |
| Completed at £250,000 | £10,439,508 | £250,000 | £10,189,508 | 1 |
| Restored | £10,444,608 | £0 | £10,444,608 | 0 |

Forecast movement **−£5,100**. Plot 31 Forecast/Secured became **£250,000**; Remaining **£0**. This proves BuildLite **substitutes** contractual exchange value for the prior forecast. It does not retain £255,100 and add £250,000. Completion at the same £250,000 did not double-count.

### Lifecycle dates

`reservedAt` / `exchangedAt` / `completedAt` are lightweight Plot Master payload fields (no sales table, CRM, or purchaser workflow). Dates persisted during UAT and were cleared when Plot 31 was restored.

### Final Test Site 1 Plot 31 baseline (leave in place)

| Check | Result |
|-------|--------|
| revenueStatus | **Available** |
| forecastSellingPrice | **£255,100** |
| sellingPrice | **£0** |
| reservedAt / exchangedAt / completedAt | **cleared** |
| All 31 plots | **Available** |

Revenue settings evidence row unchanged: `b2157b36-a243-414e-9169-2d192dad8301`, version **2**, OM **350**, `recognition_policy` **completion**. Do **not** delete it. Secured Revenue is derived from plot lifecycle/status and `sellingPrice`, not from `recognitionPolicy`.

### Historic CVR protection (read-only confirmation)

| Check | Result |
|-------|--------|
| P01 | **locked** v5; snapshot `aa6839cc-eace-40dd-a011-6ca90afa7980` |
| P02 | **locked** v3; snapshot `e8dea429-ff33-4218-81e6-5102bd110a7f` |
| Snapshots | **2** headers / **18** rows; schema v1; unchanged |
| P03 | **absent at this UAT**; later created as Draft under BL-032C without changing these snapshots |
| Historic Revenue | unavailable; not backfilled |
| Revenue in CVR | **not wired in this slice**; snapshots remain cost-only |

CE-0022 / CE-0023, Wipe locked certs 1–4, and the ledger origin/reversal pair were not rewritten.

### What BL-032B does **not** do

Not provided. Do **not** imply any of these are live:

- Revenue in the CVR
- Gross Profit / Gross Margin
- Revenue in immutable CVR snapshots
- HA / package revenue
- Cash discounts / physical incentive treatment / customer extras
- Reservation price
- Selling cost forecast engine
- Prelims engine
- Company overhead
- Finance / PBT
- Cash flow / ROCE
- `recognitionPolicy=exchange` as live CVR/accounting behaviour (stored only; Secured is status/`sellingPrice` derived)
- P03 (created later as Draft under BL-032C; not part of this slice)

## BL-032C (live CVR Revenue + Gross Profit) — COMPLETE

Implementation was banked at `9cbf2e6bad92946e8087fe6bad0c4b1fce590d3d` (*BL-032C - Add live CVR revenue and gross profit*). Test Site 1 P03 Draft UAT **PASSED** on `buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`).

### What BL-032C does

Live Draft/Submitted CVR Summary composes the existing Revenue engine with the existing CVR cost engine. It does **not** add Revenue formulas to `cvrEngine.js`.

- Forecast Revenue, Secured Revenue, Remaining Forecast
- Forecast Cost (existing CVR `finalForecast`)
- Gross Profit = Forecast Revenue − Forecast Cost
- Gross Margin = Gross Profit / Forecast Revenue, displayed to 1 decimal place
- Plots Sold
- Revenue false-zero protection; cost remains available if Revenue is unavailable
- Submit is not blocked by unavailable Revenue
- Historic schema-v1 P01/P02 show Revenue/GP/Margin unavailable; no live Revenue fallback; no £0 substitution
- Revenue/GP/Margin movement against a v1 previous period is unavailable; existing cost movement continues
- Snapshot schema remains **v1**; close-engine source keys remain cost-only; Portfolio remains cost-only

### Test Site 1 P03 Draft UAT (PASSED)

Create Next Period from locked P02 created **P03 Draft v1** (`804e7777-4249-41a4-9698-9431c8942ebc`). At that UAT P04 did not exist. P03 has **no snapshot** in this Draft record. Live Revenue/GP values are Draft compose only and are **not** stored in a CVR snapshot.

**Carry-forward:** exactly **9** active QS rows copied from locked P02. Cost code **5231**: accrual **£120**; adjustment **+£520**; reason `BL-031F P02 monthly-cycle overlay`; notes empty; adjustment history **reset to empty**. P02 5231 overlay and its **£500 → £520** history entry were not altered.

**Live P03 development cost:** committed **£2,364,903**; certified **£2,150**; actual **£0**; accrual **£120**; commercial adjustment **+£520**; system forecast **£2,364,903**; Forecast Cost / final forecast **£2,365,423**; CTC **£2,365,303**; Forecast Variance **−£2,365,423**; outstanding certified **£2,150**.

**Live P03 5231:** committed **£50,280**; certified **£2,150**; actual **£0**; accrual **£120**; adjustment **+£520**; system forecast **£50,280**; final forecast **£50,800**; CTC **£50,680**.

**Live P03 Revenue / GP:** Forecast Revenue **£10,444,608**; Secured Revenue **£0**; Remaining Forecast **£10,444,608**; Plots Sold **0**; Forecast Cost **£2,365,423**; Gross Profit **£8,079,185**; Gross Margin **77.4%**.

**Movement vs P02:** Revenue / Secured / Remaining / Gross Profit / Gross Margin movement **unavailable** (P02 is schema-v1 cost-only; missing historic Revenue is not treated as £0). Live P03 cost equals frozen P02 cost, so zero cost movement is not shown.

**Historic protection:** P01 locked v5 snapshot `aa6839cc-eace-40dd-a011-6ca90afa7980` (9 rows) and P02 locked v3 snapshot `e8dea429-ff33-4218-81e6-5102bd110a7f` (9 rows) remain schema **v1**. Clone snapshot totals still **2** headers / **18** rows. P01/P02 continue to show Revenue **—**, Gross Profit **—**, Gross Margin **—**, and “Revenue was not captured in this historic CVR.” No live Revenue fallback.

Revenue settings evidence row unchanged: `b2157b36-a243-414e-9169-2d192dad8301`, version **2**, OM **350**, `recognition_policy` **completion**. Plot Master remains the restored BL-032B baseline: **31** plots, all **Available**; Plot 31 forecast **£255,100**, sellingPrice **£0**, lifecycle dates empty.

## BL-032D (whole-CVR Revenue-bearing snapshot) — COMPLETE

Implementation was banked at `50c09ab26debd4ae1250d6c3350b0df523a5b439` (*BL-032D - Add revenue-bearing CVR snapshots*). Migration `012_cvr_period_snapshot_revenue.sql` was applied to local `buildlite_clone`. Test Site 1 P03 whole-CVR lock/freeze UAT **PASSED**.

### What BL-032D does

New Approve & Lock persists schema **v2** whole-CVR snapshots: existing cost totals/rows plus Forecast/Secured/Remaining Revenue, Plots Sold/Remaining, Gross Profit, Gross Margin (NULL when Forecast Revenue is effectively zero), frozen `revenue_assumptions` JSON, settings id/version evidence, and plot Revenue rows in `cvr_period_snapshot_plots`. Server-derived only. Submit remains allowed if Revenue is unavailable; Approve & Lock fails closed until cost + Revenue are complete. Invalid Exchanged/Completed `sellingPrice <= 0` blocks lock and lists plot numbers. Historic v1 stays NULL/unavailable. Historic v2 reads snapshot only. Portfolio remains cost-only.

### Test Site 1 P03 whole-CVR lock/freeze UAT (PASSED)

`buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). P03 `804e7777-4249-41a4-9698-9431c8942ebc` **locked** v3. First schema-v2 snapshot: `0ad18cb8-0b1a-469a-8fa0-10216728150a`.

| Check | Result |
|-------|--------|
| Lifecycle | Draft v1 (created 2026-08-20) → submitted 2026-08-21T07:30:10.192Z → locked/approved 2026-08-21T07:30:29.768Z |
| Audit | `created`, `inputs_upserted`, `submitted`, `approved`, `locked` |
| Snapshot | **1** header, schema **v2**, 9 cost rows, **31** Revenue plot rows |
| Forecast Revenue | **£10,444,608** |
| Secured / Remaining | **£0** / **£10,444,608** |
| Plots Sold / Remaining | **0** / **31** |
| Forecast Cost (`finalForecast`) | **£2,365,423** |
| Gross Profit | **£8,079,185** (= Forecast Revenue − finalForecast) |
| Gross Margin | **77.3527%** stored (GP / Forecast Revenue × 100) |
| Frozen 5231 | committed **£50,280**; certified **£2,150**; actual **£0**; accrual **£120**; current cost **£120**; adjustment **+£520**; final forecast **£50,800**; CTC **£50,680** |
| Frozen Plot 31 | Available; forecast **£255,100**; secured **£0**; remaining **£255,100**; sellingPrice NULL; NIA 686 ft²; premium **£15,000**; source House Type; dates empty |
| Assumptions | settings `b2157b36-a243-414e-9169-2d192dad8301` version **2**; OM **£350/ft²**; `completion`; AH 58/72/70/65/70/100; garage 0/12500/22500; empty house-type pricing / adjustments / recognitionSettings |
| QS inputs | **9** P03 overlays still present; 5231 unchanged; lock did not rewrite them |

**Historic freeze:** human UI moved live Plot 31 after lock then restored status/dates/forecast. Plot Master `updated_at` **2026-08-21T07:35:07.993Z** is after lock. The temporary Exchanged/Reserved state is **not** retained in Postgres after restore. Locked P03 snapshot did not move. Live Revenue after restore is again Forecast **£10,444,608** / Secured **£0** / Remaining **£10,444,608** / Plots Sold **0**. Live Plot 31 is Available / forecast **£255,100** / dates empty. Live `sellingPrice` was left at **£255,100** (other 30 plots remain £0). Available KPIs ignore that leftover contractual price; frozen P03 Plot 31 sellingPrice remains NULL.

**Historic protection:** P01 locked v5 snapshot `aa6839cc-eace-40dd-a011-6ca90afa7980` and P02 locked v3 snapshot `e8dea429-ff33-4218-81e6-5102bd110a7f` remain schema **v1** with all Revenue/GP fields **NULL** and **0** plot rows. Clone totals at P03 lock: **3** headers / **27** cost rows / **31** Revenue plot rows. CE 23 / certs 4 locked / ledger 1 batch + 2 txns / POs 10 / packages 10 unchanged. Settings row still version **2**. P04 was later created under **BL-033C.1** as Draft.

### What BL-032D does **not** do

Not provided. Do **not** imply any of these are live:

- HA / package Revenue
- extras / incentives / discounts
- selling costs / prelims / overhead / finance / PBT
- plot cost allocation / profitability
- P04 / Create Next Period from P03
- `recognitionPolicy=exchange` as live CVR/accounting behaviour
- CVR navigation redesign

## BL-033A / BL-033B (semantic classification) — COMPLETE

BL-033A design is **ACCEPTED**. Client cost codes remain the commercial/accounting identity. Commercial Head / Family / Reporting Group remain the tenant reporting hierarchy and are **not** the engine taxonomy.

Proven architectural rule:

Client cost-code identity  
+  
BuildLite semantic classification  
+  
forecast-driver metadata  

are separate concerns. **PRELIMS does not automatically mean TIME.** `STANDARD_CVR` remains valid for a PRELIMS-classified cost code. TIME remains metadata only until a later forecasting-engine slice.

Stable semantic groups: `UNCLASSIFIED` / `LAND` / `FEES` / `INFRASTRUCTURE` / `BUILD` / `PRELIMS` / `SELLING` / `OTHER`.

Forecast-driver metadata (no calculations in this slice): `STANDARD_CVR` / `TIME` / `LUMP_SUM` / `QUANTITY` / `MILESTONE` / `PERCENTAGE` / `MANUAL`.

Unmapped = `UNCLASSIFIED` + `STANDARD_CVR`. `OTHER` is explicit only. GET/default creates no row.

Adoption architecture is **deferred**. Do **not** treat `finalForecast = max(systemForecast, adoptedEngineFinal) + qsAdjustment` as an invariant. Conceptual future stack only: System Forecast → Engine Recommended Forecast → Adopted Forecast → QS Adjustment → Final Forecast.

BL-033B adds tenant-level `cost_code_classifications` only. No development-specific driver overrides, rates, dates, quantities, or programme fields. No Prelims forecast engine. No CVR formula change. No snapshot schema change.

### Test Site 1 classification UAT (PASSED)

`buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). One tenant classification row:

| Field | Value |
|-------|-------|
| id | `131acfb1-d2e9-4d53-86b9-df5f4f8306b6` |
| cost_code_key | `5231` |
| semantic_group | **PRELIMS** |
| forecast_driver | **STANDARD_CVR** |
| version | 1 |
| created_at / updated_at | 2026-08-21T09:26:22.157Z |
| actor | Commercial Manager |

No duplicate/case-variant `5231` row. Tenant classification count **1**.

Classification persisted server-side after refresh. Frozen P03 snapshot `0ad18cb8-0b1a-469a-8fa0-10216728150a` created_at remains **2026-08-21T07:30:29.768Z** (before the classification write). Snapshot money did not move:

| Check | Result |
|-------|--------|
| Forecast Revenue | **£10,444,608** |
| Forecast Cost (`finalForecast`) | **£2,365,423** |
| Gross Profit | **£8,079,185** |
| Frozen 5231 committed / certified / actual | **£50,280** / **£2,150** / **£0** |
| Frozen 5231 accrual / adjustment | **£120** / **+£520** |
| Frozen 5231 final forecast / CTC | **£50,800** / **£50,680** |
| P01 / P02 / P03 | locked v5 / v3 / v3; snapshots unchanged |
| Snapshot totals | **3** headers / **27** cost rows / **31** plot rows |
| P04 | absent |

`5231` continues through existing STANDARD_CVR calculation. PRELIMS + STANDARD_CVR is classification metadata only.

### What BL-033B does **not** do

- Prelims forecast engine / TIME calculations
- programme assumptions / monthly profiles
- Review & Adopt
- Selling Costs
- automatic classification from Commercial Head labels
- P04 / P01–P03 mutation
- switching 5231 to TIME

## BL-033C (development programme) — COMPLETE

BL-033C adds a typed server-authoritative `development_programme` row per development. GET seeds `siteStart` / `finalCompletion` / `totalPlots` from `developments.payload` (`startDate`, `targetCompletion`, `plotCount`) **without inserting**. `firstCompletion` is never seeded. PUT uses optimistic `version` (0 creates v1; stale = 409). Programme PUT does not dual-write payload.

Inclusive calendar months, no proration. Month 1 is the calendar month containing `siteStart`.

Future TIME bases accepted: SITE_START / FIRST_COMPLETION / FINAL_COMPLETION / FIXED_DATE. A FIRST_COMPLETION line remains unresolved if `firstCompletion` is absent. LUMP_SUM remaining-assumption rule is implemented in BL-033D.1. The Prelims forecast engine is calculation-only and is not adopted into the CVR.

`cvr_periods.reporting_month` is calendar meaning beside the period key, not a replacement for `P01`/`P02`/`P03`. Historic Test Site 1 P01/P02/P03 remain NULL and must stay so (no backfill, no today, no historic inference). New periods persist `reportingMonth` when supplied. Create Next copies previous reporting month + 1 calendar month when that previous month exists. When previous is NULL, the new period stays NULL unless the caller supplies a month.

**BL-033D.1 COMPLETE.** TIME / LUMP_SUM proposal calculations exist beside the CVR. BL-033C.1 UAT **PASSED**. Create Next requires an explicit `YYYY-MM` reporting month (prefill previous+1 when safe).

### Test Site 1 programme UAT (PASSED)

`buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). Migration `014` applied. One typed programme row:

| Field | Value |
|-------|-------|
| id | `9ff45e90-8412-4e3e-a6d9-45a0d6abd177` |
| client_id | `7e23d356-63b6-4bea-b4eb-065c9977ac03` |
| siteStart | **2026-09-01** |
| firstCompletion | **NULL** |
| finalCompletion | **2029-10-01** |
| totalPlots | **31** |
| durationMonths | **38** |
| version | **1** |
| actor | Commercial Manager |
| created_at / updated_at | 2026-08-21T10:51:28.752Z |

Payload still `startDate=2026-09-01` / `targetCompletion=2029-10-01` / `plotCount=31` (no dual-write). P01/P02/P03 and 5231 unchanged. P04 absent. Snapshot totals remain 3 headers / 27 cost rows / 31 plot rows. P03 money unchanged (Forecast Revenue £10,444,608; Forecast Cost £2,365,423; GP £8,079,185).

### What BL-033C does **not** do

- `development_prelims_items`
- TIME / LUMP_SUM / QUANTITY / MILESTONE / PERCENTAGE / MANUAL calculations
- monthly financial profiles / Prelims workspace / Review & Adopt
- CVR formula or snapshot schema changes
- Selling Costs / cash flow
- P04 / reporting-month picker (**BL-033C.1**) — **COMPLETE**; P04 Draft exists with `reporting_month` **2026-08**
- switching 5231 to TIME

## BL-033C.1 (explicit CVR reporting-month selection) — COMPLETE

`reportingMonth` is explicit calendar meaning beside the period key (`P01` / `P02` / `P03` / `P04`). It is not inferred from today's date, from the period key, or from programme dates. BL-033D.1 TIME uses the open CVR `reportingMonth` as `forecastAsAt`. No today fallback.

Create Next Period always shows a small reporting-month dialog before creating a **new** period:

- If the latest period has a valid `reportingMonth`, the picker is prefilled with previous + 1 calendar month (December rolls to January). The user may change it.
- If no safe suggestion exists (previous `reportingMonth` NULL), the picker is empty. No today default. No period-key inference. The user must explicitly choose YYYY-MM. Blank Create is disabled.
- Cancel creates nothing.
- Create `{nextPeriodKey}` persists the selected month on the **new** period only. Historic periods are not backfilled.

Empty-draft recovery / Open Draft still opens the existing draft without inventing a month and without creating a duplicate period. Historic P01/P02/P03 remain NULL unless a separate explicit historic-correction feature is ever designed. API create may still omit `reportingMonth` for fixtures/tests; the standard Create Next UX cannot.

No schema change. No Prelims engine in that slice. TIME / LUMP_SUM calculations arrived later in BL-033D.1.

### Test Site 1 reporting-month UAT (PASSED)

`buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`). P04 is the first Test Site 1 CVR with explicit reporting-month semantics. The agreed commercial month was **user-selected** August 2026 (`2026-08`), not derived from today / P03 / P04 / programme.

Cancel proof: first dialog opened empty; Create P04 disabled while blank; Cancel left P04 absent.

Create: second dialog also empty; user selected **2026-08**; one Create P04 click.

| Field | Value |
|-------|-------|
| id | `0f513191-cd25-4812-834f-37dcf66487e0` |
| period_key | **P04** |
| status | **draft** |
| version | **1** |
| reporting_month | **2026-08** |
| submitted_at / approved_at | **NULL** |
| snapshot | **none** |
| QS rows | **9** active |

Reporting months: P01 NULL, P02 NULL, P03 NULL, P04 **2026-08**. No historic backfill.

P04 5231 carry-forward: accrual **£120**; adjustment **+£520**; reason `BL-031F P02 monthly-cycle overlay`; notes empty; adjustment history reset. P03 5231 `updated_at` remained `2026-08-20T17:37:49.233Z`. Classification still PRELIMS + STANDARD_CVR v1 (`131acfb1-d2e9-4d53-86b9-df5f4f8306b6`).

Live P04 Draft (existing Cost/Revenue engines; no TIME calculation): Forecast Revenue **£10,444,608**; Forecast Cost **£2,365,423**; Gross Profit **£8,079,185**; Gross Margin **77.4%**; Cost To Complete **£2,365,303**; Forecast Variance **−£2,365,423**; Secured **£0**; Remaining Forecast **£10,444,608**.

Programme unchanged: `9ff45e90-8412-4e3e-a6d9-45a0d6abd177` v1; site start 2026-09-01; first completion NULL; final 2029-10-01; 31 plots; 38 months. Snapshot totals remain **3** headers / **27** cost rows / **31** plot rows. P03 snapshot `0ad18cb8-0b1a-469a-8fa0-10216728150a` schema v2 unchanged. **P05 absent.**

If a later locked/current period has `reporting_month` **2026-08**, the next suggested month is **2026-09** (previous + 1 calendar month). Do not create P05 merely to prove this.

Deferred UX (not fixed in this bank): Create Next can require scrolling after first interaction; `reporting_month` is persisted but not shown on the P04 Summary header.

## BL-033D.1 (Development Prelims TIME / LUMP_SUM proposal) — COMPLETE

Calculation-only forecast proposal / assumption layer beside the existing CVR. It does **not** write `systemForecast`, `finalForecast`, QS `commercialAdjustment`, close-engine formulas, snapshots, or P04 money. There is **no Review & Adopt** and **no CVR adoption**.

Grain: multiple `development_prelims_items` per customer `cost_code_key`. Each line owns TIME or LUMP_SUM. STANDARD_CVR is not persisted as a Prelims line. Add always POSTs a new row; Edit is entered only from an existing line and PUTs that id.

TIME uses inclusive calendar months, independent start/end bases (`SITE_START` / `FIRST_COMPLETION` / `FINAL_COMPLETION` / `FIXED_DATE`), and `forecastAsAt =` open CVR `reportingMonth`. Never today. Missing FIRST_COMPLETION or reporting month is unresolved, not a genuine £0.

LUMP_SUM amount + status. Spend does not rewrite the assumption. ACTIVE participates; COMPLETE keeps the original assumption with remaining exposure £0 and excludes it from the active proposal; CANCELLED is excluded without deleting the assumption; reactivating restores either.

Migration `015_development_prelims_items.sql` is applied on `buildlite_test` and local `buildlite_clone`. No unique constraint on `cost_code_key`. Migration `016` is a later company-template slice and is **not** applied to clone.

### Test Site 1 Prelims UAT — PASSED

`buildlite_clone` / Test Site 1 (`dev-1785599776666-zck5pl`), cost code **5231**. Three rows after human UAT (including COMPLETE / CANCELLED / reactivate proofs on the LUMP_SUM line):

| id | name | driver | status | version | assumption |
|----|------|--------|--------|---------|------------|
| `3e9402bf-3093-4228-be69-0d163e5b5bda` | BL-033D.1 LUMP SUM UAT | LUMP_SUM | active | 6 | £20,000 |
| `da5b67be-8432-454e-b6a5-37e163078f1c` | BL-033D.1 TIME UAT | TIME | active | 1 | SITE_START → FINAL_COMPLETION, £1,000/month, 38 months / £38,000 |
| `da6668b7-329c-4cab-a0aa-1233184d79cb` | BL-033D.1 UNRESOLVED UAT | TIME | active | 1 | FIRST_COMPLETION → FINAL_COMPLETION; unresolved `MISSING_FIRST_COMPLETION` |

Resolved active proposal **£58,000**. Unresolved lines present (the FIRST_COMPLETION line is excluded from the resolved total; firstCompletion remains NULL). Add vs Edit: creating a second line POSTs a new id; explicit Edit updates only the selected line.

Programme unchanged: `9ff45e90-8412-4e3e-a6d9-45a0d6abd177` v1; site start 2026-09-01; first completion NULL; final 2029-10-01; 31 plots; 38 months. 5231 classification still PRELIMS + STANDARD_CVR v1 (`131acfb1-d2e9-4d53-86b9-df5f4f8306b6`). P04 remains Draft v1 `reporting_month` **2026-08**, no snapshot. P05 absent. Standard CVR money unchanged: 5231 committed **£50,280** / accrual **£120** / adjustment **+£520** / systemForecast **£50,280** / finalForecast **£50,800**; development Forecast Cost **£2,365,423** / Revenue **£10,444,608** / GP **£8,079,185**. P01/P02/P03 snapshots unchanged (**3** headers / **27** cost rows / **31** plot rows).

Company-level reusable Prelims templates are **BL-033D.x.1 COMPLETE**. They do not copy into `development_prelims_items` yet.

## BL-033D.x.1 (Company Prelims templates + BuildLite Standard) — COMPLETE

Company-template UAT **PASSED** on `buildlite_clone`. Product-owned **BuildLite Standard Prelims Template v1** (`BUILDLITE_STANDARD_PRELIMS_TEMPLATE` in `server/services/buildliteStandardPrelimsTemplate.js`) remains an application definition, not tenant DB rows. 25 commercially reviewed guidance lines, stable `bl.prelims.v1.*` keys, no customer cost codes, no £ rates, no development dates. Tenant APIs cannot mutate the Standard. Future Standard v2 must not mutate company templates copied from v1.

**Commercial principle:** BuildLite template lines represent forecast assumptions/behaviours, not a prescribed client cost-code structure. Multiple template lines may map to the same client cost code. Example: `5231` Cleaning could later hold Ongoing Site Cleaning (TIME) and Final Clean (LUMP_SUM) as separate assumptions.

### Company-template UAT — PASSED

One company-owned copy, client `7e23d356-63b6-4bea-b4eb-065c9977ac03`:

| Field | Value |
|-------|--------|
| id | `57d780fc-dac3-48ac-bbd0-03cf99bb8646` |
| name | BuildLite Standard Prelims |
| origin | `buildlite_standard` |
| source_standard_version | 1 |
| is_default | true |
| header version | 1 |
| lines | 25, unique `template_key`s, all enabled |
| cost_code_key | all NULL (unmapped) |
| monthly_rate / lump_sum_amount | all NULL |
| TIME/LUMP_SUM and TIME bases | match Standard v1 |

No duplicate company template. Creating this copy did not insert `development_prelims_items`. CVR, programme, classification, and the three D.1 UAT rows are unchanged.

Migration `016_client_prelims_templates.sql` is applied on `buildlite_test` and local `buildlite_clone`.

## BL-033D.x.2A.1 (Tenant Cost Code Master server foundation) — IMPLEMENTED AND BANKED

Server foundation exists. Additive migration `017_cost_codes_tenant_master.sql` evolves existing `cost_codes` with Admin-master fields, optimistic `version`, and case-insensitive trimmed uniqueness on `(client_id, code)`. Canonical identity remains the customer code as entered (`5231`, `P100-SM`). UUID is technical only. Code is immutable after create. No DELETE; deactivate retains the row. GET `/api/po/cost-codes` remains a compatibility view of the same table. Classification 013 remains independent.

The live Admin cutover/UAT is **BL-033D.x.2A.3 COMPLETE**.

## BL-033D.x.2A.2 (Admin Cost Codes server-authority UI) — IMPLEMENTED AND BANKED

Administration → Cost Codes supports the server path when `VITE_COST_CODE_SERVER_AUTHORITY=true`: list/search/add/edit/deactivate via `/api/cost-codes`, optimistic version, immutable code, classification still saved separately via 013. Failed GET is not a genuine empty master. Commercial Structure catalog remains browser-local for dropdowns. Repo flag default remains **OFF**. Cutover/UAT is **BL-033D.x.2A.3 COMPLETE**.

## BL-033D.x.2A.3 (Cost Code Master cutover UAT) — COMPLETE

Server-authoritative tenant Cost Code Master cutover is complete on Test Site 1 `buildlite_clone`. Human flag-ON UAT **PASSED**.

Proven:

- `017_cost_codes_tenant_master.sql` applied on `buildlite_clone`
- **97** canonical company codes established, plus one UAT evidence row (`UAT-CC-001`)
- **98** total / **98** active / **0** `lower(btrim(code))` collisions
- **1110** and **2300** deliberately added from proven Test Site 1 commercial use (Stamp Duty Land Tax / Land Costs; Brickwork / Plot & Housebuild Costs); no classification rows
- historic commercial strings untouched
- all nine live CVR keys resolve: 1110, 2300, 5105, 5206, 5212, 5213, 5215, 5218, 5231
- flag-ON Admin and second-session server authority proven
- localStorage `buildlite_cost_codes_master_v1` left intact at **95** rows and is **not** authoritative while the flag is ON (no rewrite / merge / reseed / delete)
- repo `VITE_COST_CODE_SERVER_AUTHORITY` default remains **OFF**; local Test Site 1 UAT left the flag ON in ignored `client/.env.local` (do not commit it)

UAT evidence row left in place: `e7601098-5a52-4a9b-b824-4b9033c61f9e` / `UAT-CC-001` / version **4** / active / unclassified / notes `UAT evidence BL-033D.x.2A.3 do not use commercially`. Do not delete unless a later cleanup is instructed.

Classification unchanged: exactly one row `131acfb1-d2e9-4d53-86b9-df5f4f8306b6` — `5231` PRELIMS + STANDARD_CVR v1.

Commercial non-interference unchanged: P01 locked v5 / P02 locked v3 / P03 locked v3 schema-v2; P04 Draft v1 / reporting month **2026-08** / no snapshot; P05 absent; programme v1; company Prelims template **25 / 0 mapped**; D.1 resolved proposal **£58,000** + one unresolved; freeze Forecast Cost **£2,365,423** / Revenue **£10,444,608** / GP **£8,079,185**; 5231 `finalForecast` **£50,800**.

Deferred UX/architecture: Commercial Structure catalog remains browser-local. Admin should not Save migrated rows whose server `reporting_group` is absent from the local dropdown catalog until that dependency is resolved.

## BL-033D.x.2 (Company Prelims template tailoring + cost-code mapping) — COMPLETE

Company-owned templates are a practical tenant-level setup tool. Administration → Prelims Templates supports rename/default, line name/guidance/driver/TIME bases, enable/disable, custom `co.prelims.*` lines, and mapping to the shared server Cost Code Master. No schema migration 018. Existing 016 APIs with optimistic versions. Human mapping UAT **PASSED** on `buildlite_clone`.

Proven commercial rules:

- Company template lines are independently tailorable (copied Standard guidance remains visible; product Standard stays GET-only).
- Many lines may map to one client cost code. Duplicate mappings are allowed and shown as shared-code context, not an error.
- Mapping persists canonical `cost_code_key` only (`5231`). There is no display-label column; picker labels are display-only.
- PRELIMS classification is normal. UNCLASSIFIED and other groups warn and do not block. Classification is not inferred or written.
- Company custom lines are supported. Server generates `co.prelims.*`; `bl.prelims.*` custom keys are rejected.
- Disable/re-enable is non-destructive: the row is retained, `enabled` flips, version increments, same id.
- No company monetary defaults (`monthly_rate` / `lump_sum_amount` stay NULL).
- No development instantiation. No Review & Adopt. No CVR adoption.
- Mapping does not rewrite Cost Code Master hierarchy (`reporting_group` / Commercial Head / family). Commercial Structure catalog remains browser-local/deferred.

### Company template mapping UAT — PASSED

One company-owned copy, client `7e23d356-63b6-4bea-b4eb-065c9977ac03`, template `57d780fc-dac3-48ac-bbd0-03cf99bb8646`:

| Field | Value |
|-------|--------|
| name | BuildLite Standard Prelims |
| origin | `buildlite_standard` |
| source_standard_version | 1 |
| is_default | true |
| header version | 1 (rename skipped) |
| lines | **26** (25 Standard-copied + 1 custom UAT) |
| mapped | **2**, both canonical `5231` |
| monthly_rate / lump_sum_amount | all NULL |

Mapped Standard-copied lines:

| id | template_key | name | driver | version | cost_code_key |
|----|--------------|------|--------|---------|---------------|
| `202c027e-2747-44f7-b5f0-d49fe57d9c84` | `bl.prelims.v1.cleaning_ongoing` | Ongoing Site Cleaning | TIME | 2 | `5231` |
| `e71f84bb-4bd1-42e6-bfa6-535275550c9d` | `bl.prelims.v1.cleaning_final` | Final Clean | LUMP_SUM | 2 | `5231` |

Custom UAT line left in place: `52b5b8f3-4768-4f7c-bdf2-f6f4e1a43983` / `co.prelims.78e08146-6f9f-483e-b352-3258c01098cf` / **BL-033D.x.2 CUSTOM UAT** / LUMP_SUM / unmapped / enabled / version 1 / no money.

Disable/re-enable proof: Site Manager `ebff81ba-8cbe-47fb-bb71-50c9f8629168` / `bl.prelims.v1.site_manager` retained, **enabled=true**, version **3**. Temporary UNCLASSIFIED warning used Site Supervisor `d5a79d79-b967-4ea9-8485-ec130c111bad` → `UAT-CC-001` then cleared; mapping is NULL, version 3.

Product Standard v1 unchanged (25 `bl.prelims.v1.*` lines; no tenant mutation). Cost Code Master still **98 / 98 active**. Only classification row: `131acfb1-d2e9-4d53-86b9-df5f4f8306b6` — `5231` PRELIMS + STANDARD_CVR v1. `UAT-CC-001` remains unclassified. No `development_prelims_items` created from the company template. D.1 remains three rows / resolved **£58,000** + unresolved FIRST_COMPLETION. P01/P02/P03 snapshots unchanged. P04 Draft v1 / `reporting_month` **2026-08** / no snapshot. P05 absent. CVR freeze unchanged: 5231 `finalForecast` **£50,800**; Forecast Cost **£2,365,423** / Revenue **£10,444,608** / GP **£8,079,185**.

## BL-033D.x.3 (Development Prelims setup from company template) — COMPLETE

Setup Preview is a commercial worksheet, not an import confirmation. Users enter site-specific TIME £/month or LUMP_SUM amounts, see live duration/forecast from the D.1 engine, then create selected ready lines in one action. Test Site 1 setup UAT **PASSED** on `buildlite_clone` (`dev-1785599776666-zck5pl`).

Proven commercial rules (UAT-verified):

- Preview first. No write until explicit **Create selected lines**.
- Commercial worksheet with site-specific rates/amounts.
- Live TIME duration/forecast preview from the D.1 engine.
- Preview-only cost-code mapping. No company-template writeback.
- Overlap warning / default untick for same cost code.
- Unmapped lines are visible and not silently created.
- Unresolved programme lines remain unresolved after creation.
- Transactional batch apply.
- Development-owned copied assumptions. No live link back to the company template.
- Provenance/idempotency: identity is `development_id + source_template_id + source_template_key`. Retry does not duplicate (`createdCount=0`, `already_applied`).
- Custom `co.prelims.*` lines behave identically.
- Non-PRELIMS classification warns and does not auto-classify.
- No Cost Code Master / classification write. No CVR adoption.

Test Site 1 setup UAT proof:

- Migration `018` applied to `buildlite_clone`. Four `development_prelims_items` rows (three D.1 manual unchanged with NULL provenance + one template-instantiated custom line).
- Site Manager preview: £5,500 × 38 months = **£209,000** without persistence.
- Cleaning lines overlapped `5231` and were not created (default unticked).
- Custom company line preview-mapped to `UAT-CC-001`; **£1,000** LUMP_SUM development line created (`c67ee4db-7f7f-4813-8cbf-d289781c2efa`) with full template provenance.
- Resolved proposal moved **£58,000 → £59,000**; unresolved FIRST_COMPLETION remains.
- Second apply skipped as already applied. Company template remains **26 / 2 mapped / 0 money**. Cost Code Master **98/98**. CVR freeze unchanged.

## BL-033D.x.3R (Flexible Prelims timing + setup UX) — COMPLETE

Banks x.3Q–x.3T.2 as one TIME-flexibility / setup-UX slice. Human commercial UAT **PASSED**.

Proven rules:

- Development-owned signed whole calendar-month offsets on TIME lines (`SITE_START +3`, `FINAL_COMPLETION −6`, etc.).
- FIXED_DATE remains a development override; offset forced to 0 on that side; missing fixed date blocks ready/save.
- Company template driver is a default only; setup/Add/Edit may override TIME ↔ LUMP_SUM for the development without writing the template.
- Setup cost-code search uses Cost Code Master; primary match is code + description (reporting group is secondary/fallback only); persists canonical code.
- Compact two-tier setup worksheet: primary commercial columns + TIME detail sub-grid; LUMP_SUM stays single-row; warnings as compact chips.
- x.4A fingerprint includes `startOffsetMonths` / `endOffsetMonths`.
- Deferred UX note: some basis-select text can clip slightly at the current viewport width (do not block banking).

No CVR adoption. No P04 Submit/Approve. No P05. Four Test Site 1 Prelims rows remain commercially identical at offsets `0/0`.

## BL-033D.x.4B (Prelims Review against CVR — read-only) — COMPLETE / BANKED

Read-only commercial review of the development Prelims proposal against the open CVR worksheet. Human UAT **PASSED** on Test Site 1 / `buildlite_clone`.

Proven:

- Development → Prelims → **Review against CVR** (not “Adopt”)
- `GET /api/developments/:id/prelims-adoption/preview` only — no write route
- Reuses banked x.4A compare engine; no maths reimplemented in JSX
- Proposed replacement adjustment replaces the current CVR adjustment (not added to it)
- Unresolved Prelims excluded from the proposed CVR value (not treated as £0)
- Cost codes not present on the current CVR shown separately; no CVR row created; no remap
- Accrual visible for context only; not incorporated into the adoption formula
- Back to Prelims only — no Adopt / Apply / Confirm
- Opening or reopening Review does not change Prelims, P04 overlays, snapshots, or metadata

Test Site 1 human UAT (leave in place):

| Check | Result |
|-------|--------|
| Total resolved Prelims | **£59,000** |
| Reviewable against CVR | **£58,000** |
| Not on current CVR | **£1,000** (`UAT-CC-001`) |
| Unresolved | **1** FIRST_COMPLETION line |
| 5231 system / current adj / current final | **£50,280** / **+£520** / **£50,800** |
| Proposed replacement adj / proposed final / movement | **+£7,720** / **£58,000** / **+£7,200** |
| P04 after review | **Draft** unchanged; no snapshot; no metadata write |
| P05 | **absent** |

### Deferred UX (resolved by x.5)

**PRELIMS UX FOLLOW-UP:** Implemented as **BL-033D.x.5** — company-template / “Set up site Prelims” is primary; manual “Add site-specific Prelim” is secondary/collapsed.

## BL-033D.x.4C.1 (Server Prelims → Draft CVR adoption contract) — BANKED

Server-only command to adopt **explicitly selected** eligible Prelims cost codes into a **Draft** CVR period. Banked at `8bd66f6`.

## BL-033D.x.4C.2 (Prelims Adopt UI / confirmation) — COMPLETE

Client UI on Review against CVR that calls the banked x.4C.1 POST.

Proven UI contract:

- Explicit cost-code selection (none selected by default); “Select all eligible” is deliberate
- Missing-CVR and up-to-date codes are not selectable
- “Adopt selected into CVR” opens confirmation before any write
- Confirmation shows exact commercial consequences and replacement wording
- Unresolved excluded lines require acknowledgement
- `adoption_superseded` requires acknowledgement
- POST sends intent/expectations only; browser amounts are not authoritative
- 409 stale / PERIOD_NOT_DRAFT clears selection and refreshes GET preview
- Success clears selection, refreshes GET preview, leaves CVR Draft
- No Submit / Approve / Lock / P05

### Controlled clone UAT (PASSED)

Test Site 1 / P04 / 5231 Cleaning: deliberate select → confirm with unresolved ack → adopt. Post-adoption:

- P04 remains **Draft** (period version still **1**)
- 5231 input version **1 → 2**; commercial adjustment **+£520 → +£7,720**; final **£58,000**; accrual **£120**
- `prelimsAdoption` provenance correct; one `adjustmentHistory` entry; one `prelims_adopted` audit
- Prelims (4 rows), programme, Cost Code Master/classification, snapshots (**3**), P03 frozen money unchanged; **P05 absent**; UAT-CC-001 not created on CVR

Status: **COMPLETE** (human UAT **PASSED**; forensic DB UAT **PASSED**). Do not mark whole **x.4C** complete yet unless explicitly closed.

## BL-033D.x.5 (Prelims landing-page UX consolidation) — COMPLETE

Client-only hierarchy tidy on Development → Prelims. No commercial maths, adoption, schema, or clone mutation.

Design decision:

- Company-template / “Set up site Prelims” (or **Manage site Prelims** when lines already exist) is the **primary** setup workflow
- Manual individual creation is retained for exceptions / site-specific items
- Manual creation is **secondary / collapsed** (not permanently expanded)
- Main Prelims page remains the day-to-day forecast landing (not the template worksheet)

Landing structure: proposal summary → primary actions (Set up/Manage + Review against CVR) with secondary “+ Add site-specific Prelim” beside them → live cost-code cards. Manual form expands only when requested (Cancel collapses; successful create collapses).

Status: **COMPLETE** (human visual UAT **PASSED**).

## BL-034A (Selling Costs design / preflight) — COMPLETE

Read-only architecture preflight. Confirmed live Forecast Revenue authority (`buildRevenueSummary` / server `buildCvrRevenueCloseCandidate` → `summary.forecastRevenue`), Simple % proposal, deliberate CVR adoption later, no Prelims adoption generalisation. Human decisions locked: Simple destination = configurable/semantic with BuildLite standard hint **5400**; **5405** not used; incentives Revenue treatment deferred.

## BL-034B (Simple Selling Costs proposal) — COMPLETE / BANKED — human UAT PASS

Development → Selling Costs tab. Default **2.00%** proposal without insert; Save persists development-owned `%`. Proposal £ = assumption % × **live** Forecast Revenue. Test Site 1 human UAT **PASS**:

- Initial default: **2.00%** → **£208,892.16** on FR **£10,444,608.00**
- Saved assumption: **1.75%** → **£182,780.64** (persisted after reboot)
- Destination: **5400 — Selling Costs — General Allowance** (ready)
- **No CVR writes**

Commercial rules: Simple % × total Forecast Revenue; calculated £ is derived not stored as authority; **5400** is standard General Selling Costs allowance (engine not hard-coded exclusively to 5400); proposal has no CVR effect; **HD-008:** Review = BL-034C (read-only); Adopt = BL-034D (write); Detailed is later, not 034D; Sales Incentive Revenue Treatment deferred.

Controlled clone UAT prep (applied): migration **020**; Cost Code Master **5400**; classification **SELLING / STANDARD_CVR** (`f9a8aa59-7fcc-43e0-9015-548ec4d35efc`); one human-created settings row at **1.75%**. 5400 does **not** need a further classification decision before BL-034C.

UX follow-up only (not implemented): optional live preview of unsaved Selling Costs assumption while typing.

## BL-037A (Authoritative Draft CVR membership command) — BANKED

Server-only command to add an **active tenant Cost Code Master** code as an empty `cvr_cost_code_inputs` member of an **existing Draft** CVR period.

- `POST /api/developments/:developmentId/cvr/periods/:periodId/cost-code-members`
- Body intent: `costCodeKey` + actor. Server ignores client budgets/adjustments/accruals/descriptions.
- Overlay starts empty (`original_budget`/`current_budget` null, adjustment 0, accrual 0, version 1).
- Audit action `cost_code_added`. Period version and lifecycle unchanged. No snapshot.
- Duplicate → `409 COST_CODE_ALREADY_MEMBER` with existing overlay preserved.
- Unknown Master → `404 COST_CODE_NOT_FOUND`. Inactive → `400 COST_CODE_INACTIVE`. Non-draft → `409 PERIOD_NOT_DRAFT`.
- Classification is **not** a membership gate.
- Live facts remain derived by the close engine; membership does not copy them into overlay.
- Legacy `POST .../inputs` remains for some overlay-create helpers; live structural membership (Budget Import, Manual Add, Prelims Add to CVR, first overlay edit on a fact-only auto-row) consumes 037A instead.

HD-007 principles recorded in `docs/PRODUCT_CONSTITUTION.md`. Both BL-037B human UAT routes have now **PASSED**. HD-002 **resolved** (target-final / replacement-adjustment).

## BL-037B (Budget-driven membership + Manual Cost Code Add) — BANKED

Connects the two deliberate structural entry routes to the BL-037A membership primitive.

- `POST /api/developments/:developmentId/cvr/periods/:periodId/budget-import` — one transaction. Unknown/inactive/duplicate Master codes fail closed with zero writes. New members use `addDraftCvrCostCodeMember`; existing members receive budget-only updates (adjustment, accrual, metadata preserved). Omitted codes are not deleted. Explicit £0 is a valid line. File description does not override Master identity.
- Draft CVR **Add Cost Code** is a searchable active Cost Code Master picker. Confirmation POSTs `{ costCodeKey, actor }` only. Existing members are excluded from the picker; server 409 is shown if selected anyway. Not available on submitted/locked periods.
- Legacy “Create new Cost Codes from unknown Cost Codes” is retired from CVR Budget Import.
- Classification still does not establish membership. Live-fact union is unchanged.

**Human UAT PASS (25 Aug 2026, `buildlite_clone`):**

1. **Manual Add on Test Site 1 P04.** 5400 — Selling Costs — General Allowance added via the Master picker. P04 remains Draft v1 / 2026-08. Exactly **10** members; 5400 is the sole new empty overlay (budgets null, adj 0, accrual 0, input v1). One `cost_code_added` audit. Live 5400 system/final **£0**. Selling Costs proposal remains separate (**1.75%** / **£182,780.64**). 5231 still adj **7720** / accrual **120** / v2 with Prelims adoption metadata. Snapshots **3**. Prelims **4**. P05 absent. No Submit/Approve/Lock.
2. **Budget Import on throwaway `dev-1787654138867-7potct` P01** (`BL037B-BI-UAT`). Success CSV established **1110 £25,000**, **2300 £300,000**, **5105 £0** (stored zero, not null). Exactly 3 members; input v2; adj/accrual 0; Master identity; live totals Original/Current/System/Final **£325,000**. Unknown-code rollback CSV (`9999`) blocked at Validation with no writes: 1110 remained **£25,000**; 9999 not created on Master or CVR; still one `budget_imported` + three `cost_code_added` audits from the successful import only.

HD-007 structural routes proven. HD-002 **resolved**. Banked at `cb356df`.

## BL-037C (Controlled missing-line CVR integration) — BANKED

Two deliberate commercial actions remain separate: **Add to CVR** then **Adopt into CVR**. This slice does not combine them.

**Facts vs QS line:** Live facts (approved PO commitments, approved/locked certificates, ledger actuals, banked approved CE commitment movements) may appear in the live CVR and affect totals **without** a `cvr_cost_code_inputs` row. QS overlay (budget, accrual, adjustment, notes, adoption metadata, explicit worksheet structure) is created only by an explicit structural/edit action. Facts are not copied into the overlay when a CVR line is added. Opening the CVR still does not auto-create overlays.

**Prelims Review — Add to CVR:** A valid active current-tenant Master code that is not a CVR line shows **Not on current CVR** with **Add to CVR** on Draft. Clicking Add calls existing `POST .../cost-code-members` (037A), awaits completion, refreshes review, and does **not** Adopt. Empty overlay semantics are preserved. `COST_CODE_NOT_ON_CVR` remains if Adopt is attempted without Add. Submitted/Locked/inactive/unknown Master cannot Add. Duplicate membership refreshes rather than creating a second row. `PERIOD_NOT_DRAFT` refreshes and explains. No `prelims_adopted` audit until a separate confirmed Adopt.

**Fact-only auto-row first overlay edit:** Under server CVR authority, the first QS overlay edit on an `auto-{key}` row establishes membership via 037A, then PATCHes the intended overlay field on the real input identity. Fact £ is not copied into budget/adjustment/accrual. Overlay PATCH preserves null budgets (does not coerce them to £0). Duplicate/concurrent membership returns the existing overlay.

**Human UAT PASS (25 Aug 2026):** Test Site 1 → Prelims → Review against CVR. One Add click wrote empty P04 overlay `uat-cc-001` (`6153356d-72f9-449b-8da2-e03bff4899ac`), null budgets, adj 0, accrual 0, v1, one `cost_code_added`. No Adopt. After refresh, UAT-CC-001 is a normal reviewable/selectable candidate (Prelims proposal £1,000; CVR system/current/final £0; proposed replacement +£1,000). 5231 remains Already adopted.

**UAT defect and correction:** 037A stores `normaliseCostCodeKey` (lowercase). Prelims/Master remain `UAT-CC-001`. First post-Add refresh still showed Not on current CVR because preview membership used exact-string match. Compare/preview now match overlay identity case-insensitively and keep the Prelims/Master display key. Do not Add again. Do not reverse the overlay. Do not Adopt UAT-CC-001 in this slice.

Banked at `c5f4c73`.

## HD-001 (pending / expected CE liability) — RESOLVED

Documentation / design-authority settlement after founding-principles reconciliation. **No product code. No clone writes. No schema.**

**HD-001 RESOLVED by explicit product-owner decision.** System Forecast remains the approved/authoritative close-engine fact position. Draft/submitted/pending CEs must not be converted into approved commitment by forecast treatment. Pending/submitted CEs remain visible as **potential liability**. QS **expected-liability** treatment feeds **Final Forecast**. **Default for a submitted CE = full submitted value.** QS may include, reduce, hold at £0, or exclude; the CE fact is never rewritten. Approval must reconcile so the same liability is not counted twice (mandatory future implementation requirement). Do not use accrual as the substitute. Generic commercial adjustment remains for non-CE judgement. Do not generalise Selling Costs Adopt ceremony to every CE. **HD-002 unchanged.**

**BL-038B BANKED.** Implementation PASS. Automated verification PASS. Human UAT PASS. Forensic PASS. CE expected-liability model, override, and audit exist. **BL-038C now implements additive Expected in Final Forecast without changing System Forecast.** Full wording: `docs/PRODUCT_CONSTITUTION.md` HD-001.

**BL-038C BANKED** at `b036bc9`; human approval-transition UAT PASS and SELECT-only post-UAT forensic PASS.

**Post-038C pilot gate:** BL-038D's remaining CE/CVR drilldown and detail UX is useful but not required before a supervised SME pilot; defer it pending pilot evidence. BL-038E was the pre-Hawthorn correctness gate and has now passed automated verification, human UAT, and SELECT-only forensic verification.

## BL-038E — CE Expected Liability snapshot/Create Next integrity — IMPLEMENTED; HUMAN UAT + FORENSIC PASS; SAFE TO BANK

Migration `022_cvr_snapshot_expected_liability.sql` adds nullable Expected Liability to snapshot headers/rows plus nullable row provenance. New schema-v3 locks require explicit Expected values and freeze submitted CE identity/reference, cost code, factual value/status, treatment, override, effective Expected, and reason. Pre-v3 snapshots remain NULL/unavailable rather than being presented as known £0. Historic reads use frozen Expected only and reconcile Final = System + Expected + Adjustment.

Create Next remains unchanged structurally: it copies persisted QS overlays but never Expected into `cvr_cost_code_inputs`. The new Draft recomputes from live CE facts. Automated `buildlite_test` coverage proves still-submitted override, post-lock approval/value/treatment change, approved commitment/System transfer without double count, fact-only/no-overlay behaviour, and immutable historic composition. Full client regression **1395 PASS**; focused server/DB suites PASS; Vite build PASS. The full server sweep reached 437 passing tests before the 300-second command timeout with no observed failure; all affected/focused suites were then run to completion.

**Controlled human UAT + SELECT-only forensic PASS, 26 Aug 2026:** migration `022` was the sole clone migration delta. Throwaway development `dev-1787753051169-qzj358`, P01 `902333f0-89c3-425e-8378-a925bdf887fb`, snapshot `66022ad0-7834-4c84-901f-4b1d3a367035`, CE-0025 `ce-1787753051256-e27468`, cost code 5218. P01 froze Committed/System **£10,000**, CE Expected **£20,000**, Adjustment **£0**, Final **£30,000**, with submitted/default lock-time CE provenance. After CE approval, P01 remained immutable. P02 `0fdf131b-0e29-4473-a09e-127a5172d3f3` (September 2026) has zero overlay inputs and live Committed/System **£30,000**, Expected **£0**, Final **£30,000**. No double count. Test Site 1 remains commercially unchanged with its three snapshots; P04 Draft and P05 absent.

## HD-038-1 / HD-038-2 / HD-038-3 — RESOLVED

Documentation / design-authority settlement after BL-038A. **No product code. No clone writes. No schema.** HD-001 and HD-002 are **not** reopened.

**HD-038-1 RESOLVED (option 1):** Draft CEs do **not** contribute Expected Liability to the CVR. Submission is the commercial boundary. On Submit, an eligible contract-value CE contributes full submitted value as Expected unless the QS has changed treatment. Default is **derived**, not written on Submit. Draft may stay in package pending KPIs; it does not move Final Forecast.

**HD-038-2 RESOLVED (option 1, additive):** **Final Forecast = System Forecast + CE Expected Liability + Commercial Adjustment.** Expected is a distinct component. HD-002 replacement write remains **proposal − System Forecast**. Adopted Prelims/Selling Costs may be supplemented by CE Expected on the same code (example: System £100k, engine target £120k, Expected £20k → Final £140k). Review “up to date” must not imply Final equals the engine proposal. Adopt must never consume/offset/suppress known CE Expected.

**HD-038-3 RESOLVED (option 1):** Expected may **exceed** submitted CE value. Do not cap. Warning + required reason. Submitted value remains Potential. Override is auditable. CE fact is not rewritten.

Agreed 038A principles: derived default; override stored separately; approval drops Expected by formula; no CE Adopt; no auto overlay membership; Hawthorn not remapped. **BL-038B implements the CE model; BL-038C implements additive close-engine wiring.**

Full wording: `docs/PRODUCT_CONSTITUTION.md` HD-038-1/2/3.

## BL-038B — CE expected-liability model / override / audit foundation — BANKED

Additive `021_commercial_event_expected_liability.sql` on `commercial_events` + typed `commercial_event_audit` columns. Applied on `buildlite_test` by tests and on local `buildlite_clone` during controlled UAT prep. Default treatment is derived (not stored on Submit). Dedicated `PATCH /api/commercial-events/:id/expected-liability`. Compact submitted-CE control on the existing package drawer. Routine Submit needs no extra action. Close-engine committed / system / final / snapshots unchanged. No Hawthorn. No Detailed Selling Costs.

**Human UAT 26 Aug 2026 — PASS** on throwaway development `dev-1787737765769-q0nvgb` / CE-0024 (`ce-1787737765810-bef36a`), **not** Test Site 1. Draft £20,000 → Submit produced Potential/Expected £20,000 with no extra save. Override £15k → override £25k (above-submitted warning, allowed) → Hold £0 → Exclude £0 → Restore Default. Final DB: Submitted £20,000 v7, `expected_treatment=default`, `expected_amount` NULL, `expected_reason` NULL. Five `EXPECTED_LIABILITY_CHANGED` audits; Submit itself created none. Throwaway P01 remains Draft v1; 5218 Committed/System/Final/CTC **£10,000**, accrual **£0**; no snapshot. Test Site 1 commercially unchanged aside from global `021` columns. Pre-bank UX polish: unchanged non-default form mutes Save to **Saved**; editing treatment/amount/reason re-enables **Save expected treatment**.

Implementation PASS. Automated verification PASS. Human UAT PASS. Forensic PASS. Banked by this commit.

## HD-002 / HD-008 (Selling Costs adoption treatment and numbering) — RESOLVED

Documentation-only settlement after the HD-002 preflight. No product code. No clone writes.

**HD-002 RESOLVED:** Selling Costs CVR adoption uses **target-final / replacement-adjustment** semantics. Target final = current Selling Costs proposal. Replacement adjustment = proposal − current system forecast. Adoption writes **commercial adjustment only**. It must not write budget, system forecast, accrual, commitment, or actual. Proposal stays separate until deliberate Adopt. Adoption is point-in-time: later Revenue or facts must not auto-recalculate the CVR; Review exposes drift and permits re-adopt. Manual QS change of the adopted adjustment **supersedes** the adoption and requires acknowledgement to re-adopt. Proposal below system is a **warning**, not a hard block. GP moves only through CVR final forecast. Simple currently targets **5400**; Detailed later uses the same per-code contract. **HD-038-2:** authoritative **row** Final Forecast is System + CE Expected + Adjustment; HD-002 write is unchanged. Full wording: `docs/PRODUCT_CONSTITUTION.md` HD-002 and HD-038-2.

**HD-008 RESOLVED:** **BL-034C** = Selling Costs Review against CVR (read-only). **BL-034D** = Selling Costs Adopt into Draft CVR (write). Detailed / itemised Selling Costs is later work and must **not** be implemented as BL-034D. Banked BL-034A/B commits are unchanged.

## BL-034C (Selling Costs Review against CVR) — BANKED

Read-only Development → Selling Costs → **Review against CVR**. Server-authoritative GET `/api/developments/:developmentId/selling-costs/review`. HD-002 target-final / replacement-adjustment. No CVR writes. No membership create. No settings write. Banked at `e06a86c`.

**Human visual UAT PASS (25 Aug 2026)** on Test Site 1: proposal **£182,780.64** (1.75% of Forecast Revenue **£10,444,608**) vs empty 5400 (system/current/final/accrual **£0**) → proposed replacement **+£182,780.64**, proposed final **£182,780.64**, movement **+£182,780.64**, state **Not adopted**. No Add to CVR / Submit / Approve / Lock / P05.

**Forensic SELECT-only PASS:** opening/refreshing Review and rebuilding the server preview caused **zero** clone writes. 5400 remains empty overlay (`9772e90b-135c-40dc-b547-ca4e679360bd`), `display_metadata` `{}`, no `sellingCostsAdoption`. Selling Costs settings still simple **1.75%** v1, `destination_cost_code_key` **null** (5400 resolved as recommended). Proposal £ is **not** in the CVR.

Test Site 1 **5400** remains classified **SELLING / STANDARD_CVR**. Membership is not adoption.

## BL-034D (Selling Costs Adopt into Draft CVR) — COMPLETE / BANKED

Server-authoritative `POST /api/developments/:developmentId/selling-costs/adoption`. Intent + expectations only; server recalculates the HD-002 replacement adjustment and writes commercial adjustment + `display_metadata.sellingCostsAdoption` + adjustment history + one `selling_costs_adopted` audit. Draft stays Draft. No snapshot. No P05. No membership create. Accrual / budget / system forecast unchanged. Client-supplied proposal/adjustment money is ignored.

Two fail-closed Confirm attempts wrote nothing. Fixes banked with this slice: adoption proposal rebuild uses the same transaction `dbClient`; multi-period listing maps each period row explicitly (`periodRowToDocument(row)`) so `Array.map` indexes cannot be treated as audit history. Stale/conflict gates were not weakened.

**Human UAT 25 Aug 2026 — PASS** on Test Site 1 P04 / 5400: adopted forecast **£182,780.64**, Review **Up to date**, input v2, one `sellingCostsAdoption` (`superseded: false`), one `selling_costs_adopted` audit. P04 remains Draft v1 / 2026-08. Forecast Cost **£2,555,403.64**; GP **£7,889,204.36**. Settings still simple **1.75%** v1. Forecast Revenue **£10,444,608**. 5231 / UAT-CC-001 / Prelims / programme / snapshots **3** unchanged. Detailed Selling Costs remains unstarted.

Later UX only (not in this bank): when Review is Up to date, hide/disable Adopt into CVR and show Already adopted — up to date.

## Next action

**NEXT:** **Bank BL-038E only after explicit approval.** Human UAT and SELECT-only forensic verification PASS. BL-038D remains **DEFERRED pending pilot evidence**. Do not silently start Hawthorn or another slice. Keep Test Site 1 P04 Draft. Do **not** create P05, Adopt UAT-CC-001, alter Hawthorn, or start Detailed Selling Costs.

Do **not** alter P01/P02/P03 `reporting_month` except by a future explicit historic-correction feature. Do not delete programme row `9ff45e90-8412-4e3e-a6d9-45a0d6abd177`. Do not delete P04 `0f513191-cd25-4812-834f-37dcf66487e0` except by a later controlled commercial task.

Hawthorn Gardens is **not started**, **not discarded**, and **must not be remapped** onto Test Site 1 codes. Repo flag default remains OFF. Local UAT left `VITE_REVENUE_SERVER_AUTHORITY=true` in ignored `client/.env.local` (do not commit it). Test Site 1 has one `development_revenue_settings` row (version 2, OM 350, completion) as evidence — do not delete it. Do not delete locked P03 snapshot `0ad18cb8-0b1a-469a-8fa0-10216728150a`. Do not delete classification rows `131acfb1-d2e9-4d53-86b9-df5f4f8306b6` (5231) or `f9a8aa59-7fcc-43e0-9015-548ec4d35efc` (5400).

---

## Historic pointer (Phase 0 / BL-006)

Phase 0 migration framework, seed, and production schema reconciliation (migrations `001`–`003`) remain in the codebase. That work is complete as a baseline, not the current development programme. See `docs/DATABASE.md` (BL-006 catalogue preserved below the current persistence section) and `docs/phase0/`.
