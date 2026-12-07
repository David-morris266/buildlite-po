'use strict';

// Codes established in a development: its budget authority lines, its CVR cost-code members
// (zero-budget codes qualify) and the codes on its approved orders. Used to offer a contractual
// account's codes for recovery attribution (contractAccountCostCodes) and listed by
// GET /api/po/development-cost-codes.
//
// Procurement eligibility (Product Owner decision, 7 December 2026, superseding the Slice 7A
// development-established restriction of 3 December): the company cost-code master is the authority.
// Any active, unique Company Cost Code of the tenant may be used on a single- or multi-code order,
// with no prerequisite budget, CVR membership, previous order or onboarding step. An approved
// commitment is then recognised in the development's CVR through its existing union of cost-code
// sources (zero original budget where the Site Start Budget has no allowance; nothing is written to
// the budget or the locked benchmark).

const { normaliseCostCodeKey } = require('./cvrCloseFormulas');
const { resolveCanonicalCostCode } = require('./costCodeIdentity');
const { isSubcontractPoType } = require('./packagePoExtract');

const text = (value) => String(value ?? '').trim();
// Hosted UAT (7 Dec 2026): client charts imported through onboarding keep their wording in
// `description` (trade/element empty), so the label must carry it, as the company picker does.
const labelOf = (row) => [row.code, row.trade, row.description || row.element || row.sub_heading].map(text).filter(Boolean).join(' — ');

// `excludePoNumber` removes one order's own evidence: an order under approval (or already marked
// Approved inside its approval transaction) can never establish the codes it is being checked for.
async function establishedCodes(db, clientId, developmentId, { excludePoNumber = null } = {}) {
  const id = text(developmentId);
  if (!id) return [];
  const exclude = text(excludePoNumber);
  const [budget, cvr, orders] = await Promise.all([
    db.query('SELECT DISTINCT cost_code_id FROM development_budget_event_lines WHERE client_id=$1 AND development_id=$2 AND cost_code_id IS NOT NULL', [clientId, id]),
    db.query(`SELECT DISTINCT i.cost_code_key FROM cvr_cost_code_inputs i JOIN cvr_periods p ON p.id=i.period_id AND p.client_id=i.client_id
               WHERE i.client_id=$1 AND p.development_id=$2`, [clientId, id]),
    db.query(`SELECT DISTINCT code FROM (
                SELECT item->>'costCode' code FROM purchase_orders po, jsonb_array_elements(CASE WHEN jsonb_typeof(po.payload->'items')='array' THEN po.payload->'items' ELSE '[]'::jsonb END) item
                 WHERE po.client_id=$1 AND (po.payload->>'developmentId'=$2 OR po.payload->'costRef'->>'developmentId'=$2)
                   AND (lower(po.payload->>'status')='approved' OR lower(po.payload->'approval'->>'status')='approved')
                   AND po.po_number IS DISTINCT FROM $3
                UNION
                SELECT po.payload->'costRef'->>'costCode' FROM purchase_orders po
                 WHERE po.client_id=$1 AND (po.payload->>'developmentId'=$2 OR po.payload->'costRef'->>'developmentId'=$2)
                   AND (lower(po.payload->>'status')='approved' OR lower(po.payload->'approval'->>'status')='approved')
                   AND po.po_number IS DISTINCT FROM $3) codes
               WHERE code IS NOT NULL AND btrim(code)<>''`, [clientId, id, exclude || null]),
  ]);
  const { rows } = await db.query('SELECT id, code, description, sub_heading, trade, element FROM cost_codes WHERE client_id=$1 AND is_active=true ORDER BY code', [clientId]);
  const byKey = new Map();
  for (const row of rows) {
    const key = normaliseCostCodeKey(row.code);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }
  const out = new Map();
  const add = (row, source) => {
    if (!row) return;
    const entry = out.get(row.id) || { costCodeId: row.id, code: row.code, label: labelOf(row), description: row.description || '', subHeading: row.sub_heading || '', trade: row.trade || '', element: row.element || '', sources: [] };
    if (!entry.sources.includes(source)) entry.sources.push(source);
    out.set(row.id, entry);
  };
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  for (const row of budget.rows) add(byId.get(String(row.cost_code_id)), 'development_budget');
  // A key shared by several active records is ambiguous; it is not offered (resolve it in Company Cost Codes).
  const unique = (key) => { const matches = byKey.get(normaliseCostCodeKey(key)) || []; return matches.length === 1 ? matches[0] : null; };
  for (const row of cvr.rows) add(unique(row.cost_code_key), 'cvr_membership');
  for (const row of orders.rows) add(unique(row.code), 'development_order');
  return [...out.values()].sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
}

// Server enforcement for order saves, submission and approval. Returns null when acceptable, else an
// actionable refusal. Every distinct line code of a split order (header and lines carry two or more
// distinct codes) must resolve to exactly one active Company Cost Code of this tenant (canonical
// identity, tenant-isolated). A single-code order keeps its existing workflow unchanged.
async function multiCodeOrderRefusal(db, clientId, { headerCode, items, stage = 'save' }) {
  const headerKey = normaliseCostCodeKey(headerCode);
  const lineCodes = [...new Set((Array.isArray(items) ? items : []).map((item) => text(item?.costCode)).filter(Boolean))];
  const keys = new Set([headerKey, ...lineCodes.map((code) => normaliseCostCodeKey(code))].filter(Boolean));
  if (keys.size <= 1) return null;
  // At submission and approval the existing canonical attribution gate (freezeOrderLines at approval:
  // 409 order-lines-not-attributable with per-line detail) keeps precedence for a code with no unique
  // active Company Cost Code, so this check refuses only at save, where it gives the early message.
  if (stage !== 'save') return null;
  const seen = new Set();
  const problems = [];
  for (const code of lineCodes) {
    const key = normaliseCostCodeKey(code);
    if (seen.has(key)) continue;
    seen.add(key);
    const resolution = await resolveCanonicalCostCode(db, clientId, code);
    if (resolution.state !== 'resolved') problems.push({ code: key, state: resolution.state });
  }
  if (!problems.length) return null;
  const reason = (state) => (state === 'inactive' ? 'is inactive in Company Cost Codes'
    : state === 'ambiguous' ? 'matches more than one active Company Cost Code'
      : 'is not in Company Cost Codes');
  const detail = problems.map((problem) => `${problem.code} ${reason(problem.state)}`).join('; ');
  const tail = stage === 'save'
    ? 'Choose an active Company Cost Code for those lines. Nothing has been saved.'
    : stage === 'request-approval'
      ? 'Amend those lines to active Company Cost Codes, then send the order for approval again. The order has not been sent for approval.'
      : 'Reject the order and amend those lines to active Company Cost Codes. The order has not been approved: no package, membership or commitment was recorded.';
  return {
    status: 409,
    code: 'cost-code-not-active',
    costCodes: problems.map((problem) => problem.code),
    message: `Cost code ${detail}. ${tail}`,
  };
}

// Product Owner closeout, 7 December 2026: Multiple cost-code allocation is offered only where the CVR
// attributes commitment line by line, i.e. a contractual subcontract order (subcontract type while
// contractual accounts are active). Materials, plant and legacy-route subcontract orders still
// commit to the header code, so a split order of those kinds is refused (never silently collapsed);
// the user chooses Single cost code. Approved historical orders are never re-checked or changed.
function isSplitOrder(headerCode, items) {
  const keys = new Set([normaliseCostCodeKey(headerCode),
    ...(Array.isArray(items) ? items : []).map((item) => normaliseCostCodeKey(text(item?.costCode)))].filter(Boolean));
  return keys.size > 1;
}

async function multiCodeModeRefusal(db, clientId, { po, stage = 'save', contractual = null }) {
  if (!isSplitOrder(po?.costRef?.costCode, po?.items)) return null;
  let supported = contractual;
  if (supported == null) {
    supported = isSubcontractPoType(po)
      // Lazy require: contractPackageIdentity requires this module.
      ? (await require('./contractPackageIdentity').getActivation(db, clientId)).enabled
      : false;
  }
  if (supported) return null;
  const tail = stage === 'save'
    ? 'Choose Single cost code, or put every line on the same cost code. Nothing has been saved.'
    : stage === 'request-approval'
      ? 'Amend the order to a single cost code, then send it for approval again. The order has not been sent for approval.'
      : 'Reject the order and amend it to a single cost code. The order has not been approved and nothing was committed.';
  return {
    status: 409,
    code: 'multi-code-not-supported',
    message: `Multiple cost codes are available only on contractual subcontract orders. ${tail}`,
  };
}

async function assertMultiCodeModeSupported(db, clientId, po, options = {}) {
  const refusal = await multiCodeModeRefusal(db, clientId, { po, ...options });
  if (!refusal) return;
  throw Object.assign(new Error(refusal.message), { status: refusal.status, reason: refusal.code });
}

// PO-001 Slice 7A (Codex P1): approval-time revalidation (active company codes at approval).
async function assertOrderCodesEligible(db, clientId, po, { stage = 'approve' } = {}) {
  const refusal = await multiCodeOrderRefusal(db, clientId, {
    headerCode: po?.costRef?.costCode,
    items: po?.items,
    stage,
  });
  if (!refusal) return;
  throw Object.assign(new Error(refusal.message), { status: refusal.status, reason: refusal.code, detail: { costCodes: refusal.costCodes } });
}

module.exports = { establishedCodes, multiCodeOrderRefusal, assertOrderCodesEligible, isSplitOrder, multiCodeModeRefusal, assertMultiCodeModeSupported };
