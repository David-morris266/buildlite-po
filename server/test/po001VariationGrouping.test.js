'use strict';

// PO-001 Slice 6: multi-cost-code variation grouping and governed Variation Account /
// payment-discovered attribution (design addendum §2, §6, §8, §11, §17).
//
// Database-backed workflow tests on a production-shaped contractual groundworks package
// (seven order codes, label-form order-line references, £2,000,000), created through PO
// approval. Expected values are the independent TEST-002 literals (S5–S8, S11, S26–S29);
// nothing is derived from production code. Sequential, guarded local test database only.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest');
const { SCENARIOS, ORDER_BY_CODE, BUDGET_BY_CODE } = require('./fixtures/test002ExpectedResults');
const createApp = require('../app');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const identity = require('../services/contractPackageIdentity');
const { PERMISSIONS } = require('../auth/permissions');
const { createTestAuthAdapter } = require('../auth/authAdapters');
const { buildCvrCloseCandidate } = require('../services/cvrCloseEngine');
const { loadPurchaseOrders: loadPurchaseOrdersForCvr } = require('../services/cvrCloseSources');
const { listCommercialEvents } = require('../services/commercialEventRepository');
const { listVariationOrderAuthorityFacts } = require('../services/variationOrderAuthority');
const { loadVariationExposureFacts } = require('../services/cvrVariationExposure');
const { rowToDocument: certificateRowToDocument } = require('../services/paymentCertificateMapper');
const schedules = require('../services/certificateCostCodeSchedule');

const expectedFor = (id) => SCENARIOS.find((item) => item.id === id).expected;
const LABELS = { 5510: 'Roads', 5520: 'Sewers', 5110: 'Foundations', 5120: 'Oversites', 5530: 'Plot drainage', 5571: 'External works', 5580: 'Topsoil', 5590: 'Attenuation' };
const label = (code) => `${code} — ${LABELS[code]}`;

const completeRules = { configurationState: 'complete', ruleType: 'uk_subcontract_payment_cycle', jurisdiction: 'england_wales', timezone: 'Europe/London', anchor: { type: 'contractual_valuation_date' }, dueDate: { relativeTo: 'anchor', direction: 'after', days: 7, dayBasis: 'calendar' }, paymentNoticeDeadline: { relativeTo: 'due_date', direction: 'after', days: 5, dayBasis: 'calendar' }, finalDateForPayment: { relativeTo: 'due_date', direction: 'after', days: 28, dayBasis: 'calendar' }, payLessNoticeDeadline: { relativeTo: 'final_date_for_payment', direction: 'before', days: 7, dayBasis: 'calendar' }, notice: { paymentNoticeMode: 'certificate_as_payment_notice', paymentNoticeDocumentIdentity: 'combined_certificate_payment_notice', certificateDocumentConstitutesNotice: true, paymentNoticeIssuer: 'company', payLessIssuer: 'company', payLessWorkflowSupported: true, basisOfCalculationRequired: true } };

if (!isDbConfigured()) {
  test('PO-001 Slice 6 variation grouping database tests skipped — TEST_DATABASE_URL not configured', () => assert.ok(true));
} else {
  const app = createApp();
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  let clientId;
  let sequence = 0;
  const created = { pos: [], suppliers: [], developments: [], costCodes: [], families: [], packages: [], periods: [] };
  const nextPo = () => `C6${run}-${++sequence}`;
  // The Variation Account routes take the tenant from the authenticated principal (as in
  // variationAccountFoundation.test.js); the package and PO routes use the active client.
  let vaAppInstance;
  const vaApp = () => (vaAppInstance ||= createApp({ authAdapter: createTestAuthAdapter(auth()) }));
  const auth = () => ({ userId: '00000000-0000-0000-0000-000000000001', membershipId: '00000000-0000-0000-0000-000000000002', providerUserId: 'test-user', displayName: 'Slice 6 QS', clientId, roleKey: 'commercial_manager', permissions: [...new Set(Object.values(PERMISSIONS))] });

  async function withTransaction(work) {
    const db = await pool.connect();
    try { await db.query('BEGIN'); const result = await work(db); await db.query('COMMIT'); return result; }
    catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  const setActivation = (enabled) => withTransaction((db) => identity.recordActivation(db, clientId, { enabled, actor: 'po001-s6-test', reason: enabled ? 'Slice 6 test activation' : 'Slice 6 test deactivation' }));

  async function createDevelopment() {
    const id = `dev-c6-${run}-${++sequence}`;
    const res = await request(app).post('/api/developments').send({ id, jobNumber: `C6-${run}-${sequence}`, developmentName: 'Variation Grouping Dev', status: 'live' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    created.developments.push(res.body.id);
    return res.body;
  }
  async function createSupplier() {
    const id = `sup-c6-${run}-${++sequence}`;
    await pool.query('INSERT INTO suppliers (id, name, payload, client_id) VALUES ($1, $2, $3, $4)',
      [id, 'Grouping Contractor Ltd', { id, name: 'Grouping Contractor Ltd', approvedSupplier: true, approvalStatus: 'approved' }, clientId]);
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
  const codeId = async (code) => (await pool.query('SELECT id FROM cost_codes WHERE client_id = $1 AND code = $2 AND is_active = true', [clientId, code])).rows[0].id;
  async function bindDefaultTerms(developmentId) {
    const family = (await pool.query('INSERT INTO subcontract_terms_families (client_id, name, description) VALUES ($1, $2, $3) RETURNING id',
      [clientId, `C6 Terms ${run}-${++sequence}`, 'Slice 6 test terms'])).rows[0];
    created.families.push(family.id);
    const revision = (await pool.query(
      `INSERT INTO subcontract_terms_versions (client_id, family_id, revision_number, version_label, status, rules_schema_version, payment_rules, published_at)
       VALUES ($1, $2, 1, 'Rev 1', 'published', 2, $3, NOW()) RETURNING id`, [clientId, family.id, JSON.stringify(completeRules)])).rows[0].id;
    await pool.query('INSERT INTO development_subcontract_terms_defaults (client_id, development_id, terms_version_id) VALUES ($1, $2, $3)', [clientId, developmentId, revision]);
  }
  function draftPo({ development, supplierId, lines }) {
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.amount * 100, 0)) / 100;
    return {
      poNumber: nextPo(), type: 'S', supplierId, supplierSnapshot: { id: supplierId, name: 'Grouping Contractor Ltd' },
      developmentId: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName,
      development: { id: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName },
      costRef: { developmentId: development.id, costCode: lines[0].costCode },
      items: lines.map((line) => ({ description: line.description ?? 'Works', uom: 'item', qty: 1, rate: line.amount, amount: line.amount, costCode: line.costCode })),
      subtotal, totals: { net: subtotal, vat: 0, gross: subtotal }, vatRateDefault: 0, retentionRateDefault: 0.05,
      approval: { status: 'Draft', history: [] }, status: 'Draft', archived: false,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
  }
  async function approvePo(po) {
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    created.pos.push(po.poNumber);
    assert.equal((await request(app).post(`/api/po/${po.poNumber}/request-approval`).send({})).status, 200);
    const approved = await request(app).post(`/api/po/${po.poNumber}/approve`).send({ status: 'Approved', note: 'Slice 6 test' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return approved.body;
  }
  // The TEST-002 groundworks subcontract as one contractual package: seven order codes in
  // label form (as hosted data stores them), £2,000,000, VAT 0%, retention 5%.
  async function groundworks() {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    const po = draftPo({ development, supplierId, lines: Object.entries(ORDER_BY_CODE).map(([code, amount]) => ({ costCode: label(code), amount, description: LABELS[code] })) });
    const approved = await approvePo(po);
    const { packageId, orderKey } = approved.contractPackage;
    created.packages.push(packageId);
    const items = Object.entries(ORDER_BY_CODE).map(([code, value]) => ({ id: `item-${code}`, label: LABELS[code], basis: 'percent', value, costCode: code }));
    const matrix = await request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', valuationModel: 2, committedValue: 2000000, stages: [], stageIds: [], plots: [], items });
    assert.ok([200, 201].includes(matrix.status), JSON.stringify(matrix.body));
    return { development, supplierId, po, packageId, orderKey };
  }
  async function legacyPackage() {
    await setActivation(false);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const po = { ...draftPo({ development, supplierId, lines: [{ costCode: '5545', amount: 19518.36, description: 'Fencing' }] }), approval: { status: 'Approved', history: [] }, status: 'Approved' };
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    created.pos.push(po.poNumber);
    const materialised = await request(app).post('/api/packages/materialise').send({ developmentId: development.id });
    assert.equal(materialised.status, 200);
    const pkg = materialised.body.packages.find((item) => item.supplierId === supplierId);
    created.packages.push(pkg.id);
    assert.equal(pkg.identityBasis, 'legacy_cost_code');
    return { development, packageId: pkg.id };
  }
  // Governed onboarding: the development's CVR cost-code membership (a zero-budget code).
  async function onboardCode(developmentId, code) {
    const period = (await pool.query(`INSERT INTO cvr_periods (client_id, development_id, period_key, period_label, status) VALUES ($1, $2, $3, $4, 'draft') RETURNING id`,
      [clientId, developmentId, `S6-${++sequence}`, 'Slice 6 onboarding period'])).rows[0];
    created.periods.push(period.id);
    await pool.query('INSERT INTO cvr_cost_code_inputs (client_id, period_id, cost_code_key, cost_code_label, original_budget, current_budget) VALUES ($1, $2, $3, $4, 0, 0)', [clientId, period.id, code, label(code)]);
  }

  const vaCreate = (packageId, body) => request(vaApp()).post('/api/variation-account').send({ packageId, reason: 'QS assessment of instructed work', ...body });
  const groupSave = (body) => request(vaApp()).post('/api/variation-account/groups/save').send({ requestId: randomUUID(), ...body });
  const groupList = async (packageId) => {
    const res = await request(vaApp()).get(`/api/variation-account/groups?packageId=${packageId}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  const getItem = async (id) => (await request(vaApp()).get(`/api/variation-account/${id}`)).body.item;

  // Certificates (Draft through the API; submission through the API).
  const base = (packageId, id = '') => `/api/packages/${packageId}/certificates${id ? `/${id}` : ''}`;
  async function draftCertificate(packageId) {
    const res = await request(app).post(base(packageId)).send({ actor: 'slice-6' });
    assert.equal(res.status, 201, res.body?.message);
    return res.body;
  }
  const currentCert = async (packageId, id) => (await request(app).get(base(packageId, id))).body;
  async function submitCertificate(packageId, id) {
    const cert = await currentCert(packageId, id);
    const res = await request(app).post(`${base(packageId, id)}/submit`).send({ actor: 'slice-6', version: cert.version });
    assert.equal(res.status, 200, res.body?.message);
    return res.body;
  }
  async function lockCertificate(packageId, id) {
    const cert = await currentCert(packageId, id);
    const res = await request(app).post(`${base(packageId, id)}/approve`).send({ actor: 'slice-6', version: cert.version });
    assert.equal(res.status, 200, res.body?.message);
    assert.equal(res.body.status, 'locked');
    return res.body;
  }
  // Combined lock and Payment Authority (the existing governed approval; nothing new).
  async function approveWithAuthority(packageId, certificateId, lines) {
    const repository = require('../services/paymentAuthorityRepository');
    const queue = await repository.listQueue(clientId, auth());
    const item = queue.find((entry) => entry.certificateId === certificateId);
    assert.ok(item, 'certificate is in the approval queue');
    const cert = await currentCert(packageId, certificateId);
    const result = await repository.approveSubmittedCertificate(clientId, {
      packageId, certificateId, certificateVersion: cert.version, cashAmount: item.cashAmountProposed, reason: 'Slice 6 payment authorisation',
      idempotencyKey: `s6-${randomUUID()}`, lines, // Process warnings are recorded, not acknowledged; cash equals the payment position.
      warningAcknowledgements: [],
    }, auth());
    assert.equal(result.ok, true, result.message);
    return result;
  }

  // An issued Variation Order with canonical line codes (fixture insert of an issued order, as
  // existing authority suites do; formal-authority semantics are exercised through the API).
  async function issuedVo(fixture, lines) {
    const vo = (await pool.query(`INSERT INTO variation_orders(client_id,development_id,package_id,order_key,source_po_number,supplier_id,variation_order_number,description,status,approved_at,issued_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,'Slice 6 formalisation','issued',NOW(),NOW()) RETURNING *`,
    [clientId, fixture.development.id, fixture.packageId, fixture.orderKey, fixture.po.poNumber, fixture.supplierId, `VO-S6-${++sequence}`])).rows[0];
    const out = [];
    for (const [index, line] of lines.entries()) {
      out.push((await pool.query(`INSERT INTO variation_order_lines(client_id,variation_order_id,line_number,cost_code_id,cost_code,cost_code_description,description,net_value)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [clientId, vo.id, index + 1, await codeId(line.code), line.code, LABELS[line.code], `Formalised ${LABELS[line.code]}`, line.value])).rows[0]);
    }
    return { vo, lines: out };
  }
  const allocateVo = (itemId, lineId, amount, mode = 'additional', extra = {}) => request(vaApp()).post(`/api/variation-account/${itemId}/authority-allocations`)
    .send({ sourceType: 'variation_order_line', sourceId: lineId, allocatedAmount: amount, reason: 'Formalised by Variation Order', overlapMode: mode, ...extra });

  // CVR close candidate from the live sources (POs, CEs, VOs, certificates, VA exposure) with
  // the TEST-002 Site Start budget per code.
  async function cvr(development, { requireReady = true } = {}) {
    const certificates = (await pool.query('SELECT * FROM package_payment_certificates WHERE client_id = $1 AND development_id = $2 ORDER BY order_key ASC, certificate_number ASC', [clientId, development.id])).rows.map((row) => certificateRowToDocument(row, []));
    const ok = (value) => ({ loaded: true, ready: true, value });
    const inputs = Object.entries(BUDGET_BY_CODE).map(([code, budget]) => ({ costCodeKey: code, costCodeLabel: label(code), originalBudget: budget, currentBudget: budget, commercialAdjustment: 0, adjustmentReason: '' }));
    const sources = {
      development: ok({ id: development.id }), period: ok({ id: 'p-slice6', periodKey: '2026-12', status: 'draft', version: 1 }),
      inputs: ok(inputs), purchaseOrders: ok(await loadPurchaseOrdersForCvr(clientId, development.id)),
      commercialEvents: ok(await listCommercialEvents(clientId, { developmentId: development.id })),
      variationOrders: ok(await listVariationOrderAuthorityFacts(pool, clientId, { developmentId: development.id })),
      certificates: ok(certificates), ledger: ok([]),
    };
    const candidate = await buildCvrCloseCandidate({
      clientId, developmentId: development.id, periodId: 'p-slice6', loadSources: async () => ({ ok: true, sources }),
      variationExposureDocument: { items: await loadVariationExposureFacts(pool, clientId, development.id) },
    });
    if (!requireReady) return candidate;
    assert.equal(candidate.ready, true, JSON.stringify(candidate.blockers || []));
    return Object.fromEntries(candidate.snapshot.rows.map((row) => [row.costCodeKey, row]));
  }
  const efc = (rows, codes) => Object.fromEntries(codes.map((code) => [code, rows[code]?.finalForecast ?? 0]));
  const counts = async (packageId) => {
    const one = async (sql) => Number((await pool.query(sql, [clientId, packageId])).rows[0].n);
    return {
      groups: await one('SELECT COUNT(*) n FROM package_variation_groups WHERE client_id=$1 AND package_id=$2'),
      items: await one('SELECT COUNT(*) n FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2'),
      claims: await one('SELECT COUNT(*) n FROM package_variation_group_claims c JOIN package_variation_groups g ON g.id=c.variation_group_id WHERE c.client_id=$1 AND g.package_id=$2'),
      allocations: await one('SELECT COUNT(*) n FROM package_variation_group_claim_allocations a JOIN package_variation_account_items v ON v.id=a.variation_account_item_id WHERE a.client_id=$1 AND v.package_id=$2'),
      assessments: await one("SELECT COUNT(*) n FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=$2 AND status<>'withdrawn'"),
      receipts: await one('SELECT COUNT(*) n FROM package_variation_group_requests WHERE client_id=$1 AND package_id=$2'),
      sequences: await one('SELECT COALESCE(MAX(next_number),0) n FROM package_variation_account_sequences WHERE client_id=$1 AND package_id=$2'),
    };
  };

  // ------------------------------------------------------------------ cleanup (guarded test database only)
  // Removes every row that hangs off this suite's packages: rows keyed by package_id, then their
  // dependants through single-column foreign keys until nothing references a removed row.
  // session_replication_role = replica (local to the cleanup transaction) suspends the
  // append-only and immutability triggers for teardown only; the tests themselves run with them.
  async function resetState() {
    const db = await pool.connect();
    try {
      assert.equal((await db.query('SELECT current_database() AS db')).rows[0].db, 'buildlite_test');
      const leftovers = (await db.query("SELECT package_id FROM package_purchase_orders WHERE client_id = $1 AND po_number LIKE 'C6%'", [clientId])).rows.map((row) => row.package_id);
      const packages = [...new Set([...created.packages, ...leftovers])];
      await db.query('BEGIN');
      await db.query('SET LOCAL session_replication_role = replica');
      if (packages.length) {
        const tables = (await db.query(`SELECT c.table_name FROM information_schema.columns c JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
          WHERE c.table_schema = 'public' AND c.column_name = 'package_id' AND t.table_type = 'BASE TABLE'`)).rows.map((row) => row.table_name);
        const removed = new Set(['packages']);
        for (const table of tables) if ((await db.query(`DELETE FROM ${table} WHERE package_id::text = ANY($1::text[])`, [packages])).rowCount) removed.add(table);
        await db.query('DELETE FROM packages WHERE id = ANY($1::uuid[])', [packages]);
        const keys = (await db.query(`SELECT cl.relname child, a.attname col, pl.relname parent, pa.attname pcol FROM pg_constraint c
          JOIN pg_class cl ON cl.oid = c.conrelid JOIN pg_class pl ON pl.oid = c.confrelid JOIN pg_namespace n ON n.oid = cl.relnamespace
          JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
          WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1 AND n.nspname = 'public'`)).rows;
        for (let changed = true; changed;) {
          changed = false;
          for (const key of keys) {
            if (!removed.has(key.parent) || key.child === key.parent) continue;
            const result = await db.query(`DELETE FROM ${key.child} x WHERE x.${key.col} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${key.parent} p WHERE p.${key.pcol} = x.${key.col})`);
            if (result.rowCount) { removed.add(key.child); changed = true; }
          }
        }
      }
      if (created.periods.length) {
        await db.query('DELETE FROM cvr_cost_code_inputs WHERE period_id = ANY($1::uuid[])', [created.periods]);
        await db.query('DELETE FROM cvr_periods WHERE id = ANY($1::uuid[])', [created.periods]);
      }
      await db.query('DELETE FROM commercial_event_audit WHERE commercial_event_id IN (SELECT id FROM commercial_events WHERE client_id = $1 AND development_id = ANY($2::text[]))', [clientId, created.developments]);
      await db.query('DELETE FROM commercial_events WHERE client_id = $1 AND development_id = ANY($2::text[])', [clientId, created.developments]);
      await db.query("DELETE FROM purchase_order_package_intents WHERE client_id = $1 AND po_number LIKE 'C6%'", [clientId]);
      await db.query('DELETE FROM package_contract_activation_events WHERE client_id = $1 AND id NOT IN (SELECT activation_event_id FROM purchase_order_package_intents WHERE activation_event_id IS NOT NULL)', [clientId]);
      await db.query('COMMIT');
      created.periods = [];
      created.packages = [];
    } catch (error) {
      await db.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { db.release(); }
  }

  let otherTenantId;
  let otherTenantCodeId;
  test.before(async () => {
    await prepareIntegrationTestDatabase(pool);
    assert.equal((await pool.query('SELECT current_database() AS db')).rows[0].db, 'buildlite_test');
    if (!(await pool.query("SELECT to_regclass('payment_notice_instructions') name")).rows[0].name) {
      await pool.query(require('fs').readFileSync(require('path').join(__dirname, '../migrations/072_payment_notice_preparation.sql'), 'utf8'));
    }
    clientId = (await pool.query('SELECT id FROM clients WHERE is_active = true LIMIT 1')).rows[0].id;
    otherTenantId = (await pool.query('INSERT INTO clients (code, name, is_active) VALUES ($1, $2, false) RETURNING id', [`C6-OTHER-${run}`, 'Other tenant (Slice 6 test)'])).rows[0].id;
    otherTenantCodeId = (await pool.query("INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, '5510', 'Other tenant roads', true) RETURNING id", [otherTenantId])).rows[0].id;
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
    await pool.query('DELETE FROM developments WHERE id = ANY($1::text[])', [created.developments]);
    await pool.query('DELETE FROM cost_codes WHERE client_id = $1', [otherTenantId]);
    await pool.query('DELETE FROM clients WHERE id = $1', [otherTenantId]);
    await pool.end();
  });

  // ------------------------------------------------------------------ S5 / S6 / S8

  test('S5 / S8: governed variations on different codes raise EFC on their own codes only; movement by code', async () => {
    const fixture = await groundworks();
    const before = await cvr(fixture.development);
    const total = (rows) => Object.values(rows).reduce((sum, row) => sum + Math.round(row.finalForecast * 100), 0) / 100;
    assert.equal(total(before), expectedFor('S8').p01);

    // On a multi-code package the code must be selected; the package code is never assumed.
    const missing = await vaCreate(fixture.packageId, { description: 'Extra road widening', qsForecast: 12000 });
    assert.equal(missing.status, 409, JSON.stringify(missing.body));
    assert.match(missing.body.message, /ordered across 7 cost codes\. Select the cost code/);
    const otherTenant = await vaCreate(fixture.packageId, { description: 'Forged code', qsForecast: 12000, costCodeId: otherTenantCodeId });
    assert.equal(otherTenant.status, 400);

    const roads = await vaCreate(fixture.packageId, { description: 'Extra road widening', qsForecast: 12000, costCodeId: await codeId('5510') });
    assert.equal(roads.status, 201, JSON.stringify(roads.body));
    assert.equal(roads.body.item.reference, 'VA-0001');
    assert.equal(roads.body.item.costCodeId, await codeId('5510'));
    assert.equal(roads.body.item.costCode, (await pool.query("SELECT cost_code_snapshot FROM package_order_lines WHERE package_id=$1 AND cost_code_id=$2 LIMIT 1", [fixture.packageId, await codeId('5510')])).rows[0].cost_code_snapshot, 'the order line recorded code snapshot');
    const sewers = await vaCreate(fixture.packageId, { description: 'Sewer diversion', qsForecast: 8500, costCodeId: await codeId('5520') });
    assert.equal(sewers.status, 201, JSON.stringify(sewers.body));
    assert.equal(sewers.body.item.reference, 'VA-0002');

    const rows = await cvr(fixture.development);
    assert.deepEqual(efc(rows, ['5510', '5520']), expectedFor('S5').efc);
    assert.equal(rows['5510'].vaExposureUplift, 12000);
    assert.equal(rows['5520'].vaExposureUplift, 8500);
    assert.equal(rows['5110'].finalForecast, before['5110'].finalForecast, 'other codes unchanged');
    for (const row of Object.values(rows)) {
      const items = row.variationExposureItems || [];
      assert.ok(items.every((item) => !(item.exceptions || []).includes('cost_code_mapping_ambiguous')), 'governed items are not ambiguous');
    }
  });

  test('S6 / S8: a zero-budget development code needs governed onboarding; EFC 25,000 stays 25,000 after certifying 10,000 under PA', async () => {
    const fixture = await groundworks();
    const refused = await vaCreate(fixture.packageId, { description: 'Attenuation tank', qsForecast: 25000, costCodeId: await codeId('5590') });
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /5590 is not yet part of this development\. Add it to the development's CVR cost codes/);
    assert.equal((await counts(fixture.packageId)).items, 0, 'nothing saved');
    await onboardCode(fixture.development.id, '5590');

    const roads = await vaCreate(fixture.packageId, { description: 'Extra road widening', qsForecast: 12000, costCodeId: await codeId('5510') });
    const sewers = await vaCreate(fixture.packageId, { description: 'Sewer diversion', qsForecast: 8500, costCodeId: await codeId('5520') });
    const tank = await vaCreate(fixture.packageId, { description: 'Attenuation tank', qsForecast: 25000, contractorValue: 25000, costCodeId: await codeId('5590') });
    assert.equal(tank.status, 201, JSON.stringify(tank.body));
    assert.equal(tank.body.item.reference, 'VA-0003');
    assert.equal(tank.body.item.costCode, '5590');
    assert.ok(roads.body.item && sewers.body.item);

    const p02 = await cvr(fixture.development);
    assert.deepEqual(efc(p02, ['5590']), expectedFor('S6').efc);
    const total = Object.values(p02).reduce((sum, row) => sum + Math.round(row.finalForecast * 100), 0) / 100;
    assert.equal(total, expectedFor('S8').p02);
    const p01 = Object.fromEntries(Object.entries(BUDGET_BY_CODE).map(([code, budget]) => [code, Math.max(budget, ORDER_BY_CODE[code] || 0)]));
    assert.deepEqual({ 5510: p02['5510'].finalForecast - p01[5510], 5520: p02['5520'].finalForecast - p01[5520], 5590: p02['5590'].finalForecast - p01[5590] }, expectedFor('S8').movement);

    // Certify 10,000 on VA-0003 under exceptional Payment Authority.
    const cert = await draftCertificate(fixture.packageId);
    const assessed = await request(app).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/variation-assessments`).send({ variationAccountItemId: tank.body.item.id, currentAssessment: 10000, basis: 'Tank base complete' });
    assert.ok([200, 201].includes(assessed.status), JSON.stringify(assessed.body));
    await submitCertificate(fixture.packageId, cert.id);
    const assessment = (await pool.query("SELECT id FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND certificate_id=$2 AND status<>'withdrawn'", [clientId, cert.id])).rows[0];
    await approveWithAuthority(fixture.packageId, cert.id, [{ assessmentId: assessment.id, newCommercialAuthority: 10000, exceptionalAuthorityDecision: 'approve', exceptionalAuthorityReason: 'Verified tank base; instruction outstanding', basis: 'Current', supportUsages: [] }]);
    const projection = await require('../services/variationAccountAuthorityRepository').getProjection(clientId, tank.body.item.id, auth());
    assert.equal(projection.effectivePaymentAuthority, 10000);
    const after = await cvr(fixture.development);
    assert.deepEqual(efc(after, ['5590']), expectedFor('S6').efcAfterCertifying10000);
    assert.equal(after['5590'].certified, 10000);

    // The locked certificate attributes the VA assessment to 5590 from item-level evidence.
    const locked = await currentCert(fixture.packageId, cert.id);
    const frozen = (await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1', [cert.id])).rows[0].payload.valuationSnapshot;
    assert.equal(frozen.attributionSourceEvidence.version, 'certificate_attribution_sources_v2');
    assert.deepEqual(frozen.attributionSourceEvidence.itemSources.map((item) => [item.source, item.costCode, item.pence]), [['variationAccountItem', '5590', 1000000]]);
    const verifiedS6 = schedules.verifyFrozenCertificateSchedule(certificateRowToDocument((await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1', [cert.id])).rows[0], []), { clientId });
    assert.equal(verifiedS6.ok, true, verifiedS6.reason);
    assert.equal(locked.status, 'locked');
  });

  // ------------------------------------------------------------------ S7

  test('S7: partial then full formalisation on the governed line moves commitment by code with exposure to zero', async () => {
    const fixture = await groundworks();
    const roads = (await vaCreate(fixture.packageId, { description: 'Extra road widening', qsForecast: 12000, costCodeId: await codeId('5510') })).body.item;
    const vo1 = await issuedVo(fixture, [{ code: '5510', value: 7000 }]);
    const partial = await allocateVo(roads.id, vo1.lines[0].id, 7000);
    assert.equal(partial.status, 201, JSON.stringify(partial.body));
    let rows = await cvr(fixture.development);
    const expected = expectedFor('S7');
    assert.deepEqual({ commitment5510: rows['5510'].committed, exposure5510: rows['5510'].changeExposure, efc5510: rows['5510'].finalForecast }, expected.afterPartial);
    const vo2 = await issuedVo(fixture, [{ code: '5510', value: 5000 }]);
    assert.equal((await allocateVo(roads.id, vo2.lines[0].id, 5000)).status, 201);
    rows = await cvr(fixture.development);
    assert.deepEqual({ commitment5510: rows['5510'].committed, exposure5510: rows['5510'].changeExposure, efc5510: rows['5510'].finalForecast }, expected.afterFull);

    // A VO line on another code can never formalise this line (no cross-code authority).
    const wrong = await issuedVo(fixture, [{ code: '5520', value: 1000 }]);
    const refused = await allocateVo(roads.id, wrong.lines[0].id, 1000);
    assert.equal(refused.status, 409);
  });

  // ------------------------------------------------------------------ S11 / S26 / S28

  async function s11Save(fixture, extra = {}) {
    const cert = extra.certificateId ? null : null;
    return groupSave({
      packageId: fixture.packageId, description: 'Contractor variation 27: road and drainage diversion', contractorReference: 'CV27',
      reason: 'QS assessment of contractor variation 27',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500, description: 'Road diversion' }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000, description: 'Drainage diversion' }],
      claim: { contractorClaim: 18500, contractorReference: 'CV27 rev A' },
      allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
      ...extra, ...(cert || {}),
    });
  }

  test('S11 / S26: one contractor variation over two codes saves atomically; EFC, claim, assessment and VO commitment by code', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const requestId = randomUUID();
    const payload = async () => ({
      requestId, packageId: fixture.packageId, description: 'Contractor variation 27: road and drainage diversion', contractorReference: 'CV27', reason: 'QS assessment of contractor variation 27',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
      claim: { contractorClaim: 18500, contractorReference: 'CV27 rev A', certificateId: cert.id },
      allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
      certificateId: cert.id,
      assessments: [{ ref: 'new:roads', currentAssessment: 6500, basis: 'Road diversion complete' }, { ref: 'new:drainage', currentAssessment: 9000, basis: 'Drainage 75% complete' }],
    });
    const body = await payload();
    const saved = await request(vaApp()).post('/api/variation-account/groups/save').send(body);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.equal(saved.body.groupReference, 'CV-0001');
    assert.deepEqual(saved.body.lines.map((line) => [line.reference, line.line, line.costCode]), [['VA-0001', 1, '5510'], ['VA-0002', 2, '5530']]);
    const group = saved.body.group;
    const expected = expectedFor('S11');
    assert.equal(group.currentClaim.contractorClaim, expected.total);
    assert.deepEqual(group.currentClaim.currentAllocation.lines.map((line) => line.allocated), [6500, 12000]);
    assert.equal(group.totals.qsForecast, 18500);
    assert.equal(group.totals.claimAllocated, 18500);
    const assessments = (await pool.query(`SELECT v.cost_code_id, a.signed_current_assessment FROM package_variation_account_certificate_assessments a JOIN package_variation_account_items v ON v.id=a.variation_account_item_id WHERE a.certificate_id=$1 ORDER BY v.variation_group_line`, [cert.id])).rows;
    assert.deepEqual(assessments.map((row) => Number(row.signed_current_assessment)), [expected.assessment[5510], expected.assessment[5530]]);
    assert.equal(assessments.reduce((sum, row) => sum + Number(row.signed_current_assessment), 0), 15500);
    // Contractor position per line is the allocated claim; the QS forecast is untouched.
    const lineItems = await Promise.all(saved.body.lines.map((line) => getItem(line.variationAccountItemId)));
    assert.deepEqual(lineItems.map((item) => [item.contractorValue, item.qsForecast, item.variationGroupId, item.groupLine]), [[6500, 6500, group.id, 1], [12000, 12000, group.id, 2]]);

    // Replay: the identical request returns the original result once; nothing is duplicated.
    const before = await counts(fixture.packageId);
    const replay = await request(vaApp()).post('/api/variation-account/groups/save').send(body);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.groupId, saved.body.groupId);
    assert.deepEqual(replay.body.lines, saved.body.lines);
    assert.deepEqual(await counts(fixture.packageId), before);
    const conflicting = await request(vaApp()).post('/api/variation-account/groups/save').send({ ...body, description: 'Changed under the same request' });
    assert.equal(conflicting.status, 409);
    assert.equal(conflicting.body.code, 'request-conflict');

    // EFC by code: 450,000 + 6,500 and 150,000 + 12,000; the group total adds nothing.
    let rows = await cvr(fixture.development);
    assert.deepEqual(efc(rows, ['5510', '5530']), expected.efc);

    // A two-line VO formalises each line on its own code: commitment 456,500 / 162,000, exposure 0.
    const vo = await issuedVo(fixture, [{ code: '5510', value: 6500 }, { code: '5530', value: 12000 }]);
    assert.equal((await allocateVo(saved.body.lines[0].variationAccountItemId, vo.lines[0].id, 6500)).status, 201);
    assert.equal((await allocateVo(saved.body.lines[1].variationAccountItemId, vo.lines[1].id, 12000)).status, 201);
    const crossed = await allocateVo(saved.body.lines[0].variationAccountItemId, vo.lines[1].id, 1);
    assert.equal(crossed.status, 409, 'a 5530 VO line cannot formalise the 5510 line');
    rows = await cvr(fixture.development);
    assert.deepEqual({ 5510: rows['5510'].committed, 5530: rows['5530'].committed }, expected.commitmentAfterVo);
    assert.deepEqual({ 5510: rows['5510'].changeExposure, 5530: rows['5530'].changeExposure }, { 5510: 0, 5530: 0 });
    assert.deepEqual(efc(rows, ['5510', '5530']), expected.efc);
  });

  test('S26: any failure rolls the whole group save back; stale and concurrent saves are refused', async () => {
    const fixture = await groundworks();
    const empty = await counts(fixture.packageId);
    // Second line on a code outside the development: nothing at all is saved.
    const onboarding = await groupSave({
      packageId: fixture.packageId, description: 'CV with an un-onboarded code', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'tank', costCodeId: await codeId('5590'), qsForecast: 1000 }],
      claim: { contractorClaim: 7500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:tank', value: 1000 }] },
    });
    assert.equal(onboarding.status, 409);
    assert.equal(onboarding.body.code, 'cost-code-onboarding-required');
    assert.deepEqual(await counts(fixture.packageId), empty, 'no partial group, line, claim, allocation, receipt or consumed reference');

    // Unreconciled allocation.
    const unbalanced = await groupSave({
      packageId: fixture.packageId, description: 'CV27', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
      claim: { contractorClaim: 18500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 11999.99 }] },
    });
    assert.equal(unbalanced.status, 400);
    assert.equal(unbalanced.body.code, 'allocation-unreconciled');
    assert.match(unbalanced.body.message, /difference 0\.01/);
    assert.deepEqual(await counts(fixture.packageId), empty);

    // Failure in the final assessment step (exceeds the line's assessed forecast).
    const cert = await draftCertificate(fixture.packageId);
    const ceiling = await groupSave({
      packageId: fixture.packageId, description: 'CV27', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
      claim: { contractorClaim: 18500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
      certificateId: cert.id, assessments: [{ ref: 'new:roads', currentAssessment: 6500, basis: 'Complete' }, { ref: 'new:drainage', currentAssessment: 12500, basis: 'Over' }],
    });
    assert.equal(ceiling.status, 409, JSON.stringify(ceiling.body));
    assert.match(ceiling.body.message, /exceeds the current assessed QS Forecast/);
    assert.deepEqual(await counts(fixture.packageId), empty, 'the first line assessment rolled back too');

    // A database-level guarantee independent of the service: an unbalanced allocation set
    // can never commit (deferred constraint), and evidence is append-only.
    const ok = await groupSave({
      packageId: fixture.packageId, description: 'CV27', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
      claim: { contractorClaim: 18500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
    });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    await assert.rejects(withTransaction(async (db) => {
      const set = (await db.query(`INSERT INTO package_variation_group_claim_allocation_sets(client_id,claim_id,revision,basis,request_id,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
        VALUES($1,$2,9,'qs_allocation',$3,$4,$5,'test-user','Direct writer') RETURNING id`, [clientId, ok.body.claimId, randomUUID(), auth().userId, auth().membershipId])).rows[0];
      await db.query('INSERT INTO package_variation_group_claim_allocations(client_id,allocation_set_id,variation_account_item_id,allocated_value) VALUES($1,$2,$3,100)', [clientId, set.id, ok.body.lines[0].variationAccountItemId]);
    }), /does not reconcile to its claim/);
    await assert.rejects(pool.query('UPDATE package_variation_group_claims SET contractor_claim=1 WHERE id=$1', [ok.body.claimId]), /append-only/);
    await assert.rejects(pool.query('UPDATE package_variation_account_items SET cost_code_id=$2 WHERE id=$1', [ok.body.lines[0].variationAccountItemId, await codeId('5520')]), /allocation identity is immutable/);
    await assert.rejects(pool.query('UPDATE package_variation_account_items SET variation_group_id=NULL, variation_group_line=NULL WHERE id=$1', [ok.body.lines[0].variationAccountItemId]), /allocation identity is immutable/);
    await assert.rejects(pool.query('DELETE FROM package_variation_groups WHERE id=$1', [ok.body.groupId]), /permanent/);

    // Stale amendment, then two concurrent amendments from the same version: exactly one wins.
    const stale = await groupSave({ packageId: fixture.packageId, groupId: ok.body.groupId, expectedVersion: 0, description: 'Stale' });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'stale-group');
    const version = ok.body.groupVersion;
    const [a, b] = await Promise.all([
      groupSave({ packageId: fixture.packageId, groupId: ok.body.groupId, expectedVersion: version, claim: { contractorClaim: 19000 } }),
      groupSave({ packageId: fixture.packageId, groupId: ok.body.groupId, expectedVersion: version, claim: { contractorClaim: 19500 } }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const claims = (await pool.query('SELECT contractor_claim FROM package_variation_group_claims WHERE variation_group_id=$1 ORDER BY claim_sequence', [ok.body.groupId])).rows.map((row) => Number(row.contractor_claim));
    assert.equal(claims.length, 2, 'only one concurrent claim recorded');
  });

  test('S28: a claim-only save records the claim without manufacturing an assessment; zero and rejection semantics are kept', async () => {
    const fixture = await groundworks();
    const saved = await groupSave({
      packageId: fixture.packageId, description: 'Contractor variation 31', contractorReference: 'CV31', reason: 'Forecast pending review',
      lines: [{ key: 'roads', costCodeId: await codeId('5510') }, { key: 'drainage', costCodeId: await codeId('5530') }],
      claim: { contractorClaim: 18500 },
    });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const state = await counts(fixture.packageId);
    assert.equal(state.claims, 1);
    assert.equal(state.allocations, 0, 'the claim is not allocated until the QS allocates it');
    assert.equal(state.assessments, 0, 'no assessment is manufactured');
    const group = saved.body.group;
    assert.deepEqual(group.lines.map((line) => [line.forecastStatus, line.qsForecast, line.contractorValue]), [['pending', null, null], ['pending', null, null]]);
    assert.equal(group.totals.qsForecast, null, 'unknown forecast is not shown as zero');
    assert.equal(group.currentClaim.currentAllocation, null);
    // No pro-rata proposal on unknown forecasts: allocate manually instead.
    const proposal = await request(vaApp()).post('/api/variation-account/groups/pro-rata-proposal').send({ packageId: fixture.packageId, groupId: group.id, contractorClaim: 18500 });
    assert.equal(proposal.body.proposal.available, false);
    const manual = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      allocation: { claimId: group.currentClaim.id, basis: 'qs_allocation', reason: 'Per contractor breakdown sheet', lines: [{ ref: group.lines[0].id, value: 6500 }, { ref: group.lines[1].id, value: 12000 }] } });
    assert.equal(manual.status, 200, JSON.stringify(manual.body));
    assert.equal((await counts(fixture.packageId)).assessments, 0);
    // A zero assessment requires an explicit rejection/no-draw decision (existing semantics).
    const cert = await draftCertificate(fixture.packageId);
    const blankZero = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: manual.body.groupVersion, certificateId: cert.id, assessments: [{ ref: group.lines[0].id, currentAssessment: 0, basis: 'Nothing due' }] });
    assert.equal(blankZero.status, 400);
    const rejected = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: manual.body.groupVersion, certificateId: cert.id, assessments: [{ ref: group.lines[0].id, currentAssessment: 0, decision: 'rejected', basis: 'Not instructed' }] });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  });

  // ------------------------------------------------------------------ S27

  test('S27: pro-rata proposal 3,333.34 / 3,333.33 / 3,333.33 needs deliberate acceptance; frozen provenance survives a forecast change', async () => {
    const fixture = await groundworks();
    const lines = [{ key: 'a', costCodeId: await codeId('5510'), qsForecast: 1 }, { key: 'b', costCodeId: await codeId('5520'), qsForecast: 1 }, { key: 'c', costCodeId: await codeId('5530'), qsForecast: 1 }];
    const shown = await request(vaApp()).post('/api/variation-account/groups/pro-rata-proposal').send({ packageId: fixture.packageId, contractorClaim: 10000, newLines: lines });
    assert.equal(shown.status, 200, JSON.stringify(shown.body));
    const proposal = shown.body.proposal;
    assert.deepEqual(proposal.allocations.map((entry) => [entry.ref, entry.allocated]), [['new:a', 3333.34], ['new:b', 3333.33], ['new:c', 3333.33]]);
    // An "accepted" proposal that differs from the proposal is refused.
    const altered = await groupSave({ packageId: fixture.packageId, description: 'Three-code variation', reason: 'QS forecasts', lines, claim: { contractorClaim: 10000 },
      allocation: { basis: 'pro_rata_accepted', proposalFingerprint: proposal.fingerprint, lines: [{ ref: 'new:a', value: 3333.33 }, { ref: 'new:b', value: 3333.34 }, { ref: 'new:c', value: 3333.33 }] } });
    assert.equal(altered.status, 400);
    const accepted = await groupSave({ packageId: fixture.packageId, description: 'Three-code variation', reason: 'QS forecasts', lines, claim: { contractorClaim: 10000 },
      allocation: { basis: 'pro_rata_accepted', proposalFingerprint: proposal.fingerprint, lines: proposal.allocations.map((entry) => ({ ref: entry.ref, value: entry.allocated })) } });
    assert.equal(accepted.status, 201, JSON.stringify(accepted.body));
    const set = accepted.body.group.currentClaim.currentAllocation;
    assert.equal(set.basis, 'pro_rata_accepted');
    assert.deepEqual(set.lines.map((line) => line.allocated), [3333.34, 3333.33, 3333.33]);
    assert.equal(set.provenance.method, 'largest_remainder_pence_v1');
    assert.deepEqual(set.provenance.weights.map((weight) => [weight.line, weight.forecastPence, weight.proposedPence]), [[1, 100, 333334], [2, 100, 333333], [3, 100, 333333]]);

    // A later forecast change never alters the accepted allocation or its provenance.
    const lineB = accepted.body.lines[1].variationAccountItemId;
    const item = await getItem(lineB);
    const changed = await request(vaApp()).patch(`/api/variation-account/${lineB}/forecast`).send({ qsForecast: 2, reason: 'Revised', version: item.version });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    const after = (await groupList(fixture.packageId)).groups[0].currentClaim.currentAllocation;
    assert.deepEqual(after, set);
    // A proposal fingerprint taken before the change is now stale.
    const stale = await groupSave({ packageId: fixture.packageId, groupId: accepted.body.groupId, expectedVersion: accepted.body.groupVersion,
      allocation: { claimId: accepted.body.claimId, basis: 'pro_rata_accepted', proposalFingerprint: proposal.fingerprint, lines: [{ ref: accepted.body.lines[0].variationAccountItemId, value: 2500 }, { ref: lineB, value: 5000 }, { ref: accepted.body.lines[2].variationAccountItemId, value: 2500 }] } });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'pro-rata-stale');
    // An amended proposal is recorded with its reason as a new revision.
    const fresh = (await request(vaApp()).post('/api/variation-account/groups/pro-rata-proposal').send({ packageId: fixture.packageId, groupId: accepted.body.groupId, contractorClaim: 10000 })).body.proposal;
    assert.deepEqual(fresh.allocations.map((entry) => entry.allocated), [2500, 5000, 2500]);
    const amended = await groupSave({ packageId: fixture.packageId, groupId: accepted.body.groupId, expectedVersion: accepted.body.groupVersion,
      allocation: { claimId: accepted.body.claimId, basis: 'pro_rata_amended', reason: 'Sewer share agreed lower', proposalFingerprint: fresh.fingerprint, lines: [{ ref: fresh.allocations[0].ref, value: 3000 }, { ref: fresh.allocations[1].ref, value: 4500 }, { ref: fresh.allocations[2].ref, value: 2500 }] } });
    assert.equal(amended.status, 200, JSON.stringify(amended.body));
    const history = (await groupList(fixture.packageId)).groups[0].currentClaim.allocationSets;
    assert.deepEqual(history.map((entry) => [entry.revision, entry.basis]), [[1, 'pro_rata_accepted'], [2, 'pro_rata_amended']]);
    assert.deepEqual(history[0], set, 'the first accepted allocation is preserved unchanged');

    // Zero or signed forecast bases: no proposal, manual route.
    const zero = await groupSave({ packageId: fixture.packageId, description: 'Zero-basis variation', reason: 'QS forecasts', lines: [{ key: 'x', costCodeId: await codeId('5110'), qsForecast: 0 }, { key: 'y', costCodeId: await codeId('5120'), qsForecast: -500 }],
      claim: { contractorClaim: 1000 }, allocation: { basis: 'pro_rata_accepted', proposalFingerprint: 'x', lines: [{ ref: 'new:x', value: 1000 }] } });
    assert.equal(zero.status, 409);
    assert.equal(zero.body.code, 'pro-rata-unavailable');
  });

  // ------------------------------------------------------------------ S29

  test('S29: mixed authority in one group — VA-0031 by VO, VA-0032 by exceptional PA 9,000 then credit −2,000 → effective PA 7,000', async () => {
    const fixture = await groundworks();
    // Consume VA-0001..VA-0030 so the lines take the brief's references (production sequence).
    await pool.query('INSERT INTO package_variation_account_sequences(client_id,package_id,next_number) VALUES($1,$2,31)', [clientId, fixture.packageId]);
    await pool.query('INSERT INTO package_variation_group_sequences(client_id,package_id,next_number) VALUES($1,$2,27)', [clientId, fixture.packageId]);
    const saved = await groupSave({
      packageId: fixture.packageId, description: 'Contractor variation 27', contractorReference: 'CV27', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
      claim: { contractorClaim: 18500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
    });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.equal(saved.body.groupReference, 'CV-0027');
    const [va31, va32] = saved.body.lines;
    assert.deepEqual([va31.reference, va32.reference], ['VA-0031', 'VA-0032']);

    // VA-0031 formalised by VO (Additional authority on its own code).
    const vo = await issuedVo(fixture, [{ code: '5510', value: 6500 }]);
    assert.equal((await allocateVo(va31.variationAccountItemId, vo.lines[0].id, 6500)).status, 201);

    // Certificate 1: VA-0032 assessed 9,000 inside the group, locked under exceptional PA.
    const c1 = await draftCertificate(fixture.packageId);
    const g1 = (await groupList(fixture.packageId)).groups[0];
    const a1 = await groupSave({ packageId: fixture.packageId, groupId: g1.id, expectedVersion: g1.version, certificateId: c1.id, assessments: [{ ref: va32.variationAccountItemId, currentAssessment: 9000, basis: 'Drainage 75% complete' }] });
    assert.equal(a1.status, 200, JSON.stringify(a1.body));
    await submitCertificate(fixture.packageId, c1.id);
    await approveWithAuthority(fixture.packageId, c1.id, [{ assessmentId: a1.body.assessments[0].assessmentId, newCommercialAuthority: 9000, exceptionalAuthorityDecision: 'approve', exceptionalAuthorityReason: 'Verified drainage works; instruction outstanding', basis: 'Current', supportUsages: [] }]);

    // Certificate 2: credit −2,000 on VA-0032 retires PA −2,000 at approval.
    const c2 = await draftCertificate(fixture.packageId);
    const g2 = (await groupList(fixture.packageId)).groups[0];
    const a2 = await groupSave({ packageId: fixture.packageId, groupId: g2.id, expectedVersion: g2.version, certificateId: c2.id, assessments: [{ ref: va32.variationAccountItemId, currentAssessment: -2000, basis: 'Over-assessed drainage' }] });
    assert.equal(a2.status, 200, JSON.stringify(a2.body));
    await submitCertificate(fixture.packageId, c2.id);
    await approveWithAuthority(fixture.packageId, c2.id, [{ assessmentId: a2.body.assessments[0].assessmentId, newCommercialAuthority: 0, basis: 'Credit', supportUsages: [] }]);

    const authority = require('../services/variationAccountAuthorityRepository');
    const p32 = await authority.getProjection(clientId, va32.variationAccountItemId, auth());
    const p31 = await authority.getProjection(clientId, va31.variationAccountItemId, auth());
    assert.equal(p32.effectivePaymentAuthority, 7000);
    assert.equal(p31.effectivePaymentAuthority, 0);
    assert.equal(p31.effectiveVoAuthority, 6500);
    const retirements = (await pool.query("SELECT variation_account_item_id, signed_allocated_amount FROM package_variation_account_authority_allocations WHERE client_id=$1 AND package_id=$2 AND allocation_kind='credit_retirement'", [clientId, fixture.packageId])).rows;
    assert.deepEqual(retirements.map((row) => [row.variation_account_item_id, Number(row.signed_allocated_amount)]), [[va32.variationAccountItemId, -2000]], 'retirement affects only VA-0032');
    const group = (await groupList(fixture.packageId)).groups[0];
    assert.equal(group.totals.qsForecast, 18500);
    assert.equal(group.totals.cumulativeCertified, 7000);
    assert.equal(group.lines.reduce((sum, line) => sum + (line.cumulativeLockedCertification || 0), 0), group.totals.cumulativeCertified, 'the group total reconciles to its lines');
    // Both certificates attribute VA-0032 to 5530 from item evidence and verify.
    for (const cert of [c1, c2]) {
      const row = (await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1', [cert.id])).rows[0].payload.valuationSnapshot;
      assert.deepEqual(row.attributionSourceEvidence.itemSources.map((item) => item.costCode), ['5530']);
    }
  });

  // ------------------------------------------------------------------ boundaries, parity, attribution

  test('Boundaries: legacy packages keep single-code flows; cross-tenant, cross-package and API-bypass requests are refused', async () => {
    const legacy = await legacyPackage();
    const parity = await vaCreate(legacy.packageId, { description: 'Fence extension', qsForecast: 1500 });
    assert.equal(parity.status, 201, JSON.stringify(parity.body));
    assert.equal(parity.body.item.costCode, (await pool.query('SELECT cost_code FROM packages WHERE id=$1', [legacy.packageId])).rows[0].cost_code);
    assert.equal(parity.body.item.costCodeId, null, 'legacy item unchanged');
    const selection = await vaCreate(legacy.packageId, { description: 'Fence extension', qsForecast: 1500, costCodeId: await codeId('5510') });
    assert.equal(selection.status, 400);
    const grouping = await groupSave({ packageId: legacy.packageId, description: 'Legacy group', lines: [{ key: 'a', costCodeId: await codeId('5510') }] });
    assert.equal(grouping.status, 409);
    assert.equal(grouping.body.code, 'grouping-not-applicable');
    assert.equal((await groupList(legacy.packageId)).groupingAvailable, false);

    const fixture = await groundworks();
    const ok = await groupSave({ packageId: fixture.packageId, description: 'CV', reason: 'QS', lines: [{ key: 'a', costCodeId: await codeId('5510'), qsForecast: 100 }] });
    assert.equal(ok.status, 201);
    // Group of package A addressed through package B; item of A grouped into a group of B.
    const other = await groundworks();
    const crossPackage = await groupSave({ packageId: other.packageId, groupId: ok.body.groupId, expectedVersion: ok.body.groupVersion, description: 'Hijack' });
    assert.equal(crossPackage.status, 404);
    const foreignItem = await groupSave({ packageId: other.packageId, description: 'Steal line', sourceItemId: ok.body.lines[0].variationAccountItemId, sourceItemVersion: 1 });
    assert.equal(foreignItem.status, 409);
    const foreignRef = await groupSave({ packageId: other.packageId, description: 'Foreign allocation', reason: 'QS', lines: [{ key: 'b', costCodeId: await codeId('5520'), qsForecast: 1 }], claim: { contractorClaim: 100 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: ok.body.lines[0].variationAccountItemId, value: 100 }] } });
    assert.equal(foreignRef.status, 400);
    const foreignCode = await groupSave({ packageId: fixture.packageId, description: 'Foreign code', reason: 'QS', lines: [{ key: 'z', costCodeId: otherTenantCodeId }] });
    assert.equal(foreignCode.status, 400);
    const noCode = await groupSave({ packageId: fixture.packageId, description: 'No code', reason: 'QS', lines: [{ key: 'z' }] });
    assert.equal(noCode.status, 400);
    assert.equal(noCode.body.code, 'cost-code-required');
    const duplicate = await groupSave({ packageId: fixture.packageId, groupId: ok.body.groupId, expectedVersion: ok.body.groupVersion, lines: [{ key: 'dup', costCodeId: await codeId('5510') }] });
    assert.equal(duplicate.status, 400);
    assert.equal(duplicate.body.code, 'duplicate-line-code');
    const noRequest = await request(vaApp()).post('/api/variation-account/groups/save').send({ packageId: fixture.packageId, description: 'No request id', lines: [{ key: 'a', costCodeId: await codeId('5520') }] });
    assert.equal(noRequest.status, 400);
    // Direct writes bypassing the API cannot attach another tenant's code or another package's group.
    await assert.rejects(pool.query('UPDATE package_variation_account_items SET cost_code_id=$2 WHERE id=$1', [parity.body.item.id, otherTenantCodeId]), /same tenant/);
    await assert.rejects(pool.query('UPDATE package_variation_account_items SET variation_group_id=$2, variation_group_line=5, cost_code_id=$3 WHERE id=$1', [parity.body.item.id, ok.body.groupId, await codeId('5545').catch(() => null) || await codeId('5510')]), /same tenant and package/);
  });

  test('"Add cost code": an existing variation becomes line 1 unchanged; its recorded code is never re-attributed', async () => {
    const fixture = await groundworks();
    const original = (await vaCreate(fixture.packageId, { description: 'Road widening', qsForecast: 6500, costCodeId: await codeId('5510') })).body.item;
    const wrongCode = await groupSave({ packageId: fixture.packageId, description: 'CV27', reason: 'QS', sourceItemId: original.id, sourceItemVersion: original.version, sourceCostCodeId: await codeId('5520'), lines: [{ key: 'd', costCodeId: await codeId('5530'), qsForecast: 12000 }] });
    assert.equal(wrongCode.status, 409);
    assert.equal(wrongCode.body.code, 'source-code-mismatch');
    const stale = await groupSave({ packageId: fixture.packageId, description: 'CV27', reason: 'QS', sourceItemId: original.id, sourceItemVersion: original.version + 5, lines: [{ key: 'd', costCodeId: await codeId('5530'), qsForecast: 12000 }] });
    assert.equal(stale.status, 409);
    const saved = await groupSave({ packageId: fixture.packageId, description: 'CV27', contractorReference: 'CV27', reason: 'QS', sourceItemId: original.id, sourceItemVersion: original.version, lines: [{ key: 'd', costCodeId: await codeId('5530'), qsForecast: 12000 }] });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.deepEqual(saved.body.lines.map((line) => [line.variationAccountItemId, line.reference, line.line]), [[original.id, 'VA-0001', 1], [saved.body.lines[1].variationAccountItemId, 'VA-0002', 2]]);
    const after = await getItem(original.id);
    assert.equal(after.reference, original.reference);
    assert.equal(after.costCode, original.costCode);
    assert.equal(after.qsForecast, 6500);
    assert.equal(after.forecastHistory.length, 1, 'history kept, nothing rewritten');
  });

  test('Payment-discovered and certificate-workflow variations take a governed code inside the certificate; the Slice 5 blocker remains for ungoverned items', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const pdPath = `/api/packages/${fixture.packageId}/certificates/${cert.id}/payment-discovered`;
    const noCode = await request(app).post(pdPath).send({ description: 'Unrecorded kerb repair', signedAmount: 800, basis: 'Found at valuation' });
    assert.equal(noCode.status, 409);
    assert.match(noCode.body.message, /Select the cost code/);
    const pd = await request(app).post(pdPath).send({ description: 'Unrecorded kerb repair', signedAmount: 800, basis: 'Found at valuation', costCodeId: await codeId('5571') });
    assert.equal(pd.status, 201, JSON.stringify(pd.body));
    assert.equal(pd.body.costCodeId, await codeId('5571'));
    await assert.rejects(pool.query('UPDATE package_payment_discovered_items SET cost_code_id=$2 WHERE id=$1', [pd.body.id, await codeId('5510')]), /immutable/);

    // A grouped VA assessment on the same certificate (5510 / 5530) plus the PD item (5571).
    const saved = await groupSave({ packageId: fixture.packageId, description: 'CV27', reason: 'QS', certificateId: cert.id,
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
      assessments: [{ ref: 'new:roads', currentAssessment: 6500, basis: 'Complete' }, { ref: 'new:drainage', currentAssessment: 9000, basis: '75%' }] });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    await submitCertificate(fixture.packageId, cert.id);
    const lockedCert = await lockCertificate(fixture.packageId, cert.id);
    const snapshot = (await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1', [cert.id])).rows[0].payload.valuationSnapshot;
    const gross = Object.fromEntries(snapshot.costCodeAttribution.gross.lines.map((line) => [line.costCodeKey, line.currentPence / 100]));
    assert.deepEqual(gross, { 5510: 6500, 5530: 9000, 5571: 800 });
    assert.equal(snapshot.costCodeAttribution.gross.reconciled, true);
    // Item-level evidence is frozen and corroborates each fact; tampering is refused.
    assert.equal(lockedCert.status, 'locked');
    const document = certificateRowToDocument((await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1', [cert.id])).rows[0], []);
    assert.deepEqual(document.valuationSnapshot.attributionSourceEvidence.itemSources.map((item) => [item.source, item.costCode, item.pence]).sort(),
      [['paymentDiscoveredItem', '5571', 80000], ['variationAccountItem', '5510', 650000], ['variationAccountItem', '5530', 900000]]);
    const verified = schedules.verifyFrozenCertificateSchedule(document, { clientId });
    assert.equal(verified.ok, true, verified.reason);
    const tamper = (mutate) => {
      const copy = JSON.parse(JSON.stringify(document));
      mutate(copy.valuationSnapshot.attributionSourceEvidence.itemSources.find((item) => item.source === 'variationAccountItem' && item.pence === 900000), copy);
      return schedules.verifyFrozenCertificateSchedule(copy, { clientId });
    };
    const recoded = tamper((item) => { item.costCode = '5510'; item.costCodeKey = '5510'; });
    assert.equal(recoded.ok, false);
    assert.match(recoded.reason, /contradicts its frozen governed cost code/);
    const revalued = tamper((item) => { item.pence = 899999; });
    assert.equal(revalued.ok, false);
    assert.match(revalued.reason, /contradicts its frozen item amount/);
    const dropped = tamper((_item, copy) => { copy.valuationSnapshot.attributionSourceEvidence.itemSources.push({ source: 'variationAccountItem', id: 'forged', costCode: '5510', costCodeKey: '5510', pence: 1 }); });
    assert.equal(dropped.ok, false);
    assert.match(dropped.reason, /has no corresponding cost-code fact/);
    const rows = await cvr(fixture.development);
    assert.deepEqual({ 5510: rows['5510'].certified, 5530: rows['5530'].certified, 5571: rows['5571'].certified }, { 5510: 6500, 5530: 9000, 5571: 800 });

    // An ungoverned VA item on this multi-code package (legacy-shaped data) stays blocked with an actionable message.
    const facts = schedules.certificateAttributionFacts({
      commercialLines: [{ id: 'variation-assessment:x', lineType: 'valueInclusion', amountThisCertificate: 100 }],
      variationAssessments: [{ id: 'x', variationAccountItemId: 'item-x', variationReference: 'VA-0099', currentAssessment: 100 }],
      packageCodes: new Map([['5510', { costCodeId: 'a', costCodeKey: '5510' }], ['5520', { costCodeId: 'b', costCodeKey: '5520' }]]),
    });
    assert.equal(facts[0].unestablished, true);
    assert.match(facts[0].reason, /no governed cost code on this multi-code package\. Record it on its cost code/);
  });

  // ------------------------------------------------------------------ Codex P1: cross-code CE linkage
  // A contract-value Commercial Event raised and submitted through the API on an explicit code.
  async function commercialEvent(fixture, { code = null, value = 8000, submit = true, orderKey = fixture.orderKey } = {}) {
    const res = await request(app).post('/api/commercial-events').send({
      developmentId: fixture.development.id, packageId: orderKey, eventType: 'variation', category: 'design', responsibility: 'employer',
      description: `Instructed change${code ? ` on ${code}` : ''}`, value, financialTreatment: 'contractAmendment', ...(code ? { selectCostCode: code } : {}),
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    if (!submit) return res.body;
    const submitted = await request(app).post(`/api/commercial-events/${res.body.id}/submit`).send({});
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    return submitted.body;
  }
  const changeIdentity = (item, sourceCommercialEventId) => request(vaApp()).patch(`/api/variation-account/${item.id}/change-identity`).send({ version: item.version, sourceCommercialEventId, reason: 'QS links the change identity' });
  const auditRows = async (packageId) => Number((await pool.query(`SELECT
      (SELECT COUNT(*) FROM package_variation_account_forecast_history h JOIN package_variation_account_items v ON v.id=h.variation_account_item_id WHERE v.client_id=$1 AND v.package_id=$2)
    + (SELECT COUNT(*) FROM package_variation_account_lifecycle_audit l JOIN package_variation_account_items v ON v.id=l.variation_account_item_id WHERE v.client_id=$1 AND v.package_id=$2)
    + (SELECT COUNT(*) FROM package_variation_account_change_identity_audit c JOIN package_variation_account_items v ON v.id=c.variation_account_item_id WHERE v.client_id=$1 AND v.package_id=$2) n`, [clientId, packageId])).rows[0].n);

  test('Codex P1 reproduction: a VA on 5510 (£2,000) linked to a submitted £8,000 CE on 5520 is refused; the CE stays £8,000 on 5520', async () => {
    const fixture = await groundworks();
    const before = efc(await cvr(fixture.development), ['5510', '5520']);
    const ce = await commercialEvent(fixture, { code: label('5520') });
    const withCe = efc(await cvr(fixture.development), ['5510', '5520']);
    assert.deepEqual(withCe, { 5510: before[5510], 5520: before[5520] + 8000 }, 'the submitted CE is £8,000 expected exposure on 5520');
    const countsBefore = await counts(fixture.packageId);
    const auditBefore = await auditRows(fixture.packageId);

    const res = await vaCreate(fixture.packageId, { description: 'Road widening', qsForecast: 2000, costCodeId: await codeId('5510'), sourceCommercialEventId: ce.id });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, 'linked-cost-code-conflict');
    assert.match(res.body.message, /attributed to cost code 5520, but this variation is on 5510\. Linking them would move the event's expected exposure from 5520 to 5510/);
    assert.match(res.body.message, /nothing has been saved/);
    assert.deepEqual(await counts(fixture.packageId), countsBefore, 'no partial VA, reference or sequence');
    assert.equal(await auditRows(fixture.packageId), auditBefore, 'no audit rows');
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), withCe, 'no transfer: 5520 keeps £8,000, 5510 unchanged');

    // The same VA unlinked is valid and stands on its own code alongside the CE.
    const unlinked = await vaCreate(fixture.packageId, { description: 'Road widening', qsForecast: 2000, costCodeId: await codeId('5510') });
    assert.equal(unlinked.status, 201, JSON.stringify(unlinked.body));
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), { 5510: before[5510] + 2000, 5520: before[5520] + 8000 });
    // Linkage amendment (change identity) is refused in the same way and leaves the item untouched.
    const amend = await changeIdentity(unlinked.body.item, ce.id);
    assert.equal(amend.status, 409, JSON.stringify(amend.body));
    assert.equal(amend.body.code, 'linked-cost-code-conflict');
    assert.match(amend.body.message, /but VA-0001 is on 5510/);
    const after = await getItem(unlinked.body.item.id);
    assert.equal(after.sourceCommercialEventId, null);
    assert.equal(after.version, unlinked.body.item.version);
  });

  test('Codex P1: same-code linkage (label and canonical variants) stays valid with the established deoverlap envelope', async () => {
    const fixture = await groundworks();
    const before = efc(await cvr(fixture.development), ['5510', '5520']);
    const ce = await commercialEvent(fixture, { code: label('5510') }); // label-form selection, canonical 5510
    const linked = await vaCreate(fixture.packageId, { description: 'Road widening', qsForecast: 2000, costCodeId: await codeId('5510'), sourceCommercialEventId: ce.id });
    assert.equal(linked.status, 201, JSON.stringify(linked.body));
    assert.equal(linked.body.item.costCode, '5510');
    // CE £8,000 and linked VA £2,000 on 5510 are one change: max(8,000, 2,000) = £8,000 once.
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), { 5510: before[5510] + 8000, 5520: before[5520] });
    // Unlink, then re-link through the amendment route: compatible, so accepted.
    const unlink = await changeIdentity(linked.body.item, null);
    assert.equal(unlink.status, 200, JSON.stringify(unlink.body));
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), { 5510: before[5510] + 10000, 5520: before[5520] });
    const relink = await changeIdentity(unlink.body.item, ce.id);
    assert.equal(relink.status, 200, JSON.stringify(relink.body));
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), { 5510: before[5510] + 8000, 5520: before[5520] });
    // A linked draft event cannot be re-coded to another code underneath its variation.
    const draft = await commercialEvent(fixture, { code: '5510', value: 1500, submit: false });
    const draftLinked = await vaCreate(fixture.packageId, { description: 'Kerb change', qsForecast: 1500, costCodeId: await codeId('5510'), sourceCommercialEventId: draft.id });
    assert.equal(draftLinked.status, 201, JSON.stringify(draftLinked.body));
    const recode = await request(app).put(`/api/commercial-events/${draft.id}`).send({ version: draft.version, selectCostCode: '5520' });
    assert.equal(recode.status, 409, JSON.stringify(recode.body));
    assert.match(recode.body.message, /change identity of VA-0002 on cost code 5510\. Re-coding it to 5520 would move its expected exposure from 5510 to 5520/);
    const stored = (await pool.query('SELECT cost_code, payload FROM commercial_events WHERE id=$1', [draft.id])).rows[0];
    assert.equal(stored.payload.costCodeSelection.costCodeId, await codeId('5510'));
    const unrelated = await request(app).put(`/api/commercial-events/${draft.id}`).send({ version: draft.version, description: 'Kerb change (revised wording)' });
    assert.equal(unrelated.status, 200, JSON.stringify(unrelated.body));
  });

  test('Codex P1: grouped variations keep a linked CE on its own code; a legitimate split adds only the new line; contradictory persisted links are contained', async () => {
    const fixture = await groundworks();
    const before = efc(await cvr(fixture.development), ['5510', '5520']);
    const ce = await commercialEvent(fixture, { code: '5510' });
    const linked = (await vaCreate(fixture.packageId, { description: 'Road widening', qsForecast: 2000, costCodeId: await codeId('5510'), sourceCommercialEventId: ce.id })).body.item;
    // "Add cost code": the linked item becomes line 1 on 5510; line 2 is a governed 5520 line.
    const grouped = await groupSave({ packageId: fixture.packageId, description: 'CV31', reason: 'QS', sourceItemId: linked.id, sourceItemVersion: linked.version, lines: [{ key: 'sewer', costCodeId: await codeId('5520'), qsForecast: 3000 }] });
    assert.equal(grouped.status, 201, JSON.stringify(grouped.body));
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), { 5510: before[5510] + 8000, 5520: before[5520] + 3000 }, 'CE stays on 5510 (deoverlapped once); only the deliberate 5520 line adds to 5520');

    // Contradictory evidence persisted outside the governed routes (e.g. before this control):
    // a 5510 item retaining a 5520 event. CVR adoption is blocked; nothing is moved.
    const other = await commercialEvent(fixture, { code: '5520' });
    const stray = (await vaCreate(fixture.packageId, { description: 'Footpath', qsForecast: 2000, costCodeId: await codeId('5510') })).body.item;
    await pool.query('UPDATE package_variation_account_items SET source_commercial_event_id=$2 WHERE id=$1', [stray.id, other.id]);
    const candidate = await cvr(fixture.development, { requireReady: false });
    assert.equal(candidate.ready, false);
    const blocker = (candidate.blockers || []).find((entry) => entry.reason === 'linked_exposure_cost_code_conflict');
    assert.ok(blocker, JSON.stringify(candidate.blockers));
    assert.deepEqual([blocker.commercialEventId, blocker.variationAccountItemId, blocker.commercialEventCostCode, blocker.variationCostCode], [other.id, stray.id, '5520', '5510']);
    // Nor can the contradictory item be adopted into a group (which would freeze its canonical code).
    const adopt = await groupSave({ packageId: fixture.packageId, description: 'CV32', reason: 'QS', sourceItemId: stray.id, sourceItemVersion: stray.version, lines: [{ key: 'x', costCodeId: await codeId('5530'), qsForecast: 100 }] });
    assert.equal(adopt.status, 409, JSON.stringify(adopt.body));
    assert.equal(adopt.body.code, 'linked-cost-code-conflict');
    // Resolving the link through the governed amendment route restores CVR readiness.
    const fresh = await getItem(stray.id);
    assert.equal((await changeIdentity(fresh, null)).status, 200);
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), { 5510: before[5510] + 10000, 5520: before[5520] + 11000 });
  });

  test('Codex P1: legacy packages keep same-code linkage; tenant/package isolation and payment-discovered regularisation are checked', async () => {
    const legacy = await legacyPackage();
    const orderKey = (await pool.query('SELECT order_key FROM packages WHERE id=$1', [legacy.packageId])).rows[0].order_key;
    const legacyFixture = { development: legacy.development, orderKey };
    const sameCode = await commercialEvent(legacyFixture, {}); // package default code 5545
    const ok = await vaCreate(legacy.packageId, { description: 'Fencing change', qsForecast: 2000, sourceCommercialEventId: sameCode.id });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const otherCode = await commercialEvent(legacyFixture, { code: '5510' });
    const refused = await vaCreate(legacy.packageId, { description: 'Fencing change 2', qsForecast: 2000, sourceCommercialEventId: otherCode.id });
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'linked-cost-code-conflict');

    // Another package's event is still refused by package isolation (before any code comparison).
    const fixture = await groundworks();
    const crossPackage = await vaCreate(fixture.packageId, { description: 'Cross', qsForecast: 1, costCodeId: await codeId('5510'), sourceCommercialEventId: sameCode.id });
    assert.equal(crossPackage.status, 409);
    assert.match(crossPackage.body.message, /not valid for this tenant\/package/);

    // Payment-discovered regularisation by a Commercial Event on another code is refused.
    const cert = await draftCertificate(fixture.packageId);
    const pd = await request(app).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/payment-discovered`).send({ description: 'Kerb repair', signedAmount: 800, basis: 'Found at valuation', costCodeId: await codeId('5571') });
    assert.equal(pd.status, 201, JSON.stringify(pd.body));
    await submitCertificate(fixture.packageId, cert.id);
    await lockCertificate(fixture.packageId, cert.id);
    const { linkPaymentDiscoveredRegularisation } = require('../services/paymentDiscoveredRepository');
    const wrong = await commercialEvent(fixture, { code: '5520', value: 800 });
    const refusedLink = await linkPaymentDiscoveredRegularisation(clientId, pd.body.id, { commercialEventId: wrong.id, comment: 'Regularise' }, auth());
    assert.equal(refusedLink.ok, false);
    assert.equal(refusedLink.code, 'linked-cost-code-conflict');
    assert.match(refusedLink.message, /this payment-discovered item is on 5571/);
    const right = await commercialEvent(fixture, { code: label('5571'), value: 800 });
    const accepted = await linkPaymentDiscoveredRegularisation(clientId, pd.body.id, { commercialEventId: right.id, comment: 'Regularise' }, auth());
    assert.equal(accepted.ok, true, accepted.message);
  });


  // ------------------------------------------------------------------ Codex P2a: revised claim allocations
  const positionsOf = (group) => group.lines.map((line) => line.contractorValue);
  const allocationOf = (claim) => claim.currentAllocation?.lines.map((line) => line.allocated) ?? null;

  test('Codex P2a reproduction: 10,000 → 6,000/4,000, revised 5,000 → 5,000/0 reconciles to 5,000; history and other facts are kept', async () => {
    const fixture = await groundworks();
    const first = await groupSave({ packageId: fixture.packageId, description: 'CV40 road and sewer', contractorReference: 'CV40', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'sewer', costCodeId: await codeId('5520'), qsForecast: 4000 }],
      claim: { contractorClaim: 10000 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6000 }, { ref: 'new:sewer', value: 4000 }] } });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    let group = first.body.group;
    const [roads, sewer] = group.lines;
    assert.deepEqual(positionsOf(group), [6000, 4000]);
    const efcBefore = efc(await cvr(fixture.development), ['5510', '5520']);
    const stateBefore = await counts(fixture.packageId);

    // Codex's reproduction: revised £5,000 allocated to line 1 only. Refused, nothing saved.
    const partial = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      claim: { contractorClaim: 5000, contractorReference: 'CV40 rev B' }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: roads.id, value: 5000 }] } });
    assert.equal(partial.status, 400, JSON.stringify(partial.body));
    assert.equal(partial.body.code, 'allocation-incomplete');
    assert.match(partial.body.message, /Allocate claim 2 of CV-0001 to every line: enter a value for line 2 \(VA-0002, 5520\)\. Enter 0 for a line this claim no longer includes/);
    assert.deepEqual(await counts(fixture.packageId), stateBefore, 'no claim, allocation, position or receipt recorded');

    // Deliberate complete instruction with an explicit zero.
    const revised = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      claim: { contractorClaim: 5000, contractorReference: 'CV40 rev B' }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: roads.id, value: 5000 }, { ref: sewer.id, value: 0 }] } });
    assert.equal(revised.status, 200, JSON.stringify(revised.body));
    group = revised.body.group;
    assert.equal(group.currentClaim.contractorClaim, 5000);
    assert.equal(group.totals.claimAllocated, 5000);
    assert.equal(group.totals.contractorPositions, 5000, 'current positions reconcile to the current claim (Codex saw 9,000)');
    assert.deepEqual(positionsOf(group), [5000, 0]);
    assert.deepEqual(group.positions, { basisClaimSequence: 2, basisAllocationSetId: group.currentClaim.currentAllocation.id, current: true, allocationPending: false, supersededByClaimSequence: null, reconciled: true });
    // Historical claim and allocation evidence and permanent identities remain.
    assert.deepEqual(group.claims.map((claim) => [claim.sequence, claim.contractorClaim, allocationOf(claim)]), [[1, 10000, [6000, 4000]], [2, 5000, [5000, 0]]]);
    assert.deepEqual(group.lines.map((line) => [line.id, line.reference, line.status, line.groupLine]), [[roads.id, 'VA-0001', 'active', 1], [sewer.id, 'VA-0002', 'active', 2]]);
    assert.deepEqual((await getItem(sewer.id)).contractorPositionHistory.map((entry) => [entry.value, entry.sourceType]), [[4000, 'manual_reconciliation'], [0, 'manual_reconciliation']]);
    // QS forecasts and EFC are unaffected; no automatic QS liability reduction.
    assert.deepEqual(group.lines.map((line) => line.qsForecast), [6500, 4000]);
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520']), efcBefore);

    // Repeated amendment: £7,000 → 3,000 / 4,000.
    const third = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      claim: { contractorClaim: 7000 }, allocation: { basis: 'qs_allocation', reason: 'Per revised breakdown', lines: [{ ref: roads.id, value: 3000 }, { ref: sewer.id, value: 4000 }] } });
    assert.equal(third.status, 200, JSON.stringify(third.body));
    group = third.body.group;
    assert.deepEqual(positionsOf(group), [3000, 4000]);
    assert.equal(group.totals.contractorPositions, 7000);
    assert.equal(group.claims.length, 3);

    // A claim-only revision: the earlier positions are shown as superseded, never as the current breakdown.
    const claimOnly = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version, claim: { contractorClaim: 8000 } });
    assert.equal(claimOnly.status, 200, JSON.stringify(claimOnly.body));
    group = claimOnly.body.group;
    assert.equal(group.totals.claimAllocated, null);
    assert.deepEqual([group.positions.current, group.positions.allocationPending, group.positions.basisClaimSequence, group.positions.supersededByClaimSequence, group.positions.reconciled], [false, true, 3, 4, false]);
    const incomplete = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      allocation: { claimId: group.currentClaim.id, basis: 'contractor_breakdown', lines: [{ ref: roads.id, value: 8000 }] } });
    assert.equal(incomplete.status, 400);
    assert.equal(incomplete.body.code, 'allocation-incomplete');
  });

  test('Codex P2a: a certified line reduced to zero, a line added while revising, replay, concurrency and rollback', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const first = await groupSave({ packageId: fixture.packageId, description: 'CV41', reason: 'QS assessment', certificateId: cert.id,
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'sewer', costCodeId: await codeId('5520'), qsForecast: 4000 }],
      claim: { contractorClaim: 10500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:sewer', value: 4000 }] },
      assessments: [{ ref: 'new:roads', currentAssessment: 6500, basis: 'Complete' }, { ref: 'new:sewer', currentAssessment: 4000, basis: 'Complete' }] });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    await submitCertificate(fixture.packageId, cert.id);
    await lockCertificate(fixture.packageId, cert.id);
    let group = (await request(vaApp()).get(`/api/variation-account/groups/${first.body.groupId}`)).body.group;
    const [roads, sewer] = group.lines;
    assert.equal(sewer.cumulativeLockedCertification, 4000);
    const assessmentsBefore = (await pool.query("SELECT id, signed_current_assessment, status FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=$2 ORDER BY id", [clientId, fixture.packageId])).rows;
    const efcBefore = efc(await cvr(fixture.development), ['5510', '5520', '5530']);

    // Adding a line while revising: the new line needs its instruction too.
    const missingNew = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      lines: [{ key: 'drain', costCodeId: await codeId('5530'), qsForecast: 2500, forecastReason: 'Drainage diversion added' }],
      claim: { contractorClaim: 9000 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: roads.id, value: 6500 }, { ref: sewer.id, value: 2500 }] } });
    assert.equal(missingNew.status, 400, JSON.stringify(missingNew.body));
    assert.match(missingNew.body.message, /enter a value for line 3 \(VA-0003, 5530\)/);
    const stateBefore = await counts(fixture.packageId);

    // Rollback: a complete revision whose assessment step fails leaves every position unchanged.
    const cert2 = await draftCertificate(fixture.packageId);
    const failing = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version, certificateId: cert2.id,
      lines: [{ key: 'drain', costCodeId: await codeId('5530'), qsForecast: 2500, forecastReason: 'Drainage diversion added' }],
      claim: { contractorClaim: 9000 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: roads.id, value: 6500 }, { ref: sewer.id, value: 0 }, { ref: 'new:drain', value: 2500 }] },
      assessments: [{ ref: 'new:drain', currentAssessment: 9999, basis: 'Over the forecast' }] });
    assert.equal(failing.status, 409, JSON.stringify(failing.body));
    assert.deepEqual(await counts(fixture.packageId), { ...stateBefore }, 'nothing persisted');
    assert.deepEqual(positionsOf((await request(vaApp()).get(`/api/variation-account/groups/${group.id}`)).body.group), [6500, 4000]);

    // The certified sewer line is reduced to an explicit zero while a 5530 line is added.
    const requestId = randomUUID();
    const body = { requestId, packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      lines: [{ key: 'drain', costCodeId: await codeId('5530'), qsForecast: 2500, forecastReason: 'Drainage diversion added' }],
      claim: { contractorClaim: 9000, contractorReference: 'CV41 rev B' }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: roads.id, value: 6500 }, { ref: sewer.id, value: 0 }, { ref: 'new:drain', value: 2500 }] } };
    const revised = await groupSave(body);
    assert.equal(revised.status, 200, JSON.stringify(revised.body));
    group = revised.body.group;
    assert.deepEqual(positionsOf(group), [6500, 0, 2500]);
    assert.equal(group.totals.contractorPositions, 9000);
    assert.equal(group.positions.reconciled, true);
    // Certification, assessments, forecasts and Payment Authority evidence are untouched.
    const sewerAfter = group.lines.find((line) => line.id === sewer.id);
    assert.deepEqual([sewerAfter.qsForecast, sewerAfter.cumulativeLockedCertification, sewerAfter.status], [4000, 4000, 'active']);
    assert.deepEqual((await pool.query("SELECT id, signed_current_assessment, status FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=$2 ORDER BY id", [clientId, fixture.packageId])).rows, assessmentsBefore);
    assert.deepEqual(efc(await cvr(fixture.development), ['5510', '5520', '5530']), { ...efcBefore, 5530: efcBefore[5530] + 2500 }, 'only the new line forecast moves EFC');

    // Replay of the identical request returns the original result once.
    const afterSave = await counts(fixture.packageId);
    const replay = await groupSave(body);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.allocationSetId, revised.body.allocationSetId);
    assert.deepEqual(await counts(fixture.packageId), afterSave);
    const reused = await groupSave({ ...body, claim: { contractorClaim: 9001 } });
    assert.equal(reused.status, 409);
    assert.equal(reused.body.code, 'request-conflict');

    // Two concurrent complete revisions from the same version: exactly one wins.
    const lines3 = group.lines;
    const revise = (total, split) => groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      claim: { contractorClaim: total }, allocation: { basis: 'contractor_breakdown', lines: lines3.map((line, index) => ({ ref: line.id, value: split[index] })) } });
    const [a, b] = await Promise.all([revise(6000, [6000, 0, 0]), revise(7000, [4500, 0, 2500])]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    const winner = [a, b].find((res) => res.status === 200).body.group;
    assert.equal(winner.totals.contractorPositions, winner.currentClaim.contractorClaim);
    assert.equal(winner.positions.reconciled, true);
  });

}
