'use strict';

// PO-001 Slice 7A (Product Owner decision, 3 December 2026): cost codes a QS may choose for the
// individual lines of a multi-code order. The picker offers the codes legitimately established in
// the development, never every company code:
//   - a line of the development's budget authority (development_budget_event_lines);
//   - a CVR cost-code member of the development (zero-budget codes qualify here);
//   - a code already on an approved order of the development (its package order codes).
// A code outside the development goes through governed onboarding (add it to the development's
// CVR cost codes) before it can be split onto an order line. Ordinary single-code orders are
// unchanged: the order's own header code follows the established single-code workflow, which is
// also how a development's codes are first established.

const { normaliseCostCodeKey } = require('./cvrCloseFormulas');

const text = (value) => String(value ?? '').trim();
const labelOf = (row) => [row.code, row.trade, row.element || row.sub_heading].map(text).filter(Boolean).join(' — ');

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
  const { rows } = await db.query('SELECT id, code, sub_heading, trade, element FROM cost_codes WHERE client_id=$1 AND is_active=true ORDER BY code', [clientId]);
  const byKey = new Map();
  for (const row of rows) {
    const key = normaliseCostCodeKey(row.code);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }
  const out = new Map();
  const add = (row, source) => {
    if (!row) return;
    const entry = out.get(row.id) || { costCodeId: row.id, code: row.code, label: labelOf(row), subHeading: row.sub_heading || '', trade: row.trade || '', element: row.element || '', sources: [] };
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

// Server enforcement for order saves. Returns null when acceptable, else an actionable refusal.
// An order is split only when its header and lines carry two or more distinct codes; a single-code
// order (however its code is recorded) and the header code of a split order keep the ordinary
// workflow. Orders not attributed to a development (job-based) are outside this rule.
async function multiCodeOrderRefusal(db, clientId, { developmentId, headerCode, items, excludePoNumber = null, stage = 'save' }) {
  const headerKey = normaliseCostCodeKey(headerCode);
  const lineCodes = [...new Set((Array.isArray(items) ? items : []).map((item) => text(item?.costCode)).filter(Boolean))];
  const keys = new Set([headerKey, ...lineCodes.map((code) => normaliseCostCodeKey(code))].filter(Boolean));
  if (keys.size <= 1 || !text(developmentId)) return null;
  const split = lineCodes.filter((code) => normaliseCostCodeKey(code) !== headerKey);
  const established = new Set((await establishedCodes(db, clientId, developmentId, { excludePoNumber })).map((entry) => normaliseCostCodeKey(entry.code)));
  let outside = [...new Set(split.map((code) => normaliseCostCodeKey(code)).filter((key) => !established.has(key)))];
  if (outside.length && stage === 'request-approval') {
    // The early submission check leaves a code with no unique active Company Cost Code to the
    // existing canonical attribution gate at approval, which gives its own actionable reason.
    const { rows } = await db.query('SELECT code FROM cost_codes WHERE client_id=$1 AND is_active=true', [clientId]);
    const counts = new Map();
    for (const row of rows) { const key = normaliseCostCodeKey(row.code); counts.set(key, (counts.get(key) || 0) + 1); }
    outside = outside.filter((key) => counts.get(key) === 1);
  }
  if (!outside.length) return null;
  const plural = outside.length > 1;
  const them = plural ? 'them' : 'it';
  const route = `Add ${them} to the development's CVR cost codes (governed onboarding)`;
  const tail = stage === 'save'
    ? `${route} before splitting an order line onto ${them}, or keep the line on the order's header code. Nothing has been saved.`
    : stage === 'request-approval'
      ? `${route}, or amend the order to keep those lines on its header code, then send it for approval again. The order has not been sent for approval.`
      : `${route}, or reject the order and amend those lines onto its header code. The order has not been approved: no package, membership or commitment was recorded.`;
  return {
    status: 409,
    code: 'cost-code-onboarding-required',
    costCodes: outside,
    message: `Cost code${plural ? 's' : ''} ${outside.join(', ')} ${plural ? 'are' : 'is'} not yet part of this development. ${tail}`,
  };
}

// PO-001 Slice 7A (Codex P1): approval-time revalidation. The candidate order's own evidence is
// excluded, so the approval cannot establish a code and thereby satisfy its own check.
async function assertOrderCodesEligible(db, clientId, po, { stage = 'approve' } = {}) {
  const refusal = await multiCodeOrderRefusal(db, clientId, {
    developmentId: po?.developmentId || po?.costRef?.developmentId,
    headerCode: po?.costRef?.costCode,
    items: po?.items,
    excludePoNumber: po?.poNumber,
    stage,
  });
  if (!refusal) return;
  throw Object.assign(new Error(refusal.message), { status: refusal.status, reason: refusal.code, detail: { costCodes: refusal.costCodes } });
}

module.exports = { establishedCodes, multiCodeOrderRefusal, assertOrderCodesEligible };
