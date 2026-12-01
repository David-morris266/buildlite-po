// PO-001 Slice 0: read-only historical attribution diagnostic (design addendum safeguard 9).
//
// Reports, per tenant, existing evidence that a later contractual multi-code model must not
// guess about. It only SELECTs: nothing is redistributed, recoded or repaired.
// Findings (each names the packages the PO belongs to):
//   1. header/line conflicts  - an approved subcontract PO whose line codes differ from its header code
//   2. unresolved codes       - PO header or line codes without exactly one active canonical code
//                               (states: unresolved, ambiguous, inactive)
//   3. missing attribution    - a required code is absent: the PO header code, or a priced line
//                               with no code of its own and no header code to inherit. A blank
//                               code on an unpriced (zero-value) line is legitimately optional.
//   4. mixed terms            - a package whose POs are bound to different terms revisions (or bound/unbound)
//   5. repeated membership    - one PO number in more than one package
// Potentially affected evidence: certificates of every package named by any finding, and the
// CVR periods of those packages' developments. These are records to REVIEW; the diagnostic
// does not prove that any of them is financially wrong (provenFinancialErrors is always empty).
const { costCodeKey } = require('./costCodeIdentity');

const text = (value) => String(value ?? '').trim();
const isApprovedSubcontract = (payload) => text(payload?.type).toUpperCase() === 'S'
  && ['approved'].includes(text(payload?.approval?.status || payload?.status).toLowerCase()) && payload?.archived !== true;
const lineAmount = (item) => {
  for (const field of ['amount', 'netValue', 'net_value', 'total', 'value']) {
    const number = Number(item?.[field]);
    if (Number.isFinite(number) && item?.[field] !== null && item?.[field] !== '') return number;
  }
  const quantity = Number(item?.quantity ?? item?.qty), rate = Number(item?.rate ?? item?.unitPrice);
  return Number.isFinite(quantity) && Number.isFinite(rate) ? quantity * rate : 0;
};

async function runAttributionDiagnostic(db, { clientId }) {
  if (!clientId) throw new Error('A tenant clientId is required.');
  const [pos, codes, memberships, bindings] = await Promise.all([
    db.query('SELECT po_number, payload FROM purchase_orders WHERE client_id=$1 ORDER BY po_number', [clientId]),
    db.query('SELECT id, code, is_active FROM cost_codes WHERE client_id=$1', [clientId]),
    db.query(`SELECT ppo.po_number, p.id package_id, p.order_key, p.cost_code, p.development_id
      FROM package_purchase_orders ppo JOIN packages p ON p.client_id=ppo.client_id AND p.id=ppo.package_id
      WHERE ppo.client_id=$1 ORDER BY p.order_key, ppo.po_number`, [clientId]),
    db.query('SELECT po_number, terms_version_id FROM purchase_order_terms_bindings WHERE client_id=$1', [clientId]),
  ]);
  const byKey = new Map();
  for (const row of codes.rows) { const key = costCodeKey(row.code); byKey.set(key, [...(byKey.get(key) || []), row]); }
  const resolution = (reference) => {
    const rows = byKey.get(costCodeKey(reference)) || [];
    const active = rows.filter((row) => row.is_active === true);
    if (active.length === 1) return 'resolved';
    if (active.length > 1) return 'ambiguous';
    return rows.length ? 'inactive' : 'unresolved';
  };
  const packagesByPo = new Map();
  for (const row of memberships.rows) packagesByPo.set(row.po_number, [...(packagesByPo.get(row.po_number) || []), row]);
  const packagesOf = (poNumber) => (packagesByPo.get(poNumber) || []).map((m) => m.package_id);

  const headerLineConflicts = [], unresolvedCodes = [], missingAttribution = [];
  for (const { po_number: poNumber, payload } of pos.rows) {
    if (!isApprovedSubcontract(payload)) continue;
    const packages = packagesOf(poNumber);
    const header = text(payload?.costRef?.costCode);
    const items = Array.isArray(payload?.items) ? payload.items : [];
    if (!header) missingAttribution.push({ poNumber, field: 'header', lineIndex: null, amount: null, packages });
    items.forEach((item, lineIndex) => {
      // A line without its own code inherits the header code; only when there is no header
      // code and the line is priced is attribution genuinely missing.
      if (!text(item?.costCode) && !header && lineAmount(item) !== 0) missingAttribution.push({ poNumber, field: 'line', lineIndex, amount: lineAmount(item), packages });
    });
    const lineCodes = [...new Set(items.map((item) => text(item?.costCode)).filter(Boolean))];
    const keys = new Set([header, ...lineCodes].filter(Boolean).map(costCodeKey));
    if (keys.size > 1) headerLineConflicts.push({ poNumber, headerCode: header || null, lineCodes, packages });
    for (const reference of [...new Set([header, ...lineCodes].filter(Boolean))]) {
      const state = resolution(reference);
      if (state !== 'resolved') unresolvedCodes.push({ poNumber, reference, state, packages });
    }
  }

  const bindingByPo = new Map(bindings.rows.map((row) => [row.po_number, row.terms_version_id || null]));
  const byPackage = new Map();
  for (const row of memberships.rows) byPackage.set(row.package_id, [...(byPackage.get(row.package_id) || []), row]);
  const mixedTerms = [];
  for (const [packageId, rows] of byPackage) {
    const versions = new Set(rows.map((row) => bindingByPo.get(row.po_number) || 'unbound'));
    if (versions.size > 1) mixedTerms.push({ packageId, orderKey: rows[0].order_key, poNumbers: rows.map((row) => row.po_number), termsVersions: [...versions] });
  }
  const repeatedMembership = [...packagesByPo.entries()].filter(([, rows]) => rows.length > 1)
    .map(([poNumber, rows]) => ({ poNumber, packages: rows.map((row) => ({ packageId: row.package_id, orderKey: row.order_key })) }));

  // Every finding type contributes its packages; each package records why it is named.
  const reasonsByPackage = new Map();
  const note = (packageId, reason) => { const set = reasonsByPackage.get(packageId) || new Set(); set.add(reason); reasonsByPackage.set(packageId, set); };
  for (const item of headerLineConflicts) item.packages.forEach((id) => note(id, 'headerLineConflict'));
  for (const item of unresolvedCodes) item.packages.forEach((id) => note(id, `code_${item.state}`));
  for (const item of missingAttribution) item.packages.forEach((id) => note(id, 'missingAttribution'));
  for (const item of mixedTerms) note(item.packageId, 'mixedTerms');
  for (const item of repeatedMembership) item.packages.forEach((p) => note(p.packageId, 'repeatedMembership'));
  const affectedPackageIds = [...reasonsByPackage.keys()];
  const reasonsOf = (packageId) => [...(reasonsByPackage.get(packageId) || [])].sort();

  const developmentPackages = new Map();
  for (const row of memberships.rows) if (reasonsByPackage.has(row.package_id)) {
    developmentPackages.set(row.development_id, new Set([...(developmentPackages.get(row.development_id) || []), row.package_id]));
  }
  const developmentIds = [...developmentPackages.keys()];
  const certificates = affectedPackageIds.length ? (await db.query(`SELECT id, package_id, certificate_number, status FROM package_payment_certificates
      WHERE client_id=$1 AND package_id=ANY($2::uuid[]) ORDER BY package_id, certificate_number`, [clientId, affectedPackageIds])).rows
    .map((row) => ({ certificateId: row.id, packageId: row.package_id, certificateNumber: Number(row.certificate_number), status: row.status, reasons: reasonsOf(row.package_id) })) : [];
  const cvrPeriods = developmentIds.length ? (await db.query(`SELECT id, development_id, period_key, status FROM cvr_periods
      WHERE client_id=$1 AND development_id=ANY($2::text[]) ORDER BY development_id, period_key`, [clientId, developmentIds])).rows
    .map((row) => ({ periodId: row.id, developmentId: row.development_id, periodKey: row.period_key, status: row.status, locked: row.status === 'locked',
      viaPackages: [...developmentPackages.get(row.development_id)].sort() })) : [];

  return {
    clientId,
    reportOnly: true,
    findings: { headerLineConflicts, unresolvedCodes, missingAttribution, mixedTerms, repeatedMembership },
    potentiallyAffected: {
      basis: 'Records of packages named by a finding. They require review before any contractual attribution; the diagnostic does not establish that any of them is incorrect.',
      packages: affectedPackageIds.map((packageId) => ({ packageId, reasons: reasonsOf(packageId) })),
      certificates,
      cvrPeriods,
    },
    provenFinancialErrors: [],
    summary: {
      headerLineConflicts: headerLineConflicts.length,
      unresolvedCodes: unresolvedCodes.length,
      missingAttribution: missingAttribution.length,
      mixedTerms: mixedTerms.length,
      repeatedMembership: repeatedMembership.length,
      potentiallyAffectedPackages: affectedPackageIds.length,
      potentiallyAffectedCertificates: certificates.length,
      potentiallyAffectedCvrPeriods: cvrPeriods.length,
      potentiallyAffectedLockedCvrPeriods: cvrPeriods.filter((period) => period.locked).length,
      provenFinancialErrors: 0,
    },
  };
}

module.exports = { runAttributionDiagnostic };
