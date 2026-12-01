// PO-001 Slice 0: read-only historical attribution diagnostic against representative local fixtures.
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const { runAttributionDiagnostic } = require('../services/po001AttributionDiagnostic');

const clients = [];
const approvedPo = (header, lines) => ({ type: 'S', status: 'Approved', approval: { status: 'Approved' }, supplierId: 'sup', costRef: { costCode: header }, items: lines.map((costCode) => ({ costCode, amount: 100 })) });

async function seedTenant(label) {
  const suffix = randomUUID().slice(0, 8);
  const client = (await pool.query("INSERT INTO clients(code,name,is_active) VALUES($1,$2,false) RETURNING id", [`PO001_${label}_${suffix}`, `PO-001 diagnostic ${label}`])).rows[0].id;
  clients.push(client);
  for (const [code, active] of [['5571', true], ['5510', true], ['5520', true], ['55 20', true], ['5999', false]]) await pool.query('INSERT INTO cost_codes(client_id,code,is_active) VALUES($1,$2,$3)', [client, code, active]);
  const dev = `dev-po001-${label}-${suffix}`;
  await pool.query("INSERT INTO developments(id,client_id,job_number,development_name,status,payload) VALUES($1,$2,$3,'Diagnostic Road','live','{}')", [dev, client, `J-${suffix}`]);
  const pkg = async (supplier, code) => (await pool.query('INSERT INTO packages(client_id,development_id,supplier_id,cost_code,order_key) VALUES($1,$2,$3,$4,$5) RETURNING id', [client, dev, supplier, code, `${dev}::${supplier}::${code}`])).rows[0].id;
  const p1 = await pkg('sup1', '5571'), p2 = await pkg('sup2', '5999'), p3 = await pkg('sup1', '5510');
  const po = async (name, payload) => { const number = `${name}-${suffix}`; await pool.query('INSERT INTO purchase_orders(po_number,payload,client_id) VALUES($1,$2::jsonb,$3)', [number, JSON.stringify(payload), client]); return number; };
  const a1 = await po('A1', approvedPo('5571 — External Works', ['5571 — External Works', '5510']));
  const a2 = await po('A2', approvedPo('5571', ['5571']));
  const a3 = await po('A3', approvedPo('5999 Retired', ['5520 — Drainage']));
  const a4 = await po('A4', { ...approvedPo('5571', ['5510']), status: 'Draft', approval: { status: 'Draft' } });
  for (const [packageId, number] of [[p1, a1], [p1, a2], [p2, a3], [p3, a1]]) await pool.query('INSERT INTO package_purchase_orders(package_id,client_id,po_number) VALUES($1,$2,$3)', [packageId, client, number]);
  const family = (await pool.query("INSERT INTO subcontract_terms_families(client_id,name) VALUES($1,'Diagnostic terms') RETURNING id", [client])).rows[0].id;
  const version = (await pool.query("INSERT INTO subcontract_terms_versions(client_id,family_id,revision_number,status) VALUES($1,$2,1,'published') RETURNING id", [client, family])).rows[0].id;
  await pool.query("INSERT INTO purchase_order_terms_bindings(client_id,po_number,terms_version_id,resolved_source) VALUES($1,$2,$3,'tenant_default')", [client, a2, version]);
  const certificate = (await pool.query("INSERT INTO package_payment_certificates(client_id,package_id,development_id,order_key,certificate_number,status,certificate_date,payload) VALUES($1,$2,$3,$4,1,'submitted','2026-11-30','{}') RETURNING id", [client, p1, dev, `${dev}::sup1::5571`])).rows[0].id;
  const locked = (await pool.query("INSERT INTO cvr_periods(client_id,development_id,period_key,period_label,status,commentary,submitted_at,submitted_by,approved_at,approved_by,budget_source) VALUES($1,$2,'P01','November','locked','{}'::jsonb,NOW(),'fixture',NOW(),'fixture','legacy_cvr') RETURNING id", [client, dev])).rows[0].id;
  await pool.query("INSERT INTO cvr_periods(client_id,development_id,period_key,period_label,status) VALUES($1,$2,'P02','December','draft')", [client, dev]);
  return { client, dev, p1, p2, p3, a1, a2, a3, a4, certificate, locked };
}

// Isolated tenant whose ONLY finding is of one kind, with a certificate and a locked CVR period.
async function seedSingleFinding(label, payload, extraPos = []) {
  const suffix = randomUUID().slice(0, 8);
  const client = (await pool.query("INSERT INTO clients(code,name,is_active) VALUES($1,$2,false) RETURNING id", [`PO001_${label}_${suffix}`, `PO-001 ${label}`])).rows[0].id;
  clients.push(client);
  await pool.query("INSERT INTO cost_codes(client_id,code,is_active) VALUES($1,'5571',true)", [client]);
  const dev = `dev-po001-${label}-${suffix}`;
  await pool.query("INSERT INTO developments(id,client_id,job_number,development_name,status,payload) VALUES($1,$2,$3,'Single Finding Road','live','{}')", [dev, client, `J-${suffix}`]);
  const pkg = (await pool.query('INSERT INTO packages(client_id,development_id,supplier_id,cost_code,order_key) VALUES($1,$2,$3,$4,$5) RETURNING id', [client, dev, 'sup', '5571', `${dev}::sup::5571`])).rows[0].id;
  const number = `F-${suffix}`;
  await pool.query('INSERT INTO purchase_orders(po_number,payload,client_id) VALUES($1,$2::jsonb,$3)', [number, JSON.stringify(payload), client]);
  await pool.query('INSERT INTO package_purchase_orders(package_id,client_id,po_number) VALUES($1,$2,$3)', [pkg, client, number]);
  for (const [name, extra] of extraPos) await pool.query('INSERT INTO purchase_orders(po_number,payload,client_id) VALUES($1,$2::jsonb,$3)', [`${name}-${suffix}`, JSON.stringify(extra), client]);
  const certificate = (await pool.query("INSERT INTO package_payment_certificates(client_id,package_id,development_id,order_key,certificate_number,status,certificate_date,payload) VALUES($1,$2,$3,$4,1,'submitted','2026-11-30','{}') RETURNING id", [client, pkg, dev, `${dev}::sup::5571`])).rows[0].id;
  const locked = (await pool.query("INSERT INTO cvr_periods(client_id,development_id,period_key,period_label,status,commentary,submitted_at,submitted_by,approved_at,approved_by,budget_source) VALUES($1,$2,'P01','November','locked','{}'::jsonb,NOW(),'fixture',NOW(),'fixture','legacy_cvr') RETURNING id", [client, dev])).rows[0].id;
  return { client, pkg, number, certificate, locked };
}

async function readOnlyReport(clientId) {
  const db = await pool.connect();
  try { await db.query('BEGIN READ ONLY'); const report = await runAttributionDiagnostic(db, { clientId }); await db.query('ROLLBACK'); return report; } finally { db.release(); }
}

test.before(async () => { if (isDbConfigured()) await prepareIntegrationTestDatabase(pool); });
test.after(async () => {
  if (isDbConfigured() && clients.length) {
    await pool.query('DELETE FROM purchase_order_terms_bindings WHERE client_id=ANY($1::uuid[])', [clients]);
    await pool.query('DELETE FROM subcontract_terms_versions WHERE client_id=ANY($1::uuid[])', [clients]);
    await pool.query('DELETE FROM purchase_orders WHERE client_id=ANY($1::uuid[])', [clients]);
    await pool.query('DELETE FROM clients WHERE id=ANY($1::uuid[])', [clients]);
  }
  await pool.end();
});

test('reports header/line conflicts, unresolved and ambiguous codes, mixed terms, repeated membership and potentially affected evidence', async (t) => {
  if (!isDbConfigured()) return t.skip();
  const a = await seedTenant('A');
  const before = (await pool.query('SELECT count(*)::int n FROM package_purchase_orders WHERE client_id=$1', [a.client])).rows[0].n;
  const report = await readOnlyReport(a.client);
  const f = report.findings;

  assert.equal(report.reportOnly, true);
  assert.deepEqual(f.headerLineConflicts.map((item) => item.poNumber).sort(), [a.a1, a.a3].sort(), 'draft A4 is not historical approved evidence');
  assert.deepEqual(f.headerLineConflicts.find((item) => item.poNumber === a.a1).packages.sort(), [a.p1, a.p3].sort());
  assert.deepEqual(f.unresolvedCodes.map(({ poNumber, reference, state }) => `${poNumber}|${reference}|${state}`).sort(), [`${a.a3}|5520 — Drainage|ambiguous`, `${a.a3}|5999 Retired|unresolved`].sort());
  assert.equal(f.mixedTerms.length, 1);
  assert.equal(f.mixedTerms[0].packageId, a.p1);
  assert.deepEqual(f.missingAttribution, [], 'every approved PO here has a header code');
  assert.deepEqual(f.repeatedMembership.map((item) => item.poNumber), [a.a1]);
  const affected = report.potentiallyAffected;
  assert.deepEqual(affected.packages.map((item) => item.packageId).sort(), [a.p1, a.p2, a.p3].sort());
  assert.deepEqual(affected.packages.find((item) => item.packageId === a.p2).reasons, ['code_ambiguous', 'code_unresolved', 'headerLineConflict']);
  assert.deepEqual(affected.certificates.map((item) => item.certificateId), [a.certificate]);
  assert.deepEqual(affected.certificates[0].reasons, ['headerLineConflict', 'mixedTerms', 'repeatedMembership']);
  assert.deepEqual(affected.cvrPeriods.map((item) => [item.periodKey, item.locked]), [['P01', true], ['P02', false]]);
  assert.deepEqual(affected.cvrPeriods.filter((item) => item.locked).map((item) => item.periodId), [a.locked]);
  assert.deepEqual(report.provenFinancialErrors, [], 'potentially affected evidence is not reported as proven error');
  assert.deepEqual(report.summary, { headerLineConflicts: 2, unresolvedCodes: 2, missingAttribution: 0, mixedTerms: 1, repeatedMembership: 1, potentiallyAffectedPackages: 3, potentiallyAffectedCertificates: 1, potentiallyAffectedCvrPeriods: 2, potentiallyAffectedLockedCvrPeriods: 1, provenFinancialErrors: 0 });
  const after = (await pool.query('SELECT count(*)::int n FROM package_purchase_orders WHERE client_id=$1', [a.client])).rows[0].n;
  assert.equal(after, before, 'nothing is redistributed or rewritten');
});

test('unresolved-code-only finding identifies its potentially affected certificate and CVR period', async (t) => {
  if (!isDbConfigured()) return t.skip();
  // Header and line agree (no conflict), one package, unbound terms: the code is the only finding.
  // An unresolved PO outside every package names no evidence.
  const s = await seedSingleFinding('UNRES', approvedPo('5572', ['5572']), [['LOOSE', approvedPo('8888', ['8888'])]]);
  const report = await readOnlyReport(s.client);
  assert.deepEqual(report.findings.unresolvedCodes.map((item) => [item.reference, item.state, item.packages]).sort(), [['5572', 'unresolved', [s.pkg]], ['8888', 'unresolved', []]]);
  assert.deepEqual(report.findings.headerLineConflicts, []);
  assert.deepEqual(report.findings.mixedTerms, []);
  assert.deepEqual(report.findings.repeatedMembership, []);
  assert.deepEqual(report.findings.missingAttribution, []);
  assert.deepEqual(report.potentiallyAffected.packages, [{ packageId: s.pkg, reasons: ['code_unresolved'] }]);
  assert.deepEqual(report.potentiallyAffected.certificates.map((item) => [item.certificateId, item.reasons]), [[s.certificate, ['code_unresolved']]]);
  assert.deepEqual(report.potentiallyAffected.cvrPeriods.map((item) => [item.periodId, item.locked]), [[s.locked, true]]);
  assert.deepEqual(report.provenFinancialErrors, []);
});

test('missing-attribution-only finding identifies evidence; legitimately absent optional codes are not findings', async (t) => {
  if (!isDbConfigured()) return t.skip();
  const payload = { ...approvedPo('', []), costRef: {}, items: [{ description: 'Kerbs', amount: 2500 }, { description: 'Note only', amount: 0 }] };
  // Optional absences (not findings): a priced line inheriting its header code, and an unpriced note line.
  const optional = { ...approvedPo('5571', []), items: [{ description: 'Inherits header', amount: 900 }, { description: 'Note', amount: 0 }] };
  const s = await seedSingleFinding('MISSING', payload, [['OPT', optional]]);
  const report = await readOnlyReport(s.client);
  assert.deepEqual(report.findings.missingAttribution.map(({ poNumber, field, lineIndex, amount, packages }) => [poNumber, field, lineIndex, amount, packages]),
    [[s.number, 'header', null, null, [s.pkg]], [s.number, 'line', 0, 2500, [s.pkg]]]);
  assert.deepEqual(report.findings.unresolvedCodes, [], 'blank references are missing attribution, not unresolved codes');
  assert.deepEqual(report.findings.headerLineConflicts, []);
  assert.deepEqual(report.potentiallyAffected.packages, [{ packageId: s.pkg, reasons: ['missingAttribution'] }]);
  assert.deepEqual(report.potentiallyAffected.certificates.map((item) => item.certificateId), [s.certificate]);
  assert.deepEqual(report.potentiallyAffected.cvrPeriods.map((item) => item.periodId), [s.locked]);
  assert.equal(report.summary.missingAttribution, 2);
  assert.equal(report.summary.provenFinancialErrors, 0);
});

test('is tenant-scoped: another tenant with the same patterns is never reported', async (t) => {
  if (!isDbConfigured()) return t.skip();
  const a = await seedTenant('ISO-A');
  const b = await seedTenant('ISO-B');
  const report = await runAttributionDiagnostic(pool, { clientId: a.client });
  const everything = JSON.stringify(report);
  for (const value of [b.client, b.p1, b.p2, b.p3, b.certificate, b.locked, b.a1, b.a3]) assert.equal(everything.includes(value), false, `tenant B ${value} leaked`);
  await assert.rejects(() => runAttributionDiagnostic(pool, {}), /tenant clientId is required/);
});
