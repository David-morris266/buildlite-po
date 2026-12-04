'use strict';

// PO-001 Slice 7B (TEST-002 S25; design addendum §9 final decision 2, §10 B2): capability-aware
// rollback compatibility through migration 079.
//
// An older application is not safe merely because it can connect to the migrated database. The
// deployed baseline 068a935 (Slices 0–2, migration frontier 075) reports "ready" on a 079 schema,
// because its readiness check only requires the migrations it knows. What decides compatibility is
// the commercial evidence actually persisted. This module inventories that evidence, read-only,
// and states which rollback targets can still interpret it.
//
// Release targets:
//   - 068a935: the deployed baseline. It reads none of the PO-001 capabilities. It is a supported
//     application rollback target ONLY while no capability below is in use.
//   - The PO-001 Slice 7 release (076–079 with the Slice 7A/7B application): reads every capability.
//   - Intermediate Slice 3–7A commits were never deployed, lack client contractual parity, and are
//     not supported rollback targets.
//
// Activation (Codex P2 correction). Persisted capabilities are not the only evidence: a tenant whose
// contractual package activation is currently enabled can create contractual identities, intents
// and governed records at any moment, and the baseline reads none of that governance. The
// append-only activation history (package_contract_activation_events, 076) is therefore inventoried
// for every tenant, distinguishing the current state (latest event) from history:
//   - any tenant currently enabled: rollback to the baseline is refused;
//   - never activated, no capability: application rollback before capability use;
//   - previously activated, now suspended for every tenant, no capability: application rollback
//     after suspension, with an explicit operational position (history retained and ignored by the
//     baseline; activation stays suspended after any later roll-forward until separately approved);
//   - suspension alone never clears persisted capabilities or pending contractual intent.
// The assessment fails closed: if the schema markers are inconsistent or any evidence cannot be
// read, the baseline is refused with the specific reason. A tenant-scoped report is review evidence
// only; a deployment rollback decision is database-wide (all tenants).
//
// It never writes (no suspension, no erasing history). The recovery modes it reports are defined
// in the Slice 7C release plan.

const BASELINE = Object.freeze({ ref: '068a9354053d89ddb9a24b29c93cd2245db5f02d', short: '068a935', frontier: '075' });

// Each capability: the migration that introduced its storage, what it is, why the baseline cannot
// interpret it, and a tenant-scopable count of persisted rows that use it.
const CAPABILITIES = Object.freeze([
  { key: 'contract_packages', migration: '076', label: 'Contractual package identities',
    hazard: 'The baseline treats contractual packages as cost-code packages: its client and CVR group by legacy key and would present a multi-code account on its display code.',
    sql: "SELECT COUNT(*)::int n FROM packages WHERE identity_basis = 'contract' AND ($1::uuid IS NULL OR client_id = $1)" },
  { key: 'joined_memberships', migration: '076', label: 'Deliberately joined orders',
    hazard: 'The baseline has no joined-membership concept; a joined order would be regrouped by its own cost code.',
    sql: "SELECT COUNT(*)::int n FROM package_contract_memberships WHERE role = 'joined' AND ($1::uuid IS NULL OR client_id = $1)" },
  { key: 'frozen_order_lines', migration: '076', label: 'Frozen order-line attribution',
    hazard: 'The baseline attributes every fact to the package code and ignores frozen per-line codes.',
    sql: 'SELECT COUNT(*)::int n FROM package_order_lines WHERE ($1::uuid IS NULL OR client_id = $1)' },
  { key: 'pending_contract_intents', migration: '076', label: 'Orders awaiting approval as contractual accounts',
    hazard: 'The baseline ignores submission intent and would approve a contract-intent order through legacy materialisation: the silent fallback the design forbids.',
    sql: `SELECT COUNT(*)::int n FROM purchase_order_package_intents i
           WHERE i.intended_mode = 'contract' AND ($1::uuid IS NULL OR i.client_id = $1)
             AND NOT EXISTS (SELECT 1 FROM package_contract_memberships m WHERE m.client_id = i.client_id AND m.po_number = i.po_number)` },
  { key: 'mixed_valuation_matrices', migration: '077', label: 'Mixed valuation matrices (measured items)',
    hazard: 'The baseline cannot value measured quantity or percentage items and would reject or misread the matrix.',
    sql: "SELECT COUNT(*)::int n FROM package_order_matrices WHERE payload->>'valuationModel' = '2' AND ($1::uuid IS NULL OR client_id = $1)" },
  { key: 'cumulative_entitlement_certificates', migration: '077', label: 'Certificates valued by cumulative entitlement (calculation version)',
    hazard: 'The baseline values and verifies every certificate as cell_movement_v1; its PDF rounding bridge cannot verify drift-recovering movements frozen under cumulative_entitlement_v1.',
    sql: "SELECT COUNT(*)::int n FROM package_payment_certificates WHERE valuation_rounding_version = 'cumulative_entitlement_v1' AND ($1::uuid IS NULL OR client_id = $1)" },
  { key: 'variance_acceptances', migration: '077', label: 'Governed matrix variance acceptances',
    hazard: 'The baseline does not reconcile matrices by code, so accepted variances and their scope bounds would not be enforced.',
    sql: 'SELECT COUNT(*)::int n FROM package_matrix_variance_acceptances WHERE ($1::uuid IS NULL OR client_id = $1)' },
  { key: 'frozen_certificate_attribution', migration: 'none (Slice 5)', label: 'Frozen certificate cost-code attribution',
    hazard: 'The baseline ignores the frozen per-code gross and recovery schedules and would certify a multi-code certificate to the package code.',
    sql: "SELECT COUNT(*)::int n FROM package_payment_certificates WHERE payload->'valuationSnapshot' ? 'costCodeAttribution' AND ($1::uuid IS NULL OR client_id = $1)" },
  { key: 'variation_groups', migration: '078', label: 'Multi-code variation groups',
    hazard: 'The baseline has no group concept; allocation lines would appear as unrelated variations and group claims would be invisible.',
    sql: 'SELECT COUNT(*)::int n FROM package_variation_groups WHERE ($1::uuid IS NULL OR client_id = $1)' },
  { key: 'governed_allocation_lines', migration: '078', label: 'Governed Variation Account allocation lines and claim allocations',
    hazard: 'The baseline ignores item-level canonical codes and permanent claim allocations.',
    sql: `SELECT (SELECT COUNT(*) FROM package_variation_account_items WHERE (cost_code_id IS NOT NULL OR variation_group_id IS NOT NULL) AND ($1::uuid IS NULL OR client_id = $1))
                + (SELECT COUNT(*) FROM package_variation_group_claim_allocations WHERE ($1::uuid IS NULL OR client_id = $1))
                + (SELECT COUNT(*) FROM package_payment_discovered_items WHERE cost_code_id IS NOT NULL AND ($1::uuid IS NULL OR client_id = $1)) AS n` },
  { key: 'grouped_application_lines', migration: '079', label: 'Application variation lines resolved into a group',
    hazard: 'The baseline filters only on the Variation Account item, so a grouped line reappears as unmatched (the 079 trigger refuses re-reconciliation, so no duplicate liability, but the resolution is not shown).',
    sql: "SELECT COUNT(*)::int n FROM subcontract_payment_application_variation_lines WHERE reconciliation_state = 'grouped' AND ($1::uuid IS NULL OR client_id = $1)" },
]);

const SCHEMA_MARKERS = Object.freeze([
  { migration: '076', sql: "SELECT to_regclass('public.package_contract_memberships') IS NOT NULL ok" },
  { migration: '077', sql: "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'package_payment_certificates' AND column_name = 'valuation_rounding_version') ok" },
  { migration: '078', sql: "SELECT to_regclass('public.package_variation_groups') IS NOT NULL ok" },
  { migration: '079', sql: "SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'subcontract_payment_application_variation_lines' AND column_name = 'variation_group_claim_id') ok" },
]);

async function schemaFrontier(db) {
  const present = [];
  for (const marker of SCHEMA_MARKERS) {
    if ((await db.query(marker.sql)).rows[0]?.ok === true) present.push(marker.migration);
  }
  return present;
}

// Latest event per tenant is the current state; earlier events are history.
const ACTIVATION_SQL = `SELECT client_id::text AS client_id, COUNT(*)::int AS events, BOOL_OR(enabled) AS ever_enabled,
         (ARRAY_AGG(enabled ORDER BY id DESC))[1] AS currently_enabled, MAX(recorded_at) AS last_recorded_at
    FROM package_contract_activation_events WHERE ($1::uuid IS NULL OR client_id = $1) GROUP BY client_id ORDER BY client_id`;
const ACTIVATION_TABLE_SQL = "SELECT to_regclass('public.package_contract_activation_events') IS NOT NULL ok";

async function activationEvidence(db, clientId, migrations) {
  if (!migrations.includes('076')) return { available: true, applicable: false, tenants: [], currentlyEnabled: [], suspendedWithHistory: [] };
  if ((await db.query(ACTIVATION_TABLE_SQL)).rows[0]?.ok !== true) throw new Error('migration 076 is present but the activation history table is missing');
  const tenants = (await db.query(ACTIVATION_SQL, [clientId])).rows.map((row) => ({
    clientId: row.client_id, events: Number(row.events), everEnabled: row.ever_enabled === true,
    currentlyEnabled: row.currently_enabled === true, lastRecordedAt: row.last_recorded_at,
  }));
  if (tenants.some((tenant) => typeof tenant.currentlyEnabled !== 'boolean' || !(tenant.events > 0))) throw new Error('the activation history could not be interpreted');
  return {
    available: true, applicable: true, tenants,
    currentlyEnabled: tenants.filter((tenant) => tenant.currentlyEnabled).map((tenant) => tenant.clientId),
    suspendedWithHistory: tenants.filter((tenant) => !tenant.currentlyEnabled && tenant.everEnabled).map((tenant) => tenant.clientId),
  };
}

// Markers must form a contiguous prefix of 076–079; anything else is an unrecognised schema state.
function markersConsistent(migrations) {
  return migrations.every((migration, index) => migration === SCHEMA_MARKERS[index].migration);
}

// Read-only assessment. `clientId` scopes the inventory to one tenant (tests and tenant review);
// a deployment rollback decision uses the whole database (clientId null).
async function assessRollbackCompatibility(db, { clientId = null } = {}) {
  // Fail closed: every unreadable or uninterpretable piece of evidence is named, and refuses.
  const unavailable = [];
  let migrations = [];
  try {
    migrations = await schemaFrontier(db);
    if (!markersConsistent(migrations)) unavailable.push(`Schema markers are inconsistent (present: ${migrations.join(', ') || 'none'}); 076–079 must be applied in sequence.`);
  } catch (error) {
    unavailable.push(`The schema frontier could not be read: ${error.message}.`);
  }
  const capabilities = [];
  for (const capability of CAPABILITIES) {
    const needed = capability.migration.match(/^\d{3}$/) ? capability.migration : null;
    let count = 0; let readable = true;
    if (!needed || migrations.includes(needed)) {
      try {
        const value = Number((await db.query(capability.sql, [clientId])).rows[0]?.n);
        if (!Number.isFinite(value)) throw new Error('no count returned');
        count = value;
      } catch (error) {
        readable = false;
        unavailable.push(`${capability.label} could not be inventoried: ${error.message}.`);
      }
    }
    capabilities.push({ key: capability.key, migration: capability.migration, label: capability.label, count, inUse: count > 0, readable, hazard: capability.hazard });
  }
  let activation;
  try {
    activation = await activationEvidence(db, clientId, migrations);
  } catch (error) {
    activation = { available: false, applicable: true, tenants: [], currentlyEnabled: [], suspendedWithHistory: [] };
    unavailable.push(`Contractual package activation could not be inventoried: ${error.message}.`);
  }
  const inUse = capabilities.filter((capability) => capability.inUse);
  const enabled = activation.currentlyEnabled;
  const withHistory = activation.suspendedWithHistory;

  let baseline;
  if (unavailable.length) {
    baseline = { supported: false, mode: 'refused_evidence_unavailable',
      reasons: [...unavailable, 'Rollback to the baseline cannot be shown to be safe without complete evidence. Use the current release or a forward corrective release.'] };
  } else if (enabled.length || inUse.length) {
    baseline = { supported: false, mode: 'refused', reasons: [
      ...(enabled.length ? [`Contractual package activation is currently enabled for ${enabled.length} tenant(s) (${enabled.join(', ')}). The baseline does not read governed activation, contractual intent or the contract-mode approval route, so an enabled tenant could create evidence the baseline misreads. Suspension is a separate governed decision, and is not sufficient while any capability below is persisted.`] : []),
      ...inUse.map((capability) => `${capability.label} (${capability.count}): ${capability.hazard}`),
    ] };
  } else if (withHistory.length) {
    baseline = { supported: true, mode: 'application_rollback_after_suspension', reasons: [
      `Contractual package activation was previously enabled for ${withHistory.length} tenant(s) (${withHistory.join(', ')}) and is suspended for every tenant now; no PO-001 capability is persisted.`,
      'Safe operational position, which must hold when the baseline is selected: activation remains suspended for every tenant (re-run this read-only inventory immediately before selecting the baseline Render commit and the matching Netlify publication); the append-only activation history is retained and ignored by the baseline; the schema stays at 079; after any later roll-forward, activation stays suspended until separately approved.',
    ] };
  } else {
    baseline = { supported: true, mode: 'application_rollback_before_capability_use', reasons: [
      'No PO-001 capability is persisted and contractual package activation has never been enabled. The baseline API is schema-compatible with 076–079 (additive objects it never reads); roll back by selecting the baseline Render commit and the matching Netlify publication. The schema stays at 079.',
    ] };
  }
  if (clientId) baseline.reasons.push('Tenant-scoped report: review evidence only. A deployment rollback decision requires the database-wide inventory (all tenants).');
  return {
    scope: clientId ? { clientId } : { database: true },
    deploymentDecision: !clientId,
    schemaMigrationsPresent: migrations,
    evidence: { complete: unavailable.length === 0, unavailable },
    activation: {
      available: activation.available,
      applicable: activation.applicable,
      currentlyEnabledTenants: enabled,
      suspendedTenantsWithHistory: withHistory,
      tenants: activation.tenants,
    },
    capabilities,
    targets: [
      {
        ref: BASELINE.short,
        description: `Deployed baseline (Slices 0–2, migration frontier ${BASELINE.frontier})`,
        ...baseline,
      },
      {
        ref: 'po001-slice7-release',
        description: 'PO-001 Slice 7 release (migrations 076–079, Slice 7A/7B application)',
        supported: true,
        mode: 'current_or_forward_corrective_release',
        reasons: ['Reads every persisted capability. After capability use, correct defects by a forward corrective release on this line.'],
      },
    ],
    // Never a routine mechanism: restoring the pre-release backup discards everything recorded
    // since it, and destructive schema downgrade or evidence rewriting is never used.
    databaseRecovery: {
      routine: false,
      description: 'Restore of the pre-release backup only with explicit Product Owner approval as a Category C recovery; it discards every record made since the backup. No schema downgrade or rewriting of persisted evidence.',
    },
  };
}

module.exports = { BASELINE, CAPABILITIES, assessRollbackCompatibility, schemaFrontier };
