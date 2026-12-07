'use strict';

// Hosted UAT (7 Dec 2026): the multi-code order line picker showed bare numbers for the Valhalla
// chart because its labels were built from trade/element only, while an onboarded client chart keeps
// its wording in cost_codes.description. No database: the queries are stubbed with
// production-shaped rows.
const test = require('node:test');
const assert = require('node:assert/strict');
const { establishedCodes } = require('../services/developmentEstablishedCostCodes');

const codes = [
  { id: 'cc-4101', code: '4101', description: 'Enabling Works', sub_heading: null, trade: null, element: null },
  { id: 'cc-5571', code: '5571', description: 'External Works', sub_heading: null, trade: 'Groundworks', element: null },
  { id: 'cc-5110', code: '5110', description: null, sub_heading: 'Substructure', trade: 'Groundworks', element: 'Foundations' },
];

const stubDb = {
  async query(sql) {
    if (/FROM development_budget_event_lines/.test(sql)) return { rows: [{ cost_code_id: 'cc-4101' }] };
    if (/FROM cvr_cost_code_inputs/.test(sql)) return { rows: [{ cost_code_key: '5571 — External Works' }] };
    if (/FROM purchase_orders/.test(sql)) return { rows: [{ code: '5110' }] };
    if (/FROM cost_codes/.test(sql)) return { rows: codes };
    throw new Error(`unexpected query ${sql}`);
  },
};

test('established codes carry the cost-code description in their label (description-only client charts)', async () => {
  const rows = await establishedCodes(stubDb, 'client-1', 'dev-1');
  assert.deepEqual(rows.map((row) => [row.code, row.label, row.description, row.sources]), [
    ['4101', '4101 — Enabling Works', 'Enabling Works', ['development_budget']],
    ['5110', '5110 — Groundworks — Foundations', '', ['development_order']],
    ['5571', '5571 — Groundworks — External Works', 'External Works', ['cvr_membership']],
  ]);
});
