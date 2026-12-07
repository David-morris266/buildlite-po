// Hosted UAT regression: Welford Road S0017/VO-0001. The package cost code is stored as the
// PO picker label ("5571 — External Works", lowercased by package materialisation), while
// Cost Code Master holds "5571". Direct VOs must inherit the canonical package code.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const repository = require('../services/variationOrderRepository');
const { resolveCanonicalCostCode, sameCostCodeIdentity } = require('../services/costCodeIdentity');

const clients = [];
const HOSTED_PACKAGE_CODE = '5571 — external works';

async function seed(label, { masterCodes = [['5571', 'External Works', true], ['5105', 'Groundworks', true]], packageCode = HOSTED_PACKAGE_CODE } = {}) {
  const client = (await pool.query("INSERT INTO clients(code,name,is_active) VALUES($1,$2,false) RETURNING *", [`VOCC_${label}_${randomUUID().slice(0, 8)}`, `VO cost code ${label}`])).rows[0];
  clients.push(client.id);
  for (const [code, description, active] of masterCodes) await pool.query('INSERT INTO cost_codes(client_id,code,description,is_active) VALUES($1,$2,$3,$4)', [client.id, code, description, active]);
  const development = `dev-vocc-${label}-${randomUUID()}`;
  await pool.query("INSERT INTO developments(id,client_id,job_number,development_name,status,payload) VALUES($1,$2,$3,'Welford Road','live','{}')", [development, client.id, `JOB-${randomUUID().slice(0, 6)}`]);
  const pkg = (await pool.query('INSERT INTO packages(client_id,development_id,supplier_id,cost_code,order_key) VALUES($1,$2,$3,$4,$5) RETURNING *', [client.id, development, 'notice-test-contractor', packageCode, `subcontract:${randomUUID()}`])).rows[0];
  const po = `S0017-${randomUUID().slice(0, 6)}`;
  await pool.query('INSERT INTO package_purchase_orders(package_id,client_id,po_number) VALUES($1,$2,$3)', [pkg.id, client.id, po]);
  await pool.query('INSERT INTO purchase_orders(client_id,po_number,payload) VALUES($1,$2,$3::jsonb)', [client.id, po, JSON.stringify({ status: 'Approved', type: 'S', costRef: { costCode: '5571 — External Works' } })]);
  return { client, development, pkg, po };
}

// Mirrors DirectVariationOrderPanel: the line carries order.costCode (the package label) and no canonical ID.
async function createHostedShapeDraft(s, lineCode = '5571 — External Works') {
  const overlap = await repository.listDirectVariationOrderOverlaps(s.client.id, s.pkg.id, null);
  return repository.createDirectVariationOrder(s.client.id, {
    developmentId: s.development, packageId: s.pkg.id, sourcePoNumber: s.po, supplierId: s.pkg.supplier_id,
    description: 'Further works to plot 3 drainage runs', sourceCommercialEvents: [],
    lines: [{ costCode: lineCode, description: 'Further works to plot 3 drainage runs', netValue: 1750 }],
    directInstruction: { treatment: 'independent', reason: 'Separate drainage works', reviewedEvidence: overlap.records.map(({ type, id }) => ({ type, id })) },
  });
}

// Reproduces the row exactly as hosted: source reference present, canonical identity absent.
async function forceLegacyUnresolvedLine(s, voId) {
  await pool.query("UPDATE variation_order_lines SET cost_code_id=NULL,cost_code='5571 — External Works',cost_code_description='',cost_code_source_evidence='5571 — External Works' WHERE client_id=$1 AND variation_order_id=$2", [s.client.id, voId]);
}

test.before(async () => { if (isDbConfigured()) await prepareIntegrationTestDatabase(pool); });
test.after(async () => {
  if (isDbConfigured() && clients.length) {
    await pool.query('DELETE FROM purchase_orders WHERE client_id=ANY($1::uuid[])', [clients]);
    await pool.query('DELETE FROM clients WHERE id=ANY($1::uuid[])', [clients]);
  }
  await pool.end();
});

test('identity uses the platform cost-code key rule and never crosses tenants', async t => {
  if (!isDbConfigured()) return t.skip();
  assert.equal(sameCostCodeIdentity('5571 — External Works', '5571'), true);
  assert.equal(sameCostCodeIdentity(HOSTED_PACKAGE_CODE, '5571'), true);
  assert.equal(sameCostCodeIdentity('5571 — External Works', '5105'), false);
  assert.equal(sameCostCodeIdentity('', ''), false);
  const withCode = await seed('ISO-A'), withoutCode = await seed('ISO-B', { masterCodes: [['5105', 'Groundworks', true]] });
  assert.equal((await resolveCanonicalCostCode(pool, withCode.client.id, HOSTED_PACKAGE_CODE)).state, 'resolved');
  const foreign = await resolveCanonicalCostCode(pool, withoutCode.client.id, HOSTED_PACKAGE_CODE);
  assert.equal(foreign.state, 'missing'); assert.match(foreign.message, /Company Cost Codes/);
});

test('new direct draft inherits the canonical package code, saves, reloads and submits without selection', async t => {
  if (!isDbConfigured()) return t.skip();
  const s = await seed('NEW');
  const created = await createHostedShapeDraft(s);
  assert.equal(created.ok, true, created.message);
  const line = created.variationOrder.lines[0];
  assert.ok(line.costCodeId, 'canonical Cost Code Master ID is hydrated at creation');
  assert.equal(line.costCode, '5571');
  assert.equal(line.costCodeSourceEvidence, '5571 — External Works');
  assert.equal(created.variationOrder.packageCostCodeAuthority.state, 'resolved');
  const saved = await repository.updateDraftVariationOrder(s.client.id, created.variationOrder.id, { version: created.variationOrder.version, description: created.variationOrder.description, lines: created.variationOrder.lines });
  assert.equal(saved.ok, true, saved.message);
  const reloaded = await repository.loadVariationOrder(s.client.id, created.variationOrder.id);
  assert.equal(reloaded.lines[0].costCodeId, line.costCodeId); assert.equal(reloaded.lines[0].netValue, 1750);
  const submitted = await repository.transitionVariationOrder(s.client.id, reloaded.id, 'submit', { version: reloaded.version });
  assert.equal(submitted.ok, true, submitted.message); assert.equal(submitted.variationOrder.status, 'submitted');
});

test('existing hosted-shape draft recovers on Submit without deletion, re-entry or reselection', async t => {
  if (!isDbConfigured()) return t.skip();
  const s = await seed('EXISTING');
  const created = await createHostedShapeDraft(s); assert.equal(created.ok, true, created.message);
  await forceLegacyUnresolvedLine(s, created.variationOrder.id);
  const before = await repository.loadVariationOrder(s.client.id, created.variationOrder.id);
  assert.equal(before.lines[0].costCodeId, null);
  assert.equal(before.packageCostCodeAuthority.state, 'resolved', 'read is diagnostic only and exposes the inheritable package code');
  const submitted = await repository.transitionVariationOrder(s.client.id, before.id, 'submit', { version: before.version });
  assert.equal(submitted.ok, true, submitted.message);
  const after = await repository.loadVariationOrder(s.client.id, before.id);
  assert.equal(after.id, before.id); assert.equal(after.variationOrderNumber, before.variationOrderNumber);
  assert.ok(after.lines[0].costCodeId); assert.equal(after.lines[0].costCode, '5571');
  assert.equal(after.lines[0].costCodeSourceEvidence, '5571 — External Works', 'historical source evidence is preserved');
  assert.equal(after.lines[0].netValue, 1750);
  assert.ok(after.audit.some(entry => entry.action === 'cost_code_inherited'), 'inheritance is audited');
});

test('existing hosted-shape draft also recovers through an ordinary Save', async t => {
  if (!isDbConfigured()) return t.skip();
  const s = await seed('SAVE');
  const created = await createHostedShapeDraft(s); assert.equal(created.ok, true, created.message);
  await forceLegacyUnresolvedLine(s, created.variationOrder.id);
  const draft = await repository.loadVariationOrder(s.client.id, created.variationOrder.id);
  const saved = await repository.updateDraftVariationOrder(s.client.id, draft.id, { version: draft.version, description: draft.description, lines: draft.lines });
  assert.equal(saved.ok, true, saved.message);
  assert.ok(saved.variationOrder.lines[0].costCodeId); assert.equal(saved.variationOrder.lines[0].costCodeSourceEvidence, '5571 — External Works');
});

test('missing canonical authority is actionable, retains the draft and submits after administrator correction', async t => {
  if (!isDbConfigured()) return t.skip();
  const s = await seed('MISSING', { masterCodes: [['5105', 'Groundworks', true]] });
  const created = await createHostedShapeDraft(s); assert.equal(created.ok, true, created.message);
  assert.equal(created.variationOrder.lines[0].costCodeId, null);
  assert.equal(created.variationOrder.packageCostCodeAuthority.state, 'missing');
  assert.match(created.variationOrder.packageCostCodeAuthority.message, /5571 is not in Company Cost Codes/);
  const refused = await repository.transitionVariationOrder(s.client.id, created.variationOrder.id, 'submit', { version: created.variationOrder.version });
  assert.equal(refused.status, 400); assert.match(refused.message, /5571 is not in Company Cost Codes.*administrator/);
  assert.equal((await repository.loadVariationOrder(s.client.id, created.variationOrder.id)).status, 'draft');
  await pool.query("INSERT INTO cost_codes(client_id,code,description,is_active) VALUES($1,'5571','External Works',true)", [s.client.id]);
  const submitted = await repository.transitionVariationOrder(s.client.id, created.variationOrder.id, 'submit', { version: created.variationOrder.version });
  assert.equal(submitted.ok, true, submitted.message);
});

test('inactive canonical authority is explained rather than guessed', async t => {
  if (!isDbConfigured()) return t.skip();
  const inactive = await seed('INACTIVE', { masterCodes: [['5571', 'External Works', false]] });
  assert.equal((await resolveCanonicalCostCode(pool, inactive.client.id, HOSTED_PACKAGE_CODE)).state, 'inactive');
  const created = await createHostedShapeDraft(inactive); assert.equal(created.ok, true, created.message);
  const refused = await repository.transitionVariationOrder(inactive.client.id, created.variationOrder.id, 'submit', { version: created.variationOrder.version });
  assert.equal(refused.status, 400); assert.match(refused.message, /inactive/);
});

// Product Owner decision (7 December 2026): a direct VO may use any active company cost code.
test('label-coded packages: a direct VO may use another active company cost code, on creation and in Draft', async t => {
  if (!isDbConfigured()) return t.skip();
  const s = await seed('ALT');
  const alternative = await createHostedShapeDraft(s, '5105');
  assert.equal(alternative.ok, true, alternative.message); assert.equal(alternative.variationOrder.lines[0].costCode, '5105');
  const created = await createHostedShapeDraft(s); assert.equal(created.ok, true, created.message);
  const codes = (await pool.query("SELECT id,code FROM cost_codes WHERE client_id=$1", [s.client.id])).rows;
  const other = codes.find(code => code.code === '5105');
  const changed = await repository.updateDraftVariationOrder(s.client.id, created.variationOrder.id, { version: created.variationOrder.version, description: created.variationOrder.description, lines: [{ ...created.variationOrder.lines[0], costCodeId: other.id, costCode: '5105' }] });
  assert.equal(changed.ok, true, changed.message); assert.equal(changed.variationOrder.lines[0].costCode, '5105');
});
