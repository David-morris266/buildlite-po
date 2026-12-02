// PO-001 Slice 2: signed cumulative ordered-work valuation corrections (TEST-002 S18–S21).
// Exercises the real API workflow: draft save, submit, approve/lock and subsequent
// certificates. Expected values are independent hand-calculated literals.
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const { buildSubcontractOrderKey } = require('../services/packageKey');
const { buildCellId } = require('../services/paymentCertificateCellIdentity');
const { buildCertifiedByCostCode, buildCommitmentsByCostCode } = require('../services/cvrCloseEngine');
const { SCENARIOS } = require('./fixtures/test002ExpectedResults');

const app = createApp();
const scenario = (id) => SCENARIOS.find((item) => item.id === id).expected;
const tracked = { developments: [], pos: [], packages: [] };

async function cleanup() {
  const ids = tracked.packages;
  if (ids.length) {
    await pool.query('DELETE FROM package_payment_certificate_deadline_snapshots WHERE package_id = ANY($1::uuid[])', [ids]).catch(async (error) => {
      if (!String(error.message).includes('immutable')) throw error;
      await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots DISABLE TRIGGER trg_certificate_deadline_snapshot_immutable');
      await pool.query('DELETE FROM package_payment_certificate_deadline_snapshots WHERE package_id = ANY($1::uuid[])', [ids]);
      await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots ENABLE TRIGGER trg_certificate_deadline_snapshot_immutable');
    });
    await pool.query('DELETE FROM subcontract_payment_application_audit WHERE application_id IN (SELECT id FROM subcontract_payment_applications WHERE package_id = ANY($1::uuid[]))', [ids]);
    await pool.query('DELETE FROM subcontract_payment_applications WHERE package_id = ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM package_payment_certificates WHERE package_id = ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM package_order_matrices WHERE package_id = ANY($1::uuid[])', [ids]);
    await pool.query('DELETE FROM packages WHERE id = ANY($1::uuid[])', [ids]);
  }
  if (tracked.pos.length) await pool.query('DELETE FROM purchase_orders WHERE po_number = ANY($1::text[])', [tracked.pos]);
  if (tracked.developments.length) await pool.query('DELETE FROM developments WHERE id = ANY($1::text[])', [tracked.developments]);
}

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// A single-code subcontract package with a plot-stage matrix (VAT 0%, retention 5%).
async function setupPackage({ subtotal, plots, stages, costCode = '5510' }) {
  const active = (await pool.query('SELECT id FROM clients WHERE is_active = true LIMIT 1')).rows[0];
  const suffix = unique();
  const development = (await request(app).post('/api/developments').send({ id: `dev-s2-${suffix}`, jobNumber: `S2-${suffix}`, developmentName: 'Slice 2 Road', status: 'live' })).body;
  tracked.developments.push(development.id);
  const supplierId = `sup-s2-${suffix}`;
  const poNumber = `S-S2-${suffix}`;
  const po = {
    poNumber, type: 'S', supplierId, supplierSnapshot: { name: 'Slice 2 Groundworks' },
    developmentId: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName,
    development: { id: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName },
    costRef: { developmentId: development.id, costCode },
    items: [{ description: 'Ordered works', qty: 1, rate: subtotal, amount: subtotal, costCode }],
    subtotal, totals: { net: subtotal, vat: 0, gross: subtotal }, vatRateDefault: 0, retentionRateDefault: 0.05,
    approval: { status: 'Approved', history: [] }, status: 'Approved', archived: false,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [poNumber, po, active.id]);
  tracked.pos.push(poNumber);
  const materialised = await request(app).post('/api/packages/materialise').send({ developmentId: development.id });
  assert.equal(materialised.status, 200);
  for (const pkg of materialised.body.packages || []) tracked.packages.push(pkg.id);
  const orderKey = buildSubcontractOrderKey(development.id, supplierId, costCode);
  const pkg = materialised.body.packages.find((item) => item.orderKey === orderKey);
  const matrix = await request(app).put(`/api/packages/${pkg.id}/matrix`).send({ layout: 'plot-stage', committedValue: subtotal, stages, plots, createdBy: 'slice-2' });
  assert.ok([200, 201].includes(matrix.status), matrix.body?.message);
  return { development, pkg, po, orderKey };
}

const base = (pkg, id = '') => `/api/packages/${pkg.id}/certificates${id ? `/${id}` : ''}`;
const entry = (plotId, stageKey, thisCertificatePct, correctionReason) => ({
  [buildCellId(plotId, stageKey)]: { plotId, stageKey, thisCertificatePct, ...(correctionReason ? { correctionReason } : {}) },
});
const create = async (pkg) => { const res = await request(app).post(base(pkg)).send({ actor: 'slice-2' }); assert.equal(res.status, 201, res.body?.message); return res.body; };
const patch = (pkg, cert, progress) => request(app).patch(base(pkg, cert.id)).send({ actor: 'slice-2', version: cert.version, progress });

async function certify(pkg, progress) {
  const draft = await create(pkg);
  const saved = await patch(pkg, draft, progress);
  assert.equal(saved.status, 200, saved.body?.message);
  const submitted = await request(app).post(`${base(pkg, draft.id)}/submit`).send({ actor: 'slice-2', version: saved.body.version });
  assert.equal(submitted.status, 200, submitted.body?.message);
  const locked = await request(app).post(`${base(pkg, draft.id)}/approve`).send({ actor: 'slice-2', version: submitted.body.version });
  assert.equal(locked.status, 200, locked.body?.message);
  assert.equal(locked.body.status, 'locked');
  return locked.body;
}

const snapshotCell = (cert, plotId, stageKey) => cert.valuationSnapshot.cells.find((cell) => cell.plotId === plotId && cell.stageKey === stageKey);
const rowSnapshot = async (id) => (await pool.query('SELECT payload, gross_value, net_value, matrix_gross, retention, version, status FROM package_payment_certificates WHERE id=$1', [id])).rows[0];

if (!isDbConfigured()) {
  test('Slice 2 progress correction workflow skipped — TEST_DATABASE_URL not configured', () => assert.ok(true));
} else {
  test.before(async () => {
    await prepareIntegrationTestDatabase(pool);
    assert.equal((await pool.query('SELECT current_database() AS db')).rows[0].db, 'buildlite_test');
  });
  test.after(async () => { await cleanup(); await pool.end(); });

  test('S18 signed percentage correction through save, submit, lock and subsequent certificates', async () => {
    const expected = scenario('S18');
    const { development, pkg, po, orderKey } = await setupPackage({ subtotal: 100000, stages: ['Roads'], plots: [{ id: 'roads', label: 'Roads item', values: [100000] }] });

    // Certificate 1: +25% -> 25,000 gross; retention 5% 1,250; net 23,750.
    const c1 = await certify(pkg, entry('roads', 'Roads', 25));
    assert.deepEqual([c1.grossValue, c1.matrixGross, c1.retention, c1.netValue], [25000, 25000, 1250, 23750]);
    const c1Before = await rowSnapshot(c1.id);

    // Certificate 2: a reduction without a reason is rejected and nothing is saved.
    const draft2 = await create(pkg);
    const noReason = await patch(pkg, draft2, entry('roads', 'Roads', -1));
    assert.equal(noReason.status, 400);
    assert.match(noReason.body.message, /correction reason is required/);
    assert.equal((await rowSnapshot(draft2.id)).version, draft2.version);

    // With a reason: -1% -> -1,000 gross; cumulative 24% (24,000); retention release -50; net -950.
    const saved2 = await patch(pkg, draft2, entry('roads', 'Roads', -1, 'Roads base course overstated on certificate 1'));
    assert.equal(saved2.status, 200, saved2.body?.message);
    assert.equal(saved2.body.totals.grossWorksThisCertificate, -1000);
    assert.equal(saved2.body.totals.retention, -50);
    assert.equal(saved2.body.totals.netPayment, -950);
    const correctionAudit = saved2.body.auditHistory.find((item) => item.action === 'progress_correction');
    assert.deepEqual(JSON.parse(correctionAudit.comment), { corrections: [{ plotId: 'roads', stageKey: 'Roads', previousCumulativePct: 25, correctionPct: -1, revisedCumulativePct: 24, creditValue: -1000, reason: 'Roads base course overstated on certificate 1' }] });

    // Stale or concurrent save is rejected by the version guard.
    const stale = await patch(pkg, draft2, entry('roads', 'Roads', -2, 'stale tab'));
    assert.equal(stale.status, 409);

    const submitted2 = await request(app).post(`${base(pkg, draft2.id)}/submit`).send({ actor: 'slice-2', version: saved2.body.version });
    assert.equal(submitted2.status, 200, submitted2.body?.message);
    const c2 = (await request(app).post(`${base(pkg, draft2.id)}/approve`).send({ actor: 'slice-2', version: submitted2.body.version })).body;
    assert.equal(c2.status, 'locked');
    assert.deepEqual([c2.grossValue, c2.matrixGross, c2.retention, c2.netValue], [expected.certificates[1], -1000, -50, -950]);
    const frozen2 = snapshotCell(c2, 'roads', 'Roads');
    assert.deepEqual([frozen2.previousCumulativePct, frozen2.thisCertificatePct, frozen2.cumulativePct, frozen2.thisCertificateValue, frozen2.correctionReason],
      [25, -1, expected.cumulativePct[1], -1000, 'Roads base course overstated on certificate 1']);

    // Certificate 3: +6% from the corrected 24% -> 6,000; cumulative 30%; retention 300; net 5,700.
    const c3 = await certify(pkg, entry('roads', 'Roads', 6));
    const frozen3 = snapshotCell(c3, 'roads', 'Roads');
    assert.deepEqual([frozen3.previousCumulativePct, frozen3.thisCertificatePct, frozen3.cumulativePct], [24, 6, expected.cumulativePct[2]]);
    assert.deepEqual([c3.grossValue, c3.retention, c3.netValue], [expected.certificates[2], 300, 5700]);

    // Final cumulative gross 30,000; retention held 1,500 (5% of 30,000); net paid 28,500.
    assert.equal(c1.grossValue + c2.grossValue + c3.grossValue, expected.finalGross);
    assert.equal(c1.retention + c2.retention + c3.retention, 1500);
    assert.equal(c1.netValue + c2.netValue + c3.netValue, 28500);

    // Original commitment is unchanged and no variation was created.
    const packageDoc = (await request(app).get(`/api/packages/${pkg.id}`)).body;
    assert.equal(packageDoc.currentContractProvenance.originalOrder, 100000);
    assert.equal(packageDoc.currentContractProvenance.currentContract, 100000);
    assert.equal(packageDoc.currentContractProvenance.issuedVariationOrderCount, 0);
    assert.equal((await pool.query('SELECT count(*)::int n FROM variation_orders WHERE package_id=$1', [pkg.id])).rows[0].n, 0);

    // CVR: commitment 100,000 and certified 30,000 on the package code.
    const locked = [c1, c2, c3].map((cert) => ({ ...cert, orderKey }));
    assert.equal(buildCommitmentsByCostCode(development.id, [po], [], []).totals.get('5510'), 100000);
    assert.equal(buildCertifiedByCostCode(development.id, [po], locked).totals.get('5510'), 30000);

    // Locked Certificate 1 evidence is byte-for-byte unchanged by later corrections.
    assert.deepEqual(await rowSnapshot(c1.id), c1Before);
    const c2Before = await rowSnapshot(c2.id), c3Before = await rowSnapshot(c3.id);

    // Draft Certificate 4 before approval: the Locked governed correction restores exactly
    // 1,000. Consumed 25,000 - 1,000 + 6,000 = 30,000; remaining ordered authority 70,000.
    const draft4 = await create(pkg);
    const saved4 = await patch(pkg, draft4, entry('roads', 'Roads', 70));
    assert.equal(saved4.status, 200, saved4.body?.message);
    assert.equal(saved4.body.sourceAuthority.priorOrderedProgressCorrectionsRestored, 1000);
    assert.equal(saved4.body.sourceAuthority.remainingApprovedPoAuthorityBeforeCertificate, 70000);

    // PO decision: completion to 100% (+70% = 70,000) raises no ordered-authority exception
    // and needs no additional Payment Authority (unapproved certified gross 0).
    const submitted4 = await request(app).post(`${base(pkg, draft4.id)}/submit`).send({ actor: 'slice-2', version: saved4.body.version });
    assert.equal(submitted4.status, 200, submitted4.body?.message);
    const c4 = (await request(app).post(`${base(pkg, draft4.id)}/approve`).send({ actor: 'slice-2', version: submitted4.body.version })).body;
    assert.equal(c4.status, 'locked');
    assert.equal(c4.grossValue, 70000);
    assert.equal(snapshotCell(c4, 'roads', 'Roads').cumulativePct, 100);
    assert.deepEqual(c4.sourceAuthority.exceptions, []);
    assert.equal(c4.sourceAuthority.orderedWorkExcessGross, 0);
    assert.equal(c4.sourceAuthority.orderedWorkBackedGross, 70000);
    assert.equal(c4.sourceAuthority.unapprovedCertifiedGross, 0);
    assert.equal(c4.sourceAuthority.priorOrderedProgressCorrectionsRestored, 1000);

    // Replay of the approval is refused; authority is not restored a second time.
    const replay = await request(app).post(`${base(pkg, draft4.id)}/approve`).send({ actor: 'slice-2', version: submitted4.body.version });
    assert.equal(replay.status, 409);

    // Final cumulative gross 100,000; remaining ordered authority 0; commitment unchanged.
    assert.equal(c1.grossValue + c2.grossValue + c3.grossValue + c4.grossValue, 100000);
    assert.equal(100000 - (c4.sourceAuthority.priorOrderedWorkCertifiedPositive + c4.sourceAuthority.orderedWorkBackedGross), 0);
    const after = (await request(app).get(`/api/packages/${pkg.id}`)).body.currentContractProvenance;
    assert.deepEqual([after.originalOrder, after.currentContract, after.issuedVariationOrderCount], [100000, 100000, 0]);
    assert.equal(buildCertifiedByCostCode(development.id, [po], [c1, c2, c3, c4].map((cert) => ({ ...cert, orderKey }))).totals.get('5510'), 100000);

    // Earlier Locked certificates and their frozen authority snapshots are unchanged.
    assert.deepEqual(await rowSnapshot(c1.id), c1Before);
    assert.deepEqual(await rowSnapshot(c2.id), c2Before);
    assert.deepEqual(await rowSnapshot(c3.id), c3Before);
  });

  test('repeated corrections then completion, and correction to zero then recertification, restore authority exactly', async () => {
    // Single 100,000 cell: +40% (40,000), -10% (-10,000), -5% (-5,000), +75% (+75,000).
    // Consumed before completion 40,000 - 10,000 - 5,000 = 25,000; remaining 75,000; final 100,000.
    const a = await setupPackage({ subtotal: 100000, stages: ['Drainage'], plots: [{ id: 'run-1', label: 'Run 1', values: [100000] }] });
    const r1 = await certify(a.pkg, entry('run-1', 'Drainage', 40));
    const r2 = await certify(a.pkg, entry('run-1', 'Drainage', -10, 'Run 1 overstated'));
    const r3 = await certify(a.pkg, entry('run-1', 'Drainage', -5, 'Run 1 further overstated after survey'));
    assert.deepEqual([r1.grossValue, r2.grossValue, r3.grossValue], [40000, -10000, -5000]);
    assert.equal(snapshotCell(r3, 'run-1', 'Drainage').cumulativePct, 25);
    const r4 = await certify(a.pkg, entry('run-1', 'Drainage', 75));
    assert.equal(r4.grossValue, 75000);
    assert.equal(r4.sourceAuthority.priorOrderedProgressCorrectionsRestored, 15000);
    assert.equal(r4.sourceAuthority.remainingApprovedPoAuthorityBeforeCertificate, 75000);
    assert.deepEqual(r4.sourceAuthority.exceptions, []);
    assert.equal(r1.grossValue + r2.grossValue + r3.grossValue + r4.grossValue, 100000);

    // Single 50,000 cell: 100% (50,000), corrected to 0% (-50,000), recertified to 100% (+50,000).
    const b = await setupPackage({ subtotal: 50000, stages: ['Kerbs'], plots: [{ id: 'kerb-1', label: 'Kerb 1', values: [50000] }] });
    const z1 = await certify(b.pkg, entry('kerb-1', 'Kerbs', 100));
    const z2 = await certify(b.pkg, entry('kerb-1', 'Kerbs', -100, 'Kerbs rejected and removed'));
    assert.equal(snapshotCell(z2, 'kerb-1', 'Kerbs').cumulativePct, 0);
    const z3 = await certify(b.pkg, entry('kerb-1', 'Kerbs', 100));
    assert.deepEqual([z1.grossValue, z2.grossValue, z3.grossValue], [50000, -50000, 50000]);
    assert.equal(z3.sourceAuthority.priorOrderedProgressCorrectionsRestored, 50000);
    assert.equal(z3.sourceAuthority.remainingApprovedPoAuthorityBeforeCertificate, 50000);
    assert.deepEqual(z3.sourceAuthority.exceptions, []);
    // Beyond the corrected scope, ordered authority is still enforced: no headroom remains.
    const draft = await create(b.pkg);
    const beyond = await patch(b.pkg, draft, entry('kerb-1', 'Kerbs', 1));
    assert.equal(beyond.status, 400, 'cumulative cannot exceed 100% of contracted scope');
  });

  test('S19 plot-stage correction and S20 bounds: correction to zero, below zero and above 100% rejected', async () => {
    const expected = scenario('S19');
    // Foundations stage, 25 plots at 5,000 (125,000).
    const plots = Array.from({ length: 25 }, (_, index) => ({ id: `plot-${index + 1}`, label: `Plot ${index + 1}`, values: [5000] }));
    const { pkg } = await setupPackage({ subtotal: 125000, stages: ['Foundations'], plots });
    const all = Object.assign({}, ...plots.map((plot) => entry(plot.id, 'Foundations', 100)));
    const c1 = await certify(pkg, all);
    assert.equal(c1.grossValue, 125000);

    // Certificate 2: plot 25 was not complete; 25 -> 24 plots: -5,000, cumulative 120,000.
    const c2 = await certify(pkg, entry('plot-25', 'Foundations', -100, 'Plot 25 foundations not cast; certified in error'));
    assert.equal(c2.grossValue, expected.plotMovement);
    assert.equal(c1.grossValue + c2.grossValue, expected.plotCumulative);
    assert.equal(snapshotCell(c2, 'plot-25', 'Foundations').cumulativePct, 0, 'correction to zero');

    // Certificate 3 carries the corrected cumulative forward: plot 25 at 50% -> 2,500; cumulative 122,500.
    const draft3 = await create(pkg);
    const below = await patch(pkg, draft3, entry('plot-24', 'Foundations', -100.01, 'below zero'));
    assert.equal(below.status, 400, 'below 0% cumulative is rejected');
    const belowCorrected = await patch(pkg, draft3, entry('plot-25', 'Foundations', -1, 'already at zero'));
    assert.equal(belowCorrected.status, 400);
    assert.match(belowCorrected.body.message, /below 0% cumulative/);
    const above = await patch(pkg, draft3, entry('plot-24', 'Foundations', 1));
    assert.equal(above.status, 400);
    assert.match(above.body.message, /exceed 100% cumulative/);
    const ok = await patch(pkg, draft3, entry('plot-25', 'Foundations', 50));
    assert.equal(ok.status, 200, ok.body?.message);
    assert.equal(ok.body.totals.grossWorksThisCertificate, 2500);
    assert.equal(c1.grossValue + c2.grossValue + ok.body.totals.grossWorksThisCertificate, 122500);
  });

  test('S21 executable percentage-to-rounded-cell: three 33,333.33 cells at 50% lock at 50,000.01', async () => {
    const expected = scenario('S21');
    const plots = [1, 2, 3].map((n) => ({ id: `cell-${n}`, label: `Cell ${n}`, values: [33333.33] }));
    const { pkg } = await setupPackage({ subtotal: 99999.99, stages: ['Roads'], plots });
    const c1 = await certify(pkg, Object.assign({}, ...plots.map((plot) => entry(plot.id, 'Roads', 50))));
    assert.deepEqual(c1.valuationSnapshot.cells.map((cell) => cell.thisCertificateValue), expected.cellValues);
    assert.equal(c1.grossValue, expected.gross, 'no artificial negative penny');
    assert.equal(c1.matrixGross, expected.gross);
  });

  test('legacy single-code regression: ordinary positive progress needs no reason and records no correction audit', async () => {
    const { pkg } = await setupPackage({ subtotal: 50000, stages: ['First Fix'], plots: [{ id: 'plot-1', label: 'Plot 1', values: [50000] }] });
    const draft = await create(pkg);
    const saved = await patch(pkg, draft, entry('plot-1', 'First Fix', 40));
    assert.equal(saved.status, 200, saved.body?.message);
    assert.equal(saved.body.totals.grossWorksThisCertificate, 20000);
    assert.equal(saved.body.auditHistory.some((item) => item.action === 'progress_correction'), false);
    assert.equal(saved.body.progress[buildCellId('plot-1', 'First Fix')].correctionReason, undefined);
  });
}
