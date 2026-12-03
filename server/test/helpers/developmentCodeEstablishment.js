'use strict';

// PO-001 Slice 7A (Codex P1): a new contractual multi-code commitment is approved only when its
// split cost codes are already established in the development (budget authority, CVR cost-code
// membership including zero-budget codes, or other approved orders). Production reaches that state
// through governed onboarding before the order is raised; these fixtures do the same, through CVR
// cost-code membership on one open Draft period per development (Product Owner decision A), before
// the order is submitted. Guarded local test database only.

const { normaliseCostCodeKey } = require('../../services/cvrCloseFormulas');

const PERIOD_PREFIX = 'EST7A-';
const text = (value) => String(value ?? '').trim();

function orderCodes(po) {
  const codes = [po?.costRef?.costCode, ...(Array.isArray(po?.items) ? po.items.map((item) => item?.costCode) : [])];
  const byKey = new Map();
  for (const code of codes.map(text).filter(Boolean)) {
    const key = normaliseCostCodeKey(code);
    if (key && !byKey.has(key)) byKey.set(key, code);
  }
  return byKey;
}

async function openPeriod(db, clientId, developmentId) {
  const existing = await db.query("SELECT id FROM cvr_periods WHERE client_id = $1 AND development_id = $2 AND status IN ('draft', 'submitted') LIMIT 1", [clientId, developmentId]);
  if (existing.rows[0]) return existing.rows[0].id;
  return (await db.query(`INSERT INTO cvr_periods (client_id, development_id, period_key, period_label, status) VALUES ($1, $2, $3, $4, 'draft') RETURNING id`,
    [clientId, developmentId, `${PERIOD_PREFIX}${developmentId}`.slice(0, 120), 'Governed cost-code onboarding (test fixture)'])).rows[0].id;
}

// Establishes the given codes (or every code on `po`) as CVR cost-code members of the development.
async function establishCodes(db, clientId, developmentId, codes, { budgets = {} } = {}) {
  const id = text(developmentId);
  if (!id) return null;
  const periodId = await openPeriod(db, clientId, id);
  for (const [key, labelText] of codes) {
    const present = await db.query('SELECT 1 FROM cvr_cost_code_inputs WHERE client_id = $1 AND period_id = $2 AND lower(cost_code_key) = lower($3)', [clientId, periodId, key]);
    if (present.rowCount) continue;
    const budget = Number(budgets[key] ?? 0);
    await db.query('INSERT INTO cvr_cost_code_inputs (client_id, period_id, cost_code_key, cost_code_label, original_budget, current_budget) VALUES ($1, $2, $3, $4, $5, $5)',
      [clientId, periodId, key, labelText, budget]);
  }
  return periodId;
}

async function establishOrderCodes(db, clientId, po, options = {}) {
  const developmentId = po?.developmentId || po?.costRef?.developmentId;
  const codes = orderCodes(po);
  if (codes.size <= 1) return null; // single-code orders need no prior establishment
  return establishCodes(db, clientId, developmentId, codes, options);
}

async function removeEstablishment(db, clientId, developmentIds) {
  const ids = (developmentIds || []).map(String);
  if (!ids.length) return;
  const periods = (await db.query('SELECT id FROM cvr_periods WHERE client_id = $1 AND development_id = ANY($2::text[]) AND period_key LIKE $3', [clientId, ids, `${PERIOD_PREFIX}%`])).rows.map((row) => row.id);
  if (!periods.length) return;
  await db.query('DELETE FROM cvr_cost_code_inputs WHERE period_id = ANY($1::uuid[])', [periods]);
  await db.query('DELETE FROM cvr_periods WHERE id = ANY($1::uuid[])', [periods]);
}

module.exports = { establishCodes, establishOrderCodes, removeEstablishment, orderCodes, PERIOD_PREFIX };
