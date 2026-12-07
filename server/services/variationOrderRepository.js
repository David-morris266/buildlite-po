const { pool, query } = require("../db");
const { assertServicePermission } = require('../auth/authorization');
const { PERMISSIONS } = require('../auth/permissions');
const { rowToVariationOrder } = require("./variationOrderMapper");
const { allocateNextVariationOrderNumber } = require("./variationOrderNumbering");
const {
  VARIATION_ORDER_STATUSES,
  VARIATION_ORDER_TRANSITIONS,
  VAT_TREATMENTS,
  RETENTION_TREATMENTS,
} = require("./variationOrderConstants");
const { CERTIFIABLE_EVENT_TYPES } = require("./paymentCertificateConstants");
const { buildVariationOrderCertificationReadiness } = require("./variationOrderAuthority");
const { resolveCanonicalCostCode, sameCostCodeIdentity } = require("./costCodeIdentity");

function actorFrom(body = {}) {
  return body.actor || body.updatedBy || body.createdBy || null;
}

function fail(status, message) {
  return { ok: false, status, message };
}

function signedMoney(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 100) / 100 : 0;
}

function sameMoney(left, right) {
  return Math.abs(signedMoney(left) - signedMoney(right)) < 0.005;
}

// inheritPackageCode is supplied only for direct VOs: a line carrying the package's own label-form
// reference inherits its canonical code. Other legacy labels remain review evidence for confirmation.
async function resolveDraftLineCostCodes(db, clientId, lines, { inheritPackageCode = null } = {}) {
  const ids = [...new Set((lines || []).map((line) => String(line.costCodeId || '').trim()).filter(Boolean))];
  const result = ids.length ? await db.query(
    `SELECT id,code,COALESCE(description,element,'') description
       FROM cost_codes
      WHERE client_id=$1 AND is_active=true AND id=ANY($2::uuid[])`,
    [clientId, ids]
  ) : { rows: [] };
  const byId = new Map(result.rows.map((row) => [row.id, row]));
  if (byId.size !== ids.length) {
    throw Object.assign(new Error('Every selected Variation Order Cost Code must be an active Cost Code Master record for this tenant.'), { httpStatus: 400 });
  }
  const missingCodes = [...new Set((lines || []).filter(line => !String(line.costCodeId || '').trim()).map(line => String(line.costCode || '').trim()).filter(Boolean))];
  const byCodeRows = missingCodes.length ? (await db.query(`SELECT id,code,COALESCE(description,element,'') description FROM cost_codes WHERE client_id=$1 AND is_active=true AND lower(code)=ANY($2::text[])`,[clientId,missingCodes.map(code=>code.toLowerCase())])).rows : [];
  const byCode = new Map(byCodeRows.map(row => [String(row.code).toLowerCase(),row]));
  const byKey = new Map();
  for (const reference of missingCodes.filter(code => inheritPackageCode && !byCode.has(code.toLowerCase()) && sameCostCodeIdentity(code, inheritPackageCode))) {
    const resolved = await resolveCanonicalCostCode(db, clientId, inheritPackageCode);
    if (resolved.state === 'resolved') byKey.set(reference.toLowerCase(), resolved);
  }
  return (lines || []).map((line) => {
    const costCodeId = String(line.costCodeId || '').trim() || null;
    const reference = String(line.costCode || '').trim().toLowerCase();
    const authority = costCodeId ? byId.get(costCodeId) : (byCode.get(reference) || byKey.get(reference));
    return {
      ...line,
      costCodeId: authority?.id || costCodeId,
      costCode: authority?.code || String(line.costCode || '').trim(),
      costCodeDescription: authority?.description || String(line.costCodeDescription || '').trim(),
      costCodeSourceEvidence: String(line.costCodeSourceEvidence || line.costCode || '').trim(),
    };
  });
}

function validateCreate(body = {}, { direct = false } = {}) {
  const errors = [];
  if (!String(body.developmentId || "").trim()) errors.push("developmentId is required.");
  if (!String(body.packageId || "").trim()) errors.push("packageId is required.");
  if (!String(body.sourcePoNumber || "").trim()) errors.push("sourcePoNumber is required.");
  if (!String(body.description || "").trim()) errors.push("description is required.");
  if (!Array.isArray(body.lines) || body.lines.length === 0) errors.push("At least one line is required.");
  if (!(body.sourceCommercialEvents || []).length && !body.supersedesId && !body.reversesId && !direct) {
    errors.push("At least one approved source Commercial Event is required.");
  }
  if (direct) {
    const declaration = body.directInstruction || {};
    if (!['independent', 'link_variation_account'].includes(declaration.treatment)) errors.push('Direct instruction treatment is required.');
    if (declaration.treatment === 'link_variation_account' && !String(declaration.reason || '').trim()) errors.push('Direct instruction reason is required.');
    const lineLinks = declaration.lineLinks;
    if (lineLinks != null) {
      // Valhalla UAT (S0019): one VO line per linked VA line; each line keeps its own VA identity.
      if (declaration.treatment !== 'link_variation_account') errors.push('Line links are only available when the instruction reconciles Variation Account items.');
      else if (String(declaration.variationAccountItemId || '').trim()) errors.push('Link either one Variation Account item or each line, not both.');
      else if (!Array.isArray(lineLinks) || !lineLinks.length) errors.push('Each Variation Order line needs its linked Variation Account item.');
      else {
        const count = Array.isArray(body.lines) ? body.lines.length : 0;
        const indexes = lineLinks.map((link) => Number(link?.lineIndex));
        if (lineLinks.some((link) => !String(link?.variationAccountItemId || '').trim())
            || indexes.some((index) => !Number.isInteger(index) || index < 0 || index >= count)
            || new Set(indexes).size !== indexes.length || indexes.length !== count) {
          errors.push('Each Variation Order line needs exactly one linked Variation Account item.');
        }
      }
    } else if (declaration.treatment === 'link_variation_account' && !String(declaration.variationAccountItemId || '').trim()) errors.push('Linked Variation Account item is required.');
  }
  if (body.supersedesId && body.reversesId) errors.push("A Variation Order cannot both supersede and reverse another Variation Order.");
  if (!VAT_TREATMENTS.has(body.vatTreatment || "inherit")) errors.push("vatTreatment is invalid.");
  if (!RETENTION_TREATMENTS.has(body.retentionTreatment || "inherit")) errors.push("retentionTreatment is invalid.");
  for (const [index, line] of (body.lines || []).entries()) {
    if (!String(line.costCode || "").trim()) errors.push(`lines[${index}].costCode is required.`);
    if (!String(line.description || "").trim()) errors.push(`lines[${index}].description is required.`);
    if (!Number.isFinite(Number(line.netValue))) errors.push(`lines[${index}].netValue must be finite.`);
    if (!VAT_TREATMENTS.has(line.vatTreatment || "inherit")) errors.push(`lines[${index}].vatTreatment is invalid.`);
    if (!RETENTION_TREATMENTS.has(line.retentionTreatment || "inherit")) errors.push(`lines[${index}].retentionTreatment is invalid.`);
  }
  for (const [index, source] of (body.sourceCommercialEvents || []).entries()) {
    if (!String(source.commercialEventId || source.id || "").trim()) {
      errors.push(`sourceCommercialEvents[${index}].commercialEventId is required.`);
    }
    if (source.allocatedValue != null && !Number.isFinite(Number(source.allocatedValue))) {
      errors.push(`sourceCommercialEvents[${index}].allocatedValue must be finite.`);
    }
  }
  return errors;
}

async function loadPotentialDirectOverlaps(db, clientId, packageId) {
  const [events, items] = await Promise.all([
    db.query(`SELECT id,event_number reference,description,status FROM commercial_events
      WHERE client_id=$1 AND package_id=$2 AND status IN('submitted','approved','includedInCertificate')
        AND COALESCE(relationship_type,'')<>'recovery' AND COALESCE(event_type,'')<>'budgetTransfer'
      ORDER BY created_at,id`, [clientId, packageId]),
    db.query(`SELECT id,variation_reference reference,description,status FROM package_variation_account_items
      WHERE client_id=$1 AND package_id=$2 AND status='active' ORDER BY created_at,id`, [clientId, packageId]),
  ]);
  return [
    ...events.rows.map((row) => ({ type: 'commercial_event', ...row })),
    ...items.rows.map((row) => ({ type: 'variation_account', ...row })),
  ];
}

function evidenceKey(value) {
  return `${String(value?.type || '')}:${String(value?.id || '')}`;
}

// The Variation Account item each line of a direct VO reconciles: its own per-line link (Valhalla
// UAT S0019, one VO across several VA lines), or the single item every line of an earlier direct
// VO reconciles.
function directLineItems(direct, lines) {
  if (direct?.treatment !== 'link_variation_account') return new Map();
  if (Array.isArray(direct.lineLinks)) return new Map(direct.lineLinks.map((link) => [String(link.lineId), String(link.variationAccountItemId)]));
  return new Map((lines || []).map((line) => [String(line.id), String(direct.variationAccountItemId || '')]));
}

function linkedItemIds(direct) {
  if (direct?.treatment !== 'link_variation_account') return [];
  const ids = Array.isArray(direct.lineLinks) ? direct.lineLinks.map((link) => link.variationAccountItemId) : [direct.variationAccountItemId];
  return [...new Set(ids.map((id) => String(id || '')).filter(Boolean))].sort();
}

// Every linked line reconciles an active VA item of this tenant and package on the same canonical
// cost code; nothing is re-attributed across codes.
async function assertDirectLinks(db, clientId, packageId, direct, lines) {
  if (direct?.treatment !== 'link_variation_account') return;
  const byLine = directLineItems(direct, lines);
  const lineIds = new Set(lines.map((line) => String(line.id)));
  if (lines.some((line) => !byLine.get(String(line.id))) || [...byLine.keys()].some((id) => !lineIds.has(id))) {
    throw Object.assign(new Error('Every line of this Variation Order must keep its linked Variation Account item. Raise a new Variation Order from the variation to change its lines.'), { httpStatus: 409 });
  }
  const ids = [...new Set(byLine.values())];
  const items = (await db.query(`SELECT id,variation_reference,cost_code,cost_code_id FROM package_variation_account_items
    WHERE client_id=$1 AND package_id=$2 AND id::text=ANY($3::text[]) AND status='active'`, [clientId, packageId, ids])).rows;
  const byId = new Map(items.map((item) => [String(item.id), item]));
  if (ids.some((id) => !byId.has(id))) throw Object.assign(new Error('The linked Variation Account item is no longer valid for this package.'), { httpStatus: 409 });
  for (const line of lines) {
    const item = byId.get(byLine.get(String(line.id)));
    const same = item.cost_code_id && line.cost_code_id
      ? String(item.cost_code_id) === String(line.cost_code_id)
      : sameCostCodeIdentity(line.cost_code, item.cost_code);
    if (!same) throw Object.assign(new Error(`VO line ${line.line_number} cannot reconcile ${item.variation_reference}, which is attributed to cost code ${item.cost_code}. VO lines cannot reconcile a VA liability attributed to a different Cost Code.`), { httpStatus: 409 });
  }
}

async function listDirectVariationOrderOverlaps(clientId, packageId, auth) {
  assertServicePermission(auth, PERMISSIONS.VO_CREATE);
  const packageRow = (await query('SELECT id FROM packages WHERE client_id=$1 AND id=$2', [clientId, packageId])).rows[0];
  if (!packageRow) return fail(404, 'Package not found.');
  return { ok: true, status: 200, records: await loadPotentialDirectOverlaps({ query }, clientId, packageId) };
}

async function loadVariationOrder(clientId, id, db = null, history = null) {
  const run = db || { query };
  const header = await run.query(
    `SELECT vo.*, p.supplier_label, p.development_name, p.cost_code AS package_cost_code
     FROM variation_orders vo JOIN packages p ON p.id=vo.package_id AND p.client_id=vo.client_id
     WHERE vo.client_id=$1 AND vo.id=$2`, [clientId, id]
  );
  if (!header.rows[0]) return null;
  const [lines, sources, audit, certificates, allocations] = await Promise.all([
    run.query("SELECT * FROM variation_order_lines WHERE client_id = $1 AND variation_order_id = $2 ORDER BY line_number", [clientId, id]),
    run.query(`SELECT l.*, ce.event_number, ce.description, ce.value, ce.status, ce.cost_code
               FROM variation_order_commercial_events l
               JOIN commercial_events ce ON ce.id = l.commercial_event_id
               WHERE l.client_id = $1 AND l.variation_order_id = $2
               ORDER BY ce.event_number`, [clientId, id]),
    run.query("SELECT * FROM variation_order_audit WHERE client_id = $1 AND variation_order_id = $2 ORDER BY created_at, id", [clientId, id]),
    history?Promise.resolve({rows:history.certificates}):run.query("SELECT payload FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND status='locked'", [clientId, header.rows[0].package_id]),
    run.query("SELECT * FROM variation_order_line_commercial_event_allocations WHERE client_id=$1 AND variation_order_id=$2 ORDER BY variation_order_line_id, commercial_event_id", [clientId, id]),
  ]);
  const sourceIds = new Set(sources.rows.map((source) => source.commercial_event_id));
  let historicCertified = 0;
  const historicBySource = new Map([...sourceIds].map((sourceId) => [sourceId, 0]));
  const subsequentByLine = new Map(lines.rows.map((line) => [line.id, 0]));
  for (const certificate of certificates.rows) {
    const payload = certificate.payload && typeof certificate.payload === "object" ? certificate.payload : {};
    for (const line of payload.commercialLines || []) {
      if (sourceIds.has(line.commercialEventId) && (!line.lineType || line.lineType === "valueInclusion")) {
        historicCertified += Number(line.amountThisCertificate) || 0;
        historicBySource.set(line.commercialEventId, signedMoney((historicBySource.get(line.commercialEventId) || 0) + Number(line.amountThisCertificate || 0)));
      }
      if (line.sourceType === "variationOrder" && line.variationOrderId === id && subsequentByLine.has(line.variationOrderLineId)) {
        subsequentByLine.set(line.variationOrderLineId, signedMoney((subsequentByLine.get(line.variationOrderLineId) || 0) + Number(line.amountThisCertificate || 0)));
      }
    }
  }
  let mappedAllocations = allocations.rows;
  if (header.rows[0].status === "issued" && lines.rows.length === 1 && sources.rows.length === 1 && mappedAllocations.length === 0) {
    const authority = signedMoney(lines.rows[0].net_value);
    const certified = signedMoney(historicBySource.get(sources.rows[0].commercial_event_id));
    mappedAllocations = [{
      variation_order_line_id: lines.rows[0].id,
      commercial_event_id: sources.rows[0].commercial_event_id,
      allocated_value: authority,
      historic_certified_value: Math.sign(certified || authority) === Math.sign(authority)
        ? Math.sign(authority || 1) * Math.min(Math.abs(certified), Math.abs(authority)) : 0,
      allocation_method: "single_line_auto",
      historic_allocation_method: "single_line_auto",
      created_at: header.rows[0].issued_at,
      created_by: header.rows[0].issued_by,
    }];
  }
  const document = rowToVariationOrder(header.rows[0], lines.rows, sources.rows, audit.rows, mappedAllocations);
  if (header.rows[0].status === VARIATION_ORDER_STATUSES.draft) {
    const authority = await resolveCanonicalCostCode(run, clientId, header.rows[0].package_cost_code);
    document.packageCostCodeAuthority = authority.state === 'resolved'
      ? { state: 'resolved', costCodeId: authority.id, code: authority.code, description: authority.description, reference: authority.reference }
      : { state: authority.state, reference: authority.reference, message: authority.message };
  }
  document.sourceCommercialEvents = document.sourceCommercialEvents.map((source) => ({
    ...source,
    historicCertifiedValue: signedMoney(historicBySource.get(source.id) || 0),
  }));
  document.certificationReadiness = buildVariationOrderCertificationReadiness({
    status: document.status,
    value: document.totalNetValue,
    historicCertified,
    lineCount: document.lines.length,
  });
  const sharedPositions=history||await require('./variationCertificationIntegrity').loadPositions(run,clientId,header.rows[0].package_id);
  document.lines = document.lines.map((line) => {
    const lineAllocations = document.sourceLineAllocations.filter((item) => item.variationOrderLineId === line.id);
    const historicAllocated = signedMoney(lineAllocations.reduce((sum, item) => sum + Number(item.historicCertifiedValue), 0));
    const subsequentCertified = signedMoney(subsequentByLine.get(line.id) || 0);
    const ownRemaining=Math.max(0,Math.abs(Number(line.netValue))-Math.abs(historicAllocated)-Math.abs(subsequentCertified));
    const shared=sharedPositions.position('vo',line.id),formal=sharedPositions.formalVoTotal('vo',line.id);
    const balance=shared.conflict?0:signedMoney(formal-shared.previousCertified);
    const remainingMagnitude=Math.min(ownRemaining,Math.sign(balance)===Math.sign(Number(line.netValue))?Math.abs(balance):0);
    return {
      ...line,
      certificationConflict: shared.conflict,
      sharedPreviouslyCertifiedValue: shared.previousCertified,
      historicCertifiedValue: historicAllocated,
      subsequentVoCertifiedValue: subsequentCertified,
      remainingCertifiableValue: signedMoney(Math.sign(Number(line.netValue) || 1) * remainingMagnitude),
      authorityAllocations: lineAllocations,
    };
  });
  document.sourceCertificationExceptions = document.sourceCommercialEvents.map((source) => {
    const certified = signedMoney(historicBySource.get(source.id) || 0);
    const allocated = signedMoney(document.sourceLineAllocations.filter((item) => item.commercialEventId === source.id)
      .reduce((sum, item) => sum + Number(item.allocatedValue), 0));
    const excess = Math.max(0, Math.abs(certified) - Math.abs(allocated));
    return { commercialEventId: source.id, eventNumber: source.eventNumber, historicCertifiedValue: certified, authorityAllocatedValue: allocated, overCertifiedAmount: signedMoney(excess) };
  }).filter((item) => item.overCertifiedAmount > 0);
  if (document.status === "issued" && document.sourceLineAllocations.length) {
    const remaining = signedMoney(document.lines.reduce((sum, line) => sum + Number(line.remainingCertifiableValue || 0), 0));
    const overCertifiedAmount = signedMoney(document.sourceCertificationExceptions.reduce((sum, item) => sum + Number(item.overCertifiedAmount || 0), 0));
    const anyRemaining = document.lines.some((line) => Math.abs(Number(line.remainingCertifiableValue || 0)) > 0.005);
    document.certificationReadiness = {
      ...document.certificationReadiness,
      isIssuedAuthority: true,
      certifiable: anyRemaining,
      historicCertifiedValue: signedMoney(document.lines.reduce((sum, line) => sum + Number(line.historicCertifiedValue || 0) + Number(line.subsequentVoCertifiedValue || 0), 0)),
      remainingCertifiableValue: remaining,
      overCertifiedAmount,
      exception: overCertifiedAmount > 0 ? `£${overCertifiedAmount.toFixed(2)} certified above Issued Variation Order authority.` : null,
      readinessReason: anyRemaining ? null : "No certifiable balance remains.",
    };
  }
  const direct = header.rows[0].terms_override?.directInstruction;
  const linkedIds = linkedItemIds(direct);
  if (linkedIds.length) {
    const byLine = directLineItems(direct, lines.rows);
    const items = new Map((await run.query(`SELECT id,variation_reference,cost_code FROM package_variation_account_items WHERE client_id=$1 AND id::text=ANY($2::text[])`,
      [clientId, linkedIds])).rows.map((item) => [String(item.id), item]));
    document.lines = document.lines.map((line) => {
      const item = items.get(byLine.get(String(line.id)));
      return item ? { ...line, linkedVariationAccountItem: { id: String(item.id), reference: item.variation_reference, costCode: item.cost_code } } : line;
    });
  }
  const conflicts=[...new Set(document.lines.map(line=>line.certificationConflict).filter(Boolean))];
  if(conflicts.length)document.certificationReadiness={...document.certificationReadiness,
    certifiable:document.lines.some(line=>!line.certificationConflict&&Math.abs(line.remainingCertifiableValue)>0.005),
    remainingCertifiableValue:signedMoney(document.lines.reduce((sum,line)=>sum+Number(line.remainingCertifiableValue||0),0)),
    exception:conflicts.join(' '),readinessReason:'Review the affected line attribution before certification.'};
  return document;
}

async function getVariationOrder(clientId, id) {
  return loadVariationOrder(clientId, id);
}

async function listVariationOrders(clientId, { packageId } = {}) {
  const params = [clientId];
  let packageClause = "";
  if (packageId) {
    params.push(packageId);
    packageClause = "AND package_id = $2";
  }
  const { rows } = await query(`SELECT id FROM variation_orders WHERE client_id = $1 ${packageClause} ORDER BY created_at, id`, params);
  const histories=new Map();
  return Promise.all(rows.map(async(row)=>{const p=(await query('SELECT package_id FROM variation_orders WHERE client_id=$1 AND id=$2',[clientId,row.id])).rows[0]?.package_id;if(!histories.has(p))histories.set(p,require('./variationCertificationIntegrity').loadPositions({query},clientId,p));return loadVariationOrder(clientId,row.id,null,await histories.get(p));}));
}

async function listCertificateReadyVariationOrderLines(clientId, packageId, db = null) {
  const run = db || { query };
  const packageResult = await run.query(
    "SELECT id,development_id,order_key FROM packages WHERE client_id=$1 AND id=$2",
    [clientId, packageId]
  );
  if (!packageResult.rows[0]) return null;
  const ids = await run.query(
    "SELECT id FROM variation_orders WHERE client_id=$1 AND package_id=$2 ORDER BY created_at,id",
    [clientId, packageId]
  );
  const variationOrders = [];
  const history=ids.rows.length?await require('./variationCertificationIntegrity').loadPositions(run,clientId,packageId):null;
  for (const item of ids.rows) variationOrders.push(await loadVariationOrder(clientId, item.id, run, history));
  return variationOrders.flatMap((vo) => (vo?.lines || []).map((line) => {
    const lineExceptions = (vo.sourceCertificationExceptions || []).filter((exception) =>
      (line.authorityAllocations || []).some((allocation) => allocation.commercialEventId === exception.commercialEventId)
    );
    const overCertifiedAmount = signedMoney(lineExceptions.reduce((sum, item) => sum + Number(item.overCertifiedAmount || 0), 0));
    const remaining = signedMoney(line.remainingCertifiableValue || 0);
    const eligible = !line.certificationConflict && vo.status === "issued" && Math.abs(remaining) > 0.005 && overCertifiedAmount === 0;
    return {
      variationOrderId: vo.id,
      variationOrderLineId: line.id,
      variationOrderReference: vo.displayReference,
      variationOrderNumber: vo.variationOrderNumber,
      sourcePoNumber: vo.sourcePoNumber,
      developmentId: vo.developmentId,
      packageId: vo.packageId,
      orderKey: vo.orderKey,
      costCode: line.costCode,
      description: line.description,
      issuedLineValue: signedMoney(line.netValue),
      historicCeCertifiedValue: signedMoney(line.historicCertifiedValue || 0),
      subsequentVoCertifiedValue: signedMoney(line.subsequentVoCertifiedValue || 0),
      previouslyCertifiedValue: line.certificationConflict?null:line.sharedPreviouslyCertifiedValue ?? signedMoney(Number(line.historicCertifiedValue || 0) + Number(line.subsequentVoCertifiedValue || 0)),
      remainingCertifiableValue: remaining,
      fullyCertified: !line.certificationConflict && vo.status === "issued" && Math.abs(remaining) <= 0.005,
      overCertifiedAmount,
      exception: line.certificationConflict || (lineExceptions.length ? lineExceptions.map((item) => `${item.eventNumber}: £${Number(item.overCertifiedAmount).toFixed(2)} historically certified above Issued VO authority.`).join(" ") : null),
      eligible,
      status: vo.status,
    };
  }));
}

async function validateCorrectiveRelationship(db, clientId, packageId, id, label) {
  if (!id) return null;
  const { rows } = await db.query(
    "SELECT id, package_id, status, terms_override FROM variation_orders WHERE client_id = $1 AND id = $2",
    [clientId, id]
  );
  if (!rows[0] || rows[0].package_id !== packageId) {
    throw Object.assign(new Error(`${label} Variation Order must belong to the same tenant and package.`), { httpStatus: 400 });
  }
  if (rows[0].status !== VARIATION_ORDER_STATUSES.issued) {
    throw Object.assign(new Error(`${label} Variation Order must already be issued.`), { httpStatus: 409 });
  }
  return rows[0];
}

// Product Owner decision (7 December 2026): a Variation Order may introduce any valid active
// company-master cost code, including codes outside the original order; neither a budget nor an
// existing commitment is a prerequisite. Line codes are validated against the Cost Code Master on
// save and Submit (resolveDraftLineCostCodes, validateVariationOrderForSubmit).
async function createDraftVariationOrder(clientId, body = {}, { actor = actorFrom(body), auth = null, creationOrigin = null } = {}) {
  assertServicePermission(auth, PERMISSIONS.VO_CREATE);
  const direct = creationOrigin === 'direct_po';
  if (!direct && (body.instructionOrigin != null || body.directInstruction != null || body.termsOverride?.directInstruction != null)) {
    return fail(400, 'Direct instruction origin can only be established by the governed Direct Variation Order route.');
  }
  const errors = validateCreate(body, { direct });
  if (errors.length) return fail(400, errors.join(" "));
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const packageResult = await db.query(
      `SELECT p.* FROM packages p JOIN developments d ON d.id = p.development_id AND d.client_id = p.client_id
       WHERE p.client_id = $1 AND p.id = $2 AND p.development_id = $3 FOR NO KEY UPDATE`,
      [clientId, body.packageId, body.developmentId]
    );
    const pkg = packageResult.rows[0];
    if (!pkg) throw Object.assign(new Error("Package/development not found for active tenant."), { httpStatus: 400 });
    if (body.supplierId && body.supplierId !== pkg.supplier_id) {
      throw Object.assign(new Error("supplierId does not match the source package."), { httpStatus: 400 });
    }
    const po = await db.query(
      "SELECT 1 FROM package_purchase_orders WHERE client_id = $1 AND package_id = $2 AND po_number = $3",
      [clientId, pkg.id, body.sourcePoNumber]
    );
    if (!po.rows[0]) throw Object.assign(new Error("sourcePoNumber is not linked to the source package."), { httpStatus: 400 });
    if (direct) {
      const approvedPo = await db.query(`SELECT 1 FROM purchase_orders
        WHERE client_id=$1 AND po_number=$2
          AND (lower(COALESCE(payload->>'status',''))='approved' OR lower(COALESCE(payload#>>'{approval,status}',''))='approved')`,
      [clientId,body.sourcePoNumber]);
      if (!approvedPo.rows.length) throw Object.assign(new Error('Direct Variation Order requires an approved source Purchase Order.'), { httpStatus: 409 });
    }

    const superseded = await validateCorrectiveRelationship(db, clientId, pkg.id, body.supersedesId, "Superseded");
    const reversed = await validateCorrectiveRelationship(db, clientId, pkg.id, body.reversesId, "Reversed");
    const predecessorDirect = (superseded || reversed)?.terms_override?.directInstruction || null;
    if (direct && (superseded || reversed)) {
      if (predecessorDirect?.schemaVersion !== 'direct_vo_v1') {
        throw Object.assign(new Error('A direct corrective or reversal VO must relate to an existing direct VO.'), { httpStatus: 409 });
      }
      if (body.directInstruction?.treatment !== predecessorDirect.treatment
          || linkedItemIds(body.directInstruction).join(',') !== linkedItemIds(predecessorDirect).join(',')) {
        throw Object.assign(new Error('A direct corrective or reversal VO must preserve its predecessor direct-instruction relationship.'), { httpStatus: 409 });
      }
    }

    const sourceIds = [...new Set((body.sourceCommercialEvents || []).map((item) => String(item.commercialEventId || item.id || "").trim()).filter(Boolean))];
    let sourceRows = [];
    if (sourceIds.length) {
      const result = await db.query(
        `SELECT id, package_id, development_id, status, event_type, financial_treatment, relationship_type FROM commercial_events
         WHERE client_id = $1 AND id = ANY($2::text[]) FOR SHARE`,
        [clientId, sourceIds]
      );
      sourceRows = result.rows;
      if (sourceRows.length !== sourceIds.length || sourceRows.some((row) => row.package_id !== pkg.id || row.development_id !== pkg.development_id)) {
        throw Object.assign(new Error("Every source Commercial Event must belong to the same tenant, development and package."), { httpStatus: 400 });
      }
      if (sourceRows.some((row) => !["approved", "includedInCertificate", "closed"].includes(row.status))) {
        throw Object.assign(new Error("Source Commercial Events must be approved commercial facts."), { httpStatus: 409 });
      }
      if (sourceRows.some((row) => row.event_type === "budgetTransfer" || row.relationship_type === "recovery" || row.financial_treatment === "recoverableDeduction")) {
        throw Object.assign(new Error("Recovery and budget-transfer Commercial Events cannot source a Variation Order."), { httpStatus: 409 });
      }
    }

    const number = await allocateNextVariationOrderNumber(db, clientId, pkg.id);
    const overlaps = direct ? await loadPotentialDirectOverlaps(db, clientId, pkg.id) : [];
    const reviewed = new Set((body.directInstruction?.reviewedEvidence || []).map(evidenceKey));
    const required = new Set(overlaps.map(evidenceKey));
    if (direct && overlaps.length && body.directInstruction?.treatment === 'independent') {
      if (!String(body.directInstruction.reason || '').trim() || required.size !== reviewed.size || [...required].some((key) => !reviewed.has(key))) {
        throw Object.assign(new Error(`Independent direct instruction requires explicit review of overlapping records: ${overlaps.map((item) => item.reference || item.id).join(', ')}.`), { httpStatus: 409 });
      }
    }
    if (direct && linkedItemIds(body.directInstruction).some((id) => !overlaps.some((item) => item.type === 'variation_account' && String(item.id) === id))) {
      throw Object.assign(new Error('Linked Variation Account evidence is not an active overlap for this package.'), { httpStatus: 409 });
    }
    const perLine = direct && Array.isArray(body.directInstruction?.lineLinks);
    const directInstruction = direct ? {
      schemaVersion: 'direct_vo_v1', treatment: body.directInstruction.treatment,
      reason: String(body.directInstruction.reason || '').trim(),
      variationAccountItemId: perLine ? null : body.directInstruction.variationAccountItemId || null,
      reviewedEvidence: overlaps.map((item) => ({ type: item.type, id: item.id, reference: item.reference || item.id, status: item.status })),
    } : null;
    const safeTermsOverride = { ...(body.termsOverride || {}) };
    delete safeTermsOverride.directInstruction;
    const termsOverride = { ...safeTermsOverride, ...(directInstruction ? { directInstruction } : {}) };
    const inserted = await db.query(
      `INSERT INTO variation_orders
       (client_id, development_id, package_id, order_key, source_po_number, supplier_id, normal_source_commercial_event_id,
        variation_order_number, reference, description, vat_treatment, retention_treatment,
        terms_override, supersedes_id, reverses_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16) RETURNING *`,
      [clientId, pkg.development_id, pkg.id, pkg.order_key, body.sourcePoNumber, pkg.supplier_id,
        body.normalSourceCommercialEventId || null, number, String(body.reference || ""), String(body.description).trim(), body.vatTreatment || "inherit",
        body.retentionTreatment || "inherit", termsOverride, body.supersedesId || null,
        body.reversesId || null, actor]
    );
    const vo = inserted.rows[0];
    const resolvedLines = await resolveDraftLineCostCodes(db, clientId, body.lines, { inheritPackageCode: direct ? pkg.cost_code : null });
    const insertedLines = [];
    for (const [index, line] of resolvedLines.entries()) {
      insertedLines.push((await db.query(
        `INSERT INTO variation_order_lines
         (client_id, variation_order_id, line_number, cost_code_id, cost_code, cost_code_description, cost_code_source_evidence, description, net_value, vat_treatment, retention_treatment)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [clientId, vo.id, index + 1, line.costCodeId, line.costCode, line.costCodeDescription, line.costCodeSourceEvidence, String(line.description).trim(), Number(line.netValue),
          line.vatTreatment || "inherit", line.retentionTreatment || "inherit"]
      )).rows[0]);
    }
    if (perLine) {
      // Each line keeps its own VA identity, recorded against the line's durable id.
      directInstruction.lineLinks = body.directInstruction.lineLinks.map((link) => ({
        lineId: insertedLines[Number(link.lineIndex)].id, variationAccountItemId: String(link.variationAccountItemId),
      }));
      await db.query('UPDATE variation_orders SET terms_override=$3 WHERE client_id=$1 AND id=$2', [clientId, vo.id, { ...termsOverride, directInstruction }]);
    }
    if (direct) await assertDirectLinks(db, clientId, pkg.id, directInstruction, insertedLines);
    for (const source of body.sourceCommercialEvents || []) {
      const sourceId = String(source.commercialEventId || source.id || "").trim();
      await db.query(
        `INSERT INTO variation_order_commercial_events (client_id, variation_order_id, commercial_event_id, allocated_value)
         VALUES ($1,$2,$3,$4) ON CONFLICT (variation_order_id, commercial_event_id) DO NOTHING`,
        [clientId, vo.id, sourceId, source.allocatedValue == null ? null : Number(source.allocatedValue)]
      );
    }
    await db.query(
      `INSERT INTO variation_order_audit
       (client_id, variation_order_id, action, actor, new_status, new_version)
       VALUES ($1,$2,$3,$4,'draft',1)`, [clientId, vo.id, directInstruction ? 'created_direct' : 'created', actor]
    );
    await db.query("COMMIT");
    return { ok: true, status: 201, variationOrder: await loadVariationOrder(clientId, vo.id) };
  } catch (error) {
    await db.query("ROLLBACK");
    return fail(error.code === "23505" ? 409 : (error.httpStatus || 500), error.code === "23505" ? "A live Variation Order already exists for this Commercial Event." : (error.httpStatus ? error.message : "Failed to create Variation Order."));
  } finally {
    db.release();
  }
}

async function createDirectVariationOrder(clientId, body = {}, options = {}) {
  return createDraftVariationOrder(clientId, body, { ...options, creationOrigin: 'direct_po' });
}

async function createDraftVariationOrderFromCommercialEvent(clientId, commercialEventId, body = {}, { actor = actorFrom(body), auth = null } = {}) {
  assertServicePermission(auth, PERMISSIONS.VO_CREATE);
  const { rows } = await query(
    `SELECT ce.*, p.supplier_id AS package_supplier_id, p.order_key AS package_order_key
     FROM commercial_events ce
     JOIN packages p ON p.id=ce.package_id AND p.client_id=ce.client_id AND p.development_id=ce.development_id
     WHERE ce.client_id=$1 AND ce.id=$2`,
    [clientId, commercialEventId]
  );
  const ce = rows[0];
  if (!ce) return fail(404, "Commercial Event not found.");
  if (ce.status !== "approved" || !CERTIFIABLE_EVENT_TYPES.has(ce.event_type) || ce.event_type === "budgetTransfer" || ce.relationship_type === "recovery" || ce.financial_treatment === "recoverableDeduction") {
    return fail(409, "Only an eligible approved contract-value Commercial Event can create a Variation Order.");
  }
  const duplicate = await query(
    `SELECT vo.id FROM variation_order_commercial_events link
     JOIN variation_orders vo ON vo.id=link.variation_order_id AND vo.client_id=link.client_id
     WHERE link.client_id=$1 AND link.commercial_event_id=$2 AND vo.status <> 'rejected'
     ORDER BY vo.created_at LIMIT 1`,
    [clientId, commercialEventId]
  );
  if (duplicate.rows[0]) {
    return { ok: false, status: 409, message: "A live Variation Order already exists for this Commercial Event.", existingVariationOrder: await loadVariationOrder(clientId, duplicate.rows[0].id) };
  }
  const po = await query(
    `SELECT po_number FROM package_purchase_orders
     WHERE client_id=$1 AND package_id=$2 ORDER BY po_number LIMIT 1`,
    [clientId, ce.package_id]
  );
  if (!po.rows[0]) return fail(409, "The Commercial Event package has no source Purchase Order.");
  const created = await createDraftVariationOrder(clientId, {
    developmentId: ce.development_id,
    packageId: ce.package_id,
    sourcePoNumber: po.rows[0].po_number,
    supplierId: ce.package_supplier_id,
    reference: String(body.reference || ce.event_number || ""),
    description: String(body.description || ce.description || ""),
    lines: [{
      costCodeId: null,
      costCode: ce.cost_code,
      costCodeSourceEvidence: ce.cost_code,
      description: String(body.description || ce.description || ""),
      netValue: body.netValue == null ? Number(ce.value) : Number(body.netValue),
    }],
    sourceCommercialEvents: [{ commercialEventId: ce.id, allocatedValue: Number(ce.value) }],
    normalSourceCommercialEventId: ce.id,
    actor,
  }, { actor, auth });
  if (!created.ok && created.status === 409) {
    const existing = await query(
      "SELECT id FROM variation_orders WHERE client_id=$1 AND normal_source_commercial_event_id=$2 AND status <> 'rejected' LIMIT 1",
      [clientId, ce.id]
    );
    if (existing.rows[0]) return { ...created, existingVariationOrder: await loadVariationOrder(clientId, existing.rows[0].id) };
  }
  return created;
}

async function updateDraftVariationOrder(clientId, id, body = {}, { actor = actorFrom(body), auth = null } = {}) {
  assertServicePermission(auth, PERMISSIONS.VO_EDIT);
  const version = Number(body.version);
  if (!Number.isInteger(version) || version < 1) return fail(400, "version is required.");
  if (body.instructionOrigin != null || body.directInstruction != null || body.termsOverride?.directInstruction != null) {
    return fail(400, 'Variation Order instruction origin and direct evidence cannot be changed through Draft editing.');
  }
  const errors = validateCreate({
    developmentId: body.developmentId || "preserved",
    packageId: body.packageId || "preserved",
    sourcePoNumber: body.sourcePoNumber || "preserved",
    description: body.description,
    lines: body.lines,
    sourceCommercialEvents: [{ commercialEventId: "preserved" }],
    vatTreatment: body.vatTreatment,
    retentionTreatment: body.retentionTreatment,
  });
  if (errors.length) return fail(400, errors.join(" "));
  for (const [index, allocation] of (body.sourceLineAllocations || []).entries()) {
    if (!String(allocation.variationOrderLineId || "").trim() || !String(allocation.commercialEventId || "").trim()) {
      return fail(400, `sourceLineAllocations[${index}] requires VO-line and Commercial Event identity.`);
    }
    if (!Number.isFinite(Number(allocation.allocatedValue)) || Number(allocation.allocatedValue) === 0) {
      return fail(400, `sourceLineAllocations[${index}].allocatedValue must be a non-zero finite amount.`);
    }
    if (!Number.isFinite(Number(allocation.historicCertifiedValue || 0))) {
      return fail(400, `sourceLineAllocations[${index}].historicCertifiedValue must be finite.`);
    }
  }
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const integrityPackage=(await db.query('SELECT package_id FROM variation_orders WHERE client_id=$1 AND id=$2',[clientId,id])).rows[0];
    if(integrityPackage)await require('./variationCertificationIntegrity').lockPackage(db,clientId,integrityPackage.package_id);
    const current = await db.query("SELECT * FROM variation_orders WHERE client_id=$1 AND id=$2 FOR UPDATE", [clientId, id]);
    const row = current.rows[0];
    if (!row) throw Object.assign(new Error("Variation Order not found."), { httpStatus: 404 });
    if (row.version !== version) throw Object.assign(new Error("Variation Order has changed. Reload and try again."), { httpStatus: 409 });
    if (row.status !== VARIATION_ORDER_STATUSES.draft) throw Object.assign(new Error("Only Draft Variation Orders can be edited."), { httpStatus: 409 });
    const safeTermsOverride = { ...(body.termsOverride || {}) };
    delete safeTermsOverride.directInstruction;
    const termsOverride = {
      ...safeTermsOverride,
      ...(row.terms_override?.directInstruction ? { directInstruction: row.terms_override.directInstruction } : {}),
    };
    const updated = await db.query(
      `UPDATE variation_orders SET reference=$3, description=$4, vat_treatment=$5,
       retention_treatment=$6, terms_override=$7, version=version+1, updated_at=NOW(), updated_by=$8
       WHERE client_id=$1 AND id=$2 RETURNING *`,
      [clientId, id, String(body.reference || ""), String(body.description).trim(), body.vatTreatment || "inherit", body.retentionTreatment || "inherit", termsOverride, actor]
    );
    const existingLines = await db.query("SELECT id,cost_code,cost_code_source_evidence FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2", [clientId, id]);
    const existingLineIds = new Set(existingLines.rows.map((line) => line.id));
    if (body.lines.some((line) => line.id && !existingLineIds.has(line.id))) {
      throw Object.assign(new Error("Variation Order line identity is invalid."), { httpStatus: 400 });
    }
    const existingSourceEvidence = new Map(existingLines.rows.map((line) => [line.id, line.cost_code_source_evidence]));
    const directPackage = row.terms_override?.directInstruction ? (await db.query('SELECT cost_code FROM packages WHERE client_id=$1 AND id=$2', [clientId, row.package_id])).rows[0] || { cost_code: null } : null;
    const resolvedLines = await resolveDraftLineCostCodes(db, clientId, body.lines.map((line) => line.id && existingSourceEvidence.has(line.id)
      ? { ...line, costCodeSourceEvidence: existingSourceEvidence.get(line.id) }
      : line), { inheritPackageCode: directPackage?.cost_code || null });
    await db.query("DELETE FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2", [clientId, id]);
    for (const [index, line] of resolvedLines.entries()) {
      if (line.id) {
        await db.query(
          `INSERT INTO variation_order_lines(id,client_id,variation_order_id,line_number,cost_code_id,cost_code,cost_code_description,cost_code_source_evidence,description,net_value,vat_treatment,retention_treatment)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [line.id, clientId, id, index + 1, line.costCodeId, line.costCode, line.costCodeDescription, line.costCodeSourceEvidence, String(line.description).trim(), Number(line.netValue), line.vatTreatment || "inherit", line.retentionTreatment || "inherit"]
        );
      } else {
        await db.query(
          `INSERT INTO variation_order_lines(client_id,variation_order_id,line_number,cost_code_id,cost_code,cost_code_description,cost_code_source_evidence,description,net_value,vat_treatment,retention_treatment)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [clientId, id, index + 1, line.costCodeId, line.costCode, line.costCodeDescription, line.costCodeSourceEvidence, String(line.description).trim(), Number(line.netValue), line.vatTreatment || "inherit", line.retentionTreatment || "inherit"]
        );
      }
    }
    if (directPackage) {
      await assertDirectLinks(db, clientId, row.package_id, row.terms_override.directInstruction,
        (await db.query('SELECT * FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2 ORDER BY line_number', [clientId, id])).rows);
    }
    await db.query("DELETE FROM variation_order_line_commercial_event_allocations WHERE client_id=$1 AND variation_order_id=$2", [clientId, id]);
    for (const allocation of body.sourceLineAllocations || []) {
      await db.query(
        `INSERT INTO variation_order_line_commercial_event_allocations
         (client_id,variation_order_id,variation_order_line_id,commercial_event_id,allocated_value,historic_certified_value,allocation_method,historic_allocation_method,created_by)
         SELECT $1,$2,$3,$4,$5,$6,'explicit',$7,$8
         WHERE EXISTS (SELECT 1 FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2 AND id=$3)
           AND EXISTS (SELECT 1 FROM variation_order_commercial_events WHERE client_id=$1 AND variation_order_id=$2 AND commercial_event_id=$4)`,
        [clientId, id, allocation.variationOrderLineId, allocation.commercialEventId,
          Number(allocation.allocatedValue), Number(allocation.historicCertifiedValue || 0),
          Number(allocation.historicCertifiedValue || 0) === 0 ? "zero_auto" : "explicit", actor]
      );
    }
    await db.query(
      `INSERT INTO variation_order_audit(client_id,variation_order_id,action,actor,comment,prior_status,new_status,prior_version,new_version)
       VALUES($1,$2,'edited',$3,$4,'draft','draft',$5,$6)`,
      [clientId, id, actor, String(body.comment || ""), row.version, updated.rows[0].version]
    );
    await db.query("COMMIT");
    return { ok: true, status: 200, variationOrder: await loadVariationOrder(clientId, id) };
  } catch (error) {
    await db.query("ROLLBACK");
    return fail(error.httpStatus || 500, error.httpStatus ? error.message : "Failed to update Variation Order.");
  } finally { db.release(); }
}

async function historicCertifiedBySource(db, clientId, packageId, sourceIds) {
  const totals = new Map(sourceIds.map((id) => [id, 0]));
  const certificates = await db.query(
    "SELECT payload FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND status='locked'",
    [clientId, packageId]
  );
  for (const certificate of certificates.rows) {
    const payload = certificate.payload && typeof certificate.payload === "object" ? certificate.payload : {};
    for (const line of payload.commercialLines || []) {
      if (line.sourceType === "variationOrder") continue;
      if (!sourceIds.includes(line.commercialEventId)) continue;
      if (line.lineType && line.lineType !== "valueInclusion") continue;
      totals.set(line.commercialEventId, signedMoney(totals.get(line.commercialEventId) + Number(line.amountThisCertificate || 0)));
    }
  }
  return totals;
}

async function validateAndCompleteLineAllocations(db, clientId, row, actor) {
  const [lineResult, sourceResult, allocationResult] = await Promise.all([
    db.query("SELECT * FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2 ORDER BY line_number", [clientId, row.id]),
    db.query(`SELECT ce.* FROM variation_order_commercial_events link
              JOIN commercial_events ce ON ce.client_id=link.client_id AND ce.id=link.commercial_event_id
              WHERE link.client_id=$1 AND link.variation_order_id=$2 ORDER BY ce.id`, [clientId, row.id]),
    db.query("SELECT * FROM variation_order_line_commercial_event_allocations WHERE client_id=$1 AND variation_order_id=$2", [clientId, row.id]),
  ]);
  const lines = lineResult.rows;
  const sources = sourceResult.rows;
  let allocations = allocationResult.rows;
  const historic = await historicCertifiedBySource(db, clientId, row.package_id, sources.map((source) => source.id));

  if (lines.length === 1 && sources.length === 1 && allocations.length === 0) {
    const line = lines[0];
    const source = sources[0];
    const certified = signedMoney(historic.get(source.id));
    const authority = signedMoney(line.net_value);
    const attributable = Math.sign(certified || authority) === Math.sign(authority)
      ? Math.sign(authority || 1) * Math.min(Math.abs(certified), Math.abs(authority)) : 0;
    await db.query(
      `INSERT INTO variation_order_line_commercial_event_allocations
       (client_id,variation_order_id,variation_order_line_id,commercial_event_id,allocated_value,historic_certified_value,allocation_method,historic_allocation_method,created_by)
       VALUES($1,$2,$3,$4,$5,$6,'single_line_auto','single_line_auto',$7)`,
      [clientId, row.id, line.id, source.id, authority, signedMoney(attributable), actor || null]
    );
    allocations = (await db.query("SELECT * FROM variation_order_line_commercial_event_allocations WHERE client_id=$1 AND variation_order_id=$2", [clientId, row.id])).rows;
  }

  if (!allocations.length) {
    throw Object.assign(new Error("Explicit source CE allocation to every Variation Order line is required before Issue."), { httpStatus: 409 });
  }
  const lineIds = new Set(lines.map((line) => line.id));
  const sourceIds = new Set(sources.map((source) => source.id));
  if (allocations.some((item) => !lineIds.has(item.variation_order_line_id) || !sourceIds.has(item.commercial_event_id))) {
    throw Object.assign(new Error("Variation Order allocation references an invalid line or source CE."), { httpStatus: 409 });
  }

  for (const line of lines) {
    const allocated = signedMoney(allocations.filter((item) => item.variation_order_line_id === line.id)
      .reduce((sum, item) => sum + Number(item.allocated_value), 0));
    if (!sameMoney(allocated, line.net_value)) {
      throw Object.assign(new Error(`VO line ${line.line_number} source authority allocations must reconcile to £${signedMoney(line.net_value).toFixed(2)}.`), { httpStatus: 409 });
    }
  }
  for (const source of sources) {
    const sourceAllocations = allocations.filter((item) => item.commercial_event_id === source.id);
    if (!sourceAllocations.length) {
      throw Object.assign(new Error(`Source CE ${source.event_number} has no VO-line allocation.`), { httpStatus: 409 });
    }
    const authorityAllocated = signedMoney(sourceAllocations.reduce((sum, item) => sum + Number(item.allocated_value), 0));
    if (authorityAllocated && Math.sign(authorityAllocated) !== Math.sign(Number(source.value) || authorityAllocated)) {
      throw Object.assign(new Error(`Source CE ${source.event_number} authority allocation has the wrong sign.`), { httpStatus: 409 });
    }
    if (Math.abs(authorityAllocated) > Math.abs(Number(source.value)) + 0.005) {
      throw Object.assign(new Error(`Source CE ${source.event_number} is allocated beyond its approved authority.`), { httpStatus: 409 });
    }
    const certified = signedMoney(historic.get(source.id));
    const attributable = Math.sign(certified || authorityAllocated) === Math.sign(authorityAllocated)
      ? Math.sign(authorityAllocated || 1) * Math.min(Math.abs(certified), Math.abs(authorityAllocated)) : 0;
    const historicAllocated = signedMoney(sourceAllocations.reduce((sum, item) => sum + Number(item.historic_certified_value), 0));
    if (!sameMoney(historicAllocated, attributable)) {
      throw Object.assign(new Error(`Historic certification allocated for ${source.event_number} must reconcile to £${signedMoney(attributable).toFixed(2)}; any excess remains a VO-level exception.`), { httpStatus: 409 });
    }
    for (const item of sourceAllocations) {
      const historicValue = Number(item.historic_certified_value) || 0;
      const authorityValue = Number(item.allocated_value) || 0;
      if (authorityValue && Math.sign(authorityValue) !== Math.sign(Number(source.value) || authorityValue)) {
        throw Object.assign(new Error(`Source CE ${source.event_number} VO-line authority allocation has the wrong sign.`), { httpStatus: 409 });
      }
      if (historicValue && Math.sign(historicValue) !== Math.sign(authorityValue)) {
        throw Object.assign(new Error(`Historic certification allocation for ${source.event_number} has the wrong sign.`), { httpStatus: 409 });
      }
      if (Math.abs(historicValue) > Math.abs(authorityValue) + 0.005) {
        throw Object.assign(new Error(`Historic certification allocation for ${source.event_number} exceeds its VO-line authority.`), { httpStatus: 409 });
      }
    }
  }
  return { lines, sources, allocations, historic };
}

// Ordinary direct VOs inherit the package code. Drafts saved before canonical resolution keep their
// source evidence and gain the canonical Cost Code Master identity on Submit; nothing is guessed.
async function inheritDirectPackageCostCode(db, clientId, row, actor) {
  if (row.status !== VARIATION_ORDER_STATUSES.draft || row.terms_override?.directInstruction?.schemaVersion !== 'direct_vo_v1') return;
  const pending = (await db.query("SELECT id,cost_code,cost_code_source_evidence FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2 AND cost_code_id IS NULL ORDER BY line_number", [clientId, row.id])).rows;
  if (!pending.length) return;
  const pkg = (await db.query('SELECT cost_code FROM packages WHERE client_id=$1 AND id=$2', [clientId, row.package_id])).rows[0];
  const inheritable = pending.filter((line) => sameCostCodeIdentity(line.cost_code, pkg?.cost_code));
  if (!inheritable.length) return;
  const authority = await resolveCanonicalCostCode(db, clientId, pkg.cost_code);
  if (authority.state !== 'resolved') throw Object.assign(new Error(authority.message), { httpStatus: 400 });
  for (const line of inheritable) {
    await db.query(
      `UPDATE variation_order_lines SET cost_code_id=$3,cost_code=$4,cost_code_description=$5,
       cost_code_source_evidence=COALESCE(NULLIF(cost_code_source_evidence,''),$6)
       WHERE client_id=$1 AND id=$2 AND cost_code_id IS NULL`,
      [clientId, line.id, authority.id, authority.code, authority.description, line.cost_code]
    );
  }
  await db.query(
    `INSERT INTO variation_order_audit(client_id,variation_order_id,action,actor,comment,prior_status,new_status,prior_version,new_version)
     VALUES($1,$2,'cost_code_inherited',$3,$4,$5,$5,$6,$6)`,
    [clientId, row.id, actor, `Package cost code ${authority.code}${authority.description ? ` — ${authority.description}` : ''} confirmed from Company Cost Codes for ${inheritable.length} line(s); source evidence retained.`, row.status, row.version]
  );
}

async function validateVariationOrderForSubmit(db, clientId, row) {
  const lines = await db.query("SELECT * FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2", [clientId, row.id]);
  if (!String(row.description || "").trim() || !lines.rows.length || lines.rows.some((line) => !String(line.cost_code || "").trim() || !String(line.description || "").trim() || !Number.isFinite(Number(line.net_value)))) {
    throw Object.assign(new Error("Variation Order requires a description and at least one valid signed cost-code line."), { httpStatus: 400 });
  }
  if (lines.rows.some((line) => !line.cost_code_id)) {
    throw Object.assign(new Error("Every Variation Order line needs confirmed Cost Code Master authority before Submit."), { httpStatus: 400 });
  }
  const costCodes = [...new Set(lines.rows.map((line) => line.cost_code_id))];
  const validCodes = await db.query(
    `SELECT id FROM cost_codes
     WHERE client_id=$1 AND is_active=true AND id=ANY($2::uuid[])`,
    [clientId, costCodes]
  );
  if (validCodes.rows.length !== costCodes.length) {
    throw Object.assign(new Error("Every Variation Order line must reference an active tenant Cost Code Master identity."), { httpStatus: 400 });
  }
  const direct = row.terms_override?.directInstruction;
  if (direct?.schemaVersion === 'direct_vo_v1') {
    const po = await db.query(`SELECT 1 FROM package_purchase_orders ppo
      JOIN purchase_orders po ON po.client_id=ppo.client_id AND po.po_number=ppo.po_number
      WHERE ppo.client_id=$1 AND ppo.package_id=$2 AND ppo.po_number=$3
        AND (lower(COALESCE(po.payload->>'status',''))='approved' OR lower(COALESCE(po.payload#>>'{approval,status}',''))='approved')`,
    [clientId,row.package_id,row.source_po_number]);
    if (!po.rows.length) throw Object.assign(new Error('Direct Variation Order requires its approved source Purchase Order to remain valid.'), { httpStatus: 409 });
    const overlaps = await loadPotentialDirectOverlaps(db, clientId, row.package_id);
    const reviewed = new Set((direct.reviewedEvidence || []).map(evidenceKey));
    const required = new Set(overlaps.map(evidenceKey));
    if (overlaps.length && (!String(direct.reason || '').trim() || required.size !== reviewed.size || [...required].some((key) => !reviewed.has(key)))) {
      throw Object.assign(new Error(`Direct instruction overlap review is stale. Review these records before Submit/Issue: ${overlaps.map((item) => item.reference || item.id).join(', ')}.`), { httpStatus: 409 });
    }
    await assertDirectLinks(db, clientId, row.package_id, direct, lines.rows);
    return { lines: lines.rows, directInstruction: direct };
  }
  const relation = await db.query(
    `SELECT ce.id FROM variation_order_commercial_events link
     JOIN commercial_events ce ON ce.id=link.commercial_event_id AND ce.client_id=link.client_id
     JOIN package_purchase_orders po ON po.client_id=link.client_id AND po.package_id=$3 AND po.po_number=$4
     WHERE link.client_id=$1 AND link.variation_order_id=$2 AND ce.package_id=$3 AND ce.development_id=$5 AND ce.status='approved'`,
    [clientId, row.id, row.package_id, row.source_po_number, row.development_id]
  );
  if (!relation.rows.length) throw Object.assign(new Error("Variation Order source CE/PO/package relationship is no longer valid."), { httpStatus: 409 });
  await validateAndCompleteLineAllocations(db, clientId, row, row.updated_by);
}

async function reconcileDirectVariationAccount(db, clientId, row, actor, auth) {
  const direct = row.terms_override?.directInstruction;
  if (direct?.treatment !== 'link_variation_account') return;
  // A reversal removes the predecessor's live contractual authority. It must
  // not create a second, negative VA allocation against the same item.
  if (row.reverses_id) return;
  const lines = (await db.query('SELECT * FROM variation_order_lines WHERE client_id=$1 AND variation_order_id=$2 ORDER BY line_number',[clientId,row.id])).rows;
  // Each line reconciles its own VA item (Valhalla UAT S0019); every linked item is checked first.
  const itemByLine = directLineItems(direct, lines);
  for (const itemId of new Set(itemByLine.values())) {
  const ambiguous = await db.query(`SELECT a.id,a.source_type,a.source_reference_snapshot,
    a.signed_allocated_amount
      + COALESCE((SELECT SUM(r.signed_allocated_amount) FROM package_variation_account_authority_allocations r
                  WHERE r.client_id=a.client_id AND r.reverses_allocation_id=a.id),0)
      - COALESCE((SELECT SUM(s.signed_substituted_amount) FROM package_variation_account_authority_substitutions s
                  WHERE s.client_id=a.client_id AND s.predecessor_allocation_id=a.id),0) effective
    FROM package_variation_account_authority_allocations a
    LEFT JOIN variation_order_lines allocated_line
      ON allocated_line.client_id=a.client_id AND allocated_line.id=a.variation_order_line_id
    LEFT JOIN variation_orders allocated_vo
      ON allocated_vo.client_id=allocated_line.client_id AND allocated_vo.id=allocated_line.variation_order_id
    WHERE a.client_id=$1 AND a.variation_account_item_id=$2
      AND a.allocation_kind='authority' AND a.source_type IN('commercial_event','variation_order_line')
      AND ($3::uuid IS NULL OR allocated_line.variation_order_id IS DISTINCT FROM $3::uuid)
      AND (a.source_type='commercial_event' OR (
        allocated_vo.status='issued' AND allocated_vo.reverses_id IS NULL
        AND NOT EXISTS(SELECT 1 FROM variation_orders successor
          WHERE successor.client_id=allocated_vo.client_id
            AND (successor.supersedes_id=allocated_vo.id OR successor.reverses_id=allocated_vo.id)
            AND successor.status='issued')
      ))`,
  [clientId,itemId,row.supersedes_id || null]);
  const liveAmbiguous = ambiguous.rows.filter((entry) => Math.abs(Number(entry.effective)) > 0.005);
  if (liveAmbiguous.length) {
    throw Object.assign(new Error(`Linked Variation Account has CE/VO authority that cannot be silently replaced: ${liveAmbiguous.map((entry) => entry.source_reference_snapshot || entry.id).join(', ')}.`), { httpStatus: 409 });
  }
  }
  for (const line of lines) {
    const itemId = itemByLine.get(String(line.id));
    const allocation = (await db.query(`INSERT INTO package_variation_account_authority_allocations
      (client_id,development_id,package_id,variation_account_item_id,source_type,variation_order_line_id,signed_allocated_amount,reason,source_status_snapshot,source_value_snapshot,source_reference_snapshot,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name)
      VALUES($1,$2,$3,$4,'variation_order_line',$5,$6,$7,'issued',$6,$8,$9,$10,$11,$12) RETURNING *`,
    [clientId,row.development_id,row.package_id,itemId,line.id,line.net_value,direct.reason,`${row.source_po_number}/${row.variation_order_number}`,auth.userId,auth.membershipId,auth.providerUserId,actor])).rows[0];
    let remaining = Math.abs(Number(line.net_value));
    const predecessors = (await db.query(`SELECT a.*,
      a.signed_allocated_amount
        + COALESCE((SELECT SUM(r.signed_allocated_amount) FROM package_variation_account_authority_allocations r
                    WHERE r.client_id=a.client_id AND r.reverses_allocation_id=a.id),0)
        - COALESCE((SELECT SUM(s.signed_substituted_amount) FROM package_variation_account_authority_substitutions s
                    WHERE s.client_id=a.client_id AND s.predecessor_allocation_id=a.id),0) effective
      FROM package_variation_account_authority_allocations a
      WHERE a.client_id=$1 AND a.variation_account_item_id=$2 AND a.id<>$3
        AND a.source_type='payment_authority' AND a.allocation_kind='authority'
      ORDER BY a.created_at,a.id FOR UPDATE`,[clientId,itemId,allocation.id])).rows;
    for (const predecessor of predecessors) {
      if (!remaining || Math.sign(Number(predecessor.effective)) !== Math.sign(Number(line.net_value))) continue;
      const amount = Math.sign(Number(line.net_value))*Math.min(remaining,Math.abs(Number(predecessor.effective)));
      if (!amount) continue;
      const substitution = (await db.query(`INSERT INTO package_variation_account_authority_substitutions
        (client_id,package_id,variation_account_item_id,successor_allocation_id,predecessor_allocation_id,signed_substituted_amount,reason,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,[clientId,row.package_id,itemId,allocation.id,predecessor.id,amount,direct.reason,auth.userId,auth.membershipId,auth.providerUserId,actor])).rows[0];
      await db.query(`INSERT INTO package_variation_account_authority_audit
        (client_id,variation_account_item_id,substitution_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
        VALUES($1,$2,$3,'substituted',$4,$5,$6,$7,$8)`,[clientId,itemId,substitution.id,JSON.stringify({directVariationOrderId:row.id,lineId:line.id,predecessorAllocationId:predecessor.id,amount}),auth.userId,auth.membershipId,auth.providerUserId,actor]);
      remaining -= Math.abs(amount);
    }
    await db.query(`INSERT INTO package_variation_account_authority_audit(client_id,variation_account_item_id,allocation_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,$3,'allocated',$4,$5,$6,$7,$8)`,[clientId,itemId,allocation.id,JSON.stringify({directVariationOrderId:row.id,lineId:line.id,reconciled:true}),auth.userId,auth.membershipId,auth.providerUserId,actor]);
  }
}

async function reviewDirectVariationOrderOverlaps(clientId, id, body = {}, { actor = actorFrom(body), auth = null } = {}) {
  assertServicePermission(auth, PERMISSIONS.VO_SUBMIT);
  const version = Number(body.version);
  if (!Number.isInteger(version) || version < 1) return fail(400, 'version is required.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const integrityPackage=(await db.query('SELECT package_id FROM variation_orders WHERE client_id=$1 AND id=$2',[clientId,id])).rows[0];
    if(integrityPackage)await require('./variationCertificationIntegrity').lockPackage(db,clientId,integrityPackage.package_id);
    const row = (await db.query('SELECT * FROM variation_orders WHERE client_id=$1 AND id=$2 FOR UPDATE', [clientId, id])).rows[0];
    if (!row) throw Object.assign(new Error('Variation Order not found.'), { httpStatus: 404 });
    if (Number(row.version) !== version) throw Object.assign(new Error('Variation Order has changed. Reload and try again.'), { httpStatus: 409 });
    if (!['draft', 'submitted', 'approved'].includes(row.status)) throw Object.assign(new Error('Only live, unissued direct Variation Orders can have their overlap review refreshed.'), { httpStatus: 409 });
    const direct = row.terms_override?.directInstruction;
    if (direct?.schemaVersion !== 'direct_vo_v1') throw Object.assign(new Error('Overlap review is only available for governed direct Variation Orders.'), { httpStatus: 409 });
    const overlaps = await loadPotentialDirectOverlaps(db, clientId, row.package_id);
    const reviewed = new Set((body.reviewedEvidence || []).map(evidenceKey));
    const required = new Set(overlaps.map(evidenceKey));
    if (required.size !== reviewed.size || [...required].some(key => !reviewed.has(key))) {
      throw Object.assign(new Error('The overlap evidence changed while it was being reviewed. Refresh and review the current records.'), { httpStatus: 409 });
    }
    const reason = String(body.reason || '').trim();
    if (overlaps.length && !reason) throw Object.assign(new Error('An overlap re-review reason is required.'), { httpStatus: 400 });
    if (linkedItemIds(direct).some(itemId => !overlaps.some(item => item.type === 'variation_account' && String(item.id) === itemId))) {
      throw Object.assign(new Error('The linked Variation Account item is no longer valid for this package.'), { httpStatus: 409 });
    }
    const previous = new Set((direct.reviewedEvidence || []).map(evidenceKey));
    if (previous.size === required.size && [...required].every(key => previous.has(key))) {
      throw Object.assign(new Error('The governed overlap evidence is unchanged; no new approval cycle is required.'), { httpStatus: 409 });
    }
    const nextStatus = row.status === 'approved' ? 'submitted' : row.status;
    const nextDirect = {
      ...direct,
      reason: reason || direct.reason,
      reviewedEvidence: overlaps.map(item => ({ type:item.type, id:item.id, reference:item.reference || item.id, status:item.status })),
      reviewedAt: new Date().toISOString(),
      reviewedBy: actor,
    };
    const updated = (await db.query(`UPDATE variation_orders
      SET terms_override=$3,status=$5,
          approved_at=CASE WHEN $6 THEN NULL ELSE approved_at END,
          approved_by=CASE WHEN $6 THEN NULL ELSE approved_by END,
          version=version+1,updated_at=NOW(),updated_by=$4
      WHERE client_id=$1 AND id=$2 RETURNING *`,
    [clientId,id,{...(row.terms_override || {}),directInstruction:nextDirect},actor,nextStatus,row.status === 'approved'])).rows[0];
    await db.query(`INSERT INTO variation_order_audit
      (client_id,variation_order_id,action,actor,comment,prior_status,new_status,prior_version,new_version)
      VALUES($1,$2,'overlap_reviewed',$3,$4,$5,$6,$7,$8)`,
    [clientId,id,actor,reason,row.status,nextStatus,row.version,updated.version]);
    await db.query('COMMIT');
    return { ok:true,status:200,variationOrder:await loadVariationOrder(clientId,id) };
  } catch (error) {
    await db.query('ROLLBACK');
    return fail(error.httpStatus || 500, error.httpStatus ? error.message : 'Failed to refresh direct Variation Order overlap review.');
  } finally { db.release(); }
}

async function transitionVariationOrder(clientId, id, action, body = {}, { actor = actorFrom(body), auth = null } = {}) {
  if (action === 'submit') assertServicePermission(auth, PERMISSIONS.VO_SUBMIT);
  if (action === 'approve') assertServicePermission(auth, PERMISSIONS.VO_APPROVE);
  if (action === 'reject') assertServicePermission(auth, PERMISSIONS.VO_APPROVE);
  if (action === 'issue') assertServicePermission(auth, PERMISSIONS.VO_ISSUE);
  const transition = VARIATION_ORDER_TRANSITIONS[action];
  if (!transition) return fail(400, "Unknown Variation Order action.");
  const version = Number(body.version);
  if (!Number.isInteger(version) || version < 1) return fail(400, "version is required.");
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const integrityPackage=(await db.query('SELECT package_id FROM variation_orders WHERE client_id=$1 AND id=$2',[clientId,id])).rows[0];
    if(integrityPackage)await require('./variationCertificationIntegrity').lockPackage(db,clientId,integrityPackage.package_id);
    const current = await db.query("SELECT * FROM variation_orders WHERE client_id = $1 AND id = $2 FOR UPDATE", [clientId, id]);
    const row = current.rows[0];
    if (!row) throw Object.assign(new Error("Variation Order not found."), { httpStatus: 404 });
    if (row.version !== version) throw Object.assign(new Error("Variation Order has changed. Reload and try again."), { httpStatus: 409 });
    if (row.status === VARIATION_ORDER_STATUSES.issued) throw Object.assign(new Error("Issued Variation Orders are immutable."), { httpStatus: 409 });
    if (row.status !== transition.from) throw Object.assign(new Error(`Only ${transition.from} Variation Orders can be ${action}d.`), { httpStatus: 409 });
    if(action === "issue")await guardSubstitutedAuthority(db,clientId,row);
    if (action === "submit") await inheritDirectPackageCostCode(db, clientId, row, actor);
    if (action === "submit" || action === "issue") await validateVariationOrderForSubmit(db, clientId, row);
    if ((action === "reject" || action === "issue") && !String(body.comment || "").trim()) {
      throw Object.assign(new Error(`${action === "reject" ? "Rejection" : "Issue"} comment is required.`), { httpStatus: 400 });
    }
    const approved = action === "approve";
    const issued = action === "issue";
    const updated = await db.query(
      `UPDATE variation_orders SET status=$3, version=version+1, updated_at=NOW(), updated_by=$4,
       approved_at=CASE WHEN $5 THEN NOW() ELSE approved_at END,
       approved_by=CASE WHEN $5 THEN $4 ELSE approved_by END,
       issued_at=CASE WHEN $6 THEN NOW() ELSE issued_at END,
       issued_by=CASE WHEN $6 THEN $4 ELSE issued_by END
       WHERE client_id=$1 AND id=$2 RETURNING *`,
      [clientId, id, transition.to, actor, approved, issued]
    );
    await db.query(
      `INSERT INTO variation_order_audit
       (client_id, variation_order_id, action, actor, comment, prior_status, new_status, prior_version, new_version)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [clientId, id, action, actor, String(body.comment || ""), row.status, transition.to, row.version, updated.rows[0].version]
    );
    if (issued) await reconcileDirectVariationAccount(db, clientId, updated.rows[0], actor, auth);
    await db.query("COMMIT");
    return { ok: true, status: 200, variationOrder: await loadVariationOrder(clientId, id) };
  } catch (error) {
    await db.query("ROLLBACK");
    return fail(error.httpStatus || 500, error.httpStatus ? error.message : "Failed to transition Variation Order.");
  } finally {
    db.release();
  }
}

async function guardSubstitutedAuthority(db,clientId,row){
  const predecessor=row.reverses_id||row.supersedes_id;if(!predecessor)return;
  const allocations=(await db.query(`SELECT a.id FROM package_variation_account_authority_allocations a JOIN variation_order_lines l ON l.client_id=a.client_id AND l.id=a.variation_order_line_id WHERE a.client_id=$1 AND l.variation_order_id=$2`,[clientId,predecessor])).rows;
  await require('./variationAccountAuthorityRepository').assertRemovalSafe(db,clientId,allocations.map(a=>a.id));
}

async function approveAndIssueVariationOrder(clientId, id, body = {}, { actor = actorFrom(body), auth = null } = {}) {
  assertServicePermission(auth, PERMISSIONS.VO_APPROVE);
  assertServicePermission(auth, PERMISSIONS.VO_ISSUE);
  const version = Number(body.version);
  if (!Number.isInteger(version) || version < 1) return fail(400, "version is required.");
  const comment = String(body.comment || "").trim();
  if (!comment) return fail(400, "Issue comment is required.");
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const integrityPackage=(await db.query('SELECT package_id FROM variation_orders WHERE client_id=$1 AND id=$2',[clientId,id])).rows[0];
    if(integrityPackage)await require('./variationCertificationIntegrity').lockPackage(db,clientId,integrityPackage.package_id);
    const current = await db.query("SELECT * FROM variation_orders WHERE client_id=$1 AND id=$2 FOR UPDATE", [clientId, id]);
    const row = current.rows[0];
    if (!row) throw Object.assign(new Error("Variation Order not found."), { httpStatus: 404 });
    if (row.version !== version) throw Object.assign(new Error("Variation Order has changed. Reload and try again."), { httpStatus: 409 });
    if (row.status !== VARIATION_ORDER_STATUSES.submitted) throw Object.assign(new Error("Only Submitted Variation Orders can be approved and issued."), { httpStatus: 409 });
    await guardSubstitutedAuthority(db,clientId,row);
    await validateVariationOrderForSubmit(db, clientId, row);
    const approved = await db.query(
      `UPDATE variation_orders SET status='approved',approved_at=NOW(),approved_by=$3,
       version=version+1,updated_at=NOW(),updated_by=$3 WHERE client_id=$1 AND id=$2 RETURNING *`,
      [clientId, id, actor]
    );
    await db.query(
      `INSERT INTO variation_order_audit(client_id,variation_order_id,action,actor,comment,prior_status,new_status,prior_version,new_version,created_at)
       VALUES($1,$2,'approve',$3,$4,'submitted','approved',$5,$6,clock_timestamp())`,
      [clientId, id, actor, comment, row.version, approved.rows[0].version]
    );
    const issued = await db.query(
      `UPDATE variation_orders SET status='issued',issued_at=NOW(),issued_by=$3,
       version=version+1,updated_at=NOW(),updated_by=$3 WHERE client_id=$1 AND id=$2 RETURNING *`,
      [clientId, id, actor]
    );
    await reconcileDirectVariationAccount(db, clientId, issued.rows[0], actor, auth);
    await db.query(
      `INSERT INTO variation_order_audit(client_id,variation_order_id,action,actor,comment,prior_status,new_status,prior_version,new_version,created_at)
       VALUES($1,$2,'issue',$3,$4,'approved','issued',$5,$6,clock_timestamp())`,
      [clientId, id, actor, comment, approved.rows[0].version, issued.rows[0].version]
    );
    await db.query("COMMIT");
    return { ok: true, status: 200, variationOrder: await loadVariationOrder(clientId, id) };
  } catch (error) {
    await db.query("ROLLBACK");
    return fail(error.httpStatus || 500, error.httpStatus ? error.message : "Failed to approve and issue Variation Order.");
  } finally { db.release(); }
}

module.exports = {
  actorFrom,
  getVariationOrder,
  listVariationOrders,
  loadVariationOrder,
  listCertificateReadyVariationOrderLines,
  listDirectVariationOrderOverlaps,
  reviewDirectVariationOrderOverlaps,
  createDirectVariationOrder,
  createDraftVariationOrder,
  createDraftVariationOrderFromCommercialEvent,
  updateDraftVariationOrder,
  transitionVariationOrder,
  approveAndIssueVariationOrder,
};
