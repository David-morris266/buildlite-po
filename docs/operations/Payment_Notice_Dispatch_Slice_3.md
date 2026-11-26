# Slice 3 notice issue, company email and Outbox

Reviewed Slice 3 implementation with final closeout verified; controlled commit and push authorised. No hosted migration, provider setup, activation or deployment authorised. Wave C3 remains PAUSED. [Technical Operations Manual section 8](BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback) remains the single release procedure. Disabled hosted deployment is Category B, subject to final migration review; no additional release checklist is introduced.

## Authority

One existing Payment Approval remains the normal financial approval. Both approval paths disclose and freeze the verified contractual recipient (identity, email and verification basis), company policy identity and automatic issue/email consequences in the server disclosure hash. Changed disclosure rejects approval. New dispatch enrollment commits in the existing approval transaction; historical approvals/instructions are never scanned or backfilled.

Automatic release requires the approver's existing `payment_notice.prepare`, `document.generate`, `payment_notice.issue` and `document.issue` permissions, active automatic company policy and no segregation requirement. Outbox release requires `payment_notice.issue`, `document.issue` and `document.generate` for the final PDF; it does not require the releaser to acquire preparation authority. Original preparation authority is checked separately. It is notice release, not another financial approval. Segregation compares authenticated user identity. Workers re-resolve current membership and permissions. Company policy/recipient configuration uses existing `company_settings.manage`; there is no role-grant matrix.

The prepared PDF remains Generated, marked NOT ISSUED OR SENT. Final issue renders a separate PDF from the immutable instruction and locked certificate/terms. Issued snapshots, final PDF, checksum, recipient and exact email envelope commit together. Certificate locking and leased jobs serialize competing issue paths. Migration 072 failed-preparation/reversal manual recovery remains. Migration 073 also permits authorised manual recovery after a definitive issue-stage failure (including revoked original authority or a passed deadline before issue) with no issued notice, document or dispatch envelope. Certificate/preparation/dispatch locks fence the job and append recovery evidence transactionally; Payment Authority does not need to be reversed. An active issue retry excludes competing manual recovery, and manual history permanently blocks later automation. No Pay Less is inferred from application versus assessment. Existing Pay Less prerequisites and Accounts payment remain unchanged. Later-reduction/pre-approval automation is Slice 4.

Changed policy, revoked authority, withdrawn recipients and overdue deadlines stop automatic work. An authorised user may explicitly release an unsent exception under current policy; original instruction/policy and earlier release events remain. A changed or previously missing recipient requires a notice-authorised user to confirm the exact newly verified recipient and record the reason; current permissions and segregation are checked again. Company settings alone cannot redirect approved notices. Where nothing may have been accepted, explicit release can freeze a new envelope revision, retaining the previous envelope/hash, recipient authority and reason in immutable events. Issued PDFs, original approval instructions and financial authority never change. Uncertain or accepted submissions cannot use this path.

## Disabled defaults and configuration

- `BUILDLITE_NOTICE_PREPARATION_ENABLED`: retain false/unset until activation approval.
- `BUILDLITE_NOTICE_DISPATCH_ENABLED`: false/unset by default; requires preparation and migration 073.
- `BUILDLITE_NOTICE_DISPATCH_SUSPENDED`: suspended unless explicitly `false`; global emergency stop.
- Company policy: active/inactive, automatic/batch, optional segregation, sender name/address, monitored reply-to, warning days, escalation address and company emergency suspension. Every change appends an authenticated version.
- `BUILDLITE_NOTICE_VERIFIED_SENDERS`: operator-managed JSON mapping tenant UUIDs to verified company From email addresses. Add only after housebuilder ownership/provider-domain checks. Company settings cannot self-declare provider verification. No fallback sender.
- Package-specific recipients require explicit contractual verification basis. Generic supplier contact is not contractual consent. Replacements/withdrawals append evidence.
- `BUILDLITE_NOTICE_RESEND_APPROVED`: false/unset pending final provider approval. `RESEND_API_KEY` and `RESEND_WEBHOOK_SECRET` are operator secrets, never company settings or logs. No provider/DNS/account changes performed.

## Execution, statuses and recovery

Preparation and dispatch share one background notice-task slot per API instance, including Chromium. PostgreSQL leases, `SKIP LOCKED` and fenced publication protect multiple instances. PDF rendering occurs after financial approval commits.

Final closeout classifies failure by the claimed job stage: `issuing` failures remain recoverable only while no notice/document/envelope/submission exists. Sending failures use the current revision's `window_started_at`, not the historical first-ever submission timestamp. Current-revision release eligibility uses the same boundary and permanently preserves uncertainty protection. `issue_failed` and `rejected` are prioritised with actionable Outbox exceptions. Migration 073 is unchanged by this closeout.

Before external submission the exact envelope and attempt window are durable. A frozen envelope revision uses a stable idempotency key and identical payload/attachment on every retry. The initial key is `buildlite-notice/<job-id>`; an explicitly reauthorised revision uses `buildlite-notice/<job-id>/revision-N`. New revisions are prohibited after any uncertainty or acceptance. Every replacement retains the original frozen envelope and authorisation evidence; first-ever submission time and total attempts are not erased.

Documented, structured provider 400/401/403/422 errors are definitive non-acceptance for that attempt: payload rejection is Failed/not sent; authentication/domain rejection remains recoverable after correction and an authorised release reason. Known 429 rate limits respect Retry-After with bounded retries; quota rejection requires intervention. Timeouts, ambiguous responses, 5xx and uncertain idempotency conflicts stay uncertain. A later rejection never proves that an earlier uncertain attempt was not accepted. See [Resend error contract](https://resend.com/docs/api-reference/errors) and [rate-limit headers](https://resend.com/docs/api-reference/rate-limit). Company display names are quoted/escaped in the frozen From mailbox, including commas and quotes.

Automatic retries are limited to three per authorised envelope revision and strictly less than 23 hours from its first attempt, within the provider's 24-hour idempotency retention. At the exact cutoff automatic retry is blocked. Definitively rejected envelopes can be explicitly reauthorised after correction; uncertain ones cannot be given a fresh key. Expired issue leases recover; expired sending leases with possible submission become uncertain. Signed callbacks correlate lost responses by job/revision tags plus frozen sender/recipient/subject. Callback IDs deduplicate evidence; bounce/failure is not erased by a later delivery event.

**Issued:** internal notice/document authority. **Submission started:** durable attempt, not proof of success. **Provider Accepted:** provider accepted the request. **Recipient server accepted:** delivery webhook, not contractual service. All remain **contractual service unverified**. Slice 3 automatically issued notices cannot establish applicable notified-sum authority for Pay Less preparation/issue or reduction automation. Those paths hold for specialist service/applicability review, even after recipient-server acceptance. There is no service-determination write or Slice 4 exception automation here; the existing legacy manual notice lifecycle is not retrospectively reclassified. Neither internal Issue nor email telemetry establishes contractual timeliness. No backdating or automatic late sending; apply governing service rules to actual dispatch/service evidence.

Outbox exceptions show approval owner, deadline, reason, escalation destination, event history and authenticated exact PDF retrieval. Escalation destination is routing information; this slice does not silently send additional escalation emails. Unsupported/default/external notice cases retain actual instruction reasons and an existing certificate-notice workflow/escalation route. `not_required` and `existing_notice` instructions retain history but create no actionable dispatch job. A `(client_id, job_id, created_at)` event index supports Outbox history.

## Operational recovery and activation boundaries

- **Uncertain email:** hold the item, await authenticated callbacks and reconcile provider logs against job/revision, frozen recipient and payload identity. No reset or new-key resend while acceptance is unknown. Outside the retry window escalate to the recorded owner against the contractual deadline; a provider verification/correction decision must precede any exceptional resend.
- **Bounce/complaint after acceptance:** retain the accepted attempt and delivery/bounce sequence. Do not treat bounce as a pre-submission rejection or automatically resend to another address. Escalate contractual service, deadlines and any governed correction to the commercial owner/specialist. This slice supplies no generic service or late-notice override.
- **Company suspension:** appends company policy and holds that tenant's work. Resumption requires explicit Outbox release against current policy where needed. **Global emergency stop:** `BUILDLITE_NOTICE_DISPATCH_SUSPENDED` stays suspended unless explicitly false and prevents new dispatch work across tenants. Already submitted external requests cannot be recalled; retain their later callbacks. Neither setting creates financial authority.
- **Dedicated webhook:** configure only the approved BuildLite endpoint `/api/notice-email-webhook`, its dedicated operator-held signing secret, and the supported sent/delivered/bounced/complained/failed/delivery-delayed events. Verify raw-body signing, replay handling and job/revision correlation with isolated/test evidence before activation. Do not reuse another application's webhook secret or infer service from events.
- **Coordinated activation:** keep both preparation and dispatch false/unset for this release. A later authorised activation must enable them together, initially under global suspension, with company policy, verified sender/recipients and webhook configuration in place. Do not activate preparation alone while financial approvals continue: that would create preparation-only instructions without enrolled dispatch jobs. The dispatch runner refuses activation without preparation. No retrospective scan/enrollment is performed; any older preparation-only instructions require explicit reviewed recovery, never silent backfill or reversal of cash authority merely to repair notice processing.

## Production gates

Independent review; hosted tenant/permission parity and recovery tests; provider/domain and contractual-recipient verification; actual API-tier Chromium capacity acceptance; signed webhook setup; supervised timeout/bounce checks using approved test recipients. Approve provider processing region, data-processing terms/subprocessors, retention and UK GDPR transfer assessment before commercial data is supplied. No region or legal suitability is assumed approved.

Contractual/legal review must establish permitted email service, recipient addresses, cut-offs/deemed-service rules and notice content for each frozen Rev 1/Rev 2 binding. Actual service cannot be inferred from provider telemetry. Historical terms/documents remain unchanged. Any exceptional late action requires commercial review, not an automatic resend.

Provider mechanics: [send API](https://resend.com/docs/api-reference/emails/send-email), [24-hour idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys), [raw-body webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests), [email.sent](https://resend.com/docs/webhooks/emails/sent). These are integration references, not legal approval.

## Local verification and review manifest

Earlier comprehensive verification: 83 server tests and 59 client tests passed. Final closeout: 54 affected server tests and 59 client tests passed; production build and diff check passed. New regressions cover revoked original membership/permissions, passed deadlines, later-revision pre-send recovery and actual Outbox priority ordering, with existing uncertainty protection rerun. Existing build warnings concern bundle size and browser externalisation of the existing ledger crypto import. Real Chromium exercised both preparation and final issue. An isolated Vite fixture mounted the actual Outbox component with production styles: at 1366px/1600px, device scale 1, rows measured 62px, monetary values stayed nowrap and page width matched the viewport. This is the original Slice 3 local layout evidence, not hosted UAT or API-tier capacity acceptance. B1?B4 regression coverage adds recovery/worker fencing, documented provider rejections, ambiguity preservation, recipient changes, lost-response callbacks, delivered-then-bounced events, the exact retry boundary and disabled flags.

Intended files (unrelated working material excluded):

```text
CURRENT_STATE.md
client/src/App.jsx
client/src/api/noticeOutbox.js
client/src/components/ApplicationSidebar.jsx
client/src/components/NoticeOutbox.jsx
client/src/components/NoticeOutbox.test.jsx
client/src/components/notice-outbox.css
client/src/components/PaymentApprovalRun.jsx
client/src/components/PaymentApprovalRun.test.jsx
client/src/navigation/applicationRoute.js
server/app.js
server/server.js
server/migrations/README.md
server/migrations/073_payment_notice_dispatch.sql
server/routes/noticeOutboxRoutes.js
server/services/noticeBackgroundCapacity.js
server/services/noticeEmailTransport.js
server/services/paymentNoticeDispatch.js
server/services/paymentAuthorityRepository.js
server/services/paymentApprovalNoticeEvaluation.js
server/services/paymentNoticeReadiness.js
server/services/paymentNoticeDispatchRunner.js
server/services/paymentNoticePreparation.js
server/services/paymentNoticePreparationRunner.js
server/services/paymentNoticeRepository.js
server/test/paymentAuthorityCombinedApproval.test.js
server/test/paymentNoticeDispatch.test.js
docs/operations/Payment_Notice_Dispatch_Slice_3.md
```
