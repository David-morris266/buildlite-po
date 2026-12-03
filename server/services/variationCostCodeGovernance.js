'use strict';

// PO-001 Slice 6: governed canonical cost-code attribution for Variation Account allocation lines
// and payment-discovered items on contractual packages (design addendum §2, §11).
//
// A code is available to a variation when it is an ACTIVE Cost Code Master record of the tenant
// AND it is already part of the development: a frozen financial order-line code of this package,
// a line of the development's budget authority, or a CVR cost-code member of the development.
// Zero-budget codes qualify through CVR membership. A code outside the development is never
// silently admitted: the QS is directed to the governed onboarding route (CVR cost-code
// membership). The package display code is never a substitute for a selection.

const { normaliseCostCodeKey } = require('./cvrCloseFormulas');
const { loadPackageContractLines } = require('./matrixReconciliationRepository');
const { orderLineCodes } = require('./measuredValuation');
const { resolveCanonicalCostCode } = require('./costCodeIdentity');

const text = (value) => String(value ?? '').trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status, message, code, detail = {}) => ({ ok: false, status, message, code, ...detail });

async function packageOrderCodes(db, clientId, packageId) {
  return orderLineCodes(await loadPackageContractLines(db, clientId, packageId));
}

async function developmentMembership(db, clientId, developmentId, costCode) {
  const key = normaliseCostCodeKey(costCode.code);
  const [budget, cvr] = await Promise.all([
    db.query(`SELECT 1 FROM development_budget_event_lines WHERE client_id=$1 AND development_id=$2 AND cost_code_id=$3 LIMIT 1`, [clientId, developmentId, costCode.id]),
    db.query(`SELECT 1 FROM cvr_cost_code_inputs i JOIN cvr_periods p ON p.id=i.period_id AND p.client_id=i.client_id
               WHERE i.client_id=$1 AND p.development_id=$2 AND lower(regexp_replace(i.cost_code_key,'\\s','','g'))=$3 LIMIT 1`, [clientId, developmentId, key]),
  ]);
  if (budget.rowCount) return 'development_budget';
  if (cvr.rowCount) return 'cvr_membership';
  return null;
}

// Resolves one explicit selection to a governed attribution { costCodeId, costCode, costCodeKey,
// basis } or an actionable refusal. pkg: packages row (snake_case).
async function resolveGovernedCode(db, { clientId, pkg, costCodeId, orderCodes = null }) {
  const id = text(costCodeId);
  if (!UUID.test(id)) return fail(400, 'Select the cost code this variation belongs to.', 'cost-code-required');
  const row = (await db.query('SELECT id, code, COALESCE(description, element, \'\') description, is_active FROM cost_codes WHERE client_id=$1 AND id=$2', [clientId, id])).rows[0];
  if (!row) return fail(400, 'The selected cost code is not a Cost Code Master record of this company.', 'cost-code-unknown');
  if (row.is_active !== true) return fail(409, `Cost code ${row.code} is inactive in Company Cost Codes. A Cost Code administrator must reactivate it before a variation can be attributed to it.`, 'cost-code-inactive');
  const codes = orderCodes || await packageOrderCodes(db, clientId, pkg.id);
  const key = normaliseCostCodeKey(row.code);
  const ordered = [...codes.values()].find((entry) => String(entry.costCodeId) === String(row.id));
  if (ordered) return { ok: true, costCodeId: row.id, costCode: ordered.costCodeSnapshot || row.code, costCodeKey: normaliseCostCodeKey(ordered.costCodeSnapshot || row.code), description: row.description, basis: 'package_order_line' };
  if ([...codes.values()].some((entry) => entry.costCodeKey === key)) {
    return fail(409, `Cost code ${row.code} on this package's order lines carries a different canonical record. Resolve the duplicate in Company Cost Codes.`, 'cost-code-identity-conflict');
  }
  const membership = await developmentMembership(db, clientId, pkg.development_id, row);
  if (!membership) {
    return fail(409, `Cost code ${row.code} is not yet part of this development. Add it to the development's CVR cost codes (governed onboarding), then attribute the variation to it. Nothing has been saved.`, 'cost-code-onboarding-required');
  }
  return { ok: true, costCodeId: row.id, costCode: row.code, costCodeKey: key, description: row.description, basis: membership };
}

// Attribution for a single new Variation Account item or payment-discovered item.
// - Legacy (single-code) packages keep their established behaviour: the package code, no
//   canonical id. A selection there is refused rather than silently ignored.
// - A contractual package with one order code uses that canonical order code when nothing is
//   selected (single-code parity); with several it requires an explicit governed selection.
async function attributionForNewItem(db, { clientId, pkg, costCodeId }) {
  if (pkg.identity_basis !== 'contract') {
    if (text(costCodeId)) return fail(400, 'Cost code selection applies only to contractual packages; this package keeps its package cost code.', 'cost-code-selection-not-applicable');
    return { ok: true, legacy: true, costCodeId: null, costCode: pkg.cost_code, costCodeKey: normaliseCostCodeKey(pkg.cost_code) };
  }
  const codes = await packageOrderCodes(db, clientId, pkg.id);
  if (!text(costCodeId)) {
    if (codes.size === 1) {
      const sole = [...codes.values()][0];
      return { ok: true, costCodeId: sole.costCodeId, costCode: sole.costCodeSnapshot, costCodeKey: sole.costCodeKey, basis: 'package_order_line' };
    }
    return fail(409, `This package is ordered across ${codes.size} cost codes. Select the cost code this variation belongs to.`, 'cost-code-required');
  }
  return resolveGovernedCode(db, { clientId, pkg, costCodeId, orderCodes: codes });
}

// Codes a QS may select for a package's variations (for the picker). Read-only.
async function availableCodes(db, clientId, pkg) {
  if (pkg.identity_basis !== 'contract') return [];
  const codes = await packageOrderCodes(db, clientId, pkg.id);
  const { rows } = await db.query(`
    SELECT DISTINCT c.id, c.code, COALESCE(c.description, c.element, '') description
      FROM cost_codes c
     WHERE c.client_id=$1 AND c.is_active=true AND (
       c.id = ANY($3::uuid[])
       OR EXISTS (SELECT 1 FROM development_budget_event_lines l WHERE l.client_id=c.client_id AND l.development_id=$2 AND l.cost_code_id=c.id)
       OR EXISTS (SELECT 1 FROM cvr_cost_code_inputs i JOIN cvr_periods p ON p.id=i.period_id AND p.client_id=i.client_id
                   WHERE i.client_id=c.client_id AND p.development_id=$2
                     AND lower(regexp_replace(i.cost_code_key,'\\s','','g'))=lower(regexp_replace(c.code,'\\s','','g'))))
     ORDER BY c.code`, [clientId, pkg.development_id, [...codes.values()].map((entry) => entry.costCodeId).filter(Boolean)]);
  const orderIds = new Set([...codes.values()].map((entry) => String(entry.costCodeId)));
  return rows.map((row) => ({ costCodeId: row.id, costCode: row.code, description: row.description, onPackageOrder: orderIds.has(String(row.id)) }));
}

// PO-001 Slice 6 correction (Codex P1): linking a Commercial Event to a variation or a
// payment-discovered item must never move the event's exposure to another cost code. Identity is
// the canonical Cost Code Master record: an explicit server-owned CE selection, or a governed item
// id, is compared by id; otherwise the recorded reference is resolved to exactly one active tenant
// record. Label variants ("5510 — Roads" / "5510") of one record are the same code. Only when a
// side cannot be resolved to a record does the comparison fall back to the normalised key.
function commercialEventCodeSource(event) {
  const selection = event?.costCodeSelection ?? event?.payload?.costCodeSelection ?? null;
  return {
    costCodeId: selection?.provenance === 'explicit' && UUID.test(text(selection.costCodeId)) ? String(selection.costCodeId) : null,
    costCode: text(event?.cost_code ?? event?.costCode),
  };
}

async function canonicalIdentity(db, clientId, { costCodeId, costCode }) {
  const code = text(costCode);
  const key = normaliseCostCodeKey(code);
  if (UUID.test(text(costCodeId))) return { id: String(costCodeId), key, code };
  if (!key) return { id: null, key: '', code };
  const resolved = await resolveCanonicalCostCode(db, clientId, code);
  return { id: resolved.state === 'resolved' ? String(resolved.id) : null, key, code };
}

const displayCode = (identity) => identity.code.split(/\s+[—–-]\s+/)[0].trim() || identity.code;

// Returns null when compatible, otherwise an actionable refusal (409, linked-cost-code-conflict).
// subject: { costCodeId, costCode } of the variation / payment-discovered item.
async function linkedCommercialEventConflict(db, { clientId, event, subject, subjectLabel = 'this variation' }) {
  const ce = await canonicalIdentity(db, clientId, commercialEventCodeSource(event));
  if (!ce.id && !ce.key) return null; // An uncoded draft carries no exposure; a later code is checked when it is recorded.
  const own = await canonicalIdentity(db, clientId, subject);
  if (!own.id && !own.key) return null;
  const compatible = ce.id && own.id ? ce.id === own.id : ce.key === own.key;
  if (compatible) return null;
  const eventName = text(event?.event_number ?? event?.eventNumber) ? `Commercial Event ${text(event.event_number ?? event.eventNumber)}` : 'The Commercial Event';
  const from = displayCode(ce), to = displayCode(own);
  const sameLabel = from.toLowerCase() === to.toLowerCase();
  return fail(409, sameLabel
    ? `${eventName} and ${subjectLabel} carry cost code ${from} under different Company Cost Code records. Resolve the duplicate in Company Cost Codes before linking them. Nothing has been saved.`
    : `${eventName} is attributed to cost code ${from}, but ${subjectLabel} is on ${to}. Linking them would move the event's expected exposure from ${from} to ${to}, so the link has been refused and nothing has been saved. Link the event to a variation on ${from}, or keep them separate; redistributing exposure between cost codes needs a deliberate governed allocation.`,
  'linked-cost-code-conflict', { eventCode: from, subjectCode: to });
}

module.exports = { packageOrderCodes, resolveGovernedCode, attributionForNewItem, availableCodes, commercialEventCodeSource, linkedCommercialEventConflict };
