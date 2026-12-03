'use strict';

// PO-001 Slice 7A (retained release requirement, design addendum §11): a Variation Order may
// regularise a payment-discovered item only on the item's own canonical cost code. The dormant
// VO branch is exercised against a scripted database so the refusal is proven before the branch
// becomes reachable; nothing is inserted on refusal. Canonical ids are compared when both sides
// carry one; label variants of one record are one code.

const test = require('node:test');
const assert = require('node:assert/strict');
const { linkPaymentDiscoveredRegularisation } = require('../services/paymentDiscoveredRepository');

const ID_5510 = '11111111-1111-4111-8111-111111111111';
const ID_5520 = '22222222-2222-4222-8222-222222222222';
const auth = { userId: 'u-1', membershipId: 'm-1', displayName: 'QS' };

function scriptedDb(voLines) {
  const writes = [];
  return {
    writes,
    async query(sql, params) {
      if (/FROM package_payment_discovered_items/.test(sql)) return { rows: [{ id: 'pd-1', package_id: 'pkg-1', certificate_id: 'cert-1', cost_code: '5510 — Roads', cost_code_id: ID_5510, order_key: 'k' }] };
      if (/FROM variation_orders WHERE/.test(sql)) return { rows: [{ 1: 1 }] };
      if (/FROM variation_order_lines/.test(sql)) return { rows: voLines };
      if (/^\s*INSERT/.test(sql)) { writes.push(sql); return { rows: [{ id: 'link-1', params }] }; }
      throw new Error('Unexpected query: ' + sql.slice(0, 80));
    },
  };
}

test('A VO whose only line is on 5520 cannot regularise a 5510 payment-discovered item; nothing is saved', async () => {
  const db = scriptedDb([{ cost_code: '5520', cost_code_id: ID_5520 }]);
  const result = await linkPaymentDiscoveredRegularisation('client-1', 'pd-1', { variationOrderId: 'vo-1' }, auth, db);
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(result.code, 'linked-cost-code-conflict');
  assert.match(result.message, /^The Variation Order is attributed to cost code 5520, but this payment-discovered item is on 5510/);
  assert.equal(db.writes.length, 0);
});

test('A VO with no lines cannot regularise; nothing is saved', async () => {
  const db = scriptedDb([]);
  const result = await linkPaymentDiscoveredRegularisation('client-1', 'pd-1', { variationOrderId: 'vo-1' }, auth, db);
  assert.equal(result.status, 409);
  assert.match(result.message, /has no line on the cost code of this payment-discovered item/);
  assert.equal(db.writes.length, 0);
});

test('A multi-code VO with a line on the item canonical code regularises it (label variant of the same record)', async () => {
  const db = scriptedDb([{ cost_code: '5520', cost_code_id: ID_5520 }, { cost_code: '5510', cost_code_id: ID_5510 }]);
  const result = await linkPaymentDiscoveredRegularisation('client-1', 'pd-1', { variationOrderId: 'vo-1' }, auth, db);
  assert.equal(result.ok, true);
  assert.equal(db.writes.length, 2, 'link and audit rows written');
});

test('The same printed code under a different canonical record is not the same code', async () => {
  const db = scriptedDb([{ cost_code: '5510', cost_code_id: '33333333-3333-4333-8333-333333333333' }]);
  const result = await linkPaymentDiscoveredRegularisation('client-1', 'pd-1', { variationOrderId: 'vo-1' }, auth, db);
  assert.equal(result.status, 409);
  assert.match(result.message, /different Company Cost Code records/);
  assert.equal(db.writes.length, 0);
});
