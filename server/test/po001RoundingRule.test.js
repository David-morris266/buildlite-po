// PO-001 Slice 4 — cumulative-entitlement rounding (cumulative_entitlement_v1).
// Pure engine and document-schedule tests: no database, no hosted access. Expected values are
// independent literals worked by hand from the product-owner rule:
//   movement value = round(contract × cumulative) − actual frozen value previously certified
//   for the same stable identity; a zero movement certifies nothing.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildLiveValuation } = require('../services/paymentCertificateFinancials');
const { buildValuationSchedule } = require('../services/paymentCertificateValuationSchedule');
const { buildCellId } = require('../services/paymentCertificateCellIdentity');
const { CURRENT_ROUNDING_VERSION, ROUNDING_VERSIONS } = require('../services/paymentCertificateCalculations');

const POS = [{ totals: { vatRate: 0 }, vatRateDefault: 0, retentionRateDefault: 0.05 }];
const legacyMatrix = (value) => ({ layout: 'plot-stage', stages: ['Gates'], plots: [{ id: 'P1', label: 'Plot 1', values: [value] }] });
const pctEntry = (move, reason = 'Correction') => ({
  [buildCellId('P1', 'Gates')]: { plotId: 'P1', stageKey: 'Gates', thisCertificatePct: move, ...(move < 0 ? { correctionReason: reason } : {}) },
});
const sum = (list) => Math.round(list.reduce((total, value) => total + Math.round(value * 100), 0)) / 100;

// Locked history built only from frozen snapshot cells (as stored), so the engine is shown to
// read actual frozen consumption rather than recompute history. Production-shaped: each
// certificate's frozen ordered-work gross agrees with its locked record; v1 history carries
// no rounding version (as stored before migration 077).
function lockedFrom(number, cells, roundingVersion = null) {
  const gross = sum(cells.map((cell) => cell.thisCertificateValue));
  return {
    certificateNumber: number, status: 'locked', grossValue: gross, matrixGross: gross, retention: 0,
    valuationSnapshot: { ...(roundingVersion ? { roundingVersion } : {}), totals: { matrixGrossThisCertificate: gross, grossWorksThisCertificate: gross }, cells },
  };
}
function frozenHistory(cells) {
  return cells.map((cell, index) => lockedFrom(index + 1, [cell]));
}
const lockLive = (number, live) => lockedFrom(number, live.cells, live.roundingVersion);

function valueOne(matrix, progress, locked) {
  const live = buildLiveValuation({ matrix, progress, lockedCertificates: locked, pos: POS, commercialLines: [] });
  assert.equal(live.ok, true, JSON.stringify(live.errors));
  return live;
}

// Run a sequence of percentage movements through the live engine, freezing each result.
function cycle(contractValue, moves, history = []) {
  const locked = [...history];
  const values = [];
  for (const move of moves) {
    const live = valueOne(legacyMatrix(contractValue), pctEntry(move), locked);
    const cell = live.cells[0];
    values.push(cell.thisCertificateValue);
    locked.push(lockLive(locked.length + 1, live));
  }
  return { values, locked };
}

test('version: new certificates are valued and stamped under cumulative_entitlement_v1', () => {
  assert.equal(CURRENT_ROUNDING_VERSION, 'cumulative_entitlement_v1');
  assert.equal(ROUNDING_VERSIONS.cellMovement, 'cell_movement_v1');
  const live = valueOne(legacyMatrix(504.59), pctEntry(100), []);
  assert.equal(live.roundingVersion, 'cumulative_entitlement_v1');
});

test('Boundary Fencing £504.59: repeated correction and recertification has no penny gain or loss', () => {
  const { values, locked } = cycle(504.59, [100, -50, 50, -50, 50, -50, 50]);
  assert.deepEqual(values, [504.59, -252.29, 252.29, -252.29, 252.29, -252.29, 252.29]);
  assert.equal(sum(values.slice(0, 3)), 504.59);
  assert.equal(sum(values.slice(0, 5)), 504.59);
  assert.equal(sum(values), 504.59);
  assert.equal(sum(values.slice(0, 2)), 252.30, 'at 50% the certified total equals the rounded entitlement £252.30');
  const last = locked.at(-1).valuationSnapshot.cells[0];
  assert.deepEqual([last.previousValue, last.thisCertificateValue, last.certifiedToDateValue, last.remainingValue], [252.30, 252.29, 504.59, 0]);
  assert.equal('previousCertifiedValue' in last, false, 'no drift to recover: cell shape unchanged');
});

test('legacy history locked under cell_movement_v1 is read as frozen; the next movement recovers the drift', () => {
  // Historic v1 movements: 504.59, −252.29, +252.30 (actual total £504.60 at 100%).
  const v1 = [
    { plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 0, thisCertificatePct: 100, cumulativePct: 100, previousValue: 0, thisCertificateValue: 504.59, certifiedToDateValue: 504.59 },
    { plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 100, thisCertificatePct: -50, cumulativePct: 50, previousValue: 504.59, thisCertificateValue: -252.29, certifiedToDateValue: 252.30 },
    { plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 50, thisCertificatePct: 50, cumulativePct: 100, previousValue: 252.30, thisCertificateValue: 252.30, certifiedToDateValue: 504.59 },
  ];
  const history = frozenHistory(v1);
  const before = JSON.stringify(history);
  const { values, locked } = cycle(504.59, [-50, 50], history);
  assert.deepEqual(values, [-252.30, 252.29]);
  assert.equal(sum([...v1.map((c) => c.thisCertificateValue), ...values]), 504.59);
  const recovery = locked[3].valuationSnapshot.cells[0];
  assert.deepEqual([recovery.previousValue, recovery.previousCertifiedValue, recovery.certifiedToDateValue], [504.59, 504.60, 252.30]);
  assert.equal(JSON.stringify(history), before, 'locked history is not rewritten');

  // A v1 history ending at 50% with drift (504.59 − 252.29 + 252.30 − 252.29 = £252.31).
  const at50 = frozenHistory([...v1, { ...v1[1], previousCumulativePct: 100, thisCertificateValue: -252.29 }]);
  const recertify = cycle(504.59, [50], at50);
  assert.deepEqual(recertify.values, [252.28]);
  assert.equal(sum([504.59, -252.29, 252.30, -252.29, 252.28]), 504.59);
});

test('zero movement certifies nothing even where historic drift exists', () => {
  const history = frozenHistory([
    { plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, thisCertificatePct: 100, thisCertificateValue: 504.59 },
    { plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, thisCertificatePct: -50, thisCertificateValue: -252.29 },
    { plotId: 'P1', plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, thisCertificatePct: 50, thisCertificateValue: 252.30 },
  ]);
  const live = valueOne(legacyMatrix(504.59), {}, history);
  assert.deepEqual([live.cells[0].thisCertificateValue, live.totals.grossWorksThisCertificate], [0, 0]);
});

test('S21 independent per-cell rounding is preserved: three £33,333.33 cells at 50% = £50,000.01', () => {
  const matrix = { layout: 'plot-stage', stages: ['Works'], plots: ['a', 'b', 'c'].map((id) => ({ id, label: id, values: [33333.33] })) };
  const progress = Object.assign({}, ...['a', 'b', 'c'].map((id) => ({ [buildCellId(id, 'Works')]: { plotId: id, stageKey: 'Works', thisCertificatePct: 50 } })));
  const live = valueOne(matrix, progress, []);
  assert.deepEqual(live.cells.map((cell) => cell.thisCertificateValue), [16666.67, 16666.67, 16666.67]);
  assert.equal(live.totals.grossWorksThisCertificate, 50000.01);
});

test('measured quantity × rate: 10.5 m → 10 m → 10.5 m at £0.25 has no penny drift', () => {
  const matrix = {
    layout: 'plot-stage', valuationModel: 2, stages: [], stageIds: [], plots: [],
    items: [{ id: 'pond', label: 'Pond fencing', basis: 'quantity', unit: 'm', quantity: 20, rate: 0.25, costCode: '5545' }],
  };
  const context = { contract: true, contractLines: [{ lineKind: 'financial', costCodeKey: '5545', costCodeId: 'code-5545', costCode: '5545', netValue: 5 }] };
  const locked = [];
  const values = [];
  for (const [move, reason] of [[10.5], [-0.5, 'Remeasured'], [0.5]]) {
    const progress = { [buildCellId('item:pond', 'whole')]: { plotId: 'item:pond', stageKey: 'whole', thisCertificateQuantity: move, ...(reason ? { correctionReason: reason } : {}) } };
    const live = buildLiveValuation({ matrix, progress, lockedCertificates: locked, pos: POS, commercialLines: [], valuationContext: context });
    assert.equal(live.ok, true, JSON.stringify(live.errors));
    values.push(live.cells[0].thisCertificateValue);
    locked.push(lockLive(locked.length + 1, live));
  }
  // round(2.625) = 2.63; 10 m entitlement 2.50 − 2.63 = −0.13; 10.5 m 2.63 − 2.50 = +0.13.
  assert.deepEqual(values, [2.63, -0.13, 0.13]);
  assert.equal(sum(values), 2.63);
});

// The changed-basis and missing-evidence cases (Codex P1-1) are covered in
// po001CommercialIntegrity.test.js: the actual previously certified value is never replaced
// by a previous entitlement recalculated at a revised basis.

test('retention and net payment follow the reconciled movement across a correction cycle', () => {
  const { locked } = cycle(504.59, [100, -50]);
  const live = valueOne(legacyMatrix(504.59), pctEntry(50), locked.map((c) => ({ ...c, retention: c === locked[0] ? 25.23 : -12.61 })));
  // Cumulative gross 504.59 − 252.29 + 252.29 = 504.59; retention held round(504.59 × 5%) = 25.23;
  // previously held 25.23 − 12.61 = 12.62, so movement +12.61; net 252.29 − 12.61 = 239.68.
  assert.deepEqual([live.totals.grossWorksThisCertificate, live.totals.retention, live.totals.netPayment], [252.29, 12.61, 239.68]);
});

// ------------------------------------------------------------------ document schedule bridge

const evidence = { variationAssessments: [], paymentDiscoveredItems: [], issuedVoLines: [] };
function documentCertificate(number, cell, roundingVersion) {
  return {
    id: `cert${number}`, status: 'locked', certificate_number: number, gross_value: cell.thisCertificateValue,
    payload: { valuationSnapshot: { cells: [{ plotLabel: 'Plot 1', stageLabel: 'Gates', ...cell }], ...(roundingVersion ? { roundingVersion } : {}) }, commercialLines: [], sourceAuthoritySnapshot: { evidence } },
  };
}

test('document schedule verifies v1 history and the v2 drift recovery, with an explicit bridge', () => {
  const v1 = [
    { plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 0, thisCertificatePct: 100, previousValue: 0, thisCertificateValue: 504.59, certifiedToDateValue: 504.59 },
    { plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 100, thisCertificatePct: -50, previousValue: 504.59, thisCertificateValue: -252.29, certifiedToDateValue: 252.30 },
    { plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 50, thisCertificatePct: 50, previousValue: 252.30, thisCertificateValue: 252.30, certifiedToDateValue: 504.59 },
  ].map((cell, index) => documentCertificate(index + 1, cell));
  const recovery = documentCertificate(4, { plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 100, thisCertificatePct: -50, previousValue: 504.59, previousCertifiedValue: 504.60, thisCertificateValue: -252.30, certifiedToDateValue: 252.30 }, 'cumulative_entitlement_v1');
  const schedule = buildValuationSchedule(recovery, v1);
  assert.equal(schedule.available, true);
  assert.deepEqual(schedule.totals, { previousCertified: 504.60, thisCertificate: -252.30, certifiedToDate: 252.30 });
  const ordered = schedule.rows.find((row) => row.kind === 'Ordered works');
  assert.deepEqual([ordered.previousCertified, ordered.thisCertificate, ordered.certifiedToDate], [504.59, -252.30, 252.30]);

  // A tampered movement or frozen previous consumption is refused, never bridged.
  const wrong = structuredClone(recovery);
  wrong.payload.valuationSnapshot.cells[0].thisCertificateValue = -252.29;
  wrong.gross_value = -252.29;
  assert.throws(() => buildValuationSchedule(wrong, v1), /frozen engine rounding convention/);
  const forged = structuredClone(recovery);
  forged.payload.valuationSnapshot.cells[0].previousCertifiedValue = 504.61;
  forged.payload.valuationSnapshot.cells[0].thisCertificateValue = -252.31;
  forged.gross_value = -252.31;
  assert.throws(() => buildValuationSchedule(forged, v1), /does not reconcile to locked history/);

  // A v2 recertification in steady state needs no bridge.
  const recert = documentCertificate(5, { plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, previousCumulativePct: 50, thisCertificatePct: 50, previousValue: 252.30, thisCertificateValue: 252.29, certifiedToDateValue: 504.59 }, 'cumulative_entitlement_v1');
  const steady = buildValuationSchedule(recert, [...v1, recovery]);
  assert.equal(steady.available, true);
  assert.deepEqual(steady.totals, { previousCertified: 252.30, thisCertificate: 252.29, certifiedToDate: 504.59 });
  assert.equal(steady.rows.some((row) => row.kind === 'Matrix rounding reconciliation'), false);
});
