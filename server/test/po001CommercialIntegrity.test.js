// PO-001 Slice 4 — Codex P1 corrections (engine, document schedule and matrix protection).
// Pure tests: no database. Every expected figure is an independent literal worked by hand;
// none is derived from production code. Database-backed acceptance of the same three
// reproductions is in po001MixedValuation.test.js ("Codex P1-1/P1-2/P1-3").
//
//   P1-1 changed valuation basis: the actual previously certified value is a fact; a revised
//        basis is disclosed, never substituted silently.
//   P1-2 prior monetary evidence is corroborated before it is used.
//   P1-3 certified identities keep their canonical cost code.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildLiveValuation, priorCertifiedEvidence } = require('../services/paymentCertificateFinancials');
const { buildValuationSchedule } = require('../services/paymentCertificateValuationSchedule');
const { buildCellId } = require('../services/paymentCertificateCellIdentity');
const { protectCertifiedHistory } = require('../services/measuredValuation');

const POS = [{ totals: { vatRate: 0 }, vatRateDefault: 0, retentionRateDefault: 0.05 }];
const sum = (list) => Math.round(list.reduce((total, value) => total + Math.round(value * 100), 0)) / 100;
const matrixOf = (plots) => ({ layout: 'plot-stage', stages: ['Gates'], plots: plots.map(([id, value]) => ({ id, label: `Plot ${id}`, values: [value] })) });
const pct = (plotId, move, reason) => ({ [buildCellId(plotId, 'Gates')]: { plotId, stageKey: 'Gates', thisCertificatePct: move, ...(reason ? { correctionReason: reason } : {}) } });

function value(matrix, progress, locked, valuationContext = null) {
  return buildLiveValuation({ matrix, progress, lockedCertificates: locked, pos: POS, commercialLines: [], valuationContext });
}
function valueOk(...args) {
  const live = value(...args);
  assert.equal(live.ok, true, JSON.stringify(live.errors));
  return live;
}
// Production-shaped Locked record from a live valuation (frozen totals agree with the record).
function lock(number, live) {
  return {
    certificateNumber: number, status: 'locked', grossValue: live.totals.grossWorksThisCertificate, matrixGross: live.totals.matrixGrossThisCertificate, retention: 0,
    progress: {}, valuationSnapshot: structuredClone({ roundingVersion: live.roundingVersion, totals: live.totals, cells: live.cells }),
  };
}
const cellOf = (live, plotId) => live.cells.find((cell) => cell.plotId === plotId);

// ------------------------------------------------------------------ P1-1 changed basis

test('P1-1 Codex reproduction: £1,000.01 certified 50% (£500.01), revised to £1,200, 100% → movement £699.99, disclosed', () => {
  const c1 = valueOk(matrixOf([['P1', 1000.01]]), pct('P1', 50), []);
  // 1,000.01 × 50% = 500.005 → £500.01.
  assert.equal(cellOf(c1, 'P1').thisCertificateValue, 500.01);
  const history = [lock(1, c1)];

  const c2 = valueOk(matrixOf([['P1', 1200]]), pct('P1', 50), history);
  const cell = cellOf(c2, 'P1');
  // Entitlement 1,200 × 100% = £1,200.00; actual previously certified £500.01; movement £699.99.
  assert.deepEqual([cell.previousValue, cell.previousCertifiedValue, cell.thisCertificateValue, cell.certifiedToDateValue], [600, 500.01, 699.99, 1200]);
  assert.deepEqual(cell.valuationBasisChange, {
    basis: 'contract_value', previousBasisValue: 1000.01, previousBasisCertificateNumber: 1, currentBasisValue: 1200,
    actualPreviousCertifiedValue: 500.01, previousEntitlementAtCurrentBasis: 600, basisAdjustment: 99.99, includedThisCertificate: true,
  });
  // No undisclosed £99.99: actual cumulative certification equals the displayed entitlement.
  assert.equal(sum([500.01, cell.thisCertificateValue]), cell.certifiedToDateValue);
  assert.equal(c2.totals.grossWorksThisCertificate, 699.99);
});

test('P1-1 unmoved work after a basis revision certifies nothing and discloses the pending adjustment', () => {
  const history = [lock(1, valueOk(matrixOf([['P1', 1000.01]]), pct('P1', 50), []))];
  const live = valueOk(matrixOf([['P1', 1200]]), {}, history);
  const cell = cellOf(live, 'P1');
  assert.equal(cell.thisCertificateValue, 0);
  assert.equal('previousCertifiedValue' in cell, false);
  assert.deepEqual([cell.valuationBasisChange.basisAdjustment, cell.valuationBasisChange.includedThisCertificate], [99.99, false]);
});

test('P1-1 a reduced basis explains a credit despite increased progress (no unexplained negative movement)', () => {
  const history = [lock(1, valueOk(matrixOf([['P1', 1000.01]]), pct('P1', 50), []))];
  // Revised to £800: 60% entitlement £480.00 less £500.01 actually certified = −£20.01.
  const cell = cellOf(valueOk(matrixOf([['P1', 800]]), pct('P1', 10), history), 'P1');
  assert.deepEqual([cell.previousValue, cell.thisCertificateValue, cell.certifiedToDateValue], [400, -20.01, 480]);
  // Previous entitlement at £800 is £400.00; £400.00 − £500.01 = −£100.01.
  assert.equal(cell.valuationBasisChange.basisAdjustment, -100.01);
});

test('P1-1 measured quantity × rate: a changed rate is disclosed and reconciled to actual certification', () => {
  const matrix = (rate) => ({
    layout: 'plot-stage', valuationModel: 2, stages: [], stageIds: [], plots: [],
    items: [{ id: 'pond', label: 'Pond fencing', basis: 'quantity', unit: 'm', quantity: 200, rate, costCode: '5545' }],
  });
  const context = { contract: true, contractLines: [{ lineKind: 'financial', costCodeKey: '5545', costCodeId: 'code-5545', costCode: '5545', netValue: 9000 }] };
  const qty = (move) => ({ [buildCellId('item:pond', 'whole')]: { plotId: 'item:pond', stageKey: 'whole', thisCertificateQuantity: move } });
  const c1 = valueOk(matrix(40), qty(120), [], context);
  assert.equal(c1.cells[0].thisCertificateValue, 4800); // 120 m × £40
  // Rate frozen by matrix protection; if a revised rate reaches valuation it is disclosed:
  // 130 m × £45 = £5,850.00 less £4,800.00 actually certified = £1,050.00, of which
  // 120 m × (£45 − £40) = £600.00 is the basis adjustment.
  const cell = valueOk(matrix(45), qty(10), [lock(1, c1)], context).cells[0];
  assert.deepEqual([cell.thisCertificateValue, cell.certifiedToDateValue], [1050, 5850]);
  assert.deepEqual([cell.valuationBasisChange.basis, cell.valuationBasisChange.previousBasisValue, cell.valuationBasisChange.currentBasisValue, cell.valuationBasisChange.basisAdjustment], ['rate', 40, 45, 600]);
});

test('P1-1 missing historical monetary evidence blocks movement with an explanation; unmoved work is disclosed', () => {
  const history = [{ certificateNumber: 1, status: 'locked', grossValue: 500.01, matrixGross: 500.01, retention: 0, progress: pct('P1', 50) }];
  const blocked = value(matrixOf([['P1', 1200]]), pct('P1', 50), history);
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /cannot establish the amount actually certified for this work: Locked certificate 1 recorded progress for this work without a frozen certified value/);
  assert.match(blocked.errors[0], /other work can still be certified/);
  const unmoved = valueOk(matrixOf([['P1', 1200], ['P2', 1000]]), pct('P2', 10), history);
  assert.equal(cellOf(unmoved, 'P1').priorEvidenceIssue.status, 'unavailable');
  assert.equal(cellOf(unmoved, 'P2').thisCertificateValue, 100);
});

test('P1-1 a basis increase grants no additional authority: the per-code formal order scope still binds', () => {
  const context = { contract: true, contractLines: [{ lineKind: 'financial', costCodeKey: '5545', costCodeId: 'code-5545', costCode: '5545', netValue: 2000.01 }] };
  const history = [lock(1, valueOk(matrixOf([['P1', 1000.01], ['P2', 1000]]), pct('P1', 50), [], context))];
  // Redistribution within scope: P1 to £1,200 → cumulative £1,200.00 ≤ £2,000.01.
  assert.equal(cellOf(valueOk(matrixOf([['P1', 1200], ['P2', 1000]]), pct('P1', 50), history, context), 'P1').thisCertificateValue, 699.99);
  // Additional liability: £1,200.00 + £1,000.00 = £2,200.00 > £2,000.01 → blocked.
  const over = value(matrixOf([['P1', 1200], ['P2', 1000]]), { ...pct('P1', 50), ...pct('P2', 100) }, history, context);
  assert.equal(over.ok, false);
  assert.match(over.errors.join(' '), /ordered work certified to date \(£2200\.00\) would exceed the formal order scope of £2000\.01/);
});

// ------------------------------------------------------------------ P1-1 document schedule

const sourceEvidence = { variationAssessments: [], paymentDiscoveredItems: [], issuedVoLines: [] };
const document = (number, live) => ({
  id: `cert${number}`, status: 'locked', certificate_number: number, gross_value: live.totals.grossWorksThisCertificate,
  payload: { valuationSnapshot: { roundingVersion: live.roundingVersion, cells: live.cells }, commercialLines: [], sourceAuthoritySnapshot: { evidence: sourceEvidence } },
});

test('P1-1 document schedule presents actual history and reconciles a disclosed basis change without a rounding bridge', () => {
  const c1 = valueOk(matrixOf([['P1', 1000.01]]), pct('P1', 50), []);
  const c2 = valueOk(matrixOf([['P1', 1200]]), pct('P1', 50), [lock(1, c1)]);
  const schedule = buildValuationSchedule(document(2, c2), [document(1, c1)]);
  assert.equal(schedule.available, true);
  assert.deepEqual(schedule.totals, { previousCertified: 500.01, thisCertificate: 699.99, certifiedToDate: 1200 });
  const row = schedule.rows.find((item) => item.kind === 'Ordered works');
  assert.deepEqual([row.previousCertified, row.thisCertificate, row.certifiedToDate], [500.01, 699.99, 1200]);
  assert.match(row.authority, /valuation basis revised from 1000\.01 to 1200 after 500\.01 was certified; this certificate includes 99\.99/);
  assert.equal(schedule.rows.some((item) => item.kind === 'Matrix rounding reconciliation'), false);

  // An unmoved basis-change row presents the actual position, not the revised entitlement.
  const c2b = valueOk(matrixOf([['P1', 1200], ['P2', 100]]), pct('P2', 100), [lock(1, c1)]);
  const unmoved = buildValuationSchedule(document(2, c2b), [document(1, c1)]);
  const p1 = unmoved.rows.find((item) => item.reference === 'Plot P1');
  assert.deepEqual([p1.previousCertified, p1.thisCertificate, p1.certifiedToDate], [500.01, 0, 500.01]);
  assert.deepEqual(unmoved.totals, { previousCertified: 500.01, thisCertificate: 100, certifiedToDate: 600.01 });

  // A later certificate after the absorbed revision is ordinary history.
  const c3 = valueOk(matrixOf([['P1', 1200]]), pct('P1', -50, 'Overvalued'), [lock(1, c1), lock(2, c2)]);
  const later = buildValuationSchedule(document(3, c3), [document(1, c1), document(2, c2)]);
  assert.deepEqual(later.totals, { previousCertified: 1200, thisCertificate: -600, certifiedToDate: 600 });

  // A tampered or missing disclosure is refused, never bridged.
  const tampered = structuredClone(document(2, c2));
  tampered.payload.valuationSnapshot.cells[0].valuationBasisChange.basisAdjustment = 0;
  assert.throws(() => buildValuationSchedule(tampered, [document(1, c1)]), /valuation basis disclosure is inconsistent/);
  const undisclosed = structuredClone(document(2, c2));
  delete undisclosed.payload.valuationSnapshot.cells[0].valuationBasisChange;
  assert.throws(() => buildValuationSchedule(undisclosed, [document(1, c1)]), /previous certification does not reconcile to locked history/);
});

// ------------------------------------------------------------------ P1-2 prior evidence

test('P1-2 Codex reproduction: frozen gross £500 with a conflicting £900 cell value does not produce an accepted −£300', () => {
  const c1 = valueOk(matrixOf([['P1', 1000]]), pct('P1', 50), []);
  const forged = lock(1, c1);
  forged.valuationSnapshot.cells[0].thisCertificateValue = 900;
  const live = value(matrixOf([['P1', 1000]]), pct('P1', 10), [forged]);
  assert.equal(live.ok, false);
  assert.match(live.errors[0], /locked certification history for this work is contradictory: the frozen item values on Locked certificate 1 do not reconcile to its frozen ordered-work gross of £500\.00/);
  assert.doesNotMatch(JSON.stringify(live.errors), /-300/);

  // Internally consistent forgery (cell, totals and record all £900) is still unsupported:
  // 50% of £1,000.00 is £500.00.
  const consistent = structuredClone(forged);
  Object.assign(consistent, { grossValue: 900, matrixGross: 900 });
  Object.assign(consistent.valuationSnapshot.totals, { matrixGrossThisCertificate: 900, grossWorksThisCertificate: 900 });
  const again = value(matrixOf([['P1', 1000]]), pct('P1', 10), [consistent]);
  assert.equal(again.ok, false);
  assert.match(again.errors[0], /frozen value of £900\.00 on Locked certificate 1 is not supported .* \(£500\.00 expected\)/);

  // A snapshot that disagrees with its locked record is contradictory.
  const record = structuredClone(lock(1, c1));
  record.matrixGross = 900;
  assert.match(value(matrixOf([['P1', 1000]]), pct('P1', 10), [record]).errors[0], /frozen ordered-work gross on Locked certificate 1 differs from its locked certificate record/);
});

test('P1-2 duplicates: identical duplicates count once; conflicting duplicates are contradictory', () => {
  const c1 = valueOk(matrixOf([['P1', 1000]]), pct('P1', 50), []);
  const identical = priorCertifiedEvidence([lock(1, c1), lock(1, c1)], 'P1', 'Gates', { contractValue: 1000 });
  assert.deepEqual([identical.status, identical.previousCertifiedValue], ['trusted', 500]);
  const other = lock(1, c1);
  other.valuationSnapshot.cells[0].correctionReason = 'altered';
  const conflicting = priorCertifiedEvidence([lock(1, c1), other], 'P1', 'Gates', { contractValue: 1000 });
  assert.deepEqual([conflicting.status, conflicting.reason], ['contradictory', 'Locked certificate 1 has conflicting duplicate records']);
  const duplicateCell = lock(1, c1);
  duplicateCell.valuationSnapshot.cells.push({ ...duplicateCell.valuationSnapshot.cells[0] });
  assert.equal(priorCertifiedEvidence([duplicateCell], 'P1', 'Gates', { contractValue: 1000 }).status, 'contradictory');
  assert.equal(priorCertifiedEvidence([{ ...lock(1, c1), certificateNumber: null }], 'P1', 'Gates', { contractValue: 1000 }).status, 'contradictory');
});

test('P1-2 mixed valid and invalid history: only the affected identity is contained', () => {
  const c1 = valueOk(matrixOf([['P1', 1000], ['P2', 1000]]), { ...pct('P1', 50), ...pct('P2', 50) }, []);
  // Certificate 2 frozen only P2, with an unsupported £900 that reconciles to its own gross.
  const c2 = { certificateNumber: 2, status: 'locked', grossValue: 900, matrixGross: 900, retention: 0, progress: {},
    valuationSnapshot: { roundingVersion: 'cumulative_entitlement_v1', totals: { matrixGrossThisCertificate: 900, grossWorksThisCertificate: 900 },
      cells: [{ ...cellOf(c1, 'P2'), previousCumulativePct: 50, thisCertificatePct: 10, cumulativePct: 60, thisCertificateValue: 900 }] } };
  const history = [lock(1, c1), c2];
  // P1 is unaffected: 60% of £1,000 = £600.00 less £500.00 actually certified = £100.00.
  const live = valueOk(matrixOf([['P1', 1000], ['P2', 1000]]), pct('P1', 10), history);
  assert.equal(cellOf(live, 'P1').thisCertificateValue, 100);
  assert.equal(cellOf(live, 'P2').priorEvidenceIssue.status, 'contradictory');
  const blocked = value(matrixOf([['P1', 1000], ['P2', 1000]]), pct('P2', 10), history);
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /^Plot P2 \/ Gates: The locked certification history for this work is contradictory/);
});

test('P1-2 legitimate legacy rounding evidence is trusted and its drift recovered, not treated as contradiction', () => {
  // v1 (pre-077) history: 504.59, −252.29, +252.30 — each movement rounded on its own.
  const v1 = [[100, 504.59], [-50, -252.29], [50, 252.30]].map(([move, amount], index) => ({
    certificateNumber: index + 1, status: 'locked', grossValue: amount, matrixGross: amount, retention: 0, progress: {},
    valuationSnapshot: { totals: { matrixGrossThisCertificate: amount, grossWorksThisCertificate: amount },
      cells: [{ plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, thisCertificatePct: move, thisCertificateValue: amount, ...(move < 0 ? { correctionReason: 'Correction' } : {}) }] },
  }));
  const evidence = priorCertifiedEvidence(v1, 'P1', 'Gates', { contractValue: 504.59 });
  assert.deepEqual([evidence.status, evidence.previousCertifiedValue, evidence.basisChangedFrom], ['trusted', 504.60, null]);
  // −50%: entitlement £252.30 less £504.60 actually certified = −£252.30; no basis disclosure.
  const cell = cellOf(valueOk(matrixOf([['P1', 504.59]]), pct('P1', -50, 'Correction'), v1), 'P1');
  assert.deepEqual([cell.thisCertificateValue, cell.previousCertifiedValue, 'valuationBasisChange' in cell], [-252.30, 504.60, false]);
});

// ------------------------------------------------------------------ P1-3 attribution

const codeLines = (...codes) => codes.map((code) => ({ lineKind: 'financial', costCodeKey: code, costCodeId: `id-${code}`, costCode: `${code} — Works`, netValue: 100000 }));
function mixed(overrides = {}) {
  return {
    layout: 'plot-stage', valuationModel: 2,
    stages: ['Foundations', 'Oversites'], stageIds: ['st-found', 'st-over'], stageCostCodes: ['5110', '5120'],
    plots: [{ id: 'plot-1', label: 'Plot 1', values: [5000, 4000] }],
    items: [
      { id: 'wearing', label: 'Roads wearing course', basis: 'percent', value: 20000, costCode: '5510' },
      { id: 'storm', label: 'Sewers storm', basis: 'percent', value: 15000, costCode: '5520' },
      { id: 'topsoil', label: 'Topsoil', basis: 'quantity', unit: 'm³', quantity: 2500, rate: 20, costCode: '5580' },
      { id: 'drainage', label: 'Plot drainage', basis: 'stages', costCode: '5530', stages: [{ id: 'dr-1', label: 'First fix', value: 7500 }] },
    ],
    ...overrides,
  };
}
const allCodes = codeLines('5110', '5120', '5510', '5520', '5530', '5580');
const items = (patch) => mixed().items.map((item) => (patch[item.id] ? { ...item, ...patch[item.id] } : item));
const entries = (...list) => Object.assign({}, ...list.map(([plotId, stageKey, field, move, reason]) => ({
  [buildCellId(plotId, stageKey)]: { plotId, stageKey, [field]: move, ...(reason ? { correctionReason: reason } : {}) },
})));
function certifiedHistory(...progressList) {
  const context = { contract: true, contractLines: allCodes };
  const locked = [];
  for (const progress of progressList) locked.push(lock(locked.length + 1, valueOk(mixed(), progress, locked, context)));
  return locked;
}

test('P1-3 Codex reproduction: a certified 5510 identity cannot be reassigned to 5520 by matrix save', () => {
  const locked = certifiedHistory(entries(['item:wearing', 'whole', 'thisCertificatePct', 10]));
  const errors = protectCertifiedHistory({ existing: mixed(), next: mixed({ items: items({ wearing: { costCode: '5520' } }) }), lockedCertificates: locked, contractLines: allCodes });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^Roads wearing course \/ % complete: this work was certified against cost code 5510 — Works and cannot be attributed to 5520 — Works\. Certified work cannot be reallocated between cost codes/);
});

test('P1-3 every valuation method, explicit and inherited attribution, and corrected-to-zero history are protected', () => {
  const locked = certifiedHistory(
    entries(['plot-1', 'st-found', 'thisCertificatePct', 100], ['item:topsoil', 'whole', 'thisCertificateQuantity', 100], ['item:drainage', 'dr-1', 'thisCertificatePct', 50], ['item:wearing', 'whole', 'thisCertificatePct', 10]),
    entries(['item:wearing', 'whole', 'thisCertificatePct', -10, 'Overvalued']),
  );
  const check = (next, lines = allCodes) => protectCertifiedHistory({ existing: mixed(), next, lockedCertificates: locked, contractLines: lines });
  assert.match(check(mixed({ stageCostCodes: ['5120', '5120'] }))[0], /^Plot 1 \/ Foundations: this work was certified against cost code 5110/);
  assert.match(check(mixed({ items: items({ topsoil: { costCode: '5510' } }) }))[0], /^Topsoil \/ Measured \(m³\): this work was certified against cost code 5580/);
  assert.match(check(mixed({ items: items({ drainage: { stages: [{ id: 'dr-1', label: 'First fix', value: 7500, costCode: '5520' }] } }) }))[0], /^Plot drainage \/ First fix: this work was certified against cost code 5530/);
  // Wearing course was certified then corrected to zero: still protected.
  assert.match(check(mixed({ items: items({ wearing: { costCode: '5520' } }) }))[0], /certified against cost code 5510/);
  // Inherited attribution: removing the declared code makes the item inherit; with several
  // order codes it is ambiguous, and with only 5520 on the order it would inherit 5520.
  assert.match(check(mixed({ items: items({ wearing: { costCode: '' } }) }))[0], /certified against cost code 5510 — Works and must keep that cost code/);
  assert.match(check(mixed({ items: items({ wearing: { costCode: '' } }) }), codeLines('5520'))
    .find((message) => message.startsWith('Roads wearing course')), /cannot be attributed to 5520 — Works/);

  // Uncertified identities may be reassigned; renames and reorders keep identity and code.
  assert.deepEqual(check(mixed({ items: items({ storm: { costCode: '5510' } }) })), []);
  const renamed = mixed({
    stages: ['Oversites (rev B)', 'Foundations (rev B)'], stageIds: ['st-over', 'st-found'], stageCostCodes: ['5120', '5110'],
    plots: [{ id: 'plot-1', label: 'House 1', values: [4000, 5000] }],
    items: [...items({ wearing: { label: 'Wearing course (rev B)' } })].reverse(),
  });
  assert.deepEqual(check(renamed), []);
  // Labels are display only: the same canonical code in label form is not a reassignment.
  assert.deepEqual(check(mixed({ items: items({ wearing: { costCode: '5510 — Roads' } }) })), []);
});

test('P1-3 valuation: reattribution through changed order lines blocks movement; scope stays under the certified code', () => {
  const single = (code) => ({ contract: true, contractLines: [{ lineKind: 'financial', costCodeKey: code, costCodeId: `id-${code}`, costCode: code, netValue: 2000 }] });
  const legacyLayout = matrixOf([['P1', 1000], ['P2', 1000]]);
  const history = [lock(1, valueOk(legacyLayout, pct('P1', 50), [], single('5510')))];
  // The package's order lines now carry only 5520: P1 would inherit 5520.
  const blocked = value(legacyLayout, pct('P1', 10), history, single('5520'));
  assert.equal(blocked.ok, false);
  assert.match(blocked.errors[0], /^Plot P1 \/ Gates: this work was certified against cost code 5510 and cannot be attributed to 5520/);
  const unmoved = valueOk(legacyLayout, pct('P2', 10), history, single('5520'));
  assert.deepEqual([cellOf(unmoved, 'P1').costCodeKey, cellOf(unmoved, 'P1').attributionConflict], ['5510', { certifiedCostCode: '5510', currentCostCode: '5520' }]);
  assert.equal(cellOf(unmoved, 'P2').costCodeKey, '5520');
});
