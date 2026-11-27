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
