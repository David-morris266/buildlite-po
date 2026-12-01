// PO-001 Slice 1: source-level cost-code attribution.
//
// Attributes package-level commercial facts to cost codes without changing any
// authoritative total. Every schedule is reconciled, in integer pence, to the total
// that existing BuildLite functions already produce (contract authority, certificate
// gross, signed recoveries). Gross certification and recovery deductions are separate
// schedules (design addendum §10 B1); a combined CVR position is derived from them.
//
// Attribution modes:
// - legacy_cost_code: every existing package. Every fact is attributed to the package
//   cost code, reproducing current results exactly.
// - contract: PO-001 contractual packages (not yet creatable; activation is a later
//   slice). Each fact is resolved against the tenant's Cost Code Master. Three things
//   are kept distinct:
//     costCodeId   - the canonical tenant-owned Cost Code Master record identity (UUID);
//     costCodeKey  - the canonical commercial reporting code (schedule key, never a UUID);
//     costCode     - the code snapshot frozen on the fact (display label, never recoded).
//   A fact that is missing, unknown, cross-tenant, contradictory, ambiguous, unresolved
//   or (for live facts) inactive is reported as an attribution issue; it is never
//   guessed, and nothing is redistributed. There is no unallocated rounding suspense.
//
// A schedule is commercially reconciled only when it is BOTH balanced (attributed pence
// equal the authoritative total) AND attribution-complete (no issues). Contract-mode
// consumers must call requireReconciledSchedule() before adopting any value; amountOf()
// alone is not a reconciliation guard.
const { normaliseCostCodeKey } = require('./cvrCloseFormulas');
const { costCodeKey: identityKey } = require('./costCodeIdentity');
const { buildContractAuthority } = require('./variationOrderAuthority');

const ATTRIBUTION_MODES = Object.freeze({ legacy: 'legacy_cost_code', contract: 'contract' });
const RECOVERY_LINE_TYPE = 'recoveryDeduction';
const VALUE_INCLUSION_LINE_TYPE = 'valueInclusion';
const ATTRIBUTION_STATES = Object.freeze({
  resolved: 'resolved',
  missing: 'missing',                 // neither an identity nor a code snapshot
  unknownIdentity: 'unknown_identity', // costCodeId not in this tenant's master
  crossTenant: 'cross_tenant',        // costCodeId belongs to another tenant
  conflict: 'conflict',               // costCodeId and code snapshot identify different codes
  ambiguous: 'ambiguous',             // code snapshot matches more than one master record
  unresolved: 'unresolved',           // code snapshot matches no master record
  inactive: 'inactive',               // live fact on an inactive code
});

function toPence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round((number + Math.sign(number) * Number.EPSILON) * 100);
}
const fromPence = (pence) => pence / 100;
const text = (value) => String(value ?? '').trim();

// Today no package carries a contract identity, so every package resolves to legacy.
function attributionModeForPackage(pkg) {
  const basis = pkg?.identityBasis ?? pkg?.identity_basis;
  return basis === 'contract' ? ATTRIBUTION_MODES.contract : ATTRIBUTION_MODES.legacy;
}

// Tenant Cost Code Master index. Rows: { id, client_id|clientId, code, is_active|isActive }.
// Rows of another tenant are never matched; their IDs are only used to name a
// cross-tenant reference precisely.
function buildMasterIndex(costCodeMaster, clientId) {
  if (!clientId) throw new Error('Contract-mode attribution requires the tenant clientId.');
  if (!Array.isArray(costCodeMaster)) throw new Error('Contract-mode attribution requires the tenant Cost Code Master.');
  const byId = new Map(), byKey = new Map(), foreignIds = new Set();
  for (const row of costCodeMaster) {
    const owner = text(row.client_id ?? row.clientId);
    const id = text(row.id);
    if (owner && owner !== String(clientId)) { if (id) foreignIds.add(id); continue; }
    const record = { id, code: text(row.code), active: (row.is_active ?? row.isActive) !== false };
    if (id) byId.set(id, record);
    const key = identityKey(record.code);
    if (key) byKey.set(key, [...(byKey.get(key) || []), record]);
  }
  return { byId, byKey, foreignIds };
}

// Resolves one fact. Frozen historical facts (certified cells and lines) keep their own
// snapshot label and may sit on a code that has since been deactivated; live facts
// (order and VO lines feeding commitment) require an active code.
function resolveFactIdentity(fact, index, { frozen = false } = {}) {
  const costCodeId = text(fact?.costCodeId ?? fact?.cost_code_id) || null;
  const snapshot = text(fact?.costCode ?? fact?.cost_code ?? fact?.costCodeSnapshot ?? fact?.costCodeKey) || null;
  const base = { costCodeId, costCodeSnapshot: snapshot };
  const resolved = (record) => ({ ...base, state: ATTRIBUTION_STATES.resolved, costCodeId: record.id, costCodeKey: normaliseCostCodeKey(record.code), costCode: frozen && snapshot ? snapshot : record.code });
  if (!costCodeId && !snapshot) return { ...base, state: ATTRIBUTION_STATES.missing, reason: 'No cost code identity or code snapshot is recorded.' };
  if (costCodeId) {
    const record = index.byId.get(costCodeId);
    if (!record) {
      return index.foreignIds.has(costCodeId)
        ? { ...base, state: ATTRIBUTION_STATES.crossTenant, reason: 'Cost code identity belongs to another tenant.' }
        : { ...base, state: ATTRIBUTION_STATES.unknownIdentity, reason: 'Cost code identity is not in this tenant\'s Cost Code Master.' };
    }
    if (snapshot && identityKey(snapshot) !== identityKey(record.code)) {
      return { ...base, state: ATTRIBUTION_STATES.conflict, masterCode: record.code, reason: `Cost code identity is ${record.code} but the recorded code is ${snapshot}.` };
    }
    if (!frozen && !record.active) return { ...base, state: ATTRIBUTION_STATES.inactive, reason: `Cost code ${record.code} is inactive.` };
    return resolved(record);
  }
  const candidates = index.byKey.get(identityKey(snapshot)) || [];
  const usable = frozen ? candidates : candidates.filter((record) => record.active);
  if (usable.length === 1) return resolved(usable[0]);
  if (usable.length > 1) return { ...base, state: ATTRIBUTION_STATES.ambiguous, reason: `Code ${snapshot} matches more than one Cost Code Master record.` };
  if (candidates.length) return { ...base, state: ATTRIBUTION_STATES.inactive, reason: `Code ${snapshot} is inactive.` };
  return { ...base, state: ATTRIBUTION_STATES.unresolved, reason: `Code ${snapshot} is not in this tenant's Cost Code Master.` };
}

// Mutable accumulator of pence by reporting key.
function createSchedule() {
  return { byCode: new Map(), labels: new Map(), ids: new Map(), issues: [] };
}
function addResolved(schedule, { costCodeKey, costCode, costCodeId }, pence) {
  schedule.byCode.set(costCodeKey, (schedule.byCode.get(costCodeKey) || 0) + pence);
  if (!schedule.labels.has(costCodeKey)) schedule.labels.set(costCodeKey, costCode);
  if (!schedule.ids.has(costCodeKey)) schedule.ids.set(costCodeKey, costCodeId || null);
}
// Legacy: the package code label, keyed exactly as CVR keys it today.
function addLegacy(schedule, packageCostCode, pence, source) {
  const key = normaliseCostCodeKey(packageCostCode);
  if (!key) { schedule.issues.push({ ...source, state: ATTRIBUTION_STATES.missing, reason: 'No package cost code is recorded.', amount: fromPence(pence) }); return; }
  addResolved(schedule, { costCodeKey: key, costCode: String(packageCostCode), costCodeId: null }, pence);
}
function addFact(schedule, index, fact, pence, source, options) {
  const resolution = resolveFactIdentity(fact, index, options);
  if (resolution.state === ATTRIBUTION_STATES.resolved) addResolved(schedule, resolution, pence);
  else schedule.issues.push({ ...source, ...resolution, amount: fromPence(pence) });
}

// Freezes a schedule against its authoritative total. Reconciliation is exact in pence
// and requires complete, valid attribution: balance alone is not reconciliation.
function finaliseSchedule(schedule, authoritativeTotal, { kind }) {
  const totalPence = toPence(authoritativeTotal ?? 0);
  const attributedPence = [...schedule.byCode.values()].reduce((sum, pence) => sum + pence, 0);
  const issuePence = schedule.issues.reduce((sum, issue) => sum + toPence(issue.amount || 0), 0);
  const lines = [...schedule.byCode.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([costCodeKey, pence]) => ({ costCodeKey, costCodeId: schedule.ids.get(costCodeKey), costCode: schedule.labels.get(costCodeKey), amount: fromPence(pence), pence }));
  const attributionComplete = schedule.issues.length === 0;
  // "balanced": every fact's pence, resolved or not, equals the authoritative total.
  const balanced = attributedPence + issuePence === totalPence;
  return {
    kind,
    total: fromPence(totalPence),
    totalPence,
    attributedPence,
    differencePence: totalPence - attributedPence,
    lines,
    issues: schedule.issues,
    missing: schedule.issues.filter((issue) => issue.state === ATTRIBUTION_STATES.missing),
    attributionComplete,
    balanced,
    reconciled: attributionComplete && attributedPence === totalPence,
  };
}

// Later-slice guard: contract-mode consumers must call this before adopting values.
function requireReconciledSchedule(scheduleResult) {
  if (scheduleResult?.reconciled === true) return scheduleResult;
  const issues = scheduleResult?.issues || [];
  const error = new Error(`Cost-code attribution for ${scheduleResult?.kind || 'schedule'} is not reconciled: ${issues.length} attribution issue(s), ${scheduleResult?.differencePence ?? 'unknown'} pence unattributed.`);
  error.code = 'ATTRIBUTION_NOT_RECONCILED';
  error.issues = issues;
  throw error;
}

// Reads one code's amount. Not a reconciliation guard (see requireReconciledSchedule).
function amountOf(scheduleResult, costCode) {
  const key = normaliseCostCodeKey(costCode);
  const line = scheduleResult.lines.find((entry) => entry.costCodeKey === key);
  return line ? line.amount : 0;
}

// Current contract (original order + qualifying CE contract changes + issued VOs), by code.
// The authoritative total is buildContractAuthority().currentContract in every mode.
function attributeCommitment({ mode = ATTRIBUTION_MODES.legacy, packageCostCode, originalOrderValue = 0, orderLines = [], events = [], variationOrders = [], clientId, costCodeMaster } = {}) {
  const authority = buildContractAuthority({ originalOrderValue, events, variationOrders });
  const schedule = createSchedule();
  if (mode !== ATTRIBUTION_MODES.contract) {
    addLegacy(schedule, packageCostCode, toPence(authority.currentContract), { source: 'package' });
    return { authority, schedule: finaliseSchedule(schedule, authority.currentContract, { kind: 'commitment' }) };
  }
  const index = buildMasterIndex(costCodeMaster, clientId);
  // Contract mode: original order from order lines; the order-line total must equal the
  // original order value, so a gap surfaces as an unreconciled difference.
  for (const line of orderLines) addFact(schedule, index, line, toPence(line.netValue ?? line.net_value ?? 0), { source: 'orderLine', id: line.id || null });
  const superseded = new Set(authority.supersededCommercialEventIds.map(String));
  for (const event of authority.qualifyingEvents) {
    if (superseded.has(String(event.id))) continue;
    addFact(schedule, index, event, toPence(event.value || 0), { source: 'commercialEvent', id: event.id || null });
  }
  for (const vo of authority.issuedVariationOrders) {
    const lines = vo.lines || [];
    if (!lines.length) { addFact(schedule, index, {}, toPence(vo.signedValue || 0), { source: 'variationOrder', id: vo.id || null }); continue; }
    for (const line of lines) addFact(schedule, index, line, toPence(line.netValue ?? line.net_value ?? 0), { source: 'variationOrderLine', id: line.id || null });
  }
  return { authority, schedule: finaliseSchedule(schedule, authority.currentContract, { kind: 'commitment' }) };
}

// One certificate's current gross and signed recoveries, by code, as two schedules.
// Authoritative totals are supplied by the caller from the existing certificate
// calculations (frozen gross and signed recovery), never recomputed here. Certified
// cells and lines are frozen evidence: their code snapshot is kept, not recoded.
function attributeCertificate({ mode = ATTRIBUTION_MODES.legacy, packageCostCode, grossTotal, recoveryTotal, cells = [], commercialLines = [], clientId, costCodeMaster } = {}) {
  const gross = createSchedule();
  const recovery = createSchedule();
  if (mode !== ATTRIBUTION_MODES.contract) {
    addLegacy(gross, packageCostCode, toPence(grossTotal ?? 0), { source: 'package' });
    addLegacy(recovery, packageCostCode, toPence(recoveryTotal ?? 0), { source: 'package' });
  } else {
    const index = buildMasterIndex(costCodeMaster, clientId);
    const frozen = { frozen: true };
    // Existing convention: each cell is already individually rounded; gross is their sum.
    for (const cell of cells) addFact(gross, index, cell, toPence(cell.thisCertificateValue ?? 0), { source: 'cell', id: cell.cellId || cell.key || null }, frozen);
    for (const line of commercialLines) {
      const pence = toPence(line.amountThisCertificate ?? 0);
      if (line.lineType === RECOVERY_LINE_TYPE) addFact(recovery, index, line, pence, { source: 'recoveryLine', id: line.id || null }, frozen);
      else if (!line.lineType || line.lineType === VALUE_INCLUSION_LINE_TYPE) addFact(gross, index, line, pence, { source: 'valueInclusionLine', id: line.id || null }, frozen);
    }
  }
  const grossSchedule = finaliseSchedule(gross, grossTotal, { kind: 'grossCertification' });
  const recoverySchedule = finaliseSchedule(recovery, recoveryTotal, { kind: 'recoveryDeduction' });
  return { gross: grossSchedule, recovery: recoverySchedule, combined: combineSchedules(grossSchedule, recoverySchedule) };
}

// CVR combined certified position (gross plus signed recoveries), derived per code from
// the two separate schedules. Contractual gross is never altered.
function combineSchedules(...schedules) {
  const byCode = new Map(); const labels = new Map(); const ids = new Map();
  for (const schedule of schedules) for (const line of schedule.lines) {
    byCode.set(line.costCodeKey, (byCode.get(line.costCodeKey) || 0) + line.pence);
    if (!labels.has(line.costCodeKey)) labels.set(line.costCodeKey, line.costCode);
    if (!ids.has(line.costCodeKey)) ids.set(line.costCodeKey, line.costCodeId ?? null);
  }
  const totalPence = schedules.reduce((sum, schedule) => sum + schedule.totalPence, 0);
  const lines = [...byCode.entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([costCodeKey, pence]) => ({ costCodeKey, costCodeId: ids.get(costCodeKey), costCode: labels.get(costCodeKey), amount: fromPence(pence), pence }));
  const issues = schedules.flatMap((schedule) => schedule.issues || []);
  const attributedPence = lines.reduce((sum, line) => sum + line.pence, 0);
  return {
    kind: 'combinedCertified',
    total: fromPence(totalPence),
    totalPence,
    attributedPence,
    differencePence: totalPence - attributedPence,
    lines,
    issues,
    attributionComplete: issues.length === 0,
    reconciled: schedules.every((schedule) => schedule.reconciled),
  };
}

// Read-only tenant-scoped loader for the Cost Code Master rows the engine needs.
async function loadTenantCostCodeMaster(db, clientId) {
  if (!clientId) throw new Error('A tenant clientId is required.');
  const { rows } = await db.query('SELECT id, client_id, code, is_active FROM cost_codes WHERE client_id=$1', [clientId]);
  return rows;
}

module.exports = {
  ATTRIBUTION_MODES,
  ATTRIBUTION_STATES,
  attributionModeForPackage,
  resolveFactIdentity,
  buildMasterIndex,
  attributeCommitment,
  attributeCertificate,
  combineSchedules,
  requireReconciledSchedule,
  amountOf,
  loadTenantCostCodeMaster,
  toPence,
  fromPence,
};
