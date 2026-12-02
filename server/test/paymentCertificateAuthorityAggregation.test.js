// PO-001 Slice 2 — Codex P1 (2 December 2026): ordered-authority aggregation.
// Ordered authority consumption = positive ordered-work consumption less genuinely
// corroborated ordered-work restoration. Residual unsupported credits never reduce it.
// Every expected figure below is hand-calculated (or produced by the small independent
// reference model at the bottom), never read back from the production calculation.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPaymentCertificateSourceAuthority } = require('../services/paymentCertificateSourceAuthority');

const PO = (value) => [{ poNumber: 'S0201', subtotal: value, status: 'approved', approval: { status: 'approved' } }];
const REASON = 'Progress overstated on an earlier certificate';
// A plot/stage cell; governed=true records a correction reason (pct follows the value's sign).
const cell = (plot, value, governed = false) => ({ plotId: plot, stageKey: 'Base', thisCertificatePct: Math.sign(value) * 10,
  thisCertificateValue: value, ...(governed ? { correctionReason: REASON } : {}) });
const locked = (certificateNumber, cells) => {
  const gross = cells.reduce((sum, item) => sum + item.thisCertificateValue, 0);
  return { certificateNumber, status: 'locked', matrixGross: gross, valuationSnapshot: { totals: { matrixGrossThisCertificate: gross }, cells } };
};
const authority = (poValue, prior, currentCells = []) => buildPaymentCertificateSourceAuthority({
  certificateId: 'current', approvedPos: PO(poValue), priorLockedCertificates: prior, matrixCells: currentCells,
  matrixGross: currentCells.reduce((sum, item) => sum + item.thisCertificateValue, 0) });
const consumedAfter = (poValue, prior) => authority(poValue, prior).priorOrderedWorkCertifiedPositive;
const remainingAfter = (poValue, prior) => authority(poValue, prior).remainingApprovedPoAuthorityBeforeCertificate;

// The Codex reproduction against a £100,000 order.
const C1 = locked(1, [cell('unrelated', 50000), cell('A', 10000)]);
const C2 = locked(2, [cell('A', -20000, true), cell('B', 10000)]);
const C3 = locked(3, [cell('B', -10000, true)]);

test('Codex reproduction: an excessive correction credit cannot release ordered authority', () => {
  // Certificate 1: consumption 60,000.
  assert.equal(consumedAfter(100000, [C1]), 60000);

  // Certificate 2 classified as the current certificate: positive 10,000; valid restoration
  // 10,000 (A's own consumption); unsupported credit 10,000. Signed financial gross unchanged.
  const current2 = authority(100000, [C1], C2.valuationSnapshot.cells);
  assert.equal(current2.orderedWorkGross, -10000);
  assert.equal(current2.orderedWorkPositiveGross, 10000);
  assert.equal(current2.orderedProgressCorrectionGross, -10000);
  assert.equal(current2.orderedWorkUnsupportedCreditGross, -10000);
  assert.equal(current2.signedUnapprovedCredits, -10000);
  assert.equal(current2.orderedWorkExcessGross, 0);

  // After Certificate 2: 60,000 + 10,000 - 10,000 = 60,000 (was 50,000 before the fix).
  const after2 = authority(100000, [C1, C2]);
  assert.equal(after2.priorOrderedWorkCertifiedPositive, 60000);
  assert.equal(after2.priorOrderedProgressCorrectionsRestored, 10000);

  // Certificate 3 as current: valid restoration 10,000 (B's own consumption), nothing unsupported.
  const current3 = authority(100000, [C1, C2], C3.valuationSnapshot.cells);
  assert.equal(current3.orderedProgressCorrectionGross, -10000);
  assert.equal(current3.orderedWorkUnsupportedCreditGross, 0);
  assert.equal(current3.signedUnapprovedCredits, 0);

  // Final: consumption 50,000, remaining 50,000 (was 40,000 / 60,000 before the fix).
  const final = authority(100000, [C1, C2, C3]);
  assert.equal(final.priorOrderedWorkCertifiedPositive, 50000);
  assert.equal(final.remainingApprovedPoAuthorityBeforeCertificate, 50000);
  assert.equal(final.priorOrderedProgressCorrectionsRestored, 20000);
});

test('mixed positive consumption with a partially corroborated correction: positive, zero and negative net gross', () => {
  // History: A 20,000 and U 40,000 consumed (60,000). C2: A -25,000 (20,000 corroborated,
  // 5,000 unsupported) plus B positive progress.
  const H = locked(1, [cell('A', 20000), cell('U', 40000)]);
  for (const [label, bPositive, netGross, expectedConsumed] of [
    ['positive net gross', 30000, 5000, 70000], // 60,000 + 30,000 - 20,000
    ['zero net gross', 25000, 0, 65000], //         60,000 + 25,000 - 20,000
    ['negative net gross', 10000, -15000, 50000], // 60,000 + 10,000 - 20,000
  ]) {
    const cells = [cell('A', -25000, true), cell('B', bPositive)];
    const c2 = locked(2, cells);
    assert.equal(c2.matrixGross, netGross, label);
    assert.equal(consumedAfter(100000, [H, c2]), expectedConsumed, label);
    assert.equal(remainingAfter(100000, [H, c2]), 100000 - expectedConsumed, label);

    // The same certificate classified as current against a fully consumed £60,000 order:
    // excess = positive - corroborated restoration - 0 remaining; the unsupported 5,000 hides none of it.
    const current = authority(60000, [H], cells);
    assert.equal(current.orderedWorkGross, netGross, label);
    assert.equal(current.orderedWorkPositiveGross, bPositive, label);
    assert.equal(current.orderedProgressCorrectionGross, -20000, label);
    assert.equal(current.orderedWorkUnsupportedCreditGross, -5000, label);
    assert.equal(current.orderedWorkExcessGross, Math.max(0, bPositive - 20000), label);
    assert.equal(current.orderedWorkBackedGross, bPositive - Math.max(0, bPositive - 20000), label);
    assert.equal(current.unapprovedCertifiedGross, Math.max(0, bPositive - 20000), label);
  }
});

test('multiple affected cells in one certificate are corroborated and bounded independently', () => {
  const H = locked(1, [cell('A', 10000), cell('B', 10000), cell('C', 10000)]);
  // A -15,000: 10,000 valid, 5,000 unsupported. B -5,000: valid. C -10,000 without a reason:
  // unsupported. D +8,000 positive.
  const cells = [cell('A', -15000, true), cell('B', -5000, true), cell('C', -10000), cell('D', 8000)];
  const current = authority(100000, [H], cells);
  assert.equal(current.orderedWorkPositiveGross, 8000);
  assert.equal(current.orderedProgressCorrectionGross, -15000);
  assert.equal(current.orderedWorkUnsupportedCreditGross, -15000);
  assert.equal(current.orderedWorkGross, -22000);
  const after = authority(100000, [H, locked(2, cells)]);
  assert.equal(after.priorOrderedProgressCorrectionsRestored, 15000);
  assert.equal(after.priorOrderedWorkCertifiedPositive, 23000); // 30,000 + 8,000 - 15,000
});

test('subsequent legitimate recertification consumes again and can itself be corrected', () => {
  // After the reproduction (50,000 consumed; A and B balances both 0), C4 recertifies A and B.
  const C4 = locked(4, [cell('A', 10000), cell('B', 10000)]);
  assert.equal(consumedAfter(100000, [C1, C2, C3, C4]), 70000);
  // C5 corrects A by 15,000: only C4's 10,000 is corroborated; 5,000 is unsupported.
  const C5 = locked(5, [cell('A', -15000, true)]);
  const current5 = authority(100000, [C1, C2, C3, C4], C5.valuationSnapshot.cells);
  assert.equal(current5.orderedProgressCorrectionGross, -10000);
  assert.equal(current5.orderedWorkUnsupportedCreditGross, -5000);
  assert.equal(consumedAfter(100000, [C1, C2, C3, C4, C5]), 60000);
});

test('unsupported credits without any positive movement never release ordered authority', () => {
  const H = locked(1, [cell('A', 20000)]);
  // B has no consumption (governed but uncorroborated); C carries no reason.
  const cells = [cell('B', -5000, true), cell('C', -3000)];
  const current = authority(20000, [H], cells);
  assert.equal(current.orderedWorkPositiveGross, 0);
  assert.equal(current.orderedProgressCorrectionGross, 0);
  assert.equal(current.orderedWorkUnsupportedCreditGross, -8000);
  assert.equal(current.signedUnapprovedCredits, -8000);
  assert.equal(current.orderedWorkExcessGross, 0);
  assert.equal(consumedAfter(20000, [H, locked(2, cells)]), 20000);
  assert.equal(remainingAfter(20000, [H, locked(2, cells)]), 0);
});

test('repeated corrections never restore more than the cell consumed', () => {
  const history = [locked(1, [cell('A', 10000)]), locked(2, [cell('A', -4000, true)]), locked(3, [cell('A', -4000, true)]),
    locked(4, [cell('A', -4000, true)]), locked(5, [cell('A', -1000, true)])];
  // Restoration 4,000 + 4,000 + 2,000 (bounded) + 0 = 10,000; consumption 0.
  const expected = [[10000, 0], [6000, 4000], [2000, 8000], [0, 10000], [0, 10000]];
  history.forEach((_, index) => {
    const result = authority(10000, history.slice(0, index + 1));
    assert.deepEqual([result.priorOrderedWorkCertifiedPositive, result.priorOrderedProgressCorrectionsRestored], expected[index], `after C${index + 1}`);
  });
});

test('existing conservative safeguards hold under the component principle', () => {
  const H = locked(1, [cell('A', 10000), cell('B', 10000)]);
  const c2Cells = [cell('A', -10000, true), cell('C', 5000)];
  // Unreconciled frozen cells: nothing corroborates; consumption is the larger of positive gross and positive cells.
  const unreconciled = { ...locked(2, c2Cells), matrixGross: -6000, valuationSnapshot: { totals: { matrixGrossThisCertificate: -6000 }, cells: c2Cells } };
  assert.equal(consumedAfter(100000, [H, unreconciled]), 25000);
  // Not Locked: nothing corroborates.
  assert.equal(consumedAfter(100000, [H, { ...locked(2, c2Cells), status: 'submitted' }]), 25000);
  // Conflicting duplicates: the most conservative consumption, no corroboration.
  assert.equal(consumedAfter(100000, [H, locked(2, c2Cells), locked(2, [cell('C', 1000)])]), 25000);
  // Identical duplicate counts once.
  assert.equal(consumedAfter(100000, [H, locked(2, c2Cells), locked(2, c2Cells)]), 15000);
  // Legacy history without cells keeps the positive-gross rule.
  assert.equal(consumedAfter(100000, [{ matrixGross: 900 }, { matrixGross: -500 }]), 900);
});

// ---- Deterministic invariant set -------------------------------------------------------
// Independent reference model of the commercial principle: per cell, consumed-not-restored
// balance; a governed negative restores at most that balance; everything else negative is
// an unsupported credit. Consumption = Σ positive − Σ restoration.
function referenceModel(certificates) {
  const balance = new Map(); let consumed = 0; const perCertificate = [];
  for (const cells of certificates) {
    let positive = 0; let restored = 0; let unsupported = 0;
    for (const item of cells) {
      const v = item.thisCertificateValue; const key = item.plotId;
      if (v > 0) { positive += v; balance.set(key, (balance.get(key) || 0) + v); continue; }
      const valid = item.correctionReason ? Math.min(-v, balance.get(key) || 0) : 0;
      balance.set(key, (balance.get(key) || 0) - valid); restored += valid; unsupported += -v - valid;
    }
    consumed += positive - restored;
    perCertificate.push({ positive, restored, unsupported, consumed });
  }
  return perCertificate;
}

// Table: certificate 2 combines positive consumption, a correction on A (consumed 6,000 in
// certificate 1) that is nil, fully valid or partly unsupported, and an unrelated unsupported
// credit (uncorroborated governed or reasonless).
const positives = [0, 4000, 9000];
const corrections = [0, -2500, -6000, -11000]; // -11,000: 6,000 valid, 5,000 unsupported
const unsupportedCredits = [null, cell('X', -3000, true), cell('Y', -7000)];
const combinations = [];
for (const p of positives) for (const c of corrections) for (const u of unsupportedCredits) combinations.push({ p, c, u });

test(`invariant table: ${combinations.length} combinations of positive consumption, valid restoration and unsupported credits`, () => {
  const H = locked(1, [cell('A', 6000), cell('U', 20000)]); // 26,000 consumed
  for (const { p, c, u } of combinations) {
    const cells = [...(p ? [cell('B', p)] : []), ...(c ? [cell('A', c, true)] : []), ...(u ? [u] : [])];
    if (!cells.length) continue;
    const label = JSON.stringify({ p, c, u: u?.thisCertificateValue || 0 });
    const validRestoration = Math.min(-c, 6000);
    const expectedConsumed = 26000 + p - validRestoration; // hand rule, independent of production
    const replay = authority(50000, [H, locked(2, cells)]);
    assert.equal(replay.priorOrderedWorkCertifiedPositive, expectedConsumed, label);
    assert.equal(replay.remainingApprovedPoAuthorityBeforeCertificate, 50000 - expectedConsumed, label);

    // Invariant: the unsupported credit never increases remaining authority (replay).
    const withoutUnsupported = cells.filter((item) => item !== u);
    if (u && withoutUnsupported.length) {
      assert.equal(replay.remainingApprovedPoAuthorityBeforeCertificate,
        remainingAfter(50000, [H, locked(2, withoutUnsupported)]), `${label} replay`);
    }

    // Current-certificate classification agrees with replay, and the unsupported credit
    // never reduces the exposure on a tight (26,000) order.
    const current = authority(26000, [H], cells);
    assert.equal(current.orderedWorkPositiveGross, p, label);
    assert.equal(current.orderedProgressCorrectionGross, -validRestoration || 0, label);
    assert.equal(current.orderedWorkUnsupportedCreditGross, -((-c - validRestoration) + (u ? -u.thisCertificateValue : 0)) || 0, label);
    assert.equal(current.orderedWorkExcessGross, Math.max(0, p - validRestoration), label);
    if (u && withoutUnsupported.length) {
      assert.equal(current.orderedWorkExcessGross, authority(26000, [H], withoutUnsupported).orderedWorkExcessGross, `${label} current`);
    }
  }
});

test('invariant: deterministic generated sequences match the reference model, replay and current classification agree, and unsupported credits never add authority', () => {
  let seed = 20261202; // fixed LCG: deterministic, reproducible
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const plots = ['A', 'B', 'C', 'D'];
  for (let run = 0; run < 60; run += 1) {
    const sequence = [];
    for (let n = 0; n < 5; n += 1) {
      const used = new Set(); const cells = [];
      for (let k = 0; k < 3; k += 1) {
        const plot = plots[Math.floor(next() * plots.length)];
        if (used.has(plot)) continue; used.add(plot);
        const value = (Math.floor(next() * 21) - 10) * 1000; // -10,000 .. +10,000
        if (value) cells.push(cell(plot, value, value < 0 && next() < 0.7));
      }
      if (cells.length) sequence.push(cells);
    }
    const model = referenceModel(sequence);
    const prior = [];
    sequence.forEach((cells, index) => {
      const label = `run ${run} certificate ${index + 1}`;
      const before = authority(1000000, prior);
      const current = authority(1000000, prior, cells);
      assert.equal(current.orderedWorkPositiveGross, model[index].positive, label);
      assert.equal(current.orderedProgressCorrectionGross, -model[index].restored || 0, label);
      assert.equal(current.orderedWorkUnsupportedCreditGross, -model[index].unsupported || 0, label);
      prior.push(locked(index + 1, cells));
      const after = authority(1000000, prior);
      assert.equal(after.priorOrderedWorkCertifiedPositive, model[index].consumed, label);
      // Current classification and the later replay move authority by the same amount.
      assert.equal(before.remainingApprovedPoAuthorityBeforeCertificate - after.remainingApprovedPoAuthorityBeforeCertificate,
        current.orderedWorkPositiveGross + current.orderedProgressCorrectionGross, label);
      // Dropping this certificate's unsupported credits leaves remaining authority unchanged.
      const supportedOnly = cells.filter((item) => item.thisCertificateValue > 0 || item.correctionReason);
      const stripped = referenceModel([...sequence.slice(0, index), supportedOnly]);
      assert.equal(after.remainingApprovedPoAuthorityBeforeCertificate, 1000000 - stripped[index].consumed, label);
    });
  }
});
