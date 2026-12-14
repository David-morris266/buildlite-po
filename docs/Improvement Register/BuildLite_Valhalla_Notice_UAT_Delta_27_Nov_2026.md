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

### Phase 2B design gate and reported hosted findings - 29 November 2026

The Product Owner reports Phase 2A deployed at 72f8d18583b532e46a04a9bd43fb58170d47eec9 / frontier 074. Welford Road PO S0017: original subcontract £10,000; VA-0001 forecast/certified £2,000; VA-0002 forecast/certified £1,000; VA-0003 forecast £8,000 and previously certified £1,500; package EFC £21,000. Certificate 3 increased certification without increasing EFC. These are owner-reported hosted results, not a fresh hosted inspection by this session. Hosted acceptance of certification exceeding the original commitment remains outstanding.

Certificate 4 remains Draft. Its cumulative VA-0003 application claim is £8,000, but a proposed further £6,500 assessment is blocked by the older recorded contractor position £1,500. Repository evidence confirms that `assertCeiling` separately tests the recorded contractor position and assessed forecast. Existing audited contractor-position reconciliation exists, but current separate claim/reconciliation/assessment actions are too cumbersome. Saves also relocate rows and jump the viewport. Phase 2B therefore proposes a cumulative editable certificate table, an atomic claim/position/assessment save and compact VA register; implementation and explicit-zero migration remain subject to owner design agreement.

Pending forecast finding: the owner reports VA-0001/0002 known PA/certification £3,000 was not included in Change Exposure until forecasts were assessed. Repository evidence confirms pending non-VO forecasts produce `forecast_unassessed`, null effective exposure/uplift, and are skipped by change-exposure assembly. Known certification may already contribute to System Forecast; this must not be counted twice. Design must retain unknown final liability while exposing the known minimum through existing evidence and preserving Phase 2A.2 overlap/absorption semantics. No formula change has been implemented or approved at this checkpoint.

Further owner-reported UAT findings retained for later polishing and register reconciliation:

- UX-002: certificate workspace stale after Certificate 3 approval; F5 refreshed it.
- CVR Storyboard too narrow and vertically stretched; movement explanation does not reconcile visible commitment/exposure movements; Projected Adjustment alignment poor.
- Locked CVR Summary PDF export unavailable.
- Automatic notice preparation wording misleading after successful preparation.

No broader Storyboard, PDF, notice or Accounts correction is included in this design gate. Master Improvement Register unchanged. Only this supplement is updated; no application/migration implementation, commit, push, deployment or hosted writes. Product-owner design and explicit-zero migration approval are required before implementation. Wave C3 remains PAUSED; Slice 4 deferred.

### Phase 2B approved local implementation - 29 November 2026

The Product Owner subsequently approved the cumulative table, atomic row operation,
continuous creation, disclosed contractor-position reconciliation, compact register,
pending-forecast minimum and additive migration 075. This checkpoint supersedes the
implementation hold in the preceding design entry only. Independent technical review
and hosted acceptance remain outstanding; no release is authorised.

**Routine workflow:** Stage 3 now edits cumulative application claim and cumulative
QS assessment, carries prior evidence and derives signed current values on the
server. Claim-only evidence stays unassessed. Explicit rejection, no current draw,
withdrawn draft and signed correction retain distinct intent. Fully agreed and
unchanged routine rows receive meaningful automatic basis evidence; material
assessment differences, rejection, signed corrections and cancellation of a valued
draft require reasons. Existing caps, permissions, application provenance, package
fencing, frozen history, credit retirement and commercial conflict rules remain.
Unsaved/uncertain rows prevent accidental certificate submission and navigation
protection remains available without adding routine confirmation steps.

**Atomic save:** one database transaction includes a new VA identity where needed,
current-revision claim and match, disclosed upward signed contractor-position
reconciliation and assessment. Existing quotations remain immutable; a partial
payment claim does not reduce the quotation, agree final entitlement, change the QS
forecast or create formal commitment. The existing application-variation audit owns
the tenant-unique request receipt because an unassessed claim must also be replay
safe. Same-request recovery returns the original operation; changed payload/context
is rejected. Uncertain responses require explicit recovery, never automatic POST
replay. A committed save followed by refresh failure is disclosed and verified with
reads before another write. Independent issued VO sources remain available without
requiring a CE. Existing unmatched-line recovery is retained as advanced evidence.

**Migration 075:** the existing assessment table gains typed decision evidence and
checks for meaningful explicit zero/frozen arithmetic; the existing claim audit gains
a request UUID/index. No new authority table or financial decision type. Historical
nonzero rows keep their intent, and immutable certificate snapshots are untouched.
The migration frontier was confirmed at repository 074 before creating 075. Local
guarded buildlite_test execution/replay and isolated transactional-schema rehearsal
passed; no hosted migration occurred. The shared withdrawal UPDATE's ambiguous
version column was corrected during regression testing rather than dismissed as a
baseline failure.

**Numerical acceptance:** the production authority/CVR path proves VA3 prior
certification 1,500, cumulative claim/assessment 8,000 and current assessment 6,500.
Package certification moves from 4,500 to 11,000; original commitment stays 10,000;
EFC remains 21,000. Stage 1's single overall application is unchanged. Original
quotation evidence survives the disclosed position revision. Independent pending
minimum tests cover no budget (3,000), original commitment 10,000 plus minimum
3,000 (13,000), budget headroom absorption (13,000), certified overlap (13,000),
fully absorbed exposure (3,000), and signed minimum -2,000. Final QS forecast remains
null/pending, contractor claim is not a forecast, and Uncommitted remains budget
less recognised obligation floored at zero. Complete-engine overlap, accounting
judgement, authority and lifecycle regressions remain passing.

**Compact presentation:** seven-column certificate table and compact VA register;
forecast edits in context, authority/provenance controls lazy and secondary. Stable
local keys preserve new rows through canonical identity assignment. Save feedback,
per-row conflicts, provisional versus saved totals and stale-revision protection are
explicit. Browser verification used fictional local fixtures, not hosted records:
40 rows in each table, widths 1280/1366/1600, 100% and 80%-equivalent viewport/scale
(12 layouts), no page/table overflow. A lower-row save retained scroll 3277, row top
308.9375, focus on the following row, its unsaved 2,000 input and all 40 rows.
Validation failure retained input. Screenshots retained outside Git in the local
temporary evidence folder `buildlite-phase2b-np0p0I`.

**Final verification:** 203/203 affected server tests, including migration replay,
real submit/lock/approval, permissions, tenant separation, maintained authority
integrity and complete-engine cases; 140/140 client tests across 11 files plus the
added submission guard regression (19/19 in its file, overlapping the prior run).
Production build passed with existing browser-crypto/bundle-size warnings. Test
counts overlap and must not be summed. No claim is made that previously documented
wider-suite unverified failures or confirmed baseline failures have been resolved.
Final whitespace diff check is part of the local handoff.

**Remaining release/UAT boundaries:** exposure calculation version is now v4;
existing read-only predeployment diagnostic identifies nonempty older Submitted CVRs
for governed return/reassessment/resubmission. No hosted diagnostic/action was run.
Pending final forecast remains a CVR close blocker despite the recognised minimum.
Missing historical individual claim evidence remains unknown; it is not inferred
from certification. Formalised-PA unwind, identity-local historical conflicts and
commercial-only zero-cash authority limitations from Phase 2A remain. Existing
notice functionality/dispatch safeguards and locked CVRs are preserved. Product-owner
hosted acceptance, including the actual Certificate 4 operation and 30-40 variation
workflow, remains outstanding. Broader freshness, Storyboard/PDF and remaining
polishing findings above stay deferred. Master Improvement Register unchanged.
No commit, push, hosted writes, emails, deployment, Phase 2C or Slice 4.
Wave C3 remains PAUSED.

#### Phase 2B local review file inventory

The intended Phase 2B files (not staged) are:

- Client API: `client/src/api/paymentCertificates.js`, `client/src/api/variationAccounts.js`.
- Client workflow: `client/src/components/CumulativeCertificateVariations.jsx`,
  `LegacyCertificateVariationEvidence.jsx`, `PaymentCertificateVariationsWorkspace.jsx`,
  `PackageVariationAccount.jsx`, `PaymentCertificateDetail.jsx`, and
  `client/src/styles/po-module.css`.
- Client CVR parity: `client/src/cvr/cvrChangeExposure.js`, `cvrForecastEngine.js`.
- Client regressions: `CumulativeCertificateVariations.test.jsx`,
  `PaymentCertificateVariationsWorkspace.test.jsx`, `PackageVariationAccount.test.jsx`,
  `PaymentCertificateDetail.test.jsx` in the components directory, and
  `client/src/cvr/cvrPhase2a2Integrity.test.js`.
- Server API/workflow: `server/routes/packageRoutes.js`,
  `server/services/cumulativeCertificateVariations.js`, `certificateVariationWorkflow.js`,
  `variationAccountCertificateAssessmentRepository.js`, `variationAccountRepository.js`,
  `paymentCertificateSourceAuthority.js`.
- Server CVR: `server/services/cvrVariationExposure.js`, `cvrChangeExposure.js`,
  `cvrCloseFormulas.js`.
- Server regression/setup: `server/test/cumulativeVariationMigration.test.js`,
  `paymentAuthorityCombinedApproval.test.js`, `phase2a2CommercialIntegrityAcceptance.test.js`,
  `integrationTestSetup.js`.
- Migration/operations evidence: `server/migrations/075_cumulative_variation_assessment.sql`,
  `server/migrations/README.md`, `server/scripts/phase2a2_predeployment_readonly.sql`
  (current-method comparison advanced to v4), and this dated supplement.

The pre-existing order-matrix test, package identity helper, Carpentry workbook and
other unrelated working material are excluded and preserved. Temporary browser
harnesses, screenshots and run logs were moved outside the Git tree after verification.

### Phase 2B targeted correction following STOP review - 29 November 2026

The earlier local GO-for-review checkpoint is superseded by the Product Owner's
reported independent STOP and the targeted corrections below. Certificate 4 and
pending-minimum commercial reconciliations were independently accepted according to
the owner's instruction; these calculations remain protected by maintained tests.
The full Claude report and original R1-R6 challenge source have not been supplied
at this checkpoint. Equivalent challenges for the supplied findings are maintained,
but exact correspondence with those six external cases is not claimed.

- **H1:** network failure, incomplete success bodies and uncertain HTTP 502/503/504
  retain the original request UUID, exact submitted payload and original draft
  snapshot. Explicit recovery replays that identity, not later input. Even a 403/409
  on recovery cannot prove the original uncertain transaction failed and cannot
  clear its identity. Database tests recover an already committed operation without
  another VA, claim or assessment; concurrency/replay remains covered. A genuinely
  new request may legitimately create another variation with identical wording and
  amounts; identity is never inferred from those attributes.
- **H2:** unassessed cumulative QS input is blank, not prefilled from certification.
  The API likewise returns null assessment-to-date without a saved decision. A
  claim-only edit omits assessment intent; existing saved decisions are not silently
  revised. Previous certification is displayed separately. Entering cumulative QS
  value or choosing an explicit rejection/no-draw establishes deliberate intent.
  A material claim/no-draw difference needs a real reason. The Certificate 4 claim
  can open at 8,000 while the QS field remains unassessed; entering 8,000 deliberately
  still derives current 6,500 against previous 1,500.
- **M1:** direct VO candidates are restricted to genuinely independent sources.
  Normal-source/CE-linked documents and explicit CE-linked lines cannot be used to
  bypass attribution review. A database-backed two-line normal-source CE/VO case
  remains review-required and rejects forged direct-line selection before creation.
  Independent direct VO assessment remains covered and usable. Read-only access is
  preserved; ambiguous linked attribution needs the existing commercial review.
- **M2:** shared legacy assessment save now checks permission and required signed
  amount/basis before opening a connection or transaction, restoring its regression
  contract. The normal-source candidate test no longer acquires a spurious undefined
  direct identity from an older query adapter. All original assertions in the five
  assessment-save contract tests and three authority-candidate tests pass unchanged;
  no fixture was weakened. Exact mapping to the review's three unnamed failures
  awaits its full report rather than being asserted without evidence.
- **L1:** both minimum exposure and uplift are withheld for ambiguous package/item
  cost-code mapping, consistently with assessed exposure. No amount is attributed
  to the wrong CVR code; existing actionable mapping disclosure/close blocking stays.
- **L2:** the original pending draft and later edits are distinct. Recovery compares
  against the original submitted draft, preserves later input, keeps the same row,
  rebases only its evidence token, and requires a subsequent explicit save of those
  edits using the recovered canonical VA. Input focus and DOM identity are tested;
  save feedback explains that later edits await recovery.
- **L3:** POST route requires existing claim-create or assessment mutation authority
  before authorisation auditing. Service rejects view-only/foreign-tenant writes
  before connecting. Relevant create, assess, position-reconcile and source-allocation
  permissions are checked for the whole operation. Receipts record required grants;
  replay revalidates those current grants while preserving the original result and
  authenticated creation audit. Revoked grants never cause a fresh write or receipt.

**Authority versus pending minimum:** valid formal additional authority may exceed
certification and remains evidence of minimum liability. Exceptional PA is currently
certificate-backed; unexplained signed excess over corresponding locked certification
is exposed as `payment_authority_certification_review`, not treated as a new
commercial-only commitment. Original amounts, decisions and certification remain
visible. Pending minimum/uplift is withheld for that identity; CVR submission is
blocked through the existing exception mechanism, with actionable original-decision,
credit and substitution review wording. Assessed financial forecast values are not
rewritten to hide the defect. Valid PA/certification and all accepted Phase 2A/2B
numerical outcomes remain unchanged. No historical correction is automated.
The check explicitly allows opposing signed formal authority rather than comparing
exceptional PA with net certification alone: PA +5,000 / formal -3,000 / certification
+2,000 and PA -3,000 / formal +8,000 / certification +5,000 are legitimate mixed-source
positions. Both retain their correct minimum without an authority-inconsistency flag.

**Deployment preparation only:** new
`server/scripts/phase2b_predeployment_readonly.sql` uses the existing psql client:
`psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -v client_id=<authorised-tenant-uuid> -f server/scripts/phase2b_predeployment_readonly.sql`
(use the appropriate server-relative file path in Render Shell). It is a
`BEGIN READ ONLY`/`ROLLBACK` diagnostic, works at frontier 074 before 075, and reports
Draft/Submitted matched claims without assessments, previous-claim discrepancies or
unknown prior evidence, unmatched current-revision claims and affected Submitted CVRs.
Repeat only for authorised tenants. It returns evidence IDs, not record descriptions
or credentials. It has been exercised against tenant-isolated local fixtures, not
hosted data. No automatic rewriting, rejection or reassessment is authorised; preserve
the actual hosted Certificate 4 draft.

**Verification:** the affected complete server run passed 243/243, including the
additional CVR-review blocker assertion; the focused no-database run passed
46/46. Client regressions passed 155/155 across 12 files, including HTTP gateway,
incomplete response, revoked-permission recovery and later-edit retention tests.
Production build and whitespace check passed (existing bundle/browser-crypto warnings
remain). The 40-row fictional browser workflow was rerun for both tables at
1280/1366/1600 and 100%/80%-equivalent viewports: 12 layouts, no overflow, unchanged
scroll 3277/row top 308.9375, following-row focus and unsaved 2,000 retained, validation
input retained, no browser errors. Run counts overlap. Evidence stays outside Git.

Additional intended files beyond the preceding inventory are
`client/src/api/paymentCertificates.test.js`,
`client/src/cvr/cvrSubmissionBlockerPresentation.js`,
`server/services/cvrVariationExposureSnapshot.js`,
`server/test/cumulativeVariationPermissions.test.js`,
`server/test/cvrVariationExposure.test.js`,
`server/test/cvrVariationExposureLifecycle.test.js`, and
`server/scripts/phase2b_predeployment_readonly.sql`.
All previously listed new implementation/migration/tests remain required for any
eventual reviewed commit. Corrections require no further migration beyond 075.

Targeted independent closeout, exact R1-R6 review mapping and hosted UAT remain
outstanding. No commit, push, hosted diagnostic/migration, configuration change,
deployment or email. Master Improvement Register unchanged. Unrelated files preserved.
Wave C3 remains PAUSED; Phase 2C and Slice 4 deferred.

### Phase 2B independent closeout and commit checkpoint - 29 November 2026

The Product Owner reports independent Claude targeted closeout **GO for commit and
Category B deployment preparation**. H1/H2/M1/M2/L1/L2/L3 are independently verified
resolved; R1-R9 challenge scenarios completed; 327/327 affected server and 95/95
affected client tests passed. Pre-075 diagnostic compatibility and preservation of
the hosted Certificate 4 draft were independently verified. This supersedes the
earlier pending technical-closeout/exact-challenge-mapping status. These are reported
independent results, not additional hosted inspection or tests run by this session.

Accepted reconciliation: VA-0003 previous 1,500 / cumulative 8,000 / current 6,500;
package cumulative certification 11,000; formal commitment 10,000; EFC 21,000.
The pending-forecast example produces minimum EFC 13,000 without asserting a final
QS forecast or changing Uncommitted semantics. The earlier 40-row browser verification
and maintained local regressions remain evidence, not a replacement for hosted UX UAT.

**Independently reviewed limitations retained for Improvement Register closeout:**

1. New unlinked variation retry protection depends on retaining the original request
   ID and submitted payload. A fresh request ID represents a genuinely new operation;
   descriptions/amounts are not a duplicate-identity key.
2. Permanent retry conflicts may require a page reload to recover the saved position.
   Retain/recover the original request outcome before deliberately creating further
   evidence; this does not authorise blind recreation or historical rewriting.
3. Revising a claim on an already-assessed row does not automatically revalidate the
   existing assessment reason against the revised claim. Claim revision remains
   distinct from a new QS decision; review material changes deliberately.
4. Unexplained historical excess Payment Authority may block CVR close. At independent
   closeout no dedicated pre-deployment listing existed for this condition. The
   consolidated read-only command below now screens it using existing deployed
   source/projection readers; incomplete attribution is explicitly review-required,
   not a reliable excess or an assurance that no conflict exists. No dedicated
   reconciliation workflow or historical correction is introduced.

**Authority:** commit/push the intended Phase 2B files only. No deployment, hosted
migration, configuration changes, email or in-flight rewriting. Preserve the actual
Certificate 4 draft and immutable historical evidence. Migration 075 remains Category B
under Operations Manual section 8; this is preparation, not execution approval.
Master Improvement Register workbook unchanged. Do not start Phase 2C or Slice 4.
Wave C3 remains PAUSED.

**Consolidated hosted diagnostic:** execute the following single command from
`/opt/render/project/src/server` in the existing Render Shell. It embeds the reviewed
SQL rather than depending on undeployed files, checks `buildlite_pilot`, establishes
one repeatable-read read-only transaction, and includes every `clients` row, including
inactive tenants. It reports deployed SHA and migration frontier. It does not import
application startup, call init/migrations, change automation flags or print secrets.

The excess-PA screen uses the existing pre-075 `loadVariationExposureFacts` and
`buildProjection` readers, allowing signed opposing formal authority rather than
naively comparing PA to net certification. It does not substitute summed VA rows for
the shared certification history. Missing/conflicting provenance is labelled
`source_attribution_review_required`; reliable unexplained excess is labelled as
blocking the affected CVR close. Effective historical credit conflicts and broader
frozen credit candidates are separate outputs. All results require commercial review;
no historical or in-flight evidence is changed.

Draft claim-only/unmatched/missing-prior-claim rows are ordinary workflow findings,
not blanket deployment blockers. Submitted claim/provenance discrepancies need QS
review before further certification. Effective credit/PA conflicts affect the relevant
identity/action. Nonempty older-version Submitted CVRs require the existing governed
return/reassessment/resubmission route before release; missing/empty snapshots require
review, not automatic changes. Resolve actual affected blockers, not every expected
Draft finding. Certificate 4 is expressly preserved.

The command was exercised locally with a guarded read-only buildlite_test variant,
using the committed 72f8d185 source loader rather than the new calculation code. It
completed across all 651 local test tenants. This proves command execution/reader
compatibility, not hosted results or a fresh restore. The hosted command below keeps
its buildlite_pilot guard. No hosted diagnostic was run by this session.

```bash
node -e 'const {Client}=require("pg"),q=JSON.parse(require("zlib").gunzipSync(Buffer.from("H4sIAAAAAAAACu1YW2/bNhT+K0QwQFbnCgmwJ8M24Dkq6sGNA9trN9QFwVAnMReZ4kjKaf79QFIXSpbttMuwl/pJ5uXwXL7znUN+vvg0W79HVELCtEKTFeptOFrF83i6RiRiSZ9ENGXANbbfgtBH8gDuDwWp2T2jRBcDeyIZ0SzjmFCa5WaThp2Z23BU/GhjG893dyD7JFLsgUOCaS6lOYwoBUrtgGtzqIQ9y3KFi52QYKJxmtFHTy6JVJZLCpjkeptJpp+x4kSobabfjoNqcJoSpdzpLOOBsZg2hjYcvVsuPqDS0kObfP1rPRUiG45+W8xuqq2CPJsZf4NCFC1ujBNKp448B6PJzTWikRtsOHfD0af38TJG3urRT1eDQZ4X20ikNNG5GgXGMZAEhbDW6IaHfWT8CU+taL/po+lkFVuPfnof36DjbkezFbr5fT5Ha7MuaC90jsQ5J3vCUnKXQlBLbXr77XgcwP09UM32cOv8NSljFbTOqSN7J4E8JtlTxyHxfBWjYMuUziSjJMW3E+zgjSX8nTMJCkvQTIKNjXNFgOKba+MP9xdLIKqGQpEdVQymi8k8Xk3j3qEtbumykh/vSZrb2Y8glUFcPwjC4bgIR61ZpdD+ytlhotfrHY/BcHxp1xxNnOH4ss6OaukJieFwbFcclRi25HXYfz6WngyEFkvU+yYp4WDA8x1IRkeXDUkv0WkKHdBaLE9B8mN2xoLKDnKnehUwXqpFbU7/Mvz5Rdt9jRrbw6FR4UR4w7Dtexvu7/R/OHp7Bi3VeSbKLyCTb0RzV/ZlUhrFM764v5Usk1OfkFwAF+tOGP7Xrgg3PNzwgmoNZa9QPW8qpFdZW3W1o16+oNAeL6gnymmD/mpZvUJve1TvTXiuQtZETfKEaUTy2t1FGcu9OuZObZVBkkfEhnIUNEgyCfzQFSsT0ISlNQFPKmtnSVDKZ8lgoOGrDh3RV4xrdcTAtWSgNtzaVlTIxfI6XqJf/0RHolOEgyUX/YvSRxFLUDuCft/U2QCVdbr2ORHCSCJCpGVBNT2WEJHRzZSScm9qT0wJ2+GUcWigID3Rk6URzXd5Sgy6sd1f7wt2RNOtwY+V+8T0Nst9FAXtUtmARHfns+G2PVL5Hc24loTqaqFnpjI2mybJ2FqDxGuZNtzF3cw3HD2yzi/nys5HAs1kYoHzkvM9PBt3KpQaZVK/Y/MVK5RJo2akRkX83NzRIDQpyeUGPdbilSBBs5tekEhyr4N+oPK7HdMakiAsVDHy4j9mq/WqzNurf9PSdjSetJ2rXXFwWHLTR+0fnfKN39YOx4EBYSLJEzeWVpl5PrdMfrxafnanpZdvB7l4OgVrMm4moDDlywizH7gp0k22s7dYWsId1/O1WNPhl919cUC7l6+Pgz1LgFM4bLKrn+u2m0bghCkqQRBOn11j/YMqXp0q5vG7tbttzifreDmZ+1c5YWDYF4cEX95ovtUukZZ327MREcT4QPh0IdIWXwjzsmCGm4540f1Z2Au08ElStK/Qwt6hxdFLtK/QAZmJ1GODkU8NBvrFiu8itGr/wa28HD5knmHXYOnEDth6LUvnzut4Ne0L0m4iivE0ohKIth1hNcQS+4nmsw+zNbra8NCRh4mDljm8Vt3qHVDSYonaDDkcd5Pf/1gSXqdlO9mN5bzsx3zhdtWPRsxP3iPc+loQPUfPlpq/G4cWPQIkyxJb5aME9pBmoroiRsXkIzz3VURJSi1gjKvc61JXoVeHRb5AzI4pxfgDtnYqi8+y5LfKfCGo48RRsCcYvgqghjXgq8hULgHvfwmKs8oL6A70NkuK9zZcvNXeS1BbDkp1nfeXyvgdJlKSZ5wCf9Db+oFFla+93huvCYQK+sHnL8FgYDeH4eErkdMKdsJ7IMZ0C/QRpyb1ShM6Gx0JOpfcppppkrEEh5HyaTFx/U4CIs0KPFP3qOweEvcSuxAqJM7UcAOZjgC3zEYtuV7OVLGow6vQvqqBe7+AtrJoH1UoHFlQVpAmWhvX+VXDrwuqXRPEsYSrWaHOMi91TmL/4ss/dCy+ebcYAAA=","base64")).toString("utf8")),c=new Client({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==="true"?{rejectUnauthorized:false}:false,connectionTimeoutMillis:10000,statement_timeout:30000});let connected=false;(async()=>{try{if(!process.env.DATABASE_URL)throw Object.assign(new Error(),{code:"DATABASE_URL_MISSING"});await c.connect();connected=true;await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");const i=(await c.query("SELECT current_database() AS database,current_setting($1) AS read_only",["transaction_read_only"])).rows[0];console.log(JSON.stringify({...i,deployedCommit:process.env.RENDER_GIT_COMMIT||null}));if(i.database!=="buildlite_pilot"||i.read_only!=="on")throw Object.assign(new Error(),{code:"WRONG_TARGET"});const ledger=(await c.query("SELECT filename FROM schema_migrations ORDER BY filename DESC LIMIT 1")).rows;console.log(JSON.stringify({migrationFrontier:ledger[0]?.filename||null}));const {loadVariationExposureFacts}=require("./services/cvrVariationExposure"),{buildProjection}=require("./services/variationAccountAuthorityRepository"),tenants=(await c.query("SELECT id FROM clients ORDER BY id")).rows,p=v=>Math.round(Number(v||0)*100);for(const t of tenants){const found=[];for(const sql of q)found.push((await c.query(sql,[t.id])).rows);const authority=[],creditBlocks=[],devs=(await c.query("SELECT DISTINCT development_id FROM packages WHERE client_id=$1 ORDER BY development_id",[t.id])).rows;for(const d of devs)for(const f of await loadVariationExposureFacts(c,t.id,d.development_id)){const projection=buildProjection({item:{id:f.variationAccountItemId},allocations:f.provenance.allocations,substitutions:f.provenance.substitutions}),pa=p(projection.effectivePaymentAuthority),cert=p(f.cumulativeLockedCertification),opposition=projection.allocations.filter(a=>["commercial_event","variation_order_line"].includes(a.sourceType)&&Math.sign(p(a.effectiveAmount))===-Math.sign(pa)).reduce((s,a)=>s+p(a.effectiveAmount),0),capacity=cert-opposition;for(const x of f.historicalCreditExceptions||[])creditBlocks.push({packageId:f.packageId,variationId:f.variationAccountItemId,assessmentId:x.assessmentId,certificateId:x.certificateId,unretiredAmount:x.unretiredAmount,reason:x.reason});if(pa&&(capacity===0||Math.sign(pa)!==Math.sign(capacity)||Math.abs(pa)>Math.abs(capacity)))authority.push({packageId:f.packageId,variationId:f.variationAccountItemId,effectiveExceptionalPA:pa/100,lockedCertification:cert/100,opposingFormalAuthority:opposition/100,classification:(f.exceptions||[]).includes("incomplete_source_provenance")?"source_attribution_review_required":"unexplained_excess_PA_blocks_affected_CVR_close"});}console.log(JSON.stringify({tenantId:t.id,historicalCreditCandidates:found[0],effectiveHistoricalCreditBlocks:creditBlocks,exceptionalAuthorityReview:authority,matchedClaimsWithoutAssessments:found[1],previousClaimReview:found[2],unmatchedClaims:found[3],submittedCvrs:found[4]}));}await c.query("ROLLBACK");console.log(JSON.stringify({ok:true,tenantsChecked:tenants.length,readOnly:true,interpretation:"Draft claim-only/unmatched/prior-claim-unavailable findings are expected workflow, not deployment blockers. Submitted discrepancies require QS review before advancing. Effective historical-credit blocks and reliable excess PA require identity-local commercial review. Nonempty older-version Submitted CVRs require governed return/reassessment/resubmission before release. No findings authorise automatic rewriting."}));}catch(e){if(connected)await c.query("ROLLBACK").catch(()=>{});console.error("STOP: "+(e.code||"DIAGNOSTIC_FAILED")+(e.position?" SQL position "+e.position:""));process.exitCode=1;}finally{await c.end();const cached=require.cache[require.resolve("./db")];if(cached)await cached.exports.pool.end();}})();'
```

### Phase 2B hosted acceptance and Phase 2C discovery/design - 30 November 2026

**Owner-reported hosted acceptance:** Render and manually published Netlify are at
`a9a0d09a1f052870c096d6d5010e60c91d5cd6e2`, migration frontier 075, API ready.
Phase 2B passed independent review and hosted functional/usability acceptance. The
owner completed Certificate 4 independently and described the workflow as "loads
easier". This is supplied acceptance evidence, not a fresh hosted inspection.

Valhalla Homes / Welford Road / Notice Test Contractor Ltd / S0017 / 5571 External
Works: original subcontract 10,000, no matrix, no ordered works certified. Certificate
4 application/gross assessment 6,500, retention 325, net 6,175; previous cumulative
certification 4,500 becomes 11,000. Formal commitment remains 10,000 and cost-code EFC
21,000. Change Exposure moves 11,000 to 10,000. The expected complete-engine bridge
is certification recognition offset by reduced incremental exposure, not a 1,000
outturn saving; confirm the actual source/evidence bridge before changing movement
narratives. Development EFC remains 18,347,652.49 and cumulative certification becomes
30,229.43. Preserve this accepted commercial bridge; do not alter CVR methodology.

**Scope:** discovery/design only. No application changes, migration, database access,
dispatch, configuration changes, commit, push or deployment. This entry and the three
standalone design artifacts are the only intended changes. Master workbook unchanged.
Wave C3 PAUSED; Phase 3 and Slice 4 deferred. Dispatch must remain suspended; no hosted
flag has been inspected or changed by this discovery.

**Artifacts for visual approval:**

- `docs/design/phase2c-commercial-layout-proposal.html`: standalone, no API calls or
  data writes; both proposed screens and expandable illustrative supporting evidence.
- `docs/design/phase2c-package-register-proposal.png`.
- `docs/design/phase2c-certificate-position-proposal.png` (optional scope section open).

Amounts use the accepted reconciliation; variation descriptions and notice deadline
are explicitly illustrative, not invented hosted evidence. Certificate illustration
shows the preparation state before approval, not a reopened locked certificate.

#### Findings and proposed bounded changes

1. **Valuation-date authority (TERM-001 / CERT-002).**
   `createCertificateForPackage` defaults the certificate issue date to today but
   inserts no contractual valuation date. `PaymentCertificateTimetable` separately
   edits that date. `paymentRulesV1`/V2 contain an anchor and relative day offsets,
   not a structured recurring monthly valuation schedule. Admin normalisation/editing
   likewise has no frequency/month-end/day-of-month control. Therefore an anchor
   named contractual_valuation_date is not proof of a month-end contract.

   Proposed: reuse `snapshotForPackage`, existing date helpers and the existing
   deadline engine. Derive a proposed date only from a verified PO-bound structured
   schedule and an explicit valuation month/application valuation-period fact. Do
   not infer the month from receipt date, certificate number or today's date: an
   application received in December may value November. For last-calendar-day terms,
   compute 30/31/28/29 correctly. Other schedules use their own supported rules;
   unsupported rules remain explicit configuration gaps. Routine matching-cycle
   selection requires no extra reason. An override requires certificate.edit,
   reason/source evidence, version guard and authenticated audit; freeze it with the
   existing submission/locked date/terms evidence.

   **Design decision needed:** existing bound Rev 1/Rev 2 may lack that structured
   schedule. Published terms and approved bindings cannot be rewritten; the current
   override API rejects changes to configured approved POs. Do not propose silently
   adopting the company default or rebinding S0017. Recommend retaining explicit
   date entry for those bindings unless the owner separately authorises a governed
   interpretation of the original written schedule, tied to that exact bound version.
   Future terms revisions can hold an optional validated schedule in existing JSON.
   No blanket automated default for existing orders is safe from repository evidence.

2. **Progressive position and redundant actions (CERT-002 / UX-014).**
   `CertificateCommercialPosition` currently shows four figures, with application
   visibility unnecessarily tied to comparison readiness. In matrix-absent Drafts,
   `summarizeCertificateProgress` returns totals:null until explicit zero confirmation,
   blanking even independently known evidence. Retain one four-value strip; keep
   recorded application visible, show saved variation evidence separately while
   ordered works are incomplete, and leave gross/difference/retention/net unavailable
   until their prerequisites exist. Never sum individual claims into Stage 1 again.
   Add compact assessment/deduction rows, authority-needed status and one deadline
   line; supporting detail remains expandable. Saved totals never include local edits.

   `PaymentCertificateZeroOrderedWorks` requires checkbox then a separate Save. Replace
   them with one explicit "Confirm ordered works £0" action using the same versioned
   PATCH/audit/eligibility checks. Confirmed absent matrix, no progress/conflicting
   history, Draft and certificate.edit remain mandatory. Saving/failed/uncertain states
   must be clear; do not replay an uncertain command. Preserve explicit removal.
   `handleSaveDraft` currently only updates a local timestamp and refreshes; it does
   not persist anything. Remove that misleading no-op and derive save feedback from
   actual writes. Preserve Stage 1 recording/revision, deliberate row saves, reasons,
   stale-state protection, unsaved guards and the final submission confirmation.

3. **Remaining contract: presentation and status logic, not CVR (CERT-002 / MAT-003).**
   `packageCertifiedTotals.calculateRemainingContractValue`, `subcontractPackage`,
   and several branches of `paymentCertificateProgress` subtract total gross
   certification from current contract. `paymentCertificate.js` separately clamps it
   to zero, so screens disagree. `subcontractOrders.getSubcontractOrderStatus` also
   consumes all certification to infer completion, and unconditionally says Matrix
   Required when absent. The defect therefore affects summary warnings, commercial
   progress, completion/status and lists, not only one label. Server financials and
   CVR do not consume this remainingContract field. Genuine per-cell matrix balances
   and CE/VO remaining-authority validation are different calculations and must stay.

   Proposed read-only server scope-attribution projection, reusing the shared
   certification history, frozen source classifications, support usages and audited
   substitutions/credit evidence. No new financial authority or parallel valuation.
   Facts are de-duplicated by stable expenditure/certificate identity, not shared
   descriptions, amounts or simply a VA link. For a known position:

   - Current formal contract F = existing original PO + qualifying approved
     uninstructed CE + effective issued VO commitment, exactly as buildContractAuthority
     already governs. Keep that approved-CE component explicit; do not narrow existing
     CCV semantics merely because the main example has no CE.
   - Total certification T = existing authoritative cumulative gross works.
   - Formal-scope certification S = attributable ordered works and formal CE/VO
     consumption, plus explicitly supported/formalised prior expenditure, counted once.
   - Additional certification A = T - S only when that attribution is complete.
   - Remaining formal contract = F - S; never F - T, and never clamp a genuine negative
     formal over-certification to zero. Progress/completion warnings use S, not A.
   - Forecast liability not yet certified = assessed package EFC - T. This is a
     certification-based display, not accounting CTC; accounting CTC remains EFC less
     ledger actuals and manual accruals. Pending final forecast stays Pending, with any
     evidenced minimum separately labelled rather than presented as a final balance.

   Formal Additional allocation alone does not reclassify old PA-backed expenditure.
   Explicit replacement/substitution reclassifies only its audited overlapping portion;
   late support uses actual support usages. Credits follow original frozen attribution,
   formal credit-release evidence and PA retirement without reducing formal commitment.
   Reversed sources and supersession retain the existing authority guards; do not
   implement the deferred substituted-PA unwind. Missing/conflicting historical
   attribution yields an unavailable exact remaining balance and an affected-source
   explanation, while read-only access and unrelated operations remain available.

   All live package consumers must use the same projection: package overview/summary,
   certificate workspace cards, Reconcile, Submitted approval review, subcontract list,
   progress/completion/over-certified flags, and legacy summary-item builders. Existing
   locked certificate figures/PDFs remain immutable; live package context is labelled
   separately from historical submitted/locked evidence. Audit the legacy aliases
   remaining/overallProgress too. Preserve cell-level remaining values, VO/CE source
   capacity checks, CVR EFC/Uncommitted and all accounting calculations.

4. **Notice dates and bounded freshness (CERT-003 / CERT-008 / UX-002).**
   Submission Review, Approval Review and Reconcile key dates currently include Due
   and Pay Less but omit Payment Notice despite its presence in the server timetable.
   Reuse `paymentNoticeReadiness`/approval evaluation for London/server-time urgency;
   no browser-clock deadline engine. Show Notice deadline and final-payment date at
   preparation/submission and Submitted exceptions; missing terms/deadlines remain
   actionable. An issued notice is not automatically outstanding/overdue or served.
   No Pay Less automation or pre-approval authority is added.

   `PaymentApprovalRun.approve` calls the raw combined-approval API and reloads only
   its queue. The certificate mutation wrapper already has cache-refresh/commercial
   notifications, but this path bypasses it. Package hydration also reuses loaded
   caches until its refresh token changes. Proposed: scoped success notifications and
   GET invalidation/refresh for affected package/certificate (including partial-batch
   success), consumed through existing hooks/events. Refresh failure is a verified-save
   feedback issue, never a reason to replay approval. Guard delayed reads and dirty
   input; no global cache purge. Correct the unconditional Matrix Required/completed
   derivation separately so a fresh read does not merely reproduce the wrong status.

   Reuse existing authoritative notice lifecycle/status readers where preparation
   history is misleading. Exact remaining hosted wording location is not independently
   verified; do not infer a lifecycle transition or claim email service. Formal VO,
   approved CE and exceptional Payment Authority labels remain distinct.

5. **Package register and cumulative table (UX-014 / CERT-002).**
   Default `PackageVariationsWorkspace` is still 12 columns; CSS imposes min-width
   94rem. Contractor payment-claim evidence is expanded inside a no-wrap numeric cell,
   descriptions/related references are repeated, and `packageVariationAccountRows`
   deliberately sets VA certified:null despite existing cumulativeLockedCertification
   evidence. These explain width and tall rows. This screen is distinct from the
   compact `PackageVariationAccount` workbench changed in Phase 2B.

   Proposed default: canonical commercial variation identities with seven columns
   shown in the mock-up. Put the shared package cost code in the heading, preserve
   mixed cost codes and source schedules in expanded detail. Show actual VA cumulative
   certification and remaining final liability, not unresolved exposure under an
   ambiguous label. Source CE/VO records remain searchable/expandable, never counted
   twice. Preserve distinct source identities where no governed link exists; do not
   infer a single variation from similar descriptions. Keep genuine material conflicts
   visible in affected rows, expand verbose evidence/history and reuse inline editing.
   An unrepresented CE/VO liability must remain a distinct visible commercial row or
   explicit attention summary, not disappear into generic collapsed history. Show
   CE Expected Liability as that source's expectation, never relabel it a saved QS
   forecast. Do not require creation of a VA merely to preserve existing CE/VO access.
   No rule-changing grouping or new allocation semantics is authorised by this layout.

   Keep the accepted Stage 3 seven-column workflow. Right-align money, improve note
   contrast/spacing and add saved certification footer: previous + current + cumulative.
   Unassessed rows stay unassessed; absence is not a rejection/no-draw. Unmatched claims
   and carried prior claims are labelled; do not total them as current application
   evidence. Dirty previews are separate and cannot alter the saved footer or summary.
   Preserve durable request identity, later edits, row keys, focus and scroll.

#### Implementation order, expected files and validation

Proposed sequence, subject to owner design acceptance: (A) shared read-only scope
attribution plus complete financial regressions; (B) compact register, progressive
summary, one-action zero confirmation and scoped approval refresh; (C) deadline/key-date
presentation and the agreed valuation-date evidence branch; (D) actual-component
desktop/40-row workflow UAT and independent closeout. No implementation is started.

Likely server touchpoints: packageRepository/packageMapper for the read model;
existing variationCertificationIntegrity, variationAccountCertificateAuthority,
paymentAuthorityCreditRetirement and variationOrderAuthority as reused evidence;
paymentCertificateRepository/validation/timetable and paymentRulesV1/V2 for cycle-date
commands/evidence and future structured schedules. Do not alter accepted engines.
Client touchpoints: packageCertifiedTotals, subcontractPackage, subcontractOrders,
paymentCertificateProgress/paymentCertificate view models and hydration/mapper;
PackageVariationsWorkspace/packageVariationAccountRows/PackageVariationAccount;
PaymentCertificateDetail, ZeroOrderedWorks, Timetable, Reconcile, SubmissionReview,
ApprovalReview, CumulativeCertificateVariations; SubcontractPackageOverview,
SubcontractOrdersList, PaymentApprovalRun/API mutation refresh and scoped po-module CSS.
Add corresponding maintained server/client regression cases rather than revising
existing expectations to hide changed commercial results.

**Migration:** none proposed for presentation/projection/refresh or zero confirmation.
Existing versioned JSON/audit/date columns can hold bounded date evidence and optional
future terms schedule fields. Verified recurring-cycle meaning for already bound
terms is a design decision, not a reason to silently add a schema or rebind a PO.
If implementation proves durable evidence cannot fit safely, stop before a migration.

Acceptance cases: exact hosted C4 bridge (including unchanged development totals);
original-only, additional PA-only, formal VO/CE-only and mixed certificates; multiple
certificates/30-40 variations; partial substitution and late support without duplicated
certification; Additional versus Replaces; signed additions/omissions/attributed credits;
source reversal guards/supersession; ambiguous legacy history without read blockage;
genuine formal over-certification; pending forecast/minimum and budget absorption;
ledger actual/accrual accounting CTC unchanged. Dates: last days of Nov/Dec and Feb
2027/2028, other anchors/schedules, late-received prior-month application, missing
recurrence, Rev 1/Rev 2 isolation, overrides/reasons, DST/server clock, stale/locked
rejection and preserved snapshots. Workflow: explicit zero exactly one write, failed
or loading matrix never becomes zero, failed/uncertain save does not falsely succeed,
both approval paths/partial batch refresh without replays, wrong tenant/event ignored,
unsaved inputs survive refresh, notice issued/dispatched/served distinctions unchanged.

**Design visual verification only:** local Chrome rendered both standalone mock-up
tables at widths 1280/1366/1600 and 100%/80%-equivalent viewport/scale (six combinations,
twelve table layouts). No page or table overflow; 15px body/13px headers; each of the
three default register rows measured 69.05px (about 207px total, excluding headers and
totals). Screenshots were visually inspected for information density, intact money,
label/value association and evidence hierarchy; expandable evidence was exercised.
This is not application regression, hosted acceptance or an application build. Actual
components must be checked in the eventual implementation; no such change exists now.

#### Findings retained for later closeout

Retain UX-002 approval/package refresh (bounded correction proposed); narrow CVR
Storyboard and overlapping Projected Adjustment/reason fields; incorrect/incomplete
CVR movement explanations; locked-CVR Summary PDF unavailable; misleading automatic
notice-preparation status (bounded terminology correction proposed if evidenced);
Payment Authority presented as an issued VO (preserve distinction throughout);
optional persistent per-user light/dark preference (not implemented). No unrelated
Storyboard, export, theme, Phase 3 email or Slice 4 work is included.

Retain all four accepted Phase 2B limitations: original request identity is necessary
for an unlinked-VA retry; permanent conflicts may require reload; claim-only revisions
do not automatically revalidate existing assessment reasons; historical excess PA may
hold CVR close, with no dedicated reconciliation/listing UI (the checkpoint diagnostic
screens reliable candidates). Phase 2B hosted acceptance does not silently close these
limitations or all related Master Register requirements.

**STOP at discovery/design proposal.** Owner review of the mock-ups, scope-attribution
display and existing-PO valuation-schedule evidence branch is required before Phase 2C
implementation. No commit/push/release is authorised.


## 30 November 2026 - Phase 2C implemented locally; independent review and hosted acceptance outstanding

The Product Owner's subsequent Phase 2C implementation authorisation satisfies the
preceding discovery/design stop. The accepted mock-ups were used as implementation
benchmarks. This checkpoint is **Implemented locally / Needs independent review and
hosted UAT**, not UAT Passed or approval to release.

### Delivered within the authorised scope

- Main package Variation Account is a seven-column commercial register with four
  compact headline cards, QS forecast liability, approved cumulative certification,
  totals, inline versioned forecast revision and expandable provenance. Explicit
  linked CE/VO supporting records are retained outside primary liability totals;
  independent additional records remain separate. Supporting exceptions are visible
  in their collapsed section summary. Existing audited endpoints and permissions are
  reused. Refresh preserves a pending forecast, row identity, focus and scroll.
- Certificate summary distinguishes previously approved certification, saved current
  Draft assessment, prospective certification following approval and unsaved previews.
  Formal-scope detail is collapsed during normal assessment and expanded at Reconcile.
  Exceptional Payment Authority remains explicit and is never labelled an issued VO.
- New server-authoritative, read-only package attribution uses locked certificate
  totals, frozen authority classifications, governed support usages and explicit
  audited substitutions. Typed/frozen assessment evidence is de-duplicated. Additional
  authority does not absorb PA merely because it shares a VA identity. Signed formal
  credits release attributable consumption without changing commitments. Missing or
  conflicting historical attribution yields unavailable balances and an explanation;
  package reads remain accessible. No authority ledger, financial engine or database
  structure is added. Global certificate register, package progress/completion and
  remaining-formal-contract displays consume this context; genuine negative formal
  balances are retained rather than clamped to zero.
- Package forecast context reuses existing current-contract/change-exposure sources.
  It is explicitly before CVR period budget absorption, ledger overlap and QS period
  adjustments. It is not a replacement for a period's Final Forecast or accounting CTC.
  Pending final forecast stays unknown; forecast/authority exceptions remain disclosed.
  CVR EFC, Uncommitted and accounting CTC calculations have not changed.
- Structured schedules fit the existing versioned terms JSON: month end, specified
  calendar day with explicit last-day/manual short-month policy, and manually agreed
  dates. Calendar month is explicit; leap years are tested. Server evidence records
  the bound version, actor, cycle and authorised override reason, then travels into
  existing submitted and locked cycle snapshots. Old bound terms without a schedule
  retain manual entry. No approved PO is rebound and no company-default schedule is
  silently substituted. Existing published-term immutability and certificate-edit
  permissions remain in force. Invalid dates return an actionable 400 and roll back.
- One deliberate Confirm ordered works £0 action sends the existing governed command.
  Fake local-timestamp Save Draft action is removed; genuine save feedback remains.
  Single overall Stage 1 application and Stage 3 assessment intent/retry safeguards
  are preserved.
- Existing Payment Notice deadline evidence is visible during preparation and in
  submission/Submitted key dates. Preparation display and Payment Approval share the
  existing server London-date/three-day deadline classification. Internal Issue is
  never reported as verified contractual service. Approval refresh is package-scoped,
  covers individual and partial batch success, and protects newer results against stale
  reads. Refresh failure does not turn an approved decision into a failed write or
  replay it; it reports that display refresh is pending.

### Numerical and authority evidence

- Real database-backed Certificate 4 equivalent, through public package enrichment:
  previous VA certification £1,500; cumulative assessment £8,000; current £6,500.
  Before approval package-approved certification is £4,500; £11,000 is prospective.
  After approval: approved gross £11,000, formal-scope certification £0, additional
  certification £11,000, unchanged formal contract/remaining formal scope £10,000,
  package forecast £21,000 and remaining forecast liability £10,000.
- The existing complete calculation gives EFC/CTC £21,000 with no ledger costs or
  accruals. Certification is not deducted as if it were accounting cost. Existing
  Budget less recognised obligation, floored at zero, remains Uncommitted.
- Public production mapping additionally verifies full VO formalisation, signed
  positive/negative partial substitution, and credits following partial/full
  formalisation. Original PA, frozen certification and formal commitment are retained;
  no new commercial authority is granted by this presentation projection.
- Structured cycle evidence is tested through real Draft save, validation rollback,
  permission denial, submission and Lock. Lock copies submitted evidence exactly.

### Verification results

- Final focused client run: **151/151 passed**, 18 files, including single and batch
  approval UI, row save/retry, claim-only intent, scoped refresh and stale-response
  protection, explicit zero confirmation, valuation schedules and notice deadlines.
- New pure server tests: **15/15 passed** (scope attribution and calendar schedules).
- Strengthened real database production-path closeout: **5/5 passed**. These include
  the public package repository, tenant isolation and frozen cycle evidence at Lock.
- Wider affected server regression: **295/296 passed**. The sole failure is
  paymentNoticeReadiness: production intended-payment decisions enable Pay Less
  review and preparation only after confirmation. Its mock expects tenant-a for an
  advisory-lock argument; current production uses payment-notice-reference:tenant-a.
  The identical failure was reproduced against a clean full server export of HEAD
  a9a0d09a1f052870c096d6d5010e60c91d5cd6e2 (10/11 passed). It is not concealed as a
  green suite and was not changed in this slice.
- Wider payment-domain client run: **435/436 passed**. Existing source-text test
  packageWorkspaceLaunch expects PackageCommercialEvents directly inside the workspace,
  which now uses PackageVariationsWorkspace. The identical failure was verified in a
  clean HEAD client export (10/11 passed).
- Extra navigation smoke run: 4/5 passed. The Revenue heading assertion expects
  Revenue Dashboard but current HEAD renders Revenue overview/Current Revenue position.
  The same failure was reproduced in the clean HEAD export. Revenue is untouched.
- These comparisons establish only the three stated baseline failures. Previously
  unverified wider regressions from earlier slices are not declared fixed or baseline.
- Production build passes, retaining the existing large-bundle warning. Diff check
  passes. No schema migration is required or added.
- Actual React components were mounted locally with coherent synthetic data, existing
  application styles and 172px reserved for navigation. **12/12** 40-row layout cases
  passed: register/certificate at 1280, 1366 and 1600px, at 100% and 80%-equivalent
  scale. No page/table horizontal overflow, clipped money cells or browser errors.
  Unsaved £6,600 preview remained outside saved £6,500 and prospective £11,000
  totals. Forecast input 8100, focus and internal scroll position 150 were preserved
  during package refresh. The separate three-variation Reconcile screenshot represents
  the Certificate 4 Draft; its approved forecast balance remains £16,500 until approval.
  The 40-row fixture contains additional future liabilities and is for density testing,
  not an assertion about hosted package totals.

Actual screenshots and structured results are in docs/design/phase2c-*-implemented-1366.png
and docs/design/phase2c-browser-results.json. Compare with the accepted proposal images.
Local harnesses and raw logs are retained outside the Git working tree.

### Remaining review/UAT and scope boundaries

Independent Phase 2C review and Product Owner hosted visual/commercial UAT remain
outstanding, including real monthly-cycle operation on newly agreed structured terms,
old PO manual-date compatibility, post-approval cross-screen freshness and historical
attribution explanations. No hosted record, configuration, email, certificate, notice,
PO binding or immutable issued document was altered by this task. No commit/push,
staging, migration or deployment is authorised/performed at this checkpoint.

Retain accepted Phase 2A/2B limits and deferred work: governed historical credit
reconciliation, audited unwind of substituted authority, commercial-only authority
without cash, original request-ID retry dependency, permanent-conflict recovery,
claim-only reason revalidation and historical excess-authority CVR-close restrictions.
Optional theme work, Phase 3 and Slice 4 remain deferred. Wave C3 remains PAUSED.
Master Improvement Register workbook stays unchanged until polishing closeout.


## 30 November 2026 - Phase 2C independent-review corrections and visual closeout

**Implemented locally. GO for commit preparation only; no staging or release.**
The Product Owner supplied Claude's independent GO with bounded conditions and no
critical/high findings. The supplied independent evidence was 144/144 focused client,
131/139 server (all eight failures reproduced at clean HEAD), 2485/2492 full client
(six baseline failures and one unrelated untracked Hawthorn fixture failure), build
PASS, and commercial/calendar verification. Those are attributed independent-review
results, not a claim that this correction reran the entire client suite.

### Finding-by-finding disposition

- **M1 resolved - package read resilience.** Optional attribution-history, CVR and CE
  forecast evidence failures return an explicit unavailable projection with actionable
  refresh/support explanation. Approved certification, attribution, counts and forecast
  balances are null, never fabricated zero. Known primary contract context remains
  visible. Authentication/tenant/privilege errors propagate. Primary package, existing
  contract-authority, PO and governing-terms read failures retain their established
  failure behaviour. If optional CE forecast columns fail, the existing base contract
  query is retried; failure of that genuine primary query still propagates. No fallback
  is used to authorise certification, approval, CVR close or notices. Dedicated tests
  cover history/CVR/CE failure, primary failure, optional-metadata fallback and access
  denial. Existing commercial engines continue to validate their own evidence.
- **M2 accepted temporary limitation, not implemented.** PA replaced by an approved CE
  that later becomes a VO, or revision/supersession of a replacing VO, can leave exact
  attribution unavailable. Attribution review remains the safe presentation; do not
  guess, rewrite history or introduce an unaudited unwind. Link to the existing deferred
  governed substitution/unwind and historical-attribution work at register closeout.
  Future hosted acceptance must exercise PA -> CE -> VO and replacing-VO revision,
  including partial formalisation and signed credits, and check both figures and the
  truthful unavailable state. This lifecycle is not marked hosted accepted.
- **L3 resolved - valuation date authority.** Ordinary certificate creation with an
  explicit month and a PO-bound scheduled date requires existing certificate.create.
  Explicit manual/agreed date or override input additionally requires certificate.edit;
  edit permission alone does not grant creation. Create and edit share calendar/month,
  server-controlled evidence and 2000-character reason validation. Overrides still need
  a reason and explicit recurring cycle; actor/version evidence is captured by the
  server. API tests prove rejection before financial database work. Real DB coverage
  verifies an authorised creation override, create-only scheduled creation, actor and
  bound-version evidence, permission denial, rollback, submitted/locked immutability.
  No new permission keys or role grants were introduced.
- **L4 resolved - prospective formal-scope warning.** Reconcile and Submitted Approval
  Review show approved formal consumption, saved current formal assessment and the
  prospective amount after approval. The read-only disclosure uses current saved
  server matrix/CE/VO and classified VA support evidence, reconciles gross in pence and
  excludes PA-only/additional variations from formal consumption. Missing, contradictory
  or unreconciled attribution stays unavailable; known current consumption can still
  be shown when the approved history is unavailable. A positive prospective formal
  excess produces a labelled warning. No financial calculations, approvals, limits,
  mandatory acknowledgements or controls are replaced by this presentation check.
- **L5 resolved - completion terminology.** Formal exhaustion is labelled Formal scope
  certified, with live workflow presentation, never overall Completed. Visible progress
  is Formal-scope certification, with explanatory title. Additional liabilities and
  final account matters are not treated as resolved. No automatic closure or new final
  account workflow exists.
- **L6 resolved - remaining-liability presentation.** Independent issued VO remaining
  values use complete authoritative per-line certification availability, including nil
  and signed omissions. Missing/conflicted evidence remains Unavailable. Independent
  CE remaining certification cannot be established from this register's available CE
  evidence, so no number is invented; the evidence drawer explains the limitation.
  Source records are distinguished from a pending VA forecast. Supporting linked or
  superseded records remain available and are excluded from primary totals, explicitly
  labelled in the footer; historical/reversal evidence is retained. No duplicate VA/VO
  expenditure or assumed zero certification is introduced.
- **L7 accepted and retained.** Changing an existing manual valuation date needs a
  reason; this is a governed exception, not a routine unchanged assessment reason.
- **L8 resolved.** Normal package enrichment reads CE contract/expected-liability facts
  once and passes them to optional attribution loading. The existing Expected Liability
  method still interprets default/override/hold/exclude. A focused regression proves
  override semantics and rejects accidental second CE loads. A second base read is
  deliberately retained only for the optional-metadata failure fallback described in M1.
- **L9 accepted and retained.** Notice deadline loading/failure states remain explicit;
  internal issue is not represented as dispatch or contractual service.

### Visual closeout

The four primary register headlines now use the authoritative projection: current
formal contract, additional variation certification, package forecast liability and
remaining forecast liability to certify. Unresolved exposure and Needs QS Attention
remain secondary and material evidence exceptions are visible. An always-visible
caption distinguishes this package context from period CVR absorption and Projected
Adjustments. Pending/ambiguous evidence is disclosed, never replaced with zero.
Primary totals and table headings remain fixed within the register scrollport; the
scrollport height adapts so totals are visible in realistic laptop viewports.

The full certificate summary stays in normal page flow. A 64px sticky strip contains
only Application, Assessment, Difference and Net; it appears only after the stage
navigation has scrolled out, so navigation is not covered. Its reserved/negative-margin
geometry does not change scroll height on activation. Scroll padding, focus handling
and scroll margins keep focused controls clear. Authority/deadline evidence remains
accessible in normal flow; muted explanatory/evidence text contrast is improved.

Actual synthetic-component browser closeout: **24/24 cases PASS**, register and
certificate at widths 1280/1366/1600, heights 900/768, 100% and 80%-equivalent scale.
Checks cover 40 rows, horizontal overflow, clipped money, viewport-visible totals,
compact-strip activation/deactivation, navigation clearance, focused controls and
unchanged layout height. No browser errors. An additional approved C4 fixture confirms
headlines £10,000 / £11,000 / £21,000 / £10,000. The Draft fixture still shows
£4,500 approved + £6,500 saved = £11,000 following approval, with £16,500 remaining
approved forecast liability. Formal consumption remains zero. Accounting CTC remains
£21,000 before accounting actuals/accruals; CVR EFC and Uncommitted are unchanged.

Updated actual screenshots (local synthetic evidence, not hosted UAT):

- docs/design/phase2c-register-closeout-1366.png
- docs/design/phase2c-certificate-closeout-1366.png
- docs/design/phase2c-sticky-closeout-1366.png
- docs/design/phase2c-reconcile-closeout-1366.png
- docs/design/phase2c-approved-c4-closeout-1366.png
- docs/design/phase2c-closeout-browser-results.json

### Final verification and remaining acceptance

- Affected server/complete-engine/authority regression: **234/234 PASS**. Includes
  real Certificate 4, mixed/signed formalisation, credit retirement, variations-only,
  Phase 2A/2B authority and retry guards, current permissions, tenant isolation and
  scheduled-date creation/override/submission/Lock evidence.
- Affected client regression: **158/158 PASS**, 19 files.
- Production build PASS (existing large-bundle warning); git diff --check PASS.
- The accepted unrelated baseline failures listed in the preceding checkpoint and
  Claude's supplied full-run results are retained. They were not repaired or relabelled
  as new failures in this slice. No new blanket full-suite-green claim is made.
- No migration is required. Hosted visual/commercial acceptance remains outstanding,
  including the M2 lifecycle limitation above, old-PO manual-date use and real cross-screen
  freshness. Optional theme, Phase 3 and Slice 4 stay deferred. Wave C3 stays PAUSED.
- No hosted data/configuration, notice flags, emails, issued documents, historical
  certificates or Master Improvement Register workbook were changed. Dispatch activation
  is not authorised. No staging, commit, push or deployment was performed.

## 30 November 2026 - independent targeted closeout and commit checkpoint

Product Owner authorises committing and pushing this complete 72-file Phase 2C
inventory on buildlite-V1-1. Claude's targeted closeout is GO for commit and Category A
application-only release preparation: M1, L3, L4, L5, L6 and L8 independently verified;
accepted M2, L7 and L9 dispositions remain unchanged. Independent checks reported
121/128 server (all seven failures reproduced on clean a9a0d09) and 66/66 targeted
client PASS, all 72 files present, no migration changes, preserved Certificate 4 and
Phase 2A/2B authority safeguards. Codex's 234/234 server, 158/158 client, 24/24 browser
cases, build and diff-check results remain the verification evidence; no comprehensive
rerun or additional independent review is required for this commit preparation.

Retain these minor observations for hosted acceptance:

- A recorded Draft valuation date can be changed with a reason but cannot be cleared.
  Accepted; no implementation expansion.
- Potential inclusion of unsaved matrix edits in Reconcile's saved-summary display is
  unverified. Test it explicitly during hosted UAT; it is not a confirmed defect.

This checkpoint supersedes earlier no-commit instructions only for the authorised
commit/push. DO NOT DEPLOY: Render must later be manually deployed to the chosen
commit, followed by manual publication of the matching Netlify build after API
readiness, under Operations Manual section 8 Category A. No migration or new
environment/configuration change is required; frontier remains the owner-reported
075. Keep Payment Notice dispatch suspended. Hosted product-owner functional and
visual acceptance remains outstanding, including the M2 lifecycle checks. Master
Improvement Register remains unchanged. Wave C3 is PAUSED; Phase 3 and Slice 4 are
deferred. No hosted action or activation is authorised by this commit checkpoint.

### Intended Phase 2C review inventory (not staged)

This complete current inventory supersedes the earlier inventory. It includes the
accepted initial implementation and the bounded review corrections, tests and visual
evidence. Unrelated dirty/untracked files, the Carpentry workbook,
packageIdentityMerge.js and DevelopmentWorkspace.orderMatrices.test.jsx are excluded.

- client/src/api/paymentAuthority.js
- client/src/components/CertificateFormalScopeAssessment.jsx
- client/src/components/CertificateFormalScopeAssessment.test.jsx
- client/src/components/CumulativeCertificateVariations.jsx
- client/src/components/NoticeDeadlineSummary.jsx
- client/src/components/NoticeDeadlineSummary.test.jsx
- client/src/components/PackageFormalPosition.jsx
- client/src/components/PackageVariationsWorkspace.jsx
- client/src/components/PackageVariationsWorkspace.test.jsx
- client/src/components/PaymentApprovalRun.jsx
- client/src/components/PaymentCertificateApprovalReview.jsx
- client/src/components/PaymentCertificateDetail.jsx
- client/src/components/PaymentCertificateDetail.test.jsx
- client/src/components/PaymentCertificateReconcile.jsx
- client/src/components/PaymentCertificateReconcile.test.jsx
- client/src/components/PaymentCertificateSubmissionReview.jsx
- client/src/components/PaymentCertificateTimetable.jsx
- client/src/components/PaymentCertificateTimetable.test.jsx
- client/src/components/PaymentCertificateZeroOrderedWorks.jsx
- client/src/components/PaymentCertificateZeroOrderedWorks.test.jsx
- client/src/components/SubcontractOrdersList.jsx
- client/src/components/SubcontractOrdersList.scope.test.jsx
- client/src/components/SubcontractPackageOverview.jsx
- client/src/components/admin/AdminSubcontractTermsPage.jsx
- client/src/payments/formalScopeAssessment.js
- client/src/payments/formalScopeAssessment.test.js
- client/src/payments/packageApprovalRefreshRace.test.js
- client/src/payments/packageStore.js
- client/src/payments/packageVariationAccountRows.js
- client/src/payments/paymentApprovalRefresh.js
- client/src/payments/paymentApprovalRefresh.test.js
- client/src/payments/paymentCertificate.js
- client/src/payments/paymentCertificateProgress.js
- client/src/payments/paymentCertificateRefreshRace.test.js
- client/src/payments/paymentCertificateServerCache.js
- client/src/payments/paymentCertificateServerMapper.js
- client/src/payments/paymentCertificateServerMutations.js
- client/src/payments/subcontractOrders.js
- client/src/payments/subcontractPackage.js
- client/src/payments/subcontractScopePresentation.test.js
- client/src/styles/po-module.css
- docs/Improvement Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md
- docs/design/phase2c-approved-c4-closeout-1366.png
- docs/design/phase2c-browser-results.json
- docs/design/phase2c-certificate-closeout-1366.png
- docs/design/phase2c-certificate-implemented-1366.png
- docs/design/phase2c-certificate-position-proposal.png
- docs/design/phase2c-closeout-browser-results.json
- docs/design/phase2c-commercial-layout-proposal.html
- docs/design/phase2c-formal-position-implemented-1366.png
- docs/design/phase2c-package-register-implemented-1366.png
- docs/design/phase2c-package-register-proposal.png
- docs/design/phase2c-reconcile-closeout-1366.png
- docs/design/phase2c-reconcile-implemented-1366.png
- docs/design/phase2c-register-closeout-1366.png
- docs/design/phase2c-sticky-closeout-1366.png
- server/services/packageCommercialPosition.js
- server/services/packageRepository.js
- server/services/paymentApprovalNoticeEvaluation.js
- server/services/paymentCertificateMapper.js
- server/services/paymentCertificateRepository.js
- server/services/paymentCertificateTimetable.js
- server/services/paymentCertificateValidation.js
- server/services/paymentNoticeReadiness.js
- server/services/paymentRulesV1.js
- server/services/valuationSchedule.js
- server/services/variationOrderAuthority.js
- server/test/certificateValuationCreatePermissions.test.js
- server/test/packageCommercialPosition.test.js
- server/test/packageCommercialPositionFailure.test.js
- server/test/paymentAuthorityCombinedApproval.test.js
- server/test/valuationSchedule.test.js


## 1 December 2026: consolidated hosted Phase 2C UAT corrections (local, awaiting review)

Baseline: buildlite-V1-1 / 513b67873fa50f2e47a2afa529fd932c65c78527; owner reports Render and Netlify aligned, migration frontier 075. No hosted access was used for this correction. No staging, commit, push, migration, configuration change, deployment or email. Keep dispatch suspended. Wave C3 remains PAUSED; Phase 3 and Slice 4 remain deferred. Master workbook remains unchanged.

### Owner-reported hosted acceptance, 30 November and 1 December

Valhalla Homes Ltd / Welford Road / Notice Test Contractor Ltd / S0017 / 5571 External Works: original formal commitment £10,000, no matrix and no ordered works certified.

- After Certificate 4: approved additional variation certification £11,000; formal-scope consumption £0; remaining formal contract £10,000; forecast liability £21,000; remaining forecast liability to certify £10,000.
- Certificate 5: overall application £500; VA-0003 cumulative contractor claim £9,000, QS forecast £8,000, previous certification £8,000, revised cumulative assessment £1,000; current credit −£7,000; retention credit adjustment +£350; net credit −£6,650. Approved and locked.
- After Certificate 5: package certification £4,000; contractor stated positions £12,000; QS variation forecast £11,000; remaining variation liability £7,000; formal remaining £10,000; package forecast £21,000; remaining package liability £17,000.
- Development: certified £23,229.43; commitment £6,731,452.84; outstanding certification £17,448.09. Code 5571 EFC £21,000 and change exposure £11,000. Development EFC £18,347,652.49; variance −£29,700. These CVR/VA numbers PASSED owner UAT; no formula change is made here.
- Automatic approval refresh without F5 and the single-action explicit zero-ordered-works flow PASSED owner UAT.
- Boundary Fencing Contractors Ltd / Certificate 3: application and saved gross £504.58, retention £25.23, net £479.35, prospective cumulative £13,534.01 PASSED. Whether unsaved matrix edits enter the saved-summary display remains UNVERIFIED, not a confirmed defect.
- S0018 / Apex Access Solutions Ltd / 5155 Garage Scaffolding: 20 at £1,750, net £35,000, VAT £7,000, gross £42,000. Valhalla Standard Rev 3, source VH-SC-UAT-003, month-end valuation. Explicit December 2026 selection produced 31 Dec valuation, 7 Jan 2027 due, 12 Jan Payment Notice, 28 Jan final payment, 21 Jan Pay Less: owner UAT PASSED. Manually typing V3 in the old clause field was not evidence of authoritative PDF binding.

### Individual findings and implementation status

| Finding | Existing register links | Local correction / disposition | Acceptance remaining |
| --- | --- | --- | --- |
| UAT-01 | VA-001, UX-014, UX-007 | Implemented: forecast editor is a full-width row beneath the stable register row, compact right-aligned amount, multiline reason, save/cancel and saved/error feedback. Another forecast cannot replace an open draft. | Independent review and hosted visual UAT. |
| UAT-02 | VA-001, UX-014, UX-010 | Implemented within this slice: descriptions/reasons receive multiline space in VA/VO creation and cumulative assessment evidence; money stays compact, evidence is separate. Creation uses the existing drawer shell; the CE drawer is unchanged. This is the form standard for later polishing, not permission to redesign every form. | Hosted visual UAT; apply the same standard to future forms when those forms are authorised. |
| UAT-03 | PO-001, VA-001, CVR-005 | PARTIAL / DESIGN GATE: existing direct VO line creation now exposes the same searchable active Company Cost Code picker already used by VO editing, with the package code as default. VA alternative attribution is NOT enabled: VA creation stores package.cost_code, CE-to-VA requires matching package code, assessments retain that VA identity and CVR deliberately flags item/package mismatch as ambiguous. Existing allocation/substitution and code confirmation safeguards are retained. | Approve a separate governed VA attribution design before allowing alternative VA codes: define identity-level attribution, linked/split formal-authority treatment and CVR absorption/commitment allocation consistently. Migration need is not established; no historical recoding or workaround is introduced. |
| UAT-04 | VA-001, CE-002, UX-014 | Implemented: direct VO creation uses PODrawerShell, generous description/reason, compact signed value, existing overlap evidence and independent/linked treatment. Add Variation uses the same drawer/form principles. Existing multi-line VO editing, Additional/Replaces allocation, submission, issue and historical evidence remain available. CE is not compulsory. | Hosted visual/workflow UAT. |
| UAT-05 | VA-001, UX-014 | Implemented: one routine register with inline forecast revision. The secondary action is Authority and history; it presents expandable advanced authority/evidence, without another routine QS table. Allocation, replacement/substitution, reversal, change identity and quotation history remain accessible. | Hosted advanced-action UAT. |
| UAT-06 | CERT-002, CERT-006 | Implemented: locked views distinguish frozen certificate financial evidence (including formal contract where captured) from separately labelled current live package position. A historical package forecast is not reconstructed. Missing evidence is disclosed. | Hosted locked C4/C5 visual UAT. |
| UAT-07 | CERT-004, CERT-006 | Implemented: locked records no longer show the pre-submission alert. Frozen lack of prior authority remains visible, separately from actual assessment-linked PA allocation/reversal evidence. Exceptional coverage and outstanding approval are reported only where evidence supports them; unknown coverage is not zero. Status alone grants nothing. Later credit retirement is disclosed separately in authority history. | Verify hosted C4 prior authority 0 / recorded PA 6500 / outstanding 0 from returned evidence; no hosted records were inspected here. |
| UAT-08 | VA-001, CERT-002, UX-007 | Implemented using the existing transactional cumulative save: recorded current claim is read-only until Amend claim; an amendment requires a reason, retained in authenticated before/after audit evidence. One Save row still records claim and deliberate assessment edits together. Previous claim carry-forward is expressly not a recorded current-period claim. Permanent VA reference, contractor reference and claim history are distinct. Contractor reference can be entered for a newly created identity; existing quotation/reference history is retained. Uncertain request IDs/payloads and later edits remain protected. | Hosted initial claim, amendment and subsequent-application UAT; no historical claim or quotation rewriting. |
| UAT-09 | CERT-006, UX-008 | Implemented: provisional/saved negative assessments are labelled credits; retention release is a credit adjustment; negative net is Net credit. No signed calculation, authority retirement, cash recovery or entitlement rule changes. | Hosted C5 visual acceptance. |
| UAT-10 | CERT-002, CERT-003, TERM-001 | Implemented: Draft missing valuation/timetable is visible above preparation stages, with direct Stage 1 route. Certificate-only notice mode does not hide missing timetable evidence. Existing server timetable and submission guards remain. | Hosted missing-date navigation UAT. |
| UAT-11 | VA-001, CERT-004, CVR-005 | Implemented disclosure: original allocations/additions, signed retirements, substitutions, effective amounts, reasons, actor/date, decision and original/credit certificate references. Added a scoped, guarded read-only Render command using the deployed projection module. | Exact hosted C3 +1500 / C4 +6500 / C5 retirement -7000 / effective PA 1000 remains UNVERIFIED until the command is run and its output reviewed. Never repair automatically. |
| UAT-12 | TERM-001, CERT-008, UX-014 | Implemented after inspecting validator/lifecycle semantics: V1 is timetable-only compatibility, now secondary; new families and cloned revisions use V2. A V1 clone starts incomplete, never silently acquires notice configuration. Draft completeness is derived by the existing server validator on save; publishing still rejects invalid/incomplete rules. Commercial notice/issuer/schedule choices remain explicit. Published versions and PO bindings are unchanged. | Hosted terms administration UAT. |
| UAT-13 | TERM-001, PO-001, PO-002 | Implemented: PO rendering takes its printed contractual reference from the authoritative bound published revision/document reference, overriding independent legacy version text. Approved PO PDF reads resolve only the existing binding, never a current default. Prospective legacy confirmation does not retrospectively replace the old printed reference. Review payment-terms summary identifies the governing revision/timetable rather than generic 30 days where a binding/proposal exists. No stored issued PDF or binding is rewritten. | Hosted S0018 PDF/approval-summary UAT. The independent legacy text field remains for legacy documents; it cannot override a bound reference in this renderer. |
| UAT-14 | PO-002, UX-014 | RECORDED ONLY: checkbox alignment, oversized PO actions and broader PO layout polish are deferred. | Separate authorisation; not implemented. |
| UAT-15 | PO-002, PO-005, TERM-001 | RECORDED ONLY: company clause library/defaults/bespoke clauses, printed versus internal notes and frozen clause/template provenance are deferred. Small overview copy correction removes the false matrix prerequisite for variations/CEs while preserving explicit zero-work certification governance. | Separate design/implementation authorisation; no clause library or general PO redesign. |
| UAT-16 | TERM-001, CERT-002, UX-014 | Implemented presentation: governing revision, valuation month, server-calculated dates, secondary agreed-date exception, multiline reason and save status have distinct layout. Explicit period selection remains required; no application month, today's date or company default is silently adopted. | Automatic date calculation already owner-accepted as recorded above; revised layout awaits hosted acceptance. |

### Verification and remaining boundaries

- Server: 122/122 affected regressions passed against guarded buildlite_test, including authority/credit, claim-only/amendment/replay, tenant/permission, terms binding and valuation schedule cases. The added actual PO PDF renderer test also passed; the PO file passed 3/3 (123 unique server tests across these runs).
- Client: 121/121 tests passed across 14 affected files, including recorded versus carried-forward claims, uncertain gateway recovery, full-width evidence, partial/reversed/unknown authority coverage and the frozen Certificate 5 credit presentation.
- Browser: 42 unique synthetic interaction cases passed at 1280/1366/1600px, at 100% and 80%-equivalent scale. Forty-row registers, open forecast/VA/VO editors, expanded claim evidence, provisional credits, locked authority and established/missing timetables were checked. A further 12 creation-form bounds checks confirmed no overlapping or clipped controls. No page overflow or browser errors; forecast focus/scroll remained stable. Existing table containers retain necessary scrolling. Actual screenshots were visually inspected.
- Production build passed (existing large-chunk advisory only). git diff --check passed. No comprehensive wider-suite or hosted acceptance claim is made.

Actual screenshots: [forecast editor](../design/phase2c-uat-register-1366.png), [VA creation](../design/phase2c-uat-add-1366.png), [VO creation](../design/phase2c-uat-vo-1366.png), [claim amendment / credit](../design/phase2c-uat-claim-1366.png), [locked evidence](../design/phase2c-uat-locked-1366.png), [timetable exception](../design/phase2c-uat-timetable-1366.png), [missing timetable](../design/phase2c-uat-timetable-missing-1366.png). Synthetic local data only, not screenshots of hosted commercial records. Browser results: [42 unique width/zoom/state cases](../design/phase2c-uat-browser-results.json).

[Copyable guarded Render Shell command](../operations/phase2c_welford_authority_readonly_command.txt): run from /opt/render/project/src/server only. It asserts buildlite_pilot and a READ ONLY transaction, requires exactly one Valhalla/Welford/S0017/5571/VA-0003 match, shows only scoped authority/retirement/substitution evidence, and compares original C3/C4 grants, C5 retirement and effective exceptional authority with the expected values. It uses existing deployed modules and frontier-075 columns, requires no deployment, prints no credentials and performs no repair. The command was syntax/quoting checked locally; it has NOT been executed against hosted data.

Preserved: Phase 2A/2B financial/consumption controls, CVR EFC/Uncommitted/accounting CTC methodology, immutable locked evidence, tenant/RBAC checks, authenticated audit, transactional request replay protection, existing notice/dispatch safeguards, PO numbering and stored document binaries. The new amendment reason is an audit/validation addition within existing storage, not a new financial authority or schema. Previously recorded wider/baseline regression limitations remain in force; this targeted test run is not a claim that the entire repository suite passes.

GO for independent review of the bounded local corrections only, with verification recorded above. STOP alternative VA cost-code implementation pending its design decision. Hosted product-owner visual acceptance and the targeted authority diagnostic remain outstanding. Publish the matching UI/API together in any subsequently authorised release: older UI sessions cannot supply the newly required claim-amendment reason and must refresh; no historical or in-flight evidence is rewritten. No release action is authorised by this record.

### Complete intended file inventory for this correction

- client/src/components/CumulativeCertificateVariations.jsx
- client/src/components/CumulativeCertificateVariations.test.jsx
- client/src/components/DirectVariationOrderPanel.jsx
- client/src/components/DirectVariationOrderPanel.test.jsx
- client/src/components/NoticeDeadlineSummary.jsx
- client/src/components/NoticeDeadlineSummary.test.jsx
- client/src/components/PackageVariationAccount.jsx
- client/src/components/PackageVariationAccount.test.jsx
- client/src/components/PackageVariationsWorkspace.jsx
- client/src/components/PackageVariationsWorkspace.test.jsx
- client/src/components/PaymentCertificateApprovalReview.jsx
- client/src/components/PaymentCertificateApprovalReview.test.jsx
- client/src/components/PaymentCertificateDetail.jsx
- client/src/components/PaymentCertificateLockedRecord.jsx
- client/src/components/PaymentCertificateLockedRecord.test.jsx
- client/src/components/PaymentCertificateReconcile.jsx
- client/src/components/PaymentCertificateReconcile.test.jsx
- client/src/components/PaymentCertificateSubmissionReview.jsx
- client/src/components/PaymentCertificateTimetable.jsx
- client/src/components/SubcontractPackageOverview.jsx
- client/src/components/admin/AdminSubcontractTermsPage.jsx
- client/src/components/poDrawerHelpers.js
- client/src/styles/po-module.css
- docs/Improvement Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md
- docs/design/phase2c-uat-add-1366.png
- docs/design/phase2c-uat-browser-results.json
- docs/design/phase2c-uat-claim-1366.png
- docs/design/phase2c-uat-locked-1366.png
- docs/design/phase2c-uat-register-1366.png
- docs/design/phase2c-uat-timetable-1366.png
- docs/design/phase2c-uat-timetable-missing-1366.png
- docs/design/phase2c-uat-vo-1366.png
- docs/operations/phase2c_welford_authority_readonly_command.txt
- server/routes/poRoutes.js
- server/services/cumulativeCertificateVariations.js
- server/services/pdf.js
- server/services/subcontractTermsRepository.js
- server/services/variationAccountRepository.js
- server/test/paymentAuthorityCombinedApproval.test.js
- server/test/poGoverningTermsPresentation.test.js
- server/test/subcontractTermsFoundation.test.js


## 1 December 2026: independent review closeout corrections (local only)

This section supersedes the earlier local authority-after-reversal presentation and the newly exposed alternative VO selector. Owner reports independent acceptance of the contractor-claim amendments (76/76 client and 111/111 server tests). Those counts are independent-review evidence supplied by the owner, not new hosted acceptance. Baseline remains 513b678 / frontier 075. No staging, commit, push, migration, hosted access, activation or deployment.

### Findings A and B: historical authority and current warnings

Corrected using a read-only certificateAuthorityPresentation projection of existing immutable decision lines, allocations, support evidence, substitutions and retirement/reversal records. The original combined approval is identified by its recorded approval run. A separate normal approval run is subsequent even if its timestamp equals Lock; timestamps alone cannot invent original approval. Missing historical timing remains unavailable.

The locked record now distinguishes frozen prior authority; exceptional PA granted at original approval; formal support applied at original approval; subsequent exceptional PA/formal support; reversals, substitutions and retirements; current effective authority; current locked variation certification; and current variation authority shortfall. The old certificatePaymentAuthority compatibility field remains net of reversals and has an explicit NetOfReversals alias; historical views use approvalHistory / GrantedAtOriginalApproval instead. The read-only Stage 3 authority label also preserves original approval coverage after a reversal.

A later reversal never rewrites the original grant or creates a fictitious shortfall at the original approval date. Genuine current shortfalls receive prominent warning emphasis, without pre-submission instructions. Permission/authentication errors are distinguished from ordinary evidence-loading failure. Missing evidence is unavailable, not zero or approval. Current figures describe the relevant variation identity, separately from the historical certificate. Where reversal plus non-replacement formal authority cannot safely establish expenditure attribution, current coverage remains explicitly unavailable with an actionable review reason; aggregate authority is not used to infer replacement. Existing audited substitution-unwind restrictions remain, rather than inventing an unwind.

Regression coverage includes combined and lock-only approval, delayed normal runs, equal-timestamp boundaries, partial PA/formal support, real decision reversal with unchanged certificate payload, substitution, signed corrections and retirement. The real credit-retirement case checks that the original grant remains 5000 while subsequent retirement of 2000 leaves current certification and PA at 3000, with no current shortfall.

### Finding C: temporary containment, not completion of multi-code packages

The newly exposed alternative-code creation picker is WITHHELD. New direct VO creation cannot bypass this with a different canonical cost-code ID; the server restricts it to package attribution. Existing unchanged multi-line code evidence in corrective workflows is preserved; legacy documents and allocations are not recoded. Existing line-level multi-code storage is not advertised as complete CVR/certificate capability.

Server-side checks also prevent incompatible source/VA allocation, direct VO-to-VA issue reconciliation and cumulative formal-source matching. The latter rejects before creating a cross-code VA, with the entire claim/assessment transaction rolled back. Explicit CE codes must match; a legacy CE without an explicit code retains the existing governed package-code inheritance used by the established CE read model. This is not an invented company-default code. No positive-budget condition is introduced. Package-code multi-line creation remains valid without a positive budget allowance. New unrelated-code direct creation/edit attempts return an actionable 409; existing read-only access is retained.

No new alternative independent-code capability is retained, so no new end-to-end cross-code numerical capability is claimed. Development onboarding/applicability and full original-order/matrix/certification/CVR allocation remain within the wider PO-001 design, not bypassed through active Company Cost Codes alone.

### Historical multi-cost-code discovery

[Separate discovery report](../design/Phase_2C_Multi_Cost_Code_Discovery_01_Dec_2026.md). **PO-001** already exists in v0.6, v0.9 and v1.0, with explicit unresolved package/certificate/CVR allocation semantics and Needs UAT Yes. Older versions say Partially Implemented; v1.0 says Partially Complete. The Roadmap explicitly records One Package vs multiple authorities. The 19 October competitive handover also records this procurement requirement. No replacement ID is created.

Owner direction is recorded as a CORE COMMERCIAL LAUNCH REQUIREMENT: the contractual relationship must be one package/VA/monthly certificate; cost-code allocation must flow once from source facts. A wider design is required for contractual identity, PO-line and matrix-stage allocation, variation/certification provenance, CVR parity and safe legacy transition. Do not remove the code from grouping keys and silently merge contracts. Related existing IDs: CERT-002, VA-001, CE-002, CVR-005; MAT-003 remains the distinct historical previous-certification investigation. The Master workbook is unchanged.

### Certificate 5 diagnostic and accepted claim controls

The [copyable Render command](../operations/phase2c_welford_authority_readonly_command.txt) now checks buildlite_pilot, migration frontier 075, deployed 513b678, exact tenant 9c85a5f6-7843-4a66-a4a6-4e3d42b6cff7, package 8393f251-322a-4286-bf09-4e2a599ac428, item b4d1fdd2-4059-47a0-9e4d-dce2c60667ed, Welford Road, S0017 and code 5571. It retains a timeout and a repeatable-read, read-only transaction. It identifies each retirement's original allocation, amount and certificate; shows all scoped source kinds/reversals/substitutions; and uses the existing deployed integrity/projection modules for cumulative locked certification and effective authority. Expected C3 +1500 / C4 +6500 / C5 retirement -7000 / effective PA and VA certification 1000 are explicit comparisons, not assumed facts. Any discrepancy requires review, never repair. JavaScript and shell quoting were checked; the command was NOT executed hosted.

Accepted transactional claim controls are retained: one routine save, appropriate permissions/reasons, durable request identity, uncertain-response recovery, old/new audit values, actor/time and preserved previous applications. Routine history now omits assessment-only unchanged-value saves; underlying audit records are not deleted or altered. Existing variations cannot retrospectively receive a contractor reference in this interface (future VA-001 improvement). Assess-only permission still cannot create a carried-forward claim; no permission expansion.

### Verification and release hold

- Final affected server suites: **144/144 passed**, including authority history/timing, real combined approval/reversal/retirement, direct VO and cumulative cross-code rejection, tenant/permission checks, unchanged claim recovery, and variation-only submit/lock regression coverage.
- Final focused client suites: **33/33 passed**. Original versus current authority, prominent warnings, permission-unavailable handling, withheld VO option and accepted transactional claim edits/retries are covered.
- After the final read-model adjustment retaining transitive PA-to-CE-to-VO substitution evidence, all **9/9 authority presentation model tests passed**. This preserves the full substitution history without recounting authority.
- Production build passed (existing large-chunk advisory only); git diff --check passed. Five actual local Chromium component states passed at 1366px, without page overflow or browser errors. These targeted results do not claim the complete repository suite or hosted UAT passed.

Five synthetic browser states at 1366px: [original approval](../design/phase2c-closeout-locked-1366.png), [later reversal](../design/phase2c-closeout-locked-reversed-1366.png), [delayed authority](../design/phase2c-closeout-locked-delayed-1366.png), [permission unavailable](../design/phase2c-closeout-locked-unavailable-1366.png), [withheld VO option](../design/phase2c-closeout-vo-1366.png). These are local component checks, not hosted evidence; earlier screenshots record the pre-closeout implementation. [Browser results](../design/phase2c-closeout-authority-browser-results.json).

**Outstanding independent checks:** Claude's prior review was truncated before checking the subcontract terms configuration and governing PO document-reference corrections. Their independent review remains outstanding, irrespective of local tests. Hosted authority diagnostic execution and product-owner functional/visual UAT also remain outstanding. PO-001 launch capability is not closed by this correction. Existing CVR EFC, Uncommitted, accounting CTC, notice lifecycle/dispatch safeguards and immutable financial evidence remain unchanged. No new schema or role model.

GO for renewed independent closeout review only; STOP for commit/deployment under the current hold. Keep notice dispatch suspended. Master Register unchanged. Wave C3 PAUSED; Phase 3 and Slice 4 deferred.

### Updated complete intended inventory (including the prior uncommitted correction)

- client/src/components/CumulativeCertificateVariations.jsx
- client/src/components/CumulativeCertificateVariations.test.jsx
- client/src/components/DirectVariationOrderPanel.jsx
- client/src/components/DirectVariationOrderPanel.test.jsx
- client/src/components/NoticeDeadlineSummary.jsx
- client/src/components/NoticeDeadlineSummary.test.jsx
- client/src/components/PackageVariationAccount.jsx
- client/src/components/PackageVariationAccount.test.jsx
- client/src/components/PackageVariationsWorkspace.jsx
- client/src/components/PackageVariationsWorkspace.test.jsx
- client/src/components/PaymentCertificateApprovalReview.jsx
- client/src/components/PaymentCertificateApprovalReview.test.jsx
- client/src/components/PaymentCertificateDetail.jsx
- client/src/components/PaymentCertificateLockedRecord.jsx
- client/src/components/PaymentCertificateLockedRecord.test.jsx
- client/src/components/PaymentCertificateReconcile.jsx
- client/src/components/PaymentCertificateReconcile.test.jsx
- client/src/components/PaymentCertificateSubmissionReview.jsx
- client/src/components/PaymentCertificateTimetable.jsx
- client/src/components/SubcontractPackageOverview.jsx
- client/src/components/admin/AdminSubcontractTermsPage.jsx
- client/src/components/poDrawerHelpers.js
- client/src/styles/po-module.css
- docs/Improvement Register/BuildLite_Valhalla_Notice_UAT_Delta_27_Nov_2026.md
- docs/design/Phase_2C_Multi_Cost_Code_Discovery_01_Dec_2026.md
- docs/design/phase2c-closeout-authority-browser-results.json
- docs/design/phase2c-closeout-locked-1366.png
- docs/design/phase2c-closeout-locked-delayed-1366.png
- docs/design/phase2c-closeout-locked-reversed-1366.png
- docs/design/phase2c-closeout-locked-unavailable-1366.png
- docs/design/phase2c-closeout-vo-1366.png
- docs/design/phase2c-uat-add-1366.png
- docs/design/phase2c-uat-browser-results.json
- docs/design/phase2c-uat-claim-1366.png
- docs/design/phase2c-uat-locked-1366.png
- docs/design/phase2c-uat-register-1366.png
- docs/design/phase2c-uat-timetable-1366.png
- docs/design/phase2c-uat-timetable-missing-1366.png
- docs/design/phase2c-uat-vo-1366.png
- docs/operations/phase2c_welford_authority_readonly_command.txt
- server/routes/poRoutes.js
- server/services/certificateAuthorityPresentation.js
- server/services/certificateVariationWorkflow.js
- server/services/cumulativeCertificateVariations.js
- server/services/pdf.js
- server/services/subcontractTermsRepository.js
- server/services/variationAccountAuthorityRepository.js
- server/services/variationAccountRepository.js
- server/services/variationOrderRepository.js
- server/test/certificateAuthorityPresentation.test.js
- server/test/paymentAuthorityCombinedApproval.test.js
- server/test/poGoverningTermsPresentation.test.js
- server/test/subcontractTermsFoundation.test.js
- server/test/variationOrderFoundation.test.js


## 1 December 2026: final Phase 2C PO document blocker correction (local only)

- Governed subcontract terms references are now restricted through canonical isSubcontractPoType classification in both the PO PDF route and payload mapper. Approved non-subcontract orders retain their existing wording even when an immutable terms binding already exists. No binding, historical approved document, financial calculation or stored evidence is rewritten.
- Focused verification: 16/16 PO presentation and subcontract terms tests passed, including actual Chromium PDF generation for approved subcontract and type-P orders with existing bindings. Template wording, unchanged totals and input immutability are asserted. Production build and git diff --check passed. Existing build advisory messages remain unchanged.
- Product-owner supplied hosted read-only acceptance: Valhalla Homes / Welford Road / S0017 / VA-0003 PASSED. Certificate 3 grant GBP 1,500; Certificate 4 grant GBP 6,500; Certificate 5 retires GBP 6,500 from Certificate 4 and GBP 500 from Certificate 3. Effective authority GBP 1,000; no substitutions; reconciles with previously verified cumulative certification GBP 1,000. The original diagnostic failed its additional scope joins; a simplified read-only query using confirmed tenant/package/variation UUIDs succeeded. No hosted records changed. Codex did not execute or independently inspect that hosted query in this correction.
- Claude final independent acceptance, as supplied by the product owner: historical/subsequent authority presentation, alternative cost-code restrictions, subcontract terms configuration/publication and claim amendment regression passed; governed PO references passed except the non-subcontract defect corrected above. Independent tests: 138/138 server and 33/33 client. This supersedes the earlier outstanding independent terms/PO-review notation; the targeted correction above has local verification, not a newly claimed independent review.
- Four files affected by this final correction: server/routes/poRoutes.js; server/services/pdf.js; server/test/poGoverningTermsPresentation.test.js; this dated supplement. The existing intended inventory otherwise remains unchanged.
- No commit, push, deployment, migration, hosted configuration or emails. Unrelated working files and Master Improvement Register unchanged. PO-001 remains a commercial launch requirement. Notice dispatch remains suspended; Wave C3 paused; Phase 3 and Slice 4 deferred.


## 1 December 2026: final consolidated Phase 2C commit acceptance

Product-owner supplied final Claude closeout: GO for commit and Category A application-only deployment; final PO correction independently verified with real Chromium PDF rendering, 5/5 focused tests passed. All preceding Phase 2C independent findings accepted. Hosted Certificate 5 retirement verified: GBP 8,000 granted less GBP 7,000 retired leaves GBP 1,000 effective authority, matching cumulative certification.

Accepted minor limitation for the future PO improvement round: archived approved subcontract POs may retain legacy manual terms wording rather than the bound reference. No historical binding or document is rewritten.

The complete 54-file inventory above includes all subsequent corrective changes, including the final PO correction and maintained regression coverage. Commit/push authorised; deployment expressly held. Category A, frontier 075, no migration or configuration change. Master Register unchanged; PO-001 remains a commercial launch requirement. Notice dispatch suspended; Wave C3 paused; Phase 3 and Slice 4 deferred.


## 1 December 2026: urgent hosted direct VO draft cost-code correction (local only)

Hosted finding supplied by product owner: deployed 0e2604b, Welford Road / Notice Test Contractor Ltd / S0017, direct draft VO-0001, drainage works GBP 1,750. Selecting 4110 correctly rejected; returning to package code 5571 reportedly retained the same error with a green confirmation indicator. No hosted records inspected or changed here.

Repository finding: creation drawer restricted package attribution but the existing draft editor still exposed all active company codes. Its confirmation badge checked canonical identity alone, not the permitted scope. Save already clears the previous request error; typing/searching in the picker does not commit a new selection. The exact hosted failed-save payload and persistence state remain unknown. Local database regression proves that a rejected alternative edit rolls back and does not poison a later canonical same-code save, reload or submission.

Correction: direct draft picker offers only the package code and each line's own unchanged historical code; selection is defensively checked; scoped confirmation indicator; resolved selection errors clear; explicit Draft saved/submitted feedback. Server restriction retained with concise explanation. Historical multiline allocation and generic CE-linked workflows unchanged. No PO-001 architecture implemented.

Verification: 18/18 variationOrderFoundation server tests; 6/6 focused client tests (VariationOrderDrawer and DirectVariationOrderPanel); production build and git diff --check passed. Actual Chromium at 1366px verified unavailable 4110 selection, 5571 reselection, error recovery, GBP 1,750 save/reload and submission against synthetic local mocked transport. Database-backed mutation tests separately verify authoritative persistence and rollback using existing isolated fixture codes. Browser screenshot: ../design/phase2c-vo-draft-recovery-1366.png. No hosted acceptance claimed.

Intended files for this bounded correction: client/src/components/VariationOrderDrawer.jsx; client/src/components/VariationOrderDrawer.test.jsx; server/services/variationOrderRepository.js; server/test/variationOrderFoundation.test.js; docs/design/phase2c-vo-draft-recovery-1366.png; this dated supplement. No migration, hosted changes, commit, push or deployment. Master Register unchanged; PO-001 launch requirement retained; notice dispatch suspended; Wave C3 paused; Phase 3 deferred pending correction; Slice 4 deferred.

Release checkpoint: product owner accepted the 18 server / 6 client tests, actual Chromium interaction, production build and diff check, and authorised the six-file correction commit/push. The exact failed hosted payload remains unknown. Existing hosted draft S0017/VO-0001 is retained for final product-owner acceptance. Category A; no migration or configuration changes; no deployment authorised. Master Register unchanged; PO-001 outstanding; notice dispatch suspended; Wave C3 paused.

## 1 December 2026: hosted direct VO cost-code regression, root cause and bounded correction (local only)

Hosted finding (f592897, frontier 075): Welford Road / Notice Test Contractor Ltd / S0017 / draft VO-0001 "Further works to plot 3 drainage runs", GBP 1,750. Source evidence showed 5571 External Works, the cost-code dropdown was empty ("No matches"), the line showed Needs Cost Code confirmation and Submit was rejected for missing Cost Code Master authority. The two preceding corrections failed hosted UAT.

Root cause (end to end, established in code and reproduced locally):

- The PO form stores the full Cost Code picker label as the PO cost code (CostCodeSelect emits e.g. "5571 — External Works"). Package materialisation stores that label lowercased as packages.cost_code ("5571 — external works").
- Direct VO creation sends the package label as the line cost code. Server canonical resolution matched Cost Code Master only on the exact code ("5571"), so no canonical cost_code_id was hydrated and the label was retained as source evidence.
- The draft editor's permitted-option filter compared raw strings (option "5571" against package "5571 — external works"), so every option was filtered out: an empty dropdown.
- Submit correctly requires a canonical identity and rejected the line.
- Earlier fixtures used a bare package code ("5218"), which is why the previous corrections passed locally but failed on hosted data.
- Separate defect found during browser verification: every production parent echoes the saved VO back into the drawer, and the drawer's reset effect watched the whole VO object, so "Draft saved" / "Variation Order submitted" feedback was cleared immediately on hosted.

Correction (bounded; PO-001 multi-code architecture remains deferred):

- New shared costCodeIdentity service using the platform's existing CVR key rule (normalizeCostCodeKey): "5571 — External Works" and "5571" are one identity. Canonical resolution is tenant-scoped and requires exactly one active Cost Code Master record; inactive, missing, duplicate or blank authority returns an actionable explanation and is never guessed.
- Direct VO create and Save: a line carrying the package's own reference inherits its canonical code automatically; source evidence is retained.
- Existing drafts recover on Submit without deletion, recreation, re-entry or reselection: the canonical ID is hydrated in the Submit transaction, source evidence is preserved and a cost_code_inherited audit entry is written.
- Unresolved authority: the draft is retained, Submit explains the administrator route (add or reactivate the code in Company Cost Codes) and the client disables Submit with the same explanation instead of an empty dropdown.
- Non-direct (CE-derived) VOs are unchanged: other legacy labels remain review evidence requiring deliberate confirmation.
- Existing restrictions preserved: alternative cost-code creation and reallocation remain withheld. Raw-string comparisons in the VO scope check, linked-VA Submit check, VA authority allocation, certificate reconciliation and authority presentation now compare canonical identity, so label-coded packages are neither falsely blocked nor opened to alternative codes.
- Drawer feedback persists when parents echo the saved VO; the reset applies only when a different VO is opened.

Verification:

- Reproduced the hosted failure locally before the fix with DB-backed fixtures using the hosted package shape: the exact hosted Submit error and missing canonical ID on new drafts (5 of 7 new tests failing as expected).
- Server: 150/150 affected tests passed on the guarded buildlite_test database, including the new directVoPackageCostCodeInheritance tests (new draft, existing draft via Submit, existing draft via Save, missing, inactive, tenant isolation, alternative-code restriction), variationOrderFoundation (including legacy review-evidence governance), VA foundation, certificate workflow, combined approval, authority presentation, permissions and VO certificate lines.
- Client: 29/29 across VariationOrderDrawer, DirectVariationOrderPanel, PackageVariationsWorkspace and CommercialEventDrawer, including a parent-echo test reproducing the lost-feedback defect.
- Actual browser interaction (Chromium, 1366px) against the real Express app and VO routes on buildlite_test with a test identity: existing hosted-shape VO-0001 showed the inherited 5571 — External Works package code with no dropdown or amber indicator and submitted without edits (same VO number, canonical ID hydrated, source evidence and GBP 1,750 preserved); new VO-0002 created, saved (Draft saved visible), reloaded from the server and submitted (Variation Order submitted visible); a package whose code is absent from Company Cost Codes showed the administrator explanation with Submit disabled and Save available.
- Production build and git diff --check passed.
- Guarded read-only hosted diagnostic: docs/operations/phase2c_vo_cost_code_s0017_readonly_command.txt. Validated syntactically and executed read-only against an equivalent test fixture; not run against hosted data.

Intended files: server/services/costCodeIdentity.js (new); server/services/variationOrderRepository.js; server/services/variationAccountAuthorityRepository.js; server/services/certificateVariationWorkflow.js; server/services/certificateAuthorityPresentation.js; server/test/directVoPackageCostCodeInheritance.test.js (new); client/src/components/VariationOrderDrawer.jsx; client/src/components/VariationOrderDrawer.test.jsx; docs/operations/phase2c_vo_cost_code_s0017_readonly_command.txt (new); this supplement.

No migration, hosted write, commit, push or deployment. Notice dispatch remains suspended; Wave C3 remains paused; the Master Improvement Register is unchanged.

### Hosted read-only diagnostic result and release record

Product owner ran docs/operations/phase2c_vo_cost_code_s0017_readonly_command.txt against hosted data (read-only; no hosted records changed). The result confirmed the root cause exactly: package S0017 / Welford Road; package cost code "5571 — external works"; original PO cost reference "5571 — External Works"; canonical key "5571"; old exact-resolver matches 0; active canonical matches 1; existing VO-0001 status draft, version 2, cost code ID null, line key matches package true, net value GBP 1,750.

Codex independent review: GO for commit and Category A deployment. Independent verification: 37/37 server and 9/9 client tests passed.

Retained minor presentation finding (for subsequent improvement; not expanded in this release): a line with an existing canonical ID can display "Package cost code confirmed" even when the current package authority is inactive or ambiguous. Server Submit safeguards (active tenant Cost Code Master identity required) remain effective.

Commit and push authorised from the buildlite-V1-1 main checkout; deployment held. Category A application-only release; no migration or configuration change; frontier remains 075. Master Improvement Register unchanged; PO-001 remains outstanding; notice dispatch suspended; Wave C3 paused.

## 1 December 2026: Phase 3 Outbox and email polishing (local, awaiting independent review)

Baseline `c47348f` (hosted application `f823be8`, frontier 075). Usability and presentation polishing of the Slice 3 Outbox; the dispatch architecture is unchanged. No migration, configuration change, hosted access, live email or dispatch activation.

### Implemented

- **Outbox register:** compact seven-column register (development and subcontractor, certificate, notified sum, notice deadline, status, actions) with no forced minimum width; no page or table overflow at 1366px. Long development and subcontractor names truncate with the full name on hover. UK dates (for example 30 Nov 2026); deadline flags (Due soon, Due today, Deadline passed); an urgency edge for open notices.
- **Status clarity:** distinct labels for Prepared, Preparing, Queued, Issuing, Issued internally, Sending, Provider accepted, Delivered to mailbox, Submission uncertain, Action required, Failed or bounced, Rejected · not sent, Issue failed and Manual route. A "Held · dispatch suspended" indicator and a page banner appear while operations or company suspension applies.
- **Filters:** status groups with counts (All open, Action required, Prepared, In progress, Sent and closed, All), development filter and subcontractor/certificate search.
- **Notice detail and preview:** one Details panel per notice showing status explanation and next step, recipient and authority, delivery history (UK date-time), and only the actions relevant to the notice state and the user's authority. The issued PDF previews inline (read-only) with Open in new tab and Download. Release is a single control (tick and Release selected). Unavailable release or manual recovery is explained (for example "Submission outcome must be verified first; BuildLite never resends automatically") instead of showing dead buttons.
- **Email wording:** new pure `paymentNoticeEmail` composer for subcontractor-facing subject, body and attachment name in concise UK commercial language; no internal or provider terminology. Applies only to newly issued notices: envelopes are frozen at issue, so previously issued emails are not re-worded. Example (Welford Road):
  - Subject: `Valhalla Homes Ltd Payment Notice PN-S0017-006 - Welford Road - Certificate 6`
  - Attachment: `Payment Notice PN-S0017-006 - Welford Road - Certificate 6.pdf`
  - Body: greeting; development; subcontract order (PO and description); certificate and valuation date; notified sum in £; basis of calculation; final date for payment; reply route; signed by the company sender for and on behalf of the payer.
- **Company settings:** moved from the Outbox page bottom into a "Notice and email settings" tab (company settings permission only). Grouped as Email readiness (operations controls distinguished from company settings, with no fallback sender), Sender and replies, Release and deadlines, Advanced operational controls (company emergency suspension, collapsed), and Contractual notice recipients (now listing current recipients). Inline validation mirrors the server policy rules; entries are kept on failure; save feedback with UK timestamp; unsaved-changes indicator.

### Safeguards retained

Preparation, approval, release, issue, dispatch and recipient authority; server validation and permission checks; deadline calculation; tenant isolation; idempotency, uncertain-response and no-automatic-resend controls; immutable issued documents, envelopes and delivery audit history are all unchanged. Provider acceptance and mailbox delivery are still stated not to prove contractual service. Company and global dispatch remain suspended; no provider credentials or hosted configuration changed; no emails sent. Pay Less automation and exceptional pre-approval notice authority are not implemented. The manual certificate Notices workflow (including manual Pay Less) is unchanged. Phase 2A/2B calculations, PO-001 and Wave C3 are untouched.

### Verification

- Server: 49/50 affected notice suites on guarded `buildlite_test` (email composer, dispatch, preparation, RBAC lifecycle, commercial notice documents, readiness, document corrections, approval evaluation). The single failure, "production intended-payment decisions enable Pay Less review and preparation only after confirmation" (`paymentNoticeReadiness.test.js`), fails identically at clean baseline `c47348f`; it is pre-existing and unrelated. Email composer 3/3 and dispatch 10/10 re-run after the final wording change.
- Client: 63/63 across NoticeOutbox, NoticeOutboxSettings, PaymentCertificateNotices and PaymentApprovalRun.
- Actual browser interaction (Chromium, 1366px, 100%) on the real components against an isolated Outbox API with a realistic 12-notice population (three developments, long subcontractor names, every state, overdue/today/approaching deadlines, credit sums). Policy saves were validated by the real server `validatePolicy`; the preview showed a genuine Payment Notice PDF rendered by the production template. Verified: register without overflow; filters; inline PDF preview; release of a notice with newly verified recipient confirmation and reason, refreshing to Queued; unavailable-action explanations; settings validation error, retained entries and successful save. No database, provider or email was used.
- Production build and git diff --check passed.

Screenshots (1 December 2026 implementation, distinct from earlier iterations): [register](../design/phase3-outbox-register-2026-12-01.png), [notice detail and PDF preview](../design/phase3-outbox-notice-detail-preview-2026-12-01.png), [release with recipient confirmation](../design/phase3-outbox-release-recipient-2026-12-01.png), [dispatch history filter](../design/phase3-outbox-dispatch-history-2026-12-01.png), [notice and email settings](../design/phase3-notice-settings-2026-12-01.png).

### Limitations and open points

- Delivery history shows events the server records; the Outbox API does not expose the notice reference or sent email subject, so search covers development, subcontractor and certificate only.
- **Product decision (1 December 2026):** retain the existing manual certificate Notices workflow separately from the automated Outbox. Their interaction is to be revisited during Slice 4; Phase 3 scope is not expanded.
- Not yet verified against hosted data or in the full signed-in application shell; recommended for hosted UAT after deployment approval.

Intended files: client/src/components/NoticeOutbox.jsx; client/src/components/NoticeOutbox.test.jsx; client/src/components/NoticeOutboxSettings.jsx (new); client/src/components/NoticeOutboxSettings.test.jsx (new); client/src/components/noticeOutboxFormat.js (new); client/src/components/notice-outbox.css; server/services/paymentNoticeEmail.js (new); server/services/paymentNoticeDispatch.js; server/test/paymentNoticeEmail.test.js (new); the five dated screenshots above; this supplement; CURRENT_STATE.md (checkpoint reference and infrastructure record); docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md (1 December 2026 infrastructure housekeeping record only).

No commit, push, deployment, migration or hosted access. Master Improvement Register workbook unchanged.

## 1 December 2026: Phase 3 independent review corrections (local, awaiting targeted closeout)

Codex independent review of the uncommitted Phase 3 implementation (baseline `c47348f`): STOP pending two focused corrections, with confirmations on permissions, tenant isolation, segregation, recipient authority, frozen envelopes/hashes/dispatch keys, authenticated PDF access, email composition, server-authoritative deadlines and the infrastructure record (10/10 client, 13/13 server). Product decision recorded: the manual certificate Notices workflow remains separate from the Outbox and is revisited in Slice 4.

### Corrections

- **P1 hidden selections:** changing the status group, development filter or search now clears selections. Selections are reconciled after every refresh against notices that are visible and still eligible. Release submits only visible, eligible selections, and the button count equals exactly the notices submitted. After release, successfully released notices leave the selection; failed notices stay selected only while they remain visible and eligible. Partial outcomes show both the released count and each failure reason. Hidden notices can never be released. A defect found while testing (a successful refresh cleared the partial-failure message) was corrected by refreshing before reporting the outcome.
- **P2 manual recovery:** `manual_recovered` (set by migration 073 when a manual draft is created, before issue or service) now stays in All open and Action required as "Manual completion required", with next-step guidance and a "Complete in certificate Notices" link. "Sent and closed" is renamed "Dispatch history"; provider-accepted and delivered states state explicitly that they are not contractual completion or proof of service.
- **Suspension wording:** distinct messages for dispatch switched off by operations (release refused), company suspension (release unavailable: checkboxes disabled with the reason, matching the server's `authorityProblem` rejection) and platform suspension (release authorised into a held queue; nothing issued or emailed until dispatch resumes). Released notices under suspension show "Held · email suspended". Server suspension and authority behaviour are unchanged.
- **Ordering:** server order (exceptions first, then deadline) is retained; overdue and due-today open notices are lifted to the top. No wider sorting redesign.

### Verification

- Client: 69/69 across NoticeOutbox (including new tests for development/search/status filter clearing, refresh reconciliation, partial success, manual recovery, company/platform/off suspension and urgent ordering), NoticeOutboxSettings, PaymentCertificateNotices and PaymentApprovalRun. No server code changed in this correction.
- Actual browser (Chromium, 1366px) on the isolated harness: company suspension disables release with the explanation; under platform suspension five eligible notices selected, then a development filter change cleared the selection to zero; a real-click release of two notices produced one success (Queued, held) and one failure (reason shown, still selected, count 1); manual recovery appears under Action required with the completion link. Production build and git diff --check passed.
- Screenshots regenerated (1 December 2026): [register](../design/phase3-outbox-register-2026-12-01.png), [notice detail and PDF preview](../design/phase3-outbox-notice-detail-preview-2026-12-01.png), [release with recipient confirmation](../design/phase3-outbox-release-recipient-2026-12-01.png), [dispatch history](../design/phase3-outbox-dispatch-history-2026-12-01.png), [manual recovery](../design/phase3-outbox-manual-recovery-2026-12-01.png), [partial release](../design/phase3-outbox-partial-release-2026-12-01.png), [company suspension](../design/phase3-outbox-company-suspension-2026-12-01.png), [settings](../design/phase3-notice-settings-2026-12-01.png).

Changed in this correction: client/src/components/NoticeOutbox.jsx, NoticeOutbox.test.jsx, notice-outbox.css, the regenerated and three new screenshots (the sent-filter image is replaced by dispatch-history), and this supplement. Accepted layouts, email composer and infrastructure documentation preserved. Both dispatch suspensions remain enabled; no migration, hosted access, email, commit or push.

### Phase 3 final independent acceptance - 1 December 2026

Codex independent closeout: **GO for commit and Category A deployment**; both previous blockers resolved; no remaining material findings. Accepted: hidden-selection and partial-release handling verified; manual recovery remains actionable; Dispatch history terminology; suspension presentation matches server authority; urgent deadline prioritisation. Independent focused client tests 16/16 passed. Previous commercial, contractual and security acceptance remains applicable.

Nonblocking observation retained: a separately requested manual Refresh clears the previous failure banner. No further correction required.

Commit/push of the 20 intended files authorised from the buildlite-V1-1 main checkout (baseline `c47348f`). Deployment not authorised by this record. Category A application-only; no migration or configuration change; frontier 075; hosted application remains `f823be8`. Both notice dispatch suspensions remain enabled. Hosted Product Owner acceptance remains outstanding. Master Improvement Register unchanged; Wave C3 paused; PO-001 outstanding; Slice 4 deferred.

## 2 December 2026: PO-001 Slice 4 mixed valuation methods, independent acceptance

Register item PO-001 (commercial launch requirement), with S0016 rounding evidence under existing Register IDs. Detailed evidence is in [PO-001 Design Addendum §15](../design/PO-001_Design_Addendum_01_Dec_2026.md), §15.7 (Codex P1 corrections) and §15.8 (acceptance).

- Codex final GO: 63/63 server and 32/32 focused client tests. Five wider client suites gave 57 passed and 5 failed, identical on the working tree and clean `bf8938e`. Two earlier-reported `PaymentApprovalRun` failures did not reproduce; cause unverified. Diff check passed.
- Migration 077 is Category B. Committed and pushed from `buildlite-V1-1`. Not deployed, and not migrated on hosted.
- **Release requirements (outstanding):**
  - a MANDATORY guarded read-only hosted certificate-history inventory before deploying the new rounding methodology;
  - browser acceptance of the valuation-basis disclosure notices.
- Master Improvement Register v1.1 is unchanged.

## 2 December 2026: PO-001 Slice 5 multi-cost-code certificate attribution, independent acceptance

Register item PO-001 (commercial launch requirement), under existing Register IDs. Detailed evidence is in [PO-001 Design Addendum §16](../design/PO-001_Design_Addendum_01_Dec_2026.md), §16.7 (Codex P1 and reporting-identity corrections) and §16.8 (acceptance).

- Codex final GO:
  - attribution 31/31;
  - original reproduction 1/1;
  - focused client 12/12;
  - diff check passed.
- No migration. Committed and pushed from `buildlite-V1-1`. Not deployed.
- **Release requirements (outstanding):**
  - browser acceptance of the Slice 5 certificate breakdown and the Slice 4 disclosures;
  - the MANDATORY guarded read-only hosted certificate-history inventory;
  - the remaining pre-activation requirements in addendum §16.8.
- Master Improvement Register v1.1 is unchanged. CE-003 discovery is scheduled after PO-001.

## 3 December 2026: PO-001 Slice 6 multi-cost-code variation grouping (local, uncommitted, awaiting Codex review)

Register item PO-001 (commercial launch requirement), under existing Register IDs. Detailed evidence is in [PO-001 Design Addendum §17](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Delivered:**
  - one contractor variation entered once, as a permanent group of permanent Variation Account lines on explicit canonical codes;
  - governed claim allocation (contractor breakdown, QS allocation, or a pro-rata proposal accepted or amended);
  - governed onboarding of development codes;
  - governed payment-discovered codes;
  - atomic, idempotent group saves;
  - item-level certificate attribution evidence (v2);
  - per-VO-line commitment attribution on contractual packages;
  - the QS "Multi-code variations" panel.
- **Migration 078** is Category B (additive). It ran on the guarded local test database only; no hosted migration is authorised.
- **Verification:** targeted sequential regression (32 files: VA, PA, CVR close and exposure, certificate VO lines, all PO-001 suites, TEST-002) 437 tests, 434 passed, 0 failed, 3 later-slice todos; Slice 6 grouping suite 11/11, pro-rata 8/8; client 43/43 for the grouping panel and VA workspace (4 further client failures in two untouched suites reproduce identically on the baseline code and are pre-existing TEST-003)
- **TEST-002:** S5–S8, S11 and S26–S29 are executable and passing. S25 remains Slice 7.
- **Browser:** local-only harness, disclosed in addendum §17.5. Real-application acceptance is a pre-activation requirement.
- **Findings recorded:**
  - pre-existing suites re-apply migration 033 and leave three triggers disabled on the test database (addendum §17.6);
  - the Product Owner decisions in addendum §17.8 (since resolved A–D).
- Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 6 Codex STOP corrections (local, uncommitted, awaiting Codex re-review)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §17.9–17.10](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **P1 (cross-code CE linkage transferred exposure).**
  - **Reproduced through the API:** a VA on 5510 for £2,000, linked to a submitted £8,000 CE on 5520, returned 201.
  - **Now refused:** 409 `linked-cost-code-conflict`, with nothing saved; the CE stays +£8,000 on 5520.
  - **Coverage:** canonical-id compatibility on every linking route, plus CVR containment of persisted contradictory links (a blocker; nothing is moved).
  - **Origin:** the mechanism predates Slice 6 by inspection (baseline `6fa9cb8`).
- **P2a (stale contractor positions).**
  - **Reproduced:** 10,000 → 6,000/4,000, then revised 5,000 to line 1 only, left positions of 9,000.
  - **Now:** complete instructions are required (an explicit 0 is allowed), giving 5,000 / 0 = £5,000, with history kept. Forecasts, assessments, certification and PA are unaffected.
- **P2b (client retry rebuilt from edited state).** The exact payload and request ID are now retried unchanged, and later edits are kept as a new operation at the current revision.
- **Verification:** Server: targeted sequential regression (26 files: VA, CE routes, CVR change and variation exposure, certificate workflow and assessments, PD, all PO-001 suites, TEST-002): 324 tests, 320 passed, 1 failed, 3 Slice 7 todos. The failure was S27's zero-basis refusal: the new P2a completeness check ran before `pro-rata-unavailable`. The check now runs after the pro-rata checks, and the grouping, linked-attribution and pro-rata suites were rerun: 31/31. After the targeted run, `cvrVariationExposureLifecycleDb.test.js` had re-applied the pre-078 function bodies and three triggers were left disabled (the pre-existing hygiene finding in §17.6). Both were restored and re-verified before and after the rerun. Client 48/48. Local-only harness disclosed (addendum §17.9); this is not application acceptance.
- **Migration:** no change. 078 remains Category B, local test database only.
- **Outstanding TEST-002 (Slice 7):** S25, S4, S24.
- **Mandatory pre-activation requirement:** a direct payment-application multi-code allocation interface.
- **PO decisions A–D:** resolved.
- Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 6 final uncertain-save correction (local, uncommitted, awaiting Codex final verification)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §17.11](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Accepted by Codex:** P1 (cross-code CE linkage) and P2a (revised allocations). Codex's runs: grouping, linked attribution and pro-rata 31/31; client 34/34.
- **Remaining P2: switching forms during recovery.**
  - **Reproduced:** after A's 504, the QS could start B; recovering A then sent B as an amendment of A.
  - **Corrected:** recovery is bound to its originating form and package, and switching and cancelling are blocked until it is confirmed. Edits to the same form are kept, and late responses cannot touch another form.
  - **Navigation protection:** the existing unsaved-change protection and `beforeunload` are used, plus per-package session-storage recovery after a reload.
  - **Client tests:** 19/19 (55/55 with neighbouring suites). No server or migration change.
- **Mandatory release requirements:**
  - Canonical cost-code compatibility on the dormant VO payment-discovered regularisation branch before it is exposed.
  - The hosted inventory includes contradictory CE/VA linkages.
  - TEST-002 S25, S4 and S24 remain outstanding.
  - Direct multi-code payment-application allocation is mandatory for Slice 7, before activation.
- Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 6 asynchronous operation ownership correction (local, uncommitted, awaiting Codex final verification)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §17.12](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Accepted by Codex:** the form-switching correction (`PackageVariationGroups` 19/19; five client suites 44/44).
- **Remaining P2: an older operation cleared a newer one.**
  - **Reproduced:** A was left pending, then the QS navigated away and back, recovered A by an identical retry, and left B pending. A's delayed success then removed B's stored recovery, re-enabled Save during B, and a reload lost B.
  - **Invariant:** an asynchronous operation may only modify or clear recovery state it still owns (durable request ID with package and form identity).
  - **Corrected:** storage writes and removal are conditional on the stored request ID. On-screen pending, busy, form rebasing and navigation protection change only for the owning operation, and busy and pending only for its latest attempt.
  - **Client tests:** `PackageVariationGroups` 28/28 (9 new deterministic race tests; 7 fail against the pre-correction component); 64/64 with the neighbouring suites. No server or migration change.
- **Mandatory release requirements (retained):**
  - Canonical cost-code compatibility on the dormant VO payment-discovered regularisation branch before exposure.
  - The hosted inventory includes contradictory CE/VA linkages.
  - TEST-002 S25, S4 and S24 remain outstanding.
  - Direct multi-code payment-application allocation is mandatory before activation.
- Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 6 retry-attempt ownership correction (local, uncommitted, awaiting Codex final verification)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §17.13](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Accepted by Codex:** the A/B late-response correction (§17.12).
- **Remaining defect: a delayed 409 from the original attempt ended the operation while a newer identical retry was in flight.**
  - **Reproduced:** storage was cleared, protection removed, and a fresh submission with a new ID was possible while the retry was pending.
  - **Corrected:** a definite refusal ends the operation only for the latest attempt. Recorded or replayed evidence from any attempt remains authoritative. Stale refusals change nothing, and the operation stays recoverable by identical retry.
- **Tests:**
  - `PackageVariationGroups` 37/37, including 9 new deterministic attempt-race tests (3 fail on the pre-correction path).
  - Five focused client suites 73/73, **exit code 0, no unhandled errors**.
  - The earlier 64/64 report (§17.12) had exited with code 1 because of an unconfigured save mock in the P2b test. That is now fixed in the test.
  - No server or migration change.
- **Release requirements retained:**
  - 078 Category B.
  - The dormant VO / payment-discovered compatibility safeguard.
  - The hosted inventory (historical certificate evidence and contradictory CE/VA links).
  - Direct multi-code payment-application allocation.
  - TEST-002 S25, S4 and S24.
  - Client contractual identity and parity.
  - Governed recovery attribution.
  - Capability-aware rollback.
  - Integrated browser acceptance and hosted UAT.
  - CE-003 discovery after PO-001.
- Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 6 final independent acceptance and commit

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §17.14](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Codex final GO.** All findings are resolved:
  - cross-code CE linkage;
  - revised allocation reconciliation;
  - uncertain-save payload preservation;
  - form identity;
  - asynchronous operation ownership;
  - retry-attempt ownership.
- **Codex's verification:**
  - five focused client suites 73/73;
  - `PackageVariationGroups` 37/37;
  - the delayed-refusal reproduction 1/1;
  - both processes exited 0 with no unhandled errors, and the diff check passed.
- **Commit:** Slice 6 (33 files, migration 078) was committed on `buildlite-V1-1` and pushed. It is not deployed: the hosted application is `068a935` at frontier 075, the development frontier is 078 (Category B), and activation is off.
- **Retained release requirements:** all are retained (addendum §17.14).
- **CE-003:** discovery takes place after PO-001.
- **Next:** Slice 7A, not started.
- Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 7A (local, uncommitted in main, awaiting Codex review)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §18](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Delivered (no migration):**
  - client contractual identity and parity: persisted-membership overlay, contractual account read, account summary, multi-code labels, and withheld client CVR fallback for account codes;
  - the deliberate subcontract-account join choice in the PO form;
  - "Split across cost codes" per-line order codes (approved design §3; the gap was found in browser acceptance);
  - multi-code variations inside the Draft certificate;
  - canonical cost-code compatibility on the dormant VO payment-discovered regularisation branch.
- **Certificate-status safeguard:** group claims and assessments require a Draft certificate of the same tenant and package. The certificate is locked after replay and before any write. Submitted and locked certificates are refused (409 `certificate-not-editable`), and a concurrent submission is serialised. The defect was reproduced first. DB-backed test: valid Draft, refusal, isolation, replay and the race.
- **Blocker (first pass):** the application variation line ↔ group linkage. Reproduced as £31,000 assessed for one £18,500 claim (§18.3). **Corrected by migration 079; see the linkage correction entry below.**
- **Local browser acceptance:** real client and API on the guarded test database. The joined order was raised and approved through the UI. Account 5571 £115,000, 5580 £110,000, total £2,075,000. Certificate CV27: £15,500 gross, £775 retention, £14,725 net, breakdown 5510 £6,500 / 5520 £9,000. CVR committed £2,075,000, uncommitted £20,000, System Forecast £2,095,000, EFC £2,110,500. All match the independent figures and the server response. The legacy single-code regression is unchanged. Untested items are listed in §18.4. Harness and fixtures were removed and activation is off.
- **Tests:**
  - server PO-001 139/139 and TEST-002 13 + 3 todo, both exit 0;
  - client focused suites 139/139, exit 0;
  - the wider runs contain only pre-existing failures, confirmed on f94337a: `paymentCertificateRoutes` test 27, and seven client tests in five files. One further failing client test belongs to untracked material.
- Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 7A linkage correction, migration 079 (local, uncommitted in main, awaiting Codex review)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §18.8](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Authorisation:** the Product Owner authorised migration 079 for local implementation and testing only, and declined a submission-only unresolved-line blocker as a substitute. 079 has not been run against any hosted system. Classification: Category B (routine additive).
- **Relationship:** application variation lines gain nullable `variation_group_id` and `variation_group_claim_id`, and a fourth state, `grouped`. Widened CHECKs (NOT VALID then VALIDATE), two partial unique indexes and a new integrity trigger enforce: same tenant and package; the claim belongs to the group; the claim comes from this line's application certificate; the claim equals the line's cumulative claim; matched never becomes grouped; grouped is immutable. No parallel ledger; single-code reconciliation is unchanged.
- **Atomic grouping:** one governed `saveGroup` transaction under one request ID establishes or amends the group, records the claim from the line, allocates, assesses on the Draft certificate and resolves the line as `grouped` with an audit row. Lock order is package, certificate, line; replay and stale protection are unchanged.
- **Alternative routes closed:** reconcile-and-assess, match, create-variation, confirm-contractor-position, the cumulative register row save and the Existing claim recovery panel all refuse a grouped line (409, nothing saved). Direct SQL detach is refused by the trigger. No fuzzy matching.
- **Reproduction and corrected outcome:** CV27 £18,500 grouped into CV-0001 (5510 / 5530, allocation £6,500 / £12,000, assessment £6,500 / £9,000). Certificate gross £15,500, retention £775, net £14,725; CVR EFC 5510 £456,500 and 5530 £162,000. Never £31,000.
- **Product Owner decisions implemented:** split order lines limited to development-established codes (budget, CVR membership including zero-budget codes, approved orders), server-enforced on order create and amend (409 `cost-code-onboarding-required`), with single-code orders unchanged; the multi-code variation form is usable at about 1,000–1,280 px with no page overflow.
- **Local browser acceptance (real client and API, guarded test database):** the split picker offered only the seven development codes; CV27 was resolved through "Group across cost codes"; the register row and the recovery panel were refused; breakdown £15,500 / £775 / £14,725; CVR EFC £456,500 / £162,000; form checked at 1,280 and 1,000 px. One defect was found and corrected: the recovery panel still listed the grouped line (the server already refused it). Harness and fixtures removed; activation off.
- **Limitation:** the Draft certificate has no UI control to record a free-standing contractor application variation line, so CV27 was recorded through the real API during acceptance. Retained for Slice 7B.
- **Tests:** server PO-001 + TEST-002 160 tests, 157 passed, 0 failed, 3 todo, exit 0 (grouping suite 24/24); related suites 122/123 with the pre-existing `paymentCertificateRoutes` test 27 (exit 1, as before); client focused 17 files 177/177, exit 0; full client run in main 336 files, 2,636 tests, 8 failed in 6 files (exit 1): the same seven baseline failures confirmed on f94337a plus the untracked `hawthornRecoveryFixture`, none related to Slice 7A. 078 and 079 markers verified before and after; no disabled triggers.
- **Retained:** TEST-002 S25, the remaining S4 and S24 (Slice 7B); governed recovery attribution; capability-aware rollback including 079; the mandatory guarded read-only hosted inventory; remaining browser acceptance; full hosted Valhalla UAT. CE-003 remains a launch requirement. The Developments list "Packages: Unavailable" is pre-existing.
- Not committed, not deployed, activation off. No further migration without separate approval. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 7A Codex STOP, approval-time eligibility correction (local, uncommitted in main, awaiting Codex re-review)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §18.9](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Codex accepted:**
  - contractual membership, separate accounts, join intent, terms identity and frozen membership;
  - client fallback safeguards;
  - 079 classification, grouped-line exclusivity and immutable linkage;
  - rollback, concurrency and replay;
  - Draft-only certificate writes and submission locking;
  - retry ownership;
  - the independent duplicate-assessment reproduction (£15,500 / £775 / £14,725; later reconciliation 409);
  - S14 (£2,075,000; 5571 £115,000; 5580 £110,000; System Forecast £2,095,000).
- **P1:** a pre-existing multi-code Draft with unestablished 5590 could be approved into a new contractual package, and 5590 then appeared established. Reproduced first on the pre-correction code: 200, package, membership, two frozen lines, terms binding.
- **Correction (no migration):** `approveContractPackage` revalidates eligibility for a new account or a join, after the canonical freeze and before any write, excluding the candidate's own evidence. Contractual submissions are refused early. A refusal returns 409 `cost-code-onboarding-required` naming the codes and the governed onboarding route, and leaves the order pending with nothing committed. Single-code establishment, legacy (activation-off) approvals, historical approved evidence, zero-budget onboarding and replay are unchanged.
- **Targeted verification:** ten PO-001 suites, TEST-002, `poApprovalPackage`, `purchaseOrderTenantNumbering`, `criticalApplicationContainment` and `rbacIdentityFoundation`: 216 tests, 213 passed, 0 failed, 3 todo, exit 0. 078/079 markers verified before and after; no disabled triggers. The PO-001 fixtures now onboard their split codes through governed CVR membership before submission.
- **P2 (pre-exposure requirement):** the dormant VO payment-discovered regularisation must gain source-line identity, a formalisation relationship, amount and direction compatibility, and authority and substitution safeguards before any exposure. It is not exposed.
- **Retained for Slice 7B:** the application variation entry UI; a complete payment-application workflow without manual API intervention; S25, the remaining S4 and S24; governed recovery attribution; capability-aware rollback through 079; remaining browser acceptance; the mandatory hosted certificate-history inventory; the CE/VA linkage inventory; full hosted Valhalla UAT.
- CE-003 remains a launch requirement. Not committed, not deployed, activation off. Master Improvement Register v1.1 is unchanged.

## 3 December 2026: PO-001 Slice 7A Codex final GO, committed and pushed (not deployed)

Register item PO-001. Detailed evidence is in [PO-001 Design Addendum §18.10](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Final P1 verification (Codex):** 409 `cost-code-onboarding-required`; 5590 stays unestablished; the order stays Issued/Pending with complete rollback; no self-establishment; established-code new accounts and joins succeed; eligibility withdrawal detected; zero-budget onboarding then approval; isolation; single-code establishment, historical evidence and replay preserved; no legacy fallback for contractual submissions while activation is suspended; genuine legacy compatibility preserved.
- **Independent evidence:** 13/13 focused tests and 1/1 independent reproduction, exit 0; 078/079 markers and triggers intact; no disabled user triggers; diff check passed. S14 preserved (£2,075,000; 5571 £115,000; 5580 £110,000; System Forecast £2,095,000).
- **Committed and pushed** on `buildlite-V1-1` (48 files). Not deployed: hosted `068a935`, frontier 075; development frontier 079 (Category B). Activation off.
- **Next assignment: Slice 7B (not started):** application variation entry UI; complete multi-code payment-application workflow; governed recovery attribution; S4 combined credit; S24 including legacy-to-contract transitions; S25 rollback through 079; remaining integrated browser acceptance.
- **Release requirements retained:** hosted certificate-history inventory before the rounding methodology deploys; CE/VA linkage inventory; controlled migration and deployment; full hosted Valhalla UAT. The VO regularisation branch stays unexposed. CE-003 remains a launch requirement (discovery after PO-001). Master Improvement Register v1.1 and all improvement IDs are unchanged.

## 3 December 2026: PO-001 Slice 7B workflow completion and release readiness (local, uncommitted in main, awaiting Codex review)

Register item PO-001 (TEST-002 S4, S24, S25). Detailed evidence is in [PO-001 Design Addendum §19](../design/PO-001_Design_Addendum_01_Dec_2026.md).

- **Baseline** `e7c17da`. **No migration** (development frontier 079; 076–079 Category B). Not committed, not deployed; hosted `068a935` at frontier 075. Activation off; both notice-dispatch suspensions enabled; Wave C3 paused.
- **Delivered:**
  - Draft-certificate application variation entry (record, then reconcile or group, with awaiting, matched or grouped state);
  - governed explicit recovery attribution on multi-code accounts (account-code picker, no silent display code, 409 outside the account, actionable "not confirmed" message);
  - a permissioned, attributed and tenant-isolated activation and suspension control (Company › Subcontract Accounts);
  - a read-only capability-aware rollback inventory through 079.
- **TEST-002:** S4, S24 and S25 are executable and passing. `test002CommercialIntegrity` 13/13 with 0 todos.
  - S4 literals: Certificate 3 gross 151,000, retention 7,550, net 143,450; cumulative 712,000.
  - S4 combined continuation: gross 9,000, recovery −3,000, retention 450, net 5,550.
- **Local browser acceptance** (real client and API, guarded `buildlite_test`, no email): A, B, C, F, H (attribution), I, J, K, L and the activation controls passed.
  - CV27 £18,500 was grouped into CV-0001 (5510 6,500 / 5530 9,000), giving assessment £115,500, retention £5,775 and net £109,725. The claim counts once.
  - Locked record, PDF PC-1 and CVR by code agree.
  - D, E and G are covered by the DB suites only.
  - Two defects found and corrected: the entry-table refresh, and the CE mapper dropping `costCodeSelection`.
- **Observations:**
  - Baseline gap since `9b0600f`: no Draft-certificate recovery inclusion through the UI (CE-003's entry mechanism; not restored).
  - A Draft recovery is shown as "Approved" in the register (presentation only).
  - The display code appears in the approval queue and the PDF header.
  - Grouping is offered on single-code accounts.
- **Verification:**
  - Server PO-001/TEST-002 166/166; wider regression 325/325; all exit 0; markers unchanged.
  - Client: no new failures (7 baseline, 1 environmental).
  - Fixtures removed by a guarded cleanup.
- **Slice 7C plan** (plan only): addendum §19.10. **Product Owner decisions:** addendum §19.11.
- CE-003 remains a launch requirement. Master Improvement Register v1.1 is unchanged (no new IDs).

### 3–4 December 2026: PO-001 Slice 7B final bounded completion (local, uncommitted in main, awaiting Codex review)

Detail: [PO-001 Design Addendum §19.11–§19.12](../design/PO-001_Design_Addendum_01_Dec_2026.md). This supersedes the observations above.

- **Product Owner decisions:**
  - A: activation stays under `company_settings.manage`, held only by `admin` and `commercial_director` (pinned by a test).
  - B: a multi-code recovery must have an explicit account code before submission. Submit and approve return 409 `commercial-event-cost-code-required`. The certification-stage check is retained.
  - C: a non-recovery CE on a multi-code account needs a deliberate code from the development-established codes before submission. Single-code is unchanged; no CE-003.
  - D: recovery inclusion in a Draft certificate is restored.
- **Recovery workflow:**
  - An editable deductions panel in Draft Stage 3 shows eligible approved recoveries, each with its CE, cost code, previously recovered and remaining amounts.
  - Deliberate add, amend and remove through the existing `commercialLines` save. The server validates eligibility, sign, duplicates and remaining limits.
  - Separate gross and recovery schedules and combined CVR attribution are unchanged.
  - Draft-only mutation; frozen locked evidence.
- **Presentation:**
  - Draft recovery status is shown truthfully.
  - "Subcontract account spanning N cost codes: …" in the Payment Approval queue, the release worklist and the document header.
  - Grouping is offered only on multi-code accounts.
  - Browser defects fixed: Edit draft for Draft recoveries; the signed value on recovery edit; the blank recovery reference on the document.
- **Browser acceptance** (guarded `buildlite_test`, real client and API, no simulated financial responses; seed run I9IR):

| Scenario | Expected | Actual |
|---|---|---|
| A recovery deduction (CE-0005, £3,000 on 5520) | Gross £115,500; recovery £3,000; retention £5,775; net £106,725 | Same, frozen at lock; PDF and Payment Approval agree |
| A gross by code | 5510 £66,500; 5520 £40,000; 5530 £9,000 | Same |
| A combined by code | 5510 £66,500; 5520 £37,000; 5530 £9,000; total £112,500 | Same (frozen schedule and CVR P01 storyboards) |
| A duplicate / limit | Cannot deduct beyond the remaining amount | £3,500 refused; API duplicate and over-limit lines 400; Certificate 2 offers nothing; CE-0005 Closed / Fully recovered |
| B pro-rata £10,000 over three equal forecasts | 3,333.34 / 3,333.33 / 3,333.33 | Same; saved only after deliberate acceptance |
| C matrix extension after joined order (£20,000 on 5510) | Reconciled; total £2,020,000 | Same |
| D valuation-basis change (£200,000 → £190,000 after £6,500 certified; moved to 5%) | Disclosure −£325; movement £3,000 | Same; frozen `valuationBasisChange` on lock |
| Certificate 2 | Gross £7,500 (5510 £5,000; 5520 £1,500; 5530 £1,000); retention £375; net £7,125 | Same |

- **Tests:**
  - Server: 21 targeted suites 381/381, then 111/111 after the final fixes; all exit 0; markers unchanged.
  - Client focused: 118/118, plus consumer suites 110/110; Vite build exit 0.
  - Remaining client failures are the recorded baseline.
- **Fixtures** removed by a guarded cleanup. Activation is suspended and the tenant has no activation events. No email was sent.
- **Limitations:**
  - "Recoveries: £-…" sign formatting (pre-existing).
  - A leading "/" in the PDF header when a package has no description (pre-existing).
  - The recovery table scrolls at narrow width.
  - The CVR storyboard commitment group lists whole-order records per code (pre-existing).
- **Retained for 7C:** hosted read-only inventory; CE/VA linkage inventory; the missing-versus-contradictory interpretation; the 076→079 sequence; backup; matching API and client deployment; capability-aware rollback; separate activation approval; independent Valhalla UAT.
- Master Improvement Register v1.1 is unchanged (no new IDs). No migration, commit, push, hosted access or deployment.

### 4 December 2026: PO-001 Slice 7B Codex STOP, targeted P1/P2 corrections (local, uncommitted in main, awaiting Codex review)

Detail: [PO-001 Design Addendum §19.13](../design/PO-001_Design_Addendum_01_Dec_2026.md).
- **Accepted by Codex (not reopened):** ownership; recovery attribution and workflow; S4; S24; the browser evidence. The figures were gross £115,500, recovery £3,000, retention £5,775, net £106,725; combined 5510 £66,500 / 5520 £37,000 / 5530 £9,000; S4 Certificate 3 £151,000 / £143,450 and Certificate 4 £9,000 / £3,000 / £5,550. The `commercialEventVariationAccountForecast` ×2 failures are confirmed baseline.
- **P1, reproduced then corrected:**
  - Before: CV27 was recorded twice on one application and both lines grouped, so £31,000 was assessed for £15,500.
  - After: 409 on the second CV27; concurrent attempts 201/409/409 with one line; £15,500. Later applications may carry revised cumulative claims. The same reference is allowed on another package; tenants are isolated.
  - A request-ID replay returns the original line, and a changed payload returns 409. On the client, 502/503/504 and network errors keep the exact operation for retry, and 4xx is definite.
- **P2, reproduced then corrected:**
  - Before: an enabled clean tenant was reported as supporting rollback to 068a935.
  - After: refused, naming the activation. The suspended-with-history mode states its operational position. Pending intent and capabilities still refuse. Evidence gaps fail closed; the decision is database-wide.
- **Tests:** Server: 10 focused suites run sequentially, 204/204, all exit 0. po001VariationGrouping 39/39 (after the Slice 7A fixture adaptation below; the first run was 38/1 on that fixture alone); applicationVariationReconciliation 5/5; existingVaApplicationClaim 4/4; paymentAuthorityCombinedApproval 95/95; cumulativeVariationPermissions 3/3; paymentNoticePreparation 5/5; test002CommercialIntegrity 13/13; variationAccountCertificateAssessment 4/4; variationAssessmentSaveContract 5/5; po001CertificateAttribution 31/31. The unmodified teardown of variationAccountCertificateAssessment leaves four user triggers disabled; they were re-enabled on buildlite_test and the markers match the pre-run state. Client: 15/15 and 99/99; build exit 0. Markers unchanged; no migration.
- The CVR storyboard commitment-group observation stays a presentation/UAT item (CVR-007 family).
- The mandatory 7C gates are unchanged, with rollback now activation-aware. CE-003 remains a launch requirement. Master Improvement Register v1.1 is unchanged.

### 4 December 2026: PO-001 Slice 7B Codex STOP, ownership, reference and rollback-quiescence correction (local, uncommitted in main, awaiting Codex review)

Detail: [PO-001 Design Addendum §19.14](../design/PO-001_Design_Addendum_01_Dec_2026.md). Codex independently accepted the server P1/P2 corrections (§19.13).
- **Client ownership:** Codex's delayed-success race was reproduced (B's fields cleared by A's late success) and corrected with the Slice 6 operation/attempt ownership model. A's late success, uncertain outcome or refusal now leaves B intact.
- **References:** surrounding whitespace and case are ignored; inner whitespace is significant (`CV 27` ≠ `CV  27`). The same rule applies on both server creation paths and the client.
- **Rollback:** an incompatible-version rollback requires an enforced write-quiescence window (API suspended, database read-only default, backends terminated, probe write refused) from the final inventory until the target is verified. Otherwise it is excluded. *(Superseded by the binding rollback decision below: not an approved write barrier.)*
- **Older entry screens:** an accepted pre-exposure limitation (no request identity; not exposed).
- **Tests:** client 21/21; Server, full focused suites: po001VariationGrouping 40/40 and applicationVariationReconciliation 5/5, both exit 0, no unhandled errors. Two unmodified baseline teardowns (applicationVariationReconciliation, and variationAccountCertificateAssessment in §19.13) leave user triggers disabled, and the first re-applies older migration SQL over the 078 protect_variation_account_identity function. Both were restored on buildlite_test (triggers re-enabled; idempotent 078 re-applied, which 079 does not overlap), and the markers match the pre-run state. Markers unchanged.
- Mandatory 7C gates retained, plus enforced write quiescence. CE-003 remains a launch requirement. Master Improvement Register v1.1 is unchanged.

### 4 December 2026: PO-001 Slice 7B Codex final GO, binding rollback decision and commit

Detail: [PO-001 Design Addendum §19.15](../design/PO-001_Design_Addendum_01_Dec_2026.md).
- **Final independent acceptance:**
  - delayed-success reproduction, operation/attempt ownership and reference semantics passed;
  - client 41/41, focused server 5/5, exact race reproduction, all exit 0;
  - 078/079 intact; no disabled triggers; no migration.
  - S4 and S24 accepted; S25 accepted subject to the rollback restriction. All earlier commercial and financial findings remain accepted.
- **Binding rollback decision:** Routine rollback to `068a935` is **excluded** until enforced write quiescence has been independently established and verified (Product Owner binding decision, 4 December 2026). The previously proposed read-only default procedure (Render API suspension, `default_transaction_read_only`, backend termination and a probe write) is **not** an approved write barrier: `BEGIN READ WRITE` overrides the default, and suspension plus termination does not prevent an overriding client from reconnecting. Forward corrective release is the normal recovery strategy. Category C database recovery requires separate explicit approval. The read-only compatibility inventory (`po001_rollback_compatibility_readonly.js`, database-wide) remains mandatory evidence for any future proposed older-version rollback, but does not authorise one on its own.
- **Committed and pushed** on `buildlite-V1-1` (not deployed). Slice 7C awaits separate authorisation, with every gate retained (addendum §19.15).
- Retained: the CVR storyboard observation (UAT), the older entry-screen request identity requirement and the dormant VO regularisation safeguards. CE-003 follows PO-001. Master Improvement Register v1.1 is unchanged.


### 7 December 2026: hosted Valhalla UAT, multi-cost-code PO entry corrections (Codex GO; committed; Category A, awaiting manual release)

**Independent acceptance.** Codex GO, 7 December 2026, accepting all four commercial requirements:
- company-master procurement eligibility;
- CVR recognition of unbudgeted commitments, with the locked Site Start Budget and unestablished null budgets preserved;
- refusal of unsupported multi-code routes, including activation suspension before approval;
- the CVR description fallback, with no financial or snapshot changes.

Independent verification: 6 database tests, 1 label test and 19 client tests passed, all exit 0. Committed and pushed on `buildlite-V1-1`. Valhalla's activation state and both notice dispatch suspensions are unchanged.

Hosted `9c7bb9d` / frontier 079, Valhalla Homes Ltd, Welford Road. These are bounded corrections under the existing **PO-001** entry. There is no migration, no eligibility rule change and no hosted data change.

| Finding | Register | Root cause | Correction |
|---|---|---|---|
| UAT7-01 Unclear allocation mode | PO-001 (UX-014 standard) | The header picker sat in Order Details, while an inconspicuous "Split across cost codes" toggle sat in Line items. | See UAT7-01 below. |
| UAT7-02 Numbers without descriptions; word search fails | PO-001 | Two causes, see UAT7-02 below. | See UAT7-02 below. |
| UAT7-03 Codes beginning with 4 not found | PO-001 | Two contributing causes; one hosted fact outstanding. See UAT7-03 below. | See UAT7-03 below. |

**UAT7-01 correction.** Order Details now has an explicit **Single cost code / Multiple cost codes** choice.
- Single mode shows the header picker. Multiple mode shows a picker on each line and an explanatory note.
- Switching to Multiple keeps descriptions, quantities and rates, and puts every line explicitly on the order's code.
- Switching back to Single is refused while lines use different codes, so no value moves between codes. When all lines share one code, that code becomes the order code.
- In Multiple mode every line must have a code.
- The order header sent is the carried order code when a line still uses it, otherwise the first line's code. This matches the server's existing header-code rule.

**UAT7-02 root cause.** The Valhalla chart was imported through onboarding and keeps its wording in `cost_codes.description`. Its `trade` and `element` columns are empty: 444 active codes per the 7C.1 extract, for example 4101 "Enabling Works".
- The Slice 7A line picker used a separate server list whose labels were built from `trade`/`element` only, so each label collapsed to the bare number.
- It also searched only those fields.
- Reproduced: the released service labels a description-only fixture `['5470', '5545', '5571']`.

**UAT7-02 correction.** The line picker now reuses the established company picker data and search: number, description, trade and element, with the same "code — description" presentation. The server label also carries the description, which corrects the recovery-attribution picker too.

**UAT7-03 contributing causes.**
1. Typing over an already chosen code lost the first keystroke. The picker cleared the stored value and then re-synchronised the input, so typing "41" searched for "1". This was reproduced in the browser and is fixed in the shared picker; it applied to the header picker too.
2. Line codes are limited, by the Product Owner's 3 December decision, to codes established in the development: budget lines, CVR cost-code membership and approved orders. Every approved Welford Road order is on a 5-series code (7C.1 extract).

**UAT7-03 correction.** Superseded by the Product Owner decision below. The interim greyed treatment of codes outside the development has been removed. No hosted diagnostic was needed.

**Verification.**
- Vitest: `POForm.supplierOrderType` 17/17 and `CostCodeSelect` 4/4, using production-shaped description-only codes.
- Server: a new label unit test (1/1) and `po001VariationGrouping` 40/40 on the guarded `buildlite_test`.
- Local browser, real app and API, Valhalla-shaped fixture:
  - single-code header search for "demol" finds 4110 — Demolition;
  - switching to Multiple keeps the lines;
  - "drain" finds 5470 — Plot Drainage;
  - Net by cost code is 5571 £60,000 + 5470 £15,000 = £75,000;
  - Multiple → Single is refused;
  - Save Draft returns 201 with header 5571 and line codes 5571/5470, and the order reloads in Multiple mode.

**Separate non-blocking observation (not implemented).** Development status can be chosen at creation, but there is no obvious route to edit it afterwards; Welford Road remains Planning. No existing register ID covers this; DEV-001 (retirement/supersession) is related but distinct. Recorded as a candidate for the next register update: review whether status has a functional purpose before adding an editing route. Master Improvement Register v1.1 is unchanged.

**Product Owner decision, 7 December 2026: procurement eligibility (supersedes the 3 December development-established restriction for purchase orders).**
- **Eligible codes.** Every active, unique Company Cost Code of the tenant may be used on single- and multi-code orders.
- **No prerequisites.** No budget, CVR membership, previous order or onboarding step.
- **Retained.** Tenant isolation, canonical identity, active-code validation and approval authority.

**Correction.**
- The server checks every split-order line code against the active company master at save and amend (409 `cost-code-not-active` otherwise). At submission and approval the existing canonical attribution gate keeps precedence (409 `order-lines-not-attributable`, per-line detail).
- Line pickers offer the full company master, with no greyed codes.
- **Kept from the hosted UAT corrections.** The Single/Multiple choice, descriptions and search fixes.
- **CVR recognition.** This reuses the existing CVR engine (rows from the union of committed, budget and other sources):
  - a code missing from an established Site Start Budget is recognised at £0 original budget, with the locked benchmark unchanged;
  - with no budget authority the budget stays unestablished.

**Verification.**
- **Tests.** New server tests: 3, in `po001VariationGrouping` 40/40. Client tests: 31/31.
- **CVR figures.**
  - 5590 committed £8,000 at £0 / £0 budget beside SSB 5510 £100,000 (committed £20,000); budget authority unchanged.
  - Without a budget: 5520 £1,200 and 5590 £300 committed with null budget, and 0 budget events.
- **Regression.** `po001ContractPackageIdentity` 28/28 and six further focused suites passed sequentially.
- **Local browser.**
  - Single code 4101 on a development with no budget or CVR: approved, £12,000 committed with the budget still unestablished.
  - Multiple codes 4110 £5,000 (not in the budget) + 5470 £20,000 against a £125,000 Site Start Budget: approved.
  - Draft CVR shows 4110 at £0 budget, £5,000 committed, −£5,000 variance. Original budget unchanged at £125,000.
  - Fixtures removed.
- **Observation.** The CVR worksheet Description was blank ("—") for a code recognised only through a commitment. Corrected in the release closeout below.
- **Detail.** [PO-001 Design Addendum §20](../design/PO-001_Design_Addendum_01_Dec_2026.md).

**Release closeout (Product Owner, 7 December 2026).** The eligibility principle and browser results were accepted. Two bounded corrections were made, with no migration and no hosted data change.
- **Multiple mode restricted to contractual subcontract orders.** A contractual subcontract order is a subcontract order while contractual accounts are active.
  - **Client.** The Single / Multiple choice is offered only for such an order. An existing split order on another kind is shown unchanged with an explanation, never collapsed, and must be made single deliberately before saving.
  - **Server.** 409 `multi-code-not-supported` at save, amend, submission and approval. A split order already pending on the legacy route can be rejected but not approved.
  - **Unchanged.** Approved historical records and single-code orders.
- **CVR description fallback.** A live CVR row with no input or budget description takes the company cost-code master description. Locked snapshots, identity, budgets and values are unchanged.
- **Verification.**
  - Server: `po001VariationGrouping` 41/41, `po001ContractPackageIdentity` 28/28, and the focused CVR suites passed.
  - `cvrCommercialHierarchyAuthority` tests 3 and 4 fail identically with the committed engine (test fixture: "Permission required: cvr.submit"), so they are pre-existing.
  - Client 33/33.
  - In the browser, Materials and Plant offered no Multiple choice. A split order changed to Materials was kept, explained and blocked. The CVR worksheet showed 4110 "Demolition".
- **Detail.** [PO-001 Design Addendum §20.1](../design/PO-001_Design_Addendum_01_Dec_2026.md).

**Improvement Register candidate (for the next register update; no existing ID): multi-code allocation for non-contractual procurement.**
- **Today.** Materials, plant and other non-contractual orders cannot use Multiple cost codes, because their CVR commitment is attributed to the order's header code.
- **Long-term intention.** Correct line-by-line multi-code allocation across all appropriate order types.
- **Status.** Not developed now. Master Improvement Register v1.1 is unchanged.


### 7 December 2026: hosted Valhalla UAT, S0019 mixed valuation setup (Codex final GO; committed; Category A, awaiting manual release)

**Context.** The Product Owner approved multi-cost-code subcontract order S0019, Brookfield Drainage Ltd, for £858,000.

| Code | Description | Value | Valuation |
| --- | --- | --- | --- |
| 2420 | Sewers | £125,000 | Percentage |
| 4210 | Roads | £150,000 | Percentage |
| 5110 | Foundations | £358,000 | Plot matrix |
| 5515 | Drives | £175,000 | Plot matrix |
| 3342 | Services | £50,000 | Percentage |

The workbook `docs/test-data/Valhalla Homes/S0019 Matrix.xlsx` has the following layout:
- **Header row:** Plot, House type, Plot Build G Works, Drives.
- **Cost-code reference row:** "Cost Code", blank, 5110, 5515.
- **Plots:** 75 plot rows.
- **TOTAL row:** £358,000 and £175,000, which together reconcile to £533,000.

**Existing workflow.** The workflow is available in the UI, but it is not discoverable. Open the package, then the **Order Matrix** tab:
1. **Import your valuation matrix.** This is plot × stage only.
2. **Non-plot works** card, below the matrix. It appears only for a contractual package. Use **Add non-plot works**, then **% complete**, to add an item with a description, cost code and value.
3. In the same card, choose **Plot stage cost codes**, one code per imported stage column.
4. The **Matrix against order, by cost code** reconciliation compares each code with the approved order lines. A code that does not reconcile blocks certification of that code.
5. Plot cells and non-plot items are certified in one consolidated payment certificate (Slices 4–5).

**Defect reproduced locally with the supplied workbook.** The plot-stage importer treats every header column after the first as a payment stage, and every row with a plot label as a plot. As a result:
- **House type** is imported as a stage, and its numeric values (354, 242) are imported as money. Values such as "242 A" become 242.
- The **Cost Code** row is imported as a plot with values £5,110 and £5,515.
- The import therefore shows 76 plots and 3 stages, with an imported total of £566,230. The expected result is 75 plots, 2 stages and £533,000.
- The TOTAL row is correctly excluded. The fractional total in the Drives column has no effect.

**Gaps.**
- **G1: Importer.**
  - A descriptive column such as House type is not recognised as a plot attribute.
  - A cost-code reference row is not recognised, and its codes are not used to map stages to cost codes.
- **G2: Duplicate entry.** The QS has to re-key the 2420, 4210 and 3342 values (£325,000) as % items, although they are already on the approved order lines. The plot stage codes also have to be chosen by hand.
- **G3: Discoverability.**
  - Nothing on the Order Matrix tab says that percentage scope belongs under "Non-plot works".
  - The import introduction describes plot × stage matrices only.

**Proposed smallest correction (approved by the Product Owner, 7 Dec 2026; implemented below).** Client only, with no migration.
- **Importer.**
  - Treat a column headed House type, Type, Description or Notes as a non-value plot attribute.
  - Recognise a first-column "Cost Code" row as a stage-to-code map. Do not import it as a plot.
- **Non-plot works.**
  - Pre-fill the plot stage cost codes from that map when the codes match the order's lines.
  - Offer one action, "Value remaining order lines by % complete". It creates one % item per order code not covered by the matrix, at that line's approved value. For S0019 that is 2420, 4210 and 3342, totalling £325,000. The QS confirms with no re-keying.
- **Wording.** Add one line on the Order Matrix tab explaining how percentage scope is combined with the plot matrix.
- **Acceptance.** S0019 reconciles £858,000 across five codes and produces one consolidated certificate.

**UAT observations (Product Owner).**
- **Contractual account activation was not discoverable.** The Product Owner could not find where contractual accounts are activated. Multiple cost codes, mixed valuation and line-level commitment all depend on this activation.
- **No explanation when Multiple is hidden.** The PO form hides the Single / Multiple cost-code choice on a subcontract order while contractual accounts are inactive. It gives no explanation, and it says nothing for the Materials or Plant types either. Proposed: a one-line note under the cost-code field, for example "Multiple cost codes are available on subcontract orders when contractual accounts are active."
- **Status.** Both are recorded for the next register update. They have no existing ID, and Master Improvement Register v1.1 is unchanged.

**Correction implemented (local, uncommitted; awaiting independent review).** The findings were accepted and the targeted correction approved. There is no migration, no new valuation engine and no hosted change. Existing components, valuation methods and reconciliation safeguards are reused.
- **Importer (`excelImport.js`).**
  - House type, Type, Description, Notes, Phase and Block columns are plot attributes, never stages. The house type is kept on each plot.
  - A first-column "Cost Code" row is read as stage attribution and is never imported as a plot. TOTAL rows remain excluded.
  - Stage totals and the imported total are summed in pence.
  - A workbook with no descriptive column and no cost-code row imports exactly as before.
- **Stage attribution on import (contractual packages only).**
  - A first import starts the mixed extension with the workbook's codes.
  - A re-import fills only stages that have no code yet, so a deliberate QS allocation is never overwritten.
  - An existing legacy matrix keeps its identities.
  - Legacy packages are unchanged.
- **Remaining order scope (Non-plot works).**
  - Lists approved order lines that no plot stage or non-plot item values, with their order description, code and approved value.
  - The QS chooses % complete, measured quantity × rate or agreed stages and adds one line, or uses "Add all N as % complete". Nothing is re-keyed.
  - The list is recomputed from the draft, so repeating the action or re-importing never allocates a code twice.
  - A partly covered code is left to the existing per-code reconciliation, which still blocks certification until it is resolved or accepted.
- **Discoverability.**
  - A "How this account is valued" guide (plot matrix, non-plot works, reconciliation) appears on the Order Matrix tab of contractual packages.
  - A valuation basis summary shows plot matrix, non-plot works, valuation basis and approved order.
  - Stage codes are visible.
  - The import preview shows House type and the Cost code row. The review shows totals and codes by stage, plus a non-plot works hint.
- **PO form.** When contractual accounts are off, a note reads: "Multiple cost codes are available on subcontract orders when contractual subcontract accounts are active (Administration → Company → Subcontract Accounts)."
- **Server (additive).**
  - The matrix validator keeps an optional plot `houseType`.
  - Reconciliation rows carry the approved order-line description.

**Verification.**
- **Client tests.** Focused tests: 44/44. These include the actual `S0019 Matrix.xlsx` (75 plots, £358,000 on 5110, £175,000 on 5515, £533,000 total) and a production-shaped fixture.
- **Related client suites.** 566/570. The 4 failures (certificate and order-matrix hydration, package workspace launch) fail identically with the committed component code restored, so they predate this change.
- **Server tests.** `orderMatrixValidation` 9/9, `orderMatrixRoutes` 25/25, `po001MixedValuation` 19/19 (including the new S0019 test) and `po001CertificateAttribution` 31/31. All were run sequentially on `buildlite_test`.
- **Server S0019 test.** Through the real API it covers:
  - reconciliation of £858,000 across the five codes;
  - one locked certificate: 2420 £25,000, 3342 £25,000, 4210 £15,000, 5110 £47,733.30 and 5515 £23,333.30, with £136,066.60 gross and £6,803.33 retention;
  - CVR certified cost by code equal to the certificate;
  - commitment by code unchanged.
- **Local browser, guarded test database.** The S0019-shaped approved order was S0110 (£858,000).
  - **Import.** The workbook was uploaded and imported as 75 plots and 2 stages attributed to 5110 and 5515, with £533,000 imported and house types kept.
  - **Remaining scope.** 2420, 3342 and 4210 (£325,000) were offered and added as % complete with no re-keying. All five codes were reconciled, giving an £858,000 valuation basis. After reload and Edit, nothing was offered again.
  - **Certificate 1.** Plots 1–5 at 100%, Sewers 20%, Services 50% and Roads 10%.
    - Submitted, approved and locked at £100,533.30 gross, £5,026.67 retention and £95,506.63 net.
    - Frozen cost-code breakdown: 2420 £25,000, 3342 £25,000, 4210 £15,000, 5110 £23,866.65 and 5515 £11,666.65.
  - **CVR engine.** Certified and committed values by code agree with the certificate and the order.
  - **PO form.** The note was shown with activation off.
  - **Cleanup.** Fixtures were removed and activation was restored to its previous (off) state.
- **Evidence.** Screenshots are in the worktree under `.claude/uat-evidence-s0019/`. They are local evidence and are not for commit.

**Observations (no change made).**
- The certificate grid's "Plot / House Type" column shows the plot label only.
- The package header reads "Unknown Development". This also happens on packages that pre-date this change.

**Review correction (Codex, 7 Dec 2026): cost-code identity.** The importer no longer strips a trailing ".0" from Cost Code row references. Cost codes are kept exactly as the workbook displays them (5110.0 stays 5110.0, 0510 keeps its zero). The server's existing exact match to the approved order lines resolves them. A reference not on the order is reported as "not on the approved order" and blocks certification until it is explicitly resolved. It is never substituted with a similar code. Regression tests: client `excelImport.plotStage.test.js` (fails on the old code with 5110.0 → 5110) and server `po001MixedValuation.test.js` (£100 on 5110.0 certifies to 5110.0; an unmatched 5110.0 is not folded into 5110). The S0019 workbook acceptance is unchanged.

**Final independent acceptance (Codex, 7 December 2026).** Codex issued final GO. Both independent cost-code identity challenges pass with exit 0, and the P1 finding is resolved. All earlier S0019 acceptance stands:
- 75 plots and a £533,000 imported matrix.
- £325,000 of remaining scope.
- An £858,000 reconciled valuation basis.
- Duplicate-adoption safeguards.
- Certificate: £100,533.30 gross, £5,026.67 retention and £95,506.63 net.
- Correct CVR attribution by cost code.

Committed and pushed on `buildlite-V1-1` as a Category A, application-only release: no migration, and the frontier stays at 079. The Product Owner deploys manually: Render commit selection first, then the matching Netlify publication. Local browser evidence, the client workbook and temporary harness files are not committed.

**Outstanding non-blocking UAT observations (retained, not developed).**
- House type is missing from the certificate grid.
- The package header shows "Unknown Development".
- Bulk plot selection usability in the certificate grid is to be reviewed during independent UAT.

### 7 December 2026: independent Valhalla UAT, S0019 percentage valuation monetary entry (Option A approved; Codex final GO; committed, awaiting manual release)

**Finding.** On Certificate 1 the QS wanted to assess £12,500 against the £150,000 Roads non-plot item, which is valued by percentage. Only a percentage can be entered, and percentages are held to 2 decimal places. Entering 8.333333333% is stored as 8.33%, which gives £12,495.00.

**Persistence model (inspected).** Certificate progress and frozen cells are stored in the JSONB `payload`, so no schema migration is needed. However, a percentage cell's money is always derived as round(contract × cumulative% at 2 d.p.). That derivation is repeated and enforced in several places:
- the progress validator;
- the certificate engine and cumulative-entitlement rule;
- the locked-history evidence verifier, which recomputes every frozen value from its recorded percentage;
- the valuation-schedule rounding verifier;
- the client calculation mirror.

An exact monetary assessment therefore cannot be kept by the client alone; the derived figure would fail the verifiers. Preserving it requires a change to the certificate financial model (no migration), which was reported to the Product Owner before implementation.

**Decision (Product Owner, 7 December 2026).** Option A was approved: for percentage-valued non-plot items, the exact cumulative £ assessment is the authority. No migration, and no historical data is rewritten.

**Correction implemented (local, uncommitted).**
- **Entry.** Each percentage-valued non-plot item now has two fields in the existing Non-plot works table: % and £.
  - Each field previews the other.
  - Only the field the QS edits is saved. Moving between the fields without an edit saves nothing.
  - A £ entry is saved as exact integer pence (`cumulativeAssessmentPence`). The % shown alongside it is indicative and labelled "£ assessed; % indicative".
  - A reduction below the amount actually certified needs a correction reason, as before.
- **Calculation.** Assessed cells carry explicit, versioned calculation-basis metadata: `calculationBasis: cumulative_assessment_v1`.
  - Current certification = cumulative assessment − actual previous certification.
  - The opening position is the identity's last frozen cumulative. Historic rounding drift is frozen as `previousCertifiedValue`, as under `cumulative_entitlement_v1`.
  - Once an identity is assessed, a later % entry sets the cumulative entitlement at the approved value (50% of £150,000 = £75,000).
- **Server authority.** The server validates the assessment against the approved valuation basis: whole pence, from £0 up to the approved value. It refuses an entry carrying both an assessment and a movement, and refuses assessments on plot, measured and staged cells. It ignores client-calculated money.
- **Verification paths.** The following all verify assessed cells from their frozen pence, never from the indicative %:
  - the locked-history evidence verifier (server and client mirror);
  - the valuation-schedule rounding verifier;
  - source-authority governed-correction detection and evidence fingerprint;
  - the correction audit.
- **Unchanged.** Cells without `calculationBasis` (every historical cell) keep their original calculation and verification rules. Plot-cell, measured and staged valuation are untouched. Existing drafts recording a % remain valid.

**Defect found during browser verification and fixed.** The client's progress merge (`applyPositionalProgressPatch`) dropped entries with no % or quantity, so the first browser save stored empty progress. It now carries assessments, and a regression test covers it.

**Acceptance.**
- **Local browser on the guarded test database** (S0019-shaped order, Roads £150,000):
  - Certificate 1: £12,500 entered (8.33% indicative), saved and reloaded unchanged, then submitted, approved and locked. Gross £12,500.00, retention £625.00, net £11,875.00. The frozen cell holds 1,250,000 pence on 4210.
  - Certificate 2: £20,000, movement +£7,500.00.
  - Certificate 3: £18,000 refused until a reason was given, then −£2,000.00 with the reason frozen.
  - Certificate 4: 50% entered, previewing £75,000.00 and saving +£57,000.00.
  - A read-only check showed the schedule reconciling with no rounding rows and CVR £18,000 on 4210.
- **Tests.**
  - Server (sequential, `buildlite_test`): two new lifecycle tests covering all seven acceptance points, including a percentage-only history (8.33% → £12,495) then £12,500 certifying £5. The affected suites give 164 pass. The 8 failures predate this change: test 27 (known baseline) and 7 schedule-document tests failing on an unrelated mock query.
  - Client: 10 new tests (calculation mirror, cell model, progress merge, entry component). Related suites give 544 pass; the 4 failures predate this change.
- **Evidence** (local, not for commit): `.claude/uat-evidence-s0019-monetary/` in the worktree. Fixtures were removed afterwards, and activation was restored to off.

**Independent review P1 (Codex, 7 December 2026) and correction.**
- **Finding.** The measured branch of the server valuation returned before the unsupported-method check. A `cumulativeAssessmentPence` entry on a measured item (£10,000 basis, saved £2,500 quantity assessment) returned 200, replaced the saved quantity and allowed certification at £0.
- **Correction.** The check now runs before every valuation branch, so a £ assessment on a measured, staged or plot cell is refused with 400 before anything is valued or saved.
- **Regression test** (`po001MixedValuation.test.js`). It reproduced the defect before the correction and passes after it. It also shows:
  - saved progress and the draft version stay intact for measured, staged and plot cells;
  - valid measured quantity and percentage / £ entry still certify.
- The mixed-valuation suite gives 24 of 24.

**Final independent acceptance.** Codex final GO on 7 December 2026. The unsupported-method challenge passed with exit 0, and all earlier commercial and financial findings remain accepted. Committed and pushed on `buildlite-V1-1` as a Category A, application-only release: no migration, frontier 079. The Product Owner deploys manually: Render commit selection, then the matching Netlify publication. Existing draft and Locked certificates, Valhalla's contractual activation and both notice dispatch suspensions are preserved.

### 7 December 2026: independent Valhalla UAT, S0019 multi-code Variation Order (PO approved; Codex GO; committed, awaiting manual release)

**Finding.** S0019 CV-0001 (Prelims additions, contractor reference VO01) is one contractor variation spanning two cost codes: VA-0001 on 3380 Road Cleaning (£2,500) and VA-0002 on 3410 Skips (£5,000). Neither code is on the original order. The investigation found:
- A direct VO could only use the package cost code.
- A direct VO could link to only one Variation Account item.
- There was no route from a multi-code variation to its formal instruction.

The QS also had to click Create Variation Order twice to reach the form. The Claim / add code form had three faults, reproduced in the local browser before correction:
- It stayed open with typed entries after another Variation Account action was opened.
- "New multi-code variation" silently replaced a typed claim.
- An earlier "CV-0001 saved" message stayed on screen after the form was reopened and cancelled.

**Decision (Product Owner, 7 December 2026).**
- A VO may introduce any valid active company cost code. Neither an existing budget nor an existing commitment is required.
- One formal VO may carry several cost-code lines, through the existing VO mechanism, approval workflow and document.
- A **Raise Variation Order** action is provided on an existing multi-code variation. It pre-populates descriptions, governed codes, QS forecast values and the contractor reference, and the values stay editable.
- Each linked VO line keeps its own VA identity and code, validated server-side.
- Direct VOs need no VA or CE and also support several codes.
- A VO remains optional for variation certification.
- Correct the form lifecycle without discarding input.

No migration, no historical rewrite and no new VO mechanism.

**Correction implemented (local, uncommitted).**
- **Per-line linkage (server, no migration).**
  - A direct VO's `terms_override.directInstruction` now records `lineLinks` (`lineId` → `variationAccountItemId`). The request sends `{lineIndex, variationAccountItemId}`.
  - The legacy single `variationAccountItemId` still reads and applies to every line.
  - Every line must be linked exactly once. Each linked item must be active, in the same tenant and package, and on the same canonical cost code as its line (by `cost_code_id`, otherwise by code identity). This is enforced on create, update, submit and issue.
  - On issue, `reconcileDirectVariationAccount` writes one `variation_order_line` authority allocation per line to that line's own VA item. VA exposure becomes forecast − authority, so nothing is double counted.
  - The existing overlap, corrective-predecessor, "cannot be silently replaced" ambiguity, approval and audit safeguards now run per linked item.
  - The certification-integrity identity join reads each line's own link.
  - The package-code-only restriction on direct VO lines is removed; any active company code is accepted.
- **Client.**
  - The Create Variation Order panel takes multiple lines, each on any active company code (or the package code), with Add line / Remove.
  - In "Reconciles existing Variation Account items" mode, each line selects its own VA item and takes that item's code.
  - A **Raise VO** button on each multi-code variation (not offered on payment certificates) opens the panel in one step. It is pre-filled with one linked line per VA line, at the QS forecast, with the contractor reference and an audited reason.
  - Create Variation Order opens the form in one click.
  - The VO drawer holds a linked line to its VA code ("Formalises VA-x; its cost code is kept"). Other lines may use any active company code.
- **Form lifecycle.**
  - While a multi-code form has unsaved entries, starting or opening another variation is blocked, with a title explaining why.
  - Opening another Variation Account action keeps the entries and says "Unsaved variation entries are kept below. Save or discard them." An untouched form simply closes.
  - Cancel is the explicit discard and is titled as such.
  - Opening any form clears an obsolete success message.
  - Unsaved entries register with the navigation guard, separately from the existing unconfirmed-save protection.

**Acceptance.**
- **Server tests** (sequential, `buildlite_test`).
  - Three new S0019 lifecycle tests in `po001VariationGrouping.test.js`:
    1. **Full formalisation.** Before issue: formal £858,000, exposure £7,500, forecast £865,500. After one linked £7,500 VO: formal £865,500, exposure £0, forecast £865,500, remaining forecast liability £701,540.06 (after £163,959.94 previously certified). Also covered:
       - one authority allocation per line;
       - CVR commitment attributed per code, with total committed £865,500 and no double counting;
       - the issued document has two lines and is immutable;
       - later certification of VA-0001 £2,500 gives certified £166,459.94 and remaining £699,040.06.
    2. **Partial formalisation.** A £2,000 VO gives formal £860,000 and exposure £5,500. A second overlapping VO is refused at issue, and VA-0002 is then formalised separately. Cross-code, foreign-package, malformed-link and draft code-move attempts are refused.
    3. **Independent direct VO.** 5110 £1,200 plus 3380 £300 gives formal £859,500, exposure £7,500 and forecast £867,000, with CVR committed per code. An inactive code is refused.
  - The three earlier tests asserting the package-code-only rule now assert the new decision.
  - Results: directVoPackageCostCodeInheritance 7/7, variationOrderFoundation 18/18, variationCertificationIntegrity 14/14, paymentAuthorityCombinedApproval 95/95, po001VariationGrouping 44/44.
- **Client tests.**
  - `DirectVariationOrderPanel` was rewritten (6 tests): multi-code lines, per-line links, Raise VO prefill and editing, unsaved-entry guard, refusal kept on screen.
  - `PackageVariationGroups` gained 3 lifecycle / Raise VO tests. Existing protection tests now separate unconfirmed-save protection from unsaved-entry protection.
  - Three earlier assertions expected switching to stay enabled while kept entries were unsaved; they now expect it blocked.
  - One `VariationOrderDrawer` test was updated to the new alternative-code decision.
  - The affected files give 82/82. The full client suite gives 2,703 pass and 9 fail, none in changed files:
    - 7 fail identically on a clean checkout of `3474bb2`;
    - 1 is in main's unrelated dirty `DevelopmentWorkspace.orderMatrices.test.jsx`;
    - 1 is the Hawthorn recovery fixture, which needs a regenerated local manifest.
- **Local browser** (guarded test database, S0019-shaped package S0112 with CV-0001 VA-0001 3380 £2,500 and VA-0002 3410 £5,000):
  1. The stale-form behaviour was reproduced, then confirmed corrected. A typed £9,000 claim was kept when Create Variation Order was opened and closed, with the kept-entries message shown and New multi-code variation blocked. Cancel discarded it and cleared the message.
  2. Create Variation Order opened in one click.
  3. CV-0001 → Raise VO showed two linked lines (VA-0001 · 3380 £2,500, VA-0002 · 3410 £5,000, total £7,500, reference VO01).
  4. Create Draft VO opened S0112/VO-0001 directly. It was then submitted, approved and issued, with audit entries created_direct / edited / submit / approve / issue.
  5. The issued formal VO document shows both lines on their own codes, £7,500, with approval and issue stamps. Print / Save PDF fired; the native print dialog was stubbed in the pane.
  6. After reload: original £858,000, issued VOs +£7,500, current contract £865,500, unresolved exposure £0.00, package forecast £865,500. VA-0001 and VA-0002 each show their own formal VO amount.
  - The browser fixture had no prior certification, so remaining liability showed £865,500. The £163,959.94 certified case is covered by server test 1.
- **Evidence** (local, not for commit): `.claude/uat-evidence-s0019-vo/` in the worktree. Fixtures were removed afterwards, and activation was restored to off.

**Residual observation (not developed).** Raise VO remains offered on a variation whose lines are already fully formalised. A second VO would be refused at issue by the existing "cannot be silently replaced" safeguard, so no liability can be duplicated, but the button could be hidden once every line is formalised.

**Final independent acceptance.** Codex GO on 7 December 2026, with no material commercial defects. Accepted:
- full and partial linked multi-code VO formalisation;
- correct per-code commitment and exposure attribution without double counting;
- concurrent issue protection: 200/409/409, exactly two allocations totalling £7,500;
- code deactivation after submission prevents issue;
- direct multi-code VOs without VA, CE or original order-code prerequisites;
- subsequent certification, and the existing Additional/Replaces and corrective safeguards.

Codex's independent verification ran 3 maintained server tests, 3 independent server challenges and 61 client tests; every final run exited 0.

Two observations are retained as non-blocking:
- Raise VO remains visible against fully formalised variations.
- Actual VO PDF output remains for independent hosted UAT.

**Status.** Committed and pushed on `buildlite-V1-1` as a Category A, application-only release. The Product Owner deploys manually: Render commit selection, then the matching Netlify publication. Valhalla's contractual account activation and both notice dispatch suspensions are preserved. Frontier remains 079. Master Improvement Register v1.1 is unchanged. Retained UAT observations (house type in the certificate grid, "Unknown Development" header, bulk plot selection) are not developed.

### 7 December 2026: hosted Valhalla UAT after 33aa69f, S0019 CVR variation overlap correction (PO approved; Codex final GO; committed, awaiting manual release)

**Hosted finding.** After S0019/VO-0001 (£7,500) was approved and issued, formalising CV-0001, the hosted draft development CVR showed the formalised liability twice:

| Code | Budget | Commitment | Uncommitted | Change exposure | EFC |
|---|---|---|---|---|---|
| 3380 | £27,500 | £2,500 | £25,000 | £2,500 | £30,000 |
| 3410 | £62,500 | £5,000 | £57,500 | £5,000 | £67,500 |

The formal VO document and the package position were correct.

**Demonstrated root cause.**
- Per-line VA authority reached the CVR correctly. After issue, each VA item's `vaExposureUplift` (forecast − formal authority in the current contract) was £0, so `buildChangeExposureByCostCode` gave £0 on both codes.
- `enrichCvrForecastRow` then replaces that figure with `variationForecastOverlap(...).netChangeExposure` (server `cvrCloseFormulas.js`, client mirror `cvrForecastEngine.js`).
- That function restarts from the item's full VA envelope (£2,500). It removes the formal part as "overlap" only when the system forecast exceeds the budget.
- With budget headroom, Uncommitted = budget − obligation. The VO commitment therefore consumed the allowance, the system forecast stayed at the budget, the overlap was £0, and the full £2,500 returned as exposure.
- The package view uses forecast − authority directly and was unaffected.
- **Why acceptance missed it.** The 33aa69f acceptance test did run the authoritative development CVR calculation, but its fixture gave 3380 and 3410 a zero budget. With no headroom, the commitment raised the system forecast, the overlap removed it and exposure was £0.
- **Reproduction.** The same scenario with the actual Site Start budgets (£27,500 / £62,500) reproduced the hosted figures exactly on the guarded test database.

**Decision (Product Owner, 7 December 2026).**
- Formalising an existing forecast liability must not itself change the EFC.
- Unresolved exposure must fall by the corresponding formal authority.
- The system must not automatically absorb additional variation expenditure into the original budget because a VO is issued.
- QS forecast ownership and Projected Adjustments are preserved.
- No change to the Site Start Budget, Projected Adjustments or locked CVR snapshots; no migration or historical rewrite.

**Correction implemented (local, uncommitted).**
- **New calculation.** `formalVariationBudgetRelease` (server and client, identical) finds the formal authority in the current contract that formalises an identified variation. It counts only the part not explicitly absorbed at Site Start, capped at that variation's own envelope, together with the locked certification that authority covers.
- **Uncommitted and System Forecast.** That authority no longer consumes the uncommitted allowance: Uncommitted = max(budget − obligation excluding it, 0), and System Forecast = obligation + Uncommitted. The existing overlap step then recognises the formalised liability as already in the forecast, so unresolved exposure falls by exactly that authority and the EFC is unchanged.
- **Unchanged by design:**
  - Actual cost, which may already contain variation work; the existing accounting-uncertainty evidence still applies.
  - Payment-discovered certification without formal authority.
  - Held or excluded treatments.
  - Amounts the QS absorbed at Site Start, which continue to consume the allowance as decided.
  - Signed omissions, Additional/Replaces and corrective safeguards, which act through the existing authority projection and are untouched.
- **Recorded evidence.** The release is recorded in the row's overlap evidence (`budgetAllowanceRelease`, `cvr_formal_variation_release_v1`).
  - The lock-time snapshot reconciliation recomputes it independently from the row's own evidence and facts before checking System Forecast.
  - The server and client snapshot mappers use it when reading back Uncommitted.
  - Rows without it, including every existing snapshot, compute and read exactly as before.

**Acceptance.**
- **Server tests** (`po001VariationGrouping.test.js`, authoritative `buildCvrCloseCandidate` with live VA exposure facts, sequential on `buildlite_test`). Each S0019 scenario also asserts the lock-time System Forecast and Final Forecast invariants and the snapshot read-back of Uncommitted.
  - **Positive budget (3380 £27,500 / 3410 £62,500).**
    - Before issue: 3380 committed £0, uncommitted £27,500, exposure £2,500, EFC £30,000; 3410 exposure £5,000, EFC £67,500.
    - After full issue: 3380 committed £2,500, uncommitted £27,500, exposure £0, EFC £30,000; 3410 committed £5,000, uncommitted £62,500, exposure £0, EFC £67,500. All EFCs are unchanged.
  - **Zero budget.** The original assertions are retained: committed £2,500, exposure £0, EFC £2,500.
  - **Partial formalisation.** £2,000 against 3380: committed £2,000, uncommitted £27,500, exposure £500, EFC £30,000.
  - **Subsequent certification.** £2,500 on VA-0001 renews no exposure and releases no further allowance: uncommitted £27,500, exposure £0, EFC £30,000.
  - **Explicit Site Start absorption.** VA-0001 was fully absorbed and VA-0002 £1,000 absorbed.
    - Before issue: 3380 EFC £27,500 with £0 exposure; 3410 exposure £4,000, EFC £66,500.
    - After issue: 3380 uncommitted £25,000 (absorbed, as decided), EFC £27,500; 3410 uncommitted £61,500, exposure £0, EFC £66,500.
  - **Payment-discovered certification.** £5,000 on VA-0002 without a VO keeps its existing treatment (exposure £5,000, EFC £67,500). A VO issued afterwards gives committed £5,000, uncommitted £62,500, exposure £0, EFC £67,500.
- **Client tests.**
  - New `cvrFormalVariationRelease.test.js` covers the same ten cases. Client and server give identical recognised obligation, Uncommitted, System Forecast, change exposure, EFC and variance, plus an identical release record. A released snapshot row reads back unchanged, and an unreleased row reads as before.
  - In the existing Phase 2A.2 parity matrix every independently specified EFC is unchanged. Its blanket Uncommitted = budget − obligation assertion now expects formal variation authority (and the certification it covers) to leave the allowance intact.
  - The server twin of that matrix (`phase2a2CommercialIntegrityAcceptance.test.js`, procurement saving after variation certification and formalisation, including payment authority replaced by a VO) is updated the same way. Every specified EFC (£98,000 / £100,000) is unchanged.
- **Regression** (server, sequential on `buildlite_test`): 30 related suites, all passing.
  - The CVR close engine, formulas, commercial close and evidence, development and Site Start budget, expected liability and forecast onboarding suites.
  - The lock snapshot suite (`cvrPeriodApproveSnapshot`, 62/62), report service and Site Start exposure absorption.
  - The variation exposure and lifecycle suites and the Phase 2A.2 acceptance suite (24/24).
  - The variation account, certification integrity, VO foundation, payment authority (95/95) and PO-001 variation grouping (45/45) suites.
- **Client.** The CVR suites give 528 of 528, including the new parity file (11/11) and Phase 2A.2 (6/6).

**Final independent acceptance.** Codex final GO on 7 December 2026. Accepted:
- positive-budget S0019 full and partial formalisation;
- correct Uncommitted allowance, retirement of unresolved exposure and unchanged EFC;
- subsequent certification, zero-budget, explicit absorption and payment-discovered cases;
- client/server calculation parity;
- actual CVR submission, approval, locking and repository read-back;
- falsified release evidence rejected with `CVR_SNAPSHOT_RECONCILIATION_FAILED`;
- historical snapshot compatibility;
- unchanged Site Start Budget and Projected Adjustments.

Codex's independent results: 29 server and 17 client tests passed, and `git diff --check` passed.

**Status.** Committed and pushed on `buildlite-V1-1` as a Category A, application-only release. The Product Owner deploys manually: Render commit selection, then the matching Netlify publication. Frontier remains 079. Valhalla's contractual activation and both notice dispatch suspensions are preserved. The VO PDF output observation remains for independent hosted UAT.

## 9 December 2026: S0019 Certificate 2 grouped variation claim correction (Codex final GO, committed and pushed, awaiting manual release)

**Finding (hosted UAT, investigation only).**
- S0019 Certificate 2: CV-0001 (contractor reference VO01) groups VA-0001 on 3380 (£2,500 VO authority) and VA-0002 on 3410 (£5,000 VO authority).
- The QS saved the VA-0001 claim and assessment of £1,500 from the certificate's Variations table.
- VA-0002 at £2,500 was then refused: "VO01 is already recorded on this application (matched to a variation)…".

**Root cause.**
- The duplicate safeguard was correct: one contractor reference is one claim per application.
- The defect was an integration gap.
  - The certificate's per-variation grid treated each grouped line as a single-code variation.
  - Saving a claim on a grouped line created a separate application claim line that inherited the group's contractor reference.
  - So the second line of the same contractor variation looked like a duplicate claim.
- The governed group mechanism already existed (Slices 6 and 7A: one group claim, allocated across the cost-code lines and assessed per line). It sat in a separate panel and the Variations table did not use it.

**Correction (no migration, no new mechanism).**
- **Server.**
  - Matching an application line to a grouped VA item is refused with `variation-group-line`. This covers the application variation repository and the reconcile-and-assess workflow. The refusal names the group and says that nothing has been saved.
  - The cumulative grid save refuses grouped items in the same way.
  - The cumulative read gives each grouped row its group context: the reference, contractor reference, current claim, allocated claim and any separate claim line.
  - The group save is refused with `group-line-separately-claimed` when the certificate's recorded application already holds a separate matched claim line for one of the group's items. This stops the same liability being counted twice.
- **Client: the certificate Variations table.**
  - A grouped variation is presented once.
    - A header row shows the reference, contractor reference, description, formal VO total, claim, cumulative assessment, previously certified and this certificate.
    - Under it, each constituent VA has a line row with its cost code, formal VO, allocated claim, assessment to date, previous certification, this certificate and authority. Line rows have no separate claim or save inputs. Withdrawing a draft assessment is unchanged.
  - **Claim and assess CV-0001** opens the existing grouped claim and assessment form in place, inside the table.
    - The form shows the cumulative contractor claim and its allocation to each line.
    - Per line, the assessment columns are Formal VO, Previously certified, This certificate and Cumulative assessment.
    - Saved assessments are prefilled, and only changed lines are re-sent.
    - Everything saves together through the existing group save.
  - The panel below now only creates new multi-code variations. It no longer lists existing groups as a competing editable workflow.
  - Single-code rows are unchanged.

**Recovery of the existing partial draft (limitation reported).**
- Migration 079's trigger forbids regrouping a matched application line, so converting the separate VO01 £1,500 line in place would need a migration.
- The governed route is the existing **Record revised application** in Stage 1.
  - The current application is superseded and kept as history, together with its VO01 £1,500 line.
  - Saved draft assessments are retained.
  - CV-0001's £4,000 claim is then recorded in the table: VA-0001's £1,500 is retained and not re-sent, and VA-0002's £2,500 is added.
- It needs no direct database intervention, rewrites no locked history and creates no duplicate assessment.
- Until the application is revised, the table shows an explanatory note, and the group save refuses with the same guidance.
- The retained VA-0001 assessment keeps its historical link to the superseded line. The certificate submits and locks with it (tested).

**Acceptance.**
- **Server** (`po001VariationGrouping.test.js`, three new S0019 Certificate 2 tests, sequential on `buildlite_test`):
  - **Fresh claim.**
    - Per-line grid saves are refused.
    - The group claim of £4,000 is allocated £1,500 to 3380 and £2,500 to 3410 and assessed.
    - The database holds one group claim and no per-line application lines.
    - Submit, approve and lock succeed.
    - Formal contract is £865,500, exposure £0, forecast £865,500, certified £167,959.94 and remaining £697,540.06.
    - Remaining authority is £1,000 on 3380 and £2,500 on 3410.
    - The S0019 CVR Site Start position is unchanged, and the certificate is lockable.
  - **Existing partial draft.** The hosted state is reproduced and the group claim is refused. A revised application is recorded (201). The group save then assesses VA-0002 only, and the final outcome is identical to the fresh claim.
  - **Genuine duplicates remain refused.**
    - `' vo01 '` is refused as `application-line-reference-duplicate`.
    - Matching or reconciling to a grouped item is refused.
    - A second grouping of the VO01 application line is refused.
- **Server results:**

  | Suites | Passed |
  |---|---|
  | PO-001 variation grouping | 48/48 |
  | Variation assessment save contract, variation-only certificate and VA certificate assessment | 18/18 |
  | Cumulative variation permissions, existing VA application claim and combined payment authority | 102/102 |

  - User triggers left disabled by the VA certificate assessment teardown were re-enabled afterwards (0 disabled).
  - `applicationVariationReconciliation.test.js` was not run, because it strips the 078 markers. The change there only adds a refusal for grouped items.
- **Client:** `CumulativeCertificateVariations`, `PackageVariationGroups`, `PaymentCertificateVariationsWorkspace` and `PackageVariationsWorkspace` passed 123/123, including new S0019 tests for the grouped block, the in-place entry, the separate-claim note and payload minimality. Three `PaymentCertificates` hydration failures are pre-existing: they also fail with the HEAD components.
- **Local browser** (the real app against the worktree API on `buildlite_test`, two seeded S0019-shaped packages with Certificate 1 locked at £163,959.94, VO01 issued for £7,500 and Certificate 2 in draft):
  - **Fresh package.**
    - CV-0001 appears once, with VO01, £7,500 formal VO and both lines marked "Not allocated".
    - **Claim and assess** opens the entry in the table.
    - Claim £4,000, allocation £1,500/£2,500 (unallocated £0), assessments £1,500/£2,500, then save.
    - Result: "CV-0001 saved: claim and assessments recorded once for all its cost codes." The certificate shows assessment £4,000, retention £200 and net £3,800.
    - It persisted after reload, with no contractor application variation lines.
  - **Partial package.**
    - It showed the separate VO01 £1,500 line matched to VA-0001, with the guidance note.
    - Saving CV-0001 first was refused with the explanatory message, "Nothing has been saved"; the entries were kept.
    - Stage 1 **Record revised application** saved Revision 2. The separate claim was superseded and the £1,500 assessment retained.
    - CV-0001 £4,000 then saved with VA-0001 prefilled at £1,500 and VA-0002 £2,500 added. The outcome was the same as the fresh package.
  - **Database read-back.** Each package has one £4,000 VO01 group claim and two assessments (£1,500 and £2,500). In the partial package, revision 1 is superseded with its line kept as history and revision 2 has no lines.
  - The pane was too narrow for legible screenshots, so evidence was taken from live DOM and accessibility reads.
  - Fixtures were removed afterwards, including the seeded terms family, and activation was restored. No local browser files remain.

**Final independent acceptance.** Codex final GO on 9 December 2026. Accepted:
- one £4,000 grouped claim with correct £1,500 and £2,500 allocations;
- governed recovery of the existing partial draft through application revision;
- superseded claim history and retained assessment evidence preserved;
- successful submission, locking and subsequent cumulative certification;
- correct remaining VO authority and CVR attribution;
- genuine duplicate claims and separate grouped-line claims refused;
- existing single-code assessment and permission safeguards preserved.

Codex's independent results: 11 server and 68 client tests passed, with successful process exits.

**Hosted recovery route for the existing S0019 Certificate 2 draft (after release).**
1. Open S0019 Certificate 2. In Stage 1 (Application), select **Record revised application**. The current application is superseded and kept as history with its VO01 £1,500 line; the saved £1,500 VA-0001 assessment is retained.
2. In Stage 3 (Variations), select **Claim and assess CV-0001**. Enter the contractor claim £4,000, allocate £1,500 to 3380 and £2,500 to 3410, keep VA-0001 at the retained £1,500, assess VA-0002 at £2,500 and save.
3. Continue the certificate through Reconcile, Submit and approval as normal. Expected: remaining VO authority £1,000 on 3380 and £2,500 on 3410; formal contract, forecast liability and CVR exposure unchanged.
- Before step 1, the table shows an explanatory note and the group save is refused; nothing is saved. No direct database intervention is needed.

**Status.** Committed and pushed on `buildlite-V1-1` as a Category A, application-only release. The Product Owner deploys manually: Render commit selection, then the matching Netlify publication. No migration; frontier remains 079. Valhalla's contractual activation and both notice dispatch suspensions are preserved. No hosted writes were made.

## 10 December 2026: certificate usability design, Variations stage (PO approved; implemented locally, uncommitted in main, awaiting review)

**Origin.** The 9 December S0019 recovery worked but needed too many steps for a routine monthly assessment. The Product Owner reviewed an interactive certificate prototype and approved it as the visual and interaction benchmark. This change implements that design. It adds no new financial model, server change or migration.

**Approved design principles.**
- **Compact header.** One commercial strip stays in view with the stage navigation: Application, Assessment, Difference, Retention and Net. The figures are the saved position only, and unsaved entries are reported, never added. The breakdown is collapsed. The commercial-approval authority line stays visible.
- **Payment Notice timing.** The deadline line stays visible on every stage. Detailed notice governance appears at Submit for a Draft, and unchanged for submitted and locked certificates.
- **One Variations table** for single-code and multi-code variations. The columns are Variation, Formal VO, Claimed to date, Assessed to date (QS), Previously certified, This certificate and VO balance. Authority is shown as a small chip under the variation.
- **Direct entry on cost-code lines.** The claimed and assessed amounts are typed into each line. A multi-code variation's contractor claim is the sum of its lines (contractor breakdown) and is calculated automatically. Entry is cumulative throughout. This certificate equals assessed to date minus previously certified, and is shown as provisional until saved.
- **Alternative allocation methods** (QS allocation, pro-rata proposal) sit behind a small allocation selector. It opens the existing group form in place with the method preselected.
- **One Save.**
  - Every changed variation is saved through its own existing governed save, one after another.
  - The result states exactly what was saved, for example "Saved 1 of 2. 1 not saved; those entries are kept and highlighted", with each reason given.
  - Unsaved and failed entries stay on screen and are marked. A Discard action needs confirmation.
  - A save whose outcome is unconfirmed keeps its exact request and retries it unchanged. Its entries stay visible but locked.
  - A save that committed but whose refresh failed is reported as saved but unconfirmed, never as "not saved".
- **Excel-style keyboard.** Typing replaces the selected cell. Enter or Down moves to the next row in the same column; Shift+Enter or Up moves back; Tab moves across. Ctrl+S saves.
- **Collapsed by default:** row details and history (including withdrawing a draft assessment and the recorded-claim amendment), contractor application lines (an alert opens them when claims await reconciliation), and new multi-code variation and claim recovery.
- **Reason only where needed.** A reason row appears on a line only when the client-side copy of the existing server rule requires one. That is when the assessment differs from the claim, rejects, reduces or reverses certification. Otherwise the established default basis is recorded.

**Approved recovery: Combine into CV-0001.** When a line of a multi-code variation has a separate claim on the current application, the table explains this and offers **Combine into CV-0001**.
- The confirmation states that the current application is superseded and kept as history with its separate claim line, and that saved assessments are retained.
- It records the revised application through the existing governed revision (`revisePaymentApplication`, Application Record permission).
- The separately claimed amount is then carried into the line as an unsaved claim, ready to complete and save.
- Without Application Record permission, the existing Stage 1 route is explained instead.
- If the application changed since the page loaded, nothing is revised and the user is told.

**Implementation.**
- `CumulativeCertificateVariations.jsx`: the unified table, inline group entry, one Save, keyboard movement and Combine.
- `PaymentCertificateDetail.jsx`: the sticky header (offset below the application brand bar), notice placement, and the Stage 1 reload after a Combine.
- `PackageVariationGroups.jsx`: opens its form with a preselected allocation method.
- `po-module.css`: styles.
- Reused unchanged: the governed group save, the single-code cumulative save, application revision, durable request identity, and the server validation, authority, approval and audit rules.

**Focused tests.**
- 26 Variations table tests, including new tests for:
  - the grouped inline save payload;
  - cumulative movement on a subsequent certificate with a reason only where required;
  - assessment-only and partly entered claims;
  - honest partial-save reporting;
  - identical retry of an unconfirmed group save;
  - rejection followed by confirmed Discard;
  - keyboard movement and Ctrl+S;
  - Combine confirmation, cancellation, the revision request and a stale-application refusal.
- 20 certificate page tests (the compact header and Submit-only notice governance) and 51 group form tests (the preselected method). 34 workspace tests unchanged. All 131 pass.
- The full client run shows 8 failures in six unrelated files. They fail identically against the committed components and relate to unrelated dirty files and fixtures in main. A ninth was a load-timing flake that passes in isolation.
- The production build succeeds.

**Local browser demonstration (guarded `buildlite_test`, fictional S0019-shaped data).**
- **Partial package.** VO01 £1,500 had a separate claim on VA-0001 and was assessed at £1,500.
  1. The table showed the Combine explanation, and the header showed no notice governance until Submit.
  2. Combine confirmed: revision 1 superseded and kept with its VO01 line; revision 2 recorded; £1,500 carried in unsaved; the £1,500 assessment retained with its original basis.
  3. VA-0002 was keyed at £2,500 / £2,500 using Tab and saved with Ctrl+S. CV-0001 claim 1 was recorded once at £4,000, allocated £1,500 / £2,500. The header updated to Assessment £4,000, Difference £0, Net £3,800. The result persisted after reload.
  4. A further cumulative change (VA-0002 claimed £3,000, assessed £2,800) was refused until a reason was given. Nothing was sent, the entries were kept and the save bar showed the failure in red. With the reason, it saved as claim 2 of £4,500 and an assessed position of £4,300, with the reason recorded.
- **Fresh package.** Enter moved down the claim column and the group sum updated live.
- Database read-back matched each step.
- Fixtures, the seeded terms family and the local harness files were removed afterwards. No disabled triggers remain.
- A Certificate 3 cumulative assessment after approval was covered by the focused tests, not repeated in the browser.

**Effect on the 9 December hosted recovery route (once this is released).** Stage 3 replaces steps 1 and 2:
1. Select **Combine into CV-0001** and confirm. The Stage 1 revision is no longer needed.
2. Enter £2,500 claimed and assessed on 3410 (3380 is prefilled at £1,500 with its assessment retained).
3. Save.

Until this is released, the 9 December route remains correct for the hosted build.

**Status.** Local and uncommitted in main, awaiting review. No commit, push, deployment or hosted write. No migration; the frontier remains 079. Valhalla's contractual activation and both notice dispatch suspensions are preserved.

### 10 December 2026: Codex assurance NO-GO (P1) and correction: grouped save verification guard (local, uncommitted in main, awaiting review)

**Finding (Codex, reproduced independently).** A grouped save lost its verification guard when the refresh after a successful write failed. To reproduce: enter CV-0001 at £1,500 / £2,500, let the grouped write succeed, then fail the evidence GET. The result:
- the entered amounts disappeared;
- the parent's pending-entry and Submit protection was released;
- the stale £0 saved assessment was shown;
- one attempted group produced "Saved 1 of 2. 1 not saved".

**Cause.** A `finally` cleared the submitted group entries even when `load()` threw. The thrown refresh error was then counted as a second, unsaved item.

**Correction** (`CumulativeCertificateVariations.jsx`, with wording in `PaymentCertificateDetail.jsx`; no server change). Every changed variation is now in exactly one explicit state:
- **Unsaved.** It is edited, counted in "N variations with unsaved entries", and can be discarded.
- **Failed.** The server definitely refused it. The entries are kept and editable, and the next Save is a new request.
- **Uncertain.** The outcome is unknown. The entries are locked, and Save retries the identical request.
- **Committed, awaiting verification.** The write succeeded but authoritative evidence has not yet been refreshed and reconciled. The entries are shown, locked and labelled "Saved; awaiting verification"; the write is never re-sent.
  - Saved totals read "awaiting verification", not stale amounts.
  - The parent's dirty flag stays set, so Submit and navigation stay held.
  - Discard keeps these entries.
  - **Refresh evidence to verify** retries the refresh only.
- **Saved and verified.** The refreshed evidence shows the saved allocation and each saved movement, and only then are the entries cleared. Entries edited during the save stay as unsaved.

Transitions:
- unsaved → (validation) failed, or → saving;
- saving → failed (definite refusal), uncertain (no or 5xx response; retried with the same request), or committed;
- committed → verified (refresh succeeds and reconciles), stays committed (refresh fails again), or failed for review (refresh succeeds but the evidence differs from the entries).

After verification, a failed certificate-summary refresh keeps the entry committed and submission held.

Save outcomes are counted once per attempted variation: saved and verified, awaiting verification, needs review, not saved, and not confirmed. Messages never contradict each other or inflate the count.

The single-code path follows the same principles. A committed write whose refresh failed (or whose summary refresh failed) is reported as awaiting verification, not as saved or not saved. Discard keeps its entries, and the row's Refresh evidence verifies it without re-sending.

**Regression evidence.** Four new focused tests, each failing on the pre-correction code and passing now:
1. A successful grouped write followed by a failed refresh: entries preserved and locked; Submit protection held; no stale totals.
2. A repeated refresh failure: nothing changes and nothing is re-sent.
3. A successful refresh retry: verified without replaying the write; protection released.
4. Mixed outcomes across three groups (committed, refused, uncertain): exact counts; Discard clears only the refused entries; the uncertain group still retries its identical request.

Plus:
- exact counts when the refresh succeeds, with a write the evidence does not show held for review;
- the single-code committed path.

Updated wording assertions cover the uncertain-retry and committed single-code messages, and the Submit hold message on the certificate page.

**Results.**
- Focused client suites: 30 Variations, 20 certificate page, 34 workspace and 51 group form tests, all passing (135 tests).
- Lint: no errors (the 4 warnings were already there).
- The production build succeeds.

**Status.** Local and uncommitted in main, awaiting Codex review. No commit, push, deployment or hosted write. No migration; the frontier remains 079.

### 10 December 2026: Codex second pass, remaining mismatch-and-discard bypass corrected (local, uncommitted in main, awaiting review)

**Finding (Codex).** The P1 correction passed except for one bypass:
1. Grouped claims and assessments of £1,500 / £2,500 were saved successfully.
2. The refreshed evidence did not reflect the save, and the mismatch was reported correctly.
3. The entry had been downgraded to an ordinary failed entry, so **Discard changes** removed it.
4. That cleared the dirty flag and released Submit protection.

**Invariant now enforced.** A confirmed successful write keeps its committed protection until current evidence reconciles with what was saved. This holds through a refresh failure, an evidence mismatch, Discard, editing, and any later save. Its write is never sent again. This supersedes the earlier "failed for review" transition: a mismatch now stays committed.

**Correction** (`CumulativeCertificateVariations.jsx` only).
- **Grouped path.** A mismatch stays committed, keeps its saved request, stays visible and locked, and is labelled "Saved, but current evidence does not yet show these entries".
  - Discard keeps it.
  - Save skips it.
  - The allocation selector and full form cannot open over it.
  - **Refresh evidence to verify** retries the check until the evidence shows the saved allocation and movements.
- **Single-code path, two equivalent gaps closed:**
  - The row's **Refresh evidence** used to release a committed write on a mismatch ("Saved operation verified"). It now releases only when current evidence shows the saved request (the claim, and the assessment where one was sent); otherwise the row stays committed and protected.
  - A normal successful save used to accept the reloaded row without comparing its values. It now reconciles the saved claim and assessment first; a mismatch leaves the row committed, awaiting verification, with its entries kept.
- **Editing** a field no longer wipes a committed state when it clears a validation message.

**Regression evidence.**
- Two new tests reproduce Codex's challenge:
  - **Grouped:** the write succeeds but the evidence does not show it. The entries stay kept, locked and protected. Discard with another unsaved change removes only that change. A later Save sends only the other change. A repeated refresh still holds. Once the evidence shows the write, it is verified and protection is released. The group write is sent exactly once.
  - **Single-code:** the same sequence, including Discard and editing and saving again; the write is sent exactly once.
- **Behaviour before the correction:** with the wording assertions removed, both tests fail on the previous version.
  - The mismatched group's entries were left editable.
  - The single-code entry fell back to the stale £1,500 instead of keeping the saved £8,000.
- **After:** all pass. Three existing wording assertions were updated to the clarified messages.

**Results.**
- Focused client suites: 32 Variations, 20 certificate page, 34 workspace and 51 group form tests, all passing (137 tests).
- Lint: no errors.
- The production build succeeds.
- No server change or migration; the frontier remains 079.

**Status.** Local and uncommitted in main, within the agreed eight-file scope, awaiting Codex review. No commit, push, deployment or hosted write.

### 10 December 2026: compact payment certificate, independent assurance acceptance (Codex GO; committed and pushed, awaiting manual release)

**Acceptance.** Codex confirmed GO for commit and deployment. P1 is closed: the second-pass mismatch-and-discard bypass is corrected, and Codex's independent reproduction passes. Codex's focused run: 103 tests passing. Accepted:
- the approved compact certificate design;
- one Variations table with inline cumulative entry;
- one Save with honest outcome reporting;
- Excel-style keyboard entry;
- Combine into CV-0001 with explicit confirmation through the governed application revision;
- Submit-only notice governance;
- the committed-write invariant (a confirmed write keeps protection until current evidence reconciles and is never replayed).

**Future governed recovery requirement (not implemented; for the backlog).** A confirmed write that current evidence never comes to show (for example, because of a concurrent change elsewhere) stays protected in that browser session and holds Submit. There is no in-screen way to release it.
- The server holds the committed record, so reloading the page re-reads the authoritative position. The unsaved-changes warning applies first.
- A later slice should provide a governed, audited recovery action for an unreconciled committed entry, rather than relying on a page reload. It should record who resolved it and why, and must not replay the write or discard the evidence. This is a Product Owner decision to schedule.

**Release scope.** Category A, application-only. These eight files only:
- `client/src/components/CumulativeCertificateVariations.jsx` and its test;
- `PackageVariationGroups.jsx` and its test;
- `PaymentCertificateDetail.jsx` and its test;
- `client/src/styles/po-module.css`;
- this supplement.

No server change and no migration; the frontier remains 079. The client depends only on the server as of `92bc496`. The Product Owner publishes the matching Netlify build manually. If `92bc496` is not yet live on Render, select it (or this commit, which has identical server code) first. Valhalla's contractual activation and both notice dispatch suspensions are preserved. No hosted writes were made.

## 11 December 2026: unified variation account, assessment reason rule and application theme (PO approved V1/V2; implemented locally, uncommitted in main, awaiting review)

**Product Owner decisions (11 December 2026).**
1. Enforce the approved assessment reason rules on both server and client, preserving historical evidence and existing approval safeguards.
2. Introduce a persistent per-user application theme preference: light is the default for new users, dark is retained. Use reusable theme tokens, not a certificate-specific theme. No wholesale redesign.
3. Unlinked contractor application claims appear as ordinary rows in the unified variation account. Preserve original claim evidence and prevent duplicate or ambiguous matching.
4. Defer the new recovery account until CE-003. Keep existing recovery functionality, with no placeholders or simulated deductions.

The approved blank-sheet prototype (claude.ai artifact `3a49949c-0ee0-4a1c-8e85-7ff02102275f`) sets the user experience. The existing commercial engine sets the safeguards.

**Assessment reason rule (server and client, same semantics).**
- A reason is required when the cumulative assessment:
  - reduces the amount previously certified (direction-aware, so a credit variation moving back towards zero counts as a reduction);
  - exceeds the formal VO;
  - differs from the contractor's claim.
- A reason is also required for a rejection, a sign change, or a reduction of an assessment already saved on this certificate.
- There is no carry-forward exemption: a revised claim with an unchanged assessment needs a reason.
- Default bases are not reasons.
- **Full** means the cumulative claim; **Nil** means the amount previously certified (nothing this period).
- The server refuses a non-compliant save with "Record a reason for … Nothing has been saved." The rule applies per line on group saves and on single register saves. The rule lives in the new `server/services/variationAssessmentReasonRule.js`.
- Existing saved assessments and their history are not rewritten or re-validated on load. The rule applies when an assessment is next saved.

**Unified variation account (certificate Variations stage).**
- One table: Contractor ref | Description | Cost code | Formal VO | Claimed to date | QS assessed to date (Full/Nil, F/N keys) | Previously certified | This certificate | VO balance.
- Internal VA references appear only in the row details.
- Rows formalised by an issued VO show that VO's reference.
- Multi-code variations show one row per cost code, with a subtotal row.
- **+ Add variation** adds a blank row with reference, description, cost code, claim to date, assessment to date and reason. **+ Add cost code** turns it into a multi-code variation.
- Issued VOs and approved CEs not yet claimed appear as ordinary rows.
- Unlinked contractor application claims appear as ordinary rows, linked through `applicationVariationLineId`. The original claim line is preserved as evidence. For a multi-code split, the per-code claims must sum to the application claim. Application claims are no longer also offered through the separate grouping route, so each claim has one entry point.
- One Save covers all rows. Single-code rows use the cumulative path; multi-code and application rows use the governed group path.
- The table shows a totals strip and footer, plus the saved assessment for this certificate.
- A **Certificate summary** sits below Recoveries: ordered works, variations, gross, retention, recoveries (only when non-zero) and net this certificate, with previously approved and cumulative totals.
- The existing recovery functionality is unchanged. No CE-003 recovery account, placeholder or simulated deduction was added.
- Cost codes are the client's own, as returned by the account cost-code endpoint (code and label). No numbering is imposed.

**Retained protections from 7ba8269.** All are retained:
- committed-write protection until current evidence reconciles;
- an uncertain 502/503/504 retries only the identical request, and a later definite refusal leaves the entry pending verification;
- a confirmed write is never replayed;
- Discard keeps pending and committed entries;
- the unsaved-changes warning;
- the Submit hold;
- Combine with explicit confirmation;
- keyboard entry and Ctrl+S.

Saves across separate variations are still individual requests, not one atomic transaction. The outcome summary reports each one honestly.

**Theme.**
- Light is the default; dark is unchanged. Dark CSS was verified byte-identical after unwrapping the token pass.
- Reusable `--bl-*` component tokens and `--lt-*` light tokens are defined under `:root[data-theme="light"]`.
- A sidebar toggle switches theme. The preference is stored per BuildLite user in that browser's local storage and applied before sign-in from the last choice.
- **Limitation:** there is no server-side preference (no migration was permitted), so the choice does not follow a user to another browser or device.
- The favicon is now the BuildLite skyline symbol from the demonstration site.

**S0019 PC2 recoverability.**
- No hosted data was read or written.
- Saved assessments are loaded as they are and are not re-validated. A local fixture of the same shape was used: a two-code VO01 with a saved £3,000 assessment (£1,500 + £1,500) and a recorded reason. That assessment and its history were retained through adding and saving further variations, then certification and the next certificate.
- If a hosted saved line has no reason and the QS later changes it in a way the rule covers, a reason will be requested at that save.

**Local browser walkthrough (guarded `buildlite_test`, fixtures removed afterwards).** Screenshots are in the worktree folder `uat-evidence-va/` (not for commit).
- Certificate 1, light theme:
  - existing VO01 (two codes, saved £3,000) retained;
  - issued VO-07 assessed Full at £2,500;
  - unlinked application claim V12 given cost code 5530 and assessed at £1,500;
  - new single-code V15 claimed £1,200 and assessed £1,000, with a reason;
  - new two-code V16 claimed £2,000 + £1,000 and assessed £2,000 + £800, with a reason on the differing line.
- One Save reported "Saved 4 variations". The assessment went to £10,800, retention £540, net £10,260.
- Dark theme: same view. The theme persisted across a reload.
- Certificate 1 was submitted and approved. On certificate 2:
  - previously certified showed £10,800;
  - cumulative increases (VO01 5530 to £2,500, V15 to £1,200) saved £1,200 this certificate.
- Cleanup left zero walkthrough developments, POs and packages. The local test database's disabled-trigger count (6) is unchanged from before the walkthrough.

**Tests.**
- Server variation suites (11 files, sequential, guarded test database): 192 passing. This includes a new reason-rule database test (group create, revised claim, register save and carried-forward basis, each refused without a reason with nothing saved) and 4 pure rule tests.
- Focused client suites: 123 passing (Variations 42, certificate page 20, sidebar, groups and theme).
- Broad client run: 2,746 passing, 8 failing. None of the 8 is caused by this change:
  - 7 also fail at HEAD: RevenueWorkspace mount; order-matrix hydration import state; certificate hydration ×2; package workspace launch "Commercial Events"; Commercial Event variation-account forecast ×2.
  - 1 is the untracked local Hawthorn recovery fixture, whose manifest is stale. It is unrelated to this change.
- Lint: no errors. The production build succeeds.

**Known limitations.**
- Theme persistence is per browser.
- Cross-variation saves are not atomic.
- Source rows for issued VOs and CEs carry no cost code until saved.
- The approval chip can wrap in the reference column at narrow widths.
- CE-003 recovery account deferred.

**Status.** Local and uncommitted in main, awaiting Product Owner and Codex review. No server schema change; the frontier remains 079. Valhalla's contractual activation and both notice dispatch suspensions are preserved. No commit, push, deployment or hosted write.

## 11 December 2026: two-section variation account, valuation before release, full-width certificate (PO approved prototype; implemented locally, uncommitted in main, awaiting PO acceptance then Codex assurance)

The Product Owner approved the interactive variation account prototype (claude.ai artifact `8CTf9e5U27tBCF9sz5tEhc`, built from the owner's Brookfield Drainage Excel account) and the screen-utilisation requirement. This section supersedes the reason rule recorded in the preceding 11 December section. Everything else in that section (theme, favicon, retained protections, recovery deferral to CE-003) stands.

**Product Owner decisions (after commercial engine discovery).**
1. The contractor's overall claim stays separate from the cumulative payment application. There is no duplicate entry when they are the same.
2. Before unformalised variation expenditure is certified, it needs an established QS overall assessed value. Issued VOs need no repeated assessment.
3. Payment Authorisations keep their basis, permissions, aggregation, cumulative authority and safeguards. No money thresholds were added.
4. Direct current-period certification entry is the normal workflow.
5. A routine partial release needs no reason. Reasons apply to:
   - valuation judgements;
   - deliberate negative adjustments;
   - rejection;
   - the existing authority exceptions.

**Commercial model, using existing records only (no migration; the frontier stays at 079).**
- **Contractor overall claim:** `package_variation_account_items.current_contractor_value`. Each change also adds a contractor-position history row ("not agreement of value").
- **Payment application to date:** the application variation line `cumulative_claim`.
- **QS assessed value:** `current_qs_forecast` with `forecast_status='assessed'`. It is written through the existing forecast authority and history (`package_variation_account_forecast_history`, with a mandatory reason). When the value equals the claim, the recorded reason is "Agreed as claimed".
- **Certification:** the existing certificate assessment. The user enters the current-period movement (`thisCertificate`), and the cumulative is `previously certified + this certificate`. The decision is derived: assessed, no current draw, or rejected.
- **Saving:** the overall valuation and the certification for a variation save together in one transaction.
  - Single-code variations use the cumulative path.
  - Multi-code and application variations use the governed group path, with `valuations[]` applied per line before the assessments.
  - Valuation needs the existing `variation_account.forecast_edit` permission. Certification keeps `VARIATION_ACCOUNT_ASSESS`.
- **New service:** `server/services/variationValuation.js` (`applyValuation`, `assertReleasable`, `certificationDecision`).
- **Release gate:** a non-zero movement on a variation that is still pending and has no effective VO is refused with "Assess X's overall value before releasing payment against it. Nothing has been saved." The existing ceiling still refuses certification above the QS value or the contractor value (409).
- **Revised reason rule** (`variationAssessmentReasonRule.js`):
  - **Certification** needs a reason when it reduces the amount previously certified (direction-aware), exceeds the issued VO, rejects the claim, or changes sign. The "differs from claim" and "saved-draft reduction" triggers were removed. A routine partial or nil release needs no reason.
  - **Valuation** needs a reason when the QS value differs from the claim, is nil, or has no claim to agree with.
  - Default bases are not reasons.
- **Payment Authority is unchanged:**
  - uncovered expenditure is still classified per movement by the server;
  - it is aggregated as unapproved certified gross;
  - approval still requires `certificate.lock` plus `payment_authority.approve` and per-line exceptional authority.
  - The client shows only server-calculated amounts.
- **CVR is unchanged:** QS value is change exposure; only CE/VO authority is commitment; certification is cost.

**Certificate Variations stage (two-section account).**
- One continuous account, with **Issued Variation Orders** above **Application variations, not formally ordered**. Each section has a total, and there is a grand total.
- Columns: Ref | Description | Cost code | Contractor claim | Value (VO value / QS assessed) | Previously certified | This certificate | Remaining balance (value − certified) | **Outstanding claim balance** (claim − certified; formerly "Claim exposure", same calculation) | Comments.
- Issued VOs, including issued VOs not yet on the account, populate automatically at VO value. The only entry is this certificate.
- For application variations, the QS enters claim, assessed value and this certificate directly.
  - The payment application to date is shown as "Applied to date = claim", with a **Change** control for when they differ.
  - Until the value is assessed, the row shows "Assess the value before releasing payment". The server enforces this too.
- Shortcut keys: **B** releases the balance, **N** releases nothing this certificate, **C** assesses as claimed.
- Comments are full-width two-line text areas. Each automatic default ("Agreed as claimed", "As issued variation order VO-xxxx") is shown as a placeholder.
- Chips:
  - Unsaved;
  - Assessment pending;
  - Formalised from application;
  - "£x for payment approval", from the server amount. A multi-code variation shows its total across lines.
- A payment approval panel summarises the server-classified uncovered amount.
- **+ Add application variation** adds a new row, and **+ Add cost code** splits it into a multi-code variation.
- Formalisation moves a variation into the VO section as one row, keeping its history. The contractor's recorded overall claim is kept beside the VO value and is not replaced by it.
- All protections from the preceding sections are retained:
  - committed-write verification;
  - identical-request retry on uncertain outcomes, with no replay of confirmed writes;
  - mismatch and discard protection;
  - combine recovery;
  - the unsaved-changes guard;
  - Ctrl+S.

**Screen utilisation (PO requirement, part of certificate usability acceptance).**
- The certificate workspace now uses the full available width. The 1,200px maximum on the standard workspace and package workspace, and the 48px side padding, are removed only when an open payment certificate is present (`:has(.po-cert-detail)`). Other pages keep their widths.
- Below 1,500px the account tightens padding and column shares. References break between parts (VA-0001 · VO-0001), never inside one.
- The collapsible sidebar is retained. Narrower screens scroll inside the table container.
- Measured at normal zoom:
  - **1920×1080:** account table 1,602px wide, with no horizontal scroll in the table or the page.
  - **1366×768:** account table 1,063px wide, with no horizontal scroll and no reference overflow; columns, descriptions and comments are readable.
- The Payment Approval, CVR and other pages were not changed. No application-wide redesign was made.

**Commercial acceptance: the owner's Excel example (local `buildlite_test`, browser).**
- Fixture: Brookfield Drainage on order £42,000 (5210 £30,000, 5310 £10,000, 3390 £2,000).
  - V001: issued VO £12,500, with £3,000 certified and approved on Certificate 1.
  - V002: issued VO £7,500.
  - SI1: application claim £300.
- **Certificate 2:**
  - Entries made through the browser:
    - V001 £2,500;
    - V002 balance (B) £7,500;
    - SI1 cost code 5310, assessed as claimed (C), £300, "Measured and agreed";
    - SI2 added as a new application variation: cost code 3390, claim £600, assessed £300, £300 released.
  - The "Comment needed: value differs from claim" prompt appeared, and the comment "Only one day to be paid - No formal instruction given" was entered.
  - Totals matched the Excel exactly: claim £20,900; value £20,600; previous £3,000; this certificate £10,600; remaining balance £7,000; outstanding claim balance £7,300.
  - The save persisted through reload, comments included.
  - Database checks:
    - SI1 and SI2 hold contractor values £300 / £600 and QS values £300 / £300, with forecast history recording each comment as the reason;
    - issued VOs stayed pending, with no repeated assessment;
    - four certificate assessments were saved: £2,500, £7,500, £300 and £300.
- **Payment Authority:**
  - The Submit stage showed £10,000 supported by prior authority and £600 unapproved certified gross.
  - The cost-code breakdown showed 3390 £300, 5210 £10,000 and 5310 £300.
  - In the Payment Approval queue: gross £10,600, unsupported £600, net £10,070 (5% retention). Exceptional authority was required per line (VA-0003 £300, VA-0004 £300).
  - Approved through the UI: 1 approved, 0 failed, £10,070 authorised, passed to Accounts.
- **Formalisation:**
  - A direct VO linked to SI2 (VO-0003, £300) was issued through the real VO workflow.
  - On Certificate 3, SI2 appears once in the VO section as VA-0004 · VO-0003, marked "Formalised from application", with £300 previously certified.
  - Defect found and corrected during this evidence:
    - Problem: the claim cell showed the VO value (£300) instead of the contractor's recorded £600.
    - Fix: VO rows now show the recorded contractor claim, falling back to the VO value only where none exists.
    - A regression test fails without the fix.
- **Subsequent certificate:**
  - Certificate 3 carries forward V001 £5,500, V002 £7,500 and SI2 £300. Account previous is £13,600 (£3,000 + £10,600). Totals: claim £20,900, value £20,600.
  - A routine partial release of £4,000 on V001 saved with no reason. It is covered by the VO, so no payment approval is needed.
  - Remaining balance is £3,000 and outstanding claim balance £3,300.
- **CVR reconciliation (draft CVR, Worksheet):**
  - 3390: committed £2,300 (order £2,000 + VO-0003 £300), with no residual exposure.
  - 5210: committed £50,000 (order £30,000 + £12,500 + £7,500).
  - 5310: committed £10,000 plus change exposure £300 (SI1, uncommitted), so EFC is £10,300.
  - Total EFC is £62,600. Exposure, commitment and certification stay distinct.

**Representative S0019 data (local fixture of the PC2 shape).**
- Contents:
  - Certificate 1 approved, with multi-code VO02 (5510/5571, £1,000 + £1,000).
  - Certificate 2 draft, holding:
    - issued VO-07 (£2,500, not yet on the account), at the top of the VO section;
    - multi-code VO01: 5510 claim £1,500, valued £1,500; 5530 claim £2,500, valued £2,000 with "Scaffold part complete"; £3,000 certified;
    - unlinked application claim V12 (£1,500), shown as an ordinary row, assessment pending, with release blocked.
- Defect found and corrected during this evidence:
  - Problem: the VO01 chip showed £1,500 (first line only), while the certificate showed £3,000 requiring commercial approval.
  - Fix: the group chip now totals the server-classified amounts across lines and shows £3,000.
  - A regression test fails without the fix.

**Tests.**
- **Server, focused suites, sequential, `buildlite_test`, run before the browser harness was started:** 245 tests, 245 passed. Files:
  - reason rule;
  - cumulative permissions;
  - combined approval;
  - variation grouping;
  - existing VA claim;
  - application reconciliation;
  - certificate assessment;
  - CVR lifecycle;
  - CVR exposure;
  - source authority;
  - authority allocation;
  - PA foundation;
  - PO-001 commercial integrity.

  The server code has not changed since that run.
- **Component:** `CumulativeCertificateVariations.test.jsx`, 18 of 18 pass, using the Brookfield Excel fixture and the S0019 grouped fixture. Lint shows 0 errors and 2 pre-existing warnings.
- **Full client suite:** 2,721 passed, 9 failed.
  - Eight are the known pre-existing failures, which fail identically with the previous component restored:
    - commercialEventVariationAccountForecast ×2;
    - PaymentCertificates certificate hydration ×2;
    - order matrix hydration;
    - workflowNavigationSmoke;
    - hawthornRecoveryFixture;
    - packageWorkspaceLaunch.
  - The ninth, `DevelopmentWorkspace.orderMatrices.test.jsx`, is an unrelated dirty file in main. It passes 5 of 5 when run alone, so it is a load-sensitive flake.

**Accepted limitations and notes.**
- Saves across separate variations are still individual requests. The valuation and certification of one variation are atomic.
- The theme preference is still per browser (no migration).
- The local review harness (`po-review/` in the worktree, guarded to `buildlite_test`) is temporary. It is not to be committed and is removed after PO acceptance.
- No hosted data was read or written. Nothing was committed, pushed or deployed.

### 14 December 2026: Product Owner local review observations (item 1 decided and corrected; items 2 and 3 recorded backlog)

**1. Variation cost-code eligibility (PO decision 14 December 2026; corrected, see the next section).**
- The PO observed that the new application variation selector in the S0019-shaped fixture offers only 5510, 5530 and 5571.
- The established commercial rule is that a variation may use any active canonical company cost code, including codes outside the original subcontract scope or the development budget.
- Findings:
  - The client offers only the account's own codes.
  - The server (`variationCostCodeGovernance.resolveGovernedCode`, PO-001 Slice 6) also requires the code to be part of the development. It refuses other codes with `cost-code-onboarding-required`.
- The PO confirmed that variations must support any active canonical company cost code. The correction is recorded in the next section.

**2. Approved and locked certificate view: UX improvement requirement (recorded backlog item).**
- The current read-only view of an approved and locked certificate is too verbose.
- Requirement: the primary read-only view should mirror the familiar certificate assessment layout (application, assessment, difference, retention, net, and the assessment by ordered works and variations). Detailed authority evidence, approval and submission evidence, governing-terms and notice evidence, and audit history should be progressively disclosed (collapsed by default, expandable).
- All frozen evidence and existing safeguards must be preserved. Nothing is removed or recalculated.
- Not in the current scope. The locked certificate is not to be redesigned yet.

**3. Light-theme contrast: visual refinement (recorded backlog item).**
- Light-theme contrast issues to refine:
  - pale amber warnings (warning chips, banners and notes) have insufficient text and background contrast;
  - panel shadows are excessive;
  - grey locked-certificate panels read as disabled and lower legibility.
- Refinement should use the shared `--bl-*` / `--lt-*` theme tokens rather than page-specific overrides, check against WCAG AA text contrast, and leave the dark theme unchanged.
- Not in the current scope.

### 14 December 2026: variations may use any active company cost code (PO confirmed; corrected locally, uncommitted in main, awaiting PO acceptance then Codex assurance)

This section closes observation 1 of the 14 December review.

**Product Owner decision (14 December 2026).** Variations must support any active canonical company cost code, consistent with the procurement decision implemented on 7 December. That includes codes outside the original subcontract scope and outside the development budget. It supersedes the PO-001 Slice 6 development-membership rule for variations, and the Slice 7A development-established rule for non-recovery Commercial Events.

**Correction.**
- **Server (`variationCostCodeGovernance.resolveGovernedCode`).**
  - The development-membership prerequisite (`cost-code-onboarding-required`) is removed.
  - A code is eligible when it is an **active, unique** Company Cost Code of the tenant.
  - Still refused:
    - an unknown code (400 `cost-code-unknown`), which also covers other tenants' codes, so tenant isolation holds;
    - an inactive code (409 `cost-code-inactive`);
    - a code whose key matches more than one active record (409 `cost-code-ambiguous`; the CVR attributes by key, so this matches the order rule);
    - a different canonical record for a code already on the order (409 `cost-code-identity-conflict`).
  - The recorded basis is kept as evidence: `package_order_line`, `development_budget`, `cvr_membership` or the new `company_cost_code`.
  - This one function serves every variation route:
    - single-code new variations (cumulative and register paths);
    - multi-code groups (new lines and existing source lines);
    - payment-discovered items;
    - bringing an issued VO or approved CE onto the account (`certificateVariationWorkflow`).
- **Server (`contractAccountCostCodes.selectionOutsideDevelopment`).** Non-recovery Commercial Events on a multi-code account (create, edit, submit and approval re-check) accept any active, unique company code. Without this, an approved CE on such a code could not exist to reach the account. Recoveries keep the account's own codes (the recovery account remains deferred to CE-003).
- **Picker data.**
  - `availableCodes` and `GET /api/packages/:id/account-cost-codes` now return `variationCodes`: every active, unique company code, this package's order codes first, each with its description.
  - The account's own `codes`, used for recovery attribution, are unchanged.
- **Client.**
  - The certificate variation account, the multi-code group editor, the package variations workspace and the Commercial Event drawer (non-recovery) offer all active company codes in two groups, **On this order** and **Other company cost codes**, each shown as code and description.
  - The CE drawer label now reads "Cost code (company cost codes)".
  - The recovery selector is unchanged.
- **CVR.**
  - Expenditure on an unbudgeted code reaches the CVR through its existing union of cost-code sources: variation exposure keys are added to the rows (`cvrCloseEngine`), at zero original budget.
  - The variation never writes a budget line or CVR membership. The approved budget is untouched.
- **Unchanged.**
  - Payment Authorisations, certification ceilings, release gate and formal commitment.
  - Historical items keep their recorded codes and evidence; nothing is re-attributed.

**Tests (local `buildlite_test`, sequential, `--test-concurrency=1`).**
- `po001VariationGrouping` 49/49, under full database guards.
  - S6 is rewritten so that an active company code outside the order and outside the development budget is accepted directly. Throughout it, no budget line or CVR input is created for that code: before the variation is created, after it, and after certification. The code is offered after the order codes. The variation holds the canonical `costCodeId`. The CVR shows the code on its own row with no budget. EFC, Payment Authorisation approval and the frozen certificate are unchanged.
  - S26 refuses an unknown code (400).
  - The Commercial Event test accepts a create and an edit on an outside company code, and refuses an inactive code. Approving the event does not add the code to the development's established codes.
  - The recovery test (outside the account is refused) is unchanged.
- The 15 other focused suites (variation, payment-authority, certificate attribution, CVR exposure and commercial integrity) pass. The last two suites in the run disable and restore variation identity triggers by design. Afterwards the triggers and the migration 078 identity function were confirmed back in place (0 disabled; live function matches 078).
- Client tests:
  - new: the certificate account offers both groups and saves an outside code with its `costCodeId`; the CE drawer offers company codes for a non-recovery event but not for a recovery;
  - full client suite 2,723 passed, with the same 9 failures as the documented baseline (8 pre-existing plus the order-matrix hydration flake, which passes alone);
  - ESLint 0 errors.

**Guard note.** During this work the local test database was found with six variation user triggers disabled and the migration 078 identity function stripped. Interrupted earlier suite runs had left them that way. They were restored before any evidence below was gathered. The 11 December browser walkthrough was then repeated under full guards, with identical figures.

**Browser evidence (local review fixture, Brookfield owner Excel, under full guards).**
- The fixture adds an active company code **5815 Temporary traffic management**. It is not on the Brookfield order and there is no budget for it.
- Certificate 2 reproduces the 11 December figures. Variation account total £20,900.00 / £20,600.00 / £3,000.00 / £10,600.00 / £7,000.00 / £7,300.00. Payment approval £600.00 (SI1 £300.00, SI2 £300.00). Approved.
- SI2 is formalised as VO-0003 (£300.00).
- Certificate 3:
  - carries every row forward;
  - V001 has a £4,000.00 partial release with no reason required;
  - **SI3 "Temporary traffic management for road closure"** is added under *Other company cost codes* on **5815** with a £450.00 claim, assessed as claimed and released. It is saved with canonical 5815 identity, and its £450.00 goes to payment approval;
  - approved together with that payment approval.
- The database shows no `development_budget_event_lines` or `cvr_cost_code_inputs` row for 5815.
- CVR draft worksheet:
  - **5815 Temporary traffic management** has its own row: budget none, committed £0.00, cost to complete £450.00, EFC £450.00;
  - development EFC £63,050.00, which is the 11 December £62,600.00 plus £450.00;
  - an unordered £300.00 on 5310 is treated the same way (EFC £10,300.00).

**Status.**
- Local and uncommitted in main (worktree copy identical), awaiting PO acceptance and then Codex assurance.
- No migration; the frontier remains 079.
- Valhalla's contractual activation and both notice dispatch suspensions are preserved.
- Items 2 (locked-certificate view) and 3 (light-theme contrast) above remain recorded backlog items, with no implementation.
- No commit, push or deployment.

### 14 December 2026: Codex assurance, test-harness isolation correction (commercial implementation accepted; harness NO-GO corrected locally, uncommitted, awaiting Codex verification)

Codex independently accepted the commercial implementation. The NO-GO concerned only two existing test-harness defects. Neither affects production code or production guard definitions.

**Defects.**
- `server/test/applicationVariationReconciliation.test.js`:
  - setup re-applied migrations 033 and 034 to the migrated test database, which replaced the newer guard functions from migrations 043 and 078 (including `protect_variation_account_identity`) with their original bodies;
  - teardown disabled user triggers on six variation tables and never re-enabled them.
- `server/test/variationAccountCertificateAssessment.test.js`:
  - setup re-applied 032 to 035, with the same effect;
  - teardown disabled triggers on four tables and left them disabled.

**Correction (test-only).**
- New shared helper `server/test/helpers/databaseGuardIsolation.js`:
  - `applyLegacyMigrationIfAbsent` applies a legacy migration only when none of its tables exist. It never re-applies one on a migrated database, and refuses a partially present schema.
  - `snapshotDatabaseGuards` and `restoreDatabaseGuards` record every public user trigger's enabled state and every PL/pgSQL function body after test-database preparation. Afterwards they restore any difference and verify the restoration, failing loudly if it is incomplete. This runs in `test.after` inside `finally`, so it happens whether tests pass or fail.
  - `withTriggersDisabled` performs fixture removal in a single transaction. The trigger disablement is transactional: it is re-enabled before `COMMIT`, or reverted by `ROLLBACK` if removal fails.
- Both suites now use the helper. Their test bodies and assertions are unchanged.
- No migration, production service or production guard definition is changed.

**Local test database state found and corrected.** Before verification, six guard functions on `buildlite_test` were still the original 033 to 035 bodies, left by earlier runs of these suites:
- `protect_variation_account_append_only`;
- `protect_va_authority_append_only`;
- `guard_application_variation_line_mutation`;
- `prevent_application_variation_audit_mutation`;
- `guard_va_certificate_assessment`;
- `protect_va_certificate_assessment_audit`.

They were restored from their exact migration 043 definitions (function statements only; local test database only).

**Verification (local `buildlite_test`, sequential, `--test-concurrency=1`).**
- A read-only verifier compares 20 guard functions, each against the body in its latest defining migration (043, 078 or 079). It also checks disabled user triggers, the migration 079 linkage trigger and other database connections.
- Results:
  - baseline: 20/20 match, 0 disabled, 079 trigger present, 0 other connections;
  - `applicationVariationReconciliation` alone: 5/5 pass, then 20/20 match and 0 disabled;
  - `variationAccountCertificateAssessment` alone: 4/4 pass, then 20/20 match and 0 disabled;
  - both in sequence: 9/9 pass, then 20/20 match and 0 disabled;
  - a temporary failure probe disabled a protected trigger, reverted `protect_variation_account_identity` to its 033 body, and then failed on purpose. The teardown restored both: 20/20 match, 0 disabled, identity matching 078. The probe file was removed.
- All three migration 078 identity safeguards (`protect_variation_account_identity`, `guard_variation_account_allocation_identity`, `protect_payment_discovered_locked_fact`) and the migration 079 `guard_application_variation_group_linkage` function match their migrations.
- The test database's `schema_migrations` ledger records only up to 037; later migrations are applied by test preparation, so the 078 and 079 checks are on the database objects themselves.
- Trailing whitespace removed from `client/src/components/PaymentCertificateDetail.test.jsx`, line 250 (20/20 pass). `git diff --check` is clean.

**Observation (not changed; outside this correction).** `variationAccountFoundation`, `variationOrderFoundation` and `variationAccountAuthorityAllocation` re-enable their triggers correctly, but still re-apply migrations 032 to 037 in setup. Running them would revert the same 043 and 078 guard functions on the test database. They were not run or modified. The same helper would correct them.

**Release inventory.** The agreed inventory had 37 files:
- 30 tracked modifications, excluding the unrelated `DevelopmentWorkspace.orderMatrices.test.jsx`, `packageIdentityMerge.js` and `Test Site 1 - Carpentry Matrix.xlsx`;
- 7 new files: `favicon.svg`, `ThemeToggle.jsx`, `themePreference.js`, `themePreference.test.jsx`, `variationAssessmentReasonRule.js`, `variationAssessmentReasonRule.test.js`, `variationValuation.js`.

This correction adds **3 files**, for a total of 40:
- `server/test/applicationVariationReconciliation.test.js` (modified);
- `server/test/variationAccountCertificateAssessment.test.js` (modified);
- `server/test/helpers/databaseGuardIsolation.js` (new).

`PaymentCertificateDetail.test.jsx` was already in the inventory.

**Status.**
- Local and uncommitted in main (worktree copy identical).
- No migration; the frontier remains 079.
- The commercial implementation is unchanged.
- Valhalla's activation and both notice dispatch suspensions are preserved.
- No commit, push or deployment.

### 14 December 2026: test-harness isolation extended to the three further suites (Codex directed; local, uncommitted, awaiting Codex verification)

**Scope.** The `databaseGuardIsolation` helper is now also applied to:
- `server/test/variationAccountFoundation.test.js`;
- `server/test/variationOrderFoundation.test.js`;
- `server/test/variationAccountAuthorityAllocation.test.js`.

These suites re-enabled their triggers but re-applied migrations 032 to 037 in setup. That replaced the migration 043 and 078 guard functions on the test database.

**Changes (test-only; existing assertions preserved; commercial implementation unchanged).**
- **Helper.** New `applyLegacyMigrations`:
  - a legacy migration that creates tables is applied only when none of them exist (unchanged rule);
  - a migration that creates no table (021, 024, 037, 062 in these suites) is applied as before only when no later migration redefines a function it defines; otherwise it is refused.
  - Read-only checks before adopting this: 021, 024 and 062 define no function, 037's `validate_va_authority_substitution_boundary` has no later definition, and 021's two constraints are defined only by 021.
- **Each of the three suites:**
  - snapshots the database guards after test preparation;
  - bootstraps through `applyLegacyMigrations`;
  - removes fixtures through the transactional `withTriggersDisabled`;
  - restores and verifies the guards in a `finally` block, which also runs when tests fail.
- The variation order suite's unconditional 062 data migration and its own temporary failure trigger (dropped in its own `finally`) are unchanged.
- Diffs remove no assertion lines.

**Evidence (local `buildlite_test`, all five corrected suites in one sequential run, `--test-concurrency=1`).**

| Check | Before | After |
|---|---|---|
| Tests | n/a | 46 / 46 pass, 0 fail |
| Guard functions matching latest migration (043 / 078 / 079) | 20 / 20 | 20 / 20 |
| Disabled user triggers | 0 | 0 |
| Migration 079 `guard_application_variation_group_linkage` (function matches 079; linkage trigger enabled) | intact | intact |
| Other database connections | 0 | 0 |
| Row counts in 17 fixture-bearing tables (clients, users, memberships, developments, packages, purchase orders, commercial events, variation orders and lines, certificates, applications and their variation lines, variation account items, authority allocations, certificate assessments, authorisation audit, cost codes) | baseline | unchanged |
| Public function and user trigger totals (132 / 115) | baseline | unchanged |

**Release inventory (expanded).**
- Agreed 37 files.
- Plus 3 from the first harness correction: `applicationVariationReconciliation.test.js`, `variationAccountCertificateAssessment.test.js`, `helpers/databaseGuardIsolation.js` (new).
- Plus 3 from this extension: `variationAccountFoundation.test.js`, `variationOrderFoundation.test.js`, `variationAccountAuthorityAllocation.test.js`.
- **Total 43 files.** The helper file is extended in place, not added again.
- Unrelated dirty files remain excluded: `DevelopmentWorkspace.orderMatrices.test.jsx`, `packageIdentityMerge.js`, `Test Site 1 - Carpentry Matrix.xlsx`, `hawthornRecoveryFixture.test.js`, and the untracked docs, scripts, build output and review harness.

**Status.**
- Local and uncommitted in main (worktree copy identical).
- No migration; the frontier remains 079.
- No hosted system touched.
- No commit, push or deployment.

### 14 December 2026: local test database migration ledger discrepancy (recorded; not corrected)

- **Finding (read-only).** `schema_migrations` on the local `buildlite_test` database holds 37 rows, `001_baseline.sql` to `037_variation_account_substitution_corrections.sql`, applied 31 August to 3 September 2026. The repository has migrations to `079_application_variation_grouping.sql`; the 42 from `038_payment_authority.sql` onward are not recorded.
- **Cause.** Their objects are present because integration test preparation (`prepareIntegrationTestDatabase` and individual suite bootstraps) applies later schema directly, without the migration runner, so the ledger is not updated.
- **Effect.** Ledger-based checks on the test database cannot confirm 078 or 079. Assurance therefore verifies the database objects themselves: the guard function bodies against their migration definitions, and the triggers.
- **Scope.** This affects only the local test database. It says nothing about hosted ledgers, which are governed by the release procedure.
- **Not corrected.** No migration record has been inserted or fabricated, and no hosted database has been read or altered. Any reconciliation, for example rebuilding `buildlite_test` from the migration runner, is a separate decision for the Product Owner and Codex.

### 14 December 2026: final independent assurance acceptance (Codex final GO; committed and pushed to `buildlite-V1-1`; Category A, awaiting manual deployment)

**Acceptance.**
- The Product Owner completed local acceptance.
- Codex independently accepted the commercial implementation:
  - the two-section variation account;
  - QS valuation before release;
  - the revised assessment reason rule;
  - full-width certificate layout;
  - variation attribution to any active company cost code.
- Codex then confirmed **final GO** for commit and deployment after the test-harness isolation corrections to all five affected suites.
- All commercial assurance and test-harness blockers are closed.

**Non-blocking item carried forward.** The local `buildlite_test` migration ledger records only 001 to 037 (see the ledger discrepancy entry above). It affects the local test database only. It does not block release. No migration record was fabricated and no hosted database was read or altered. Reconciliation, for example rebuilding the test database through the migration runner, remains a separate future decision.

**Release.**
- 43 files committed to `buildlite-V1-1` and pushed, in the commit containing this entry.
- Excluded:
  - unrelated dirty files (`DevelopmentWorkspace.orderMatrices.test.jsx`, `packageIdentityMerge.js`, `hawthornRecoveryFixture.test.js`);
  - the Carpentry workbook;
  - review harnesses, screenshots and temporary fixtures;
  - build output;
  - unrelated untracked material.
- Category A pre-release checks:
  - production client build succeeded, built outside the repository;
  - `git diff --check` clean;
  - every relative import in the release resolves to a tracked or released file.

**Category.** A: application only. No migration; the frontier remains **079**.

**Deployment (Product Owner, manual).**
1. In Render, manually select the release commit.
2. Confirm `/health` is ready and the frontier is 079.
3. Manually publish the matching Netlify build.
4. Carry out a focused functional and visual check:
   - certificate Variations stage (two sections, valuation before release, full width);
   - an application variation on an active company code outside the order;
   - the CVR row for that code.

Valhalla's contractual activation and both notice dispatch suspensions are preserved. CE-003 is not commenced. Locked-certificate redesign and light-theme refinement remain backlog items.

### 14 December 2026: hosted Valhalla UAT observations (recorded; no implementation)

Recorded from Product Owner hosted Valhalla UAT on 14 December 2026. Record only: no implementation, commit or deployment.

**1. Payment Approval: paperless certificate review.**
- **Requirement.** Each submitted certificate in Payment Approval needs a prominent **View certificate** action. It opens the exact submitted certificate in a familiar read-only layout:
  - ordered works and matrices;
  - the full variation account;
  - recoveries;
  - QS comments;
  - supporting evidence.
- **Return.** The approver can return to Payment Approval without losing review context or any approval comments already entered.
- **Safeguards.** Approval permissions, submitted-version integrity and all existing authority safeguards are preserved. The view shows the submitted version; it does not recalculate it or open a later draft.
- **Not wanted.** The full certificate is not duplicated within the routine Payment Approval screen. That screen stays focused on the approval decision.

**2. User-facing terminology.**
- **Requirement.** Replace developer-oriented terms with natural UK housebuilding commercial language. Examples:

| Current | Proposed |
|---|---|
| Human Commercial Reason | Reason for approval |
| Unsupported | Requires additional authority |
| Immutable commercial record | Approved certificate |
| Frozen assessment breakdown | Approved assessment breakdown |
| Frozen certificate position | Position at certification |

- **Scope.** Wording only. The underlying technical meanings, data, audit evidence and safeguards are unchanged.

**Coordination.**
- Both items are to be coordinated with the recorded locked-certificate presentation improvement (14 December 2026 local review observations, item 2).
- The read-only certificate view for Payment Approval and the approved or locked certificate view should share one familiar layout and one vocabulary, so the approver and the QS see the same certificate presentation.

**Status.** Recorded backlog items with no implementation. No commit or deployment.

## 14 December 2026: hosted Valhalla UAT checkpoint and development closeout (successful hosted checkpoint; Product Owner)

**Release.**
- Operational release `0f7f7c0` on `buildlite-V1-1`, deployed manually by the Product Owner (Category A). Migration frontier **079**.
- Implemented:
  - the revised two-section variation account, with QS valuation before release;
  - the full-width certificate workspace;
  - the application-wide light and dark theme, and the favicon;
  - company-wide variation cost-code selection.
- Independent commercial and test-harness assurance completed (Codex final GO; see the final independent assurance entry above).

**Hosted acceptance (Product Owner, independent).** Brookfield Drainage Ltd, S0019, Payment Certificate 2, Welford Road.

| Element | Amount |
|---|---:|
| Ordered works | £105,773.33 |
| Existing issued VO certification | £3,000.00 |
| New unformalised foundation extra depth variation, cost code 5001: QS overall assessment £3,500.00, certified | £3,333.33 |
| Exceptional Payment Authority | £3,333.33 |
| Gross certificate | £112,106.66 |
| Retention | £2,802.67 |
| Net payment | £109,303.99 |
| Remaining assessed liability on the new variation | £166.67 |

**Hosted CVR reconciliation.**

| Measure | Before PC2 | After PC2 |
|---|---:|---:|
| Budget | £18,317,952.49 | £18,317,952.49 |
| Committed | £7,633,702.84 | £7,633,702.84 |
| Certified | £187,693.96 | £299,800.62 |
| Actual | £10,161.34 | £10,161.34 |
| EFC | £19,063,545.77 | £19,067,045.77 |
| Variance | -£745,593.28 | -£749,093.28 |

- **Cost code 5001:**
  - budget £792,681.69;
  - committed £780,791.46;
  - uncommitted £11,890.23;
  - change exposure £3,500.00;
  - EFC £796,181.69.
- **Existing formal VO treatment remains correct:**
  - 3380 Road Cleaning: £2,500 commitment, zero change exposure, EFC £30,000;
  - 3410 Skips: £5,000 commitment, zero change exposure, EFC £67,500.

**Arithmetic check (documentation, from the reported figures).**
- Certificate:
  - gross £105,773.33 + £3,000.00 + £3,333.33 = £112,106.66;
  - retention at 2.5% = £2,802.67;
  - net £112,106.66 − £2,802.67 = £109,303.99;
  - remaining assessed liability £3,500.00 − £3,333.33 = £166.67.
- CVR:
  - certified moves by £112,106.66, equal to the gross certificate;
  - EFC and variance each move by £3,500.00, equal to the new variation's QS assessment;
  - budget, committed and actual are unchanged.
- Cost code 5001:
  - committed £780,791.46 + uncommitted £11,890.23 = budget £792,681.69;
  - budget + change exposure £3,500.00 = EFC £796,181.69.

The Product Owner's hosted screenshots support the financial reconciliation; they are held by the Product Owner and not stored in the repository.

**Scope of acceptance.** This is a successful hosted UAT checkpoint. It is not exhaustive acceptance of every variation or notice scenario. Further independent variation scenario testing remains outstanding. Valhalla's contractual activation and both notice dispatch suspensions are unchanged.

**Next development priority.**
- **CE-003: responsibility, contra-charges and commercial recovery** (Product Owner, 14 December 2026).
- The approved interactive variation and recovery prototype establishes the intended certificate experience.
- Implementation has not commenced; it starts only with explicit approval of a slice.

### 14 December 2026: reconciliation with the Master Improvement Register v1.1

The v1.1 workbook remains the prioritised backlog. As before, it is not edited by this record: no IDs are added, renumbered or removed. Outstanding items from this supplement are carried under existing IDs as follows, for consolidation at the next register version.

| Outstanding item (supplement section) | Register ID(s) | Disposition carried forward |
|---|---|---|
| Paperless certificate review from Payment Approval (14 Dec hosted observations, item 1) | CERT-004; related UX-001, CERT-002 | Outstanding. View certificate read-only from Payment Approval; return without losing review context or comments. |
| Simplified submitted and approved certificate presentation (14 Dec local review, item 2) | CERT-002; related CERT-006 | Outstanding. Familiar read-only layout with progressive disclosure of evidence; shared with the Payment Approval view. |
| Natural commercial terminology (14 Dec hosted observations, item 2) | CERT-002, CERT-004; related CVR-003 | Outstanding. Wording only; meanings and safeguards unchanged. No dedicated register ID exists (see discrepancies). |
| Light-theme contrast and visual refinements (14 Dec local review, item 3) | UX-016; related UX-005, UX-006 | UX-016 v1.1 "Deliberately deferred" is superseded in fact: the application-wide light/dark theme is released (`0f7f7c0`) and in hosted use. Contrast, shadow and locked-panel legibility refinement outstanding. |
| Favicon | BRAND-002 | Released in `0f7f7c0`. |
| Governed recovery of committed but unreconciled save evidence (10 Dec compact certificate acceptance) | CERT-002; related UX-007, VA-001 | Outstanding. Audited recovery action instead of reliance on a page reload. |
| Company-wide variation cost-code selection; two-section variation account (11 to 14 Dec) | PO-001, VA-001 | Released in `0f7f7c0`; hosted checkpoint passed (S0019 PC2). PO-001 and VA-001 stay partially implemented pending further scenario testing. |
| Further independent variation scenario testing | TEST-002, VA-001 | Outstanding. |
| Local test database migration ledger discrepancy (14 Dec) | TEST-003; related OPS-001 | Outstanding, non-blocking, local test database only. |
| Responsibility, contra-charges and commercial recovery | CE-003 | Outstanding (launch requirement). **Next development priority**; not commenced. |
| Retained observations from 7 Dec: Raise VO on fully formalised variations; VO PDF output; house type in the certificate grid; "Unknown Development" package header; bulk plot selection | As recorded in the 7 December checkpoints | Unchanged; still outstanding. |

**Unresolved discrepancies (recorded, not resolved here).**
1. The v1.1 workbook does not yet record the 10 to 14 December releases, the UX-016 status change or the items above. Its Read Me still describes PO-001 as the next major workstream. Consolidation into a v1.2 workbook is a separate documentation task for Product Owner approval.
2. Natural commercial terminology has no dedicated register ID. It is carried under CERT-002 and CERT-004 until the next register version assigns one, if the Product Owner wishes.
3. The local test database `schema_migrations` ledger records only 001 to 037, although objects through 079 are present (non-blocking; recorded separately above).
4. `CURRENT_STATE.md` and `PROJECT_SPINE.md` had no checkpoint for the 10 to 14 December work until this closeout. They are updated with this record.

## 14 December 2026: Master Improvement Register v1.2 consolidation (Product Owner accepted)

- **Workbook.** [`BuildLite_Master_Improvement_Register_v1_2.xlsx`](BuildLite_Master_Improvement_Register_v1_2.xlsx), consolidated from v1.1 and this supplement through 14 December 2026. Accepted by the Product Owner after workbook review, 14 December 2026. v1.1 is retained unchanged as historical evidence.
- **IDs.** All 98 v1.1 IDs preserved; no new IDs. New findings are recorded under existing IDs; the Master Register gains "v1.1 status" and "Change since v1.1" columns, and a "Changes from v1.1" sheet lists every changed position.
- **Status changes.** UX-016 Deliberately deferred → Partially implemented (completed functionality: persistent per-user light/dark theme, released in `0f7f7c0`; outstanding refinement only: light-theme contrast; priority 4 → 5). TEST-003 Outstanding → Partially implemented (harness guard isolation delivered; ledger discrepancy and baseline failures outstanding). All other statuses unchanged; evidence and outstanding scope updated for PO-001, VA-001, CERT-002, CERT-004, TEST-002, CE-003, FB-004, CE-002, UX-007, BRAND-002 and DEV-001.
- **Sequencing.** CE-003 is next (Development Sequence step 1; first in the Outstanding Programme). UX-007 remains a commercial launch blocker; Wave C3 remains paused; deferred items remain deferred.
- **Retained.** The 14 December reconciliation mappings above (including terminology under CERT-002/CERT-004); the retained 7 December observations and PO-001 hosted usability findings (a) to (e) of 2 December, carried for future UAT.
- **Discrepancy 1 above is resolved** by v1.2. Discrepancy 2 is recorded as v1.2 Decisions Required #13; discrepancy 3 as #16.
- Documentation only. No application change, migration or deployment.
