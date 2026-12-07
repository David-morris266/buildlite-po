// PO-001 Slice 4: mixed valuation methods in one contractual package (dormant).
//
// Database-backed acceptance through the real API: PO approval into a contractual package,
// the matrix route, certificate save / submit / approve-lock, and the per-code
// reconciliation and variance-acceptance routes. Every expected figure is a hand-calculated
// literal from test/fixtures/test002ExpectedResults.js; nothing is derived from production
// code. Fixtures are production-shaped: bare Cost Code Master codes, PO lines carrying the
// picker label form ("5510 — Roads"), and terms bound through the real binding.
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const { establishOrderCodes, establishCodes, removeEstablishment } = require('./helpers/developmentCodeEstablishment');
const { SCENARIOS, ORDER_BY_CODE, FENCING, ROUNDING_CYCLE } = require('./fixtures/test002ExpectedResults');
const identity = require('../services/contractPackageIdentity');
const { buildCellId } = require('../services/paymentCertificateCellIdentity');
const { buildCertifiedByCostCode, buildCommitmentsByCostCode } = require('../services/cvrCloseEngine');
const { rowToDocument: certificateRowToDocument } = require('../services/paymentCertificateMapper');
const { loadPurchaseOrders: loadPurchaseOrdersForCvr } = require('../services/cvrCloseSources');
const { buildValuationSchedule } = require('../services/paymentCertificateValuationSchedule');

const expectedFor = (id) => SCENARIOS.find((item) => item.id === id).expected;
const LABELS = { 5510: 'Roads', 5520: 'Sewers', 5110: 'Foundations', 5120: 'Oversites', 5530: 'Plot drainage', 5571: 'External works', 5580: 'Topsoil', 5545: 'Plot fencing', 2420: 'Sewers Adoption (s104)', 4210: 'Roads to Basecourse', 5515: 'Drives', 3342: 'Services', '5110.0': 'Foundations extras (distinct code)' };
const label = (code) => `${code} — ${LABELS[code]}`;
const CONTRACT_TABLES = ['package_order_lines', 'package_contract_memberships', 'package_purchase_orders', 'purchase_order_package_intents', 'packages', 'package_contract_activation_events', 'package_matrix_variance_acceptances'];

// Progress entries keyed by stable identity, exactly as the client sends them.
const pct = (plotId, stageKey, thisCertificatePct, correctionReason) => ({
  [buildCellId(plotId, stageKey)]: { plotId, stageKey, thisCertificatePct, ...(correctionReason ? { correctionReason } : {}) },
});
const qty = (itemId, thisCertificateQuantity, correctionReason) => ({
  [buildCellId(`item:${itemId}`, 'whole')]: { plotId: `item:${itemId}`, stageKey: 'whole', thisCertificateQuantity, ...(correctionReason ? { correctionReason } : {}) },
});
const itemPct = (itemId, thisCertificatePct, correctionReason) => pct(`item:${itemId}`, 'whole', thisCertificatePct, correctionReason);
const merge = (...entries) => Object.assign({}, ...entries);

if (!isDbConfigured()) {
  test('PO-001 Slice 4 mixed valuation tests skipped — TEST_DATABASE_URL not configured', () => assert.ok(true));
} else {
  const app = createApp();
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  let clientId;
  let sequence = 0;
  const created = { pos: [], suppliers: [], developments: [], costCodes: [], families: [], packages: [] };
  const nextPo = () => `C4${run}-${++sequence}`;

  async function withTransaction(work) {
    const db = await pool.connect();
    try { await db.query('BEGIN'); const result = await work(db); await db.query('COMMIT'); return result; }
    catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  const setActivation = (enabled) => withTransaction((db) => identity.recordActivation(db, clientId, { enabled, actor: 'po001-s4-test', reason: enabled ? 'Slice 4 test activation' : 'Slice 4 test deactivation' }));

  async function createDevelopment() {
    const id = `dev-c4-${run}-${++sequence}`;
    const res = await request(app).post('/api/developments').send({ id, jobNumber: `C4-${run}-${sequence}`, developmentName: 'Mixed Valuation Dev', status: 'live' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    created.developments.push(res.body.id);
    return res.body;
  }
  async function createSupplier() {
    const id = `sup-c4-${run}-${++sequence}`;
    await pool.query('INSERT INTO suppliers (id, name, payload, client_id) VALUES ($1, $2, $3, $4)',
      [id, 'Mixed Works Contractor Ltd', { id, name: 'Mixed Works Contractor Ltd', approvedSupplier: true, approvalStatus: 'approved' }, clientId]);
    created.suppliers.push(id);
    return id;
  }
  async function ensureCostCodes() {
    for (const code of Object.keys(LABELS)) {
      const existing = await pool.query('SELECT id FROM cost_codes WHERE client_id = $1 AND lower(code) = lower($2)', [clientId, code]);
      if (existing.rowCount) continue;
      const { rows } = await pool.query('INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, $2, $3, true) RETURNING id', [clientId, code, LABELS[code]]);
      created.costCodes.push(rows[0].id);
    }
  }
  async function bindDefaultTerms(developmentId) {
    const family = (await pool.query('INSERT INTO subcontract_terms_families (client_id, name, description) VALUES ($1, $2, $3) RETURNING id',
      [clientId, `C4 Terms ${run}-${++sequence}`, 'Slice 4 test terms'])).rows[0];
    created.families.push(family.id);
    const revision = (await pool.query(
      `INSERT INTO subcontract_terms_versions (client_id, family_id, revision_number, version_label, status, rules_schema_version, payment_rules, published_at)
       VALUES ($1, $2, 1, 'Rev 1', 'published', 1, '{}'::jsonb, NOW()) RETURNING id`, [clientId, family.id])).rows[0].id;
    await pool.query('INSERT INTO development_subcontract_terms_defaults (client_id, development_id, terms_version_id) VALUES ($1, $2, $3)', [clientId, developmentId, revision]);
  }

  // A contractual subcontract package created through PO approval (VAT 0%, retention 5%).
  async function contractPackage(lines) {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.amount * 100, 0)) / 100;
    const po = {
      poNumber: nextPo(), type: 'S', supplierId, supplierSnapshot: { id: supplierId, name: 'Mixed Works Contractor Ltd' },
      developmentId: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName,
      development: { id: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName },
      costRef: { developmentId: development.id, costCode: lines[0].costCode },
      items: lines.map((line) => ({ description: line.description ?? 'Works', uom: 'item', qty: 1, rate: line.amount, amount: line.amount, costCode: line.costCode })),
      subtotal, totals: { net: subtotal, vat: 0, gross: subtotal }, vatRateDefault: 0, retentionRateDefault: 0.05,
      approval: { status: 'Draft', history: [] }, status: 'Draft', archived: false,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    // PO-001 Slice 7A: production-shaped fixture; split codes are onboarded before submission.
    await establishOrderCodes(pool, clientId, po);
    created.pos.push(po.poNumber);
    const submitted = await request(app).post(`/api/po/${po.poNumber}/request-approval`).send({});
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    const approved = await request(app).post(`/api/po/${po.poNumber}/approve`).send({ status: 'Approved', note: 'Slice 4 test' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const packageId = approved.body.contractPackage.packageId;
    created.packages.push(packageId);
    return { development, supplierId, po, packageId };
  }

  // A legacy single-code package (activation off), materialised from an approved PO.
  async function legacyPackage(amount) {
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const poNumber = nextPo();
    const po = {
      poNumber, type: 'S', supplierId, supplierSnapshot: { name: 'Legacy Fencing' }, developmentId: development.id,
      developmentNumber: development.jobNumber, developmentName: development.developmentName,
      development: { id: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName },
      costRef: { developmentId: development.id, costCode: '5545' }, items: [{ description: 'Fencing', qty: 1, rate: amount, amount, costCode: '5545' }],
      subtotal: amount, totals: { net: amount, vat: 0, gross: amount }, vatRateDefault: 0, retentionRateDefault: 0.05,
      approval: { status: 'Approved', history: [] }, status: 'Approved', archived: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [poNumber, po, clientId]);
    created.pos.push(poNumber);
    const materialised = await request(app).post('/api/packages/materialise').send({ developmentId: development.id });
    assert.equal(materialised.status, 200);
    const pkg = materialised.body.packages.find((item) => item.supplierId === supplierId);
    created.packages.push(pkg.id);
    assert.equal(pkg.identityBasis, 'legacy_cost_code');
    return pkg;
  }

  const putMatrix = (packageId, body, version) => request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', valuationModel: 2, ...body, ...(version ? { version } : {}) });
  async function saveMatrix(packageId, body, version) {
    const res = await putMatrix(packageId, body, version);
    assert.ok([200, 201].includes(res.status), JSON.stringify(res.body));
    return res.body;
  }
  const base = (packageId, id = '') => `/api/packages/${packageId}/certificates${id ? `/${id}` : ''}`;
  async function create(packageId) {
    const res = await request(app).post(base(packageId)).send({ actor: 'slice-4' });
    assert.equal(res.status, 201, res.body?.message);
    return res.body;
  }
  const patch = (packageId, cert, progress) => request(app).patch(base(packageId, cert.id)).send({ actor: 'slice-4', version: cert.version, progress });
  const submit = (packageId, cert) => request(app).post(`${base(packageId, cert.id)}/submit`).send({ actor: 'slice-4', version: cert.version });
  async function lock(packageId, submitted) {
    const res = await request(app).post(`${base(packageId, submitted.id)}/approve`).send({ actor: 'slice-4', version: submitted.version });
    assert.equal(res.status, 200, res.body?.message);
    assert.equal(res.body.status, 'locked');
    return res.body;
  }
  async function certify(packageId, progress) {
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, progress);
    assert.equal(saved.status, 200, saved.body?.message);
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    return lock(packageId, submitted.body);
  }
  const cell = (cert, plotId, stageKey) => cert.valuationSnapshot.cells.find((item) => item.plotId === plotId && item.stageKey === stageKey);
  const itemCell = (cert, itemId, stageKey = 'whole') => cell(cert, `item:${itemId}`, stageKey);
  const rowOf = async (id) => (await pool.query('SELECT payload, gross_value, net_value, matrix_gross, retention, version, status, valuation_rounding_version FROM package_payment_certificates WHERE id = $1', [id])).rows[0];
  const reconciliation = async (packageId) => (await request(app).get(`/api/packages/${packageId}/matrix/reconciliation`)).body;
  // Current-certificate gross by attributed code (codes with no movement omitted).
  const byCode = (cert) => cert.valuationSnapshot.cells.filter((item) => item.thisCertificateValue !== 0).reduce((map, item) => {
    map[item.costCodeKey] = Math.round(((map[item.costCodeKey] || 0) + item.thisCertificateValue) * 100) / 100;
    return map;
  }, {});
  const sourceAuthority = async (cert) => (await rowOf(cert.id)).payload.sourceAuthoritySnapshot;
  const commitmentTotals = async (developmentId) => {
    const commitments = buildCommitmentsByCostCode(developmentId, await loadPurchaseOrdersForCvr(clientId, developmentId), [], []);
    return Object.fromEntries(commitments.totals);
  };

  async function resetState() {
    const packages = created.packages;
    if (packages.length) {
      await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots DISABLE TRIGGER USER');
      try { await pool.query('DELETE FROM package_payment_certificate_deadline_snapshots WHERE package_id = ANY($1::uuid[])', [packages]); }
      finally { await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots ENABLE TRIGGER USER'); }
      await pool.query('DELETE FROM subcontract_payment_application_audit WHERE application_id IN (SELECT id FROM subcontract_payment_applications WHERE package_id = ANY($1::uuid[]))', [packages]);
      await pool.query('DELETE FROM subcontract_payment_applications WHERE package_id = ANY($1::uuid[])', [packages]);
      await pool.query('DELETE FROM package_payment_certificate_audit WHERE certificate_id IN (SELECT id FROM package_payment_certificates WHERE package_id = ANY($1::uuid[]))', [packages]).catch(() => {});
      await pool.query('DELETE FROM package_payment_certificates WHERE package_id = ANY($1::uuid[])', [packages]);
    }
    for (const table of CONTRACT_TABLES) await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    try {
      await pool.query('DELETE FROM package_matrix_variance_acceptances WHERE client_id = $1', [clientId]);
      if (packages.length) await pool.query('DELETE FROM package_order_matrices WHERE package_id = ANY($1::uuid[])', [packages]);
      await pool.query('DELETE FROM package_order_lines WHERE client_id = $1', [clientId]);
      await pool.query('DELETE FROM package_contract_memberships WHERE client_id = $1', [clientId]);
      await pool.query('DELETE FROM package_purchase_orders WHERE client_id = $1 AND po_number LIKE $2', [clientId, `C4${run}-%`]);
      await pool.query('DELETE FROM purchase_order_package_intents WHERE client_id = $1', [clientId]);
      await pool.query(`DELETE FROM packages WHERE client_id = $1 AND (identity_basis = 'contract' OR supplier_id LIKE $2)`, [clientId, `sup-c4-${run}-%`]);
      await pool.query('DELETE FROM package_contract_activation_events WHERE client_id = $1', [clientId]);
    } finally {
      for (const table of CONTRACT_TABLES) await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
    }
    created.packages = [];
  }

  test.before(async () => {
    await prepareIntegrationTestDatabase(pool);
    assert.equal((await pool.query('SELECT current_database() AS db')).rows[0].db, 'buildlite_test');
    clientId = (await pool.query('SELECT id FROM clients WHERE is_active = true LIMIT 1')).rows[0].id;
    await resetState();
    await ensureCostCodes();
  });
  test.afterEach(resetState);
  test.after(async () => {
    await resetState();
    await pool.query('ALTER TABLE purchase_order_terms_bindings DISABLE TRIGGER USER');
    try { await pool.query('DELETE FROM purchase_order_terms_bindings WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]); }
    finally { await pool.query('ALTER TABLE purchase_order_terms_bindings ENABLE TRIGGER USER'); }
    await pool.query('DELETE FROM purchase_order_terms_overrides WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]);
    await pool.query('DELETE FROM purchase_orders WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]);
    await pool.query('DELETE FROM development_subcontract_terms_defaults WHERE client_id = $1 AND development_id = ANY($2::text[])', [clientId, created.developments]);
    await pool.query('DELETE FROM subcontract_terms_audit WHERE client_id = $1 AND (family_id = ANY($2::uuid[]) OR po_number = ANY($3::text[]))', [clientId, created.families, created.pos]);
    await pool.query('DELETE FROM subcontract_terms_versions WHERE client_id = $1 AND family_id = ANY($2::uuid[])', [clientId, created.families]);
    await pool.query('DELETE FROM subcontract_terms_families WHERE client_id = $1 AND id = ANY($2::uuid[])', [clientId, created.families]);
    await pool.query('DELETE FROM cost_codes WHERE id = ANY($1::uuid[])', [created.costCodes]);
    await pool.query('DELETE FROM suppliers WHERE id = ANY($1::text[])', [created.suppliers]);
    await removeEstablishment(pool, clientId, created.developments);
    await pool.query('DELETE FROM developments WHERE id = ANY($1::text[])', [created.developments]);
    await pool.end();
  });

  // ------------------------------------------------------------------ fixtures

  // Groundworks (£2,000,000 over seven codes) with a mixed matrix reconciling to the order
  // by code: Roads 5,000 m² × £50 + wearing course £200,000 = £450,000 (5510); Sewers foul
  // £200,000 + storm £150,000 = £350,000 (5520); 100 plots × Foundations £5,000 (5110) and
  // Oversites £4,000 (5120); Plot drainage stages £75,000 + £75,000 (5530); External works
  // £100,000 (5571); Topsoil 2,500 m³ × £20 = £50,000 (5580).
  function groundworksMatrix(overrides = {}) {
    const plots = Array.from({ length: 100 }, (_, index) => ({ id: `plot-${index + 1}`, label: `Plot ${index + 1}`, values: [5000, 4000] }));
    return {
      committedValue: 2000000,
      stages: ['Foundations', 'Oversites'], stageIds: ['st-found', 'st-over'], stageCostCodes: ['5110', '5120'],
      plots,
      items: [
        { id: 'roads-base', label: 'Roads base course', basis: 'quantity', unit: 'm²', quantity: 5000, rate: 50, costCode: '5510' },
        { id: 'roads-wearing', label: 'Roads wearing course', basis: 'percent', value: 200000, costCode: '5510' },
        { id: 'sewers-foul', label: 'Sewers foul', basis: 'percent', value: 200000, costCode: '5520' },
        { id: 'sewers-storm', label: 'Sewers storm', basis: 'percent', value: 150000, costCode: '5520' },
        { id: 'drainage', label: 'Plot drainage', basis: 'stages', costCode: '5530', stages: [{ id: 'dr-1', label: 'First fix', value: 75000 }, { id: 'dr-2', label: 'Second fix', value: 75000 }] },
        { id: 'external', label: 'External works', basis: 'percent', value: 100000, costCode: '5571' },
        { id: 'topsoil', label: 'Topsoil', basis: 'quantity', unit: 'm³', quantity: 2500, rate: 20, costCode: '5580' },
      ],
      ...overrides,
    };
  }
  async function groundworks() {
    const fixture = await contractPackage(Object.entries(ORDER_BY_CODE).map(([code, amount]) => ({ costCode: label(code), amount, description: LABELS[code] })));
    fixture.matrix = await saveMatrix(fixture.packageId, groundworksMatrix());
    return fixture;
  }
  const foundationsPlots = (from, to, value = 100) => merge(...Array.from({ length: to - from + 1 }, (_, i) => pct(`plot-${from + i}`, 'st-found', value)));

  // Mandatory fencing fixture (single code 5545; matrix = order = £19,518.36).
  function fencingMatrix(overrides = {}) {
    return {
      committedValue: FENCING.orderValue,
      stages: ['Posts', 'Gates'], stageIds: ['st-posts', 'st-gates'],
      plots: ['P1', 'P2', 'P3', 'P4'].map((id) => ({ id, label: `Plot ${id.slice(1)}`, values: [500, 504.59] })),
      items: [
        { id: 'pond', label: 'Pond fencing', basis: 'quantity', unit: 'm', quantity: FENCING.pondContractQuantity, rate: FENCING.rate },
        { id: 'acoustic', label: 'Acoustic fencing', basis: 'percent', value: 6000 },
        { id: 'temporary', label: 'Temporary fencing', basis: 'stages', stages: [{ id: 'tf-erect', label: 'Erect', value: 1000 }, { id: 'tf-dismantle', label: 'Dismantle', value: 500 }] },
      ],
      ...overrides,
    };
  }
  async function fencing() {
    const fixture = await contractPackage([{ costCode: label('5545'), amount: FENCING.orderValue, description: 'Plot fencing package' }]);
    fixture.matrix = await saveMatrix(fixture.packageId, fencingMatrix());
    return fixture;
  }

  // ------------------------------------------------------------------ S12 mixed valuation

  test('S12 mixed valuation: quantity, percentage and plot-stage work in one cumulative certificate', async () => {
    const expected = expectedFor('S12');
    const { packageId, development } = await groundworks();
    const recon = await reconciliation(packageId);
    assert.equal(recon.ready, true, JSON.stringify(recon));
    assert.deepEqual(recon.codes.map((code) => [code.costCodeKey, code.matrixValue, code.orderValue, code.status]).sort(),
      Object.entries(ORDER_BY_CODE).map(([code, amount]) => [code, amount, amount, 'reconciled']).sort());

    const c1 = await certify(packageId, merge(qty('roads-base', 1800), itemPct('sewers-foul', 35), foundationsPlots(1, 10)));
    assert.deepEqual([c1.grossValue, c1.retention, c1.netValue], [expected.gross, expected.retention, expected.net]);
    assert.deepEqual(byCode(c1), expected.byCode);
    const roads = itemCell(c1, 'roads-base');
    assert.deepEqual([roads.basis, roads.rowKind, roads.unit, roads.rate, roads.contractQuantity, roads.cumulativeQuantity, roads.thisCertificateValue, roads.costCodeKey],
      ['quantity', 'item', 'm²', 50, 5000, 1800, 90000, '5510']);
    const plot = cell(c1, 'plot-1', 'st-found');
    assert.deepEqual([plot.basis, plot.stageId, plot.stageLabel, plot.costCodeKey, plot.thisCertificateValue], ['plot_stage', 'st-found', 'Foundations', '5110', 5000]);
    assert.equal(c1.valuationSnapshot.valuationModel, 2);
    assert.equal(c1.valuationSnapshot.roundingVersion, 'cumulative_entitlement_v1');
    assert.equal((await rowOf(c1.id)).valuation_rounding_version, 'cumulative_entitlement_v1');
    // Original commitment by code is unchanged by certification.
    const commitment = await commitmentTotals(development.id);
    for (const [code, amount] of Object.entries(ORDER_BY_CODE)) assert.equal(commitment[code], amount);
  });

  // ------------------------------------------------------------------ S0019 hosted UAT (7 Dec 2026)

  test('S0019: imported plot matrix (workbook Cost Code row, house types) plus remaining order lines by % reconcile £858,000 in one certificate', async () => {
    const { packageId, development } = await contractPackage([
      { costCode: label('2420'), amount: 125000, description: 'Sewers' },
      { costCode: label('4210'), amount: 150000, description: 'Roads' },
      { costCode: label('5110'), amount: 358000, description: 'Foundations' },
      { costCode: label('5515'), amount: 175000, description: 'Drives' },
      { costCode: label('3342'), amount: 50000, description: 'Services' },
    ]);
    // The body the client sends after importing S0019 Matrix.xlsx: 75 plots, two stages, the
    // workbook's Cost Code row as stage codes and House type as a plot attribute.
    const plots = Array.from({ length: 75 }, (_, i) => ({
      id: `plot-${i}-${i + 1}`, label: String(i + 1), houseType: i % 2 ? '242 A' : '354',
      values: i === 74 ? [4773.58, 2333.58] : [4773.33, 2333.33],
    }));
    const grid = { committedValue: 858000, stages: ['Plot Build G Works', 'Drives'], stageIds: ['st-pbgw', 'st-drives'], stageCostCodes: ['5110', '5515'], plots };
    const imported = await saveMatrix(packageId, { ...grid, items: [] });
    assert.equal(imported.plots[1].houseType, '242 A', 'house type is kept as a plot attribute');

    const before = await reconciliation(packageId);
    assert.deepEqual(Object.fromEntries(before.codes.map((code) => [code.costCodeKey, [code.matrixValue, code.orderValue, code.status, code.description]])), {
      2420: [0, 125000, 'variance', 'Sewers'],
      3342: [0, 50000, 'variance', 'Services'],
      4210: [0, 150000, 'variance', 'Roads'],
      5110: [358000, 358000, 'reconciled', 'Foundations'],
      5515: [175000, 175000, 'reconciled', 'Drives'],
    }, 'the plot matrix covers 5110 and 5515 exactly; the remaining order lines carry their approved wording');
    assert.equal(before.ready, false, 'unvalued order scope blocks certification');

    // Remaining order scope adopted by % complete at the approved values (no re-keying).
    await saveMatrix(packageId, {
      ...grid,
      stageIds: imported.stageIds,
      items: [
        { id: 'sewers', label: 'Sewers', basis: 'percent', costCode: '2420', value: 125000 },
        { id: 'roads', label: 'Roads', basis: 'percent', costCode: '4210', value: 150000 },
        { id: 'services', label: 'Services', basis: 'percent', costCode: '3342', value: 50000 },
      ],
    }, imported.version);
    const after = await reconciliation(packageId);
    assert.equal(after.ready, true, JSON.stringify(after));
    assert.deepEqual(after.totals, { matrixValue: 858000, orderValue: 858000, variance: 0 });
    assert.ok(after.codes.every((code) => code.status === 'reconciled'));

    // One consolidated certificate: plots 1–10 complete on both stages, Sewers 20%, Roads 10%, Services 50%.
    const plotProgress = merge(...Array.from({ length: 10 }, (_, i) => merge(pct(`plot-${i}-${i + 1}`, 'st-pbgw', 100), pct(`plot-${i}-${i + 1}`, 'st-drives', 100))));
    const c1 = await certify(packageId, merge(plotProgress, itemPct('sewers', 20), itemPct('roads', 10), itemPct('services', 50)));
    const expectedByCode = { 2420: 25000, 3342: 25000, 4210: 15000, 5110: 47733.3, 5515: 23333.3 };
    assert.deepEqual(byCode(c1), expectedByCode);
    assert.deepEqual([c1.grossValue, c1.retention], [136066.6, 6803.33]);
    assert.equal(cell(c1, 'plot-0-1', 'st-pbgw').houseType, '354');

    // CVR: certified cost lands on each code; the commitment by code is unchanged.
    const certificates = (await pool.query('SELECT * FROM package_payment_certificates WHERE client_id = $1 AND development_id = $2', [clientId, development.id])).rows.map((row) => certificateRowToDocument(row, []));
    const certified = buildCertifiedByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), certificates);
    assert.deepEqual(Object.fromEntries([...certified.totals].filter(([, value]) => value !== 0)), expectedByCode);
    const commitment = await commitmentTotals(development.id);
    assert.deepEqual([commitment['2420'], commitment['4210'], commitment['5110'], commitment['5515'], commitment['3342']], [125000, 150000, 358000, 175000, 50000]);
  });

  // ------------------------------------------------------------------ S0019 exact monetary assessment

  // Valhalla UAT (7 Dec 2026): a percentage-valued non-plot item assessed as an exact cumulative £.
  const assess = (itemId, cumulativeAssessmentPence, correctionReason) => ({
    [buildCellId(`item:${itemId}`, 'whole')]: { plotId: `item:${itemId}`, stageKey: 'whole', cumulativeAssessmentPence, ...(correctionReason ? { correctionReason } : {}) },
  });
  async function roadsPackage() {
    const { packageId, development } = await contractPackage([
      { costCode: label('5110'), amount: 1000, description: 'Foundations' },
      { costCode: label('4210'), amount: 150000, description: 'Roads' },
      { costCode: label('2420'), amount: 125000, description: 'Sewers' },
    ]);
    await saveMatrix(packageId, {
      committedValue: 276000, stages: ['Slab'], stageIds: ['st-slab'], stageCostCodes: ['5110'],
      plots: [{ id: 'P1', label: '1', values: [1000] }],
      items: [
        { id: 'roads', label: 'Roads', basis: 'percent', costCode: '4210', value: 150000 },
        { id: 'sewers', label: 'Sewers', basis: 'percent', costCode: '2420', value: 125000 },
      ],
    });
    return { packageId, development };
  }
  const certifiedOnCode = async (developmentId, code) => {
    const certificates = (await pool.query('SELECT * FROM package_payment_certificates WHERE client_id = $1 AND development_id = $2', [clientId, developmentId])).rows.map((row) => certificateRowToDocument(row, []));
    return buildCertifiedByCostCode(developmentId, await loadPurchaseOrdersForCvr(clientId, developmentId), certificates).totals.get(code);
  };

  test('S0019 monetary assessment: £12,500 exact through save, reload, submission, approval, lock, schedule and CVR; then £20,000, a governed reduction to £18,000, and 50%', async () => {
    const { packageId, development } = await roadsPackage();

    // 1. £12,500 is the exact cumulative assessment; repeated save and reload never drift.
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, merge(assess('roads', 1250000), itemPct('sewers', 50)));
    assert.equal(saved.status, 200, saved.body?.message);
    const resaved = await patch(packageId, saved.body, saved.body.progress);
    assert.equal(resaved.status, 200, resaved.body?.message);
    assert.deepEqual(resaved.body.progress[buildCellId('item:roads', 'whole')], { plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 1250000 });
    const reloaded = (await request(app).get(base(packageId, draft.id))).body;
    assert.deepEqual(reloaded.progress, resaved.body.progress);
    const submitted = await submit(packageId, resaved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    const c1 = await lock(packageId, submitted.body);
    // 2. Percentage entry on the unassessed item: 50% of £125,000.
    assert.deepEqual([c1.grossValue, itemCell(c1, 'sewers').thisCertificateValue], [12500 + 62500, 62500]);
    const roads1 = itemCell(c1, 'roads');
    assert.deepEqual(
      [roads1.calculationBasis, roads1.cumulativeAssessmentPence, roads1.previousValue, roads1.thisCertificateValue, roads1.certifiedToDateValue, roads1.cumulativePct],
      ['cumulative_assessment_v1', 1250000, 0, 12500, 12500, 8.33],
      'the exact £12,500 is frozen; 8.33% is indicative only',
    );
    assert.equal(itemCell(c1, 'sewers').calculationBasis, undefined, 'percentage entries keep the percentage calculation');
    assert.equal(await certifiedOnCode(development.id, '4210'), 12500);

    // 3. Cumulative £20,000 after £12,500 actually certified: movement £7,500.
    const c2 = await certify(packageId, assess('roads', 2000000));
    assert.deepEqual([itemCell(c2, 'roads').previousValue, itemCell(c2, 'roads').thisCertificateValue, itemCell(c2, 'roads').certifiedToDateValue], [12500, 7500, 20000]);

    // 4. Reduction to £18,000 is a governed correction: refused without a reason, then −£2,000.
    const d3 = await create(packageId);
    const unreasoned = await patch(packageId, d3, assess('roads', 1800000));
    assert.equal(unreasoned.status, 400);
    assert.match(unreasoned.body.message, /correction reason is required to reduce previously certified value/);
    const corrected = await patch(packageId, d3, assess('roads', 1800000, 'Remeasured: kerbs not laid'));
    assert.equal(corrected.status, 200, corrected.body?.message);
    const audit = corrected.body.auditHistory.find((item) => item.action === 'progress_correction');
    assert.deepEqual(JSON.parse(audit.comment).corrections, [{
      plotId: 'item:roads', stageKey: 'whole', basis: 'percent', calculationBasis: 'cumulative_assessment_v1',
      previousCertifiedValue: 20000, revisedCumulativeValue: 18000, creditValue: -2000, reason: 'Remeasured: kerbs not laid',
    }]);
    const s3 = await submit(packageId, corrected.body);
    assert.equal(s3.status, 200, s3.body?.message);
    const c3 = await lock(packageId, s3.body);
    assert.deepEqual([itemCell(c3, 'roads').thisCertificateValue, itemCell(c3, 'roads').certifiedToDateValue, itemCell(c3, 'roads').correctionReason], [-2000, 18000, 'Remeasured: kerbs not laid']);
    assert.equal((await sourceAuthority(c3)).orderedProgressCorrectionGross, -2000, 'the reduction restores the ordered authority it consumed');

    // Percentage entry after an assessed history: 12% → 50% is £75,000 cumulative, so +£57,000.
    const c4 = await certify(packageId, itemPct('roads', 38));
    const roads4 = itemCell(c4, 'roads');
    assert.deepEqual([roads4.calculationBasis, roads4.previousValue, roads4.thisCertificateValue, roads4.certifiedToDateValue, roads4.cumulativePct], ['cumulative_assessment_v1', 18000, 57000, 75000, 50]);

    // 5. Locked history verifies from frozen pence: the schedule and CVR agree, no drift.
    const documents = await scheduleDocuments([c1.id, c2.id, c3.id, c4.id]);
    const schedule = buildValuationSchedule(documents[3], documents.slice(0, 3));
    assert.equal(schedule.available, true, schedule.message);
    const roadsRow = schedule.rows.find((item) => item.kind === 'Ordered works' && item.reference === 'Roads');
    assert.deepEqual([roadsRow.previousCertified, roadsRow.thisCertificate, roadsRow.certifiedToDate], [18000, 57000, 75000]);
    assert.equal(schedule.rows.some((item) => item.kind === 'Matrix rounding reconciliation'), false);
    assert.equal(await certifiedOnCode(development.id, '4210'), 75000);
    const c5 = await create(packageId);
    const idle = await patch(packageId, c5, itemPct('sewers', 10));
    assert.equal(idle.status, 200, idle.body?.message);
    const unmoved = await submit(packageId, idle.body);
    assert.equal(unmoved.status, 200, unmoved.body?.message);
    const c5Locked = await lock(packageId, unmoved.body);
    assert.equal(c5Locked.grossValue, 12500, 'only Sewers moves (10% of £125,000)');
    assert.deepEqual([itemCell(c5Locked, 'roads').thisCertificateValue, itemCell(c5Locked, 'roads').certifiedToDateValue], [0, 75000], 'the unmoved assessed Roads certifies nothing and keeps £75,000');
  });

  test('S0019 monetary assessment: validated server-side against the approved value; one entry method per cell; percentage-only history stays valid', async () => {
    const { packageId } = await roadsPackage();
    const draft = await create(packageId);
    const over = await patch(packageId, draft, assess('roads', 15000001));
    assert.equal(over.status, 400);
    assert.match(over.body.message, /cannot exceed the approved value of £150000\.00/);
    const both = await patch(packageId, draft, { [buildCellId('item:roads', 'whole')]: { plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 100, thisCertificatePct: 5 } });
    assert.equal(both.status, 400);
    assert.match(both.body.message, /either a cumulative assessment or a movement, not both/);
    const fractional = await patch(packageId, draft, assess('roads', 1250000.5));
    assert.equal(fractional.status, 400);
    const plotCell = await patch(packageId, draft, { [buildCellId('P1', 'st-slab')]: { plotId: 'P1', stageKey: 'st-slab', cumulativeAssessmentPence: 50000 } });
    assert.equal(plotCell.status, 400);
    assert.match(plotCell.body.message, /available only for non-plot items valued by percentage complete/);

    // 6. A historical percentage-only certificate (8.33% → £12,495) stays valid; a later £12,500
    //    assessment certifies only the £5 difference from the amount actually certified.
    const legacy = await patch(packageId, draft, itemPct('roads', 8.33));
    assert.equal(legacy.status, 200, legacy.body?.message);
    const legacySubmitted = await submit(packageId, legacy.body);
    assert.equal(legacySubmitted.status, 200, legacySubmitted.body?.message);
    const c1 = await lock(packageId, legacySubmitted.body);
    assert.deepEqual([itemCell(c1, 'roads').calculationBasis, itemCell(c1, 'roads').thisCertificateValue], [undefined, 12495]);
    const c2 = await certify(packageId, assess('roads', 1250000));
    assert.deepEqual([itemCell(c2, 'roads').previousValue, itemCell(c2, 'roads').thisCertificateValue, itemCell(c2, 'roads').certifiedToDateValue], [12495, 5, 12500]);
    const c3 = await certify(packageId, itemPct('sewers', 10));
    assert.deepEqual([itemCell(c3, 'roads').thisCertificateValue, itemCell(c3, 'roads').certifiedToDateValue], [0, 12500], 'the actual assessed position carries forward unchanged');
    const documents = await scheduleDocuments([c1.id, c2.id, c3.id]);
    const schedule = buildValuationSchedule(documents[2], documents.slice(0, 2));
    assert.equal(schedule.available, true, schedule.message);
    const roadsRow = schedule.rows.find((item) => item.kind === 'Ordered works' && item.reference === 'Roads');
    assert.deepEqual([roadsRow.previousCertified, roadsRow.thisCertificate, roadsRow.certifiedToDate], [12500, 0, 12500]);
  });

  // Codex P1 (7 Dec 2026): the measured branch returned before the unsupported-method check,
  // so a monetary assessment replaced a saved quantity and certified £0 with a 200.
  test('S0019 monetary assessment: refused for measured, staged and plot cells before any persistence; saved progress stays intact', async () => {
    const { packageId } = await contractPackage([
      { costCode: label('5110'), amount: 1000, description: 'Foundations' },
      { costCode: label('4210'), amount: 150000, description: 'Roads' },
      { costCode: label('5510'), amount: 10000, description: 'Kerbs' },
      { costCode: label('5530'), amount: 2000, description: 'Drainage' },
    ]);
    await saveMatrix(packageId, {
      committedValue: 163000, stages: ['Slab'], stageIds: ['st-slab'], stageCostCodes: ['5110'],
      plots: [{ id: 'P1', label: '1', values: [1000] }],
      items: [
        { id: 'roads', label: 'Roads', basis: 'percent', costCode: '4210', value: 150000 },
        { id: 'kerbs', label: 'Kerbs', basis: 'quantity', unit: 'm', quantity: 100, rate: 100, costCode: '5510' },
        { id: 'drainage', label: 'Drainage', basis: 'stages', costCode: '5530', stages: [{ id: 'dr-1', label: 'First fix', value: 1000 }, { id: 'dr-2', label: 'Second fix', value: 1000 }] },
      ],
    });
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, merge(qty('kerbs', 25), pct('item:drainage', 'dr-1', 50), pct('P1', 'st-slab', 40)));
    assert.equal(saved.status, 200, saved.body?.message);
    const savedRow = await rowOf(draft.id);
    const kerbsId = buildCellId('item:kerbs', 'whole');
    assert.equal(savedRow.payload.progress[kerbsId].thisCertificateQuantity, 25);

    // The exact reproduction, then the same input on a staged item and a plot cell.
    for (const [progress, label] of [
      [assess('kerbs', 1250000), 'Kerbs'],
      [{ [buildCellId('item:drainage', 'dr-1')]: { plotId: 'item:drainage', stageKey: 'dr-1', cumulativeAssessmentPence: 75000 } }, 'Drainage'],
      [{ [buildCellId('P1', 'st-slab')]: { plotId: 'P1', stageKey: 'st-slab', cumulativeAssessmentPence: 50000 } }, '1'],
    ]) {
      const refused = await patch(packageId, saved.body, progress);
      assert.equal(refused.status, 400, `${label}: ${JSON.stringify(refused.body)}`);
      assert.match(refused.body.message, /available only for non-plot items valued by percentage complete/);
      const row = await rowOf(draft.id);
      assert.equal(row.version, savedRow.version, 'nothing is persisted');
      assert.deepEqual(row.payload.progress, savedRow.payload.progress, 'the saved quantity, staged and plot progress stay intact');
    }

    // Valid measured quantity and supported percentage / monetary entry are unaffected.
    const valid = await patch(packageId, saved.body, merge(qty('kerbs', 30), assess('roads', 1250000)));
    assert.equal(valid.status, 200, valid.body?.message);
    const submitted = await submit(packageId, valid.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    const locked = await lock(packageId, submitted.body);
    assert.deepEqual([itemCell(locked, 'kerbs').cumulativeQuantity, itemCell(locked, 'kerbs').thisCertificateValue], [30, 3000]);
    assert.deepEqual([itemCell(locked, 'roads').calculationBasis, itemCell(locked, 'roads').thisCertificateValue], ['cumulative_assessment_v1', 12500]);
  });

  // Codex reproduction (7 Dec 2026): 5110 and 5110.0 are distinct valid codes in the company master.
  test('S0019 follow-up: a workbook stage code 5110.0 attributes to 5110.0, never to the distinct code 5110', async () => {
    const { packageId } = await contractPackage([
      { costCode: label('5110'), amount: 1000, description: 'Foundations' },
      { costCode: label('5110.0'), amount: 100, description: 'Foundations extras' },
    ]);
    const saved = await saveMatrix(packageId, {
      committedValue: 1100, stages: ['Slab', 'Extras'], stageIds: ['st-slab', 'st-extras'], stageCostCodes: ['5110', '5110.0'],
      plots: [{ id: 'plot-1', label: '1', values: [1000, 100] }], items: [],
    });
    assert.deepEqual(saved.stageCostCodes, ['5110', '5110.0'], 'stage codes keep their textual identity');
    const rec = await reconciliation(packageId);
    assert.equal(rec.ready, true, JSON.stringify(rec));
    assert.deepEqual(Object.fromEntries(rec.codes.map((code) => [code.costCodeKey, code.matrixValue])), { 5110: 1000, '5110.0': 100 });

    const certificate = await certify(packageId, merge(pct('plot-1', 'st-slab', 100), pct('plot-1', 'st-extras', 100)));
    assert.deepEqual(byCode(certificate), { 5110: 1000, '5110.0': 100 }, 'the £100 lands on 5110.0, not 5110');
  });

  test('S0019 follow-up: a workbook stage code not on the order is reported, never substituted with a similar code', async () => {
    const { packageId } = await contractPackage([{ costCode: label('5110'), amount: 1000, description: 'Foundations' }]);
    await saveMatrix(packageId, {
      committedValue: 1000, stages: ['Slab', 'Extras'], stageIds: ['st-slab', 'st-extras'], stageCostCodes: ['5110', '5110.0'],
      plots: [{ id: 'plot-1', label: '1', values: [900, 100] }], items: [],
    });
    const rec = await reconciliation(packageId);
    assert.equal(rec.ready, false, 'an unresolved reference blocks certification');
    assert.deepEqual(Object.fromEntries(rec.codes.map((code) => [code.costCodeKey, code.matrixValue])), { 5110: 900 }, '5110.0 is not folded into 5110');
    assert.deepEqual(rec.unattributed.map((item) => item.issue), ['code-not-on-order']);
  });

  // ------------------------------------------------------------------ S19 / S20

  test('S19 signed quantity and plot-stage corrections carry forward; S20 quantity bounds', async () => {
    const expected = expectedFor('S19');
    const { packageId } = await groundworks();
    await certify(packageId, merge(qty('roads-base', 1800), foundationsPlots(1, 10)));
    await certify(packageId, foundationsPlots(11, 25));

    // Corrections without a reason are rejected and nothing is saved.
    const draft = await create(packageId);
    const noReason = await patch(packageId, draft, qty('roads-base', -50));
    assert.equal(noReason.status, 400);
    assert.match(noReason.body.message, /correction reason is required/);

    const corrected = await patch(packageId, draft, merge(qty('roads-base', -50, 'Remeasured base course: 1,750 m² laid'), pct('plot-25', 'st-found', -100, 'Plot 25 foundations not complete')));
    assert.equal(corrected.status, 200, corrected.body?.message);
    const submitted3 = await submit(packageId, corrected.body);
    assert.equal(submitted3.status, 200, submitted3.body?.message);
    const c3 = await lock(packageId, submitted3.body);
    const roads = itemCell(c3, 'roads-base');
    assert.deepEqual([roads.previousQuantity, roads.thisCertificateQuantity, roads.cumulativeQuantity], [1800, -50, 1750]);
    assert.equal(roads.thisCertificateValue, expected.quantityMovement);
    assert.equal(roads.certifiedToDateValue, expected.quantityCumulative);
    assert.equal(roads.correctionReason, 'Remeasured base course: 1,750 m² laid');
    assert.equal(cell(c3, 'plot-25', 'st-found').thisCertificateValue, expected.plotMovement);
    const foundationsToDate = c3.valuationSnapshot.cells.filter((item) => item.costCodeKey === '5110').reduce((sum, item) => sum + item.certifiedToDateValue, 0);
    assert.equal(foundationsToDate, expected.plotCumulative);
    assert.equal(c3.grossValue, expected.quantityMovement + expected.plotMovement);
    const audit = corrected.body.auditHistory.find((item) => item.action === 'progress_correction');
    assert.ok(audit, 'correction audited');
    const corrections = JSON.parse(audit.comment).corrections;
    assert.deepEqual(corrections.find((item) => item.plotId === 'item:roads-base'),
      { plotId: 'item:roads-base', stageKey: 'whole', basis: 'quantity', unit: 'm²', previousCumulativeQuantity: 1800, correctionQuantity: -50, revisedCumulativeQuantity: 1750, creditValue: -2500, reason: 'Remeasured base course: 1,750 m² laid' });
    // Slice 2 invariant: a governed quantity correction restores the ordered authority its
    // own identity consumed; it is not a signed unapproved credit or a variation.
    assert.equal((await sourceAuthority(c3)).orderedProgressCorrectionGross, expected.quantityMovement + expected.plotMovement);

    const c4 = await certify(packageId, qty('roads-base', 150));
    const carried = itemCell(c4, 'roads-base');
    assert.deepEqual([carried.previousQuantity, carried.cumulativeQuantity, carried.thisCertificateValue, carried.certifiedToDateValue],
      [1750, 1900, expected.carryForwardMovement, expected.carryForwardCumulative]);

    // S20: cumulative quantity bounds (contract 5,000 m², certified 1,900 m²).
    const bounds = expectedFor('S20');
    const d5 = await create(packageId);
    const over = await patch(packageId, d5, qty('roads-base', bounds.contractQuantity - 1900 + 0.5));
    assert.equal(over.status, 400);
    assert.match(over.body.message, /cannot exceed the contract quantity of 5000 m².*Variation Account/);
    const below = await patch(packageId, d5, qty('roads-base', -1900.5, 'Remove all'));
    assert.equal(below.status, 400);
    assert.match(below.body.message, /below zero/);
    const percentage = await patch(packageId, d5, itemPct('roads-base', 10));
    assert.equal(percentage.status, 400);
    assert.match(percentage.body.message, /measured by quantity/);
    const exact = await patch(packageId, d5, qty('roads-base', bounds.contractQuantity - 1900));
    assert.equal(exact.status, 200, exact.body?.message);
  });

  // ------------------------------------------------------------------ S13 offsetting discrepancy

  test('S13 offsetting per-code discrepancies block until accepted; acceptance changes no commitment or authority', async () => {
    const expected = expectedFor('S13');
    const { packageId, development } = await contractPackage([
      { costCode: label('5510'), amount: 450000, description: 'Roads' },
      { costCode: label('5520'), amount: 350000, description: 'Sewers' },
    ]);
    const matrix = await saveMatrix(packageId, {
      committedValue: 800000, stages: [], stageIds: [], plots: [],
      items: [
        { id: 'roads', label: 'Roads', basis: 'percent', value: 455000, costCode: '5510' },
        { id: 'sewers', label: 'Sewers', basis: 'percent', value: 345000, costCode: '5520' },
      ],
    });
    const recon = await reconciliation(packageId);
    assert.equal(recon.totals.variance, expected.totalVariance, 'a zero total ...');
    assert.equal(recon.ready, false, '... never hides code-level offsets');
    assert.deepEqual(Object.fromEntries(recon.codes.map((code) => [code.costCodeKey, code.variance])), expected.variance);
    assert.deepEqual(Object.fromEntries(recon.codes.map((code) => [code.costCodeKey, code.matrixValue])), expected.matrixByCode);
    assert.deepEqual(Object.fromEntries(recon.codes.map((code) => [code.costCodeKey, code.orderValue])), expected.orderByCode);

    // Draft progress may be recorded, but submission on an unreconciled code is blocked.
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, itemPct('roads', 10));
    assert.equal(saved.status, 200, saved.body?.message);
    const blocked = await submit(packageId, saved.body);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.reason, 'matrix-variance-unaccepted');
    assert.match(blocked.body.message, /accept the variance with a reason/);

    // Acceptance needs a reason and the current evidence; stale evidence is refused.
    const noReason = await request(app).post(`/api/packages/${packageId}/matrix/variance-acceptances`).send({ costCodeKey: '5510', matrixVersion: matrix.version, orderLineFingerprint: recon.orderLineFingerprint });
    assert.equal(noReason.status, 400);
    const stale = await request(app).post(`/api/packages/${packageId}/matrix/variance-acceptances`).send({ costCodeKey: '5510', reason: 'Tender breakdown', matrixVersion: matrix.version - 1 || 99, orderLineFingerprint: recon.orderLineFingerprint });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.reason, 'stale-reconciliation');
    const accepted = await request(app).post(`/api/packages/${packageId}/matrix/variance-acceptances`)
      .send({ costCodeKey: '5510', reason: 'Contractor breakdown allocates £5,000 of sewer connections to roads', matrixVersion: matrix.version, orderLineFingerprint: recon.orderLineFingerprint, variance: 5000 });
    assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
    const roadsCode = accepted.body.codes.find((code) => code.costCodeKey === '5510');
    assert.equal(roadsCode.status, 'accepted');
    assert.equal(roadsCode.acceptance.reason, 'Contractor breakdown allocates £5,000 of sewer connections to roads');
    assert.equal(accepted.body.codes.find((code) => code.costCodeKey === '5520').status, 'variance');

    // Roads progress now submits; Sewers progress stays blocked until its own acceptance.
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    await lock(packageId, submitted.body);
    const sewersDraft = await create(packageId);
    const sewersSaved = await patch(packageId, sewersDraft, itemPct('sewers', 10));
    assert.equal((await submit(packageId, sewersSaved.body)).status, 409);

    // Acceptance never changes commitment (or budgets/forecasts derived from it).
    assert.deepEqual(await commitmentTotals(development.id), expected.commitmentAfterAcceptance);

    // ... and confers no authority beyond formal scope: Roads cannot be certified to the
    // full £455,000 matrix value, only within the £450,000 order-line scope.
    await request(app).delete(base(packageId, sewersDraft.id)).send({ actor: 'slice-4', version: sewersSaved.body.version });
    const roadsDraft = await create(packageId);
    const full = await patch(packageId, roadsDraft, itemPct('roads', 90));
    assert.equal(full.status, 400);
    assert.match(full.body.message, /would exceed the formal order scope of £450000\.00.*Variation Account/);
    const withinScope = await patch(packageId, roadsDraft, itemPct('roads', 88.9));
    assert.equal(withinScope.status, 200, withinScope.body?.message);
    assert.ok(withinScope.body.totals.grossWorksThisCertificate + 45500 <= expected.roadsFormalScope);

    // A later matrix change does not inherit the acceptance.
    const current = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;
    await saveMatrix(packageId, { committedValue: 800000, stages: [], stageIds: [], plots: [], items: current.items.map((item) => (item.id === 'roads' ? { ...item, label: 'Roads (renamed)' } : item)) }, current.version);
    const lapsed = (await reconciliation(packageId)).codes.find((code) => code.costCodeKey === '5510');
    assert.deepEqual([lapsed.status, lapsed.previousAcceptanceLapsed], ['variance', true]);

    // Acceptances are append-only evidence.
    await assert.rejects(pool.query('UPDATE package_matrix_variance_acceptances SET reason = $1 WHERE package_id = $2', ['edited', packageId]), /append-only/);
    await assert.rejects(pool.query('DELETE FROM package_matrix_variance_acceptances WHERE package_id = $1', [packageId]), /append-only/);
  });

  // ------------------------------------------------------------------ S15 missing attribution

  test('S15 missing or unknown attribution blocks only the affected items; attributed items certify', async () => {
    const { packageId } = await contractPackage([
      { costCode: label('5510'), amount: 450000, description: 'Roads' },
      { costCode: label('5520'), amount: 350000, description: 'Sewers' },
    ]);
    await saveMatrix(packageId, {
      committedValue: 800000, stages: [], stageIds: [], plots: [],
      items: [
        { id: 'roads', label: 'Roads', basis: 'percent', value: 450000 },
        { id: 'sewers', label: 'Sewers', basis: 'percent', value: 200000, costCode: '5520' },
        { id: 'storm', label: 'Storm', basis: 'percent', value: 150000, costCode: '9999' },
      ],
    });
    const recon = await reconciliation(packageId);
    assert.equal(recon.ready, expectedFor('S15').reconciled);
    assert.deepEqual(recon.unattributed.map((item) => [item.plotLabel, item.issue]), [['Roads', 'ambiguous'], ['Storm', 'code-not-on-order']]);
    const draft = await create(packageId);
    const unattributed = await patch(packageId, draft, itemPct('roads', 10));
    assert.equal(unattributed.status, 400);
    assert.match(unattributed.body.message, /choose which of the order's cost codes/);
    const unknown = await patch(packageId, draft, itemPct('storm', 10));
    assert.equal(unknown.status, 400);
    assert.match(unknown.body.message, /"9999" is not on the approved order/);
    const attributed = await patch(packageId, draft, itemPct('sewers', 35));
    assert.equal(attributed.status, 200, attributed.body?.message);
    assert.equal(attributed.body.totals.grossWorksThisCertificate, expectedFor('S15').attributedGross);
  });

  // ------------------------------------------------------------------ mandatory fencing fixture

  test('Fencing: plot and measured fencing in one package and code; 120 m → 110 m → 150 m at £40', async () => {
    const { packageId, development } = await fencing();
    const recon = await reconciliation(packageId);
    assert.deepEqual(recon.codes.map((code) => [code.costCodeKey, code.matrixValue, code.orderValue, code.status]), [['5545', FENCING.orderValue, FENCING.orderValue, 'reconciled']]);
    assert.equal(recon.ready, true);
    const [e1, e2, e3] = FENCING.certificates;

    const c1 = await certify(packageId, merge(qty('pond', 120), pct('P1', 'st-gates', 100), itemPct('acoustic', 25)));
    assert.equal(itemCell(c1, 'pond').thisCertificateValue, e1.pondMovement);
    assert.deepEqual([c1.grossValue, c1.retention, c1.netValue], [e1.gross, e1.retention, e1.net]);
    const c1Frozen = await rowOf(c1.id);

    const c2 = await certify(packageId, qty('pond', -10, 'Pond fencing overmeasured on certificate 1: 110 m installed'));
    const pond2 = itemCell(c2, 'pond');
    assert.deepEqual([pond2.previousQuantity, pond2.cumulativeQuantity, pond2.thisCertificateValue], [120, e2.pondCumulative, e2.pondMovement]);
    assert.deepEqual([c2.grossValue, c2.retention, c2.netValue], [e2.gross, e2.retention, e2.net]);

    const c3 = await certify(packageId, qty('pond', 40));
    const pond3 = itemCell(c3, 'pond');
    assert.deepEqual([pond3.previousQuantity, pond3.cumulativeQuantity, pond3.thisCertificateValue], [110, e3.pondCumulative, e3.pondMovement]);
    assert.deepEqual([c3.grossValue, c3.retention, c3.netValue], [e3.gross, e3.retention, e3.net]);

    // Original commitment unchanged; no artificial variation or Payment Authority.
    assert.deepEqual(await commitmentTotals(development.id), { 5545: FENCING.commitment });
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM package_variation_account_items WHERE package_id = $1', [packageId])).rows[0].n), 0);
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM payment_authority_decisions WHERE certificate_id = ANY($1::uuid[])', [[c1.id, c2.id, c3.id]])).rows[0].n), 0);
    assert.equal((await sourceAuthority(c2)).orderedProgressCorrectionGross, e2.pondMovement);

    // Frozen history is unchanged by later certificates.
    assert.deepEqual(await rowOf(c1.id), c1Frozen);
  });

  test('Fencing: % and quantity corrected to zero, then recertified', async () => {
    const { packageId } = await fencing();
    const { acoustic, pond } = FENCING.toZero;
    const c1 = await certify(packageId, merge(itemPct('acoustic', 25), qty('pond', 120)));
    const c2 = await certify(packageId, merge(itemPct('acoustic', -25, 'Acoustic panels rejected'), qty('pond', -120, 'Pond fencing removed for regrading')));
    const c3 = await certify(packageId, merge(itemPct('acoustic', 40), qty('pond', 30)));
    assert.deepEqual([c1, c2, c3].map((cert) => itemCell(cert, 'acoustic').thisCertificateValue), acoustic);
    assert.deepEqual([c1, c2, c3].map((cert) => itemCell(cert, 'pond').thisCertificateValue), pond);
    assert.deepEqual([itemCell(c2, 'acoustic').cumulativePct, itemCell(c2, 'pond').cumulativeQuantity], [0, 0]);
    assert.deepEqual([itemCell(c3, 'acoustic').cumulativePct, itemCell(c3, 'pond').cumulativeQuantity], [40, 30]);
  });

  test('Stable identities survive rename and reorder; certified history is protected; stale saves rejected', async () => {
    const { packageId } = await fencing();
    const c1 = await certify(packageId, merge(qty('pond', 120), pct('P1', 'st-gates', 100), pct('item:temporary', 'tf-erect', 100)));
    const c1Frozen = await rowOf(c1.id);
    let current = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;

    // Rename and reorder everything: identities, not names or positions, carry history.
    const renamed = fencingMatrix({
      stages: ['Gate sets', 'Post & rail'], stageIds: ['st-gates', 'st-posts'],
      plots: ['P4', 'P3', 'P2', 'P1'].map((id) => ({ id, label: `House ${id.slice(1)}`, values: [504.59, 500] })),
      items: [...fencingMatrix().items].reverse().map((item) => ({ ...item, label: `${item.label} (rev B)` })),
    });
    current = await saveMatrix(packageId, renamed, current.version);
    const c2 = await certify(packageId, merge(qty('pond', 10), pct('P1', 'st-posts', 100)));
    assert.deepEqual([itemCell(c2, 'pond').previousQuantity, itemCell(c2, 'pond').cumulativeQuantity, itemCell(c2, 'pond').plotLabel], [120, 130, 'Pond fencing (rev B)']);
    const gates = cell(c2, 'P1', 'st-gates');
    assert.deepEqual([gates.previousCumulativePct, gates.stageLabel, gates.plotLabel], [100, 'Gate sets', 'House 1']);
    assert.equal(cell(c2, 'item:temporary', 'tf-erect').previousCumulativePct, 100);
    assert.deepEqual(await rowOf(c1.id), c1Frozen, 'locked history unchanged by matrix revision');

    // Certified history cannot be severed or re-priced.
    const changeRate = await putMatrix(packageId, fencingMatrix({ items: fencingMatrix().items.map((item) => (item.id === 'pond' ? { ...item, rate: 42 } : item)) }), current.version);
    assert.equal(changeRate.status, 409);
    assert.match(changeRate.body.message, /agreed rate and unit are frozen/);
    const shrink = await putMatrix(packageId, fencingMatrix({ items: fencingMatrix().items.map((item) => (item.id === 'pond' ? { ...item, quantity: 100 } : item)) }), current.version);
    assert.equal(shrink.status, 409);
    assert.match(shrink.body.message, /cannot be reduced below the 130 m already certified/);
    const remove = await putMatrix(packageId, fencingMatrix({ items: fencingMatrix().items.filter((item) => item.id !== 'pond') }), current.version);
    assert.equal(remove.status, 409);
    assert.match(remove.body.message, /has certified progress and cannot be removed/);
    const toLegacy = await request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', stages: ['Posts'], plots: [{ id: 'P1', label: 'P1', values: [1] }], version: current.version });
    assert.equal(toLegacy.status, 409);
    assert.match(toLegacy.body.message, /identity scheme/);

    // Stale matrix and certificate saves are rejected by the version guards.
    const staleMatrix = await putMatrix(packageId, fencingMatrix(), current.version - 1);
    assert.equal(staleMatrix.status, 409);
    const draft = await create(packageId);
    const first = await patch(packageId, draft, qty('pond', 5));
    assert.equal(first.status, 200);
    const staleCert = await patch(packageId, draft, qty('pond', 6));
    assert.equal(staleCert.status, 409);
  });

  // ------------------------------------------------------------------ S21 and rounding

  test('S21 independent cell rounding is preserved for measured percentage items', async () => {
    const expected = expectedFor('S21');
    const { packageId } = await contractPackage([{ costCode: label('5510'), amount: 99999.99, description: 'Roads' }]);
    await saveMatrix(packageId, {
      committedValue: 99999.99, stages: [], stageIds: [], plots: [],
      items: ['a', 'b', 'c'].map((id) => ({ id, label: `Roads section ${id}`, basis: 'percent', value: 33333.33 })),
    });
    const c1 = await certify(packageId, merge(itemPct('a', 50), itemPct('b', 50), itemPct('c', 50)));
    assert.deepEqual(['a', 'b', 'c'].map((id) => itemCell(c1, id).thisCertificateValue), expected.cellValues);
    assert.equal(c1.grossValue, expected.gross);
    assert.deepEqual(byCode(c1), expected.byCode);
  });

  test('Rounding: Boundary Fencing correction and recertification cycles total exactly £504.59 (cumulative_entitlement_v1)', async () => {
    const { packageId } = await fencing();
    const movements = [];
    for (const [index, move] of [100, -50, 50, -50, 50].entries()) {
      const cert = await certify(packageId, pct('P1', 'st-gates', move, move < 0 ? `Correction cycle ${index}` : undefined));
      movements.push(cell(cert, 'P1', 'st-gates').thisCertificateValue);
      if (index === 4) assert.equal(cell(cert, 'P1', 'st-gates').certifiedToDateValue, ROUNDING_CYCLE.certifiedToDate);
      assert.equal((await rowOf(cert.id)).valuation_rounding_version, 'cumulative_entitlement_v1');
    }
    assert.deepEqual(movements, ROUNDING_CYCLE.movements);
    const sum = (list) => Math.round(list.reduce((total, value) => total + value * 100, 0)) / 100;
    assert.equal(sum(movements.slice(0, 3)), ROUNDING_CYCLE.sumAfterOneCycle);
    assert.equal(sum(movements), ROUNDING_CYCLE.sumAfterTwoCycles);
  });

  // ------------------------------------------------------------------ Codex P1 corrections
  //
  // Independent expected figures (worked by hand):
  //   P1-1  £1,000.01 × 50% = 500.005 → £500.01 certified. Revised to £1,200.00 and taken to
  //         100%: entitlement £1,200.00 − £500.01 actually certified = £699.99, of which
  //         £600.00 − £500.01 = £99.99 is the disclosed basis adjustment. Retention 5% of
  //         cumulative £1,200.00 = £60.00 less £25.00 held (500.01 × 5% = 25.0005) = £35.00;
  //         net £699.99 − £35.00 = £664.99 (VAT 0%).
  //   P1-2  £1,000.00 × 50% = £500.00 locked; a forged £900 cell must not yield
  //         60% (£600.00) − £900 = −£300.00.

  // Two plots of gates on one code (order £2,000.01).
  function gatesMatrix([p1, p2]) {
    return { committedValue: 2000.01, stages: ['Gates'], stageIds: ['st-gates'], items: [],
      plots: [['P1', p1], ['P2', p2]].map(([id, value]) => ({ id, label: `Plot ${id.slice(1)}`, values: [value] })) };
  }
  async function gates(values) {
    const fixture = await contractPackage([{ costCode: label('5545'), amount: 2000.01, description: 'Gates' }]);
    fixture.matrix = await saveMatrix(fixture.packageId, gatesMatrix(values));
    return fixture;
  }
  // Locked documents as the PDF schedule reads them.
  const scheduleDocuments = async (ids) => (await pool.query(
    'SELECT id, status, certificate_number, gross_value, payload FROM package_payment_certificates WHERE id = ANY($1::uuid[]) ORDER BY certificate_number', [ids])).rows;
  // Simulates corrupted or contradictory locked evidence (never possible through the API).
  async function tamperLocked(certificateId, mutate) {
    const payload = structuredClone((await rowOf(certificateId)).payload);
    mutate(payload);
    await pool.query('ALTER TABLE package_payment_certificates DISABLE TRIGGER USER');
    try { await pool.query('UPDATE package_payment_certificates SET payload = $2 WHERE id = $1', [certificateId, payload]); }
    finally { await pool.query('ALTER TABLE package_payment_certificates ENABLE TRIGGER USER'); }
  }

  test('Codex P1-1: a revised valuation basis certifies £699.99 against the actual £500.01, disclosed through totals, authority and PDF', async () => {
    const { packageId, development } = await gates([1000.01, 1000]);
    const c1 = await certify(packageId, pct('P1', 'st-gates', 50));
    assert.deepEqual([cell(c1, 'P1', 'st-gates').thisCertificateValue, c1.grossValue, c1.retention], [500.01, 500.01, 25]);
    // Redistribution within the order: £1,200.00 + £800.01 = £2,000.01 (reconciles).
    const current = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;
    await saveMatrix(packageId, gatesMatrix([1200, 800.01]), current.version);

    const c2 = await certify(packageId, pct('P1', 'st-gates', 50));
    const p1 = cell(c2, 'P1', 'st-gates');
    assert.deepEqual([p1.previousValue, p1.previousCertifiedValue, p1.thisCertificateValue, p1.certifiedToDateValue], [600, 500.01, 699.99, 1200]);
    assert.deepEqual(p1.valuationBasisChange, {
      basis: 'contract_value', previousBasisValue: 1000.01, previousBasisCertificateNumber: 1, currentBasisValue: 1200,
      actualPreviousCertifiedValue: 500.01, previousEntitlementAtCurrentBasis: 600, basisAdjustment: 99.99, includedThisCertificate: true,
    });
    assert.deepEqual([c2.grossValue, c2.retention, c2.netValue], [699.99, 35, 664.99]);
    // Actual cumulative certification equals the displayed entitlement: no undisclosed £99.99.
    assert.equal(Math.round((c1.grossValue + c2.grossValue) * 100) / 100, p1.certifiedToDateValue);

    // No automatic authority: commitment unchanged, no variation or Payment Authority, and the
    // ordered-work consumption is within the approved order.
    assert.deepEqual(await commitmentTotals(development.id), { 5545: 2000.01 });
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM package_variation_account_items WHERE package_id = $1', [packageId])).rows[0].n), 0);
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM payment_authority_decisions WHERE certificate_id = ANY($1::uuid[])', [[c1.id, c2.id]])).rows[0].n), 0);
    const authority = await sourceAuthority(c2);
    assert.deepEqual([authority.priorOrderedWorkCertifiedPositive, authority.orderedWorkPositiveGross, authority.orderedWorkExcessGross], [500.01, 699.99, 0]);

    // The PDF schedule reconciles from the locked rows and presents actual history.
    const [d1, d2] = await scheduleDocuments([c1.id, c2.id]);
    const schedule = buildValuationSchedule(d2, [d1]);
    assert.deepEqual(schedule.totals, { previousCertified: 500.01, thisCertificate: 699.99, certifiedToDate: 1200 });
    const row = schedule.rows.find((item) => item.kind === 'Ordered works' && item.reference === 'Plot 1');
    assert.deepEqual([row.previousCertified, row.thisCertificate, row.certifiedToDate], [500.01, 699.99, 1200]);
    assert.match(row.authority, /valuation basis revised from 1000\.01 to 1200 after 500\.01 was certified; this certificate includes 99\.99/);
  });

  test('Codex P1-1: a basis increase grants no additional liability — beyond the formal order scope it is blocked', async () => {
    const { packageId, matrix } = await gates([1000.01, 1000]);
    await certify(packageId, pct('P1', 'st-gates', 50));
    await saveMatrix(packageId, gatesMatrix([1200, 1000]), matrix.version);
    const draft = await create(packageId);
    // £1,200.00 + £1,000.00 = £2,200.00 > £2,000.01.
    const over = await patch(packageId, draft, merge(pct('P1', 'st-gates', 50), pct('P2', 'st-gates', 100)));
    assert.equal(over.status, 400);
    assert.match(over.body.message, /ordered work certified to date \(£2200\.00\) would exceed the formal order scope of £2000\.01/);
  });

  test('Codex P1-1: legacy single-code packages disclose a revised basis and stay within approved PO authority', async () => {
    const pkg = await legacyPackage(2000.01);
    const legacyGates = (values) => ({ layout: 'plot-stage', committedValue: 2000.01, stages: ['Gates'], plots: [['P1', values[0]], ['P2', values[1]]].map(([id, value]) => ({ id, label: `Plot ${id.slice(1)}`, values: [value] })) });
    const first = await request(app).put(`/api/packages/${pkg.id}/matrix`).send(legacyGates([1000.01, 1000]));
    assert.equal(first.status, 201, first.body?.message);
    const c1 = await certify(pkg.id, pct('P1', 'Gates', 50));
    const revised = await request(app).put(`/api/packages/${pkg.id}/matrix`).send({ ...legacyGates([1200, 800.01]), version: first.body.version });
    assert.equal(revised.status, 200, revised.body?.message);
    const c2 = await certify(pkg.id, pct('P1', 'Gates', 50));
    const p1 = cell(c2, 'P1', 'Gates');
    assert.deepEqual([p1.thisCertificateValue, p1.previousCertifiedValue, p1.valuationBasisChange.basisAdjustment], [699.99, 500.01, 99.99]);
    assert.equal(c1.grossValue + c2.grossValue, 1200);
    assert.equal((await sourceAuthority(c2)).orderedWorkExcessGross, 0);
  });

  test('Codex P1-2: contradictory locked evidence (£500 gross, £900 cell) blocks save and submission; unrelated work still certifies', async () => {
    const { packageId } = await gates([1000, 1000.01]);
    const c1 = await certify(packageId, pct('P1', 'st-gates', 50));
    assert.equal(cell(c1, 'P1', 'st-gates').thisCertificateValue, 500);
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, pct('P1', 'st-gates', 10));
    assert.equal(saved.status, 200, saved.body?.message);
    await tamperLocked(c1.id, (payload) => { payload.valuationSnapshot.cells.find((item) => item.plotId === 'P1').thisCertificateValue = 900; });

    // Submission re-values from locked history and cannot bypass the protection.
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 400);
    assert.match(submitted.body.message, /^Plot 1 \/ Gates: The locked certification history for this work is contradictory: the frozen item values on Locked certificate 1 do not reconcile to its frozen ordered-work gross of £500\.00\./);
    assert.doesNotMatch(JSON.stringify(submitted.body), /-300/);
    const resaved = await patch(packageId, saved.body, pct('P1', 'st-gates', 10));
    assert.equal(resaved.status, 400);
    assert.match(resaved.body.message, /contradictory/);
    assert.equal((await rowOf(draft.id)).status, 'draft');

    // Contained: P2 has no contradictory history and certifies (£1,000.01 × 10% = £100.00).
    const p2 = await patch(packageId, saved.body, pct('P2', 'st-gates', 10));
    assert.equal(p2.status, 200, p2.body?.message);
    const c2 = await lock(packageId, (await submit(packageId, p2.body)).body);
    assert.deepEqual([cell(c2, 'P2', 'st-gates').thisCertificateValue, cell(c2, 'P1', 'st-gates').thisCertificateValue, c2.grossValue], [100, 0, 100]);
    assert.equal(cell(c2, 'P1', 'st-gates').priorEvidenceIssue.status, 'contradictory');
  });

  test('Codex P1-2: approval cannot bypass contradictory evidence that appears after submission', async () => {
    const { packageId } = await gates([1000, 1000.01]);
    const c1 = await certify(packageId, pct('P1', 'st-gates', 50));
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, pct('P1', 'st-gates', 10));
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    await tamperLocked(c1.id, (payload) => {
      // Internally consistent forgery: cell, frozen totals and snapshot all say £900.
      payload.valuationSnapshot.cells.find((item) => item.plotId === 'P1').thisCertificateValue = 900;
      payload.valuationSnapshot.totals.matrixGrossThisCertificate = 900;
    });
    const approved = await request(app).post(`${base(packageId, submitted.body.id)}/approve`).send({ actor: 'slice-4', version: submitted.body.version });
    assert.equal(approved.status, 400);
    assert.match(approved.body.message, /contradictory/);
    assert.equal((await rowOf(submitted.body.id)).status, 'submitted');
  });

  test('Codex P1-3: certified identities keep their canonical cost code through matrix saves and re-imports', async () => {
    const { packageId } = await groundworks();
    await certify(packageId, merge(itemPct('roads-wearing', 10), foundationsPlots(1, 1), qty('topsoil', 100), pct('item:drainage', 'dr-1', 50)));
    // Wearing course is then corrected to zero: still certified history.
    await certify(packageId, itemPct('roads-wearing', -10, 'Wearing course rejected'));
    let current = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;
    const withItems = (patchById) => groundworksMatrix({ items: groundworksMatrix().items.map((item) => (patchById[item.id] ? { ...item, ...patchById[item.id] } : item)) });
    const refused = async (body, pattern) => {
      const res = await putMatrix(packageId, body, current.version);
      assert.equal(res.status, 409, JSON.stringify(res.body));
      assert.equal(res.body.reason, 'certified-history-protected');
      assert.match(res.body.message, pattern);
    };
    // Codex reproduction: certified 5510 reassigned to 5520.
    await refused(withItems({ 'roads-wearing': { costCode: '5520' } }), /Roads wearing course \/ % complete: this work was certified against cost code 5510 and cannot be attributed to 5520. Certified work cannot be reallocated between cost codes/);
    await refused(groundworksMatrix({ stageCostCodes: ['5120', '5120'] }), /Plot 1 \/ Foundations: this work was certified against cost code 5110/);
    await refused(withItems({ topsoil: { costCode: '5510' } }), /Topsoil \/ Measured \(m³\): this work was certified against cost code 5580/);
    await refused(withItems({ drainage: { stages: [{ id: 'dr-1', label: 'First fix', value: 75000, costCode: '5520' }, { id: 'dr-2', label: 'Second fix', value: 75000 }] } }), /Plot drainage \/ First fix: this work was certified against cost code 5530/);
    // A re-import with new names, reordered columns and the same identities and codes is accepted.
    const reimported = groundworksMatrix({
      stages: ['Oversites (rev B)', 'Foundations (rev B)'], stageIds: ['st-over', 'st-found'], stageCostCodes: ['5120', '5110'],
      plots: groundworksMatrix().plots.map((plot) => ({ ...plot, label: `House ${plot.id.slice(5)}`, values: [4000, 5000] })),
      items: [...groundworksMatrix().items].reverse().map((item) => ({ ...item, label: `${item.label} (rev B)` })),
    });
    current = await saveMatrix(packageId, reimported, current.version);
    // The same re-import changing a certified code is refused.
    await refused({ ...reimported, items: reimported.items.map((item) => (item.id === 'roads-wearing' ? { ...item, costCode: '5520' } : item)) }, /certified against cost code 5510/);
    // An uncertified identity may be reassigned (subject to existing reconciliation).
    current = await saveMatrix(packageId, { ...reimported, items: reimported.items.map((item) => (item.id === 'sewers-storm' ? { ...item, costCode: '5510' } : item)) }, current.version);
    assert.equal(current.items.find((item) => item.id === 'sewers-storm').costCode, '5510');
  });

  test('Codex P1-3: inherited attribution is protected — a certified single-code item cannot be given another code', async () => {
    const { packageId } = await fencing();
    await certify(packageId, merge(pct('P1', 'st-gates', 100), itemPct('acoustic', 25)));
    const current = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;
    const res = await putMatrix(packageId, fencingMatrix({ items: fencingMatrix().items.map((item) => (item.id === 'acoustic' ? { ...item, costCode: '5510' } : item)) }), current.version);
    assert.equal(res.status, 409);
    assert.match(res.body.message, /Acoustic fencing \/ % complete: this work was certified against cost code 5545 and cannot be attributed to 5510/);
    const column = await putMatrix(packageId, fencingMatrix({ stageCostCodes: ['', '5510'] }), current.version);
    assert.equal(column.status, 409);
    assert.match(column.body.message, /Plot 1 \/ Gates: this work was certified against cost code 5545/);
  });

  // ------------------------------------------------------------------ dormancy and legacy

  test('Dormant: mixed valuation is refused on legacy packages; legacy plot-stage matrices are unchanged', async () => {
    const pkg = await legacyPackage(1000);
    const mixed = await putMatrix(pkg.id, fencingMatrix());
    assert.equal(mixed.status, 409);
    assert.equal(mixed.body.reason, 'mixed-valuation-unavailable');
    const legacy = await request(app).put(`/api/packages/${pkg.id}/matrix`).send({ layout: 'plot-stage', committedValue: 1000, stages: ['Posts'], plots: [{ id: 'P1', label: 'Plot 1', values: [1000] }] });
    assert.equal(legacy.status, 201, legacy.body?.message);
    assert.equal(legacy.body.valuationModel, undefined);
    assert.equal((await request(app).get(`/api/packages/${pkg.id}/matrix/reconciliation`)).status, 409);
    const c1 = await certify(pkg.id, pct('P1', 'Posts', 50));
    assert.deepEqual([c1.grossValue, c1.retention], [500, 25]);
    const frozen = cell(c1, 'P1', 'Posts');
    assert.deepEqual(Object.keys(frozen).sort(), ['cellId', 'certifiedToDateValue', 'contractValue', 'cumulativePct', 'houseType', 'plotId', 'plotKey', 'plotLabel', 'previousCumulativePct', 'previousValue', 'remainingValue', 'stageKey', 'stageLabel', 'thisCertificatePct', 'thisCertificateValue'], 'legacy frozen cell shape unchanged');
    assert.equal(c1.valuationSnapshot.valuationModel, undefined);
    assert.equal((await rowOf(c1.id)).valuation_rounding_version, 'cumulative_entitlement_v1');
    assert.equal(c1.valuationSnapshot.roundingVersion, 'cumulative_entitlement_v1');
  });

  test('077 rounding version is constrained and defaults for existing certificates', async () => {
    const { rows } = await pool.query("SELECT column_default, is_nullable FROM information_schema.columns WHERE table_name = 'package_payment_certificates' AND column_name = 'valuation_rounding_version'");
    assert.equal(rows[0].is_nullable, 'NO');
    assert.match(rows[0].column_default, /cell_movement_v1/);
    const { packageId } = await fencing();
    const draft = await create(packageId);
    assert.equal((await rowOf(draft.id)).valuation_rounding_version, 'cumulative_entitlement_v1', 'a new draft records the current version');
    await assert.rejects(pool.query("UPDATE package_payment_certificates SET valuation_rounding_version = 'difference_of_cumulatives_v2' WHERE id = $1", [draft.id]), /chk_ppc_valuation_rounding_version/);
    // An acceptance cannot reference a legacy package or a superseded matrix version.
    const matrix = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;
    const codeId = (await pool.query("SELECT id FROM cost_codes WHERE client_id = $1 AND code = '5545'", [clientId])).rows[0].id;
    await assert.rejects(pool.query(
      `INSERT INTO package_matrix_variance_acceptances (client_id, package_id, matrix_id, matrix_version, order_line_fingerprint, cost_code_id, cost_code_key, cost_code_snapshot, matrix_value, order_value, variance, reason)
       VALUES ($1, $2, $3, $4, $5, $6, '5545', '5545', 10, 5, 5, 'x')`, [clientId, packageId, matrix.id, matrix.version + 1, 'a'.repeat(64), codeId]), /current matrix version/);
  });
}
