// PO-001 Slice 3: contractual package identity (dormant foundation).
//
// Database-backed acceptance for TEST-002 S14, S16, S22, S23 and S24, migration 076
// constraints and triggers, the activation contract and legacy compatibility. Every
// expected figure is a hand-calculated literal from test/fixtures/test002ExpectedResults.js
// (design addendum §8); nothing is derived from production code.
//
// Fixtures are production-shaped: Cost Code Master rows hold bare codes, PO lines carry
// the picker label form ("5580 — Topsoil") as hosted data stores them, orders move through
// the real request-approval and approve routes, and terms bind through the real binding.
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const createApp = require('../app');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const { establishOrderCodes, establishCodes, removeEstablishment } = require('./helpers/developmentCodeEstablishment');
const { SCENARIOS, ORDER_BY_CODE, BUDGET_BY_CODE } = require('./fixtures/test002ExpectedResults');
const identity = require('../services/contractPackageIdentity');
const { buildSubcontractOrderKey } = require('../services/packageKey');
const { buildCommitmentsByCostCode, buildCertifiedByCostCode, buildCvrCloseCandidate } = require('../services/cvrCloseEngine');
// The same authoritative loader the CVR close uses (contract facts attached in memory).
const { loadPurchaseOrders: loadPurchaseOrdersForCvr } = require('../services/cvrCloseSources');
const { calculateRecognisedObligation, calculateUncommittedForecast, calculateSystemForecast } = require('../services/cvrCloseFormulas');

const expectedFor = (id) => SCENARIOS.find((item) => item.id === id).expected;
const LABELS = { 5510: 'Roads', 5520: 'Sewers', 5110: 'Foundations', 5120: 'Oversites', 5530: 'Plot drainage', 5571: 'External works', 5580: 'Topsoil', 5590: 'Attenuation' };
const label = (code) => `${code} — ${LABELS[code]}`;
const CONTRACT_TABLES = ['package_order_lines', 'package_contract_memberships', 'package_purchase_orders', 'purchase_order_package_intents', 'packages', 'package_contract_activation_events'];

if (!isDbConfigured()) {
  test('PO-001 Slice 3 contract identity tests skipped — TEST_DATABASE_URL not configured', () => assert.ok(true));
} else {
  const app = createApp();
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  let clientId;
  let sequence = 0;
  const created = { pos: [], suppliers: [], developments: [], costCodes: [], families: [] };

  const nextPo = () => `C3${run}-${++sequence}`;

  async function withTransaction(work) {
    const db = await pool.connect();
    try { await db.query('BEGIN'); const result = await work(db); await db.query('COMMIT'); return result; }
    catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }

  const setActivation = (enabled) => withTransaction((db) => identity.recordActivation(db, clientId, { enabled, actor: 'po001-test', reason: enabled ? 'Slice 3 test activation' : 'Slice 3 test deactivation' }));

  async function createDevelopment() {
    const id = `dev-c3-${run}-${++sequence}`;
    const res = await request(app).post('/api/developments').send({ id, jobNumber: `C3-${run}-${sequence}`, developmentName: 'Contract Identity Dev', status: 'live' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    created.developments.push(res.body.id);
    return res.body;
  }

  async function createSupplier(name = 'Groundworks Contractor Ltd') {
    const id = `sup-c3-${run}-${++sequence}`;
    await pool.query('INSERT INTO suppliers (id, name, payload, client_id) VALUES ($1, $2, $3, $4)',
      [id, name, { id, name, approvedSupplier: true, approvalStatus: 'approved' }, clientId]);
    created.suppliers.push(id);
    return id;
  }

  async function ensureCostCodes() {
    for (const code of Object.keys(LABELS)) {
      const { rows } = await pool.query('INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, $2, $3, true) RETURNING id', [clientId, code, LABELS[code]]);
      created.costCodes.push(rows[0].id);
    }
  }

  async function createTermsRevisions(developmentId) {
    const family = (await pool.query('INSERT INTO subcontract_terms_families (client_id, name, description) VALUES ($1, $2, $3) RETURNING id',
      [clientId, `C3 Terms ${run}-${++sequence}`, 'Slice 3 test terms'])).rows[0];
    created.families.push(family.id);
    const revision = async (number) => (await pool.query(
      `INSERT INTO subcontract_terms_versions (client_id, family_id, revision_number, version_label, status, rules_schema_version, payment_rules, published_at)
       VALUES ($1, $2, $3, $4, 'published', 1, '{}'::jsonb, NOW()) RETURNING id`, [clientId, family.id, number, `Rev ${number}`])).rows[0].id;
    const revision3 = await revision(3);
    const revision4 = await revision(4);
    await pool.query('INSERT INTO development_subcontract_terms_defaults (client_id, development_id, terms_version_id) VALUES ($1, $2, $3)', [clientId, developmentId, revision3]);
    return { revision3, revision4 };
  }

  function draftPo({ poNumber, development, supplierId, lines, type = 'S' }) {
    const subtotal = lines.reduce((sum, line) => sum + line.amount, 0);
    return {
      poNumber, type, supplierId, supplierSnapshot: { id: supplierId, name: 'Groundworks Contractor Ltd' },
      developmentId: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName,
      development: { id: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName },
      costRef: { developmentId: development.id, costCode: lines[0].costCode },
      items: lines.map((line) => ({ description: line.description ?? 'Works', uom: 'item', qty: line.qty ?? 1, rate: line.rate ?? line.amount, amount: line.amount, costCode: line.costCode })),
      subtotal, totals: { net: subtotal, vat: 0, gross: subtotal },
      approval: { status: 'Draft', history: [] }, status: 'Draft', archived: false,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
  }

  async function insertDraft(po) {
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    // PO-001 Slice 7A: production-shaped fixture; split codes are onboarded before submission.
    await establishOrderCodes(pool, clientId, po);
    created.pos.push(po.poNumber);
    return po;
  }

  const submit = (poNumber, body = {}) => request(app).post(`/api/po/${poNumber}/request-approval`).send(body);
  const approve = (poNumber) => request(app).post(`/api/po/${poNumber}/approve`).send({ status: 'Approved', note: 'Slice 3 test' });

  async function submitAndApprove(po, body = {}) {
    await insertDraft(po);
    const submitted = await submit(po.poNumber, body);
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    return approve(po.poNumber);
  }

  async function readPo(poNumber) {
    return (await pool.query('SELECT payload FROM purchase_orders WHERE client_id = $1 AND po_number = $2', [clientId, poNumber])).rows[0]?.payload;
  }
  async function memberships(poNumbers) {
    return (await pool.query('SELECT * FROM package_contract_memberships WHERE client_id = $1 AND po_number = ANY($2::text[]) ORDER BY approved_at, po_number', [clientId, poNumbers])).rows;
  }
  async function orderLines(poNumber) {
    return (await pool.query('SELECT * FROM package_order_lines WHERE client_id = $1 AND po_number = $2 ORDER BY line_number', [clientId, poNumber])).rows;
  }
  async function countRows(table, poNumber) {
    return Number((await pool.query(`SELECT COUNT(*) n FROM ${table} WHERE client_id = $1 AND po_number = $2`, [clientId, poNumber])).rows[0].n);
  }

  // Groundworks fixture (S1/S14): £2,000,000 governing order across seven codes.
  async function groundworksFixture() {
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const terms = await createTermsRevisions(development.id);
    const governing = draftPo({ poNumber: nextPo(), development, supplierId,
      lines: Object.entries(ORDER_BY_CODE).map(([code, amount]) => ({ costCode: label(code), amount, description: LABELS[code] })) });
    return { development, supplierId, terms, governing };
  }

  async function approvedGroundworks() {
    await setActivation(true);
    const fixture = await groundworksFixture();
    const res = await submitAndApprove(fixture.governing);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    fixture.packageId = res.body.contractPackage.packageId;
    fixture.orderKey = res.body.contractPackage.orderKey;
    return fixture;
  }

  function cvrCodePosition(commitments, code) {
    const committed = commitments.totals.get(code) || 0;
    const recognised = calculateRecognisedObligation({ committed, certified: 0, currentCost: 0 });
    return { committed, uncommitted: calculateUncommittedForecast(BUDGET_BY_CODE[code], recognised), system: calculateSystemForecast({ currentBudget: BUDGET_BY_CODE[code], recognisedObligation: recognised }) };
  }

  async function resetContractState() {
    for (const table of CONTRACT_TABLES) await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    try {
      await pool.query('DELETE FROM package_order_lines WHERE client_id = $1', [clientId]);
      await pool.query('DELETE FROM package_contract_memberships WHERE client_id = $1', [clientId]);
      await pool.query(`DELETE FROM package_purchase_orders WHERE client_id = $1 AND po_number LIKE $2`, [clientId, `C3${run}-%`]);
      await pool.query('DELETE FROM purchase_order_package_intents WHERE client_id = $1', [clientId]);
      await pool.query(`DELETE FROM packages WHERE client_id = $1 AND (identity_basis = 'contract' OR supplier_id LIKE $2)`, [clientId, `sup-c3-${run}-%`]);
      await pool.query('DELETE FROM package_contract_activation_events WHERE client_id = $1', [clientId]);
    } finally {
      for (const table of CONTRACT_TABLES) await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
    }
  }

  test.before(async () => {
    await prepareIntegrationTestDatabase(pool);
    clientId = (await pool.query('SELECT id FROM clients WHERE is_active = true LIMIT 1')).rows[0].id;
    await resetContractState();
    await ensureCostCodes();
  });

  test.afterEach(resetContractState);

  test.after(async () => {
    await resetContractState();
    await pool.query('ALTER TABLE purchase_order_terms_bindings DISABLE TRIGGER USER');
    try {
      await pool.query('DELETE FROM purchase_order_terms_bindings WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]);
    } finally { await pool.query('ALTER TABLE purchase_order_terms_bindings ENABLE TRIGGER USER'); }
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

  // ------------------------------------------------------------------ S14

  test('S14 deliberately joined subsequent order: identity, frozen lines and CVR position match independent results', async () => {
    const expected = expectedFor('S14');
    const fixture = await approvedGroundworks();
    const { development, supplierId, governing } = fixture;
    assert.equal(fixture.orderKey, `${development.id}::${supplierId}::po:${governing.poNumber}`);

    const before = buildCommitmentsByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), [], []);
    assert.deepEqual(before.blockers, []);
    const originalSystem = Object.keys(BUDGET_BY_CODE).reduce((sum, code) => sum + cvrCodePosition(before, code).system, 0);
    assert.equal(originalSystem, expected.originalSystemForecast);
    assert.equal(cvrCodePosition(before, '5580').uncommitted, expected.topsoilHeadroomAbsorbed);

    const joined = draftPo({ poNumber: nextPo(), development, supplierId, lines: [
      { costCode: label('5580'), amount: 60000, description: 'Additional topsoil' },
      { costCode: label('5571'), amount: 15000, description: 'Additional external works' }] });
    const res = await submitAndApprove(joined, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Additional groundworks under the same subcontract' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.contractPackage.packageId, fixture.packageId);
    assert.equal(res.body.contractPackage.role, 'joined');
    assert.equal(res.body.contractPackage.orderKey, fixture.orderKey, 'joining never rekeys the package');

    const rows = await memberships([governing.poNumber, joined.poNumber]);
    assert.deepEqual(rows.map((row) => [row.po_number, row.role, row.state]), [[governing.poNumber, 'governing', 'active'], [joined.poNumber, 'joined', 'active']]);
    assert.equal(Number(rows[1].order_net_value), expected.joinedOrder);
    assert.equal(rows[0].terms_version_id, fixture.terms.revision3);
    assert.equal(rows[1].terms_version_id, fixture.terms.revision3);
    const lines = await orderLines(joined.poNumber);
    assert.deepEqual(lines.map((line) => [line.cost_code_snapshot, line.cost_code_key, Number(line.net_value)]), [['5580', '5580', 60000], ['5571', '5571', 15000]]);
    assert.equal((await orderLines(governing.poNumber)).length, 7);

    const after = buildCommitmentsByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), [], []);
    assert.deepEqual(after.blockers, []);
    const total = [...after.totals.values()].reduce((sum, value) => sum + value, 0);
    assert.equal(total, expected.commitment);
    assert.equal(after.totals.get('5580'), expected.commitment5580);
    assert.equal(after.totals.get('5571'), expected.commitment5571);
    assert.equal(cvrCodePosition(after, '5580').uncommitted, 0);
    assert.equal(cvrCodePosition(after, '5580').system, 110000);
    assert.equal(cvrCodePosition(after, '5571').system, 115000);
    const revisedSystem = Object.keys(BUDGET_BY_CODE).reduce((sum, code) => sum + cvrCodePosition(after, code).system, 0);
    assert.equal(revisedSystem, expected.systemForecast);
    // Facts flow once: the same membership is never counted twice and no budget moved.
    assert.equal(after.totals.get('5110'), ORDER_BY_CODE[5110]);
  });

  test('S14 an unjoined order forms a separate contractual package; a different revision cannot join', async () => {
    const fixture = await approvedGroundworks();
    const separate = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5580'), amount: 60000 }] });
    const res = await submitAndApprove(separate);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.notEqual(res.body.contractPackage.packageId, fixture.packageId);
    assert.equal(res.body.contractPackage.role, 'governing');
    assert.equal(res.body.contractPackage.orderKey, `${fixture.development.id}::${fixture.supplierId}::po:${separate.poNumber}`);

    const otherRevision = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5571'), amount: 15000 }] });
    await insertDraft(otherRevision);
    await pool.query('INSERT INTO purchase_order_terms_overrides (client_id, po_number, terms_version_id, reason, assigned_by) VALUES ($1, $2, $3, $4, $5)',
      [clientId, otherRevision.poNumber, fixture.terms.revision4, 'Revision 4 order', 'po001-test']);
    assert.equal((await submit(otherRevision.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Try to join' } })).status, 200);
    const rejected = await approve(otherRevision.poNumber);
    assert.equal(rejected.status, 409);
    assert.equal(rejected.body.reason, 'join-terms-mismatch');
  });

  // ------------------------------------------------------------------ S16

  test('S16 new single-code contract package: commitment and certified match legacy and the independent results', async () => {
    const expected = expectedFor('S16');
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier('Fencing Contractor Ltd');
    await createTermsRevisions(development.id);
    const po = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5571'), amount: 10000 }] });
    const res = await submitAndApprove(po);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const pos = await loadPurchaseOrdersForCvr(clientId, development.id);
    const commitments = buildCommitmentsByCostCode(development.id, pos, [], []);
    assert.equal(commitments.totals.get('5571'), expected.commitment);
    const certificates = [6000, 4000].map((grossValue, index) => ({ id: `s16-${index}`, orderKey: res.body.contractPackage.orderKey, status: 'locked', grossValue }));
    const certified = buildCertifiedByCostCode(development.id, pos, certificates);
    assert.deepEqual(certified.incomplete, []);
    assert.equal(certified.totals.get('5571'), expected.certified);
    const pkg = await request(app).get(`/api/packages/${res.body.contractPackage.packageId}`);
    assert.equal(pkg.status, 200);
    assert.equal(pkg.body.identityBasis, 'contract');
    assert.equal(pkg.body.costCode, '5571');
    assert.equal(pkg.body.governingPoNumber, po.poNumber);
  });

  // ------------------------------------------------------------------ S22

  test('S22 concurrent and replayed approval of the same joining order creates exactly one membership', async () => {
    const expected = expectedFor('S22');
    const fixture = await approvedGroundworks();
    const joined = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5580'), amount: 60000 }, { costCode: label('5571'), amount: 15000 }] });
    await insertDraft(joined);
    assert.equal((await submit(joined.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Additional groundworks' } })).status, 200);
    const results = await Promise.all([approve(joined.poNumber), approve(joined.poNumber), approve(joined.poNumber)]);
    for (const result of results) assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal((await memberships([joined.poNumber])).length, expected.memberships);
    assert.equal(await countRows('package_order_lines', joined.poNumber), 2);
    assert.equal(await countRows('package_purchase_orders', joined.poNumber), 1);
    const replay = await approve(joined.poNumber);
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.body.contractPackage, results[0].body.contractPackage, 'a replay returns the original outcome');
    assert.equal((await memberships([joined.poNumber])).length, expected.memberships);
  });

  test('S22 concurrent joins of different orders are serialised on the package and both recorded once', async () => {
    const fixture = await approvedGroundworks();
    const orders = [];
    for (const amount of [1000, 2000]) {
      const po = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5510'), amount }] });
      await insertDraft(po);
      assert.equal((await submit(po.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Extra roads' } })).status, 200);
      orders.push(po.poNumber);
    }
    const results = await Promise.all(orders.map((poNumber) => approve(poNumber)));
    for (const result of results) assert.equal(result.status, 200, JSON.stringify(result.body));
    const rows = await memberships(orders);
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => row.package_id === fixture.packageId && row.role === 'joined'));
  });

  test('S22 a second membership for the same order is rejected by the database', async () => {
    const fixture = await approvedGroundworks();
    await assert.rejects(withTransaction(async (db) => {
      await db.query("SELECT set_config('buildlite.contract_package_write', 'approval', true)");
      await db.query(`INSERT INTO package_contract_memberships (client_id, package_id, po_number, role, join_reason, order_net_value, approved_by)
        VALUES ($1, $2, $3, 'joined', 'duplicate', 1, 'po001-test')`, [clientId, fixture.packageId, fixture.governing.poNumber]);
    }), /duplicate key|uq_|unique/i);
  });

  // ------------------------------------------------------------------ S23

  test('S23 terms change between submission and approval: join rejected transactionally, order stays pending', async () => {
    assert.equal(expectedFor('S23').joinRejected, true);
    const fixture = await approvedGroundworks();
    const joined = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5580'), amount: 60000 }, { costCode: label('5571'), amount: 15000 }] });
    await insertDraft(joined);
    assert.equal((await submit(joined.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Requested under revision 3' } })).status, 200);
    const intent = await identity.loadIntent(pool, clientId, joined.poNumber);
    assert.equal(intent.submitted_terms_version_id, fixture.terms.revision3, 'join requested under revision 3');
    // The order is now bound to revision 4 at approval.
    await pool.query('INSERT INTO purchase_order_terms_overrides (client_id, po_number, terms_version_id, reason, assigned_by) VALUES ($1, $2, $3, $4, $5)',
      [clientId, joined.poNumber, fixture.terms.revision4, 'Changed to revision 4', 'po001-test']);
    const res = await approve(joined.poNumber);
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, 'join-terms-mismatch');
    const po = await readPo(joined.poNumber);
    assert.equal(po.status, 'Issued');
    assert.equal(po.approval.status, 'Pending');
    assert.equal(po.contractPackage, undefined);
    assert.equal(await countRows('package_contract_memberships', joined.poNumber), 0);
    assert.equal(await countRows('package_order_lines', joined.poNumber), 0);
    assert.equal(await countRows('package_purchase_orders', joined.poNumber), 0);
    assert.equal(await countRows('purchase_order_terms_bindings', joined.poNumber), 0, 'the binding rolled back with the approval');
  });

  test('S23 a closed account, other supplier or other development cannot be joined', async () => {
    const fixture = await approvedGroundworks();
    const otherSupplier = await createSupplier('Other Contractor Ltd');
    const wrongSupplier = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: otherSupplier, lines: [{ costCode: label('5510'), amount: 100 }] });
    await insertDraft(wrongSupplier);
    assert.equal((await submit(wrongSupplier.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Wrong supplier' } })).status, 200);
    assert.equal((await approve(wrongSupplier.poNumber)).body.reason, 'join-supplier-mismatch');

    const otherDevelopment = await createDevelopment();
    await pool.query('INSERT INTO development_subcontract_terms_defaults (client_id, development_id, terms_version_id) VALUES ($1, $2, $3)', [clientId, otherDevelopment.id, fixture.terms.revision3]);
    const wrongDevelopment = draftPo({ poNumber: nextPo(), development: otherDevelopment, supplierId: fixture.supplierId, lines: [{ costCode: label('5510'), amount: 100 }] });
    await insertDraft(wrongDevelopment);
    assert.equal((await submit(wrongDevelopment.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Wrong development' } })).status, 200);
    assert.equal((await approve(wrongDevelopment.poNumber)).body.reason, 'join-development-mismatch');

    await pool.query("UPDATE packages SET contract_account_state = 'closed' WHERE id = $1", [fixture.packageId]);
    const late = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5510'), amount: 100 }] });
    await insertDraft(late);
    assert.equal((await submit(late.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'After close' } })).status, 200);
    assert.equal((await approve(late.poNumber)).body.reason, 'join-account-closed');
  });

  // ------------------------------------------------------------------ S24

  test('S24 activation off: contractual join requests are rejected at submission and the order stays Draft', async () => {
    assert.equal(expectedFor('S24').rejected, true);
    const fixture = await approvedGroundworks();
    await setActivation(false);
    const po = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5580'), amount: 60000 }] });
    await insertDraft(po);
    const res = await submit(po.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Bypass attempt' } });
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, 'contract-activation-off');
    assert.equal((await readPo(po.poNumber)).status, 'Draft');
    assert.equal(await countRows('purchase_order_package_intents', po.poNumber), 0);
  });

  test('S24 activation turned off after submission: approval is refused, never falls back to legacy, order stays pending', async () => {
    await setActivation(true);
    const fixture = await groundworksFixture();
    await insertDraft(fixture.governing);
    assert.equal((await submit(fixture.governing.poNumber)).status, 200);
    assert.equal((await identity.loadIntent(pool, clientId, fixture.governing.poNumber)).intended_mode, 'contract');
    await setActivation(false);
    const res = await approve(fixture.governing.poNumber);
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, 'contract-activation-off');
    const po = await readPo(fixture.governing.poNumber);
    assert.equal(po.approval.status, 'Pending');
    const legacyKey = buildSubcontractOrderKey(fixture.development.id, fixture.supplierId, label('5510'));
    assert.equal((await pool.query('SELECT 1 FROM packages WHERE client_id = $1 AND order_key = $2', [clientId, legacyKey])).rowCount, 0, 'no legacy fallback package');
    assert.equal(await countRows('package_purchase_orders', fixture.governing.poNumber), 0);
    // Re-enabling lets the same pending order be approved into its contractual package.
    await setActivation(true);
    const retried = await approve(fixture.governing.poNumber);
    assert.equal(retried.status, 200, JSON.stringify(retried.body));
    assert.equal(retried.body.contractPackage.role, 'governing');
  });

  test('S24 activation off: materialisation routes and direct writes cannot create or alter contract records; existing ones stay readable', async () => {
    const fixture = await approvedGroundworks();
    await setActivation(false);
    const fromPo = await request(app).post(`/api/packages/materialise-from-po/${fixture.governing.poNumber}`).send({});
    assert.equal(fromPo.status, 409);
    assert.equal(fromPo.body.reason, 'contract-package-member');
    const bulk = await request(app).post('/api/packages/materialise').send({ developmentId: fixture.development.id });
    assert.equal(bulk.status, 200, JSON.stringify(bulk.body));
    assert.ok(bulk.body.skipped.some((item) => item.poNumber === fixture.governing.poNumber && item.reason === 'contract-package-member'));
    assert.equal((await pool.query("SELECT COUNT(*)::int n FROM packages WHERE client_id = $1 AND development_id = $2 AND identity_basis = 'legacy_cost_code'", [clientId, fixture.development.id])).rows[0].n, 0, 'no legacy package was built from the contract order');

    await assert.rejects(pool.query(`INSERT INTO packages (client_id, development_id, supplier_id, cost_code, order_key, identity_basis, governing_po_number)
      VALUES ($1, $2, $3, '5510', 'bypass', 'contract', 'X1')`, [clientId, fixture.development.id, fixture.supplierId]), /created only by Purchase Order approval/);
    await assert.rejects(pool.query(`INSERT INTO package_contract_memberships (client_id, package_id, po_number, role, order_net_value, approved_by)
      VALUES ($1, $2, $3, 'governing', 1, 'x')`, [clientId, fixture.packageId, fixture.governing.poNumber]), /written only by Purchase Order approval/);

    const pkg = await request(app).get(`/api/packages/${fixture.packageId}`);
    assert.equal(pkg.status, 200);
    assert.equal(pkg.body.identityBasis, 'contract');
    const commitments = buildCommitmentsByCostCode(fixture.development.id, await loadPurchaseOrdersForCvr(clientId, fixture.development.id), [], []);
    assert.equal(commitments.totals.get('5510'), ORDER_BY_CODE[5510], 'established records keep their contract interpretation while off');
  });

  test('S24 activation off: a multi-line single-code subcontract order keeps the legacy route; a multi-code one is refused unchanged (PO closeout 7 Dec)', async () => {
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const po = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5580'), amount: 600 }, { costCode: label('5580'), amount: 150 }] });
    const res = await submitAndApprove(po);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.contractPackage, undefined);
    assert.equal((await identity.loadIntent(pool, clientId, po.poNumber)).intended_mode, 'legacy_cost_code');
    const legacyKey = buildSubcontractOrderKey(development.id, supplierId, label('5580'));
    const pkg = (await pool.query('SELECT * FROM packages WHERE client_id = $1 AND order_key = $2', [clientId, legacyKey])).rows[0];
    assert.equal(pkg.identity_basis, 'legacy_cost_code');
    assert.equal(pkg.governing_po_number, null);
    assert.equal(await countRows('package_contract_memberships', po.poNumber), 0);

    // The legacy route commits the whole order to its header code, so a multi-code order is refused at
    // submission with an actionable reason; the draft is kept exactly as entered (nothing collapsed).
    const split = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5580'), amount: 600 }, { costCode: label('5571'), amount: 150 }] });
    await insertDraft(split);
    const before = await readPo(split.poNumber);
    const refused = await submit(split.poNumber);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.reason, 'multi-code-not-supported');
    assert.match(refused.body.message, /only on contractual subcontract orders/);
    assert.deepEqual(await readPo(split.poNumber), before);
    assert.equal(await identity.loadIntent(pool, clientId, split.poNumber), null);
  });

  // ------------------------------------------------------------------ approval-time integrity

  test('priced lines without an active canonical code block contract approval with an actionable reason', async () => {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await createTermsRevisions(development.id);
    const po = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5510'), amount: 500 }, { costCode: '9999 — Unknown', amount: 250 }] });
    const res = await submitAndApprove(po);
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, 'order-lines-not-attributable');
    assert.deepEqual(res.body.detail.map((item) => [item.lineNumber, item.state]), [[2, 'missing']]);
    assert.equal((await readPo(po.poNumber)).approval.status, 'Pending');
    assert.equal(await countRows('package_contract_memberships', po.poNumber), 0);
  });

  test('legacy orders submitted before activation keep the legacy route after activation', async () => {
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const po = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5520'), amount: 900 }] });
    await insertDraft(po);
    assert.equal((await submit(po.poNumber)).status, 200);
    await setActivation(true);
    const res = await approve(po.poNumber);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.contractPackage, undefined);
    assert.equal((await pool.query('SELECT identity_basis FROM packages WHERE client_id = $1 AND order_key = $2', [clientId, buildSubcontractOrderKey(development.id, supplierId, label('5520'))])).rows[0].identity_basis, 'legacy_cost_code');
  });

  // ------------------------------------------------------------------ migration 076 triggers

  test('076 contract records are permanent: memberships and lines are immutable; cancellation keeps the key', async () => {
    const fixture = await approvedGroundworks();
    await assert.rejects(pool.query("UPDATE package_contract_memberships SET role = 'joined' WHERE client_id = $1 AND po_number = $2", [clientId, fixture.governing.poNumber]), /immutable/);
    await assert.rejects(pool.query('DELETE FROM package_contract_memberships WHERE client_id = $1 AND po_number = $2', [clientId, fixture.governing.poNumber]), /permanent/);
    await assert.rejects(pool.query('UPDATE package_order_lines SET net_value = 1 WHERE client_id = $1 AND po_number = $2', [clientId, fixture.governing.poNumber]), /immutable/);
    await assert.rejects(pool.query('DELETE FROM package_order_lines WHERE client_id = $1 AND po_number = $2', [clientId, fixture.governing.poNumber]), /permanent/);
    await assert.rejects(pool.query('DELETE FROM package_purchase_orders WHERE client_id = $1 AND po_number = $2', [clientId, fixture.governing.poNumber]), /permanent/);
    await assert.rejects(pool.query("UPDATE packages SET order_key = 'rekeyed' WHERE id = $1", [fixture.packageId]), /immutable/);
    await assert.rejects(pool.query("UPDATE packages SET identity_basis = 'legacy_cost_code', governing_po_number = NULL WHERE id = $1", [fixture.packageId]), /permanent/);
    await assert.rejects(pool.query('UPDATE package_contract_activation_events SET enabled = false WHERE client_id = $1', [clientId]), /append-only/);
    await assert.rejects(pool.query("UPDATE purchase_order_package_intents SET intended_mode = 'legacy_cost_code' WHERE client_id = $1 AND po_number = $2", [clientId, fixture.governing.poNumber]), /permanent/);

    await assert.rejects(withTransaction((db) => identity.cancelContractMembership(db, clientId, fixture.governing.poNumber, { actor: 'qs', reason: '' })), /reason/);
    await withTransaction((db) => identity.cancelContractMembership(db, clientId, fixture.governing.poNumber, { actor: 'qs', reason: 'Governing order cancelled and replaced' }));
    const [row] = await memberships([fixture.governing.poNumber]);
    assert.equal(row.state, 'cancelled');
    assert.equal((await pool.query('SELECT order_key FROM packages WHERE id = $1', [fixture.packageId])).rows[0].order_key, fixture.orderKey);
    assert.equal((await orderLines(fixture.governing.poNumber)).length, 7, 'frozen lines remain history');
    await assert.rejects(pool.query("UPDATE package_contract_memberships SET state = 'active', cancelled_by = NULL, cancelled_at = NULL, cancellation_reason = NULL WHERE client_id = $1 AND po_number = $2", [clientId, fixture.governing.poNumber]), /immutable/);

    // A replacement order joins as a new membership of the same package.
    const replacement = draftPo({ poNumber: nextPo(), development: fixture.development, supplierId: fixture.supplierId, lines: [{ costCode: label('5510'), amount: 100 }] });
    const res = await submitAndApprove(replacement, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Replacement for cancelled governing order' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.contractPackage.orderKey, fixture.orderKey);
  });

  test('076 legacy regrouping cannot pull a contract order into another package; legacy packages cannot convert', async () => {
    const fixture = await approvedGroundworks();
    const legacy = (await pool.query(`INSERT INTO packages (client_id, development_id, supplier_id, cost_code, order_key)
      VALUES ($1, $2, $3, '5510', $4) RETURNING id`, [clientId, fixture.development.id, fixture.supplierId, buildSubcontractOrderKey(fixture.development.id, fixture.supplierId, '5510')])).rows[0];
    await pool.query('INSERT INTO package_purchase_orders (package_id, client_id, po_number) VALUES ($1, $2, $3)', [legacy.id, clientId, fixture.governing.poNumber]);
    assert.equal((await pool.query('SELECT COUNT(*)::int n FROM package_purchase_orders WHERE package_id = $1', [legacy.id])).rows[0].n, 0, 'insert skipped, not failed');
    await assert.rejects(pool.query("UPDATE packages SET identity_basis = 'contract', governing_po_number = 'X' WHERE id = $1", [legacy.id]), /permanent/);
  });

  test('CVR close blocks a contract package whose commitment cannot be reconciled', async () => {
    const fixture = await approvedGroundworks();
    const pos = await loadPurchaseOrdersForCvr(clientId, fixture.development.id);
    // An uninstructed CE with no cost code cannot be attributed: no guessing, no value adopted.
    const events = [{ id: 'ce-x', orderKey: fixture.orderKey, status: 'approved', value: 5000 }];
    const result = buildCommitmentsByCostCode(fixture.development.id, pos, events, []);
    assert.equal(result.blockers.length, 1);
    assert.equal(result.blockers[0].reason, 'contract-commitment-attribution-not-reconciled');
    assert.equal(result.totals.get('5510'), undefined);
    // A payload that claims membership without database facts is blocked, never regrouped.
    const stripped = pos.map((po) => ({ ...po }));
    const claimed = buildCommitmentsByCostCode(fixture.development.id, stripped, [], []);
    assert.ok(claimed.blockers.some((item) => item.reason === 'contract-package-facts-missing'));
    assert.equal(claimed.totals.get('5510'), undefined);
    // Multi-code certificate schedules are Slice 5: an approved certificate on a
    // multi-code contract package blocks the close instead of being mis-attributed.
    const certified = buildCertifiedByCostCode(fixture.development.id, pos, [{ id: 'mc-1', orderKey: fixture.orderKey, status: 'locked', grossValue: 1000 }]);
    assert.deepEqual(certified.incomplete.map((item) => item.reason), ['contract-multi-code-certificate-attribution-unavailable']);
  });
  // ------------------------------------------------------------------ P1: descriptive notes

  // Independent expectations (hand-calculated):
  //   note-only addition to a £100 5510 order -> commitment 5510 £100, total £100, no issue.
  //   mixed order 5510 £300 + 5520 £200 + three notes -> 5510 £300, 5520 £200, total £500.
  //   zero-value commercial line on 5530 beside 5510 £100 -> 5510 £100, 5530 £0, total £100.
  //   signed order 5510 £1,000 + 5520 -£250 -> 5510 £1,000, 5520 -£250, total £750.
  const note = (description) => ({ costCode: '', amount: 0, qty: 0, rate: 0, description });

  async function contractOrder(lines) {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await createTermsRevisions(development.id);
    const po = draftPo({ poNumber: nextPo(), development, supplierId, lines });
    return { development, supplierId, po, res: await submitAndApprove(po) };
  }

  test('P1 an unpriced descriptive note is frozen as evidence and never blocks the authoritative CVR', async () => {
    const { development, po, res } = await contractOrder([
      { costCode: label('5510'), amount: 100, description: 'Roads base course' },
      note('All works to drawing GW-01 rev C; programme per tender.'),
    ]);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const lines = await orderLines(po.poNumber);
    assert.deepEqual(lines.map((line) => [line.line_number, line.line_kind, line.cost_code_key, Number(line.net_value), line.description]), [
      [1, 'financial', '5510', 100, 'Roads base course'],
      [2, 'descriptive', null, 0, 'All works to drawing GW-01 rev C; programme per tender.'],
    ]);
    const pos = await loadPurchaseOrdersForCvr(clientId, development.id);
    const commitments = buildCommitmentsByCostCode(development.id, pos, [], []);
    assert.deepEqual(commitments.blockers, [], 'no attribution issue arises from the note');
    assert.deepEqual([...commitments.totals.entries()], [['5510', 100]]);
    const evidence = commitments.evidence.get('5510')[0];
    assert.equal(evidence.authority.currentContract, 100);
    assert.deepEqual(evidence.order.descriptiveLines.map((line) => line.lineNumber), [2], 'the note travels with the order as evidence');
    const certified = buildCertifiedByCostCode(development.id, pos, []);
    assert.deepEqual(certified.incomplete, []);

    // Authoritative close candidate through the production engine, with the real PO loader.
    const candidate = await buildCvrCloseCandidate({
      clientId, developmentId: development.id, periodId: 'p1-period',
      loadSources: async () => ({ ok: true, sources: closeSources(pos) }),
    });
    assert.equal(candidate.ready, true, JSON.stringify(candidate.blockers || []));
  });

  test('P1 several notes in a mixed-code order are excluded from attribution; priced codes reconcile', async () => {
    const { development, po, res } = await contractOrder([
      note('Scope: adoptable roads and sewers.'),
      { costCode: label('5510'), amount: 300 },
      note('Rates fixed until completion.'),
      { costCode: label('5520'), amount: 200 },
      note('Retention 5% per subcontract terms.'),
    ]);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const lines = await orderLines(po.poNumber);
    assert.deepEqual(lines.map((line) => line.line_kind), ['descriptive', 'financial', 'descriptive', 'financial', 'descriptive']);
    const commitments = buildCommitmentsByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), [], []);
    assert.deepEqual(commitments.blockers, []);
    assert.equal(commitments.totals.get('5510'), 300);
    assert.equal(commitments.totals.get('5520'), 200);
    assert.equal([...commitments.totals.values()].reduce((sum, value) => sum + value, 0), 500);
  });

  test('P1 commercial lines with missing attribution stay blocked, including zero-value and rated lines', async () => {
    const { po, res } = await contractOrder([
      { costCode: label('5510'), amount: 100 },
      { costCode: '', amount: 40, description: 'Priced line with no code' },
      { costCode: '9999 — Unknown', amount: 0, qty: 0, rate: 0, description: 'Zero-value line naming an unknown code' },
      { costCode: '', amount: 0, qty: 0, rate: 12.5, description: 'Rated line, quantity to follow' },
      note('A genuine note is not a problem.'),
    ]);
    assert.equal(res.status, 409);
    assert.equal(res.body.reason, 'order-lines-not-attributable');
    assert.deepEqual(res.body.detail.map((item) => [item.lineNumber, item.state]), [[2, 'blank'], [3, 'missing'], [4, 'blank']]);
    assert.equal((await readPo(po.poNumber)).approval.status, 'Pending');
    assert.equal(await countRows('package_order_lines', po.poNumber), 0);
  });

  test('P1 a zero-value commercial line is financial, attributed to its code at £0, not a note', async () => {
    const { development, po, res } = await contractOrder([
      { costCode: label('5510'), amount: 100 },
      { costCode: label('5530'), amount: 0, qty: 0, rate: 0, description: 'Plot drainage provisional, nil value' },
    ]);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual((await orderLines(po.poNumber)).map((line) => [line.line_kind, line.cost_code_key, Number(line.net_value)]), [['financial', '5510', 100], ['financial', '5530', 0]]);
    const commitments = buildCommitmentsByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), [], []);
    assert.deepEqual(commitments.blockers, []);
    assert.equal(commitments.totals.get('5510'), 100);
    assert.equal(commitments.totals.get('5530'), 0);
  });

  test('P1 signed financial lines are attributed by code and reconcile to the order value', async () => {
    const { development, po, res } = await contractOrder([
      { costCode: label('5510'), amount: 1000 },
      { costCode: label('5520'), amount: -250, description: 'Agreed omission credit' },
      note('Credit agreed at tender.'),
    ]);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual((await orderLines(po.poNumber)).map((line) => [line.line_kind, line.cost_code_key, Number(line.net_value)]), [['financial', '5510', 1000], ['financial', '5520', -250], ['descriptive', null, 0]]);
    const commitments = buildCommitmentsByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), [], []);
    assert.deepEqual(commitments.blockers, []);
    assert.equal(commitments.totals.get('5510'), 1000);
    assert.equal(commitments.totals.get('5520'), -250);
    assert.equal([...commitments.totals.values()].reduce((sum, value) => sum + value, 0), 750);
  });

  test('P1 076 keeps the classification honest: a note cannot carry a code or value; a financial line must', async () => {
    const fixture = await approvedGroundworks();
    const insert = (kind, codeId, code, value) => withTransaction(async (db) => {
      await db.query("SELECT set_config('buildlite.contract_package_write', 'approval', true)");
      await db.query(`INSERT INTO package_order_lines (client_id, package_id, po_number, line_number, line_kind, cost_code_id, cost_code_snapshot, cost_code_key, net_value)
        VALUES ($1, $2, $3, 99, $4, $5, $6, $7, $8)`, [clientId, fixture.packageId, fixture.governing.poNumber, kind, codeId, code, code, value]);
    });
    const codeId = created.costCodes[0];
    await assert.rejects(insert('descriptive', codeId, '5510', 0), /chk_package_order_line_attribution/);
    await assert.rejects(insert('descriptive', null, null, 5), /chk_package_order_line_attribution/);
    await assert.rejects(insert('financial', null, null, 0), /chk_package_order_line_attribution/);
  });

  // Minimal ready close sources around the real PO loader result (P1 authoritative close).
  function closeSources(pos) {
    const ok = (value) => ({ loaded: true, ready: true, value });
    return {
      development: ok({ id: 'dev' }), period: ok({ id: 'p1-period', periodKey: '2026-12', status: 'draft', version: 1 }),
      inputs: ok([]), purchaseOrders: ok(pos), commercialEvents: ok([]), variationOrders: ok([]),
      certificates: ok([]), ledger: ok([]),
    };
  }

  // ------------------------------------------------------------------ Slice 7A client integration reads

  test('Slice 7A: GET /api/po overlays persisted membership — governing and joined orders share one package key; a forged payload copy is stripped', async () => {
    const fixture = await approvedGroundworks();
    const { development, supplierId, governing } = fixture;
    const joined = draftPo({ poNumber: nextPo(), development, supplierId, lines: [
      { costCode: label('5580'), amount: 60000, description: 'Additional topsoil' },
      { costCode: label('5571'), amount: 15000, description: 'Additional external works' }] });
    const joinRes = await submitAndApprove(joined, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Additional groundworks under the same subcontract' } });
    assert.equal(joinRes.status, 200, JSON.stringify(joinRes.body));

    // Forged: a draft whose stored payload claims the package, with no membership behind it.
    const forged = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5510'), amount: 1000 }] });
    forged.contractPackage = { identityBasis: 'contract', packageId: fixture.packageId, orderKey: fixture.orderKey, role: 'joined' };
    await insertDraft(forged);

    const one = async (poNumber) => { const res = await request(app).get('/api/po/' + poNumber); assert.equal(res.status, 200, JSON.stringify(res.body)); return res.body; };
    const gov = await one(governing.poNumber);
    const join = await one(joined.poNumber);
    assert.deepEqual(
      [gov.contractPackage.authority, gov.contractPackage.identityBasis, gov.contractPackage.role, gov.contractPackage.orderKey, gov.contractPackage.governingPoNumber, gov.contractPackage.accountCostCodeCount],
      ['membership', 'contract', 'governing', fixture.orderKey, governing.poNumber, 7]);
    assert.deepEqual(
      [join.contractPackage.role, join.contractPackage.packageId, join.contractPackage.orderKey, join.contractPackage.joinReason],
      ['joined', fixture.packageId, fixture.orderKey, 'Additional groundworks under the same subcontract']);
    assert.equal((await one(forged.poNumber)).contractPackage, undefined, 'a payload copy is never package authority');

    const list = await request(app).get('/api/po');
    assert.equal(list.status, 200);
    const byNumber = new Map(list.body.items.map((po) => [po.poNumber, po]));
    assert.equal(byNumber.get(governing.poNumber).contractPackage.orderKey, fixture.orderKey);
    assert.equal(byNumber.get(joined.poNumber).contractPackage.orderKey, fixture.orderKey);
    assert.equal(byNumber.get(forged.poNumber).contractPackage, undefined);
  });

  test('Slice 7A: a submitted join request is reported as intent only; a separate order for the same supplier opens a separate account', async () => {
    const fixture = await approvedGroundworks();
    const { development, supplierId } = fixture;
    const pending = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5580'), amount: 5000 }] });
    await insertDraft(pending);
    const submitted = await submit(pending.poNumber, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Extra topsoil' } });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    const read = (await request(app).get('/api/po/' + pending.poNumber)).body;
    assert.equal(read.contractPackage, undefined, 'requesting a join creates no membership before approval');
    assert.deepEqual([read.packageIntent.mode, read.packageIntent.joinPackageId, read.packageIntent.joinOrderKey, read.packageIntent.joinReason],
      ['contract', fixture.packageId, fixture.orderKey, 'Extra topsoil']);

    const separate = draftPo({ poNumber: nextPo(), development, supplierId, lines: [{ costCode: label('5590'), amount: 8000 }] });
    const res = await submitAndApprove(separate);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.notEqual(res.body.contractPackage.packageId, fixture.packageId, 'never implicitly merged by supplier');
    assert.equal(res.body.contractPackage.orderKey, development.id + '::' + supplierId + '::po:' + separate.poNumber);
  });

  test('Slice 7A: the package read carries the contractual account — orders, codes with descriptions and S14 ordered values', async () => {
    const expected = expectedFor('S14');
    const fixture = await approvedGroundworks();
    const { development, supplierId, governing } = fixture;
    const joined = draftPo({ poNumber: nextPo(), development, supplierId, lines: [
      { costCode: label('5580'), amount: 60000, description: 'Additional topsoil' },
      { costCode: label('5571'), amount: 15000, description: 'Additional external works' }] });
    assert.equal((await submitAndApprove(joined, { contractPackage: { joinPackageId: fixture.packageId, reason: 'Additional groundworks' } })).status, 200);

    const res = await request(app).get('/api/developments/' + development.id + '/packages');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const pkg = res.body.find((item) => item.id === fixture.packageId);
    assert.ok(pkg, 'contract package listed');
    const account = pkg.contractAccount;
    assert.equal(account.governingPoNumber, governing.poNumber);
    assert.deepEqual(account.orders.map((order) => [order.poNumber, order.role, order.state, order.orderNetValue]),
      [[governing.poNumber, 'governing', 'active', 2000000], [joined.poNumber, 'joined', 'active', expected.joinedOrder]]);
    assert.equal(account.orders[1].joinReason, 'Additional groundworks');
    assert.equal(account.orderedValue, expected.commitment);
    const byCode = Object.fromEntries(account.costCodes.map((code) => [code.costCode, code]));
    assert.equal(account.costCodes.length, 7);
    assert.equal(byCode['5580'].orderedValue, expected.commitment5580);
    assert.equal(byCode['5571'].orderedValue, expected.commitment5571);
    assert.equal(byCode['5580'].description, 'Topsoil');
    assert.deepEqual(byCode['5580'].orders.sort(), [governing.poNumber, joined.poNumber].sort());
    assert.equal(byCode['5110'].orderedValue, ORDER_BY_CODE[5110]);
    assert.ok(account.costCodes.every((code) => code.active === true && code.description));
    // Legacy packages carry no contractual account.
    assert.ok(res.body.filter((item) => item.identityBasis !== 'contract').every((item) => item.contractAccount === undefined));
  });

  test('Slice 7A: GET /api/packages/contract-activation reports the tenant switch read-only', async () => {
    await setActivation(false);
    let res = await request(app).get('/api/packages/contract-activation');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, { enabled: false });
    assert.equal(res.headers['cache-control'], 'no-store');
    await setActivation(true);
    res = await request(app).get('/api/packages/contract-activation');
    assert.deepEqual(res.body, { enabled: true });
    assert.equal((await request(app).post('/api/packages/contract-activation').send({ enabled: false })).status >= 400, true, 'no activation control is exposed');
    res = await request(app).get('/api/packages/contract-activation');
    assert.deepEqual(res.body, { enabled: true });
  });
}

test('contract package keys parse without a cost code, so consumers use the recorded package code', () => {
  const { parseSubcontractOrderKey } = require('../services/packageKey');
  assert.deepEqual(parseSubcontractOrderKey('dev-1::sup-1::po:S0042'), { developmentId: 'dev-1', supplierId: 'sup-1', costCode: null, governingPoNumber: 'S0042', identityBasis: 'contract', legacy: false });
  assert.deepEqual(parseSubcontractOrderKey('dev-1::sup-1::5571 — external works'), { developmentId: 'dev-1', supplierId: 'sup-1', costCode: '5571 — external works', legacy: false });
});
