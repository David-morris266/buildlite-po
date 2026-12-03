# BuildLite database migrations

### 073_payment_notice_dispatch.sql (Slice 3; hosted migration pending)

Additive company notice policies, contractual-recipient evidence, dispatch jobs/events and a leased automated issue bridge to the existing notice lifecycle. No backfill or financial/Accounts changes. Existing 072 preparation/manual-recovery guards remain for competing manual notices. Review corrections add fenced manual recovery after definitive issue failure, recipient-authority/envelope revisions, explicit rejection-versus-uncertainty evidence, and the tenant/job/time dispatch-events index. Original instructions and issued binaries remain immutable. Apply through the existing per-file transactional migration runner only after review/authority, under Technical Operations Manual section 8. No hosted application or activation authorised. All preparation/dispatch flags remain disabled. See [Slice 3 operations](../../docs/operations/Payment_Notice_Dispatch_Slice_3.md).

> Hosted releases follow the single [Technical Operations Manual section 8](../../docs/operations/BUILDLITE_TECHNICAL_OPERATIONS_MANUAL.md#8-build-test-deployment-and-rollback) procedure. Routine additive migrations use current backup/recovery availability; fresh isolated restores are for high-risk changes and periodic drills. Use the existing transactional runner once per database, never hosted seeding. Historical commands below are not deployment authority.

Phase 0 introduces versioned SQL migrations. **Do not edit a migration file after it has been applied to production.**

## Order

| File | Purpose |
|------|---------|
| `067_site_start_period_foundation.sql` | Immutable Land Purchase Appraisal, explicit Site Start period identity, v2 Approved Site Start Budget milestone, and stable Approved-Site-Start budget source for P01 cutover. Existing periods and v1 milestones remain unchanged. |
| `065_first_platform_operator_bootstrap.sql` | Append-only audit for an explicitly allowlisted, verified Clerk platform operator establishing a membership-less BuildLite identity. Creates no tenant or tenant authority. |
| `057_change_exposure_identity.sql` | Optional explicit CE identity on a VA item plus append-only authenticated identity audit. Existing rows remain NULL; no inference or backfill. |
| `058_site_start_budget_milestone.sql` | Explicit immutable Site Start Budget milestone referencing the Opening Budget event, with authenticated provenance and no inferred/backfilled milestone. |
| `001_baseline.sql` | Phase 0 additive baseline (frozen) |
| `002_tenant_keys.sql` | Tenant-scoped unique indexes + `jobs.client_id` — **run only after collision checks** (frozen) |
| `003_reconcile_production.sql` | BL-006: align schema with Render production (additive only) |
| `004_developments.sql` | BL-027A: developments (Doc 67) |
| `005_packages.sql` | BL-027B: packages + package_purchase_orders (Doc 67) |
| `006_commercial_events.sql` | BL-028A: commercial_events + commercial_event_audit (Doc 67) |
| `007_package_order_matrices.sql` | BL-029: package_order_matrices schema/API; client server-authority cutover in BL-029D |
| `008_package_payment_certificates.sql` | BL-030A: V1 package_payment_certificates + audit (does not alter legacy payment_certificates); client server-authority cutover in BL-030C |
| `009_cvr_and_purchase_ledger.sql` | BL-031A: CVR periods + QS cost-code inputs + purchase ledger batches/transactions (server foundation only; no snapshots) |
| `010_cvr_period_snapshots.sql` | BL-031E.1: `cvr_period_snapshots` + `cvr_period_snapshot_rows` (additive; no backfill). BL-031E.3 persists snapshots atomically on Approve & Lock. BL-031E Test Site 1 UAT passed. |
| `011_development_revenue_settings.sql` | BL-032A: `development_revenue_settings` (additive). COMPLETE. Default recognition policy `completion`. Applied on local `buildlite_clone`. Test Site 1 authority-on UAT **PASSED**. |
| `012_cvr_period_snapshot_revenue.sql` | BL-032D: whole-CVR Revenue snapshot columns + `cvr_period_snapshot_plots` (additive; no default £0; no v1 backfill). COMPLETE. Applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 P03 lock/freeze UAT **PASSED**. |
| `013_cost_code_classifications.sql` | BL-033B: tenant-level `cost_code_classifications` (additive; no backfill). COMPLETE. Unmapped = UNCLASSIFIED + STANDARD_CVR (no row). Applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 classification UAT **PASSED** (`5231` → PRELIMS + STANDARD_CVR; CVR money unchanged). |
| `014_development_programme.sql` | BL-033C: typed `development_programme` (additive; no payload backfill). COMPLETE. Applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 programme UAT **PASSED**. Does not alter CVR periods, snapshots, or `013`. **BL-033C.1 COMPLETE** (no new migration): Create Next reporting-month picker; Test Site 1 P04 Draft `reporting_month` **2026-08**. |
| `015_development_prelims_items.sql` | BL-033D.1: `development_prelims_items` TIME / LUMP_SUM proposal lines (additive; no calculated-money columns). COMPLETE. Applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 Prelims UAT **PASSED**. Does not alter CVR, snapshots, programme, or classification. |
| `016_client_prelims_templates.sql` | BL-033D.x.1: tenant-owned company Prelims templates + lines (additive). COMPLETE. Applied on `buildlite_test` and local `buildlite_clone`. Company-template UAT **PASSED**. **BL-033D.x.2 COMPLETE** (no 018): tailoring + canonical cost-code mapping against the shared server master. Mapping UAT **PASSED** (26 lines / 2 mapped to `5231`). Does not alter CVR, snapshots, programme, classification, Cost Code Master hierarchy, or `development_prelims_items`. BuildLite Standard is a product-owned application definition, not tenant rows. Multiple template lines may map to the same customer cost code (no unique on `cost_code_key`). |
| `017_cost_codes_tenant_master.sql` | BL-033D.x.2A.3 COMPLETE: additive Admin-master columns on existing `cost_codes`. Unique `(client_id, lower(btrim(code)))`. Applied on `buildlite_test` by tests and on local `buildlite_clone` by the controlled cutover. Test Site 1: 98 rows / 98 active / 0 collisions. Flag-ON Admin UAT **PASSED**. Repo default remains OFF. |
| `046_tenant_commercial_structure.sql` | GP-5E.1A: tenant-owned Commercial Head / Family / Reporting Group catalogue, stable Cost Code references, exact structural adoption, immutable audit and `commercial_structure.manage`. No template auto-adoption or CVR lifecycle change. |
| `054_cost_code_classification_authority.sql` | GP8-012A: dedicated Cost Code semantic-classification authority for Commercial Director/Admin and authenticated classification provenance. No classification backfill. |
| `018_development_prelims_item_provenance.sql` | BL-033D.x.3 COMPLETE: nullable template provenance on `development_prelims_items` + partial unique `(development_id, source_template_id, source_template_key)`. No unique on `cost_code_key`. Applied on `buildlite_test` and local `buildlite_clone`. Test Site 1 setup UAT **PASSED**. Existing D.1 manual rows stay NULL; fourth template-instantiated row has provenance. |
| `022_cvr_snapshot_expected_liability.sql` | BL-038E: nullable snapshot-header/row CE Expected Liability plus nullable row provenance. New locks use schema v3; pre-v3 snapshots remain NULL/unavailable rather than receiving fake £0. Applied by automated tests to `buildlite_test`; not applied to `buildlite_clone` pending controlled human UAT. |

| `023_variation_orders.sql` | Variation Order foundation: tenant/package-scoped headers and atomic numbering, signed multi-code lines, explicit Commercial Event provenance/allocation links, corrective relationships, and audit. Additive only; no backfill and no monetary-engine integration. |
| `024_variation_order_normal_source.sql` | One-CE-to-one-normal-VO concurrency guard for the initial user workflow. Nullable normal-source CE identity; corrective/future allocated links remain supported separately. No monetary integration or backfill. |
| `025_variation_order_line_ce_allocations.sql` | Explicit CE-to-VO-line signed allocation provenance. Multi-line Issue requires complete reconciled allocations; unambiguous single-line VO allocation remains compatible. Additive only; no backfill. |
| `026_subcontract_payment_applications.sql` | Revisioned subcontract payment applications linked to Draft certificates; immutable submitted/locked comparison snapshots. |
| `027_subcontract_terms_foundation.sql` | Tenant-owned versioned subcontract terms, defaults, PO overrides, immutable approval-time bindings and append-only audit. Additive only; no backfill. |
| `028_payment_certificate_deadline_snapshots.sql` | Certificate contractual valuation date and immutable submitted/locked payment timetable snapshots. Additive only; no backfill. |
| `029_payment_notice_authority.sql` | Payment Notice / Pay Less identities, immutable Prepared/Issued snapshots, audit and versioned intended-payment decisions. Additive only; no backfill. |
| `032_payment_certificate_source_authority.sql` | Payment-discovered certificate facts, immutable lock-time source-authority provenance and additive CE/VO regularisation links. Additive only; no historic backfill. |
| `033_package_variation_account.sql` | Package-scoped Variation Account identity, immutable QS Forecast/contractor histories, lifecycle audit, RBAC and Migration 032 compatibility bridge. Additive only; no backfill or financial integration. |
| `034_application_variation_lines.sql` | Immutable application-revision variation evidence, deterministic VA reconciliation and authenticated audit. Additive only; no historic backfill or certificate financial integration. |
| `035_variation_account_certificate_assessments.sql` | QS certificate assessments against canonical Variation Account items, immutable lock provenance and append-only audit. Additive only; no historic backfill. |
| `036_variation_account_authority_allocations.sql` | Explicit, signed CE/Issued-VO-line allocations and substitutions against canonical VA items. Additive and append-only; no backfill or CVR/Current Contract integration. |
| `037_variation_account_substitution_corrections.sql` | Multiple immutable substitution facts per authority pair with exact cumulative predecessor/successor guards. Additive only; no backfill or history rewrite. |

## Hosted migration execution

Follow Technical Operations Manual section 8, linked above. Identify the target and expected pending files, confirm category-appropriate backup/recovery availability, and run `npm run migrate` from the approved release under `server/`. Only one runner may operate against a database. Never seed an existing hosted database. Old phase-0 staging and verification instructions are historical, not additional release gates.

## Tracking and recovery

Applied files are recorded transactionally in `schema_migrations`. No automatic down migrations exist. On failure inspect which transactions committed, then assess fix forward or controlled recovery under manual section 8.6.

# 026 — Subcontract payment applications

`026_subcontract_payment_applications.sql` adds tenant/package-scoped subcontractor application source facts and immutable revision/audit provenance. It does not backfill certificates, alter certificate money, calculate notices, or create payment terms.
### 029_payment_notice_authority.sql

Additive Payment Notice / Pay Less authority foundation: stable notice identities, immutable Prepared/Issued snapshots, append-only lifecycle audit, and versioned intended-payment decisions. No backfill and no automatic notice creation or Issue.
### 030 — Commercial documents

`030_commercial_documents.sql` adds the generic tenant-scoped document envelope, frozen render/recipient payloads, PostgreSQL `BYTEA` PDF storage, SHA-256 evidence, generation/issue audit and database immutability protection. It performs no backfill and creates no document rows.

### 031 — Authenticated identity and RBAC

`031_rbac_identity_foundation.sql` adds provider-linked BuildLite users, tenant memberships, roles and an explicit permission catalogue. It seeds role/permission definitions only: no users, memberships, historic actors or commercial facts are backfilled.
### 032_payment_certificate_source_authority.sql

Adds first-class payment-discovered certificate facts, immutable lock provenance,
and additive CE/VO regularisation links. It does not backfill or reinterpret
historic locked certificates; those remain source-authority `not_captured`.
### 033 — Package Variation Account foundation

Additive VA-0 schema for package-scoped Variation Account identities, immutable QS Forecast and contractor-position histories, explicit lifecycle audit, authenticated RBAC permissions, stable per-package references, and a non-backfilled compatibility bridge to Migration 032 payment-discovered facts. It does not alter certificate, CE, VO, CVR, notice, release or document financial behaviour.

### 034 — Application variation-line reconciliation

Adds signed subcontract-application variation evidence with explicit claim arithmetic, manual matching/new-variation reconciliation, authenticated provenance and append-only audit. Existing applications receive no invented lines.

### 035 — Variation Account certificate assessments

Adds signed QS certificate-assessment facts keyed to the canonical package Variation Account identity. Contractor claim, QS Forecast and certificate assessment remain separate; Migration 032 payment-discovered facts remain legacy compatibility evidence and are not backfilled or rewritten.

### 036 — Variation Account authority allocations

Adds immutable, explicit allocations of Approved CE and Issued VO-line authority to canonical VA items, plus explicit overlap substitution and append-only audit. It does not infer links, backfill history, create Payment Authority, or change Current Contract/CVR calculations.
### 038_payment_authority.sql

VA-4A / PAR-1 adds immutable Payment Approval Runs, certificate decisions, locked-VA-assessment decision lines, explicit CE/VO support usage, real Payment Authority VA allocation provenance, append-only correction facts, and separated RBAC permissions. It performs no backfill and does not implement Payment Release or CVR integration.

### 039_payment_authority_snapshot_hash_scheme.sql

Adds an explicit canonical JSON SHA-256 scheme to new Payment Authority decisions. Existing decisions remain unversioned legacy evidence and are not relabelled or re-hashed.

### 040_payment_release.sql

VA-4B adds immutable completed Payment Release batches/items and append-only audit for full release of authorised cash to Accounts. It adds the Finance role with `payment_release.execute`, creates no historic releases, and does not mean paid/exported or change certificate, VA, CE, VO, Current Contract or CVR authority.

### 041_cvr_variation_exposure_snapshots.sql

VA-5B adds immutable, canonical-hashed CVR submission-time Variation Account exposure attempts and links a Locked CVR snapshot to the exact reviewed submission. It performs no backfill; pre-VA CVRs remain legacy/not captured.

### 042_cvr_variation_exposure_acknowledgements.sql

VA-5C adds immutable, authenticated acknowledgements for calculable same-direction VA floor exceptions, bound to one exact submitted CVR exposure attempt. Hard blockers remain unacknowledgeable and no historic acknowledgement is fabricated.
### 043_certificate_variation_simplification.sql

Adds the explicit assessed/pending QS Forecast state used by internally reconciled certificate variations, and narrowly permits append-only Draft evidence to be removed only while its owning certificate is Draft and has never been submitted.

### 044_development_budget_authority.sql

Adds the immutable Development Budget Authority event journal, exact signed cost-code lines, authenticated posting permission, tenant/development boundaries, canonical source evidence and zero-backfill read-model foundation. Existing CVR budget data is not read, copied or changed.

### 047_cvr_commercial_hierarchy_evidence.sql

Adds immutable CVR submission-time Commercial Structure evidence and an optional Locked snapshot link. It is additive and does not backfill historic CVRs.

### 048_cost_code_onboarding_review.sql

Adds bounded append-only Cost Code import evidence, explicit hierarchy review disposition/provenance and immutable review audit. Existing hierarchy and CVR facts are not inferred or backfilled.

### 049_summary_revenue_mode.sql

Adds development-scoped Summary Revenue mode and owner-defined lines, authenticated settings provenance and a mode-aware CVR snapshot constraint. Existing settings remain Sales Register and historic snapshots are not backfilled.

### 050_selling_costs_company_templates.sql

Adds tenant-owned Selling Costs template/configuration headers, future-capable Detailed line definitions, stable Simple Cost Code mapping and Development override provenance. It creates no template rows, mappings or CVR facts and does not backfill the legacy 5400 recommendation.

### 051_commercial_template_authority.sql

Adds the dedicated `commercial_templates.manage` permission and grants it only to Commercial Director and Admin by default. It changes no template, Cost Code, development or CVR data.

### 052_detailed_selling_costs_development_setup.sql

Adds durable, tenant/development-scoped Detailed Selling Costs line assumptions and authenticated override provenance. It creates no assumptions, mappings, proposal values or CVR facts and enables no Detailed adoption.

### 053_selling_costs_quantity_sources.sql

Adds controlled Detailed Selling Costs quantity-source and unit fields to company and Development assumptions. It does not backfill Plot Master classifications, calculate quantities, or change CVR evidence.

### 055_commercial_head_buildlite_category.sql

Adds an optional controlled BuildLite category to tenant Commercial Heads and a dedicated category-assignment permission for Commercial Director and Admin. Existing tenant Heads are not inferred or backfilled; Cost Codes, CVRs and historic hierarchy evidence are unchanged.

### 056_plot_master_tenure_review.sql

Adds dedicated Plot Master authority for Admin, Commercial Director, Commercial Manager and QS, plus append-only authenticated audit for explicit plot-level controlled-tenure review. Existing Plot Master source tenure and controlled classifications are not inferred or backfilled.
`059_secure_tenant_provisioning.sql` adds tenant-scoped Company settings, immutable assisted-provisioning evidence, and narrow Company-settings/Development-creation permissions. Platform provisioning authority remains separate from tenant RBAC.

`060_commercial_director_structure_authority.sql` grants Commercial Directors the existing tenant Commercial Structure and Cost Code onboarding authority without granting platform or user administration.

`061_ledger_cost_code_resolution.sql` separates immutable accounting-source Cost Code evidence from resolved Company Cost Code authority, backfills only safe historic matches, adds append-only resolution audit evidence, and introduces `ledger.manage`.

`063_tenant_membership_administration.sql` retains one primary operational role per tenant membership and adds the bounded Company Administration and Finance Operations capability catalogue, expiring tenant invitations, optimistic membership versioning, immutable membership-authority audit, orphan-safe Admin compatibility, and capability-aware Accounts release authority. It does not infer Company Administration for Commercial Directors or alter commercial facts.

`064_membership_invitation_cancellation_audit.sql` extends only the immutable membership-authority audit operation allowlist with `invitation_cancelled`. It rewrites no audit, invitation, membership, capability or commercial row.

`065_first_platform_operator_bootstrap.sql` records the first configured platform operator identity through an append-only bootstrap audit without granting tenant authority.

`066_tenant_branding_assets.sql` adds immutable tenant-owned company-logo assets, an optimistic current-branding reference and append-only authenticated branding audit. It performs no legacy URL/path import, no customer-logo backfill and no commercial-document rewrite. PostgreSQL stores the pilot binary behind a storage-provider boundary that can later point the same asset UUID at object storage.

### 072_payment_notice_preparation.sql

Adds immutable approval-linked notice instructions, leased preparation jobs, integrity links and manual-recovery guards/audit. It performs no historical backfill, notice issue, service, email or Accounts payment writes. Pending/running/completed preparation blocks competing manual creation unless the approval is reversed. Definitively failed jobs permit the existing authorised manual notice route. Recovery fences running jobs and permanently blocks further automation for that certificate once manual notice history exists; original instructions and evidence remain unchanged.

The existing `npm run migrate` process (`server/scripts/migrate.js`) executes each SQL file and its `schema_migrations` entry inside one `BEGIN`/`COMMIT`, with rollback on failure. Migration 072 uses that transaction boundary; do not execute selected statements independently. API `db.init()` is not the migration runner. Hosted execution requires separate approval and target-database verification; no hosted execution is implied by this entry.

**Release restriction:** `BUILDLITE_NOTICE_PREPARATION_ENABLED` must remain false/unset in every hosted environment until an authorised issue route exists and activation is explicitly approved. Deploying this schema/code does not authorise activation.

### 074_payment_authority_credit_retirement.sql

Phase 2A.2: adds the distinct append-only `credit_retirement` allocation kind and
`credit_retired` authority audit action to the existing structures. Original PA,
current Locked credit, tenant/package/VA, sign, remaining unsubstituted authority,
cumulative credit and retry boundaries are validated; retirement entries cannot
be substituted as reusable authority. No table, financial backfill, cash reversal,
certificate cancellation, formal VO change or notice side effect is introduced.

Following the targeted review, retirement is bound directly to the immutable
Locked assessment through the additive `credit_assessment_id` FK. It is written
inside the shared certificate-lock transaction, independently of cash Payment
Authority, including lock-only and supported zero-net certificates. The original
PA retains its decision-line reference; retirement has no credit-certificate cash
decision-line FK. The unique replay key is tenant + credit assessment + original
allocation. Subsequent cash approval reads this evidence and does not retire it
again. Offsetting unsupported positive variations cannot acquire authority from a
zero net cash amount; the affected lock is held for formal authority or a future
explicitly agreed commercial-only decision workflow.

Before deployment, use `server/scripts/phase2a2_predeployment_readonly.sql` with
the existing psql client and an authorised tenant UUID to review historical
credits (including those without PA decisions) and Submitted CVRs on an older
variation calculation version. The diagnostic is SELECT-only in a read-only
transaction and works before migration 074. No automatic historical retirement,
rejection, resubmission or unlocking is authorised. Affected nonempty Submitted
CVRs must use the governed return/reassessment/resubmission route before the
matching release, with product-owner approval for any hosted action.

Use the existing transactional migration runner under Technical Operations Manual
section 8 Category B, after independent migration review and explicit hosted
release approval. Migration must precede the matching API. This local slice does
not authorise hosted execution, deployment or notice activation. Old API/schema
compatibility holds before any retirement rows are written; after new retirement
evidence exists, application rollback requires commercial review rather than
assuming old code understands the new authority kind. No historical evidence is
to be deleted to make rollback possible.

### 075 — Cumulative variation assessment evidence

`075_cumulative_variation_assessment.sql` distinguishes an assessed signed draw,
explicit rejection and no current draw. Existing nonzero assessments retain their
intent; immutable certificate snapshots are not rewritten. Locked zero/rejection
rows must carry consistent previous and cumulative frozen certification evidence.

The existing application-variation audit gains a tenant-unique workflow request
UUID. This is the durable receipt for the entire transactional row operation,
including initial VA creation and claim-only saves; it is not financial authority.
Unassessed claims remain separate from explicit zero assessment decisions, and
withdrawal retains the existing append-only assessment history.

Use the existing transactional runner and Operations Manual section 8 Category B
only after independent review and explicit hosted release approval. Local rehearsal
includes repeat SQL application and historical-row preservation. No hosted migration
or release is authorised by Phase 2B implementation. New zero decisions require the
matching application; do not roll back to code that treats every assessment as a
nonzero draw without reviewing affected evidence. Submitted CVRs frozen under the
older variation exposure calculation require governed reassessment before release;
pending final forecasts remain a close blocker despite an evidenced minimum.

### 076 — Contractual package identity (PO-001 Slice 3, dormant)

`076_contract_package_identity.sql` adds contractual package identity keyed by the
governing subcontract order (`<development>::<supplier>::po:<governing PO>`).

Existing packages:

- They default to `identity_basis = 'legacy_cost_code'` and keep their keys,
  membership and behaviour.
- Nothing is backfilled or converted.
- A legacy package can never become a contract package.

New tables:

- `package_contract_activation_events`: append-only, per tenant; no row means off.
- `purchase_order_package_intents`: the package mode recorded at submission;
  permanent once the order is approved.
- `package_contract_memberships`: exclusive per client and PO, with one governing
  member per package. Immutable, except a reasoned active → cancelled transition.
- `package_order_lines`: frozen order lines, immutable, each classified once at
  approval as `financial` (canonical code required) or `descriptive` (an unpriced
  note with no code or value, kept as evidence and excluded from attribution).

Contract records are inserted only inside the PO approval transaction, which sets a
transaction-local marker.

A guard trigger on `package_purchase_orders` skips (does not fail) a legacy
regrouping insert of a contract order into another package, and it blocks deleting
a contract mirror row.

Category B (routine additive). This was verified locally:

- fresh application to a pre-076 schema;
- repeat application;
- legacy backfill without rewriting existing rows.

Locks are brief: metadata-only column defaults, a short validation scan of
`packages`, and trigger and FK creation in the runner's single transaction.

Release order:

- Run migration 076 before the matching API.
- Activation stays off; there is no activation route until PO-001 Slice 7.
- Old API/schema compatibility holds while no contract record exists.
- After contract records exist, roll back only to a compatible post-076 version. The
  release note for the release that carries 076 must say so.

No hosted migration or release is authorised by the Slice 3 implementation. See PO-001
design addendum §14.2.

### 077 — Matrix valuation reconciliation and rounding version (PO-001 Slice 4)

`077_matrix_valuation_reconciliation.sql` is additive. Mixed valuation methods (measured items, stable stage ids) live inside the existing `package_order_matrices` payload; there is no new valuation engine or ledger.

`package_matrix_variance_acceptances` records the QS's deliberate acceptance of a per-cost-code variance between the matrix and the frozen approved order lines.

- It is append-only and protected by a trigger.
- Each row is bound to:
  - the matrix id and version;
  - the sha256 fingerprint of the order lines;
  - the code;
  - the exact variance;
  - the actor, reason and time.
- A trigger requires the current matrix version of a contractual package in the same tenant.
- It changes no commitment, budget, forecast or authority.
- Ordered certification per code stays within that code's formal order-line scope.

`package_payment_certificates.valuation_rounding_version` (`TEXT NOT NULL DEFAULT 'cell_movement_v1'`, CHECK `IN ('cell_movement_v1', 'cumulative_entitlement_v1')`):

- Existing rows take `cell_movement_v1`, which is how they were valued.
- New drafts and locks record `cumulative_entitlement_v1`: the movement is the rounded cumulative entitlement less the actual frozen value previously certified for the same identity.
- No historical certificate is recalculated. See PO-001 design addendum §15.3.

Category B (routine additive).

Locks are brief:

- `CREATE TABLE` locks only the new table, plus SHARE ROW EXCLUSIVE locks on the referenced tables for the foreign keys.
- The constant-default `ADD COLUMN` is metadata-only.
- The CHECK is added `NOT VALID`, then validated under SHARE UPDATE EXCLUSIVE.

Release order:

- Run migration 077 before selecting the matching API commit. That API writes the column when certificates are created and locked.
- The previous API ignores the new column and table, so rolling back to the pre-077 application stays schema-compatible.
- Mixed valuation is dormant until contractual packages are activated (PO-001 Slice 7).

No hosted migration or release is authorised by the Slice 4 implementation.

### 078 — Variation grouping and governed Variation Account / payment-discovered attribution (PO-001 Slice 6)

`078_variation_grouping.sql` is additive. No existing row is converted, re-attributed or rewritten. See PO-001 design addendum §17.

- `package_variation_groups` (+ `package_variation_group_sequences`): a permanent group reference (`CV-0001`), contractor reference and description. It carries no money, forecast, commitment or authority. A trigger allows groups only on a contractual (`identity_basis = 'contract'`) package of the same tenant and development, keeps identity permanent and forbids deletion.
- `package_variation_account_items` gains `variation_group_id`, `variation_group_line` and `cost_code_id` (all nullable; existing rows stay NULL and keep legacy package-code attribution). Allocation lines are ordinary Variation Account items with their own forecast, claims, assessments, authority, formalisation and retirement.
  - CHECK `chk_pvai_group_line` (added `NOT VALID`, then validated): a grouped line carries a line number and a canonical code.
  - Partial unique index on (`variation_group_id`, `variation_group_line`).
  - `protect_variation_account_identity()` is **replaced**. Every 033/043 protection is retained unchanged. The three new columns may each be set once (NULL → value) and are never changed or cleared. A grouped item is never disposable.
  - `guard_variation_account_allocation_identity()`: the code must be a Cost Code Master record of the same tenant; the group must be of the same tenant, development and package.
- Append-only claim evidence: `package_variation_group_claims`, `package_variation_group_claim_allocation_sets` (basis `contractor_breakdown`, `qs_allocation`, `pro_rata_accepted` or `pro_rata_amended`, with frozen provenance) and `package_variation_group_claim_allocations`. Deferred constraint triggers prove at commit that every allocation set has lines, reconciles exactly to its claim, and allocates only to lines of the same group.
- `package_variation_group_requests`: durable request identity (client, request id) with a sha256 payload digest and the original result, for uncertain-response replay. Append-only.
- `package_payment_discovered_items.cost_code_id` (nullable): governed canonical attribution, fixed at creation. `protect_payment_discovered_locked_fact()` is **replaced** with every 032/043 protection retained and `cost_code_id` added to the immutable fields. A tenant guard trigger runs on insert.

Category B (routine additive), confirmed by review of constraints, triggers and data effects:

- No backfill, conversion or destructive change. Existing rows satisfy every new constraint (all new columns NULL).
- The two replaced functions keep every prior check. Their only behavioural additions apply to the new columns, which the pre-078 application never writes, so rolling back to the pre-078 API stays schema-compatible.

Locks are brief:

- `CREATE TABLE` locks only the new tables, plus SHARE ROW EXCLUSIVE locks on referenced tables for the foreign keys.
- `ADD COLUMN` without a default is metadata-only.
- The CHECK is validated under SHARE UPDATE EXCLUSIVE; the partial unique index is built over all-NULL rows.
- Replacing functions and triggers takes brief locks on the owning tables.

Release order:

- Run migration 078 before selecting the matching API commit.
- Grouping is dormant until contractual packages are activated (PO-001 Slice 7).

No hosted migration or release is authorised by the Slice 6 implementation.
