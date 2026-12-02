// PO-001 Slice 2 P1: ordered-authority restoration must be corroborated by chronological,
// same-identity Locked certification history. A claimed previousValue is not evidence.
// All expected values are independent hand calculations (PO authority 100,000 throughout).
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPaymentCertificateSourceAuthority } = require('../services/paymentCertificateSourceAuthority');

const po = { poNumber: 'S0201', subtotal: 100000, status: 'approved', approval: { status: 'approved' } };
const reason = 'Overstated on an earlier certificate';
const cell = (plotId, stageKey, pct, value, extra = {}) => ({ plotId, stageKey, thisCertificatePct: pct, thisCertificateValue: value, ...extra });
const fix = (plotId, stageKey, pct, value, extra = {}) => cell(plotId, stageKey, pct, value, { correctionReason: reason, ...extra });
const cert = (certificateNumber, cells, overrides = {}) => {
  const gross = Math.round(cells.reduce((sum, item) => sum + item.thisCertificateValue * 100, 0)) / 100;
  return { certificateNumber, status: 'locked', matrixGross: gross, valuationSnapshot: { totals: { matrixGrossThisCertificate: gross }, cells }, ...overrides };
};
const assess = (priorLockedCertificates, overrides = {}) => buildPaymentCertificateSourceAuthority({ certificateId: 'current', approvedPos: [po], matrixGross: 0, priorLockedCertificates, ...overrides });

test('1. Codex reproduction: a correction on an unrelated cell restores nothing', () => {
  // C1 certifies 100,000 on A/Base; C2 claims a -50,000 correction on UNRELATED/Other with previousValue 100,000.
  const prior = [cert(1, [cell('a', 'Base', 100, 100000)]), cert(2, [fix('unrelated', 'Other', -50, -50000, { previousValue: 100000 })])];
  const result = assess(prior, { matrixGross: 50000 });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 0);
  assert.equal(result.priorOrderedWorkCertifiedPositive, 100000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 0);
  assert.equal(result.orderedWorkExcessGross, 50000);
  assert.equal(result.unapprovedCertifiedGross, 50000);
});

test('2. genuine same-cell correction: 25,000, -1,000, 6,000 then 70,000 completes without exception', () => {
  const prior = [cert(1, [cell('roads', 'Roads', 25, 25000)]), cert(2, [fix('roads', 'Roads', -1, -1000)]), cert(3, [cell('roads', 'Roads', 6, 6000)])];
  const result = assess(prior, { matrixGross: 70000 });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 1000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 70000);
  assert.deepEqual(result.exceptions, []);
  assert.equal(25000 - 1000 + 6000 + 70000, 100000);
});

test('3. repeated corrections restore exactly 15,000 (40,000, -10,000, -5,000, +75,000)', () => {
  const prior = [cert(1, [cell('run', 'Drain', 40, 40000)]), cert(2, [fix('run', 'Drain', -10, -10000)]), cert(3, [fix('run', 'Drain', -5, -5000)])];
  const result = assess(prior, { matrixGross: 75000 });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 15000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 75000);
  assert.deepEqual(result.exceptions, []);
});

test('3b. successive corrections can never restore more than the identity consumed', () => {
  // A +10,000; -6,000 restores 6,000; a further -6,000 restores only the remaining 4,000.
  const prior = [cert(1, [cell('a', 'Base', 10, 10000)]), cert(2, [fix('a', 'Base', -6, -6000)]), cert(3, [fix('a', 'Base', -6, -6000)])];
  const result = assess(prior);
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 10000);
  assert.equal(result.priorOrderedWorkCertifiedPositive, 0);
});

test('4. correction to zero followed by legitimate recertification', () => {
  const prior = [cert(1, [cell('kerb', 'Kerbs', 100, 50000)]), cert(2, [fix('kerb', 'Kerbs', -100, -50000)])];
  const result = assess(prior, { approvedPos: [{ ...po, subtotal: 50000 }], matrixGross: 50000 });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 50000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 50000);
  assert.deepEqual(result.exceptions, []);
});

test('5. a claimed previousValue above corroborated consumption restores only the corroborated amount', () => {
  // A certified 10,000; correction of -20,000 claims previousValue 100,000 -> restores 10,000.
  const prior = [cert(1, [cell('a', 'Base', 10, 10000)]), cert(2, [fix('a', 'Base', -20, -20000, { previousValue: 100000 })])];
  const result = assess(prior);
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 10000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 100000);
});

test('6. missing, malformed or contradictory history corroborates nothing', () => {
  const correction = cert(2, [fix('a', 'Base', -1, -1000)]);
  const cases = [
    ['prior consumption without frozen cells', { certificateNumber: 1, status: 'locked', matrixGross: 25000 }],
    ['prior cells do not reconcile to frozen gross', { ...cert(1, [cell('a', 'Base', 25, 25000)]), matrixGross: 26000, valuationSnapshot: { totals: { matrixGrossThisCertificate: 26000 }, cells: [cell('a', 'Base', 25, 25000)] } }],
    ['prior cells repeat an identity', cert(1, [cell('a', 'Base', 10, 12500), cell('a', 'Base', 10, 12500)])],
    ['prior cell without an identity', cert(1, [cell('', 'Base', 25, 25000)])],
  ];
  for (const [label, c1] of cases) {
    const result = assess([c1, correction]);
    assert.equal(result.priorOrderedProgressCorrectionsRestored, 0, label);
    // Conservative: C1's frozen gross is consumed in full and the -1,000 restores nothing.
    assert.equal(result.priorOrderedWorkCertifiedPositive, c1.matrixGross, label);
  }
  // A correction whose own cells contradict its frozen gross restores nothing.
  const contradictory = { ...correction, matrixGross: -500, valuationSnapshot: { totals: { matrixGrossThisCertificate: -500 }, cells: correction.valuationSnapshot.cells } };
  assert.equal(assess([cert(1, [cell('a', 'Base', 25, 25000)]), contradictory]).priorOrderedProgressCorrectionsRestored, 0);
  // Unnumbered evidence cannot be ordered and corroborates nothing.
  const unnumbered = { ...cert(1, [cell('a', 'Base', 25, 25000)]), certificateNumber: undefined };
  assert.equal(assess([unnumbered, correction]).priorOrderedProgressCorrectionsRestored, 0);
});

test('7. identical duplicates count once; conflicting duplicates are conservative', () => {
  const c1 = cert(1, [cell('a', 'Base', 25, 25000)]);
  const c2 = cert(2, [fix('a', 'Base', -1, -1000)]);
  const identical = assess([c1, c2, structuredClone(c2), structuredClone(c1)]);
  assert.equal(identical.priorOrderedProgressCorrectionsRestored, 1000);
  assert.equal(identical.priorOrderedWorkCertifiedPositive, 24000);
  // Conflicting C2 evidence (-1,000 correction versus +5,000 progress): no restoration and
  // the larger consumption is used: 25,000 + 5,000 = 30,000.
  const conflicting = assess([c1, c2, cert(2, [cell('a', 'Base', 5, 5000)])]);
  assert.equal(conflicting.priorOrderedProgressCorrectionsRestored, 0);
  assert.equal(conflicting.priorOrderedWorkCertifiedPositive, 30000);
  // Conflicting C1 evidence leaves no corroborated balance for a later correction.
  const conflictingC1 = assess([c1, cert(1, [cell('a', 'Base', 30, 30000)]), c2]);
  assert.equal(conflictingC1.priorOrderedProgressCorrectionsRestored, 0);
  assert.equal(conflictingC1.priorOrderedWorkCertifiedPositive, 30000);
});

test('8. changed matrix values preserve frozen monetary consumption and manufacture nothing', () => {
  // A: 25% of 100,000 = 25,000 frozen. Matrix later 80,000: -10% = -8,000 -> restores 8,000.
  const lower = assess([cert(1, [cell('a', 'Base', 25, 25000)]), cert(2, [fix('a', 'Base', -10, -8000, { previousValue: 20000 })])]);
  assert.equal(lower.priorOrderedProgressCorrectionsRestored, 8000);
  assert.equal(lower.priorOrderedWorkCertifiedPositive, 17000);
  // Matrix later 200,000: -20% = -40,000 claims previousValue 50,000 -> restores only the frozen 25,000.
  const higher = assess([cert(1, [cell('a', 'Base', 25, 25000)]), cert(2, [fix('a', 'Base', -20, -40000, { previousValue: 50000 })])]);
  assert.equal(higher.priorOrderedProgressCorrectionsRestored, 25000);
  assert.equal(higher.priorOrderedWorkCertifiedPositive, 0);
  assert.equal(higher.remainingApprovedPoAuthorityBeforeCertificate, 100000);
});

test('9. the current certificate correction is classified only to the extent corroborated', () => {
  const prior = [cert(1, [cell('a', 'Base', 25, 25000)])];
  const corroborated = assess(prior, { matrixGross: -1000, matrixCells: [fix('a', 'Base', -1, -1000)] });
  assert.equal(corroborated.orderedProgressCorrectionGross, -1000);
  assert.equal(corroborated.signedUnapprovedCredits, 0);
  const unrelated = assess(prior, { matrixGross: -1000, matrixCells: [fix('b', 'Base', -1, -1000)] });
  assert.equal(unrelated.orderedProgressCorrectionGross, 0);
  assert.equal(unrelated.signedUnapprovedCredits, -1000);
  // Partly corroborated: -30,000 against a 25,000 balance -> 25,000 correction, 5,000 credit.
  const partial = assess(prior, { matrixGross: -30000, matrixCells: [fix('a', 'Base', -30, -30000)] });
  assert.equal(partial.orderedProgressCorrectionGross, -25000);
  assert.equal(partial.signedUnapprovedCredits, -5000);
});

test('10. mixed positive progress and a correction in one certificate are not double counted', () => {
  // C1 A +30,000; C2 A -3,000 (restores 3,000) and B +10,000: consumed 30,000 + 7,000 = 37,000.
  const result = assess([cert(1, [cell('a', 'Base', 50, 30000)]), cert(2, [fix('a', 'Base', -5, -3000), cell('b', 'Base', 25, 10000)])]);
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 3000);
  assert.equal(result.priorOrderedWorkCertifiedPositive, 37000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 63000);
});

test('11. draft or submitted corrections cannot restore approved historical authority', () => {
  for (const status of ['draft', 'submitted']) {
    const result = assess([cert(1, [cell('a', 'Base', 25, 25000)]), cert(2, [fix('a', 'Base', -1, -1000)], { status })]);
    assert.equal(result.priorOrderedProgressCorrectionsRestored, 0, status);
    assert.equal(result.priorOrderedWorkCertifiedPositive, 25000, status);
  }
  // A Locked consumption certificate that is not Locked supplies no corroborating balance.
  const unlockedSource = assess([cert(1, [cell('a', 'Base', 25, 25000)], { status: 'submitted' }), cert(2, [fix('a', 'Base', -1, -1000)])]);
  assert.equal(unlockedSource.priorOrderedProgressCorrectionsRestored, 0);
});

test('12. ungoverned credits, recoveries and payment-discovered credits keep existing treatment', () => {
  // A legacy negative cell without a reason restores nothing; nor do recoveries or credits.
  const result = assess([cert(1, [cell('a', 'Base', 25, 25000)]), cert(2, [cell('a', 'Base', -1, -1000)])], {
    matrixGross: 76000,
    commercialLines: [{ lineType: 'recoveryDeduction', amountThisCertificate: -3000 }],
    paymentDiscoveredItems: [{ id: 'pd', signedAmount: -2000 }],
  });
  assert.equal(result.priorOrderedProgressCorrectionsRestored, 0);
  assert.equal(result.priorOrderedWorkCertifiedPositive, 25000);
  assert.equal(result.remainingApprovedPoAuthorityBeforeCertificate, 75000);
  assert.equal(result.orderedWorkExcessGross, 1000);
});
