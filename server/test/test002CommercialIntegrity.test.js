// TEST-002 Commercial Integrity Acceptance Programme (PO-001 Slices 0–1).
// Production functions produce the actual values; expected values are the independent
// hand-calculated literals in fixtures/test002ExpectedResults.js. Scenarios that need
// later-slice functionality are registered as todo with their slice and are not run.
const test = require('node:test');
const assert = require('node:assert/strict');
const { SCENARIOS, ORDER_BY_CODE, BUDGET_BY_CODE } = require('./fixtures/test002ExpectedResults');
const { ATTRIBUTION_MODES, attributeCommitment, attributeCertificate, amountOf } = require('../services/costCodeAttribution');
const { TEST002_CLIENT_ID, TEST002_COST_CODE_MASTER } = require('./fixtures/test002ExpectedResults');
const { buildCertificateWorksTotals } = require('../services/paymentCertificateFinancials');
const { calculateRecognisedObligation, calculateUncommittedForecast, calculateSystemForecast } = require('../services/cvrCloseFormulas');
const { buildCommitmentsByCostCode, buildCertifiedByCostCode } = require('../services/cvrCloseEngine');
const { buildSubcontractOrderKey } = require('../services/packageKey');

const scenario = (id) => SCENARIOS.find((item) => item.id === id);
const byCode = (schedule) => Object.fromEntries(schedule.lines.map((line) => [line.costCode, line.amount]));
const contract = ATTRIBUTION_MODES.contract;
// Contract mode resolves every fact against the TEST-002 tenant Cost Code Master.
const tenant = { clientId: TEST002_CLIENT_ID, costCodeMaster: TEST002_COST_CODE_MASTER };
const totals = (cells, commercialLines = [], previous = {}) => buildCertificateWorksTotals(cells, { commercialLines, vatRate: 0, retentionRate: 0.05, ...previous });
const cell = (costCode, value) => ({ costCode, thisCertificateValue: value });
const vaLine = (costCode, value) => ({ lineType: 'valueInclusion', sourceType: 'variationAccountAssessment', costCode, amountThisCertificate: value });

function certify(cells, commercialLines, previous) {
  const certificate = totals(cells, commercialLines, previous);
  const attribution = attributeCertificate({ mode: contract, ...tenant, grossTotal: certificate.grossWorksThisCertificate, recoveryTotal: certificate.recoveryDeductionSigned, cells, commercialLines });
  return { certificate, attribution };
}

// Groundworks certificates 1–3 (S2–S4): cells by code, valued as the matrix would freeze them.
const CERT1 = [cell('5510', 90000), cell('5520', 70000), cell('5110', 50000)];
const CERT2 = [cell('5510', 110000), cell('5520', 80000), cell('5110', 75000), cell('5120', 80000)];
const CERT2_LINES = [vaLine('5520', 6000)];
const CERT3 = [cell('5510', 60000), cell('5110', -5000), cell('5120', 68000), cell('5530', 30000)];
const CERT3_LINES = [vaLine('5520', -2000)];

test('S1 original commitment by code: attribution and CVR System Forecast', () => {
  const expected = scenario('S1').expected;
  const orderLines = Object.entries(ORDER_BY_CODE).map(([costCode, netValue], index) => ({ id: `line-${index + 1}`, costCode, netValue }));
  const { schedule } = attributeCommitment({ mode: contract, ...tenant, originalOrderValue: 2000000, orderLines });
  assert.equal(schedule.reconciled, true);
  assert.equal(schedule.total, expected.commitmentTotal);
  assert.deepEqual(byCode(schedule), Object.fromEntries(Object.entries(expected.commitment).map(([code, value]) => [code, value])));
  let uncommittedTotal = 0, systemTotal = 0;
  for (const [code, committed] of Object.entries(ORDER_BY_CODE)) {
    const recognised = calculateRecognisedObligation({ committed: amountOf(schedule, code), certified: 0, currentCost: 0 });
    const uncommitted = calculateUncommittedForecast(BUDGET_BY_CODE[code], recognised);
    const system = calculateSystemForecast({ currentBudget: BUDGET_BY_CODE[code], recognisedObligation: recognised });
    assert.equal(recognised, committed, `R ${code}`);
    assert.equal(uncommitted, expected.uncommitted[code], `U ${code}`);
    assert.equal(system, expected.systemForecast[code], `S ${code}`);
    uncommittedTotal += uncommitted; systemTotal += system;
  }
  assert.equal(uncommittedTotal, expected.uncommittedTotal);
  assert.equal(systemTotal, expected.systemForecastTotal);
});

test('S2–S4 progressive certification: gross, retention, net and gross by code reconcile exactly', () => {
  const s2 = scenario('S2').expected, s3 = scenario('S3').expected, s4 = scenario('S4').expected;
  const c1 = certify(CERT1, []);
  assert.equal(c1.certificate.grossWorksThisCertificate, s2.gross);
  assert.equal(c1.certificate.retention, s2.retention);
  assert.equal(c1.certificate.netPayment, s2.netBeforeVat);
  assert.equal(c1.attribution.gross.reconciled, true);
  assert.deepEqual(byCode(c1.attribution.gross), s2.grossByCode);

  const c2 = certify(CERT2, CERT2_LINES, { previousGross: s2.gross, previousRetentionHeld: s2.retention });
  assert.equal(c2.certificate.grossWorksThisCertificate, s3.gross);
  assert.equal(c2.certificate.retention, s3.retention);
  assert.equal(c2.certificate.netPayment, s3.netBeforeVat);
  assert.equal(c2.certificate.cumulativeRetentionHeld, s3.cumulativeRetention);
  assert.equal(c2.attribution.gross.reconciled, true);
  assert.deepEqual(byCode(c2.attribution.gross), s3.grossByCode);

  const c3 = certify(CERT3, CERT3_LINES, { previousGross: s3.cumulativeGross, previousRetentionHeld: s3.cumulativeRetention });
  assert.equal(c3.certificate.grossWorksThisCertificate, s4.gross);
  assert.equal(c3.certificate.retention, s4.retention);
  assert.equal(c3.certificate.netPayment, s4.netBeforeVat);
  assert.equal(c3.certificate.cumulativeRetentionHeld, s4.cumulativeRetention);
  assert.deepEqual(byCode(c3.attribution.gross), s4.grossByCode);

  // Cumulative by code is the sum of the three frozen per-certificate schedules.
  const cumulative = {};
  for (const run of [c1, c2, c3]) for (const line of run.attribution.gross.lines) cumulative[line.costCode] = Math.round(((cumulative[line.costCode] || 0) + line.amount) * 100) / 100;
  assert.deepEqual(cumulative, { ...s4.cumulativeByCode, 5520: s4.cumulativeByCode[5520] });
  assert.equal(Object.values(cumulative).reduce((sum, value) => sum + value, 0), s4.cumulativeGross);
});

test('S17 gross and recoveries are separate schedules; CVR combined position is derived from both', () => {
  const expected = scenario('S17').expected;
  const lines = [{ lineType: 'recoveryDeduction', costCode: '5520', amountThisCertificate: -3000 }];
  const { certificate, attribution } = certify([cell('5510', 60000), cell('5520', 40000)], lines);
  assert.equal(certificate.grossWorksThisCertificate, expected.gross);
  assert.equal(certificate.recoveryDeductionSigned, expected.recovery);
  assert.equal(certificate.retention, expected.retention);
  assert.equal(certificate.netPayment, expected.netBeforeVat);
  assert.equal(attribution.gross.reconciled, true);
  assert.equal(attribution.recovery.reconciled, true);
  assert.equal(attribution.gross.total, expected.gross, 'contractual gross excludes recoveries');
  assert.deepEqual(byCode(attribution.gross), expected.grossByCode);
  assert.deepEqual(byCode(attribution.recovery), expected.recoveryByCode);
  assert.deepEqual(byCode(attribution.combined), expected.combinedByCode);
  assert.equal(attribution.combined.total, expected.combinedTotal);
});

test('S21 existing rounding convention: individually rounded cells, gross is their sum', () => {
  const expected = scenario('S21').expected;
  const cells = expected.cellValues.map((value) => cell('5510', value));
  const { certificate, attribution } = certify(cells, []);
  assert.equal(certificate.grossWorksThisCertificate, expected.gross);
  assert.equal(attribution.gross.reconciled, true);
  assert.deepEqual(byCode(attribution.gross), expected.byCode);
  assert.equal(attribution.gross.differencePence, 0, 'no rounding suspense');
});

test('S10 legacy single-code package: CVR commitment and certification unchanged (Welford S0017 shape)', () => {
  const expected = scenario('S10').expected;
  const developmentId = 'dev-welford', supplierId = 'notice-test-contractor';
  const po = { poNumber: 'S0017', type: 'S', status: 'Approved', approval: { status: 'Approved' }, supplierId, costRef: { costCode: '5571 — External Works' }, subtotal: 10000, items: [{ costCode: '5571 — External Works', amount: 10000 }] };
  const orderKey = buildSubcontractOrderKey(developmentId, supplierId, '5571 — External Works');
  // Certificates 1–5: 2,000; 1,000; 1,500; 6,500; credit -7,000 (cumulative 4,000).
  const certificates = [2000, 1000, 1500, 6500, -7000].map((grossValue, index) => ({ id: `c${index + 1}`, orderKey, status: 'locked', grossValue }));
  const commitments = buildCommitmentsByCostCode(developmentId, [po], [], []);
  const certified = buildCertifiedByCostCode(developmentId, [po], certificates);
  assert.equal(commitments.totals.get('5571'), expected.commitment5571);
  assert.equal(certified.totals.get('5571'), expected.certified5571);
  assert.equal(certified.incomplete.length, 0);
});

test('legacy certificates with recoveries keep the combined CVR certified value on the package code', () => {
  const developmentId = 'dev-legacy', supplierId = 'supplier-legacy';
  const po = { poNumber: 'S0200', type: 'S', status: 'Approved', approval: { status: 'Approved' }, supplierId, costRef: { costCode: '5105' }, subtotal: 50000 };
  const orderKey = buildSubcontractOrderKey(developmentId, supplierId, '5105');
  const certificates = [
    { id: 'a', orderKey, status: 'locked', grossValue: 12345.67, valuationSnapshot: { totals: { recoveryDeductionSigned: -250.55 } } },
    { id: 'b', orderKey, status: 'approved', grossValue: 1000.01 },
    { id: 'c', orderKey, status: 'draft', grossValue: 999999 },
    { id: 'd', orderKey, status: 'locked' },
  ];
  const certified = buildCertifiedByCostCode(developmentId, [po], certificates);
  // Independent: 12,345.67 - 250.55 + 1,000.01 = 13,095.13; draft excluded; unresolved gross reported, not guessed.
  assert.equal(certified.totals.get('5105'), 13095.13);
  assert.deepEqual(certified.incomplete.map((item) => item.certificateId), ['d']);
});

test('S16 (attribution level) a single-code contract package attributes exactly as legacy', () => {
  const expected = scenario('S16').expected;
  const legacy = attributeCommitment({ mode: ATTRIBUTION_MODES.legacy, packageCostCode: '5571', originalOrderValue: 10000 });
  const asContract = attributeCommitment({ mode: contract, ...tenant, originalOrderValue: 10000, orderLines: [{ costCode: '5571', netValue: 10000 }] });
  assert.deepEqual(byCode(asContract.schedule), byCode(legacy.schedule));
  assert.equal(asContract.schedule.total, expected.commitment);
  const legacyCert = attributeCertificate({ mode: ATTRIBUTION_MODES.legacy, packageCostCode: '5571', grossTotal: 10000, recoveryTotal: 0 });
  const contractCert = attributeCertificate({ mode: contract, ...tenant, grossTotal: 10000, recoveryTotal: 0, cells: [cell('5571', 10000)] });
  assert.deepEqual(byCode(contractCert.combined), byCode(legacyCert.combined));
  assert.equal(contractCert.combined.total, expected.certified);
});

test('S15 (engine level) missing attribution is reported and never reconciled or guessed', () => {
  const result = attributeCertificate({ mode: contract, ...tenant, grossTotal: 3000, recoveryTotal: 0, cells: [cell('5510', 1000), { thisCertificateValue: 2000, cellId: 'roads-surface' }] });
  assert.equal(result.gross.reconciled, scenario('S15').expected.reconciled);
  assert.equal(result.gross.missing.length, 1);
  assert.equal(result.gross.missing[0].id, 'roads-surface');
  assert.deepEqual(byCode(result.gross), { 5510: 1000 }, 'nothing is redistributed to another code');
});

test('no duplicated commitment: a CE formalised by an issued VO is counted once, on the VO line code', () => {
  const events = [{ id: 'ce-1', status: 'approved', value: 7000, costCode: '5510' }, { id: 'ce-2', status: 'approved', value: 1200, costCode: '5520' }];
  const variationOrders = [{ id: 'vo-1', status: 'issued', sourceCommercialEvents: [{ commercialEventId: 'ce-1' }], lines: [{ costCode: '5510', netValue: 7000 }] }];
  const { authority, schedule } = attributeCommitment({ mode: contract, ...tenant, originalOrderValue: 100000, orderLines: [{ costCode: '5510', netValue: 60000 }, { costCode: '5520', netValue: 40000 }], events, variationOrders });
  // Independent: 100,000 + 7,000 (VO) + 1,200 (uninstructed CE) = 108,200; ce-1 not counted twice.
  assert.equal(authority.currentContract, 108200);
  assert.equal(schedule.reconciled, true);
  assert.deepEqual(byCode(schedule), { 5510: 67000, 5520: 41200 });
});

test('unreconciled order lines surface a difference instead of absorbing it', () => {
  const { schedule } = attributeCommitment({ mode: contract, ...tenant, originalOrderValue: 100000, orderLines: [{ costCode: '5510', netValue: 99999.99 }] });
  assert.equal(schedule.reconciled, false);
  assert.equal(schedule.differencePence, 1);
});

test('contract-authority provenance serialisation is unchanged by attribution support', () => {
  const { authority } = attributeCommitment({ mode: ATTRIBUTION_MODES.legacy, packageCostCode: '5571', originalOrderValue: 10, events: [{ id: 'e', status: 'approved', value: 5 }] });
  assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(authority))).sort(), ['approvedUninstructedValue', 'currentContract', 'issuedVariationOrderCount', 'issuedVariationOrderValue', 'originalOrder', 'pendingEventValue', 'supersededCommercialEventIds']);
});

// Later-slice scenarios: registered, not run, never reported as passing.
for (const item of SCENARIOS.filter((entry) => entry.status === 'awaiting')) {
  test.todo(`${item.id} ${item.title} — awaiting Slice ${item.slice}`);
}
for (const item of SCENARIOS.filter((entry) => entry.status === 'partial')) {
  test.todo(`${item.id} ${item.title} — remaining part awaiting: ${item.awaiting}`);
}

test('TEST-002 inventory covers S1–S29 exactly once', () => {
  assert.deepEqual(SCENARIOS.map((item) => item.id), Array.from({ length: 29 }, (_, index) => `S${index + 1}`));
});

test('TEST-002 executable scenarios name the suites that exercise them, and those suites exist', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const item of SCENARIOS.filter((entry) => entry.status === 'executable' && entry.suite)) {
    for (const file of item.suite.split(';').map((name) => name.trim())) {
      assert.ok(fs.existsSync(path.join(__dirname, file)), `${item.id} names ${file}, which does not exist`);
    }
  }
  assert.deepEqual(SCENARIOS.filter((entry) => entry.slice === 6).map((entry) => [entry.id, entry.status]),
    [['S5', 'executable'], ['S6', 'executable'], ['S7', 'executable'], ['S8', 'executable'], ['S11', 'executable'], ['S26', 'executable'], ['S27', 'executable'], ['S28', 'executable'], ['S29', 'executable']]);
});
