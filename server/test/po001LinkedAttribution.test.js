'use strict';

// PO-001 Slice 6 correction (Codex P1) pure tests: CVR change exposure never moves a linked
// Commercial Event's exposure to another cost code. Contradictory persisted linkage is contained
// (blocked, CE kept on its own code); compatible linkage keeps the established deoverlap envelope.
// Expected values are independent hand-calculated literals.

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildChangeExposureByCostCode, linkedAttributionConflict } = require('../services/cvrChangeExposure');

const ID_5510 = '11111111-1111-4111-8111-111111111111';
const ID_5520 = '22222222-2222-4222-8222-222222222222';
const ID_5510_DUPLICATE = '33333333-3333-4333-8333-333333333333';
const ce = (overrides = {}) => ({ id: 'ce-1', status: 'submitted', value: 8000, costCode: '5520', costCodeSelection: { provenance: 'explicit', costCodeId: ID_5520, costCodeKey: '5520' }, ...overrides });
const va = (overrides = {}) => ({ id: 'va-1', variationAccountItemId: 'va-1', costCode: '5510', costCodeId: ID_5510, vaExposureUplift: 2000, sourceCommercialEventId: 'ce-1', ...overrides });
const totals = (result) => Object.fromEntries(result.totals);

test('Codex P1: a VA on 5510 linked to a submitted £8,000 CE on 5520 is contained — CE stays £8,000 on 5520, nothing moves to 5510', () => {
  const result = buildChangeExposureByCostCode([ce()], [va()], []);
  assert.deepEqual(totals(result), { 5510: 0, 5520: 8000 });
  assert.equal(result.blockers.length, 1);
  assert.equal(result.blockers[0].reason, 'linked_exposure_cost_code_conflict');
  assert.equal(result.blockers[0].commercialEventCostCode, '5520');
  assert.equal(result.blockers[0].variationCostCode, '5510');
});

test('Baseline (unlinked): the same facts give CE £8,000 on 5520 and VA £2,000 on 5510', () => {
  const result = buildChangeExposureByCostCode([ce()], [va({ sourceCommercialEventId: null })], []);
  assert.deepEqual(totals(result), { 5510: 2000, 5520: 8000 });
  assert.equal(result.blockers.length, 0);
});

test('Same-code linkage keeps the deoverlap envelope: CE £8,000 + linked VA £2,000 on 5510 is £8,000 once', () => {
  const result = buildChangeExposureByCostCode([ce({ costCode: '5510', costCodeSelection: { provenance: 'explicit', costCodeId: ID_5510 } })], [va()], []);
  assert.deepEqual(totals(result), { 5510: 8000 });
  assert.equal(result.blockers.length, 0);
});

test('Label variants of one canonical record are one code (id comparison, not labels)', () => {
  const labelled = buildChangeExposureByCostCode([ce({ costCode: '5510 — Roads', costCodeSelection: { provenance: 'explicit', costCodeId: ID_5510 } })], [va({ costCode: '5510' })], []);
  assert.deepEqual(totals(labelled), { 5510: 8000 });
  assert.equal(labelled.blockers.length, 0);
  // Same printed code, different canonical records: not the same code.
  assert.equal(linkedAttributionConflict(ce({ costCode: '5510', costCodeSelection: { provenance: 'explicit', costCodeId: ID_5510_DUPLICATE } }), va()), true);
});

test('Legacy linkage without canonical ids compares normalised keys: label vs bare code is compatible; a different code is contained', () => {
  const legacyCe = (code) => ce({ costCode: code, costCodeSelection: { provenance: 'package_default', costCodeId: null } });
  const legacyVa = va({ costCode: '5545', costCodeId: null });
  assert.deepEqual(totals(buildChangeExposureByCostCode([legacyCe('5545 — Fencing')], [legacyVa], [])), { 5545: 8000 });
  const contained = buildChangeExposureByCostCode([legacyCe('5546')], [legacyVa], []);
  assert.deepEqual(totals(contained), { 5545: 0, 5546: 8000 });
  assert.equal(contained.blockers[0].reason, 'linked_exposure_cost_code_conflict');
});

test('An uncoded linked event is not treated as contradictory', () => {
  assert.equal(linkedAttributionConflict(ce({ costCode: '', costCodeSelection: null }), va()), false);
});
