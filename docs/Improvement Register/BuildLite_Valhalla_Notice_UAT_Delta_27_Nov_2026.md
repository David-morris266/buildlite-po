# Valhalla notice UAT — 27 November 2026

Supplement to the v1.0 register; no new requirement IDs or closure claims. Owner-reported hosted evidence, not an independent hosted inspection. Wave C3 remains paused.

## Accepted evidence and document correction

CERT-008 remains Partially Complete: Welford Road, UAT — Notice Test Contractor Ltd, S0017, Certificate 1 demonstrated approval instruction, Outbox enrolment, automatic PDF preparation, frozen test recipient, gross £2,000, retention £100, notified sum £1,900 and correct contractual dates. Prepared document remained unissued/unsent. Both suspensions enabled and provider approval false. Dispatch/service acceptance remains outstanding.

CERT-006 / CERT-008 / UX-008: prepared payer incorrectly says BuildLite, reference is UUID-based and calculation basis is verbose. Local document correction passed independent review; subsequent hosted UAT remains outstanding. Do not mark accepted from automated tests.

## Other findings — record only

| Existing requirement | Owner-reported finding | Next action / acceptance |
| --- | --- | --- |
| UX-002 (related UX-014) | Company policy and recipient saves lack obvious confirmation. | Show pending/saved/failed state; verify persistence without F5. |
| UX-015 (related CERT-008) | Notice settings are difficult to discover from Administration. | Agree a clear permission-aware route accessible while sending is suspended. |
| CERT-008 (related UX-014) | Certificate notice panels are excessively verbose. | Keep essential deadline/status information concise; retain full evidence on demand. |
| CERT-002 | Commercial summary blank until ordered works confirmation; zero ordered works requires a separate save. | Review clarity and save sequence without silently inferring zero or weakening explicit confirmation. |
| TERM-001 (related CERT-002) | Contractual valuation date should follow governing payment cycle automatically. | Investigate authoritative cycle derivation and exceptions; preserve each PO's frozen terms binding. |
| CERT-003 (child of CERT-008) | Submitted certificate key dates omit Payment Notice deadline. | Surface governing deadline before approval; retain London/server-time classification. |
| CERT-004 (related UX-014) | Payment Approval Review layout is poor. | Focused desktop layout UAT preserving financial decision and recipient evidence. |
| CERT-008 (related CERT-004) | Approval confirmation is too verbose and notice warnings contradict automated preparation. | Reconcile disclosures against actual feature/policy state without implying issue or service. |
| CERT-008 | Outbox needs clear preparation status and direct PDF preview. | Expose existing immutable document and accurate prepared/unissued/unsent state. |
| CERT-008 (related UX-002) | Competing manual Prepare/Issue buttons remain visible after automated preparation. | Hide or explain blocked competing actions; preserve server overlap/recovery safeguards. |

These findings remain open within the linked partially complete requirements. Priorities and baseline statuses are unchanged. No broader UX work is implemented by this document task.

## Independent review — nonblocking follow-up

Claude passed the local document correction with no material defects. The following observations remain open; they do not constitute hosted acceptance or new requirement IDs:

| Existing requirement | Observation | Next action / acceptance |
| --- | --- | --- |
| CERT-008 (related CERT-006) | Revision suffixes can be ambiguous when packages share a PO: a suffix may resolve a tenant-wide reference collision rather than represent supersession of the same notice. | Review reference clarity with shared-PO packages; preserve uniqueness and distinguish allocation suffixes from actual supersession history. |
| CERT-008 (related CERT-006) | Manual notice payer identity is frozen in the generated document, not at manual notice authority. Automated instructions already freeze presentation at approval. | Define a governed manual-authority identity snapshot before changing this lifecycle; preserve existing notice snapshots and PDFs. |
| CERT-004 (related CERT-008 / UX-002) | A Payment Approval review opened before deployment has a stale calculation-basis disclosure/hash. | Refresh or reopen Payment Approval after deployment before approving; preserve stale-disclosure rejection rather than bypassing consent checks. |

No implementation of these follow-ups is included in this release. The master workbook baseline is unchanged; this supplement records the linked evidence for its next reconciliation.

## Existing prepared instruction limitation

The existing instruction cryptographically binds its payer presentation, reference convention and calculation basis. Its prepared PDF is immutable and completed preparation cannot simply be rerun. Final automated issue uses that same authority; normal manual recovery is blocked after successful preparation. There is no existing, non-financial presentation-correction authority route meeting all requested constraints. Do not edit instructions/jobs, overwrite PDFs, create a competing notice or lift sending suspensions. A separately authorised, audited presentation correction design would be required to correct this instruction while preserving its original evidence. No such route is added here.

## Payment Approval polish — Phase 1 local implementation

Owner-reported hosted UAT subsequently demonstrated PN-S0017-02 (£950): authorised Outbox release, final issued PDF, Resend dispatch, actual business-mailbox receipt and recipient-server acceptance. This records email transport success, not verified contractual service or general production activation acceptance.

CERT-004 / CERT-008 (related UX-014): local Review now uses a four-value commercial headline, two-column breakdown, aligned exceptional-authority decisions, concise notice consequences and expandable supporting evidence. Confirmation summarises certificate count, gross assessment, payment authority and notice count/value, with individual recipient/deadline/consequence and exceptional decisions retained. Superseded legacy automation wording is replaced only where a server preparation offer exists; genuine configuration and contractual exceptions remain visible. Existing consent/hash payloads and server authority are unchanged.

Status: locally implemented, awaiting Product Owner hosted acceptance; existing register requirements remain Partially Complete. No new IDs or closure claims. Local verification covers single/multi-certificate runs at 1280/1366/1600px and 100%/80%-equivalent zoom. Wave C3 remains paused; no Slice 4 work.

All other recorded findings remain deferred to later polishing phases, including settings save feedback/discoverability, certificate panels, zero-ordered-works save sequence, valuation-date defaults, submitted key dates, Outbox preview/status and competing manual notice controls. The three nonblocking authority/reference/disclosure observations above remain open.

### Phase 1 hosted review and focused refinement

Owner reviewed hosted 82f7da3: significant improvement, acceptance withheld pending four refinements. CERT-004 / UX-014: reproduced a CSS specificity defect where hovering the expanded row removed generic cell padding and changed its dimensions; scoped padding and scrollbar styling now keep bounds stable while retaining horizontal scrolling. Financial label/value groups use bounded internal widths. CERT-008 / UX-002: current issue/dispatch evidence takes precedence over completed preparation history, keyed to the same active issued notice; delivery/failure events are a tenant-scoped read-only projection. Bounce/failure remains visible even after an earlier delivery event. Contractual service remains unverified. Repeated existing-notice wording is consolidated; original explanations and preparation failures remain accessible as history/evidence.

Refinement remains local and awaits Product Owner hosted visual acceptance. No authority, dispatch writes or calculations changed; no migration. Master workbook reconciliation remains deferred until all three polishing phases are complete. Phase 2 and Slice 4 have not started; Wave C3 remains paused.

### Phase 1 final batch confirmation refinement

CERT-004 / CERT-008 (related UX-014): single-certificate confirmation retained. Multiple-certificate confirmation now presents fixed aggregate totals including developments and notice consequences, prominent identifiable material exceptions, and collapsed routine development groups with counts/gross/payment-authority totals. Each group opens to a compact certificate table; original individual notice, recipient, basis and exceptional-authority evidence remains accessible. No extra acknowledgement or financial approval step is introduced.

Local synthetic fixtures exercise 1/3/30/60 certificates, six developments, mixed notice modes, authority/cash/configuration/recipient warnings, disclosure access and independent partial failures. Browser checks cover 1280/1366/1600px at 100% and 80%-equivalent zoom, 768px physical laptop height and a 240px navigation allowance. The 60-certificate default contains six collapsed groups and no routine disclosure cards; totals/actions stay visible.

Sequential submission is unchanged. Browser measurements with a deliberately simulated 20ms API response were approximately 21ms / 63ms / 625ms / 1,588ms for 1/3/30/60 certificates, respectively; maximum request concurrency was one. The multi-certificate runs each preserved one simulated failure and completed the rest. These are local fixture measurements, not hosted capacity acceptance: actual duration scales with the sum of individual server/network response times. Hosted month-end timing and visual acceptance remain outstanding.

Master workbook unchanged pending completion of all polishing phases. No migration, hosted configuration changes, email or activation. Phase 2 and Slice 4 remain outside scope; Wave C3 remains paused.

### Phase 2A.1 local certification and authority integrity

Initial implementation record (superseded by the corrective review below): VA-001 / CERT-002 / CERT-004 (related CE-002) introduced shared consumption checks. Independent review rejected the allocation-as-identity approach because it blocked legitimate split/additive authority and read-only access. The corrected rules and remaining limitations below govern the current uncommitted work.

Investigation reconciliation: the existing direct VA-linked VO issue route already substituted overlapping Payment Authority. The initial extension to all generic allocations was incorrect: Additional authority must not automatically replace PA. Explicit replacement and the existing explicit direct-VO formalisation route retain audited substitution. Original decisions, allocations and frozen certificates remain intact. Pending forecast is unknown, not zero; an assessed zero remains a genuine ceiling.

Bounded corrections against previously certified expenditure no longer create false exceptional-authority requirements or reusable authority. Missing classification retains conservative signed unsupported exposure. No automatic rewriting of earlier Payment Authority decisions is introduced.

Remaining commercial decision: existing Payment Authority reversal couples cash and commercial authority. Once its allocation has been substituted into formal authority, reversal now stops for commercial review instead of manufacturing negative authority. A separately authorised policy is needed to define that subsequent reversal workflow. Ambiguous multi-item/multiline historical source allocations also require explicit commercial allocation review; no guessed split is persisted.

The independently identified CVR forecast/headroom issue remains deferred: no ledger-actual deduction, CVR formula change, cumulative assessment UI or explicit-zero schema change is included. No migration. Master workbook unchanged. Local tests are implementation evidence, not hosted UAT acceptance; independent technical review and targeted hosted acceptance remain outstanding. Wave C3 remains paused; Slice 4 has not started.

Verification: 89 focused server tests passed; a further run passed all 41 VO/integrity tests, including additional frozen-evidence regressions (the runs overlap). All 66 focused client tests passed, the production build passed (existing bundle-size and browser crypto warnings remain), and git diff --check passed. No commit, push, deployment, hosted writes or emails.

### Phase 2A.1 corrective implementation following independent STOP review

Status: independent Claude closeout GO for commit, reported and accepted by the Product Owner on 27 November 2026. B1-B5 and I1-I3 are resolved or safely contained under the agreed product decisions. Commit/push is authorised; this is not hosted acceptance. Existing IDs VA-001 / CERT-002 / CERT-004 and related CE-002 remain open/partially complete; master workbook unchanged.

| Finding | Correction / evidence | Remaining boundary |
| --- | --- | --- |
| B1 split CE | Authority shares no longer merge recipient VA identities. Claude C2 approves CE £1,000 split £600/£400 between separate VA items; frozen support remains source-attributable. | A direct source certificate line with multiple recipient VAs requires explicit attribution; assess the individual VA items instead. |
| B2 reversed history | Reversal entries remain append-only but fully reversed allocations do not create effective identity edges. C2b corrects a mistaken allocation and approves the correct VA. Substitution cannot use a reversed predecessor or exceed unreversed balances. | Historical frozen consumption remains counted even when its allocation has subsequently been reversed. |
| B3 multi-line VO | Read projections return line-local, actionable certification conflicts, not package-wide exceptions. C4 opens the revised VO and full certificate-ready list, and an unrelated VO remains certifiable. | Where a successor lacks explicit historical line attribution, only that line's certification is held. No inference from descriptions, values or line order; existing explicit source-line allocation remains the recovery route where supported. |
| B4 additive CEs | Each CE retains its own consumption balance. C5 permits £3,000 CE1 then £5,000 CE2; VA ceilings still apply to their combined expenditure. | Allocation to one VA does not establish replacement of PA or make distinct CE balances interchangeable. |
| B5 exhausted support | Decision-time support is bounded by live source consumption, allocation shares, reversals/substitutions, frozen per-source support and support already used. Duplicate source selections and opposing-sign PA are rejected. C1 blocks reused exhausted £8,000 VO support; signed partial late-support tests retain frozen £100 support, accept only £50 new support and require £50 PA. | Existing in-flight decisions must refresh; a newly available source cannot retroactively rewrite the frozen assessment. |
| I1 successor reversal | Allocation reversal and VO replacement/reversal check transitive substitution ancestry. Where PA was absorbed, reject before mutation with 409 and preserve effective authority. Positive/negative replacement and failed reversal are covered. | Existing append-only substitution storage has no governed unwind event. A separately authorised audited unwind/transfer design is required; no automatic restoration or historical rewrite is invented here. |
| I2 lock order | Affected mutations take the package fence before certificate/application/CE/VA/source rows. Package uses NO KEY UPDATE; certificate joins lock the certificate only. CE-to-VA creation no longer locks CE first. Concurrent package-fence test proves the CE row remains available while creation waits. | Ordinary reads take no mutation fence. No new lock ledger or schema. |
| I3 conflicts | Reads expose identity-local conflicts and unavailable values; affected save/lock/approval actions return commercial 409 responses. No unknown consumption is silently converted to a certifiable balance. | Ambiguous evidence still requires a commercial attribution decision for the affected action. |

The two variationOnlyCertificate regressions were adapter deficiencies: the mock returned no VA rows for the new integrity query. Its adapter now supplies the actual active identity and retains the real repository confirmation/submit/lock path and non-zero historical matrix-gross rejection. An additional guarded database integration test records the single £8,500 application, confirms zero ordered works, submits and approves the £6,200 VA assessment, and freezes gross £6,200 / retention £310 / net £5,890 / difference -£2,300. No test bypass of the integrity validator is used.

N1 remains a known Phase 2A.2 correction, not a resolved issue: PA £5,000, credit -£2,000 and fresh PA £2,000 produces recognised PA £7,000 against cumulative certification £5,000. The maintained diagnostic explicitly demonstrates this £2,000 overstatement. Phase 2A.2 needs auditable retirement of the authority attributable to the credit, including signed/partial source attribution and substitution-chain handling, separately from cash reversal. Then re-certification must recognise only the required authority. Do not hide this using QS Forecast, CVR presentation or an accounting-actual deduction. No such authority-model change is authorised or implemented in this slice.

N2: package history is reused across VO lists and within approval validation/classification; no global cache or cross-tenant shared state is introduced. N3: existing Draft assessments can be re-saved against refreshed history. A Submitted assessment with genuinely changed consumption must use the existing return/reassessment workflow. Locked evidence remains immutable; already-decided certificates are not rewritten. An unresolved old formalisation/unwind must go to commercial review rather than silently changing cash or authority.

No migration, CVR/ledger formula change, cumulative assessment UI, explicit-zero support, notice lifecycle change, hosted write or email. Wave C3 remains PAUSED; Slice 4 remains deferred.

Corrective verification (runs overlap; do not add their counts): 160/160 affected server regressions passed; the latest core run passed 102/102, including consumption of late support against later direct certification in both signs. Final transitive-reversal and shared-history checks passed 2/2. The wider affected run passed 203/204: the one Payment Notice readiness adapter failure (`payment-notice-reference:tenant-a` versus `tenant-a`) reproduced identically in an isolated clean export of HEAD 171f501, 10/11 there. It is outside this correction and remains unresolved; no claim is made about the review's other unverified CVR failures. Client regressions passed 66/66; production build and diff check passed, with existing bundle-size/browser-crypto warnings. N1 is a deliberately named diagnostic of an unresolved defect, not a claim that the credit overstatement is fixed. Independent closeout is required before any commit or release; hosted UAT remains outstanding.

Intended files in this uncommitted slice (unrelated working files excluded):

- `server/services/variationCertificationIntegrity.js` (new shared evidence projection and mutation checks).
- `server/services/variationAccountAuthorityRepository.js`, `variationAccountCertificateAuthority.js`, `variationAccountCertificateAssessmentRepository.js`, `variationAccountRepository.js`.
- `server/services/variationOrderRepository.js`, `commercialEventRepository.js`, `certificateVariationWorkflow.js`.
- `server/services/paymentAuthorityRepository.js`, `paymentCertificateRepository.js`, `paymentCertificateValidation.js`, `paymentApplicationRepository.js`, `applicationVariationRepository.js`, `paymentDiscoveredRepository.js`.
- `server/test/variationCertificationIntegrity.test.js` (new), `paymentAuthorityCombinedApproval.test.js` (maintained independent challenge cases), `variationAccountCertificateAuthority.test.js`, `variationOnlyCertificate.test.js`.
- This dated UAT supplement. Master Improvement Register workbook unchanged.

### Phase 2A.1 accepted commit checkpoint - 27 November 2026

Independent closeout acceptance authorises this implementation, maintained challenge coverage and supplement to be committed and pushed only. Hold Render deployment and Netlify publication until Phase 2A.2 is completed and independently accepted. No migration, hosted configuration change or activation is authorised. Phase 2A.2 must not start until instructed; Wave C3 remains PAUSED and Slice 4 deferred. Hosted UAT remains outstanding.

Regression evidence boundaries: the corrective run's Payment Notice readiness failure was reproduced on clean HEAD 171f501 (10/11 passing), as recorded above. Claude also reported eight valuation-schedule/notice failures confirmed against clean HEAD in the earlier review; only the readiness failure was independently repeated during this corrective slice. The wider CVR ledger, selling-cost and cost-code failures from Claude's full-suite run were not baseline-verified and must remain unverified, not labelled pre-existing or resolved. The two new variation-only regressions were corrected and their submit/lock coverage retained and extended.

N1 credit-related PA overstatement remains outstanding for Phase 2A.2. Audited unwind/transfer of substituted authority also remains outstanding; the accepted containment rejects affected reversals before losing authority. Historical attribution restrictions remain identity-local, and in-flight certificates may require refresh or return/reassessment as described above. No historical certificate, locked CVR or notice evidence is rewritten by this checkpoint.

### Phase 2A.2 investigation and explicit design stop - 28 November 2026

Authorised starting point: aa86ca3f03edaaca11d69507884742e435a07863, branch buildlite-V1-1. Investigation and maintained synthetic acceptance contracts only have been added at this checkpoint. Financial implementation is NOT complete. No production calculation, authority, ledger, UI, database or migration file has changed. Master workbook unchanged. Deployment of Phase 2A.1 remains held pending completion and independent acceptance of Phase 2A.2. Wave C3 remains PAUSED; Phase 2B, cumulative assessment UI, explicit-zero support and Slice 4 remain deferred.

#### Existing methodology established

Server `cvrCloseFormulas.js` and client `cvrForecastEngine.js` agree: current cost = ledger actuals + manual accrual; recognised obligation R = max(0, commitment, certified, current cost); Uncommitted U = max(Site Start budget - R, 0); System Forecast S = R + U. Final Forecast is max(S + change exposure + Projected Adjustment, R + change exposure). Change exposure combines submitted CE expectation and VA uplift using existing identity/hold/exclude/budget-absorption rules. VA uplift currently equals the directional exposure envelope (forecast, recognised authority and locked certification) minus formal authority already in commitment; PA itself is not added to commitment. This explains why certification entering R can be added again through unchanged VA exposure. No change to the meaning of Uncommitted, fixed budget, QS adjustment/reason or locked history is authorised by this observation.

#### Initial Commercial Integrity Acceptance workbook criteria

The following are the owner's independent required outcomes, not values generated from a proposed replacement calculation. They are recorded here for the future acceptance workbook; no workbook has been created or changed. The maintained test `server/test/phase2a2CommercialIntegrityAcceptance.test.js` feeds complete synthetic sources through the production CVR close engine, variation exposure and summary calculation. TODOs are unmet acceptance criteria, not successful implementation tests.

| Scenario | Independent required EFC | Observed aa86ca3 baseline EFC |
| --- | --- | --- |
| A: no budget/commitment, variation forecast £8,000; certification £0 / £2,000 / £5,000 / £8,000 | £8,000 / £8,000 / £8,000 / £8,000 | £8,000 / £10,000 / £13,000 / £16,000 |
| B: budget/commitment/ordered certification £100,000; variation certification £2,000 / £5,000 / £8,000 | £108,000 throughout | £110,000 / £113,000 / £116,000 |
| C: budget/commitment £100,000; ordered certification £50,000; variation certification £2,000 / £5,000 / £8,000 | £108,000 throughout | £108,000 throughout; commitment currently masks the overlap |
| D: £5,000 PA-backed certification, formal £8,000 replacement | £8,000; £3,000 remaining certifiable; history unchanged | EFC £8,000; Phase 2A.1 already retains the certification/remaining-authority safeguards |
| E: £5,000 certification, formal £4,000 partial replacement | £8,000 | £9,000 |
| F: budget £100,000, commitment £90,000, anticipated variation £8,000 | QS EFC £98,000 or retained allowance EFC £100,000 | Before certification, existing adjustment -£10,000 / -£8,000 gives £98,000 / £100,000; R £90,000, U £10,000, S £100,000 unchanged |

Further acceptance remains required for positive/negative forecasts, partial/full/repeated credits, formal/additional/replacement authority, linked CE/VA and absorbed budget, multiple VAs/packages per Cost Code, accounting/accrual overlap, genuine cost floors, worksheet parity, locked history and later-period movements. These are not declared verified by the initial tests.

#### N1 root cause and proposed smallest durable representation - approval required

The existing real repository diagnostic was rerun on guarded buildlite_test: £5,000 PA, credit -£2,000, then fresh £2,000 PA leaves recognised PA £7,000 against £5,000 cumulative certification. The credit is classified as correction of prior expenditure but does not retire the corresponding effective PA. Forecast presentation must not conceal this.

Proposed additive migration, not implemented: extend the existing VA authority allocation kind/checks with a distinct `credit_retirement`. Reuse its signed amount, original-allocation reference (`reverses_allocation_id`), current approval decision-line FK, immutable actor/reason and audit structures; no parallel ledger or new financial engine. Extend the source validator so a retirement delta is bound to the current Locked credit and original PA, rather than being misrepresented as `signed_new_commercial_authority`. That decision-line field remains zero when no new authority is granted. Existing migration 038 currently requires an allocation's signed amount to equal that decision line's new-authority amount, so it cannot represent this distinction unchanged. Do not modify migration 038 or use arbitrary audit JSON as an unvalidated balance ledger. Repository migration frontier is 073; no hosted frontier was inspected.

Required database/application boundaries: retirement only against same-tenant/package/VA original PA; bounded by eligible credit and outstanding unsubstituted/unretired PA; opposite sign to that PA; append-only and replay-safe per credit decision/original allocation; package-first transaction; no cash reversal, certificate cancellation, formal VO reduction or substitution unwind. Retirements participate in effective PA and subsequent source/certification validation, with original decisions and locked CVRs unchanged. Already historical credits need separately governed remediation; no automatic backfill is proposed.

Product decision still needed for a mixed-source VA: should a credit without narrower frozen attribution retire effective PA first (chronologically, never touching substituted/formal authority), or require specific original-expenditure attribution? PA-first is a possible automatic policy, not an established repository fact. A genuine formal-source credit and a PA-backed credit can share a VA and have different effects on remaining authority. Do not silently choose their ordering. Fully substituted PA has no remaining PA to retire; the original formal commitment must remain governed independently.

#### CVR correction boundary and accounting evidence decision

The correction must remove only attributable exposure already represented in System Forecast and in the forecast floor, separately; it must not deduct all certified value or remove genuine floors. Budget headroom can mask the effect on System Forecast while certification still raises the floor, so a single blanket subtraction is not sufficient. Existing R, U, Site Start budget and QS adjustment/reason must retain their semantics. Signed, absorbed-budget and multiple-package cases need full independent proof before adopting a formula. No replacement formula is implemented or declared accepted here.

Ledger actuals currently have governed Cost Code resolution, invoice/reference text and monetary evidence, but no typed certificate/assessment/VA correspondence. Manual accrual is a Cost Code amount, also without that correspondence. The same £2,000 of stored accounting evidence can mean an invoice for an already anticipated £8,000 variation (required total £8,000) or an independent additional £2,000 cost (required total £10,000). The close engine receives identical governed facts in those two stories. Amount, supplier, Cost Code or free-text coincidence cannot establish financial overlap. The display evidence is also capped at 50 visible ledger rows and must never be used as the calculation source.

Required commercial decision: preserve a disclosed unresolved overlap for QS judgement through existing mechanisms, or authorise a separate governed attribution/reconciliation capability if automatic distinction is required. Do not infer ledger deductions, assert unknown invoices are covered, introduce procurement completion flags or release savings automatically. No existing accounting amounts were changed. Accounting fixtures verified exact retention of actuals/accrual for actuals £0 / £1,000 / £2,000 / £4,000 and £1,000 + £1,000 accrual / £10,000 + £500 accrual; these checks prove evidence preservation, not resolution of the ambiguity.

Verification at this stop: production-engine synthetic suite 16 tests, 9 passed and 7 explicitly TODO/unmet (A's three progressive values, B's three values and E). N1 real repository diagnostic passed by reproducing the outstanding £7,000 defect; it is not a fix. No full financial regression acceptance, new build or hosted UAT is claimed. STOP at the requested migration/design gate. Approval is required before writing the retirement migration and selecting mixed-credit/accounting attribution policies. No commit, push, deployment, hosted writes or emails.

### Phase 2A.2 owner decisions and local implementation - 28 November 2026

This checkpoint supersedes the design stop above. The owner approved a distinct audited credit-retirement kind and automatic, identity-local PA-first retirement for otherwise unattributed credits. Explicit original-expenditure attribution takes precedence. The owner also retained QS judgement for uncertain accounting overlap, without a mandatory ledger matching workflow. Starting commit remains aa86ca3f03edaaca11d69507884742e435a07863. Independent review and hosted UAT remain outstanding; this is not release acceptance.

Existing requirement links: VA-001 / CERT-002 / CERT-004, related CE-002 and CVR-005. The Master Improvement Register workbook is unchanged. Wave C3 remains PAUSED; Phase 2B, cumulative assessment UI, explicit-zero migration and Slice 4 remain deferred.

#### Forecast correction and numerical reconciliation

Recognised obligation R = max(0, commitment, certification, accounting actuals + accrual), Uncommitted U = max(budget - R, 0), and System Forecast S = R + U are unchanged. No new procurement classifications or CVR interface have been introduced. The existing client/server forecast calculation now reconciles identified full variation liability against the portion already represented in S. It corrects both net exposure and the forecast floor, using frozen variation identity, formal authority and certification evidence. Budget absorption applies once to the full anticipated liability; linked CE expectation/hold/exclude continues to govern. Signed omissions remain signed.

The maintained complete-engine acceptance suite now has 22 passing tests, no TODOs. All seven previously unmet assertions pass:

| Scenario | Verified local EFC / authority result |
| --- | --- |
| A: no original budget/commitment, VA forecast £8,000, certified £0 / £2,000 / £5,000 / £8,000 | £8,000 throughout |
| B: original budget/commitment/certification £100,000, VA certified £2,000 / £5,000 / £8,000 | £108,000 throughout |
| C: original budget/commitment £100,000, original certification £50,000, same VA progression | £108,000 throughout |
| D: £5,000 PA-backed certification formalised by £8,000 VO | EFC £8,000; governed expenditure remains £5,000 and remaining certification £3,000 |
| E: same certification, £4,000 partial formalisation | EFC £8,000; residual PA £1,000, no duplicate exposure |
| F: budget £100,000, commitment £90,000, forecast VA £8,000 | Existing QS adjustments -£10,000 / -£8,000 yield £98,000 / £100,000; initial R £90,000 / U £10,000 / S £100,000 remain visible |
| N1: PA £5,000, approved credit -£2,000, fresh assessment +£2,000 | Effective PA £5,000, not £7,000; original decision unchanged |

Additional maintained cases cover multiple VAs/packages on one Cost Code, signed omissions, full/partial Site Start absorption, linked CE treatment, server/client parity, worksheet/summary evidence, historical snapshots and period movements. Source facts are not rewritten by forecasting.

#### Accounting uncertainty and existing QS reconciliation

No assumption is made that certified expenditure appears in accounting. Actuals and accrual remain unchanged. With VA certification £2,000 and full forecast £8,000, actuals £0 produce EFC £8,000; actuals £1,000 / £2,000 / £4,000 produce conservative EFC £9,000 / £10,000 / £12,000 when overlap is unverified. If the QS establishes overlap, existing reasoned adjustments -£1,000 / -£2,000 / -£4,000 permit EFC £8,000. If the expenditure is genuinely additional, retain the higher forecast. Where commitment masks additional accounting expenditure, the existing positive QS adjustment can explicitly retain it (the test proves £108,000 plus £1,000 yields £109,000).

Actuals £1,000 plus accrual £1,000 are both preserved: conservative EFC £10,000, or £8,000 with QS adjustment -£2,000 for established overlap. Actuals £10,000 cannot be suppressed to £8,000: the genuine £10,000 floor remains. The existing commercial evidence contains the derived reconciliation and an accounting-overlap uncertainty explanation, even if the derived adjustment is zero. This is evidence disclosure, not automatic ledger attribution or a changed accounting fact.

#### Credit retirement, migration and immutable evidence

Additive migration `074_payment_authority_credit_retirement.sql` extends existing allocation kinds and audit actions; no new table or historical backfill. `credit_retirement` references both the original PA allocation and current approved credit decision line. Database checks enforce same tenant/package/VA, earlier original PA, opposite sign, Locked credit provenance, available unsubstituted authority, cumulative credit bounds and one delta per credit/original pair. Retirement is append-only, distinct from cash reversal and cannot be substituted as reusable authority. The test setup applies it transactionally only on guarded buildlite_test; no hosted migration has occurred. Future release follows Operations Manual section 8 Category B, subject to independent review and explicit release approval.

Routine unattributed mixed-source credits retire oldest effective exceptional PA first. Formal commitment remains unchanged. Formal-backed credits release previously consumed certification support, not the formal grant; subsequent assessments can use only genuinely available formal capacity. Partial/full/repeated positive and negative cycles, mixed sources, explicit original/formal attribution, substitution, competing approval, replay and immutable original decisions are covered. Optional existing assessment-save provenance can record explicit original assessment/source attribution in the immutable audit and frozen classification; no new mandatory user action or UI is introduced. Repeated attributed credits cannot exceed original expenditure or its explicitly identified formal-backed portion. Contradictory evidence returns a commercial 409 for the affected variation/action; read-only access remains available.

Cash reversal involving retirement evidence, and reversal of substituted PA/formal successors, remains held for governed commercial unwind. No automatic unwind or deletion of prior authority is invented. Previously approved historical credits are not backfilled: where missing retirement could overstate a new exceptional grant, the affected identity requires governed historical reconciliation. A credit lacking required frozen previous-certification evidence is also held rather than guessed. Old code does not understand retirement rows; after such rows exist, rollback requires commercial review rather than deletion of evidence.

#### Transitional and verification boundaries

Locked certificates, issued notice documents and locked CVR figures remain immutable. Existing nonempty variation-exposure submissions made under the older forecast method require the existing return/review/resubmit route before approval; unchanged empty historical exposure remains compatible. Draft assessments can be refreshed/re-saved. Already in-flight credit approvals are revalidated against live authority and frozen provenance under the package fence. No notice lifecycle, provider, email or Accounts workflow is changed.

Verification: the main affected server run passed 297/297 tests (including complete CVR engine, retirement/combined approval, Phase 2A.1 challenges, source lifecycle, snapshots, reports and movements); the focused client run passed 119/119 tests in 12 files. Production build passed with the existing browser-crypto/bundle-size warnings. Additional final authority/variation-only verification is recorded below. Test runs overlap and must not be added together. The earlier confirmed baseline notice adapter failure and unverified wider CVR/cost-code failures remain as recorded at the Phase 2A.1 checkpoint; no claim is made to have resolved or baseline-verified that wider suite.

Final extended verification passed 122/122 server tests, including authority foundation, combined approval, the genuine variation-only submit/lock path, close formulas and snapshot schema checks. After the last attribution hardening, all 11 pure retirement/source-boundary tests passed. `git diff --check` passed. These are local implementation checks, not independent review or hosted UAT acceptance.

The last targeted credit closeout also passed 14/14 selected tests, including real repository N1, repeated signed credit cycles, explicit-versus-automatic attribution, formalisation and reassessment after credit, using the final retirement implementation.

Intended Phase 2A.2 file inventory (23 files; unrelated working material excluded):

- Client: `cvrChangeExposure.js`, `cvrEngine.js`, `cvrForecastEngine.js`, and new `cvrPhase2a2Integrity.test.js` under `client/src/cvr/`.
- Migration: new `server/migrations/074_payment_authority_credit_retirement.sql` and `server/migrations/README.md`.
- Services under `server/services/`: `cvrCloseFormulas.js`, `cvrVariationExposure.js`, `cvrVariationExposureSnapshot.js`, new `paymentAuthorityCreditRetirement.js`, `paymentAuthorityRepository.js`, `paymentCertificateRepository.js`, `variationAccountAuthorityRepository.js`, `variationAccountCertificateAssessmentRepository.js`, `variationAccountCertificateAuthority.js`, `variationCertificationIntegrity.js`.
- Tests under `server/test/`: `cvrVariationExposure.test.js`, `cvrVariationExposureLifecycle.test.js`, `integrationTestSetup.js`, `paymentAuthorityCombinedApproval.test.js`, new `paymentAuthorityCreditRetirement.test.js`, new `phase2a2CommercialIntegrityAcceptance.test.js`.
- This dated supplement. Master register workbook unchanged.

No commit, push, hosted migration/configuration, deployment or email. Independent review is required before commit; hosted commercial UAT remains outstanding. Phase 2A.1 and Phase 2A.2 deployment remain held. The Master Improvement Register workbook remains unchanged.

### Phase 2A.2 targeted correction after independent STOP - 28 November 2026

This checkpoint supersedes the earlier claim that approval-time retirement covered all certification routes. Independent review correctly identified that a locked credit without a cash Payment Authority decision could retain the old PA. The CVR numerical correction passed independent commercial verification and is preserved; R/U/S, Uncommitted, QS Projected Adjustments, reporting hierarchy, period movement and locked history have not been redesigned.

**Credit-retirement lifecycle:** the common `lockCertificateInTransaction` now freezes and persists the retirement inside the same transaction as assessment/header lock, under the existing package fence. Both lock-only and combined approval use it. A subsequent cash decision reads the existing retirement; it does not write another delta. Migration 074 now adds `credit_assessment_id` to the existing allocation table: the original PA remains linked to its original decision, while retirement is directly linked to the current Locked assessment, not a credit-certificate cash decision. The replay key is tenant + credit assessment + original allocation. Same-identity, sign, original grant, available authority and cumulative credit checks remain enforced. No tables, artificial cash, backfill or alteration of old decisions are introduced.

**XREV1 maintained regression:** initial PA £5,000, lock-only credit -£2,000 => effective PA £3,000 immediately, zero credit-certificate cash decisions. Concurrent lock attempts produce one success and one conflict. Delayed cash approval and its replay retain exactly one retirement. A transaction rolled back after lock restores Submitted status and PA £5,000 with no retirement. Tenant isolation and existing combined credit/reassessment coverage remain intact. Multiple variations retire independently in both signed directions in a single lock.

**XREV5 maintained regression and explicit limitation:** VA1 prior PA £5,000, VA1 credit -£2,000, VA2 assessment +£2,000 => net £0. Without independent VA2 authority, lock returns an actionable 409 before any authority or certificate mutation. After formal CE authority £2,000 is allocated to VA2, lock succeeds with net £0, VA1 PA £3,000, VA2 CE authority £2,000 and no cash decision. Net cash is never treated as gross commercial authority. The current PA decision requires non-zero cash and cannot grant a commercial-only exceptional authority decision. Product-owner decision remains required to authorise that additional decision capability, or accept formal authority as the prerequisite for the unsupported zero-net case. No new decision type, screen or workflow is invented in this correction.

**Delayed original authority:** a credit may also reduce earlier lock-only, still-unapproved expenditure when frozen evidence proves the unsupported portion. It does not manufacture formal support or retire nonexistent PA. The frozen classification records that reduction. A later grant against the earlier unreconciled certificate is held with 409 instead of recognising the original gross PA after its expenditure was reduced. Resolving that older commercial/cash position remains a governed reconciliation decision, not an automatic historical rewrite.

**Historical disclosure:** locked credit detection no longer requires any cash/PA decision on the credit. Existing VA authority evidence shows identity-local historical exceptions; existing CVR source-provenance exceptions carry the affected assessment/certificate and reason. Read-only access and unrelated variations remain available. New affected certification/exceptional authority is held until governed reconciliation. Unknown previous/authority evidence remains unknown, not zero. Modern lock evaluation records both actual retirements and legitimate no-retirement cases. No old locked row is modified or automatically backfilled.

**Accounting warning refinement:** actuals/accrual below the unaffected non-accounting obligation no longer produce a routine overlap warning. The £100,000 commitment / £50,000 original certification / £2,000 variation / £1,000 accounting case retains £108,000 EFC (or £109,000 with the existing +£1,000 QS judgement), with no routine overlap warning. Cases where accounting can affect overlap/floors still disclose uncertainty and preserve all actual/accrual evidence. The earlier server test expectation requiring a warning in the masked case was corrected; its financial assertions were retained.

**Deployment prerequisite, not executed:** run the new tenant-scoped `server/scripts/phase2a2_predeployment_readonly.sql` through the existing SQL client before any deployment decision. It works at frontier 073 without new 074 columns, uses `BEGIN READ ONLY`/`ROLLBACK`, lists historical credit candidates without requiring PA decisions, and identifies Submitted CVRs with missing/older variation exposure submissions. Nonempty older-version submissions need the existing authorised return/reassessment/resubmission workflow. Empty historical snapshots need a live-exposure check. Do not automatically reject, modify, unlock or resubmit hosted CVRs. Hosted historical exposure and affected CVRs have not been inspected in this local correction.

**Verification:** the final affected server run passed 132/132 tests, including maintained XREV1/XREV5 equivalents, lock-only/delayed authority, supported zero-net, unsupported positive authority rejection, signed/multiple credits, original and repeated cycles, mixed formal/exceptional sources, transaction rollback, concurrency, replay, tenant isolation, read-only diagnostic execution, all 22 numerical acceptance tests, authority classification and variation-only submit/lock. The wider preceding run passed 308/309; its sole failure was the now-corrected masked-accounting warning expectation, which passes in the final run. Client regressions passed 62/62 across seven files. Production build passed with existing browser-crypto/bundle warnings. Test runs overlap and must not be added together. No claim is made that earlier unverified wider-suite failures were resolved.

Correction files reuse the 23-file Phase 2A.2 inventory above, with one added SELECT-only diagnostic SQL file. The earlier migration design and approval-trigger description are superseded by this checkpoint. Independent targeted closeout and hosted UAT remain outstanding; no commit, push, hosted migration, deployment, configuration change or email. Master Improvement Register unchanged. Wave C3 remains PAUSED; Slice 4 deferred.

### Phase 2A.2 independent closeout and commit checkpoint - 28 November 2026

The Product Owner reports independent Claude targeted closeout **GO** and authorises commit/push of Phase 2A.2 only. This supersedes the pending technical-closeout status above, not the outstanding hosted diagnostics/UAT or release hold. The accepted implementation includes retirement at Lock, consistency of combined and lock-only approval, zero-net safeguards, identity-local historical credit containment, and migration 074 compatibility/replay checks. Relevant independent XREV1/XREV5 scenarios remain maintained repository regressions, alongside the Phase 2A.1 challenge cases.

Independent commercial verification accepted the CVR numerical outcomes: £8,000 liability through progressive certification; £108,000 for the £100,000 subcontract plus £8,000 variation; £128,000 with £120,000 budget headroom; £112,000 with £104,000 partial headroom; partial/full formalisation without duplicate exposure; signed omissions; multiple variation/package and absorbed/linked CE cases. Existing QS adjustments can reach £98,000 or £100,000 in the £100,000 budget / £90,000 commitment example. Uncommitted, QS ownership of EFC, source accounting and locked figures remain preserved.

Confirmed baseline evidence: Claude's original Phase 2A.2 review ran the CVR period/evidence suites at 98/100 and reproduced both `cvrCommercialHierarchyAuthority.test.js` failures at committed baseline aa86ca3. They are confirmed baseline failures, not fixes or regressions attributed to this slice. Earlier Phase 2A.1 baseline-confirmed notice adapter/valuation failures retain their separately recorded provenance; wider unverified CVR/selling-cost/cost-code failures are still unverified. The correction's own obsolete warning expectation was fixed and passed the final affected run; it is not labelled pre-existing.

Accepted limitations and future requirements (existing related IDs CERT-002 / CERT-004, VA-001, CE-002 and CVR-005; no replacement IDs):

- **Commercial-only exceptional authority without cash:** unsupported positive assessments cannot be netted away by credits. A zero-net certificate can lock with independent formal authority, but exceptional PA without cash needs a separately approved commercial-only decision capability. No artificial cash authority or new workflow is added now.
- **Governed historical credit reconciliation:** no automatic backfill or rewrite. Historical ambiguous/missing retirement and delayed original grants after credits require identity-local commercial reconciliation. The read-only diagnostic identifies candidates; those rows remain evidence for review, not instructions to mutate them.
- **Audited unwind of substituted authority:** remains future work. Affected reversals stay held before governed authority is lost; no deletion, negative replacement or guessed restoration is introduced.
- Accounting/variation matching remains explicit QS judgement where stored facts do not establish overlap. Cost-code aggregation masking is outside scope. No CVR interface or procurement reclassification is introduced.

Hosted prerequisites remain outstanding: execute the read-only diagnostic for every hosted tenant, identify affected Submitted CVRs, and agree any existing governed return/reassessment/resubmission actions before deployment. Do not automatically reject or unlock anything. Hosted commercial UAT, migration 074 and Render/Netlify release are **not authorised by this commit checkpoint**. No hosted diagnostics have been executed locally.

The exact pre-074 Render Shell command below embeds the two SELECTs from `phase2a2_predeployment_readonly.sql`; it does not depend on that un-deployed file existing on Render. It uses the deployed `pg` package and Node built-ins, checks `buildlite_pilot`, reads all `clients` rows (including inactive tenants), and executes every tenant's queries within one repeatable-read, read-only transaction. It emits tenant IDs, candidate evidence and Submitted-CVR actions, never connection URLs/tokens or record descriptions. It does not import application initialisation, run migrations or enable notice automation. No deployment is needed to run it from `/opt/render/project/src/server`.

```bash
node -e 'const {Client}=require("pg"),q=JSON.parse(require("zlib").gunzipSync(Buffer.from("H4sIAAAAAAACCrVWa2/iOBT9K1a1ksksjVrtN6YgsTSjsmKgAnaq1WRkGee2eBvsrB+Z6b8fOTZJyEDLjLR8Cn7cxznH997PFw/T9R1iCjJuNBqvUC8VaJXMkska0ZhnfRqznIMwpPouKHumT+D/MFCGP3JGTVgoqeLUcCkIZUxad8nAzu2lAoUfO7gm7G4Dqk9jzZ8EZIRZpZwzqjVovQNhnFMFJZdWk3ATMkINySV7btmlsZZWMSDUmq1U3LwQLWiht9JcjnC9OMmp1t47lwK7jNnBUirQh+XiI9pn+mNO7fibODWiqUB/Labz+mpBX9xO+4JGDC3mDoQ9qMMWwGg8v0Us9osH4KYCPdwlywS1Tg9/ux4MrA3XaKwNNVYPsQMGMhyMdVZTEfWRwxO+dth+10eT8SqpEH24S+boNOxoukLzv2cztHbncPegB5JYQUvKc7rJATdWD9G+HI0wPD4CM7yEe4/XeM8V7vhpmN0ooM+Z/HrESTJbJQhvuTZScUZzcj8mXt5EwX+WK9BEgeEKKm48FBgl81uHh/9LFFDdSCG8jpqDyWI8S1aTpPdjLv7osraflDS31e4nUNopro9xdDMKdDSR1QGV1z4Px16vd5qDm9FVdebkw7kZXTWvoz76isXoZlSdOGkx6tjr/QqXLRsILZao91NWosFA2B0ozoZXB5bOiWkCR6S1WL4myU/yjQzqPOhG92phnBtFk07/Kvr9rOvtiA6uRzcuhFfojaIu9hXdv4h/NLx8Qy21P8fyGcXkJ9V87PVJpVzgUiwe7xWXatIuSJ7AxfqoDP9vKKJURKkIpdaV7BVq9l2HbHXWTl890i/PaLSnG+or7fSg/DW2eiHuylXvXfRWh2wKNbUZN4jaBu7Qxmyrj3mvnTZIbUwrKof4oEhmuE1dOJmBoTxvCvC4znaa4b19ng0GBr6ZyBf6uuJWMRIQRnHQqahyCx1ysbxNlujPf9AJdgIdPHt/0b8IIBWxp7cAxWVWURtnUEIui5rrOGw+w0tfx4zmzOYewtK3iQZ715N959TO8GFHDHztuNZcPBFtN9WnFARKnoFggA+rVTB0xOMQl5TAtwKYgcx9SG0VkPIPHHztlbQDs5VZaJwkDF2PCvRWgNbH/P2rpdgQqhR9ITmIJ7NtKqXej22tYc1pWeM+/vwFDwbV5SgaXoUwYFe0RjvCtsCeSc5LqGPuhOAHAgXGKlEp20mDKKjAqoeCrB4BMihy6Qc3L8AgCVYq4mnTqEjFLPmw9uPebLxOluNZe5ZyMjlCaidV1LHbekk1/g2lGpX1BFK2Xk/ReThlXCtvWGmxFjE1xqEXVItuk9UEzaYfp2t0nYoIaTeZGmUhFd5LcWrWLOqp0oNoqlfZPJbX9P7+4st3pYIsmnUMAAA=","base64")).toString("utf8")),c=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==="true"?{rejectUnauthorized:false}:false,connectionTimeoutMillis:10000,statement_timeout:30000});(async()=>{try{await c.connect();await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");const i=(await c.query("SELECT current_database() AS database,current_setting($1) AS read_only",["transaction_read_only"])).rows[0];console.log(JSON.stringify({...i,deployedCommit:process.env.RENDER_GIT_COMMIT||null}));if(i.database!=="buildlite_pilot"||i.read_only!=="on")throw Object.assign(new Error(),{code:"WRONG_TARGET"});const tenants=(await c.query("SELECT id FROM clients ORDER BY id")).rows;for(const t of tenants)console.log(JSON.stringify({tenantId:t.id,historicalCreditCandidates:(await c.query(q[0],[t.id])).rows,submittedCvrs:(await c.query(q[1],[t.id])).rows}));await c.query("ROLLBACK");console.log(JSON.stringify({ok:true,tenantsChecked:tenants.length,readOnly:true}));}catch(e){await c.query("ROLLBACK").catch(()=>{});console.error("STOP: "+(e.code||"DIAGNOSTIC_FAILED"));process.exitCode=1;}finally{await c.end();}})();'
```

Commit/push only. Preserve unrelated working material and the Master Improvement Register workbook. Do not deploy/migrate or start Phase 2B. Wave C3 remains PAUSED; Slice 4 remains deferred.
