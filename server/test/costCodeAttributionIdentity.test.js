// PO-001 Slice 1 correction P1: canonical identity versus reporting code versus frozen snapshot.
// Production-shaped facts carry a Cost Code Master UUID (costCodeId) and/or a code snapshot
// (costCode, often in label form). Expected values are independent hand-calculated literals.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const { ATTRIBUTION_MODES, attributeCommitment, attributeCertificate, requireReconciledSchedule, loadTenantCostCodeMaster } = require('../services/costCodeAttribution');
const { buildCertificateWorksTotals } = require('../services/paymentCertificateFinancials');
const { TEST002_CLIENT_ID: CLIENT, TEST002_COST_CODE_MASTER: MASTER, costCodeUuid: uuid } = require('./fixtures/test002ExpectedResults');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');

const contract = ATTRIBUTION_MODES.contract;
const tenant = { clientId: CLIENT, costCodeMaster: MASTER };
const OTHER_CLIENT = '00000000-0000-4000-8000-0000000000b9';
const FOREIGN_ID = '00000000-0000-4000-8000-0000000b5510';
const byCode = (schedule) => Object.fromEntries(schedule.lines.map((line) => [line.costCodeKey, line.amount]));
const commit = (orderLines, extra = {}) => attributeCommitment({ mode: contract, ...tenant, originalOrderValue: orderLines.reduce((sum, line) => sum + line.netValue, 0), orderLines, ...extra }).schedule;
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value);

test('Codex reproduction: a UUID identity is never used as the reporting code key', () => {
  const schedule = commit([{ costCodeId: uuid('5510'), costCode: '5510', netValue: 100 }]);
  assert.deepEqual(schedule.lines, [{ costCodeKey: '5510', costCodeId: uuid('5510'), costCode: '5510', amount: 100, pence: 10000 }]);
  assert.equal(schedule.reconciled, true);
  assert.equal(schedule.lines.some((line) => isUuid(line.costCodeKey)), false);
});

test('mixed production shapes reconcile exactly by package and by code (order, CE, VO lines)', () => {
  // Original £1,000.00: 600.10 on 5510 (UUID + label snapshot), 399.90 on 5520 (UUID + bare code).
  // Uninstructed CE 50.05 carries only a label snapshot; issued VO line 25.25 carries only a UUID.
  // Independent: 1,000.00 + 50.05 + 25.25 = 1,075.30; 5510 625.35, 5520 399.90, 5530 50.05.
  const { authority, schedule } = attributeCommitment({
    mode: contract, ...tenant, originalOrderValue: 1000,
    orderLines: [{ id: 'l1', costCodeId: uuid('5510'), costCode: '5510 — Roads', netValue: 600.10 }, { id: 'l2', costCodeId: uuid('5520'), costCode: '5520', netValue: 399.90 }],
    events: [{ id: 'ce-1', status: 'approved', value: 50.05, costCode: '5530 — Plot drainage' }],
    variationOrders: [{ id: 'vo-1', status: 'issued', lines: [{ id: 'vl1', costCodeId: uuid('5510'), netValue: 25.25 }] }],
  });
  assert.equal(authority.currentContract, 1075.30);
  assert.equal(schedule.totalPence, 107530);
  assert.equal(schedule.attributedPence, 107530);
  assert.equal(schedule.reconciled, true);
  assert.deepEqual(byCode(schedule), { 5510: 625.35, 5520: 399.90, 5530: 50.05 });
  assert.deepEqual(schedule.lines.map((line) => line.costCodeId), [uuid('5510'), uuid('5520'), uuid('5530')], 'code-only facts gain their canonical identity');
  assert.equal(requireReconciledSchedule(schedule), schedule);
});

test('frozen valuation cells, VA lines and recoveries reconcile by code with snapshots preserved', () => {
  const cells = [1, 2, 3].map((n) => ({ cellId: `m${n}`, costCodeId: uuid('5510'), costCode: '5510 — Roads', thisCertificateValue: 16666.67 }));
  const commercialLines = [
    { id: 'va1', lineType: 'valueInclusion', costCodeId: uuid('5530'), costCode: '5530', amountThisCertificate: 1234.56 },
    { id: 'rc1', lineType: 'recoveryDeduction', costCode: '5520', amountThisCertificate: -100.01 },
  ];
  const totals = buildCertificateWorksTotals(cells, { commercialLines, vatRate: 0, retentionRate: 0.05 });
  // Independent: gross 3 x 16,666.67 + 1,234.56 = 51,234.57; recovery -100.01; combined 51,134.56.
  assert.equal(totals.grossWorksThisCertificate, 51234.57);
  assert.equal(totals.recoveryDeductionSigned, -100.01);
  const result = attributeCertificate({ mode: contract, ...tenant, grossTotal: totals.grossWorksThisCertificate, recoveryTotal: totals.recoveryDeductionSigned, cells, commercialLines });
  assert.equal(result.gross.reconciled, true);
  assert.equal(result.recovery.reconciled, true);
  assert.deepEqual(byCode(result.gross), { 5510: 50000.01, 5530: 1234.56 });
  assert.deepEqual(byCode(result.recovery), { 5520: -100.01 });
  assert.deepEqual(byCode(result.combined), { 5510: 50000.01, 5520: -100.01, 5530: 1234.56 });
  assert.equal(result.combined.total, 51134.56);
  assert.equal(result.gross.lines[0].costCode, '5510 — Roads', 'frozen snapshot label is kept, not recoded');
});

const rejected = [
  ['conflicting ID and code', { costCodeId: uuid('5510'), costCode: '5520 — Sewers' }, 'conflict'],
  ['unknown ID', { costCodeId: '00000000-0000-4000-8000-00000000dead', costCode: '5510' }, 'unknown_identity'],
  ['unknown ID without snapshot', { costCodeId: '00000000-0000-4000-8000-00000000dead' }, 'unknown_identity'],
  ['cross-tenant ID', { costCodeId: FOREIGN_ID, costCode: '5510' }, 'cross_tenant'],
  ['code only in another tenant', { costCode: '7777' }, 'unresolved'],
  ['unresolved code', { costCode: '9999 Unknown' }, 'unresolved'],
  ['missing identity and code', {}, 'missing'],
];
const masterWithForeign = [...MASTER, { id: FOREIGN_ID, client_id: OTHER_CLIENT, code: '5510', is_active: true }, { id: randomUUID(), client_id: OTHER_CLIENT, code: '7777', is_active: true }];

for (const [label, identity, state] of rejected) {
  for (const [shape, run] of [
    ['order line', (fact) => attributeCommitment({ mode: contract, clientId: CLIENT, costCodeMaster: masterWithForeign, originalOrderValue: 100, orderLines: [{ id: 'x', ...fact, netValue: 100 }] }).schedule],
    ['VO line', (fact) => attributeCommitment({ mode: contract, clientId: CLIENT, costCodeMaster: masterWithForeign, originalOrderValue: 0, variationOrders: [{ id: 'vo', status: 'issued', lines: [{ id: 'x', ...fact, netValue: 100 }] }] }).schedule],
    ['frozen valuation cell', (fact) => attributeCertificate({ mode: contract, clientId: CLIENT, costCodeMaster: masterWithForeign, grossTotal: 100, recoveryTotal: 0, cells: [{ cellId: 'x', ...fact, thisCertificateValue: 100 }] }).gross],
  ]) {
    test(`${label} (${shape}) is reported, never attributed, and a balanced schedule is not reconciled`, () => {
      const schedule = run(identity);
      assert.equal(schedule.issues.length, 1);
      assert.equal(schedule.issues[0].state, state);
      assert.equal(schedule.issues[0].id, 'x');
      assert.equal(schedule.issues[0].amount, 100);
      assert.deepEqual(schedule.lines, [], 'nothing is attributed to a UUID, guessed or redistributed');
      assert.equal(schedule.balanced, true, 'pence balance on their own');
      assert.equal(schedule.attributionComplete, false);
      assert.equal(schedule.reconciled, false);
      assert.throws(() => requireReconciledSchedule(schedule), (error) => error.code === 'ATTRIBUTION_NOT_RECONCILED' && error.issues[0].state === state);
    });
  }
}

test('ambiguous code is rejected without an identity; the canonical identity disambiguates', () => {
  const dupA = '00000000-0000-4000-8000-0000000a5520', dupB = '00000000-0000-4000-8000-0000000b5520';
  const master = [...MASTER.filter((row) => row.code !== '5520'), { id: dupA, client_id: CLIENT, code: '5520', is_active: true }, { id: dupB, client_id: CLIENT, code: '55 20', is_active: true }];
  const ambiguous = attributeCommitment({ mode: contract, clientId: CLIENT, costCodeMaster: master, originalOrderValue: 100, orderLines: [{ id: 'x', costCode: '5520 — Sewers', netValue: 100 }] }).schedule;
  assert.equal(ambiguous.issues[0].state, 'ambiguous');
  assert.equal(ambiguous.reconciled, false);
  const identified = attributeCommitment({ mode: contract, clientId: CLIENT, costCodeMaster: master, originalOrderValue: 100, orderLines: [{ id: 'x', costCodeId: dupB, costCode: '5520 — Sewers', netValue: 100 }] }).schedule;
  assert.equal(identified.reconciled, true);
  assert.deepEqual(identified.lines.map((line) => [line.costCodeKey, line.costCodeId]), [['5520', dupB]]);
});

test('history is not recoded from mutable master data: an inactive code keeps frozen evidence but blocks live commitment', () => {
  const master = MASTER.map((row) => (row.code === '5580' ? { ...row, is_active: false } : row));
  const frozen = attributeCertificate({ mode: contract, clientId: CLIENT, costCodeMaster: master, grossTotal: 500, recoveryTotal: 0, cells: [{ cellId: 'c', costCodeId: uuid('5580'), costCode: '5580 — Topsoil (as certified)', thisCertificateValue: 500 }] });
  assert.equal(frozen.gross.reconciled, true);
  assert.deepEqual(frozen.gross.lines, [{ costCodeKey: '5580', costCodeId: uuid('5580'), costCode: '5580 — Topsoil (as certified)', amount: 500, pence: 50000 }]);
  const live = attributeCommitment({ mode: contract, clientId: CLIENT, costCodeMaster: master, originalOrderValue: 500, orderLines: [{ id: 'l', costCodeId: uuid('5580'), costCode: '5580', netValue: 500 }] }).schedule;
  assert.equal(live.issues[0].state, 'inactive');
  assert.equal(live.reconciled, false);
});

test('one bad fact in an otherwise valid package blocks package reconciliation and the combined position', () => {
  const result = attributeCertificate({ mode: contract, ...tenant, grossTotal: 300, recoveryTotal: -10,
    cells: [{ cellId: 'a', costCodeId: uuid('5510'), costCode: '5510', thisCertificateValue: 200 }, { cellId: 'b', costCodeId: uuid('5510'), costCode: '5520', thisCertificateValue: 100 }],
    commercialLines: [{ id: 'r', lineType: 'recoveryDeduction', costCodeId: uuid('5520'), amountThisCertificate: -10 }] });
  assert.equal(result.gross.balanced, true);
  assert.equal(result.gross.reconciled, false);
  assert.equal(result.gross.differencePence, 10000);
  assert.equal(result.recovery.reconciled, true);
  assert.equal(result.combined.reconciled, false);
  assert.equal(result.combined.attributionComplete, false);
  assert.throws(() => requireReconciledSchedule(result.combined), /not reconciled/);
});

test('contract mode refuses to run without a tenant and its Cost Code Master', () => {
  assert.throws(() => attributeCommitment({ mode: contract, originalOrderValue: 1, orderLines: [] }), /tenant clientId/);
  assert.throws(() => attributeCommitment({ mode: contract, clientId: CLIENT, originalOrderValue: 1, orderLines: [] }), /Cost Code Master/);
});

test('legacy mode is unchanged and needs no master', () => {
  const { schedule } = attributeCommitment({ mode: ATTRIBUTION_MODES.legacy, packageCostCode: '5571 — External Works', originalOrderValue: 10000 });
  assert.deepEqual(schedule.lines, [{ costCodeKey: '5571', costCodeId: null, costCode: '5571 — External Works', amount: 10000, pence: 1000000 }]);
  assert.equal(schedule.reconciled, true);
});

test('tenant Cost Code Master loader is tenant-scoped: another tenant\'s UUID is rejected', async (t) => {
  if (!isDbConfigured()) return t.skip();
  await prepareIntegrationTestDatabase(pool);
  const clients = [];
  try {
    const seed = async (label) => {
      const id = (await pool.query("INSERT INTO clients(code,name,is_active) VALUES($1,$2,false) RETURNING id", [`P1_${label}_${randomUUID().slice(0, 8)}`, `P1 ${label}`])).rows[0].id;
      clients.push(id);
      const code = (await pool.query("INSERT INTO cost_codes(client_id,code,is_active) VALUES($1,'5510',true) RETURNING id", [id])).rows[0].id;
      return { id, code };
    };
    const a = await seed('A'), b = await seed('B');
    const master = await loadTenantCostCodeMaster(pool, a.id);
    assert.deepEqual(master.map((row) => row.id), [a.code]);
    const own = attributeCommitment({ mode: contract, clientId: a.id, costCodeMaster: master, originalOrderValue: 100, orderLines: [{ id: 'x', costCodeId: a.code, costCode: '5510', netValue: 100 }] }).schedule;
    assert.equal(own.reconciled, true);
    const foreign = attributeCommitment({ mode: contract, clientId: a.id, costCodeMaster: master, originalOrderValue: 100, orderLines: [{ id: 'x', costCodeId: b.code, costCode: '5510', netValue: 100 }] }).schedule;
    assert.equal(foreign.reconciled, false);
    assert.equal(foreign.issues[0].state, 'unknown_identity');
  } finally {
    if (clients.length) await pool.query('DELETE FROM clients WHERE id=ANY($1::uuid[])', [clients]);
    await pool.end();
  }
});
