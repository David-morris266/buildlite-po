'use strict';

// PO-001 Slice 6 pure tests: pro-rata proposal (TEST-002 S27). Expected values are independent
// hand-calculated literals; nothing is derived from production code.

const test = require('node:test');
const assert = require('node:assert/strict');
const { proposeProRata, proposalFingerprint } = require('../services/variationProRata');

const line = (ref, number, forecast, forecastStatus = 'assessed') => ({ ref, line: number, forecast, forecastStatus });
const allocated = (proposal) => proposal.allocations.map((entry) => entry.allocated);

test('S27: £10,000 over equal forecasts 1/1/1 gives 3,333.34 / 3,333.33 / 3,333.33 (residual by line order)', () => {
  const proposal = proposeProRata({ claim: 10000, lines: [line('a', 1, 1), line('b', 2, 1), line('c', 3, 1)] });
  assert.equal(proposal.available, true);
  assert.equal(proposal.method, 'largest_remainder_pence_v1');
  assert.deepEqual(allocated(proposal), [3333.34, 3333.33, 3333.33]);
  assert.deepEqual(proposal.allocations.map((entry) => entry.weightPence), [100, 100, 100]);
  assert.equal(proposal.allocations.reduce((sum, entry) => sum + entry.allocatedPence, 0), 1000000);
});

test('S27: lines supplied out of order are proposed in line order, so the tie still goes to line 1', () => {
  const proposal = proposeProRata({ claim: 10000, lines: [line('c', 3, 1), line('a', 1, 1), line('b', 2, 1)] });
  assert.deepEqual(proposal.allocations.map((entry) => [entry.ref, entry.allocated]), [['a', 3333.34], ['b', 3333.33], ['c', 3333.33]]);
});

test('S11 basis: £18,500 over forecasts 6,500 and 12,000 is exactly 6,500 / 12,000', () => {
  const proposal = proposeProRata({ claim: 18500, lines: [line('VA-0031', 1, 6500), line('VA-0032', 2, 12000)] });
  assert.deepEqual(allocated(proposal), [6500, 12000]);
});

test('Largest remainder, not line order, decides the residual when remainders differ', () => {
  // £100.00 over 1 / 2 / 4 (total 7): exact shares 14.2857 / 28.5714 / 57.1428 → 14.28 / 28.57 / 57.14 = 99.99;
  // remainders (pence ×7): 10000×1 mod 7 = 4, 10000×2 mod 7 = 1, 10000×4 mod 7 = 2 → the penny goes to line 1.
  const proposal = proposeProRata({ claim: 100, lines: [line('a', 1, 1), line('b', 2, 2), line('c', 3, 4)] });
  assert.deepEqual(allocated(proposal), [14.29, 28.57, 57.14]);
});

test('A credit claim is distributed on its magnitude and signed back (symmetric)', () => {
  const proposal = proposeProRata({ claim: -10000, lines: [line('a', 1, 1), line('b', 2, 1), line('c', 3, 1)] });
  assert.deepEqual(allocated(proposal), [-3333.34, -3333.33, -3333.33]);
});

test('A zero claim proposes zero on every line', () => {
  assert.deepEqual(allocated(proposeProRata({ claim: 0, lines: [line('a', 1, 500), line('b', 2, 700)] })), [0, 0]);
});

test('No proposal for zero, signed or unknown forecast bases: manual allocation instead', () => {
  const zero = proposeProRata({ claim: 10000, lines: [line('a', 1, 5000), line('b', 2, 0)] });
  assert.equal(zero.available, false);
  assert.match(zero.reason, /Line 2 has a zero QS forecast/);
  const signed = proposeProRata({ claim: 10000, lines: [line('a', 1, 5000), line('b', 2, -2000)] });
  assert.equal(signed.available, false);
  assert.match(signed.reason, /signed \(negative\)/);
  const pending = proposeProRata({ claim: 10000, lines: [line('a', 1, 5000), line('b', 2, null, 'pending')] });
  assert.equal(pending.available, false);
  assert.match(pending.reason, /no assessed QS forecast/);
  const blank = proposeProRata({ claim: '', lines: [line('a', 1, 5000)] });
  assert.equal(blank.available, false);
  assert.equal(proposalFingerprint(zero), null);
});

test('The fingerprint freezes the claim and weights: a forecast change gives a different fingerprint', () => {
  const before = proposeProRata({ claim: 10000, lines: [line('a', 1, 1), line('b', 2, 1), line('c', 3, 1)] });
  const same = proposeProRata({ claim: 10000, lines: [line('a', 1, 1), line('b', 2, 1), line('c', 3, 1)] });
  const after = proposeProRata({ claim: 10000, lines: [line('a', 1, 1), line('b', 2, 2), line('c', 3, 1)] });
  assert.match(proposalFingerprint(before), /^[0-9a-f]{64}$/);
  assert.equal(proposalFingerprint(before), proposalFingerprint(same));
  assert.notEqual(proposalFingerprint(before), proposalFingerprint(after));
  assert.deepEqual(allocated(after), [2500, 5000, 2500]);
});
