// PO-001 Slice 4: pure tests for mixed valuation (no database). Expected values are
// hand-calculated literals.
const test = require('node:test');
const assert = require('node:assert/strict');
const measured = require('../services/measuredValuation');
const { validatePlotStageMatrix } = require('../services/orderMatrixValidation');
const { buildValuationSchedule } = require('../services/paymentCertificateValuationSchedule');

const mixedBody = (overrides = {}) => ({
  layout: 'plot-stage', valuationModel: 2, stages: ['Posts'], stageIds: ['st-posts'],
  plots: [{ id: 'P1', label: 'Plot 1', values: [500] }],
  items: [{ id: 'pond', label: 'Pond fencing', basis: 'quantity', unit: 'm', quantity: 200, rate: 40 }],
  ...overrides,
});

test('legacy matrix bodies validate exactly as before and carry no extension', () => {
  const legacy = validatePlotStageMatrix({ layout: 'plot-stage', stages: ['Posts'], plots: [{ id: 'P1', label: 'Plot 1', values: [500] }] });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.mixed, false);
  assert.deepEqual(Object.keys(legacy.normalized.payload).sort(), ['jobId', 'plots', 'projectLabel', 'stages', 'supplierId', 'supplierLabel']);
  const noPlots = validatePlotStageMatrix({ layout: 'plot-stage', stages: ['Posts'], plots: [] });
  assert.match(noPlots.errors.join(' '), /plots must contain at least one plot/);
});

test('mixed matrix: items without plots, derived quantity value and stable identities', () => {
  const result = validatePlotStageMatrix(mixedBody({ stages: [], stageIds: [], plots: [] }));
  assert.equal(result.ok, true, result.errors.join(' '));
  assert.equal(result.mixed, true);
  // 200 m × £40 = £8,000, derived from the agreed rate, never typed separately.
  assert.deepEqual(result.normalized.payload.items, [{ id: 'pond', label: 'Pond fencing', basis: 'quantity', costCode: '', unit: 'm', quantity: 200, rate: 40, value: 8000 }]);
  const indexed = measured.indexMixedMatrixCells({ ...result.normalized.payload, layout: 'plot-stage' });
  assert.deepEqual(indexed.cells.map((cell) => [cell.plotKey, cell.stageKey, cell.basis, cell.contractValue]), [['item:pond', 'whole', 'quantity', 8000]]);
});

test('mixed matrix validation rejects incomplete identity and terms', () => {
  const cases = [
    [mixedBody({ stageIds: [] }), /stageIds must give one stable identity/],
    [mixedBody({ stages: ['A', 'B'], stageIds: ['x', 'x'], plots: [{ id: 'P1', label: 'P1', values: [1, 2] }] }), /stageIds must be unique/],
    [mixedBody({ plots: [{ id: 'item:P1', label: 'P1', values: [1] }] }), /must not begin with "item:"/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'percent', value: 1 }, { id: 'a', label: 'B', basis: 'percent', value: 1 }] }), /duplicate item identity "a"/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'lump', value: 1 }] }), /basis must be percent, quantity or stages/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'quantity', unit: 'm', quantity: 0, rate: 40 }] }), /positive contract quantity/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'quantity', unit: 'm', quantity: -5, rate: 40 }] }), /positive contract quantity/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'quantity', unit: 'm', quantity: 5, rate: 40.12345 }] }), /up to 4 decimal places/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'percent', value: -1 }] }), /zero or more/],
    [mixedBody({ items: [{ id: 'a', label: 'A', basis: 'stages', stages: [] }] }), /agreed work stages/],
    [mixedBody({ valuationModel: 3 }), /valuationModel must be 2/],
  ];
  for (const [body, pattern] of cases) {
    const result = validatePlotStageMatrix(body);
    assert.equal(result.ok, false);
    assert.match(result.errors.join(' '), pattern);
  }
});

test('quantity × rate: independent movement rounding and cumulative bounds', () => {
  // Fencing: 120 m → 110 m at £40 = −£400; 110 m → 150 m = +£1,600.
  assert.deepEqual(
    measured.calculateQuantityCellValues({ previousQuantity: 120, thisCertificateQuantity: -10, contractQuantity: 200, rate: 40, contractValue: 8000 }),
    { previousQuantity: 120, thisCertificateQuantity: -10, cumulativeQuantity: 110, contractQuantity: 200, rate: 40, previousValue: 4800, thisCertificateValue: -400, certifiedToDateValue: 4400, remainingValue: 3600 });
  assert.equal(measured.calculateQuantityCellValues({ previousQuantity: 110, thisCertificateQuantity: 40, contractQuantity: 200, rate: 40, contractValue: 8000 }).thisCertificateValue, 1600);
  assert.equal(measured.validateQuantityMovement({ previousQuantity: 120, thisCertificateQuantity: 80, contractQuantity: 200 }).valid, true);
  assert.match(measured.validateQuantityMovement({ previousQuantity: 120, thisCertificateQuantity: 80.5, contractQuantity: 200, unit: 'm' }).errors[0], /exceed the contract quantity of 200 m.*Variation Account/);
  assert.match(measured.validateQuantityMovement({ previousQuantity: 120, thisCertificateQuantity: -120.5, contractQuantity: 200 }).errors[0], /below zero/);
  assert.equal(measured.sumPreviousQuantity([120, -10, 40]), 150);
});

const lines = (entries) => entries.map(([code, value, lineNumber = 1, po = 'S1']) => ({ poNumber: po, lineNumber, lineKind: 'financial', costCodeId: `id-${code}`, costCode: `${code} — X`, costCodeKey: code, netValue: value }));
const cells = (entries) => entries.map(([id, code, value]) => ({ cellId: id, plotKey: `item:${id}`, stageKey: 'whole', plotLabel: id, stageLabel: '% complete', declaredCostCode: code, contractValue: value }));

test('reconciliation: per code and in total; a zero total never hides offsets; acceptance is evidence-bound', () => {
  const orderLines = lines([['5510', 450000, 1], ['5520', 350000, 2]]);
  const matrixCells = cells([['roads', '5510', 455000], ['sewers', '5520', 345000]]);
  const base = measured.reconcileMatrix({ cells: matrixCells, contractLines: orderLines, matrixId: 'm1', matrixVersion: 3 });
  assert.equal(base.totals.variance, 0);
  assert.equal(base.ready, false);
  assert.deepEqual(base.codes.map((code) => [code.costCodeKey, code.variance, code.status]), [['5510', 5000, 'variance'], ['5520', -5000, 'variance']]);

  const acceptance = { matrixId: 'm1', matrixVersion: 3, orderLineFingerprint: base.orderLineFingerprint, costCodeId: 'id-5510', variance: 5000, reason: 'Breakdown', acceptedAt: '2026-12-02T10:00:00Z' };
  const accepted = measured.reconcileMatrix({ cells: matrixCells, contractLines: orderLines, matrixId: 'm1', matrixVersion: 3, acceptances: [acceptance] });
  assert.deepEqual(accepted.codes.map((code) => code.status), ['accepted', 'variance']);

  // A new matrix version, a changed order-line set or a changed variance lapses it.
  const newVersion = measured.reconcileMatrix({ cells: matrixCells, contractLines: orderLines, matrixId: 'm1', matrixVersion: 4, acceptances: [acceptance] });
  assert.deepEqual([newVersion.codes[0].status, newVersion.codes[0].previousAcceptanceLapsed], ['variance', true]);
  const changedLines = lines([['5510', 450000, 1], ['5520', 350000, 2], ['5520', 0, 3]]);
  assert.notEqual(measured.orderLineFingerprint(changedLines), base.orderLineFingerprint);
  assert.equal(measured.reconcileMatrix({ cells: matrixCells, contractLines: changedLines, matrixId: 'm1', matrixVersion: 3, acceptances: [acceptance] }).codes[0].status, 'variance');
  const changedVariance = measured.reconcileMatrix({ cells: cells([['roads', '5510', 456000], ['sewers', '5520', 345000]]), contractLines: orderLines, matrixId: 'm1', matrixVersion: 3, acceptances: [acceptance] });
  assert.equal(changedVariance.codes[0].status, 'variance');
  // The fingerprint does not depend on line order.
  assert.equal(measured.orderLineFingerprint([...orderLines].reverse()), base.orderLineFingerprint);
});

test('attribution: a single-code order needs no selection; several codes require one of the order\'s codes', () => {
  const single = measured.attributeCells(cells([['a', '', 10]]), measured.orderLineCodes(lines([['5545', 10]])));
  assert.equal(single[0].costCodeKey, '5545');
  const multi = measured.attributeCells(cells([['a', '', 10], ['b', '5520 — Sewers', 10], ['c', '9999', 10]]), measured.orderLineCodes(lines([['5510', 10, 1], ['5520', 10, 2]])));
  assert.deepEqual(multi.map((cell) => [cell.costCodeKey, cell.attributionIssue || null]), [[null, 'ambiguous'], ['5520', null], [null, 'code-not-on-order']]);
});

test('certified history protects identities, basis and frozen rate; rename and reorder are free', () => {
  const existing = { layout: 'plot-stage', ...validatePlotStageMatrix(mixedBody()).normalized.payload };
  const locked = [{ certificateNumber: 1, valuationSnapshot: { cells: [
    { plotKey: 'item:pond', stageKey: 'whole', basis: 'quantity', thisCertificateQuantity: 120, rate: 40, unit: 'm', plotLabel: 'Pond fencing', stageLabel: 'Measured (m)' },
    { plotKey: 'P1', stageKey: 'st-posts', basis: 'plot_stage', thisCertificatePct: 100, plotLabel: 'Plot 1', stageLabel: 'Posts' },
  ] } }];
  const next = (overrides) => ({ layout: 'plot-stage', ...validatePlotStageMatrix(mixedBody(overrides)).normalized.payload });
  assert.deepEqual(measured.protectCertifiedHistory({ existing, next: next({ stages: ['Post & rail'], items: [{ id: 'pond', label: 'Pond (rev B)', basis: 'quantity', unit: 'm', quantity: 250, rate: 40 }] }), lockedCertificates: locked }), []);
  assert.match(measured.protectCertifiedHistory({ existing, next: next({ items: [{ id: 'pond', label: 'Pond', basis: 'quantity', unit: 'm', quantity: 200, rate: 42 }] }), lockedCertificates: locked }).join(' '), /rate and unit are frozen/);
  assert.match(measured.protectCertifiedHistory({ existing, next: next({ items: [{ id: 'pond', label: 'Pond', basis: 'quantity', unit: 'm', quantity: 100, rate: 40 }] }), lockedCertificates: locked }).join(' '), /below the 120 m already certified/);
  assert.match(measured.protectCertifiedHistory({ existing, next: next({ items: [{ id: 'pond', label: 'Pond', basis: 'percent', value: 8000 }] }), lockedCertificates: locked }).join(' '), /valuation method cannot be changed/);
  assert.match(measured.protectCertifiedHistory({ existing, next: next({ stageIds: ['st-new'] }), lockedCertificates: locked }).join(' '), /Plot 1 \/ Posts has certified progress and cannot be removed/);
  assert.deepEqual(measured.protectCertifiedHistory({ existing, next: next({ items: [] , plots: [] , stages: [], stageIds: [] }), lockedCertificates: [] }), [], 'no history: anything may change');
});

// Frozen schedule verification of quantity cells. Rate £0.125 makes the rounding bridge
// visible: 1 unit = round(0.125) = £0.13 per movement, 2 units cumulative = £0.25.
function quantityCertificate(number, { previousQuantity, previousValue, thisValue, toDate }) {
  const cell = { plotKey: 'item:pond', plotLabel: 'Pond fencing', stageKey: 'whole', stageLabel: 'Measured (m)', basis: 'quantity', unit: 'm', rate: 0.125,
    contractValue: 1.25, contractQuantity: 10, previousQuantity, thisCertificateQuantity: 1, cumulativeQuantity: previousQuantity + 1,
    previousValue, thisCertificateValue: thisValue, certifiedToDateValue: toDate };
  return { id: `c${number}`, status: 'locked', certificate_number: number, gross_value: thisValue,
    payload: { valuationSnapshot: { cells: [cell] }, commercialLines: [], sourceAuthoritySnapshot: { evidence: { variationAssessments: [], paymentDiscoveredItems: [], issuedVoLines: [] } } } };
}

test('frozen schedule verifies measured quantity cells with the same independent rounding', () => {
  const c1 = quantityCertificate(1, { previousQuantity: 0, previousValue: 0, thisValue: 0.13, toDate: 0.13 });
  const c2 = quantityCertificate(2, { previousQuantity: 1, previousValue: 0.13, thisValue: 0.13, toDate: 0.25 });
  const schedule = buildValuationSchedule(c2, [c1]);
  assert.equal(schedule.available, true, schedule.message);
  // Current certification is the rounded movement; the 1p bridge reconciles the
  // independently rounded cumulative column to locked gross as presentation only.
  assert.deepEqual(schedule.rows.map((row) => [row.kind, row.previousCertified, row.thisCertificate, row.certifiedToDate]),
    [['Ordered works', 0.13, 0.13, 0.25], ['Matrix rounding reconciliation', 0, 0, 0.01]]);
  assert.deepEqual(schedule.totals, { previousCertified: 0.13, thisCertificate: 0.13, certifiedToDate: 0.26 });
  const tampered = quantityCertificate(1, { previousQuantity: 0, previousValue: 0, thisValue: 0.14, toDate: 0.13 });
  assert.throws(() => buildValuationSchedule(c2, [tampered]), /measured figures differ/);
});
