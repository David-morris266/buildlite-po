# Multi-cost-code subcontract package discovery - 1 December 2026

Design discovery only. No wider architecture is implemented. Master workbook unchanged. The owner establishes this as a core commercial launch requirement: one contractual relationship, one package, one Variation Account and one cumulative monthly certificate, with source allocation flowing once into CVR.

## Existing requirement and earlier decisions

- **PO-001**, Master Register v1.0, Master Register / Roadmap / Needs UAT: **P1, Partially Complete, Needs UAT Yes**. Exact scope: "Allocate one PO across several cost codes with correct audit and CVR linkage". Reconciliation explicitly says PO lines carry codes but package/certificate/CVR semantics for a truly split PO are not established. Roadmap dependency: "Package/certificate allocation semantics" and "One Package vs multiple authorities". This is the existing requirement; do not create another ID.
- Historical workbooks **v0.6 and v0.9** already contain PO-001 with the same allocation scope, **Partially Implemented**, Needs UAT Yes, and the same unresolved package/certificate/CVR reconciliation note. This was not first identified in the current UAT.
- Related existing **CERT-002**, **VA-001**, **CE-002**, **CVR-005** cover assessment, variation authority and forecast integration. **MAT-003** remains the separate historical previous-certification investigation, not permission to recode history; its recorded related items include MAT-002 and CERT-002.
- 19 October competitive handover, P1-03 "Faster everyday procurement", already lists multi-cost-code orders, reusable packages/matrices and amendments without re-entry. This is earlier deferred product scope, not an accepted end-to-end implementation.
- Original package materialisation history includes **f57e4ef** (BL-027B.3 atomic materialisation), then **e05354f** and **e75141a** hardening authority/identity. These commits are not evidence that a multi-code contractual package was completed. The later 17 November register explicitly retains the unresolved scope.

## Supported boundary, from repository evidence

| Area | Evidence and actual boundary |
| --- | --- |
| Original PO lines | Lines can store distinct cost codes; PO PDF retains line-level presentation. This does not establish end-to-end allocation of the entire subcontract through certification and CVR. |
| Package identity | Migration 005 requires one packages.cost_code. packagePoExtract.getPoCostCode selects costRef.costCode or the first item code; packageMaterialisation uses that code in the development/supplier/cost-code grouping key. Client subcontractOrders mirrors this assumption. Multiple original PO line codes are not a governed package allocation vector. |
| Order Matrix | orderMatrixValidation accepts stage labels and plot-value arrays. It does not establish durable per-stage cost-code authority for one multi-code package. A displayed stage name is not a cost-code allocation. |
| Certificates | Package certificate financial/snapshot infrastructure supports one package's ordered, direct commercial and VA assessments, previous/current/cumulative values. It does not provide a complete original-order/matrix-stage allocation across development codes under one contractual identity. |
| CE / VA | CE normally inherits package attribution; VA creation stores the package code and CE-to-VA checks it. cvrVariationExposure explicitly flags a different VA/package code as ambiguous. Allocation/substitution cannot safely be treated as permission to move a liability between codes. |
| VO lines | Canonical active Company Cost Code identities and multi-line signed values exist (variationOrderRepository, variationOrderFoundation tests). Existing line-level support is preserved; it is not proof of development applicability or complete package/matrix/certification/CVR parity. New alternative-code creation is withheld in the compact direct workflow for this release. |
| CVR | cvrCloseSources, client cvrEngine and package commercial source grouping consume code-attributed facts. They cannot recover a missing original-contract or matrix-stage split merely from a first-line package code. Existing EFC, Uncommitted and accounting CTC methodology must remain unchanged. |
| Development onboarding | Existing cvrMembershipService and cvrForecastOnboardingService development membership/onboarding controls should be reused in the future design. Active Company Cost Code membership alone is insufficient. A zero budget is not a reason to forbid genuine expenditure. No new positive-budget gate is introduced here. |

## Minimum safe development scope (separate approved design required)

1. Establish explicit contractual package identity and PO membership, independent of cost-code grouping. Do not simply merge every order from one supplier/development: separate contracts may exist.
2. Define durable source allocations for original PO lines and matrix stages, with defaults carried through variations and signed certification once; retain actor, reason, version and provenance where allocations change.
3. Integrate direct CE/VO lines, VA forecasts, Additional/Replaces semantics, support usage, exceptional PA, substitution and credit retirement with that same attribution. Validate canonical tenant and governed development availability without requiring a positive budget.
4. Carry allocations into server-authoritative certificate totals, previous certification, immutable lock/document evidence and CVR facts, preserving existing calculation methodologies and sum reconciliation in pence.
5. Run complete-engine cases for one original order across roads/sewers/foundations/drainage/external works; mixed matrix and variations; positive, zero-budget and signed corrections; partial prior certification; formalisation; credit; CVR close and frozen PDF parity. Per-line DTO tests alone are insufficient.

An additive data-model/migration design is likely needed for source/stage allocation and transition; this report does not approve or create one. Historical package UUIDs, order keys, certificate evidence, issued documents and locked CVRs must remain readable and unchanged. Legacy single-code packages should continue unchanged. Any merge or reallocation of in-flight packages requires explicit governed mapping and reconciliation; ambiguous historical splits must not be guessed or backfilled automatically.

**Conclusion:** supported single-code package workflows and individual multi-code line capabilities exist. End-to-end multi-code contractual packages remain incomplete under **PO-001**. Treat as a launch requirement requiring a separate bounded design, rather than closing it from this correction batch.
