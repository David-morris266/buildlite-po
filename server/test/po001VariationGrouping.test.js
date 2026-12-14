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
const { establishOrderCodes, establishCodes, removeEstablishment } = require('./helpers/developmentCodeEstablishment');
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
    // PO-001 Slice 7A: production-shaped fixture; split codes are onboarded before submission.
    await establishOrderCodes(pool, clientId, po);
    created.pos.push(po.poNumber);
    assert.equal((await request(app).post(`/api/po/${po.poNumber}/request-approval`).send({})).status, 200);
    const approved = await request(app).post(`/api/po/${po.poNumber}/approve`).send({ status: 'Approved', note: 'Slice 6 test' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return approved.body;
  }
  // The TEST-002 groundworks subcontract as one contractual package: seven order codes in
  // label form (as hosted data stores them), £2,000,000, VAT 0%, retention 5%.
  async function groundworks({ matrix: matrixBody = null } = {}) {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    const po = draftPo({ development, supplierId, lines: Object.entries(ORDER_BY_CODE).map(([code, amount]) => ({ costCode: label(code), amount, description: LABELS[code] })) });
    const approved = await approvePo(po);
    const { packageId, orderKey } = approved.contractPackage;
    created.packages.push(packageId);
    const items = Object.entries(ORDER_BY_CODE).map(([code, value]) => ({ id: `item-${code}`, label: LABELS[code], basis: 'percent', value, costCode: code }));
    const matrix = await request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', valuationModel: 2, ...(matrixBody || { committedValue: 2000000, stages: [], stageIds: [], plots: [], items }) });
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
  // Governed onboarding of a (zero-budget) code: CVR cost-code membership on the development's open
  // Draft period (one open period per development; reused when the fixture already opened one).
  async function onboardCode(developmentId, code) {
    await establishCodes(pool, clientId, developmentId, new Map([[code, label(code)]]));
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
  async function cvr(development, { requireReady = true, budgets = BUDGET_BY_CODE, absorbed = null } = {}) {
    const certificates = (await pool.query('SELECT * FROM package_payment_certificates WHERE client_id = $1 AND development_id = $2 ORDER BY order_key ASC, certificate_number ASC', [clientId, development.id])).rows.map((row) => certificateRowToDocument(row, []));
    const ok = (value) => ({ loaded: true, ready: true, value });
    const inputs = Object.entries(budgets).map(([code, budget]) => ({ costCodeKey: code, costCodeLabel: LABELS[code] ? label(code) : code, originalBudget: budget, currentBudget: budget, commercialAdjustment: 0, adjustmentReason: '' }));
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
      // Site Start budget authority with explicit QS absorption of named variation exposure.
      ...(absorbed ? { developmentBudgetDocument: { positions: Object.entries(budgets).map(([code, budget]) => ({ costCode: code, description: LABELS[code] || code, originalPence: Math.round(budget * 100), currentPence: Math.round(budget * 100) })),
        absorbedChangeExposure: absorbed.map(([itemId, amount]) => ({ identity: `va:${itemId}`, amountPence: Math.round(amount * 100) })) } } : {}),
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
    // Budget authority rows reference cost codes (RESTRICT): remove them first.
    await withTransaction(async (db) => {
      await db.query('SET LOCAL session_replication_role = replica');
      for (const table of ['development_budget_event_lines', 'development_budget_milestones', 'development_budget_events']) {
        await db.query(`DELETE FROM ${table} WHERE client_id = $1 AND development_id = ANY($2::text[])`, [clientId, created.developments]);
      }
    });
    await pool.query('DELETE FROM cost_codes WHERE id = ANY($1::uuid[])', [created.costCodes]);
    await pool.query('DELETE FROM suppliers WHERE id = ANY($1::text[])', [created.suppliers]);
    await removeEstablishment(pool, clientId, created.developments);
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

  // PO decision 14 Dec 2026: any active company code, with no development-membership prerequisite.
  test('S6 / S8: an active company code outside the order and the development budget is accepted directly; the CVR picks it up at zero budget; EFC 25,000 stays 25,000 after certifying 10,000 under PA', async () => {
    const fixture = await groundworks();
    const establishment = async () => Number((await pool.query("SELECT (SELECT COUNT(*) FROM development_budget_event_lines WHERE client_id=$1 AND development_id=$2 AND cost_code_id=$3)+(SELECT COUNT(*) FROM cvr_cost_code_inputs i JOIN cvr_periods p ON p.id=i.period_id WHERE i.client_id=$1 AND p.development_id=$2 AND lower(i.cost_code_key)='5590') n", [clientId, fixture.development.id, await codeId('5590')])).rows[0].n);
    assert.equal(await establishment(), 0, '5590 is outside the development: no budget line and no CVR membership');
    const withoutTank = Object.fromEntries(Object.entries(BUDGET_BY_CODE).filter(([code]) => code !== '5590'));
    const groupingCodes = (await groupList(fixture.packageId)).costCodes;
    assert.ok(groupingCodes.some((code) => code.costCode === '5590' && !code.onPackageOrder), 'offered among the other company cost codes');
    assert.ok(groupingCodes.findIndex((code) => !code.onPackageOrder) > groupingCodes.findLastIndex((code) => code.onPackageOrder), 'package order codes listed first');

    const roads = await vaCreate(fixture.packageId, { description: 'Extra road widening', qsForecast: 12000, costCodeId: await codeId('5510') });
    const sewers = await vaCreate(fixture.packageId, { description: 'Sewer diversion', qsForecast: 8500, costCodeId: await codeId('5520') });
    const tank = await vaCreate(fixture.packageId, { description: 'Attenuation tank', qsForecast: 25000, contractorValue: 25000, costCodeId: await codeId('5590') });
    assert.equal(tank.status, 201, JSON.stringify(tank.body));
    assert.equal(tank.body.item.reference, 'VA-0003');
    assert.equal(tank.body.item.costCode, '5590');
    assert.equal(tank.body.item.costCodeId, await codeId('5590'), 'canonical identity kept');
    assert.ok(roads.body.item && sewers.body.item);
    assert.equal(await establishment(), 0, 'no budget or CVR membership is created by the variation');

    const p02 = await cvr(fixture.development, { budgets: withoutTank });
    assert.ok(p02['5590'], 'the unbudgeted code has its own CVR row');
    assert.ok([null, 0].includes(p02['5590'].originalBudget), 'with no budget recorded for it');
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
    const after = await cvr(fixture.development, { budgets: withoutTank });
    assert.deepEqual(efc(after, ['5590']), expectedFor('S6').efcAfterCertifying10000);
    assert.equal(await establishment(), 0, 'certification does not create budget or membership either');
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

  // PO-001 Slice 7A: certificate-linked group evidence is recorded only on a Draft certificate.
  test('Slice 7A: group claims and assessments need a Draft certificate of this package; submitted/locked refuse, replay is safe, ordinary VA work continues, submission races are serialised', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const roads = await codeId('5510'), drainage = await codeId('5530');
    const valid = {
      requestId: randomUUID(), packageId: fixture.packageId, description: 'Contractor variation 27', contractorReference: 'CV27', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: roads, qsForecast: 6500 }, { key: 'drainage', costCodeId: drainage, qsForecast: 12000 }],
      claim: { contractorClaim: 18500, certificateId: cert.id },
      allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
      certificateId: cert.id, assessments: [{ ref: 'new:roads', currentAssessment: 6500, basis: 'Roads complete' }, { ref: 'new:drainage', currentAssessment: 9000, basis: 'Drainage 75%' }],
    };
    const saved = await request(vaApp()).post('/api/variation-account/groups/save').send(valid);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const [roadsLine, drainageLine] = saved.body.lines;

    // Claim and assessments on different certificates are refused before anything is written.
    const other = await groundworks();
    const otherCert = await draftCertificate(other.packageId);
    const mixed = await groupSave({ packageId: fixture.packageId, groupId: saved.body.groupId, expectedVersion: saved.body.groupVersion, claim: { contractorClaim: 18000, certificateId: cert.id }, certificateId: otherCert.id, assessments: [{ ref: roadsLine.variationAccountItemId, currentAssessment: 1, basis: 'x' }] });
    assert.equal(mixed.status, 400, JSON.stringify(mixed.body));
    // Package isolation: another package's Draft certificate is not found here.
    const crossClaim = await groupSave({ packageId: fixture.packageId, description: 'Cross-package claim', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 100, certificateId: otherCert.id } });
    assert.equal(crossClaim.status, 404, JSON.stringify(crossClaim.body));

    await submitCertificate(fixture.packageId, cert.id);
    const frozen = await counts(fixture.packageId);
    const frozenAssessments = (await pool.query('SELECT id, signed_current_assessment, version FROM package_variation_account_certificate_assessments WHERE certificate_id=$1 ORDER BY id', [cert.id])).rows;

    // Replay of the committed request returns its result and records nothing.
    const replay = await request(vaApp()).post('/api/variation-account/groups/save').send(valid);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.replayed, true);
    assert.deepEqual(await counts(fixture.packageId), frozen);

    // A submitted certificate acquires no new claim and no new or amended assessment.
    const lateClaim = await groupSave({ packageId: fixture.packageId, groupId: saved.body.groupId, expectedVersion: saved.body.groupVersion, claim: { contractorClaim: 19000, certificateId: cert.id } });
    assert.equal(lateClaim.status, 409, JSON.stringify(lateClaim.body));
    assert.equal(lateClaim.body.code, 'certificate-not-editable');
    const lateAssessment = await groupSave({ packageId: fixture.packageId, groupId: saved.body.groupId, expectedVersion: saved.body.groupVersion, certificateId: cert.id, assessments: [{ ref: drainageLine.variationAccountItemId, currentAssessment: 12000, basis: 'Amended after submission' }] });
    assert.equal(lateAssessment.status, 409, JSON.stringify(lateAssessment.body));
    const lateNewGroup = await groupSave({ packageId: fixture.packageId, description: 'Late variation', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 500, certificateId: cert.id } });
    assert.equal(lateNewGroup.status, 409, JSON.stringify(lateNewGroup.body));
    assert.deepEqual(await counts(fixture.packageId), frozen, 'refusals roll back completely');
    assert.deepEqual((await pool.query('SELECT id, signed_current_assessment, version FROM package_variation_account_certificate_assessments WHERE certificate_id=$1 ORDER BY id', [cert.id])).rows, frozenAssessments);

    // Ordinary Variation Account administration (no certificate) is unaffected by the historical certificate.
    const manual = await groupSave({ packageId: fixture.packageId, groupId: saved.body.groupId, expectedVersion: saved.body.groupVersion, claim: { contractorClaim: 18500 } });
    assert.equal(manual.status, 200, JSON.stringify(manual.body)); // amendment of an existing group
    assert.equal(manual.body.group.currentClaim.sourceType, 'manual');

    // Locked: still refused.
    await lockCertificate(fixture.packageId, cert.id);
    const lockedClaim = await groupSave({ packageId: fixture.packageId, description: 'After lock', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 1, certificateId: cert.id } });
    assert.equal(lockedClaim.status, 409, JSON.stringify(lockedClaim.body));

    // Race: submission holds the package fence first; the group save waits behind it and then sees
    // the committed Submitted status. Ordering is forced through the lock queue, not timing.
    const raceCert = otherCert; // one Draft certificate per package
    const seed = await groupSave({ packageId: other.packageId, description: 'Race seed', reason: 'x', lines: [{ key: 'a', costCodeId: roads, qsForecast: 1000 }], certificateId: raceCert.id, assessments: [{ ref: 'new:a', currentAssessment: 1000, basis: 'Seed' }] });
    assert.equal(seed.status, 201, JSON.stringify(seed.body));
    const waiting = async (n) => { for (let i = 0; i < 200; i += 1) { const r = await pool.query("SELECT COUNT(*) n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'"); if (Number(r.rows[0].n) >= n) return; await new Promise((resolve) => setTimeout(resolve, 25)); } throw new Error('lock wait not reached'); };
    const holder = await pool.connect();
    let submitRes, saveRes;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM packages WHERE client_id=$1 AND id=$2 FOR UPDATE', [clientId, other.packageId]);
      const version = (await currentCert(other.packageId, raceCert.id)).version;
      const submitting = request(app).post(`${base(other.packageId, raceCert.id)}/submit`).send({ actor: 'slice-7a', version }).then((res) => { submitRes = res; });
      await waiting(1);
      const saving = groupSave({ packageId: other.packageId, description: 'Raced claim', reason: 'x', lines: [{ key: 'b', costCodeId: drainage }], claim: { contractorClaim: 700, certificateId: raceCert.id } }).then((res) => { saveRes = res; });
      await waiting(2);
      await holder.query('COMMIT');
      await Promise.all([submitting, saving]);
    } finally { holder.release(); }
    assert.equal(submitRes.status, 200, JSON.stringify(submitRes.body));
    assert.equal(saveRes.status, 409, JSON.stringify(saveRes.body));
    assert.equal(saveRes.body.code, 'certificate-not-editable');
    assert.equal(Number((await pool.query("SELECT COUNT(*) n FROM package_variation_groups WHERE client_id=$1 AND package_id=$2 AND description='Raced claim'", [clientId, other.packageId])).rows[0].n), 0);
  });

  test('S26: any failure rolls the whole group save back; stale and concurrent saves are refused', async () => {
    const fixture = await groundworks();
    const empty = await counts(fixture.packageId);
    // Second line on a code that is not a Company Cost Code of this tenant: nothing at all is saved.
    const onboarding = await groupSave({
      packageId: fixture.packageId, description: 'CV with an unknown code', reason: 'QS assessment',
      lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'tank', costCodeId: randomUUID(), qsForecast: 1000 }],
      claim: { contractorClaim: 7500 }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:tank', value: 1000 }] },
    });
    assert.equal(onboarding.status, 400);
    assert.equal(onboarding.body.code, 'cost-code-unknown');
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
    // A nil release is recorded as "no current draw" (approved two-section account); a rejection stays an explicit, reasoned decision.
    const cert = await draftCertificate(fixture.packageId);
    const blankZero = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: manual.body.groupVersion, certificateId: cert.id, assessments: [{ ref: group.lines[0].id, currentAssessment: 0 }] });
    assert.equal(blankZero.status, 200, JSON.stringify(blankZero.body));
    assert.equal((await pool.query('SELECT assessment_decision d FROM package_variation_account_certificate_assessments WHERE id=$1', [blankZero.body.assessments[0].assessmentId])).rows[0].d, 'no_current_draw');
    const unexplainedRejection = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: blankZero.body.groupVersion, certificateId: cert.id, assessments: [{ ref: group.lines[0].id, currentAssessment: 0, decision: 'rejected' }] });
    assert.equal(unexplainedRejection.status, 400, JSON.stringify(unexplainedRejection.body));
    const rejected = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: blankZero.body.groupVersion, certificateId: cert.id, assessments: [{ ref: group.lines[0].id, currentAssessment: 0, decision: 'rejected', basis: 'Not instructed' }] });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  });

  // Approved two-section variation account (Product Owner, 11 Dec 2026): unformalised expenditure is
  // released only against an established QS assessed value, recorded with the certification through
  // forecast history; the valuation reason belongs to an assessed value that differs from the claim;
  // a routine partial release needs no reason; negative adjustments still do. Grouped and register saves alike.
  test('Two-section account (11 Dec 2026): assessed value before release, valuation reason, routine releases without reasons, nothing saved on refusal', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const before = await counts(fixture.packageId);
    const codeIdSync = { a: await codeId('5510'), b: await codeId('5530') };
    const body = (extra) => ({ packageId: fixture.packageId, description: 'Prelims additions', contractorReference: 'SI4', reason: 'Contractor breakdown',
      lines: [{ key: 'a', costCodeId: codeIdSync.a }, { key: 'b', costCodeId: codeIdSync.b }],
      claim: { contractorClaim: 4000, certificateId: cert.id }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:a', value: 1500 }, { ref: 'new:b', value: 2500 }] },
      certificateId: cert.id, assessments: [{ ref: 'new:a', currentAssessment: 1500 }, { ref: 'new:b', currentAssessment: 1000 }], ...extra });
    const unvalued = await groupSave(body({}));
    assert.equal(unvalued.status, 400, JSON.stringify(unvalued.body));
    assert.match(unvalued.body.error || unvalued.body.message || '', /Assess line 1 \(VA-\d+\)'s overall value before releasing payment against it\. Nothing has been saved\./);
    assert.deepEqual(await counts(fixture.packageId), before, 'nothing is saved');
    const valuations = (basis) => [{ ref: 'new:a', contractorValue: 1500, qsAssessedValue: 1500 }, { ref: 'new:b', contractorValue: 2500, qsAssessedValue: 2000, basis }];
    const unexplained = await groupSave(body({ valuations: valuations('') }));
    assert.equal(unexplained.status, 400, JSON.stringify(unexplained.body));
    assert.match(unexplained.body.error || unexplained.body.message || '', /Record a reason for line 2 \(VA-\d+\)'s assessed value: the assessed value differs from the contractor’s claim\. Nothing has been saved\./);
    assert.deepEqual(await counts(fixture.packageId), before, 'nothing is saved');
    // Line 2 releases 1,000 of its 2,000 assessed value: a routine partial release, no certification reason.
    const saved = await groupSave(body({ valuations: valuations('Scaffold part complete') }));
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const lineA = saved.body.lines.find((line) => line.ref === 'new:a').variationAccountItemId;
    const lineB = saved.body.lines.find((line) => line.ref === 'new:b').variationAccountItemId;
    const history = (await pool.query('SELECT variation_account_item_id id, new_qs_forecast v, reason FROM package_variation_account_forecast_history WHERE variation_account_item_id=ANY($1::uuid[]) ORDER BY created_at', [[lineA, lineB]])).rows;
    assert.deepEqual(history.map((row) => [row.id === lineA ? 'a' : 'b', Number(row.v), row.reason]).sort(), [['a', 1500, 'Agreed as claimed'], ['b', 2000, 'Scaffold part complete']]);
    const contractor = (await pool.query('SELECT id, current_contractor_value v, forecast_status s FROM package_variation_account_items WHERE id=ANY($1::uuid[])', [[lineA, lineB]])).rows;
    assert.deepEqual(contractor.map((row) => [row.id === lineA ? 'a' : 'b', Number(row.v), row.s]).sort(), [['a', 1500, 'assessed'], ['b', 2500, 'assessed']]);
    // Certifying above the assessed value is still refused by the existing ceiling.
    const over = await groupSave({ packageId: fixture.packageId, groupId: saved.body.groupId, expectedVersion: saved.body.groupVersion, certificateId: cert.id, assessments: [{ ref: lineB, currentAssessment: 2100 }] });
    assert.equal(over.status, 409, JSON.stringify(over.body));
    assert.match(over.body.error || over.body.message || '', /exceeds the current assessed QS Forecast/);
    // A deliberate negative adjustment still needs a reason.
    const negative = await groupSave({ packageId: fixture.packageId, groupId: saved.body.groupId, expectedVersion: saved.body.groupVersion, certificateId: cert.id, assessments: [{ ref: lineA, currentAssessment: -100 }] });
    assert.equal(negative.status, 400, JSON.stringify(negative.body));
    assert.match(negative.body.error || negative.body.message || '', /it reduces the amount previously certified/);

    // Register (single-code) save: the same rules.
    const app1 = await application(fixture.packageId, cert.id);
    let register = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`);
    const single = (extra) => request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`).send({ requestId: randomUUID(), applicationId: app1.id, expectedToken: register.body.baseToken, description: 'Labourer', contractorReference: 'SI2', claimToDate: 600, contractorValue: 600, costCodeId: codeIdSync.a, ...extra });
    const noValue = await single({ thisCertificate: 300 });
    assert.equal(noValue.status, 400, JSON.stringify(noValue.body));
    assert.match(noValue.body.error || noValue.body.message || '', /overall value before releasing payment/);
    const noReason = await single({ thisCertificate: 300, qsAssessedValue: 300 });
    assert.equal(noReason.status, 400, JSON.stringify(noReason.body));
    assert.match(noReason.body.error || noReason.body.message || '', /assessed value: the assessed value differs from the contractor’s claim/);
    const withReason = await single({ thisCertificate: 300, qsAssessedValue: 300, valuationBasis: 'Only one day to be paid - No formal instruction given' });
    assert.ok([200, 201].includes(withReason.status), JSON.stringify(withReason.body));
    register = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`);
    const row = register.body.rows.find((r) => r.variationAccountItemId === withReason.body.variationAccountItemId);
    assert.equal(row.costCodeId, codeIdSync.a, 'the register row carries its cost code');
    assert.equal(row.section, 'application');
    assert.equal(row.qsForecast, 300);
    assert.equal(row.contractorValue ?? row.contractorPosition ?? 600, 600);
    assert.equal(row.valuationBasis, 'Only one day to be paid - No formal instruction given');
    assert.equal(row.assessment.currentAssessment, 300);
    // A revised application with the release unchanged is routine: no certification reason.
    const carriedSingle = await request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`).send({ requestId: randomUUID(), applicationId: app1.id, variationAccountItemId: row.variationAccountItemId, expectedToken: row.token, description: row.description, claimToDate: 450, claimAmendmentReason: 'Revised application', thisCertificate: 300 });
    assert.equal(carriedSingle.status, 200, JSON.stringify(carriedSingle.body));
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

  // ------------------------------------------------------------------ Slice 7A linkage correction (migration 079)
  // A contractor application variation line resolved into one multi-code group is recorded once,
  // allocated and assessed through the group, and can never be reconciled or assessed again as a
  // separate liability.
  async function application(packageId, certificateId, gross = 18500, reference = 'APP-01') {
    const res = await request(app).post(`/api/packages/${packageId}/payment-applications`).send({ certificateId, applicationReference: reference, receivedAt: '2026-11-28', applicationBasis: 'current_period_gross', currentPeriodGrossClaimed: gross, actor: 'QS' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  }
  async function applicationLine(packageId, applicationId, { reference = 'CV27', description = 'Road and drainage diversion', previous = 0, current = 18500 } = {}) {
    const res = await request(app).post(`/api/packages/${packageId}/payment-applications/${applicationId}/variation-lines`).send({ contractorReference: reference, description, contractorValue: previous + current, previousClaim: previous, currentClaim: current, cumulativeClaim: previous + current });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.line;
  }
  const lineRow = async (id) => (await pool.query('SELECT * FROM subcontract_payment_application_variation_lines WHERE id=$1', [id])).rows[0];
  const reconcileLine = (packageId, certificateId, applicationId, lineId, body = {}) => request(app).post(`/api/packages/${packageId}/certificates/${certificateId}/payment-applications/${applicationId}/variation-lines/${lineId}/assess`)
    .send({ candidateId: 'new', currentAssessment: 15500, basis: 'Assessed from the application line', ...body });
  const certificateAssessments = async (certificateId) => (await pool.query(`SELECT v.variation_reference, v.variation_group_id, a.signed_current_assessment::numeric n, a.application_variation_line_id FROM package_variation_account_certificate_assessments a JOIN package_variation_account_items v ON v.id=a.variation_account_item_id WHERE a.certificate_id=$1 AND a.status<>'withdrawn' ORDER BY v.variation_reference`, [certificateId])).rows;
  const groupedBody = async (packageId, cert, line, extra = {}) => ({
    packageId, description: 'Contractor variation 27', reason: 'QS assessment of the application line',
    lines: [{ key: 'roads', costCodeId: await codeId('5510'), qsForecast: 6500 }, { key: 'drainage', costCodeId: await codeId('5530'), qsForecast: 12000 }],
    claim: { contractorClaim: 18500, certificateId: cert.id, applicationVariationLineId: line.id },
    allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:roads', value: 6500 }, { ref: 'new:drainage', value: 12000 }] },
    certificateId: cert.id, assessments: [{ ref: 'new:roads', currentAssessment: 6500, basis: 'Road diversion complete' }, { ref: 'new:drainage', currentAssessment: 9000, basis: 'Drainage 75% complete' }],
    ...extra,
  });

  test('Slice 7A linkage reproduction: one £18,500 application line grouped once — 6,500/12,000 allocated, 6,500/9,000 assessed, retention 775, net 14,725; no route can assess it again (never £31,000)', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const line = await applicationLine(fixture.packageId, app1.id);
    assert.equal((await lineRow(line.id)).reconciliation_state, 'unresolved');

    const body = { requestId: randomUUID(), ...(await groupedBody(fixture.packageId, cert, line)) };
    const saved = await request(vaApp()).post('/api/variation-account/groups/save').send(body);
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.equal(saved.body.applicationVariationLineId, line.id);
    const group = saved.body.group;
    // Persisted identities and source relationships, not just totals.
    const row = await lineRow(line.id);
    assert.equal(row.reconciliation_state, 'grouped');
    assert.equal(row.variation_group_id, saved.body.groupId);
    assert.equal(row.variation_group_claim_id, saved.body.claimId);
    assert.equal(row.variation_account_item_id, null);
    assert.equal(Number(row.cumulative_claim), 18500);
    const claim = (await pool.query('SELECT * FROM package_variation_group_claims WHERE id=$1', [saved.body.claimId])).rows[0];
    assert.deepEqual([Number(claim.contractor_claim), claim.source_type, claim.source_certificate_id, claim.variation_group_id, claim.contractor_reference], [18500, 'payment_application', cert.id, saved.body.groupId, 'CV27']);
    const allocated = (await pool.query('SELECT v.variation_reference, a.allocated_value::numeric n FROM package_variation_group_claim_allocations a JOIN package_variation_group_claim_allocation_sets s ON s.id=a.allocation_set_id JOIN package_variation_account_items v ON v.id=a.variation_account_item_id WHERE s.claim_id=$1 ORDER BY v.variation_group_line', [claim.id])).rows;
    assert.deepEqual(allocated.map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0001', 6500], ['VA-0002', 12000]]);
    assert.equal(group.claims[0].applicationLine.id, line.id);
    assert.equal(group.claims[0].applicationLine.applicationId, app1.id);
    const audit = (await pool.query('SELECT action, detail FROM subcontract_payment_application_variation_audit WHERE line_id=$1 ORDER BY created_at, id', [line.id])).rows;
    assert.deepEqual(audit.map((entry) => entry.action), ['recorded', 'grouped']);
    assert.equal(audit[1].detail.claimId, saved.body.claimId);
    assert.equal(audit[1].detail.groupReference, 'CV-0001');
    let assessed = await certificateAssessments(cert.id);
    assert.deepEqual(assessed.map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0001', 6500], ['VA-0002', 9000]]);

    // The register no longer lists the line as unmatched; it is shown against its group claim.
    const register = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`);
    assert.equal(register.status, 200, JSON.stringify(register.body));
    assert.deepEqual(register.body.unmatchedClaims, []);
    assert.deepEqual(register.body.groupedClaims.map((entry) => [entry.id, entry.groupReference, entry.claimSequence, entry.claimToDate]), [[line.id, 'CV-0001', 1, 18500]]);

    // Every alternative route is refused and nothing is written.
    const before = await counts(fixture.packageId);
    const second = await reconcileLine(fixture.packageId, cert.id, app1.id, line.id, { costCodeId: await codeId('5510') });
    assert.equal(second.status, 409, JSON.stringify(second.body));
    assert.match(second.body.message, /resolved into CV-0001 \(claim 1\)/);
    const existing = await reconcileLine(fixture.packageId, cert.id, app1.id, line.id, { candidateId: `va:${saved.body.lines[0].variationAccountItemId}`, currentAssessment: 100 });
    assert.equal(existing.status, 409, JSON.stringify(existing.body));
    const matched = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${app1.id}/variation-lines/${line.id}/match`).send({ variationAccountItemId: saved.body.lines[0].variationAccountItemId });
    assert.equal(matched.status, 409, JSON.stringify(matched.body));
    const createdVa = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${app1.id}/variation-lines/${line.id}/create-variation`).send({ qsForecast: 18500, reason: 'From application' });
    assert.equal(createdVa.status, 409, JSON.stringify(createdVa.body));
    const confirmed = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${app1.id}/variation-lines/${line.id}/confirm-contractor-position`).send({ reason: 'x' });
    assert.equal(confirmed.status, 409, JSON.stringify(confirmed.body));
    const direct = await request(app).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/variation-assessments`).send({ variationAccountItemId: saved.body.lines[0].variationAccountItemId, applicationVariationLineId: line.id, currentAssessment: 6500, basis: 'x' });
    assert.equal(direct.status, 400, JSON.stringify(direct.body));
    const registerRow = register.body.rows.find((entry) => entry.variationAccountItemId === saved.body.lines[0].variationAccountItemId);
    const registerSave = await request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`).send({ requestId: randomUUID(), applicationId: app1.id, variationAccountItemId: registerRow.variationAccountItemId, expectedToken: registerRow.token, claimToDate: 6500, assessmentToDate: 6500 });
    assert.equal(registerSave.status, 409, JSON.stringify(registerSave.body));
    assert.match(registerSave.body.message, /through the variation group/);
    assert.deepEqual(await counts(fixture.packageId), before);
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM subcontract_payment_application_variation_lines WHERE application_id=$1', [app1.id])).rows[0].n), 1);
    // The database refuses detachment, re-matching and claim edits of a grouped line.
    await assert.rejects(pool.query("UPDATE subcontract_payment_application_variation_lines SET reconciliation_state='unresolved', variation_group_id=NULL, variation_group_claim_id=NULL WHERE id=$1", [line.id]), /cannot be changed, detached or reconciled separately/);
    await assert.rejects(pool.query("UPDATE subcontract_payment_application_variation_lines SET reconciliation_state='matched', variation_group_id=NULL, variation_group_claim_id=NULL, variation_account_item_id=$2 WHERE id=$1", [line.id, saved.body.lines[0].variationAccountItemId]), /cannot be changed, detached or reconciled separately/);
    await assert.rejects(pool.query('UPDATE subcontract_payment_application_variation_lines SET current_claim=0, cumulative_claim=0 WHERE id=$1', [line.id]), /cannot be changed/);

    // Exact replay returns the original result once; a changed payload is refused.
    const replay = await request(vaApp()).post('/api/variation-account/groups/save').send(body);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.replayed, true);
    assert.equal(replay.body.applicationVariationLineId, line.id);
    assert.deepEqual(await counts(fixture.packageId), before);
    const changed = await request(vaApp()).post('/api/variation-account/groups/save').send({ ...body, reason: 'Changed under the same identity' });
    assert.equal(changed.status, 409);
    assert.equal(changed.body.code, 'request-conflict');

    // Certificate: 15,500 of variations (never 31,000), retention 5% 775, net 14,725.
    assessed = await certificateAssessments(cert.id);
    assert.equal(assessed.reduce((sum, entry) => sum + Number(entry.n), 0), 15500);
    await submitCertificate(fixture.packageId, cert.id);
    const locked = await lockCertificate(fixture.packageId, cert.id);
    assert.deepEqual([locked.grossValue, locked.retention, locked.netValue], [15500, 775, 14725]);
    // EFC by code from the group lines only: 450,000 + 6,500 and 150,000 + 12,000.
    const rows = await cvr(fixture.development);
    assert.deepEqual(efc(rows, ['5510', '5530']), { 5510: 456500, 5530: 162000 });
  });

  test('Slice 7A linkage: claim-only, partial and explicit-zero assessment, grouping into an existing group, rollback, mismatch, matched-line, duplicate, isolation and non-editable refusals', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const roads = await codeId('5510'), drainage = await codeId('5530');

    // Failed transaction: an unreconciled allocation rolls everything back; the line stays unresolved.
    const lineA = await applicationLine(fixture.packageId, app1.id, { reference: 'CV30', description: 'Kerb realignment', current: 4000 });
    const before = await counts(fixture.packageId);
    const failed = await groupSave({ packageId: fixture.packageId, description: 'CV30', reason: 'x', lines: [{ key: 'a', costCodeId: roads }, { key: 'b', costCodeId: drainage }], claim: { contractorClaim: 4000, certificateId: cert.id, applicationVariationLineId: lineA.id }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: 'new:a', value: 1000 }, { ref: 'new:b', value: 1000 }] } });
    assert.equal(failed.status, 400, JSON.stringify(failed.body));
    assert.equal(failed.body.code, 'allocation-unreconciled');
    assert.deepEqual(await counts(fixture.packageId), before);
    const afterFail = await lineRow(lineA.id);
    assert.deepEqual([afterFail.reconciliation_state, afterFail.variation_group_id, afterFail.variation_group_claim_id], ['unresolved', null, null]);
    assert.equal(Number((await pool.query("SELECT COUNT(*) n FROM subcontract_payment_application_variation_audit WHERE line_id=$1 AND action='grouped'", [lineA.id])).rows[0].n), 0);
    // The claim is the line's evidence: a different amount is refused.
    const mismatch = await groupSave({ packageId: fixture.packageId, description: 'CV30', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 3999, certificateId: cert.id, applicationVariationLineId: lineA.id } });
    assert.equal(mismatch.status, 409, JSON.stringify(mismatch.body));
    assert.equal(mismatch.body.code, 'application-line-claim-mismatch');
    // A line needs its certificate's claim.
    const noCert = await groupSave({ packageId: fixture.packageId, description: 'CV30', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 4000, applicationVariationLineId: lineA.id } });
    assert.equal(noCert.status, 400, JSON.stringify(noCert.body));

    // Claim-only: the line is resolved against the claim; no allocation and no assessment are manufactured.
    const claimOnly = await groupSave({ packageId: fixture.packageId, description: '', reason: 'x', lines: [{ key: 'a', costCodeId: roads, qsForecast: 2500 }, { key: 'b', costCodeId: drainage, qsForecast: 1500 }], claim: { contractorClaim: 4000, certificateId: cert.id, applicationVariationLineId: lineA.id } });
    assert.equal(claimOnly.status, 201, JSON.stringify(claimOnly.body));
    assert.equal(claimOnly.body.group.description, 'Kerb realignment', 'the description defaults from the application line');
    assert.equal(claimOnly.body.group.contractorReference, 'CV30');
    assert.equal(claimOnly.body.allocationSetId, null);
    assert.equal((await lineRow(lineA.id)).reconciliation_state, 'grouped');
    assert.equal((await certificateAssessments(cert.id)).length, 0);
    // Allocation, partial assessment and explicit zero follow as ordinary group amendments.
    const [aLine, bLine] = claimOnly.body.lines;
    const allocate = await groupSave({ packageId: fixture.packageId, groupId: claimOnly.body.groupId, expectedVersion: claimOnly.body.groupVersion, allocation: { claimId: claimOnly.body.claimId, basis: 'contractor_breakdown', lines: [{ ref: aLine.variationAccountItemId, value: 2500 }, { ref: bLine.variationAccountItemId, value: 1500 }] }, certificateId: cert.id, assessments: [{ ref: aLine.variationAccountItemId, currentAssessment: 2000, basis: 'Part complete' }] });
    assert.equal(allocate.status, 200, JSON.stringify(allocate.body));
    const zero = await groupSave({ packageId: fixture.packageId, groupId: claimOnly.body.groupId, expectedVersion: allocate.body.groupVersion, certificateId: cert.id, assessments: [{ ref: bLine.variationAccountItemId, currentAssessment: 0, decision: 'rejected', basis: 'Not instructed' }] });
    assert.equal(zero.status, 200, JSON.stringify(zero.body));
    assert.deepEqual((await certificateAssessments(cert.id)).map((entry) => Number(entry.n)), [2000, 0]);

    // Grouping a line into an EXISTING group: the next claim of that group, nothing renumbered.
    const existing = await groupSave({ packageId: fixture.packageId, description: 'CV31 drainage', contractorReference: 'CV31', reason: 'x', lines: [{ key: 'a', costCodeId: drainage, qsForecast: 3000 }], claim: { contractorClaim: 2000 } });
    assert.equal(existing.status, 201, JSON.stringify(existing.body));
    const lineB = await applicationLine(fixture.packageId, app1.id, { reference: 'CV31', description: 'Drainage extension', current: 3000 });
    const intoExisting = await groupSave({ packageId: fixture.packageId, groupId: existing.body.groupId, expectedVersion: existing.body.groupVersion, claim: { contractorClaim: 3000, certificateId: cert.id, applicationVariationLineId: lineB.id }, allocation: { basis: 'contractor_breakdown', lines: [{ ref: existing.body.lines[0].variationAccountItemId, value: 3000 }] } });
    assert.equal(intoExisting.status, 200, JSON.stringify(intoExisting.body));
    assert.deepEqual(intoExisting.body.group.claims.map((entry) => [entry.sequence, entry.sourceType, entry.applicationLine?.id || null]), [[1, 'manual', null], [2, 'payment_application', lineB.id]]);
    // Codex P1 (Slice 7B): a second CV31 source line on the same application is now refused at entry.
    const refusedDup = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${app1.id}/variation-lines`).send({ contractorReference: 'CV31', description: 'Drainage extension (listed twice)', contractorValue: 3000, previousClaim: 0, currentClaim: 3000, cumulativeClaim: 3000 });
    assert.deepEqual([refusedDup.status, refusedDup.body.code], [409, 'application-line-reference-duplicate']);
    // The 079 safeguard still holds for lines the reference rule does not cover (unreferenced, or
    // duplicate history recorded before it): the same application cannot resolve a second line into the same group.
    const lineDup = await applicationLine(fixture.packageId, app1.id, { reference: null, description: 'Drainage extension (listed twice)', current: 3000 });
    const dup = await groupSave({ packageId: fixture.packageId, groupId: existing.body.groupId, expectedVersion: intoExisting.body.groupVersion, claim: { contractorClaim: 3000, certificateId: cert.id, applicationVariationLineId: lineDup.id } });
    assert.equal(dup.status, 409, JSON.stringify(dup.body));
    assert.equal(dup.body.code, 'application-line-grouped');
    assert.equal((await lineRow(lineDup.id)).reconciliation_state, 'unresolved');
    // A grouped line cannot be grouped again.
    const again = await groupSave({ packageId: fixture.packageId, description: 'Again', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 3000, certificateId: cert.id, applicationVariationLineId: lineB.id } });
    assert.equal(again.status, 409, JSON.stringify(again.body));
    assert.equal(again.body.code, 'application-line-grouped');

    // A line already reconciled to a single VA item keeps that match and cannot be grouped.
    const lineC = await applicationLine(fixture.packageId, app1.id, { reference: 'CV32', description: 'Gully', current: 800 });
    const single = await reconcileLine(fixture.packageId, cert.id, app1.id, lineC.id, { costCodeId: roads, currentAssessment: 800 });
    assert.equal(single.status, 200, JSON.stringify(single.body));
    const matchedGroup = await groupSave({ packageId: fixture.packageId, description: 'CV32', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 800, certificateId: cert.id, applicationVariationLineId: lineC.id } });
    assert.equal(matchedGroup.status, 409, JSON.stringify(matchedGroup.body));
    assert.equal(matchedGroup.body.code, 'application-line-matched');
    assert.equal((await lineRow(lineC.id)).reconciliation_state, 'matched');
    await assert.rejects(pool.query('UPDATE subcontract_payment_application_variation_lines SET reconciliation_state=$2, variation_account_item_id=NULL, variation_group_id=$3, variation_group_claim_id=$4 WHERE id=$1', [lineC.id, 'grouped', existing.body.groupId, intoExisting.body.claimId]), /cannot be regrouped|duplicate key|same company/);

    // Isolation: another package's line, group or claim cannot be used here.
    const other = await groundworks();
    const otherCert = await draftCertificate(other.packageId);
    const otherApp = await application(other.packageId, otherCert.id);
    const otherLine = await applicationLine(other.packageId, otherApp.id, { reference: 'CV40', current: 500 });
    const crossLine = await groupSave({ packageId: fixture.packageId, description: 'Cross', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 500, certificateId: cert.id, applicationVariationLineId: otherLine.id } });
    assert.equal(crossLine.status, 404, JSON.stringify(crossLine.body));
    const crossCert = await groupSave({ packageId: other.packageId, description: 'Cross', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 500, certificateId: cert.id, applicationVariationLineId: otherLine.id } });
    assert.equal(crossCert.status, 404, JSON.stringify(crossCert.body));
    await assert.rejects(pool.query("UPDATE subcontract_payment_application_variation_lines SET reconciliation_state='grouped', variation_group_id=$2, variation_group_claim_id=$3 WHERE id=$1", [otherLine.id, existing.body.groupId, intoExisting.body.claimId]), /same company, package and group|duplicate key/);
    // (Cross-tenant requests are refused before any read by the tenant check exercised in the Boundaries test.)
    assert.equal((await lineRow(otherLine.id)).reconciliation_state, 'unresolved');

    // Non-editable certificate: once submitted, a recorded line cannot be grouped.
    await submitCertificate(other.packageId, otherCert.id);
    const late = await groupSave({ packageId: other.packageId, description: 'Late', reason: 'x', lines: [{ key: 'a', costCodeId: roads }], claim: { contractorClaim: 500, certificateId: otherCert.id, applicationVariationLineId: otherLine.id } });
    assert.equal(late.status, 409, JSON.stringify(late.body));
    assert.equal(late.body.code, 'certificate-not-editable');
    assert.equal((await lineRow(otherLine.id)).reconciliation_state, 'unresolved');
  });

  test('Slice 7A linkage: concurrent grouped and single-code reconciliation of one line — exactly one wins, in either order', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const waiting = async (n) => { for (let i = 0; i < 200; i += 1) { const r = await pool.query("SELECT COUNT(*) n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'"); if (Number(r.rows[0].n) >= n) return; await new Promise((resolve) => setTimeout(resolve, 25)); } throw new Error('lock wait not reached'); };
    const roads = await codeId('5510');
    const race = async (line, first) => {
      const holder = await pool.connect();
      const results = {};
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT id FROM packages WHERE client_id=$1 AND id=$2 FOR UPDATE', [clientId, fixture.packageId]);
        const grouped = async () => { results.grouped = await groupSave({ packageId: fixture.packageId, description: line.description, reason: 'x', lines: [{ key: 'roads', costCodeId: roads, qsForecast: 1000 }], claim: { contractorClaim: 1000, certificateId: cert.id, applicationVariationLineId: line.id }, certificateId: cert.id, assessments: [{ ref: 'new:roads', currentAssessment: 1000, basis: 'Group' }] }); };
        const single = async () => { results.single = await reconcileLine(fixture.packageId, cert.id, app1.id, line.id, { costCodeId: roads, currentAssessment: 1000 }); };
        const [a, b] = first === 'grouped' ? [grouped, single] : [single, grouped];
        const pa = a(); await waiting(1);
        const pb = b(); await waiting(2);
        await holder.query('COMMIT');
        await Promise.all([pa, pb]);
      } finally { holder.release(); }
      return results;
    };
    const line1 = await applicationLine(fixture.packageId, app1.id, { reference: 'CV50', description: 'Race one', current: 1000 });
    const r1 = await race(line1, 'grouped');
    assert.equal(r1.grouped.status, 201, JSON.stringify(r1.grouped.body));
    assert.equal(r1.single.status, 409, JSON.stringify(r1.single.body));
    assert.equal((await lineRow(line1.id)).reconciliation_state, 'grouped');
    const line2 = await applicationLine(fixture.packageId, app1.id, { reference: 'CV51', description: 'Race two', current: 1000 });
    const r2 = await race(line2, 'single');
    assert.equal(r2.single.status, 200, JSON.stringify(r2.single.body));
    assert.equal(r2.grouped.status, 409, JSON.stringify(r2.grouped.body));
    assert.equal(r2.grouped.body.code, 'application-line-matched');
    assert.equal((await lineRow(line2.id)).reconciliation_state, 'matched');
    // One assessment per resolved line; the losing route wrote nothing.
    assert.deepEqual((await certificateAssessments(cert.id)).map((entry) => Number(entry.n)), [1000, 1000]);
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM package_variation_groups WHERE client_id=$1 AND package_id=$2', [clientId, fixture.packageId])).rows[0].n), 1);
  });

  test('Slice 7A linkage: a later application claim revision keeps the original claim, allocation and line; certification and formalisation continue; single-code parity', async () => {
    const fixture = await groundworks();
    const cert1 = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert1.id);
    const line1 = await applicationLine(fixture.packageId, app1.id);
    const first = await groupSave(await groupedBody(fixture.packageId, cert1, line1));
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const [roadsLine, drainageLine] = first.body.lines;
    await submitCertificate(fixture.packageId, cert1.id);
    await lockCertificate(fixture.packageId, cert1.id);
    // The locked line and its linkage are frozen.
    await assert.rejects(pool.query("UPDATE subcontract_payment_application_variation_lines SET contractor_description='x' WHERE id=$1", [line1.id]), /immutable|cannot be changed/);

    // Certificate 2: the contractor's revised cumulative claim 20,500 (previous 18,500 + 2,000).
    const cert2 = await draftCertificate(fixture.packageId);
    const app2 = await application(fixture.packageId, cert2.id, 2000, 'APP-02');
    const line2 = await applicationLine(fixture.packageId, app2.id, { previous: 18500, current: 2000 });
    const group = (await groupList(fixture.packageId)).groups.find((entry) => entry.id === first.body.groupId);
    const revised = await groupSave({ packageId: fixture.packageId, groupId: group.id, expectedVersion: group.version,
      claim: { contractorClaim: 20500, certificateId: cert2.id, applicationVariationLineId: line2.id },
      allocation: { basis: 'contractor_breakdown', lines: [{ ref: roadsLine.variationAccountItemId, value: 6500 }, { ref: drainageLine.variationAccountItemId, value: 14000 }] },
      certificateId: cert2.id, assessments: [{ ref: drainageLine.variationAccountItemId, currentAssessment: 3000, basis: 'Drainage complete' }] });
    assert.equal(revised.status, 200, JSON.stringify(revised.body));
    const claims = revised.body.group.claims;
    assert.deepEqual(claims.map((entry) => [entry.sequence, entry.contractorClaim, entry.applicationLine.id, entry.sourceCertificateId]), [[1, 18500, line1.id, cert1.id], [2, 20500, line2.id, cert2.id]]);
    assert.deepEqual(claims[0].currentAllocation.lines.map((entry) => entry.allocated), [6500, 12000], 'the original accepted allocation stays traceable');
    assert.deepEqual(claims[1].currentAllocation.lines.map((entry) => entry.allocated), [6500, 14000]);
    assert.deepEqual([(await lineRow(line1.id)).variation_group_claim_id, (await lineRow(line2.id)).variation_group_claim_id], [first.body.claimId, revised.body.claimId]);
    // Cumulative certification: drainage 9,000 + 3,000; roads unchanged at 6,500.
    assert.deepEqual((await certificateAssessments(cert2.id)).map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0002', 3000]]);
    // Formalisation of a group line continues through the ordinary VO path.
    const vo = await issuedVo(fixture, [{ code: '5510', value: 6500 }]);
    assert.equal((await allocateVo(roadsLine.variationAccountItemId, vo.lines[0].id, 6500)).status, 201);

    // Single-code parity: on a legacy package the ordinary application reconcile is unchanged.
    const legacy = await legacyPackage();
    const legacyCert = await draftCertificate(legacy.packageId);
    const legacyApp = await application(legacy.packageId, legacyCert.id, 1200);
    const legacyLine = await applicationLine(legacy.packageId, legacyApp.id, { reference: 'L1', description: 'Extra fence panel', current: 1200 });
    const reconciled = await reconcileLine(legacy.packageId, legacyCert.id, legacyApp.id, legacyLine.id, { currentAssessment: 1200 });
    assert.equal(reconciled.status, 200, JSON.stringify(reconciled.body));
    const legacyRow = await lineRow(legacyLine.id);
    assert.deepEqual([legacyRow.reconciliation_state, legacyRow.variation_group_id, legacyRow.variation_group_claim_id, legacyRow.variation_account_item_id], ['matched', null, null, reconciled.body.variationAccountItemId]);
    const legacyGroup = await groupSave({ packageId: legacy.packageId, description: 'x', reason: 'x', lines: [], claim: { contractorClaim: 1200, certificateId: legacyCert.id, applicationVariationLineId: legacyLine.id } });
    assert.equal(legacyGroup.status, 409, JSON.stringify(legacyGroup.body));
  });

  // ------------------------------------------------------------------ Procurement eligibility
  // Product Owner decision, 7 December 2026 (supersedes the Slice 7A development-established
  // restriction): the company cost-code master is the procurement authority. Any active, unique
  // Company Cost Code of the tenant may be used on single- and multi-code orders, with no budget,
  // CVR membership, previous order or onboarding prerequisite. An approved commitment is recognised
  // in the development's CVR (zero original budget where an established Site Start Budget has no
  // allowance; unestablished budget left unestablished); the budget authority is never written.
  const { liveDocument: liveBudgetDocument } = require('../services/cvrDevelopmentBudgetSnapshot');
  async function rawDraft(po) {
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    created.pos.push(po.poNumber);
    return po;
  }
  const approveOrder = (poNumber) => request(app).post(`/api/po/${poNumber}/approve`).send({ status: 'Approved', note: 'Procurement eligibility test' });
  async function commitmentEvidence(poNumber) {
    const one = async (sql) => Number((await pool.query(sql, [clientId, poNumber])).rows[0].n);
    const payload = (await pool.query('SELECT payload FROM purchase_orders WHERE client_id = $1 AND po_number = $2', [clientId, poNumber])).rows[0].payload;
    return {
      status: payload.status, approval: payload.approval?.status,
      approvedHistory: (payload.approval?.history || []).filter((entry) => String(entry.action).toUpperCase() === 'APPROVED').length,
      governedPackages: await one('SELECT COUNT(*) n FROM packages WHERE client_id = $1 AND governing_po_number = $2'),
      memberships: await one('SELECT COUNT(*) n FROM package_contract_memberships WHERE client_id = $1 AND po_number = $2'),
      frozenLines: await one('SELECT COUNT(*) n FROM package_order_lines WHERE client_id = $1 AND po_number = $2'),
    };
  }
  const nothingCommitted = { status: 'Issued', approval: 'Pending', approvedHistory: 0, governedPackages: 0, memberships: 0, frozenLines: 0 };
  async function extraCode(code, { active = true, tenant = clientId, description = `Procurement test ${code}` } = {}) {
    const { rows } = await pool.query('INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, $2, $3, $4) RETURNING id', [tenant, code, description, active]);
    if (tenant === clientId) created.costCodes.push(rows[0].id);
    return rows[0].id;
  }
  async function openingBudget(developmentId, amounts) {
    const lines = [];
    for (const [code, amount] of Object.entries(amounts)) lines.push({ costCodeId: await codeId(code), amount: amount.toFixed(2) });
    const res = await request(app).post(`/api/developments/${developmentId}/budget-authority/events`).set('X-BuildLite-Client-Id', clientId)
      .send({ eventType: 'opening_budget', effectiveDate: '2026-11-01', reference: 'SSB-PE', reason: 'Site Start Budget (procurement eligibility test)', idempotencyKey: `pe-${run}-${++sequence}`, lines });
    assert.equal(res.status, 201, JSON.stringify(res.body));
  }
  const budgetFacts = async (developmentId) => (await pool.query(
    `SELECT (SELECT COUNT(*) FROM development_budget_events WHERE client_id = $1 AND development_id = $2)::int events,
            (SELECT COUNT(*) FROM development_budget_event_lines WHERE client_id = $1 AND development_id = $2)::int lines,
            (SELECT COALESCE(SUM(signed_amount), 0) FROM development_budget_event_lines WHERE client_id = $1 AND development_id = $2)::numeric::text total`,
    [clientId, developmentId])).rows[0];
  // The governed CVR engine on real sources and the real live Development Budget Authority document
  // (the document the Draft period live-evidence route passes), with no manual CVR inputs.
  async function liveCvr(development) {
    const ok = (value) => ({ loaded: true, ready: true, value });
    const sources = {
      development: ok({ id: development.id }), period: ok({ id: 'p-eligibility', periodKey: '2026-12', status: 'draft', version: 1 }),
      inputs: ok([]), purchaseOrders: ok(await loadPurchaseOrdersForCvr(clientId, development.id)),
      commercialEvents: ok(await listCommercialEvents(clientId, { developmentId: development.id })),
      variationOrders: ok(await listVariationOrderAuthorityFacts(pool, clientId, { developmentId: development.id })),
      certificates: ok([]), ledger: ok([]),
    };
    const developmentBudgetDocument = await liveBudgetDocument(pool, clientId, development.id);
    const candidate = await buildCvrCloseCandidate({
      clientId, developmentId: development.id, periodId: 'p-eligibility', loadSources: async () => ({ ok: true, sources }),
      variationExposureDocument: { items: [] }, developmentBudgetDocument,
      commercialHierarchyDocument: await require('../services/cvrCommercialHierarchySnapshot').liveDocument(pool, clientId),
    });
    assert.equal(candidate.ready, true, JSON.stringify(candidate.blockers || []));
    return { budgetDocument: developmentBudgetDocument, rows: Object.fromEntries(candidate.snapshot.rows.map((row) => [row.costCodeKey, row])) };
  }
  const pick = (row) => row && { committed: row.committed, originalBudget: row.originalBudget, currentBudget: row.currentBudget };

  test('PO decision 7 Dec: any active company code may be saved on single- and multi-code orders; no development prerequisite; invalid codes refused', async () => {
    const fixture = await groundworks(); // 5590 is an active company code outside this development
    const order = (development, lines, header = lines[0][0]) => ({
      type: 'S', supplierId: fixture.supplierId, supplierSnapshot: { id: fixture.supplierId, name: 'Grouping Contractor Ltd' },
      developmentId: development.id, costRef: { developmentId: development.id, costCode: header }, title: 'Procurement eligibility order',
      items: lines.map(([code, amount]) => ({ description: `Works ${code}`, uom: 'item', qty: 1, rate: amount, amount, costCode: code })), vatRateDefault: 0,
    });
    const post = async (body) => { const res = await request(app).post('/api/po').send(body); if (res.body?.poNumber) created.pos.push(res.body.poNumber); return res; };
    // Established development, code absent from it: accepted, with no onboarding.
    const absent = await post(order(fixture.development, [[label('5510'), 1000], [label('5590'), 500]]));
    assert.equal(absent.status, 201, JSON.stringify(absent.body));
    assert.deepEqual(absent.body.items.map((item) => item.costCode), [label('5510'), label('5590')]);
    // A development with no budget, CVR or orders: multi- and single-code orders accepted.
    const blank = await createDevelopment();
    const multi = await post(order(blank, [[label('5520'), 750], ['5590', 250]]));
    assert.equal(multi.status, 201, JSON.stringify(multi.body));
    const single = await post(order(blank, [[label('5590'), 300]]));
    assert.equal(single.status, 201, JSON.stringify(single.body));
    assert.equal((await pool.query('SELECT COUNT(*)::int n FROM cvr_periods WHERE client_id = $1 AND development_id = $2', [clientId, blank.id])).rows[0].n, 0, 'no CVR membership was created');
    assert.deepEqual(await budgetFacts(blank.id), { events: 0, lines: 0, total: '0' }, 'no budget was manufactured');
    // Active-code validation, canonical identity and tenant isolation are preserved.
    const missing = await post(order(fixture.development, [[label('5510'), 1000], ['9999 — Not a company code', 500]]));
    assert.equal(missing.status, 409, JSON.stringify(missing.body));
    assert.match(missing.body.message, /9999 is not in Company Cost Codes\. Choose an active Company Cost Code.*Nothing has been saved/);
    await extraCode(`PEIN${run}`, { active: false });
    const inactive = await post(order(fixture.development, [[label('5510'), 1000], [`PEIN${run}`, 500]]));
    assert.equal(inactive.status, 409, JSON.stringify(inactive.body));
    assert.match(inactive.body.message, new RegExp(`pein${run.toLowerCase()} is inactive in Company Cost Codes`));
    const foreignId = await extraCode(`PEOT${run}`, { tenant: otherTenantId });
    try {
      const foreign = await post(order(fixture.development, [[label('5510'), 1000], [`PEOT${run}`, 500]]));
      assert.equal(foreign.status, 409, 'another tenant\'s code is not a company code here');
      assert.match(foreign.body.message, new RegExp(`peot${run.toLowerCase()} is not in Company Cost Codes`));
    } finally { await pool.query('DELETE FROM cost_codes WHERE id = $1', [foreignId]); }
    // An amendment is validated the same way.
    const amended = await request(app).put(`/api/po/${absent.body.poNumber}`).send(order(fixture.development, [[label('5510'), 1000], ['9999', 500]]));
    assert.equal(amended.status, 409, JSON.stringify(amended.body));
    assert.deepEqual(stripCodes((await pool.query('SELECT payload FROM purchase_orders WHERE client_id = $1 AND po_number = $2', [clientId, absent.body.poNumber])).rows[0].payload), [label('5510'), label('5590')]);
  });
  const stripCodes = (payload) => payload.items.map((item) => item.costCode);

  test('PO closeout 7 Dec: Multiple cost codes are saved only on contractual subcontract orders; materials, plant and legacy-route orders are refused, single-code unchanged', async () => {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const order = (type, lines) => ({ type, supplierId, supplierSnapshot: { id: supplierId, name: 'Grouping Contractor Ltd' }, developmentId: development.id,
      costRef: { developmentId: development.id, costCode: lines[0][0] }, title: 'Allocation mode order', vatRateDefault: 0,
      items: lines.map(([code, amount]) => ({ description: `Works ${code}`, uom: 'item', qty: 1, rate: amount, amount, costCode: code })) });
    const post = async (body) => { const res = await request(app).post('/api/po').send(body); if (res.body?.poNumber) created.pos.push(res.body.poNumber); return res; };
    const split = [[label('5510'), 1000], [label('5520'), 500]];
    for (const type of ['M', 'P']) {
      const refused = await post(order(type, split));
      assert.equal(refused.status, 409, `${type}: ${JSON.stringify(refused.body)}`);
      assert.match(refused.body.message, /only on contractual subcontract orders.*Nothing has been saved/);
      assert.equal((await post(order(type, [[label('5510'), 1000], [label('5510'), 500]]))).status, 201, `${type} single-code multi-line unchanged`);
    }
    const contractual = await post(order('S', split));
    assert.equal(contractual.status, 201, JSON.stringify(contractual.body));
    await setActivation(false);
    try {
      const legacySave = await post(order('S', split));
      assert.equal(legacySave.status, 409, JSON.stringify(legacySave.body));
      // An existing split draft is not collapsed: amending it while it cannot be carried is refused.
      const amend = await request(app).put(`/api/po/${contractual.body.poNumber}`).send(order('S', split));
      assert.equal(amend.status, 409, JSON.stringify(amend.body));
      assert.deepEqual(stripCodes((await pool.query('SELECT payload FROM purchase_orders WHERE client_id = $1 AND po_number = $2', [clientId, contractual.body.poNumber])).rows[0].payload), [label('5510'), label('5520')]);
    } finally { await setActivation(true); }
  });

  test('PO decision 7 Dec: an approved multi-code commitment on codes outside the Site Start Budget is recognised in the CVR at zero original budget; the locked benchmark is unchanged', async () => {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    await openingBudget(development.id, { 5510: 100000, 5520: 50000 });
    const budgetBefore = await budgetFacts(development.id);
    assert.deepEqual(budgetBefore, { events: 1, lines: 2, total: '150000.00' });
    const before = await liveCvr(development);
    assert.deepEqual(pick(before.rows['5510']), { committed: 0, originalBudget: 100000, currentBudget: 100000 });
    assert.equal(before.rows['5590'], undefined);

    const po = await rawDraft(draftPo({ development, supplierId, lines: [{ costCode: label('5510'), amount: 20000, description: 'Roads' }, { costCode: label('5590'), amount: 8000, description: 'Attenuation tank' }] }));
    const submitted = await request(app).post(`/api/po/${po.poNumber}/request-approval`).send({});
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    const approved = await approveOrder(po.poNumber);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    created.packages.push(approved.body.contractPackage.packageId);
    const frozen = (await pool.query('SELECT cost_code_key, net_value FROM package_order_lines WHERE client_id = $1 AND po_number = $2 ORDER BY line_number', [clientId, po.poNumber])).rows
      .map((row) => [row.cost_code_key, Number(row.net_value)]);
    assert.deepEqual(frozen, [['5510', 20000], ['5590', 8000]], 'canonical frozen order lines');

    const after = await liveCvr(development);
    console.log('PE-CVR with Site Start Budget', JSON.stringify({ 5510: pick(after.rows['5510']), 5520: pick(after.rows['5520']), 5590: pick(after.rows['5590']) }));
    assert.deepEqual(pick(after.rows['5510']), { committed: 20000, originalBudget: 100000, currentBudget: 100000 });
    assert.deepEqual(pick(after.rows['5520']), { committed: 0, originalBudget: 50000, currentBudget: 50000 });
    assert.deepEqual(pick(after.rows['5590']), { committed: 8000, originalBudget: 0, currentBudget: 0 }, 'recognised at zero original budget');
    assert.deepEqual(await budgetFacts(development.id), budgetBefore, 'the Site Start Budget benchmark is not modified');
    assert.equal(after.budgetDocument.positions.some((position) => position.costCode === '5590'), false);
    // PO closeout 7 Dec: a row recognised only through the commitment takes the company master
    // description; a budget row keeps its budget description. Financial values are unchanged above.
    assert.equal(after.rows['5590'].description, 'Attenuation');
    assert.equal(after.rows['5510'].description, before.rows['5510'].description);
    assert.ok(after.rows['5510'].description);
  });

  test('PO decision 7 Dec: with no development budget a multi-code commitment is recognised and the budget stays unestablished; approval revalidates active codes', async () => {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    const po = await rawDraft(draftPo({ development, supplierId, lines: [{ costCode: label('5520'), amount: 1200 }, { costCode: '5590', amount: 300 }] }));
    assert.equal((await request(app).post(`/api/po/${po.poNumber}/request-approval`).send({})).status, 200);
    const approved = await approveOrder(po.poNumber);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    created.packages.push(approved.body.contractPackage.packageId);
    const cvrNow = await liveCvr(development);
    console.log('PE-CVR without budget', JSON.stringify({ budgetDocument: cvrNow.budgetDocument, 5520: pick(cvrNow.rows['5520']), 5590: pick(cvrNow.rows['5590']) }));
    assert.equal(cvrNow.budgetDocument, null, 'no Development Budget Authority exists');
    assert.deepEqual(pick(cvrNow.rows['5520']), { committed: 1200, originalBudget: null, currentBudget: null });
    assert.deepEqual(pick(cvrNow.rows['5590']), { committed: 300, originalBudget: null, currentBudget: null }, 'unestablished, not an approved zero budget');
    assert.deepEqual(await budgetFacts(development.id), { events: 0, lines: 0, total: '0' });

    // A code deactivated between submission and approval is refused at approval by the existing canonical
    // attribution gate (its reason keeps precedence); nothing recorded.
    await extraCode(`PEAP${run}`);
    const later = await rawDraft(draftPo({ development, supplierId, lines: [{ costCode: label('5520'), amount: 500 }, { costCode: `PEAP${run}`, amount: 100 }] }));
    assert.equal((await request(app).post(`/api/po/${later.poNumber}/request-approval`).send({})).status, 200);
    await pool.query('UPDATE cost_codes SET is_active = false WHERE client_id = $1 AND code = $2', [clientId, `PEAP${run}`]);
    const refused = await approveOrder(later.poNumber);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.reason, 'order-lines-not-attributable');
    assert.deepEqual(await commitmentEvidence(later.poNumber), nothingCommitted);

    // PO closeout 7 Dec: with activation off the legacy route commits the whole order to its header
    // code, so a multi-code subcontract order is refused at submission; the draft is kept unchanged.
    await setActivation(false);
    const legacyDev = await createDevelopment();
    const legacy = await rawDraft(draftPo({ development: legacyDev, supplierId, lines: [{ costCode: label('5510'), amount: 1000 }, { costCode: label('5590'), amount: 500 }] }));
    const legacySubmit = await request(app).post(`/api/po/${legacy.poNumber}/request-approval`).send({});
    assert.equal(legacySubmit.status, 409, JSON.stringify(legacySubmit.body));
    assert.equal(legacySubmit.body.reason, 'multi-code-not-supported');
    const legacyRow = (await pool.query('SELECT payload FROM purchase_orders WHERE client_id = $1 AND po_number = $2', [clientId, legacy.poNumber])).rows[0].payload;
    assert.equal(legacyRow.status, legacy.status);
    assert.deepEqual(stripCodes(legacyRow), [label('5510'), label('5590')], 'not collapsed');
    // A split order already pending on the legacy route (submitted before this rule) is not approved
    // into header-code attribution; it can still be rejected and amended. Nothing is rewritten.
    const pending = await rawDraft({ ...draftPo({ development: legacyDev, supplierId, lines: [{ costCode: label('5510'), amount: 700 }, { costCode: label('5590'), amount: 300 }] }), status: 'Issued', approval: { status: 'Pending', history: [] } });
    const pendingApprove = await approveOrder(pending.poNumber);
    assert.equal(pendingApprove.status, 409, JSON.stringify(pendingApprove.body));
    assert.equal(pendingApprove.body.reason, 'multi-code-not-supported');
    assert.deepEqual(await commitmentEvidence(pending.poNumber), nothingCommitted);
    const rejected = await request(app).post(`/api/po/${pending.poNumber}/approve`).send({ status: 'Rejected', note: 'Amend to a single cost code' });
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    await setActivation(true);
  });

  // ------------------------------------------------------------------ PO-001 Slice 7B
  // Workflow completion and release readiness: governed activation (S24), recovery attribution,
  // the S4 combined credit workflow, capability-aware rollback (S25) and the dormant branch.
  // Expected values are independent TEST-002 literals; nothing is derived from production code.
  const { buildCellId } = require('../services/paymentCertificateCellIdentity');
  const cellPct = (plotId, stageKey, thisCertificatePct, correctionReason) => ({ [buildCellId(plotId, stageKey)]: { plotId, stageKey, thisCertificatePct, ...(correctionReason ? { correctionReason } : {}) } });
  const cellQty = (itemId, thisCertificateQuantity, correctionReason) => ({ [buildCellId(`item:${itemId}`, 'whole')]: { plotId: `item:${itemId}`, stageKey: 'whole', thisCertificateQuantity, ...(correctionReason ? { correctionReason } : {}) } });
  const cellItemPct = (itemId, value, reason) => cellPct(`item:${itemId}`, 'whole', value, reason);
  const plotRange = (from, to, stageKey, value = 100, reason) => Object.assign({}, ...Array.from({ length: to - from + 1 }, (_, i) => cellPct(`plot-${from + i}`, stageKey, value, reason)));
  const mergeCells = (...entries) => Object.assign({}, ...entries);
  // The S12 production-shaped groundworks matrix: measured, percentage, plot-stage and staged items.
  const S12_MATRIX = Object.freeze({
    committedValue: 2000000,
    stages: ['Foundations', 'Oversites'], stageIds: ['st-found', 'st-over'], stageCostCodes: ['5110', '5120'],
    plots: Array.from({ length: 100 }, (_, index) => ({ id: `plot-${index + 1}`, label: `Plot ${index + 1}`, values: [5000, 4000] })),
    items: [
      { id: 'roads-base', label: 'Roads base course', basis: 'quantity', unit: 'm²', quantity: 5000, rate: 50, costCode: '5510' },
      { id: 'roads-wearing', label: 'Roads wearing course', basis: 'percent', value: 200000, costCode: '5510' },
      { id: 'sewers-foul', label: 'Sewers foul', basis: 'percent', value: 200000, costCode: '5520' },
      { id: 'sewers-storm', label: 'Sewers storm', basis: 'percent', value: 150000, costCode: '5520' },
      { id: 'drainage', label: 'Plot drainage', basis: 'stages', costCode: '5530', stages: [{ id: 'dr-1', label: 'First fix', value: 75000 }, { id: 'dr-2', label: 'Second fix', value: 75000 }] },
      { id: 'external', label: 'External works', basis: 'percent', value: 100000, costCode: '5571' },
      { id: 'topsoil', label: 'Topsoil', basis: 'quantity', unit: 'm³', quantity: 2500, rate: 20, costCode: '5580' },
    ],
  });
  async function saveCertificate(packageId, certificateId, body) {
    const current = await currentCert(packageId, certificateId);
    const res = await request(app).patch(base(packageId, certificateId)).send({ actor: 'slice-7b', version: current.version, ...body });
    assert.equal(res.status, 200, res.body?.message);
    return res.body;
  }
  const certificatePayload = async (id) => (await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1', [id])).rows[0].payload;
  const byCodeOf = (part, field = 'currentPence') => Object.fromEntries(part.lines.filter((line) => line[field] !== 0).map((line) => [line.costCodeKey, line[field] / 100]));
  const ceCreate = (fixture, body = {}) => request(app).post('/api/commercial-events').send({ developmentId: fixture.development.id, packageId: fixture.orderKey, eventType: 'contraCharge', category: 'design', responsibility: 'subcontractor', description: 'Sewer damage contra', value: -3000, financialTreatment: 'recoverableDeduction', ...body });
  const cePut = (event, body) => request(app).put(`/api/commercial-events/${event.id}`).send({ version: event.version, ...body });
  async function ceApprove(event) {
    const submitted = await request(app).post(`/api/commercial-events/${event.id}/submit`).send({});
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    const approved = await request(app).post(`/api/commercial-events/${event.id}/approve`).send({});
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return approved.body;
  }
  const recoveryLine = (event, amount) => ({ commercialEventId: event.id, lineType: 'recoveryDeduction', amountThisCertificate: amount, sourceEventNumber: event.eventNumber, sourceEventType: event.eventType, description: event.description });
  async function assessVa(packageId, certificateId, itemId, amount, basis) {
    const res = await request(app).post(`/api/packages/${packageId}/certificates/${certificateId}/variation-assessments`).send({ variationAccountItemId: itemId, currentAssessment: amount, basis });
    assert.ok([200, 201].includes(res.status), JSON.stringify(res.body));
    return (await pool.query("SELECT id FROM package_variation_account_certificate_assessments WHERE certificate_id=$1 AND variation_account_item_id=$2 AND status<>'withdrawn'", [certificateId, itemId])).rows[0].id;
  }
  const certifiedByCode = (candidate) => Object.fromEntries(candidate.snapshot.rows.filter((row) => row.certified).map((row) => [row.costCodeKey, row.certified]));
  const PACKAGE_DEFAULT = schedules.CE_CODE_PROVENANCE.packageDefault;

  // ---- S24 governed activation and suspension
  const principal = (overrides) => ({ ...auth(), roleKey: 'admin', displayName: 'Slice 7B Admin', ...overrides });
  const appFor = (overrides) => createApp({ authAdapter: createTestAuthAdapter(principal(overrides)) });
  const withoutManage = () => [...new Set(Object.values(PERMISSIONS))].filter((permission) => permission !== PERMISSIONS.COMPANY_SETTINGS_MANAGE);
  const activationEvents = async (tenant) => (await pool.query('SELECT id, enabled, actor, reason FROM package_contract_activation_events WHERE client_id=$1 ORDER BY id', [tenant])).rows;

  test('Slice 7B S24: activation is a permissioned, attributable, tenant-scoped server change; the client cannot establish it', async () => {
    await setActivation(false);
    const admin = appFor({});
    const qs = appFor({ roleKey: 'qs', displayName: 'Slice 7B QS', permissions: withoutManage() });
    const before = await activationEvents(clientId);

    // A user without company_settings.manage sees the state only and cannot change it.
    const qsRead = await request(qs).get('/api/packages/contract-activation');
    assert.equal(qsRead.status, 200);
    assert.deepEqual(qsRead.body, { enabled: false });
    const qsWrite = await request(qs).post('/api/packages/contract-activation').send({ enabled: true, reason: 'QS attempt' });
    assert.equal(qsWrite.status, 403, JSON.stringify(qsWrite.body));
    assert.deepEqual(await activationEvents(clientId), before, 'nothing recorded');

    // Validation: an explicit boolean and a reason are required.
    for (const [body, reason] of [[{ enabled: true }, 'activation-reason-required'], [{ enabled: 'yes', reason: 'x' }, 'activation-invalid'], [{ reason: 'x' }, 'activation-invalid']]) {
      const res = await request(admin).post('/api/packages/contract-activation').send(body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.equal(res.body.reason, reason);
    }
    assert.deepEqual(await activationEvents(clientId), before);

    // Activation: the actor is derived from authentication; forged body fields are ignored.
    const enabled = await request(admin).post('/api/packages/contract-activation').send({ enabled: true, reason: 'Slice 7B go-live rehearsal', actor: 'Forged Person', clientId: otherTenantId });
    assert.equal(enabled.status, 201, JSON.stringify(enabled.body));
    assert.equal(enabled.body.enabled, true);
    assert.deepEqual([enabled.body.history[0].enabled, enabled.body.history[0].reason], [true, 'Slice 7B go-live rehearsal']);
    assert.equal(enabled.body.history[0].actor, `Slice 7B Admin (user ${auth().userId}, role admin)`);
    assert.equal((await identity.getActivation(pool, clientId)).enabled, true);
    assert.equal((await identity.getActivation(pool, otherTenantId)).enabled, false, 'a body clientId cannot address another tenant');
    // An unchanged state records nothing.
    const again = await request(admin).post('/api/packages/contract-activation').send({ enabled: true, reason: 'Again' });
    assert.equal(again.status, 409);
    assert.equal(again.body.reason, 'activation-unchanged');
    assert.equal((await activationEvents(clientId)).length, before.length + 1);
    // The manager read carries the attributable history; the QS read does not.
    const managerRead = await request(admin).get('/api/packages/contract-activation');
    assert.equal(managerRead.body.canManage, true);
    assert.equal(managerRead.body.history[0].eventId, enabled.body.eventId);
    assert.deepEqual((await request(qs).get('/api/packages/contract-activation')).body, { enabled: true });

    // Tenant isolation: another tenant's administrator changes only that tenant.
    const other = appFor({ clientId: otherTenantId, displayName: 'Other Admin' });
    try {
      const otherEnabled = await request(other).post('/api/packages/contract-activation').send({ enabled: true, reason: 'Other tenant' });
      assert.equal(otherEnabled.status, 201, JSON.stringify(otherEnabled.body));
      assert.ok(otherEnabled.body.history.every((entry) => entry.reason !== 'Slice 7B go-live rehearsal'), 'no cross-tenant history');
      const suspendOther = await request(other).post('/api/packages/contract-activation').send({ enabled: false, reason: 'Other tenant off' });
      assert.equal(suspendOther.status, 201);
      assert.equal((await identity.getActivation(pool, clientId)).enabled, true, 'this tenant unchanged');
    } finally {
      await withTransaction(async (db) => { await db.query('SET LOCAL session_replication_role = replica'); await db.query('DELETE FROM package_contract_activation_events WHERE client_id=$1', [otherTenantId]); await db.query('DELETE FROM authorization_action_audit WHERE client_id=$1', [otherTenantId]); });
    }
    // The events are append-only evidence.
    await assert.rejects(pool.query('UPDATE package_contract_activation_events SET reason=$2 WHERE id=$1', [enabled.body.eventId, 'rewritten']));
    await assert.rejects(pool.query('DELETE FROM package_contract_activation_events WHERE id=$1', [enabled.body.eventId]));
  });

  test('Slice 7B S24: suspension stops new accounts and joins without fallback, keeps existing accounts interpretable and erases nothing; reactivation resumes', async () => {
    const admin = appFor({});
    const fixture = await groundworks();
    const dev = fixture.development;
    const joinBody = { contractPackage: { joinPackageId: fixture.packageId, reason: 'Additional groundworks scope' } };
    // A new single-code contractual account submitted while enabled, pending approval.
    const pendingNew = await rawDraft(draftPo({ development: dev, supplierId: fixture.supplierId, lines: [{ costCode: label('5520'), amount: 12000 }] }));
    assert.equal((await request(app).post(`/api/po/${pendingNew.poNumber}/request-approval`).send({})).status, 200);
    const beforeCounts = await counts(fixture.packageId);
    const memberships = async () => Number((await pool.query('SELECT COUNT(*) n FROM package_contract_memberships WHERE client_id=$1', [clientId])).rows[0].n);
    const beforeMemberships = await memberships();

    const suspended = await request(admin).post('/api/packages/contract-activation').send({ enabled: false, reason: 'Suspended pending review' });
    assert.equal(suspended.status, 201, JSON.stringify(suspended.body));

    // No legacy fallback for a contract-intent order; it stays pending with nothing recorded.
    const refused = await approveOrder(pendingNew.poNumber);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.reason, 'contract-activation-off');
    assert.deepEqual(await commitmentEvidence(pendingNew.poNumber), nothingCommitted);
    // Joins are refused at submission.
    const join = await rawDraft(draftPo({ development: dev, supplierId: fixture.supplierId, lines: [{ costCode: label('5580'), amount: 60000 }, { costCode: label('5571'), amount: 15000 }] }));
    const joinSubmit = await request(app).post(`/api/po/${join.poNumber}/request-approval`).send(joinBody);
    assert.equal(joinSubmit.status, 409, JSON.stringify(joinSubmit.body));
    assert.equal(joinSubmit.body.reason, 'contract-activation-off');
    assert.equal(await memberships(), beforeMemberships, 'no membership added');

    // The existing account remains interpretable and workable: identity, codes, groups, certificates.
    assert.equal((await pool.query('SELECT identity_basis FROM packages WHERE id=$1', [fixture.packageId])).rows[0].identity_basis, 'contract', 'suspension erases nothing');
    const account = await request(app).get(`/api/packages/${fixture.packageId}/account-cost-codes`);
    assert.deepEqual([account.body.contract, account.body.multiCode, account.body.codes.length], [true, true, 7]);
    assert.deepEqual(await counts(fixture.packageId), beforeCounts);
    const group = await groupSave({ packageId: fixture.packageId, description: 'Existing account variation', reason: 'QS', lines: [{ key: 'a', costCodeId: await codeId('5510'), qsForecast: 1000 }, { key: 'b', costCodeId: await codeId('5520'), qsForecast: 500 }] });
    assert.equal(group.status, 201, JSON.stringify(group.body));
    const cert = await draftCertificate(fixture.packageId);
    assert.ok(cert.id);

    // Reactivation: the same pending order now approves as a contractual account.
    const reactivated = await request(admin).post('/api/packages/contract-activation').send({ enabled: true, reason: 'Review complete' });
    assert.equal(reactivated.status, 201);
    assert.deepEqual(reactivated.body.history.slice(0, 2).map((entry) => [entry.enabled, entry.reason]), [[true, 'Review complete'], [false, 'Suspended pending review']]);
    const approved = await approveOrder(pendingNew.poNumber);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    created.packages.push(approved.body.contractPackage.packageId);
    assert.equal(approved.body.contractPackage.role, 'governing');
  });

  test('Slice 7B §7: the dormant VO payment-discovered regularisation branch remains unreachable', () => {
    const fs = require('fs');
    const path = require('path');
    const routesDir = path.join(__dirname, '../routes');
    const callers = fs.readdirSync(routesDir).filter((file) => file.endsWith('.js') && fs.readFileSync(path.join(routesDir, file), 'utf8').includes('linkPaymentDiscoveredRegularisation'));
    assert.deepEqual(callers, [], 'no route exposes the regularisation service');
    const manifest = fs.readFileSync(path.join(__dirname, '../auth/routePermissionManifest.js'), 'utf8');
    assert.equal(/regulari[sz]/i.test(manifest), false, 'no permissioned route for regularisation');
  });

  // ---- Governed recovery attribution
  test('Slice 7B recovery attribution: a multi-code account needs a deliberate code among its own codes; the display code is never assumed; S17 by code', async () => {
    const expected = expectedFor('S17');
    const fixture = await groundworks({ matrix: S12_MATRIX });
    const account = await request(app).get(`/api/packages/${fixture.packageId}/account-cost-codes`);
    assert.equal(account.status, 200, JSON.stringify(account.body));
    assert.deepEqual([account.body.contract, account.body.multiCode], [true, true]);
    assert.deepEqual(account.body.codes.map((code) => code.code), ['5110', '5120', '5510', '5520', '5530', '5571', '5580']);
    const displayCode = (await pool.query('SELECT cost_code FROM packages WHERE id=$1', [fixture.packageId])).rows[0].cost_code;
    assert.ok(displayCode, 'the package has a display code');

    // Unselected: no code is recorded (never the display code); resending the display code is not a selection.
    const unselected = await ceCreate(fixture, { description: 'Uncoded contra' });
    assert.equal(unselected.status, 201, JSON.stringify(unselected.body));
    assert.deepEqual([unselected.body.costCode, unselected.body.costCodeSelection.provenance], ['', PACKAGE_DEFAULT]);
    const resent = await ceCreate(fixture, { description: 'Display code resent', costCode: displayCode });
    assert.equal(resent.status, 201, JSON.stringify(resent.body));
    assert.deepEqual([resent.body.costCode, resent.body.costCodeSelection.provenance], ['', PACKAGE_DEFAULT]);
    const edited = await cePut(resent.body, { description: 'Sewer damage contra (edited)', costCode: displayCode, value: -3000 });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.costCode, '');
    assert.notEqual(edited.body.costCodeSelection.provenance, 'explicit');
    // A company code outside this account is refused on create and edit; nothing is saved.
    const outside = await ceCreate(fixture, { selectCostCode: '5590' });
    assert.equal(outside.status, 409, JSON.stringify(outside.body));
    assert.match(outside.body.message, /5590 is not one of this subcontract account's cost codes\. Select one of: .*5520/);
    const outsideEdit = await cePut(edited.body, { selectCostCode: '5590' });
    assert.equal(outsideEdit.status, 409);
    assert.equal((await request(app).get(`/api/commercial-events/${edited.body.id}`)).body.costCode, '');
    // A deliberate selection among the account codes.
    const selected = await cePut(edited.body, { selectCostCode: label('5520') });
    assert.equal(selected.status, 200, JSON.stringify(selected.body));
    assert.deepEqual([selected.body.costCodeSelection.provenance, selected.body.costCodeSelection.costCodeKey], ['explicit', '5520']);
    const governed = await ceApprove(selected.body);
    // Product Owner decision B: an unselected multi-code recovery may stay a Draft but cannot be
    // submitted (or approved); nothing changes.
    const unsubmitted = await request(app).post(`/api/commercial-events/${unselected.body.id}/submit`).send({});
    assert.equal(unsubmitted.status, 409, JSON.stringify(unsubmitted.body));
    assert.equal(unsubmitted.body.code, 'commercial-event-cost-code-required');
    assert.match(unsubmitted.body.message, /recovery is on a multi-code subcontract account and has no selected cost code, so it cannot be submitted for approval/);
    assert.deepEqual((await pool.query('SELECT status, version FROM commercial_events WHERE id=$1', [unselected.body.id])).rows[0], { status: 'draft', version: unselected.body.version });
    // The certification-stage safeguard is retained for an approved recovery that predates the
    // gate (simulated exactly as approval records it: status and recovery status only).
    await pool.query("UPDATE commercial_events SET status='approved', recovery_status='outstanding' WHERE id=$1", [unselected.body.id]);
    const unattributed = (await request(app).get(`/api/commercial-events/${unselected.body.id}`)).body;

    // The unattributed recovery blocks certificate submission; the governed one locks with the S17 figures.
    const progress = mergeCells(cellQty('roads-base', 1200), cellItemPct('sewers-foul', 20));
    const cert = await draftCertificate(fixture.packageId);
    const blocked = await saveCertificate(fixture.packageId, cert.id, { progress, commercialLines: [recoveryLine(unattributed, expected.recovery)] });
    assert.equal(blocked.costCodeAttribution.recovery.reconciled, false);
    const refused = await request(app).post(`${base(fixture.packageId, cert.id)}/submit`).send({ actor: 'slice-7b', version: blocked.version });
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.reason, 'certificate-attribution-incomplete');
    await saveCertificate(fixture.packageId, cert.id, { progress, commercialLines: [recoveryLine(governed, expected.recovery)] });
    await submitCertificate(fixture.packageId, cert.id);
    // Presentation: the Payment Approval queue never labels a multi-code account with its one display code.
    const ACCOUNT_LABEL = 'Subcontract account spanning 7 cost codes: 5110, 5120, 5510, 5520, 5530, 5571, 5580';
    const queue = await request(appFor({})).get('/api/payment-authority/queue');
    assert.equal(queue.status, 200, JSON.stringify(queue.body));
    const queued = queue.body.items.find((item) => item.certificateId === cert.id);
    assert.ok(queued, `the submitted certificate is queued: ${JSON.stringify(queue.body.items.map((item) => [item.certificateId, item.packageTrade]))}`);
    assert.equal(queued.packageTrade, ACCOUNT_LABEL);
    const locked = await lockCertificate(fixture.packageId, cert.id);
    // ...nor does the certificate document header; the per-code schedule is kept.
    const { buildPaymentCertificateRenderPayload } = require('../services/paymentCertificateDocumentPayload');
    const rendered = await buildPaymentCertificateRenderPayload(pool, { id: clientId }, fixture.packageId, locked.id);
    assert.equal(rendered.ok, true, JSON.stringify(rendered));
    assert.equal(rendered.renderPayload.presentation.package.costCode, ACCOUNT_LABEL);
    assert.notEqual(rendered.renderPayload.presentation.package.costCode, displayCode);
    // The recovery line on the document names its source event (stored as sourceEventNumber).
    const documentRecovery = rendered.renderPayload.commercialLines.find((line) => line.amount < 0);
    assert.ok(documentRecovery, 'the document lists the recovery deduction');
    assert.equal(documentRecovery.reference, governed.eventNumber);
    assert.deepEqual([locked.grossValue, locked.recoverySigned, locked.retention, locked.netValue], [expected.gross, expected.recovery, expected.retention, expected.netBeforeVat]);
    const frozen = (await certificatePayload(locked.id)).valuationSnapshot.costCodeAttribution;
    assert.deepEqual(byCodeOf(frozen.gross), expected.grossByCode);
    assert.deepEqual(byCodeOf(frozen.recovery), expected.recoveryByCode);
    assert.deepEqual(byCodeOf(frozen.combined), expected.combinedByCode);
    assert.deepEqual(certifiedByCode(await cvr(fixture.development, { requireReady: false })), expected.combinedByCode);
  });

  test('Slice 7B recovery attribution: linked recoveries need a selection on a multi-code account; single-code and legacy keep their established behaviour', async () => {
    const fixture = await groundworks();
    const originOrder = await approvePo(draftPo({ development: fixture.development, supplierId: await createSupplier(), lines: [{ costCode: label('5510'), amount: 50000, description: 'Kerbs' }] }));
    created.packages.push(originOrder.contractPackage.packageId);
    const originFixture = { development: fixture.development, orderKey: originOrder.contractPackage.orderKey };
    const origin = async () => {
      const res = await ceCreate(originFixture, { eventType: 'variation', category: 'design', responsibility: 'employer', value: 5000, financialTreatment: 'contractAmendment', description: 'Damage', potentialContraCharge: true });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      return ceApprove(res.body);
    };
    const link = (event, body) => request(app).post(`/api/commercial-events/${event.id}/create-linked-recovery`).send({ recoveryPackageId: fixture.orderKey, ...body });
    const none = await link(await origin(), {});
    assert.equal(none.status, 201, JSON.stringify(none.body));
    assert.deepEqual([none.body.recovery.costCode, none.body.recovery.costCodeSelection.provenance], ['', PACKAGE_DEFAULT]);
    const outside = await link(await origin(), { costCode: label('5590') });
    assert.equal(outside.status, 409, JSON.stringify(outside.body));
    assert.match(outside.body.message, /not one of this subcontract account's cost codes/);
    const valid = await link(await origin(), { costCode: label('5530') });
    assert.equal(valid.status, 201, JSON.stringify(valid.body));
    assert.deepEqual([valid.body.recovery.costCodeSelection.provenance, valid.body.recovery.costCodeSelection.costCodeKey], ['explicit', '5530']);

    // Single-code contractual account: the one order code is the governed code (unchanged).
    const singleAccount = await request(app).get(`/api/packages/${originOrder.contractPackage.packageId}/account-cost-codes`);
    assert.deepEqual([singleAccount.body.contract, singleAccount.body.multiCode], [true, false]);
    const single = await ceCreate(originFixture, { description: 'Single-code contra' });
    assert.equal(single.status, 201, JSON.stringify(single.body));
    assert.notEqual(single.body.costCode, '', 'a single-code recovery keeps the package code');

    // Legacy packages are not contractual accounts and are unchanged.
    const legacy = await legacyPackage();
    const legacyAccount = await request(app).get(`/api/packages/${legacy.packageId}/account-cost-codes`);
    assert.deepEqual([legacyAccount.body.contract, legacyAccount.body.multiCode, legacyAccount.body.codes], [false, false, []]);
    await setActivation(true);
  });

  test('Slice 7B PO decisions B/C: submission and approval need governed attribution on a multi-code account; non-recovery events use any active company code; single-code is unchanged', async () => {
    const fixture = await groundworks();
    const submit = (event) => request(app).post(`/api/commercial-events/${event.id}/submit`).send({});
    const contractChange = (body = {}) => request(app).post('/api/commercial-events').send({ developmentId: fixture.development.id, packageId: fixture.orderKey, eventType: 'variation', category: 'design', responsibility: 'employer', description: 'Instructed change', value: 4000, financialTreatment: 'contractAmendment', ...body });
    const displayCode = (await pool.query('SELECT cost_code FROM packages WHERE id=$1', [fixture.packageId])).rows[0].cost_code;

    // A non-recovery event without a selection records no silent display code and cannot be submitted.
    const uncoded = await contractChange({ costCode: displayCode });
    assert.equal(uncoded.status, 201, JSON.stringify(uncoded.body));
    assert.equal(uncoded.body.costCode, '', 'no silent display code');
    const refused = await submit(uncoded.body);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'commercial-event-cost-code-required');
    assert.match(refused.body.message, /select the development cost code it belongs to/);
    // PO decision 14 Dec 2026: an active company code outside the development is accepted on create and
    // edit with no onboarding (superseding the Slice 7A rule) — not the narrower recovery account rule.
    const outside = await contractChange({ selectCostCode: '5590' });
    assert.equal(outside.status, 201, JSON.stringify(outside.body));
    const ceAccount = await request(app).get(`/api/packages/${fixture.packageId}/account-cost-codes`);
    assert.ok(ceAccount.body.variationCodes.some((code) => code.code === '5590' && !code.orderLine), 'offered with the other company cost codes');
    assert.ok(!ceAccount.body.codes.some((code) => code.code === '5590'), 'recovery codes stay the account codes');
    // An inactive code is still refused, and nothing is saved.
    const inactive = (await pool.query("INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, $2, 'Retired code', false) RETURNING id", [clientId, `IX${Date.now()}`])).rows[0];
    const retired = await cePut(uncoded.body, { selectCostCode: (await pool.query('SELECT code FROM cost_codes WHERE id=$1', [inactive.id])).rows[0].code });
    await pool.query('DELETE FROM cost_codes WHERE id=$1', [inactive.id]);
    assert.equal(retired.status, 400, JSON.stringify(retired.body));
    assert.match(retired.body.message, /is not an active cost code/);
    const established = await cePut(uncoded.body, { selectCostCode: label('5590') });
    assert.equal(established.status, 200, JSON.stringify(established.body));
    assert.deepEqual([established.body.costCodeSelection.provenance, established.body.costCodeSelection.costCodeKey], ['explicit', '5590']);
    const submitted = await submit(established.body);
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    // Approval re-checks: a submitted event whose selection was lost (pre-7B data) cannot be approved.
    const lost = await contractChange({ selectCostCode: label('5520') });
    assert.equal(lost.status, 201, JSON.stringify(lost.body));
    const lostSubmitted = await submit(lost.body);
    assert.equal(lostSubmitted.status, 200, JSON.stringify(lostSubmitted.body));
    await pool.query("UPDATE commercial_events SET cost_code='', payload=payload - 'costCodeSelection' WHERE id=$1", [lost.body.id]);
    const notApproved = await request(app).post(`/api/commercial-events/${lost.body.id}/approve`).send({});
    assert.equal(notApproved.status, 409, JSON.stringify(notApproved.body));
    assert.equal(notApproved.body.code, 'commercial-event-cost-code-required');
    assert.match(notApproved.body.message, /cannot be approved/);
    assert.equal((await pool.query('SELECT status FROM commercial_events WHERE id=$1', [lost.body.id])).rows[0].status, 'submitted');
    const approved = await request(app).post(`/api/commercial-events/${submitted.body.id}/approve`).send({});
    assert.equal(approved.status, 200, JSON.stringify(approved.body));

    // The non-recovery picker offers every active company code; approving an event on 5590 never
    // silently adds 5590 to the development's established codes (no budget or CVR membership).
    const account = await request(app).get(`/api/packages/${fixture.packageId}/account-cost-codes`);
    assert.ok(account.body.variationCodes.some((code) => code.code === '5590'));
    assert.ok(!account.body.developmentCodes.some((code) => code.code === '5590'));

    // Single-code contractual account: unchanged — the order code is used and submission needs no selection.
    const single = await approvePo(draftPo({ development: fixture.development, supplierId: await createSupplier(), lines: [{ costCode: label('5510'), amount: 20000, description: 'Kerbs' }] }));
    created.packages.push(single.contractPackage.packageId);
    const singleEvent = await request(app).post('/api/commercial-events').send({ developmentId: fixture.development.id, packageId: single.contractPackage.orderKey, eventType: 'variation', category: 'design', responsibility: 'employer', description: 'Single-code change', value: 1500, financialTreatment: 'contractAmendment' });
    assert.equal(singleEvent.status, 201, JSON.stringify(singleEvent.body));
    assert.notEqual(singleEvent.body.costCode, '');
    assert.equal((await submit(singleEvent.body)).status, 200);
    // Grouping across cost codes is offered only on the multi-code account.
    assert.equal((await groupList(fixture.packageId)).multiCodeAccount, true);
    const singleGroups = await groupList(single.contractPackage.packageId);
    assert.deepEqual([singleGroups.groupingAvailable, singleGroups.multiCodeAccount], [true, false]);
  });

  test('Slice 7B PO decision A: only genuinely administrative roles hold company_settings.manage (activation authority)', async () => {
    const holders = (await pool.query("SELECT r.key FROM roles r JOIN role_permissions rp ON rp.role_id=r.id WHERE rp.permission_key='company_settings.manage' ORDER BY r.key")).rows.map((row) => row.key);
    assert.deepEqual(holders, ['admin', 'commercial_director']);
    for (const role of ['commercial_manager', 'qs', 'buyer', 'finance', 'site']) assert.ok(!holders.includes(role), `${role} must not confer activation authority`);
  });

  // ---- TEST-002 S4: certificate 3 with credit and signed correction (and its continuation)
  test('Slice 7B S4: signed correction, VA credit with PA retirement, ordered restoration without duplicate consumption, then recovery and formal authority', async () => {
    const S2 = expectedFor('S2');
    const S3 = expectedFor('S3');
    const S4 = expectedFor('S4');
    const fixture = await groundworks({ matrix: S12_MATRIX });
    const pkg = fixture.packageId;
    const va1 = (await vaCreate(pkg, { description: 'Additional kerb line', qsForecast: 4000, costCodeId: await codeId('5510') })).body.item;
    const va2 = (await vaCreate(pkg, { description: 'Sewer diversion', qsForecast: 8500, costCodeId: await codeId('5520') })).body.item;
    assert.deepEqual([va1.reference, va2.reference], ['VA-0001', 'VA-0002']);

    // Certificate 1 (S2): roads 1,800 m², foul 35%, foundations plots 1–10.
    const c1 = await draftCertificate(pkg);
    await saveCertificate(pkg, c1.id, { progress: mergeCells(cellQty('roads-base', 1800), cellItemPct('sewers-foul', 35), plotRange(1, 10, 'st-found')) });
    await submitCertificate(pkg, c1.id);
    const l1 = await lockCertificate(pkg, c1.id);
    assert.deepEqual([l1.grossValue, l1.retention, l1.netValue], [S2.gross, S2.retention, S2.netBeforeVat]);
    assert.deepEqual(byCodeOf((await certificatePayload(c1.id)).valuationSnapshot.costCodeAttribution.gross), S2.grossByCode);

    // Certificate 2 (S3): ordered £345,000 plus VA-0002 £6,000 under exceptional Payment Authority.
    const c2 = await draftCertificate(pkg);
    await saveCertificate(pkg, c2.id, { progress: mergeCells(cellQty('roads-base', 1200), cellItemPct('roads-wearing', 25), cellItemPct('sewers-foul', 40), plotRange(11, 25, 'st-found'), plotRange(1, 20, 'st-over')) });
    const a2 = await assessVa(pkg, c2.id, va2.id, 6000, 'Sewer diversion 70% complete');
    await submitCertificate(pkg, c2.id);
    await approveWithAuthority(pkg, c2.id, [{ assessmentId: a2, newCommercialAuthority: 6000, exceptionalAuthorityDecision: 'approve', exceptionalAuthorityReason: 'Verified diversion works; instruction outstanding', basis: 'Current', supportUsages: [] }]);
    const l2 = await currentCert(pkg, c2.id);
    assert.equal(l2.status, 'locked');
    assert.deepEqual([l2.grossValue, l2.retention, l2.netValue], [S3.gross, S3.retention, S3.netBeforeVat]);
    assert.deepEqual(byCodeOf((await certificatePayload(c2.id)).valuationSnapshot.costCodeAttribution.gross), S3.grossByCode);
    assert.equal(l1.grossValue + l2.grossValue, S3.cumulativeGross);
    assert.equal(l1.retention + l2.retention, S3.cumulativeRetention);

    // Certificate 3 (S4): roads +1,200 m², foundations plot 25 −1 (governed correction), oversites
    // plots 21–37, drainage first fix 40%, VA-0002 credit −£2,000 retiring Payment Authority.
    const c3 = await draftCertificate(pkg);
    const noReason = await request(app).patch(base(pkg, c3.id)).send({ actor: 'slice-7b', version: c3.version, progress: cellPct('plot-25', 'st-found', -100) });
    assert.equal(noReason.status, 400, 'a correction needs a reason');
    await saveCertificate(pkg, c3.id, { progress: mergeCells(cellQty('roads-base', 1200), cellPct('plot-25', 'st-found', -100, 'Plot 25 foundations failed inspection'), plotRange(21, 37, 'st-over'), cellPct('item:drainage', 'dr-1', 40)) });
    const a3 = await assessVa(pkg, c3.id, va2.id, -2000, 'Over-assessed diversion');
    await submitCertificate(pkg, c3.id);
    await approveWithAuthority(pkg, c3.id, [{ assessmentId: a3, newCommercialAuthority: 0, basis: 'Credit', supportUsages: [] }]);
    const l3 = await currentCert(pkg, c3.id);
    assert.equal(l3.status, 'locked');
    assert.deepEqual([l3.grossValue, l3.retention, l3.netValue], [S4.gross, S4.retention, S4.netBeforeVat]);
    const frozen3 = (await certificatePayload(c3.id)).valuationSnapshot.costCodeAttribution;
    assert.deepEqual(byCodeOf(frozen3.gross), S4.grossByCode);
    assert.deepEqual(byCodeOf(frozen3.gross, 'cumulativePence'), S4.cumulativeByCode);
    assert.deepEqual(byCodeOf(frozen3.gross, 'previousPence'), { 5510: 200000, 5520: 156000, 5110: 125000, 5120: 80000 });
    assert.equal(l1.grossValue + l2.grossValue + l3.grossValue, S4.cumulativeGross);
    assert.equal(l1.retention + l2.retention + l3.retention, S4.cumulativeRetention);
    // Retirement affects only VA-0002; effective PA 6,000 − 2,000 = 4,000.
    const authority = require('../services/variationAccountAuthorityRepository');
    assert.equal((await authority.getProjection(clientId, va2.id, auth())).effectivePaymentAuthority, 4000);
    const retirements = (await pool.query("SELECT variation_account_item_id, signed_allocated_amount FROM package_variation_account_authority_allocations WHERE client_id=$1 AND package_id=$2 AND allocation_kind='credit_retirement'", [clientId, pkg])).rows;
    assert.deepEqual(retirements.map((row) => [row.variation_account_item_id, Number(row.signed_allocated_amount)]), [[va2.id, -2000]]);
    // The governed correction restores ordered authority once (−£5,000), never as an unsupported credit.
    const source3 = (await certificatePayload(c3.id)).sourceAuthoritySnapshot;
    assert.deepEqual([source3.orderedProgressCorrectionGross, source3.orderedWorkUnsupportedCreditGross, source3.priorOrderedWorkCertifiedPositive], [-5000, 0, 555000]);

    // Certificate 4 (continuation, independent literals): plot 25 foundations genuinely restored
    // +£5,000 (5110); VA-0001 £4,000 under formal VO authority (5510); governed recovery −£3,000
    // (5520). Gross £9,000; retention £450; net £9,000 − £450 − £3,000 = £5,550.
    const vo = await issuedVo(fixture, [{ code: '5510', value: 4000 }]);
    assert.equal((await allocateVo(va1.id, vo.lines[0].id, 4000)).status, 201);
    const recoveryRes = await ceCreate(fixture, { description: 'Sewer jetting contra', selectCostCode: '5520' });
    assert.equal(recoveryRes.status, 201, JSON.stringify(recoveryRes.body));
    const recovery = await ceApprove(recoveryRes.body);
    const c4 = await draftCertificate(pkg);
    await saveCertificate(pkg, c4.id, { progress: cellPct('plot-25', 'st-found', 100), commercialLines: [recoveryLine(recovery, -3000)] });
    await assessVa(pkg, c4.id, va1.id, 4000, 'Kerb line complete');
    await submitCertificate(pkg, c4.id);
    await lockCertificate(pkg, c4.id);
    // The source-authority snapshot is captured at lock.
    const source4 = (await certificatePayload(c4.id)).sourceAuthoritySnapshot;
    assert.deepEqual([source4.priorOrderedWorkCertifiedPositive, source4.priorOrderedProgressCorrectionsRestored, source4.orderedWorkPositiveGross, source4.orderedWorkExcessGross], [708000, 5000, 5000, 0],
      'restoration consumes ordered authority once; the correction is not restored twice');
    const l4 = await currentCert(pkg, c4.id);
    assert.deepEqual([l4.grossValue, l4.recoverySigned, l4.retention, l4.netValue], [9000, -3000, 450, 5550]);
    const frozen4 = (await certificatePayload(c4.id)).valuationSnapshot.costCodeAttribution;
    assert.deepEqual(byCodeOf(frozen4.gross), { 5110: 5000, 5510: 4000 });
    assert.deepEqual(byCodeOf(frozen4.recovery), { 5520: -3000 });
    assert.deepEqual(byCodeOf(frozen4.combined, 'cumulativePence'), { 5510: 264000, 5520: 151000, 5110: 125000, 5120: 148000, 5530: 30000 });
    const p1 = await authority.getProjection(clientId, va1.id, auth());
    assert.deepEqual([p1.effectiveVoAuthority, p1.effectivePaymentAuthority], [4000, 0]);
    assert.equal((await authority.getProjection(clientId, va2.id, auth())).effectivePaymentAuthority, 4000, 'no further retirement');
    // CVR certified by code adopts the combined cumulative position.
    assert.deepEqual(certifiedByCode(await cvr(fixture.development, { requireReady: false })), { 5510: 264000, 5520: 151000, 5110: 125000, 5120: 148000, 5530: 30000 });
  });

  // ---- TEST-002 S25: capability-aware rollback through 079
  test('Slice 7B S25: rollback to 068a935 is supported only before any PO-001 capability is persisted; refused with reasons after; tenant-scoped; read-only', async () => {
    const rollback = require('../services/po001RollbackCompatibility');
    const readOnly = async (options) => {
      const db = await pool.connect();
      try { await db.query('BEGIN READ ONLY'); return await rollback.assessRollbackCompatibility(db, options); }
      finally { await db.query('ROLLBACK').catch(() => {}); db.release(); }
    };
    const baseline = (report) => report.targets.find((target) => target.ref === '068a935');
    const release = (report) => report.targets.find((target) => target.ref === 'po001-slice7-release');
    const clean = await readOnly({ clientId: otherTenantId });
    assert.deepEqual(clean.schemaMigrationsPresent, ['076', '077', '078', '079']);
    assert.ok(clean.capabilities.every((capability) => capability.count === 0));
    assert.deepEqual([baseline(clean).supported, baseline(clean).mode], [true, 'application_rollback_before_capability_use']);
    assert.equal(clean.databaseRecovery.routine, false);

    const fixture = await groundworks({ matrix: S12_MATRIX });
    const saved = await groupSave({ packageId: fixture.packageId, description: 'CV', reason: 'QS', lines: [{ key: 'a', costCodeId: await codeId('5510'), qsForecast: 100 }, { key: 'b', costCodeId: await codeId('5520'), qsForecast: 50 }] });
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const cert = await draftCertificate(fixture.packageId);
    await saveCertificate(fixture.packageId, cert.id, { progress: cellQty('roads-base', 100) });
    await submitCertificate(fixture.packageId, cert.id);
    await lockCertificate(fixture.packageId, cert.id);
    const used = await readOnly({ clientId });
    const inUse = Object.fromEntries(used.capabilities.map((capability) => [capability.key, capability.inUse]));
    for (const key of ['contract_packages', 'frozen_order_lines', 'mixed_valuation_matrices', 'cumulative_entitlement_certificates', 'frozen_certificate_attribution', 'variation_groups', 'governed_allocation_lines']) assert.equal(inUse[key], true, key);
    assert.deepEqual([baseline(used).supported, baseline(used).mode], [false, 'refused']);
    assert.ok(baseline(used).reasons.some((reason) => /Contractual package identities/.test(reason)));
    assert.ok(baseline(used).reasons.some((reason) => /cumulative_entitlement_v1/.test(reason)));
    assert.deepEqual([release(used).supported, release(used).mode], [true, 'current_or_forward_corrective_release']);
    // Tenant scope: the other tenant is still clean.
    assert.ok((await readOnly({ clientId: otherTenantId })).capabilities.every((capability) => capability.count === 0));
  });

  // ---- Codex P2 (Slice 7B review): S25 must include persisted activation state and history
  test('Codex P2: rollback to 068a935 is activation-aware (enabled refuses; suspended history explicit), database-wide and fails closed', async () => {
    const rollback = require('../services/po001RollbackCompatibility');
    const readOnly = async (options, wrap = (db) => db) => {
      const db = await pool.connect();
      try { await db.query('BEGIN READ ONLY'); return await rollback.assessRollbackCompatibility(wrap(db), options); }
      finally { await db.query('ROLLBACK').catch(() => {}); db.release(); }
    };
    const baseline = (report) => report.targets.find((target) => target.ref === '068a935');
    const release = (report) => report.targets.find((target) => target.ref === 'po001-slice7-release');
    const activate = (tenant, enabled) => withTransaction((db) => identity.recordActivation(db, tenant, { enabled, actor: 'codex-p2-test', reason: enabled ? 'Codex P2 activation' : 'Codex P2 suspension' }));
    const thirdTenant = (await pool.query('INSERT INTO clients (code, name, is_active) VALUES ($1, $2, false) RETURNING id', [`C6-THIRD-${run}`, 'Third tenant (Codex P2 test)'])).rows[0].id;
    try {
      // Never activated, no capability: application rollback before capability use.
      const never = await readOnly({ clientId: otherTenantId });
      assert.deepEqual([baseline(never).supported, baseline(never).mode], [true, 'application_rollback_before_capability_use']);
      assert.deepEqual(never.activation.tenants, []);
      assert.equal(never.deploymentDecision, false);
      assert.ok(baseline(never).reasons.some((reason) => /review evidence only/.test(reason)));

      // Codex reproduction: a clean tenant with activation enabled and no capability was reported as supporting rollback.
      await activate(otherTenantId, true);
      const enabled = await readOnly({ clientId: otherTenantId });
      assert.ok(enabled.capabilities.every((capability) => capability.count === 0));
      assert.deepEqual([baseline(enabled).supported, baseline(enabled).mode], [false, 'refused']);
      assert.ok(baseline(enabled).reasons.some((reason) => /activation is currently enabled for 1 tenant/.test(reason) && reason.includes(otherTenantId)), JSON.stringify(baseline(enabled).reasons));
      assert.deepEqual(enabled.activation.currentlyEnabledTenants, [otherTenantId]);
      assert.deepEqual([release(enabled).supported, release(enabled).mode], [true, 'current_or_forward_corrective_release']);

      // Multiple tenants, one enabled: the database-wide (deployment) decision refuses; the never-activated tenant alone would not.
      const wide = await readOnly({});
      assert.equal(wide.deploymentDecision, true);
      assert.equal(baseline(wide).supported, false);
      assert.ok(wide.activation.currentlyEnabledTenants.includes(otherTenantId));
      assert.ok(!wide.activation.tenants.some((tenant) => tenant.clientId === thirdTenant));
      assert.equal(baseline(await readOnly({ clientId: thirdTenant })).mode, 'application_rollback_before_capability_use');

      // Previously activated, now suspended, no capability: supported only with an explicit safe operational position.
      await activate(otherTenantId, false);
      const suspended = await readOnly({ clientId: otherTenantId });
      assert.deepEqual([baseline(suspended).supported, baseline(suspended).mode], [true, 'application_rollback_after_suspension']);
      assert.deepEqual(suspended.activation.suspendedTenantsWithHistory, [otherTenantId]);
      assert.deepEqual(suspended.activation.currentlyEnabledTenants, []);
      const history = suspended.activation.tenants[0];
      assert.deepEqual([history.events, history.everEnabled, history.currentlyEnabled], [2, true, false]); // history distinct from current state
      assert.ok(baseline(suspended).reasons.some((reason) => /Safe operational position/.test(reason) && /remains suspended for every tenant/.test(reason) && /history is retained/.test(reason)));
      assert.equal((await pool.query('SELECT COUNT(*)::int n FROM package_contract_activation_events WHERE client_id=$1', [otherTenantId])).rows[0].n, 2); // read-only: nothing erased or appended

      // Pending contractual intent: submitted while enabled, then suspended. Suspension alone is not enough.
      await setActivation(true);
      const development = await createDevelopment();
      const supplierId = await createSupplier();
      await bindDefaultTerms(development.id);
      const po = draftPo({ development, supplierId, lines: [{ costCode: label('5510'), amount: 1000, description: 'Roads' }, { costCode: label('5520'), amount: 500, description: 'Sewers' }] });
      await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
      await establishOrderCodes(pool, clientId, po);
      created.pos.push(po.poNumber);
      assert.equal((await request(app).post(`/api/po/${po.poNumber}/request-approval`).send({})).status, 200);
      await setActivation(false);
      const intent = await readOnly({ clientId });
      assert.equal(intent.capabilities.find((capability) => capability.key === 'pending_contract_intents').inUse, true);
      assert.deepEqual(intent.activation.currentlyEnabledTenants, []);
      assert.deepEqual([baseline(intent).supported, baseline(intent).mode], [false, 'refused']);
      assert.ok(baseline(intent).reasons.some((reason) => /awaiting approval as contractual accounts/.test(reason)));

      // Suspended tenant with persisted capabilities: refused on the capabilities (existing detection preserved).
      await groundworks({ matrix: S12_MATRIX });
      await setActivation(false);
      const capable = await readOnly({ clientId });
      assert.equal(baseline(capable).supported, false);
      assert.ok(capable.capabilities.find((capability) => capability.key === 'contract_packages').inUse);
      assert.ok(baseline(capable).reasons.some((reason) => /Contractual package identities/.test(reason)));
      assert.ok(!baseline(capable).reasons.some((reason) => /currently enabled/.test(reason)));

      // Unavailable or incomplete evidence fails closed, naming the specific reason.
      const failing = (pattern, message = 'permission denied') => (db) => ({ query: (sql, params) => (pattern.test(sql) ? Promise.reject(new Error(message)) : db.query(sql, params)) });
      const noActivation = await readOnly({ clientId: thirdTenant }, failing(/FROM package_contract_activation_events WHERE/));
      assert.deepEqual([baseline(noActivation).supported, baseline(noActivation).mode], [false, 'refused_evidence_unavailable']);
      assert.ok(baseline(noActivation).reasons.some((reason) => /activation could not be inventoried: permission denied/.test(reason)));
      assert.equal(noActivation.evidence.complete, false);
      const noCapability = await readOnly({ clientId: thirdTenant }, failing(/FROM package_variation_groups WHERE/, 'statement timeout'));
      assert.equal(baseline(noCapability).mode, 'refused_evidence_unavailable');
      assert.ok(baseline(noCapability).reasons.some((reason) => /Multi-code variation groups could not be inventoried: statement timeout/.test(reason)));
      const noTable = await readOnly({ clientId: thirdTenant }, (db) => ({ query: (sql, params) => (/to_regclass\('public\.package_contract_activation_events'\)/.test(sql) ? Promise.resolve({ rows: [{ ok: false }] }) : db.query(sql, params)) }));
      assert.ok(baseline(noTable).reasons.some((reason) => /activation history table is missing/.test(reason)));
      assert.equal(baseline(noTable).supported, false);
      const gap = await readOnly({ clientId: thirdTenant }, (db) => ({ query: (sql, params) => (/valuation_rounding_version' *\) ok/.test(sql) ? Promise.resolve({ rows: [{ ok: false }] }) : db.query(sql, params)) }));
      assert.deepEqual(gap.schemaMigrationsPresent, ['076', '078', '079']);
      assert.ok(baseline(gap).reasons.some((reason) => /Schema markers are inconsistent/.test(reason)));
      const noFrontier = await readOnly({ clientId: thirdTenant }, failing(/information_schema|to_regclass\('public\.package_contract_memberships'\)/, 'connection reset'));
      assert.ok(baseline(noFrontier).reasons.some((reason) => /schema frontier could not be read: connection reset/.test(reason)));
      assert.equal(baseline(noFrontier).supported, false);
      // Complete evidence on the same tenant is still supported: the refusals above come from the missing evidence alone.
      assert.equal(baseline(await readOnly({ clientId: thirdTenant })).supported, true);

      // The release procedure cannot be pointed at an unsafe target: no report with a refusal reason marks the baseline supported.
      for (const report of [enabled, wide, intent, capable, noActivation, noCapability, noTable, gap, noFrontier]) {
        assert.equal(baseline(report).supported, false);
        assert.ok(baseline(report).mode.startsWith('refused'));
        assert.equal(release(report).supported, true);
        assert.equal(report.databaseRecovery.routine, false);
      }
    } finally {
      await withTransaction(async (db) => {
        await db.query('SET LOCAL session_replication_role = replica');
        await db.query('DELETE FROM package_contract_activation_events WHERE client_id = ANY($1::uuid[])', [[otherTenantId, thirdTenant]]);
      });
      await pool.query('DELETE FROM clients WHERE id = $1', [thirdTenant]);
    }
  });

  // ---- Codex P1 (Slice 7B review): one contractor reference identifies one source claim line per application
  const linePost = (packageId, applicationId, body) => request(app).post(`/api/packages/${packageId}/payment-applications/${applicationId}/variation-lines`).send(body);
  const cv27 = (extra = {}) => ({ contractorReference: 'CV27', description: 'Road and drainage diversion', contractorValue: 18500, previousClaim: 0, currentClaim: 18500, cumulativeClaim: 18500, ...extra });
  const lineCount = async (applicationId) => Number((await pool.query('SELECT COUNT(*) n FROM subcontract_payment_application_variation_lines WHERE application_id=$1', [applicationId])).rows[0].n);

  test('Codex P1 reproduction: CV27 recorded twice on one application, each grouped, once assessed £31,000; now one source line, one group, £15,500', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const first = await linePost(fixture.packageId, app1.id, cv27());
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const second = await linePost(fixture.packageId, app1.id, cv27());
    if (second.status === 201) {
      // Pre-correction outcome, kept as the reproduction record: both lines group and assess separately.
      const a = await groupSave(await groupedBody(fixture.packageId, cert, first.body.line));
      const b = await groupSave(await groupedBody(fixture.packageId, cert, second.body.line));
      const total = (await certificateAssessments(cert.id)).reduce((sum, entry) => sum + Number(entry.n), 0);
      assert.fail(`Duplicate CV27 source line accepted (group saves ${a.status}/${b.status}); certificate variations ${total}`);
    }
    assert.equal(second.status, 409, JSON.stringify(second.body));
    assert.equal(second.body.code, 'application-line-reference-duplicate');
    assert.match(second.body.message, /CV27 is already recorded on this application/);
    // Agreed reference semantics: surrounding whitespace and case are not distinct; inner whitespace is.
    for (const reference of [' cv27 ', 'Cv27', 'CV27\t']) {
      const variant = await linePost(fixture.packageId, app1.id, cv27({ contractorReference: reference }));
      assert.equal(variant.status, 409, `${JSON.stringify(reference)} ${JSON.stringify(variant.body)}`);
    }
    const spaced = await linePost(fixture.packageId, app1.id, cv27({ contractorReference: 'CV 27', description: 'Separate variation' }));
    const spacedAgain = await linePost(fixture.packageId, app1.id, cv27({ contractorReference: ' cv 27 ', description: 'Same separate variation' }));
    assert.equal(spaced.status, 201, JSON.stringify(spaced.body)); // no fuzzy matching: CV 27 is a different reference
    assert.equal(spacedAgain.status, 409, JSON.stringify(spacedAgain.body));
    // The alternative line-creating route (cumulative register, new variation) cannot introduce a duplicate either.
    const register = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`);
    const viaRegister = await request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`).send({ requestId: randomUUID(), applicationId: app1.id, expectedToken: register.body.baseToken, description: 'Road and drainage diversion', contractorReference: 'cv27', claimToDate: 18500, costCodeId: await codeId('5510') });
    assert.equal(viaRegister.status, 409, JSON.stringify(viaRegister.body));
    assert.equal(viaRegister.body.code, 'application-line-reference-duplicate');
    assert.equal(await lineCount(app1.id), 2);

    const saved = await groupSave(await groupedBody(fixture.packageId, cert, first.body.line));
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    const assessed = await certificateAssessments(cert.id);
    assert.deepEqual(assessed.map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0001', 6500], ['VA-0002', 9000]]);
    assert.equal(assessed.reduce((sum, entry) => sum + Number(entry.n), 0), 15500);
    assert.equal(Number((await pool.query("SELECT COUNT(*) n FROM subcontract_payment_application_variation_lines WHERE application_id=$1 AND lower(contractor_reference)='cv27'", [app1.id])).rows[0].n), 1);
    // Still refused once grouped.
    assert.equal((await linePost(fixture.packageId, app1.id, cv27())).status, 409);
  });

  test('Codex reference semantics: surrounding whitespace and case ignored, inner whitespace significant, on both creation paths', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const viaRegister = async (reference) => {
      const register = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`);
      return request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`).send({ requestId: randomUUID(), applicationId: app1.id, expectedToken: register.body.baseToken, description: `Register ${reference}`, contractorReference: reference, claimToDate: 100, costCodeId: await codeId('5510') });
    };
    const statusOf = (res) => [res.status, res.body.code || null];
    const DUP = [409, 'application-line-reference-duplicate'];
    // Line service path.
    assert.equal((await linePost(fixture.packageId, app1.id, cv27())).status, 201);
    for (const reference of ['cv27', ' CV27', 'CV27 ', '\tcv27\n']) assert.deepEqual(statusOf(await linePost(fixture.packageId, app1.id, cv27({ contractorReference: reference }))), DUP, JSON.stringify(reference));
    assert.equal((await linePost(fixture.packageId, app1.id, cv27({ contractorReference: 'CV 27' }))).status, 201); // CV27 and CV 27 are distinct
    assert.equal((await linePost(fixture.packageId, app1.id, cv27({ contractorReference: 'CV  27' }))).status, 201); // CV 27 and CV  27 are distinct
    assert.deepEqual(statusOf(await linePost(fixture.packageId, app1.id, cv27({ contractorReference: ' cv  27 ' }))), DUP);
    // Cumulative register path, same semantics.
    assert.deepEqual(statusOf(await viaRegister(' Cv27 ')), DUP);
    assert.deepEqual(statusOf(await viaRegister('cv 27')), DUP);
    const triple = await viaRegister('CV   27');
    assert.ok([200, 201].includes(triple.status), JSON.stringify(triple.body)); // three inner spaces: a distinct reference
    assert.deepEqual(statusOf(await viaRegister(' cv   27')), DUP);
    assert.deepEqual(statusOf(await linePost(fixture.packageId, app1.id, cv27({ contractorReference: 'CV   27 ' }))), DUP);
    const refs = (await pool.query('SELECT contractor_reference r FROM subcontract_payment_application_variation_lines WHERE application_id=$1 ORDER BY created_at, id', [app1.id])).rows.map((row) => row.r);
    assert.deepEqual(refs, ['CV27', 'CV 27', 'CV  27', 'CV   27']); // stored as entered (trimmed), never rewritten
  });

  test('Codex P1: concurrent CV27 creation on one application — exactly one source line, the other refused', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const results = await Promise.all([1, 2, 3].map((n) => linePost(fixture.packageId, app1.id, cv27({ requestId: randomUUID(), description: `Attempt ${n}` }))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409], JSON.stringify(results.map((r) => r.body)));
    assert.equal(await lineCount(app1.id), 1);
  });

  test('Codex P1: durable request identity — exact replay returns the original line, a changed payload or scope is refused, refusals leave no receipt', async () => {
    const fixture = await groundworks();
    const cert = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert.id);
    const requestId = randomUUID();
    const body = cv27({ requestId });
    const invalidId = await linePost(fixture.packageId, app1.id, cv27({ requestId: 'not-a-uuid' }));
    assert.equal(invalidId.status, 400, JSON.stringify(invalidId.body));
    // A definite validation refusal persists nothing and is not an uncertain outcome.
    const refused = await linePost(fixture.packageId, app1.id, { ...body, description: '  ' });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.equal(await lineCount(app1.id), 0);
    const created = await linePost(fixture.packageId, app1.id, body);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    // Lost response after successful persistence: the exact retry returns the original line once.
    for (let i = 0; i < 2; i += 1) {
      const replay = await linePost(fixture.packageId, app1.id, body);
      assert.equal(replay.status, 200, JSON.stringify(replay.body));
      assert.equal(replay.body.replayed, true);
      assert.equal(replay.body.line.id, created.body.line.id);
    }
    assert.equal(await lineCount(app1.id), 1);
    const changed = await linePost(fixture.packageId, app1.id, { ...body, cumulativeClaim: 19000, currentClaim: 19000, contractorValue: 19000 });
    assert.equal(changed.status, 409, JSON.stringify(changed.body));
    assert.equal(changed.body.code, 'request-conflict');
    // Same identity against a different application or package is a different operation.
    const fencing = await legacyPackage();
    const fencingCert = await draftCertificate(fencing.packageId);
    const fencingApp = await application(fencing.packageId, fencingCert.id, 1000, 'APP-F1');
    const otherScope = await linePost(fencing.packageId, fencingApp.id, body);
    assert.equal(otherScope.status, 409, JSON.stringify(otherScope.body));
    assert.equal(otherScope.body.code, 'request-conflict');
    // The same contractor reference on another package's application is a separate claim.
    const elsewhere = await linePost(fencing.packageId, fencingApp.id, cv27({ requestId: randomUUID(), cumulativeClaim: 1000, currentClaim: 1000, contractorValue: 1000 }));
    assert.equal(elsewhere.status, 201, JSON.stringify(elsewhere.body));
    // A line identity cannot be replayed through the cumulative register save.
    const register = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`);
    const crossOperation = await request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${cert.id}/cumulative-variations`).send({ requestId, applicationId: app1.id, expectedToken: register.body.baseToken, description: 'x', contractorReference: 'CV99', claimToDate: 1, costCodeId: await codeId('5510') });
    assert.equal(crossOperation.status, 409, JSON.stringify(crossOperation.body));
    // Replay after the certificate is no longer editable still returns the recorded line, never a second one.
    await pool.query("UPDATE subcontract_payment_applications SET status='superseded' WHERE id=$1", [app1.id]);
    const late = await linePost(fixture.packageId, app1.id, body);
    assert.equal(late.status, 200, JSON.stringify(late.body));
    assert.equal(late.body.line.id, created.body.line.id);
    await pool.query("UPDATE subcontract_payment_applications SET status='recorded' WHERE id=$1", [app1.id]);
    // Tenant isolation: another tenant cannot record against or replay into this application.
    const lines = require('../services/applicationVariationRepository');
    const foreign = await lines.addLine(otherTenantId, fixture.packageId, app1.id, body, { ...auth(), clientId: otherTenantId });
    assert.equal(foreign.status, 404, JSON.stringify(foreign));
  });

  test('Codex P1: later applications carry revised cumulative claims on CV27; claim-only, unreferenced, signed and zero claims are unchanged', async () => {
    const fixture = await groundworks();
    const cert1 = await draftCertificate(fixture.packageId);
    const app1 = await application(fixture.packageId, cert1.id);
    const line1 = (await linePost(fixture.packageId, app1.id, cv27({ requestId: randomUUID() }))).body.line;
    assert.equal((await groupSave(await groupedBody(fixture.packageId, cert1, line1))).status, 201);
    // Unreferenced lines cannot be identified without fuzzy matching, so they are not constrained.
    for (const value of [250, -400, 0]) {
      const plain = await linePost(fixture.packageId, app1.id, { description: `Unreferenced ${value}`, contractorValue: value, previousClaim: 0, currentClaim: value, cumulativeClaim: value, requestId: randomUUID() });
      assert.equal(plain.status, 201, JSON.stringify(plain.body));
    }
    await submitCertificate(fixture.packageId, cert1.id);
    await lockCertificate(fixture.packageId, cert1.id);
    const cert2 = await draftCertificate(fixture.packageId);
    const app2 = await application(fixture.packageId, cert2.id, 2000, 'APP-02');
    const revised = await linePost(fixture.packageId, app2.id, cv27({ requestId: randomUUID(), previousClaim: 18500, currentClaim: 2000, cumulativeClaim: 20500, contractorValue: 20500 }));
    assert.equal(revised.status, 201, JSON.stringify(revised.body));
    assert.equal(revised.body.line.cumulativeClaim, 20500);
    assert.equal((await linePost(fixture.packageId, app2.id, cv27({ requestId: randomUUID() }))).status, 409);
    // A negative revision of the cumulative claim on a later application is still a signed claim.
    const credit = await linePost(fixture.packageId, app2.id, cv27({ contractorReference: 'CV28', previousClaim: 0, currentClaim: -1500, cumulativeClaim: -1500, contractorValue: -1500 }));
    assert.equal(credit.status, 201, JSON.stringify(credit.body));
  });


  // ------------------------------------------------------------------ Valhalla UAT S0019: multi-code Variation Order (7 Dec 2026)
  // The approved S0019 order (five codes, £858,000) with CV-0001 "Prelims additions" (VO01): VA-0001
  // 3380 Road Cleaning £2,500 and VA-0002 3410 Skips £5,000, on codes outside the original order.
  const S19 = { 2420: 'Sewers Adoption (s104)', 4210: 'Roads to Basecourse', 5110: 'Plot Build Groundworks', 5515: 'Drives', 3342: 'Services', 3380: 'Road Cleaning', 3410: 'Skips' };
  const S19_ORDER = { 2420: 125000, 4210: 150000, 5110: 358000, 5515: 175000, 3342: 50000 };
  const S19_BUDGETS = { ...Object.fromEntries(Object.keys(S19_ORDER).map((code) => [code, 0])), 3380: 0, 3410: 0 };
  const voApi = () => request(vaApp());
  async function s0019() {
    for (const [code, description] of Object.entries(S19)) {
      if ((await pool.query('SELECT 1 FROM cost_codes WHERE client_id=$1 AND lower(code)=lower($2)', [clientId, code])).rowCount) continue;
      created.costCodes.push((await pool.query('INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1,$2,$3,true) RETURNING id', [clientId, code, description])).rows[0].id);
    }
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    const po = draftPo({ development, supplierId, lines: Object.entries(S19_ORDER).map(([code, amount]) => ({ costCode: `${code} — ${S19[code]}`, amount, description: S19[code] })) });
    const approved = await approvePo(po);
    const { packageId, orderKey } = approved.contractPackage;
    created.packages.push(packageId);
    const matrix = await request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', valuationModel: 2, committedValue: 858000, stages: [], stageIds: [], plots: [],
      items: Object.entries(S19_ORDER).map(([code, value]) => ({ id: `item-${code}`, label: S19[code], basis: 'percent', value, costCode: code })) });
    assert.ok([200, 201].includes(matrix.status), JSON.stringify(matrix.body));
    await establishCodes(pool, clientId, development.id, new Map([['3380', '3380 — Road Cleaning'], ['3410', '3410 — Skips']]));
    const group = await groupSave({ packageId, description: 'Prelims additions', contractorReference: 'VO01', reason: 'Prelims additions instructed on site',
      lines: [{ key: 'clean', costCodeId: await codeId('3380'), qsForecast: 2500 }, { key: 'skips', costCodeId: await codeId('3410'), qsForecast: 5000 }] });
    assert.equal(group.status, 201, JSON.stringify(group.body));
    assert.deepEqual(group.body.lines.map((line) => [line.reference, line.costCode]), [['VA-0001', '3380'], ['VA-0002', '3410']]);
    return { development, supplierId, po, packageId, orderKey, group: group.body, items: group.body.lines.map((line) => line.variationAccountItemId) };
  }
  // Previously certified £163,959.94: one locked certificate on ordered work (exact monetary assessment).
  async function certifyOrderedWork(fixture, pence) {
    const draft = await draftCertificate(fixture.packageId);
    const cellId = `${encodeURIComponent('item:item-5110')}::whole`;
    const saved = await request(app).patch(base(fixture.packageId, draft.id)).send({ actor: 'slice-6', version: draft.version, progress: { [cellId]: { plotId: 'item:item-5110', stageKey: 'whole', cumulativeAssessmentPence: pence } } });
    assert.equal(saved.status, 200, saved.body?.message);
    await submitCertificate(fixture.packageId, draft.id);
    return lockCertificate(fixture.packageId, draft.id);
  }
  const position = async (fixture) => {
    const pkg = await require('../services/packageRepository').findPackageById(clientId, fixture.packageId);
    const account = await request(vaApp()).get(`/api/variation-account?packageId=${fixture.packageId}`);
    assert.equal(account.status, 200, JSON.stringify(account.body));
    const p = pkg.commercialPosition;
    return { formal: p.currentFormalContract, exposure: account.body.packageExposure.unresolvedExposure, forecast: p.packageForecastLiability, certified: p.approvedCertification, remaining: p.remainingForecastLiability };
  };
  async function directVo(fixture, { lines, links = null, reference = 'VO01', description = 'Prelims additions', treatment = links ? 'link_variation_account' : 'independent' }) {
    const overlaps = (await voApi().get(`/api/variation-orders/direct-overlaps/${fixture.packageId}`)).body.records;
    return voApi().post('/api/variation-orders/direct').send({
      developmentId: fixture.development.id, packageId: fixture.packageId, sourcePoNumber: fixture.po.poNumber, supplierId: fixture.supplierId, reference, description,
      lines: await Promise.all(lines.map(async (line) => ({ costCodeId: await codeId(line.code), costCode: line.code, description: line.description || `${description}: ${S19[line.code]}`, netValue: line.value }))),
      directInstruction: { treatment, reason: 'Formal instruction of CV-0001 Prelims additions', ...(links ? { lineLinks: links.map((itemId, lineIndex) => ({ lineIndex, variationAccountItemId: itemId })) } : {}), reviewedEvidence: overlaps.map(({ type, id }) => ({ type, id })) },
    });
  }
  async function issue(vo) {
    const submitted = await voApi().post(`/api/variation-orders/${vo.id}/submit`).send({ version: vo.version });
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    return voApi().post(`/api/variation-orders/${submitted.body.id}/approve-and-issue`).send({ version: submitted.body.version, comment: 'Formal instruction approved and issued.' });
  }
  // The actual S0019 Site Start budget allowances on the two variation codes.
  const S19_SITE_START = { ...S19_BUDGETS, 3380: 27500, 3410: 62500 };
  const cvrFull = (rows, codes) => Object.fromEntries(codes.map((code) => [code, { committed: rows[code]?.committed ?? 0, uncommitted: rows[code]?.uncommittedForecast ?? 0, exposure: rows[code]?.changeExposure ?? 0, efc: rows[code]?.finalForecast ?? 0 }]));
  // Every row must satisfy the lock-time reconciliation formulas and read back unchanged from a
  // persisted snapshot row (the release is recomputed from the row's own evidence).
  function assertLockable(rows) {
    const formulas = require('../services/cvrCloseFormulas');
    const { snapshotRowToDocument } = require('../services/cvrSnapshotMapper');
    for (const row of Object.values(rows)) {
      const recognised = formulas.calculateRecognisedObligation({ committed: row.committed, certified: row.certified, currentCost: row.currentCost });
      const recorded = row.displayMetadata?.forecastOverlap?.budgetAllowanceRelease || null;
      const release = recorded ? formulas.formalVariationBudgetRelease(row, row.currentCost) : null;
      if (recorded) assert.equal(release.baseObligation, recorded.baseObligation, row.costCodeKey);
      const system = release ? formulas.roundMoney(recognised + formulas.calculateUncommittedForecast(row.currentBudget, release.baseObligation)) : formulas.calculateSystemForecast({ currentBudget: row.currentBudget, recognisedObligation: recognised });
      assert.equal(row.systemForecast, system, `${row.costCodeKey} system forecast`);
      assert.equal(row.finalForecast, formulas.calculateFinalForecast(row.systemForecast, row.commercialAdjustment, row.expectedLiability, row.vaExposureUplift, recognised, row.changeExposure), `${row.costCodeKey} final forecast`);
      const read = snapshotRowToDocument({ cost_code_key: row.costCodeKey, current_budget: row.currentBudget, committed: row.committed, certified: row.certified, current_cost: row.currentCost, system_forecast: row.systemForecast, display_metadata: row.displayMetadata });
      assert.equal(read.uncommittedForecast, row.uncommittedForecast, `${row.costCodeKey} snapshot uncommitted`);
    }
  }
  const cvrCodes = (rows, codes) => Object.fromEntries(codes.map((code) => [code, { committed: rows[code]?.committed ?? 0, exposure: rows[code]?.changeExposure ?? 0, efc: rows[code]?.finalForecast ?? 0 }]));

  test('Valhalla S0019: CV-0001 is formalised by one £7,500 VO with both cost-code lines; formal contract £865,500, exposure £0, forecast unchanged; per-code CVR; later certification', async () => {
    const fixture = await s0019();
    await certifyOrderedWork(fixture, 16395994);
    assert.deepEqual(await position(fixture), { formal: 858000, exposure: 7500, forecast: 865500, certified: 163959.94, remaining: 701540.06 });
    const before = cvrCodes(await cvr(fixture.development, { budgets: S19_BUDGETS }), ['3380', '3410']);
    assert.deepEqual(before, { 3380: { committed: 0, exposure: 2500, efc: 2500 }, 3410: { committed: 0, exposure: 5000, efc: 5000 } });
    // Hosted UAT (7 Dec 2026): the same, against the actual Site Start budget allowances.
    const budgetedBefore = await cvr(fixture.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(budgetedBefore, ['3380', '3410']), { 3380: { committed: 0, uncommitted: 27500, exposure: 2500, efc: 30000 }, 3410: { committed: 0, uncommitted: 62500, exposure: 5000, efc: 67500 } });

    const created = await directVo(fixture, { lines: [{ code: '3380', value: 2500 }, { code: '3410', value: 5000 }], links: fixture.items });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.reference, 'VO01');
    assert.deepEqual(created.body.lines.map((line) => [line.costCode, line.netValue, line.linkedVariationAccountItem?.reference]), [['3380', 2500, 'VA-0001'], ['3410', 5000, 'VA-0002']]);
    assert.deepEqual(created.body.termsOverride.directInstruction.lineLinks.map((link) => link.variationAccountItemId), fixture.items);
    // Drafting and submission change nothing commercially.
    assert.deepEqual(await position(fixture), { formal: 858000, exposure: 7500, forecast: 865500, certified: 163959.94, remaining: 701540.06 });

    const issued = await issue(created.body);
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    assert.equal(issued.body.status, 'issued');
    assert.equal(issued.body.totalNetValue, 7500);
    assert.deepEqual(await position(fixture), { formal: 865500, exposure: 0, forecast: 865500, certified: 163959.94, remaining: 701540.06 });
    // Each VO line is authority on its own VA line, once.
    const allocations = (await pool.query(`SELECT a.variation_account_item_id, l.cost_code, a.signed_allocated_amount FROM package_variation_account_authority_allocations a
      JOIN variation_order_lines l ON l.id=a.variation_order_line_id WHERE a.client_id=$1 AND l.variation_order_id=$2 ORDER BY l.line_number`, [clientId, created.body.id])).rows;
    assert.deepEqual(allocations.map((row) => [row.variation_account_item_id, row.cost_code, Number(row.signed_allocated_amount)]), [[fixture.items[0], '3380', 2500], [fixture.items[1], '3410', 5000]]);
    const items = await Promise.all(fixture.items.map(getItem));
    assert.deepEqual(items.map((item) => [item.authority.effectiveVoAuthority, item.authority.remainingForecastExposure]), [[2500, 0], [5000, 0]]);
    // CVR: commitment moves to each code, exposure to zero, final forecast unchanged; nothing doubles.
    const rows = await cvr(fixture.development, { budgets: S19_BUDGETS });
    assert.deepEqual(cvrCodes(rows, ['3380', '3410']), { 3380: { committed: 2500, exposure: 0, efc: 2500 }, 3410: { committed: 5000, exposure: 0, efc: 5000 } });
    assert.equal(Object.keys(S19).reduce((sum, code) => sum + (rows[code]?.committed ?? 0), 0), 865500);
    assert.equal(Object.keys(S19).reduce((sum, code) => sum + (rows[code]?.changeExposure ?? 0), 0), 0);
    assertLockable(rows);
    // Hosted UAT defect (7 Dec 2026): with budget headroom the formalised liability was counted again as
    // exposure (3380 exposure £2,500, 3410 £5,000). Formalisation moves it to commitment, keeps the
    // allowance and leaves EFC unchanged; nothing is absorbed into the budget.
    const budgeted = await cvr(fixture.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(budgeted, ['3380', '3410']), { 3380: { committed: 2500, uncommitted: 27500, exposure: 0, efc: 30000 }, 3410: { committed: 5000, uncommitted: 62500, exposure: 0, efc: 67500 } });
    assert.deepEqual(efc(budgeted, Object.keys(S19)), efc(budgetedBefore, Object.keys(S19)));
    assertLockable(budgeted);

    // The issued VO is the formal document: both lines, one VO; it is immutable.
    const reopened = await voApi().get(`/api/variation-orders/${created.body.id}`);
    assert.deepEqual(reopened.body.lines.map((line) => [line.lineNumber, line.costCode, line.description]), [[1, '3380', 'Prelims additions: Road Cleaning'], [2, '3410', 'Prelims additions: Skips']]);
    assert.equal((await voApi().put(`/api/variation-orders/${created.body.id}`).send({ version: reopened.body.version, description: 'x', lines: reopened.body.lines })).status, 409);

    // Later certification of VA-0001 (VO optional for certification; one identity, no second route).
    const cert = await draftCertificate(fixture.packageId);
    const assessed = await groupSave({ packageId: fixture.packageId, groupId: fixture.group.groupId, expectedVersion: fixture.group.group.version, certificateId: cert.id,
      assessments: [{ ref: fixture.items[0], currentAssessment: 2500, basis: 'Road cleaning complete' }] });
    assert.equal(assessed.status, 200, JSON.stringify(assessed.body));
    await submitCertificate(fixture.packageId, cert.id);
    await lockCertificate(fixture.packageId, cert.id);
    const after = await position(fixture);
    assert.deepEqual(after, { formal: 865500, exposure: 0, forecast: 865500, certified: 166459.94, remaining: 699040.06 });
    const ready = (await voApi().get(`/api/variation-orders/certificate-readiness/${fixture.packageId}`)).body.lines.find((line) => line.costCode === '3380');
    assert.deepEqual([ready.previouslyCertifiedValue, ready.remainingCertifiableValue, ready.eligible], [2500, 0, false]);
    // Certification after formalisation renews no exposure and releases no further allowance.
    const certifiedRows = await cvr(fixture.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(certifiedRows, ['3380', '3410']), { 3380: { committed: 2500, uncommitted: 27500, exposure: 0, efc: 30000 }, 3410: { committed: 5000, uncommitted: 62500, exposure: 0, efc: 67500 } });
    assert.equal(certifiedRows['3380'].certified, 2500);
    assertLockable(certifiedRows);
    const zeroCertified = await cvr(fixture.development, { budgets: S19_BUDGETS });
    assert.deepEqual(cvrFull(zeroCertified, ['3380']), { 3380: { committed: 2500, uncommitted: 0, exposure: 0, efc: 2500 } });
  });

  test('Valhalla S0019: partial formalisation leaves the remaining exposure; existing authority is not silently replaced; links are validated server-side', async () => {
    const fixture = await s0019();
    // Partial: £2,000 of VA-0001 only.
    const partial = await directVo(fixture, { lines: [{ code: '3380', value: 2000 }], links: [fixture.items[0]] });
    assert.equal(partial.status, 201, JSON.stringify(partial.body));
    assert.equal((await issue(partial.body)).status, 200);
    assert.deepEqual(await position(fixture), { formal: 860000, exposure: 5500, forecast: 865500, certified: 0, remaining: 865500 });
    let rows = await cvr(fixture.development, { budgets: S19_BUDGETS });
    assert.deepEqual(cvrCodes(rows, ['3380', '3410']), { 3380: { committed: 2000, exposure: 500, efc: 2500 }, 3410: { committed: 0, exposure: 5000, efc: 5000 } });
    const partialBudgeted = await cvr(fixture.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(partialBudgeted, ['3380', '3410']), { 3380: { committed: 2000, uncommitted: 27500, exposure: 500, efc: 30000 }, 3410: { committed: 0, uncommitted: 62500, exposure: 5000, efc: 67500 } });
    assertLockable(partialBudgeted);

    // A second VO on VA-0001 cannot silently replace its live VO authority; nothing changes.
    const again = await directVo(fixture, { lines: [{ code: '3380', value: 500 }, { code: '3410', value: 5000 }], links: fixture.items });
    assert.equal(again.status, 201, JSON.stringify(again.body));
    const refused = await issue(again.body);
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /cannot be silently replaced/);
    assert.equal((await voApi().get(`/api/variation-orders/${again.body.id}`)).body.status, 'submitted');
    assert.deepEqual(await position(fixture), { formal: 860000, exposure: 5500, forecast: 865500, certified: 0, remaining: 865500 });
    // The remaining VA-0002 is formalised on its own.
    const rest = await directVo(fixture, { lines: [{ code: '3410', value: 5000 }], links: [fixture.items[1]] });
    assert.equal((await issue(rest.body)).status, 200);
    assert.deepEqual(await position(fixture), { formal: 865000, exposure: 500, forecast: 865500, certified: 0, remaining: 865500 });

    // Cross-code, foreign-package, malformed and edited links are refused; nothing is created.
    const voCount = async () => Number((await pool.query('SELECT COUNT(*) n FROM variation_orders WHERE client_id=$1 AND package_id=$2', [clientId, fixture.packageId])).rows[0].n);
    const count = await voCount();
    const crossed = await directVo(fixture, { lines: [{ code: '3410', value: 100 }], links: [fixture.items[0]] });
    assert.equal(crossed.status, 409);
    assert.match(crossed.body.message, /different Cost Code/);
    const other = await groundworks();
    const foreign = (await vaCreate(other.packageId, { description: 'Other package work', qsForecast: 100, costCodeId: await codeId('5510') })).body.item;
    const notOverlap = await directVo(fixture, { lines: [{ code: '3380', value: 100 }], links: [foreign.id] });
    assert.equal(notOverlap.status, 409);
    const unlinked = await voApi().post('/api/variation-orders/direct').send({ developmentId: fixture.development.id, packageId: fixture.packageId, sourcePoNumber: fixture.po.poNumber, supplierId: fixture.supplierId, description: 'Missing link',
      lines: [{ costCodeId: await codeId('3380'), costCode: '3380', description: 'One', netValue: 1 }, { costCodeId: await codeId('3410'), costCode: '3410', description: 'Two', netValue: 1 }],
      directInstruction: { treatment: 'link_variation_account', reason: 'x', lineLinks: [{ lineIndex: 0, variationAccountItemId: fixture.items[0] }] } });
    assert.equal(unlinked.status, 400);
    assert.match(unlinked.body.message, /exactly one linked Variation Account item/);
    assert.equal(await voCount(), count);
    // A linked line cannot be moved to another code in Draft.
    const draft = (await directVo(fixture, { lines: [{ code: '3380', value: 1 }], links: [fixture.items[0]] })).body;
    const moved = await voApi().put(`/api/variation-orders/${draft.id}`).send({ version: draft.version, description: draft.description, lines: [{ ...draft.lines[0], costCodeId: await codeId('3410'), costCode: '3410' }] });
    assert.equal(moved.status, 409);
    assert.equal((await voApi().get(`/api/variation-orders/${draft.id}`)).body.lines[0].costCode, '3380');
  });

  // ------------------------------------------------------------------ Valhalla UAT S0019 Certificate 2 (9 Dec 2026)
  // CV-0001 (VO01) formalised by issued VO01 (£2,500 on 3380, £5,000 on 3410). The contractor claims
  // VO01 £4,000 on application 2: £1,500 road cleaning, £2,500 skips. Its lines share VO01, so the
  // claim is recorded once for the group and allocated; per-line claims were refused as duplicates.
  async function s0019Certificate2() {
    const fixture = await s0019();
    await certifyOrderedWork(fixture, 16395994);
    const vo = await directVo(fixture, { lines: [{ code: '3380', value: 2500 }, { code: '3410', value: 5000 }], links: fixture.items });
    assert.equal((await issue(vo.body)).status, 200);
    const cert = await draftCertificate(fixture.packageId);
    const app2 = await application(fixture.packageId, cert.id, 4000, 'APP-02');
    return { ...fixture, cert, app2 };
  }
  const register = async (fixture) => {
    const res = await request(vaApp()).get(`/api/packages/${fixture.packageId}/certificates/${fixture.cert.id}/cumulative-variations`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  const gridSave = async (fixture, itemId, claim, assessment) => {
    const current = await register(fixture);
    const row = current.rows.find((entry) => entry.variationAccountItemId === itemId);
    return request(vaApp()).post(`/api/packages/${fixture.packageId}/certificates/${fixture.cert.id}/cumulative-variations`).send({ requestId: randomUUID(), applicationId: current.application.id, variationAccountItemId: itemId, expectedToken: row.token, claimToDate: claim, assessmentToDate: assessment, basis: 'Assessed' });
  };
  const groupVersion = async (fixture) => Number((await pool.query('SELECT version FROM package_variation_groups WHERE id=$1', [fixture.group.groupId])).rows[0].version);
  const vo01Claim = async (fixture, assessments) => groupSave({ packageId: fixture.packageId, groupId: fixture.group.groupId, expectedVersion: await groupVersion(fixture),
    claim: { contractorClaim: 4000, certificateId: fixture.cert.id },
    allocation: { basis: 'contractor_breakdown', lines: [{ ref: fixture.items[0], value: 1500 }, { ref: fixture.items[1], value: 2500 }] },
    certificateId: fixture.cert.id, assessments });
  const certificate2Lines = async (fixture) => (await pool.query(`SELECT l.contractor_reference, l.cumulative_claim::numeric claim, l.reconciliation_state, a.status FROM subcontract_payment_application_variation_lines l
    JOIN subcontract_payment_applications a ON a.id=l.application_id WHERE a.certificate_id=$1 ORDER BY l.created_at`, [fixture.cert.id])).rows;
  async function assertCertificate2Outcome(fixture) {
    assert.deepEqual((await certificateAssessments(fixture.cert.id)).map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0001', 1500], ['VA-0002', 2500]]);
    const claims = (await pool.query('SELECT contractor_claim::numeric c, contractor_reference r FROM package_variation_group_claims WHERE variation_group_id=$1', [fixture.group.groupId])).rows;
    assert.deepEqual(claims.map((claim) => [Number(claim.c), claim.r]), [[4000, 'VO01']], 'one contractor claim for VO01');
    // No separate per-line claim stays active on the current application.
    assert.equal((await certificate2Lines(fixture)).filter((line) => line.status === 'recorded').length, 0);
    const shown = await register(fixture);
    const lines = shown.rows.filter((row) => row.variationGroup?.id === fixture.group.groupId).sort((a, b) => a.variationGroup.line - b.variationGroup.line);
    assert.deepEqual(lines.map((row) => [row.reference, row.variationGroup.reference, row.variationGroup.contractorReference, row.variationGroup.currentClaim.contractorClaim, row.variationGroup.allocatedClaim, row.previousCertified, row.assessment.currentAssessment, row.assessmentToDate, row.authority.effectiveVoAuthority, row.variationGroup.separateClaimLineId]),
      [['VA-0001', 'CV-0001', 'VO01', 4000, 1500, 0, 1500, 1500, 2500, null], ['VA-0002', 'CV-0001', 'VO01', 4000, 2500, 0, 2500, 2500, 5000, null]]);
    await submitCertificate(fixture.packageId, fixture.cert.id);
    await lockCertificate(fixture.packageId, fixture.cert.id);
    // Certified against the existing issued VO authority: formal contract, forecast and exposure unchanged.
    assert.deepEqual(await position(fixture), { formal: 865500, exposure: 0, forecast: 865500, certified: 167959.94, remaining: 697540.06 });
    const ready = (await voApi().get(`/api/variation-orders/certificate-readiness/${fixture.packageId}`)).body.lines;
    assert.deepEqual(['3380', '3410'].map((code) => { const line = ready.find((entry) => entry.costCode === code); return [code, line.previouslyCertifiedValue, line.remainingCertifiableValue]; }), [['3380', 1500, 1000], ['3410', 2500, 2500]]);
    const rows = await cvr(fixture.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(rows, ['3380', '3410']), { 3380: { committed: 2500, uncommitted: 27500, exposure: 0, efc: 30000 }, 3410: { committed: 5000, uncommitted: 62500, exposure: 0, efc: 67500 } });
    assert.deepEqual([rows['3380'].certified, rows['3410'].certified], [1500, 2500]);
    assertLockable(rows);
  }

  test('Valhalla S0019 Certificate 2: VO01 claimed once (£4,000 → 1,500 / 2,500) and assessed per line in the Variations workflow; per-line claims are refused; authority remaining 1,000 / 2,500', async () => {
    const fixture = await s0019Certificate2();
    const before = await register(fixture);
    assert.deepEqual(before.rows.filter((row) => row.variationGroup).sort((x, y) => x.variationGroup.line - y.variationGroup.line).map((row) => [row.reference, row.variationGroup.reference, row.variationGroup.contractorReference, row.variationGroup.line, row.variationGroup.costCode, row.variationGroup.currentClaim]),
      [['VA-0001', 'CV-0001', 'VO01', 1, '3380', null], ['VA-0002', 'CV-0001', 'VO01', 2, '3410', null]]);
    // Reproduction of the hosted refusal path: a per-line claim is now refused for either line, before
    // anything is written, so the same contractor reference is never split into per-line claims.
    for (const [index, claim] of [[0, 1500], [1, 2500]]) {
      const refused = await gridSave(fixture, fixture.items[index], claim, claim);
      assert.equal(refused.status, 409, JSON.stringify(refused.body));
      assert.equal(refused.body.code, 'variation-group-line');
      assert.match(refused.body.message, new RegExp(`VA-000${index + 1} is line ${index + 1} of CV-0001 \\(VO01\\)`));
    }
    assert.deepEqual(await certificate2Lines(fixture), []);
    assert.deepEqual(await certificateAssessments(fixture.cert.id), []);
    const saved = await vo01Claim(fixture, [{ ref: fixture.items[0], currentAssessment: 1500, basis: 'Road cleaning to date' }, { ref: fixture.items[1], currentAssessment: 2500, basis: 'Skips to date' }]);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await assertCertificate2Outcome(fixture);
  });

  test('Valhalla S0019 Certificate 2 recovery: a separately recorded VA-0001 £1,500 claim is superseded by a revised application; VO01 £4,000 is then recorded once, £1,500 kept, £2,500 added', async () => {
    const fixture = await s0019Certificate2();
    // The hosted draft (recorded before this correction): VO01 £1,500 matched to VA-0001 alone,
    // assessed £1,500 on that line. Reproduced exactly as the earlier per-line save stored it.
    const line = await applicationLine(fixture.packageId, fixture.app2.id, { reference: 'VO01', description: 'Prelims additions', current: 1500 });
    await pool.query("UPDATE subcontract_payment_application_variation_lines SET variation_account_item_id=$2,reconciliation_state='matched' WHERE id=$1", [line.id, fixture.items[0]]);
    const assessed = await request(app).post(`/api/packages/${fixture.packageId}/certificates/${fixture.cert.id}/variation-assessments`).send({ variationAccountItemId: fixture.items[0], applicationVariationLineId: line.id, currentAssessment: 1500, basis: 'Road cleaning to date' });
    assert.ok([200, 201].includes(assessed.status), JSON.stringify(assessed.body));
    const hosted = await register(fixture);
    assert.equal(hosted.rows.find((row) => row.variationAccountItemId === fixture.items[0]).variationGroup.separateClaimLineId, line.id);
    // Recording the group claim as well would leave two active claims for the same liability: refused.
    const doubled = await vo01Claim(fixture, [{ ref: fixture.items[1], currentAssessment: 2500, basis: 'Skips to date' }]);
    assert.equal(doubled.status, 409, JSON.stringify(doubled.body));
    assert.equal(doubled.body.code, 'group-line-separately-claimed');
    assert.match(doubled.body.message, /VA-0001 \(VO01, 1500\.00\).*Record a revised application in Stage 1/);
    assert.deepEqual((await certificateAssessments(fixture.cert.id)).map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0001', 1500]]);
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM package_variation_group_claims WHERE variation_group_id=$1', [fixture.group.groupId])).rows[0].n), 0);
    // Governed recovery through the existing draft workflow: a revised application supersedes the
    // separate line (kept as history, unchanged); the saved £1,500 assessment is retained.
    const revised = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${fixture.app2.id}/revisions`).send({ applicationReference: 'APP-02', receivedAt: '2026-11-28', applicationBasis: 'current_period_gross', currentPeriodGrossClaimed: 4000, actor: 'QS', comment: 'VO01 recorded once as CV-0001' });
    assert.equal(revised.status, 201, JSON.stringify(revised.body));
    assert.deepEqual((await certificate2Lines(fixture)).map((entry) => [entry.contractor_reference, Number(entry.claim), entry.reconciliation_state, entry.status]), [['VO01', 1500, 'matched', 'superseded']]);
    const recovered = await register(fixture);
    const va1 = recovered.rows.find((row) => row.variationAccountItemId === fixture.items[0]);
    assert.deepEqual([va1.variationGroup.separateClaimLineId, va1.assessment.currentAssessment], [null, 1500]);
    // VA-0001 is not re-entered: its £1,500 stands; only VA-0002's £2,500 is added.
    const saved = await vo01Claim(fixture, [{ ref: fixture.items[1], currentAssessment: 2500, basis: 'Skips to date' }]);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await assertCertificate2Outcome(fixture);
  });

  test('Valhalla S0019 Certificate 2: genuine duplicate claims stay refused; an application VO01 line is grouped once; no route matches a separate claim to one grouped line', async () => {
    const fixture = await s0019Certificate2();
    const vo01 = await applicationLine(fixture.packageId, fixture.app2.id, { reference: 'VO01', description: 'Prelims additions', current: 4000 });
    const again = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${fixture.app2.id}/variation-lines`).send({ contractorReference: ' vo01 ', description: 'Prelims additions', contractorValue: 4000, previousClaim: 0, currentClaim: 4000, cumulativeClaim: 4000 });
    assert.equal(again.status, 409, JSON.stringify(again.body));
    assert.equal(again.body.code, 'application-line-reference-duplicate');
    // Matching a separate application line, or reconciling it, to one grouped line is refused.
    const other = await applicationLine(fixture.packageId, fixture.app2.id, { reference: 'RC-1', description: 'Road cleaning', current: 1500 });
    const matched = await request(app).post(`/api/packages/${fixture.packageId}/payment-applications/${fixture.app2.id}/variation-lines/${other.id}/match`).send({ variationAccountItemId: fixture.items[0] });
    assert.equal(matched.status, 409, JSON.stringify(matched.body));
    assert.equal(matched.body.code, 'variation-group-line');
    const reconciled = await reconcileLine(fixture.packageId, fixture.cert.id, fixture.app2.id, other.id, { candidateId: `va:${fixture.items[0]}`, currentAssessment: 1500, basis: 'x' });
    assert.equal(reconciled.status, 409, JSON.stringify(reconciled.body));
    assert.match(reconciled.body.message, /VA-0001 is line 1 of CV-0001/);
    assert.deepEqual(await certificateAssessments(fixture.cert.id), []);
    // The contractor's VO01 application line resolves into CV-0001 once, with the allocation and assessments.
    const grouped = await groupSave({ packageId: fixture.packageId, groupId: fixture.group.groupId, expectedVersion: await groupVersion(fixture),
      claim: { contractorClaim: 4000, certificateId: fixture.cert.id, applicationVariationLineId: vo01.id },
      allocation: { basis: 'contractor_breakdown', lines: [{ ref: fixture.items[0], value: 1500 }, { ref: fixture.items[1], value: 2500 }] },
      certificateId: fixture.cert.id, assessments: [{ ref: fixture.items[0], currentAssessment: 1500, basis: 'Road cleaning' }, { ref: fixture.items[1], currentAssessment: 2500, basis: 'Skips' }] });
    assert.equal(grouped.status, 200, JSON.stringify(grouped.body));
    const second = await groupSave({ packageId: fixture.packageId, groupId: fixture.group.groupId, expectedVersion: await groupVersion(fixture), claim: { contractorClaim: 4000, certificateId: fixture.cert.id, applicationVariationLineId: vo01.id } });
    assert.equal(second.status, 409, JSON.stringify(second.body));
    assert.deepEqual((await certificateAssessments(fixture.cert.id)).map((entry) => [entry.variation_reference, Number(entry.n)]), [['VA-0001', 1500], ['VA-0002', 2500]]);
  });

  test('Valhalla S0019 CVR: explicit Site Start absorption and payment-discovered certification keep their rules; formalisation never changes the EFC', async () => {
    const fixture = await s0019();
    const [clean, skips] = fixture.items;
    // QS absorbed all of VA-0001 and £1,000 of VA-0002 within the Site Start budget.
    const absorbed = [[clean, 2500], [skips, 1000]];
    const before = await cvr(fixture.development, { budgets: S19_SITE_START, absorbed });
    assert.deepEqual(cvrFull(before, ['3380', '3410']), { 3380: { committed: 0, uncommitted: 27500, exposure: 0, efc: 27500 }, 3410: { committed: 0, uncommitted: 62500, exposure: 4000, efc: 66500 } });
    const created = await directVo(fixture, { lines: [{ code: '3380', value: 2500 }, { code: '3410', value: 5000 }], links: fixture.items });
    assert.equal((await issue(created.body)).status, 200);
    const after = await cvr(fixture.development, { budgets: S19_SITE_START, absorbed });
    // Absorbed amounts consume the allowance as the QS decided; only the additional £4,000 keeps its allowance.
    assert.deepEqual(cvrFull(after, ['3380', '3410']), { 3380: { committed: 2500, uncommitted: 25000, exposure: 0, efc: 27500 }, 3410: { committed: 5000, uncommitted: 61500, exposure: 0, efc: 66500 } });
    assertLockable(after);

    // Payment-discovered certification (no formal authority) keeps its existing treatment; a VO issued
    // afterwards formalises it without changing the EFC or duplicating the allowance.
    const second = await s0019();
    const cert = await draftCertificate(second.packageId);
    const assessed = await groupSave({ packageId: second.packageId, groupId: second.group.groupId, expectedVersion: second.group.group.version, certificateId: cert.id,
      assessments: [{ ref: second.items[1], currentAssessment: 5000, basis: 'Skips certified before instruction' }] });
    assert.equal(assessed.status, 200, JSON.stringify(assessed.body));
    await submitCertificate(second.packageId, cert.id);
    await lockCertificate(second.packageId, cert.id);
    const discovered = await cvr(second.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(discovered, ['3410']), { 3410: { committed: 0, uncommitted: 57500, exposure: 5000, efc: 67500 } });
    assert.equal(discovered['3410'].certified, 5000);
    const formalised = await directVo(second, { lines: [{ code: '3410', value: 5000 }], links: [second.items[1]] });
    assert.equal((await issue(formalised.body)).status, 200);
    const later = await cvr(second.development, { budgets: S19_SITE_START });
    assert.deepEqual(cvrFull(later, ['3380', '3410']), { 3380: { committed: 0, uncommitted: 27500, exposure: 2500, efc: 30000 }, 3410: { committed: 5000, uncommitted: 62500, exposure: 0, efc: 67500 } });
    assertLockable(later);
  });

  test('Valhalla S0019: a direct VO without VA or CE may carry several active company codes, including codes outside the order; invalid codes are refused', async () => {
    const fixture = await s0019();
    const created = await directVo(fixture, { description: 'Additional site welfare', lines: [{ code: '5110', value: 1200, description: 'Welfare cabin hire' }, { code: '3380', value: 300, description: 'Road sweeper' }] });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.deepEqual(created.body.lines.map((line) => [line.costCode, line.netValue, line.linkedVariationAccountItem ?? null]), [['5110', 1200, null], ['3380', 300, null]]);
    assert.equal((await issue(created.body)).status, 200);
    // Independent instructed work: formal contract rises, the CV-0001 exposure is untouched.
    assert.deepEqual(await position(fixture), { formal: 859500, exposure: 7500, forecast: 867000, certified: 0, remaining: 867000 });
    const rows = await cvr(fixture.development, { budgets: S19_BUDGETS });
    assert.deepEqual([rows['5110'].committed, rows['3380'].committed, rows['3380'].changeExposure], [359200, 300, 2500]);
    // An inactive or unknown code is refused.
    const inactive = (await pool.query("INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1,$2,'Retired',false) RETURNING id", [clientId, `X${run}`.slice(0, 20)])).rows[0].id;
    const refused = await voApi().post('/api/variation-orders/direct').send({ developmentId: fixture.development.id, packageId: fixture.packageId, sourcePoNumber: fixture.po.poNumber, supplierId: fixture.supplierId, description: 'Retired code',
      lines: [{ costCodeId: inactive, costCode: 'X', description: 'Retired', netValue: 10 }], directInstruction: { treatment: 'independent', reason: 'Separate work', reviewedEvidence: (await voApi().get(`/api/variation-orders/direct-overlaps/${fixture.packageId}`)).body.records.map(({ type, id }) => ({ type, id })) } });
    assert.equal(refused.status, 400);
    await pool.query('DELETE FROM cost_codes WHERE id=$1', [inactive]);
  });

}
