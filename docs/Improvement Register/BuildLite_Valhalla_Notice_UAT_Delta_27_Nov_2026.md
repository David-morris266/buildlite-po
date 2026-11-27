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
