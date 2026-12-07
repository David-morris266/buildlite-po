/**
 * BL-030A — V1 Payment Certificate Postgres access layer.
 */

const { pool, query } = require("../db");
const { rowToDocument: ceRowToDocument } = require("./commercialEventMapper");
const {
  CERTIFICATE_STATUSES,
  isValidCertificateUuid,
  isValidPackageUuid,
} = require("./paymentCertificateConstants");
const { buildValuationSnapshot, buildLiveValuation } = require("./paymentCertificateFinancials");
const { loadVariationOrder } = require("./variationOrderRepository");
const {
  documentToLockedColumns,
  payloadOf,
  rowToDocument,
} = require("./paymentCertificateMapper");
const {
  parseExpectedVersion,
  progressEntriesToPayload,
  validateDraftPatchBody,
  validateValuationInput,
  validateLinesAgainstEvents,
} = require("./paymentCertificateValidation");
const { loadActiveApplicationForCertificate, mapRow: mapApplicationRow } = require("./paymentApplicationRepository");
const { normalizeApplication, validateApplicationBasis } = require("./paymentApplicationNormalization");
const { buildPaymentCertificateSourceAuthority } = require('./paymentCertificateSourceAuthority');
const { listPaymentDiscoveredItems, lockPaymentDiscoveredItems } = require('./paymentDiscoveredRepository');
const {listAssessments:listVariationAssessments,lockAssessments:lockVariationAssessments}=require('./variationAccountCertificateAssessmentRepository');
const {loadVariationAssessmentAuthority}=require('./variationAccountCertificateAuthority');
const {variationOnlyError}=require('./variationOnlyValuation');
const { snapshotForPackage } = require("./subcontractTermsRepository");
const {
  timetableForRead,
  insertSubmissionSnapshot,
  copyLatestSubmissionToLocked,
  hasSubmissionHistory,
  loadApplication: loadTimetableApplication,
} = require("./paymentCertificateTimetable");

function isUniqueViolation(err) {
  return err && err.code === "23505";
}

async function runQuery(dbClient, text, params) {
  if (dbClient) return dbClient.query(text, params);
  return query(text, params);
}

function invalidPackageUuidResult() {
  return { ok: false, status: 400, message: "packageId must be a valid UUID." };
}

function invalidCertificateUuidResult() {
  return { ok: false, status: 400, message: "certificateId must be a valid UUID." };
}

function versionConflict(certificate) {
  return {
    ok: false,
    status: 409,
    message: "Payment certificate version conflict.",
    certificate,
  };
}

function requireVersion(body, row, document) {
  const expected = parseExpectedVersion(body?.version);
  if (expected == null) {
    return {
      ok: false,
      status: 400,
      message: "version is required and must be a positive integer.",
    };
  }
  if (expected !== Number(row.version)) {
    return versionConflict(document);
  }
  return { ok: true };
}

function provisionalActor(body = {}) {
  return body.updatedBy || body.createdBy || body.actor || null;
}

async function loadAuditRows(clientId, certificateId, dbClient = null) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT *
      FROM package_payment_certificate_audit
      WHERE client_id = $1 AND certificate_id = $2
      ORDER BY created_at ASC, id ASC
    `,
    [clientId, certificateId]
  );
  return rows;
}

async function insertAudit(dbClient, {
  clientId,
  certificateId,
  action,
  actor,
  comment = "",
  priorStatus = null,
  newStatus = null,
}) {
  await runQuery(
    dbClient,
    `
      INSERT INTO package_payment_certificate_audit (
        client_id, certificate_id, action, actor, comment, prior_status, new_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `,
    [clientId, certificateId, action, actor || null, comment || "", priorStatus, newStatus]
  );
}

async function findCertificateRow(clientId, packageId, certificateId, dbClient = null, { forUpdate = false } = {}) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT *
      FROM package_payment_certificates
      WHERE client_id = $1
        AND package_id = $2
        AND id = $3
      LIMIT 1
      ${forUpdate ? "FOR UPDATE" : ""}
    `,
    [clientId, packageId, certificateId]
  );
  return rows[0] || null;
}

async function listCertificateRows(clientId, packageId, dbClient = null, { forUpdate = false } = {}) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT *
      FROM package_payment_certificates
      WHERE client_id = $1
        AND package_id = $2
      ORDER BY certificate_number ASC
      ${forUpdate ? "FOR UPDATE" : ""}
    `,
    [clientId, packageId]
  );
  return rows;
}

async function findPackageRow(clientId, packageId, dbClient = null, { forUpdate = false } = {}) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT *
      FROM packages
      WHERE id = $1 AND client_id = $2
      LIMIT 1
      ${forUpdate ? "FOR NO KEY UPDATE" : ""}
    `,
    [packageId, clientId]
  );
  return rows[0] || null;
}

async function loadPackagePos(clientId, packageId, dbClient = null) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT po.payload
      FROM package_purchase_orders ppo
      JOIN purchase_orders po
        ON po.client_id = ppo.client_id
       AND po.po_number = ppo.po_number
      WHERE ppo.client_id = $1
        AND ppo.package_id = $2
    `,
    [clientId, packageId]
  );
  return rows.map((row) => row.payload).filter(Boolean);
}

async function loadMatrixDocument(clientId, packageId, dbClient = null) {
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT *
      FROM package_order_matrices
      WHERE client_id = $1 AND package_id = $2
      LIMIT 1
    `,
    [clientId, packageId]
  );
  const row = rows[0];
  if (!row) return null;
  const payload =
    row.payload && typeof row.payload === "object" ? row.payload : {};
  return {
    id: row.id,
    packageId: row.package_id,
    layout: row.layout,
    version: row.version,
    stages: Array.isArray(payload.stages) ? payload.stages : [],
    plots: Array.isArray(payload.plots) ? payload.plots : [],
    // PO-001 Slice 4: mixed valuation extension (contractual packages only).
    ...(Number(payload.valuationModel) === 2 ? {
      valuationModel: 2,
      stageIds: Array.isArray(payload.stageIds) ? payload.stageIds : [],
      stageCostCodes: Array.isArray(payload.stageCostCodes) ? payload.stageCostCodes : [],
      items: Array.isArray(payload.items) ? payload.items : [],
    } : {}),
  };
}

// PO-001 Slice 4: frozen order lines and acceptances for contractual packages; null for
// legacy packages, whose valuation is unchanged.
async function loadValuationContextForPackage(clientId, packageId, dbClient = null, pkgRow = null) {
  const pkg = pkgRow || await findPackageRow(clientId, packageId, dbClient);
  return require("./matrixReconciliationRepository").loadValuationContext(dbClient || { query }, clientId, pkg);
}

async function loadEventsByIds(clientId, packageId, ids, dbClient = null) {
  const map = new Map();
  if (!ids.length) return map;
  const { rows } = await runQuery(
    dbClient,
    `
      SELECT ce.*, issued.id AS issued_variation_order_id
      FROM commercial_events ce
      LEFT JOIN variation_order_commercial_events link
        ON link.client_id=ce.client_id AND link.commercial_event_id=ce.id
      LEFT JOIN variation_orders issued
        ON issued.client_id=link.client_id AND issued.id=link.variation_order_id AND issued.status='issued'
      WHERE ce.client_id = $1
        AND ce.id = ANY($2::text[])
    `,
    [clientId, ids]
  );
  for (const row of rows) {
    map.set(row.id, { ...ceRowToDocument(row, []), issuedVariationOrderId: row.issued_variation_order_id || null });
  }
  return map;
}

async function loadVariationOrdersByIds(clientId, ids, dbClient = null) {
  const map = new Map();
  for (const id of ids) {
    const vo = await loadVariationOrder(clientId, id, dbClient || null);
    if (vo) map.set(id, vo);
  }
  return map;
}

// PO-001 Slice 5: certificate value lines in the order the valuation totals them.
function certificateValueLines(payload, paymentDiscoveredItems, variationAssessments) {
  return [
    ...payload.commercialLines,
    ...paymentDiscoveredItems.map((item) => ({ id: `payment-discovered:${item.id}`, lineType: 'valueInclusion', sourceType: 'paymentDiscovered', amountThisCertificate: item.signedAmount, description: item.description })),
    ...variationAssessments.map((item) => ({ id: `variation-assessment:${item.id}`, lineType: 'valueInclusion', sourceType: 'variationAccountAssessment', amountThisCertificate: item.currentAssessment, description: 'Variation Account assessment' })),
  ];
}

// PO-001 Slice 5: per-cost-code gross and recovery schedules for a contractual package's
// certificate, from governed source-level evidence. Legacy packages return null and keep
// their existing behaviour exactly.
async function buildCostCodeAttribution(dbClient, {
  clientId, packageId, pkg, valuationContext, valuation, commercialLines, eventsById = null, variationOrdersById = null,
  variationAssessments = [], paymentDiscoveredItems = [], locked = [], certificateNumber = null,
}) {
  if (!valuationContext?.contract || !valuation) return null;
  const schedules = require("./certificateCostCodeSchedule");
  const { loadTenantCostCodeMaster } = require("./costCodeAttribution");
  const sourceLines = commercialLines.filter((line) => line.commercialEventId || line.variationOrderId);
  const events = eventsById || await loadEventsByIds(clientId, packageId, [...new Set(sourceLines.filter((line) => line.sourceType !== "variationOrder").map((line) => line.commercialEventId).filter(Boolean))], dbClient);
  const variationOrders = variationOrdersById || await loadVariationOrdersByIds(clientId, [...new Set(sourceLines.filter((line) => line.sourceType === "variationOrder").map((line) => line.variationOrderId).filter(Boolean))], dbClient);
  const packageCodes = require("./measuredValuation").orderLineCodes(valuationContext.contractLines || []);
  const facts = schedules.certificateAttributionFacts({
    cells: valuation.cells,
    commercialLines,
    eventsById: events,
    variationOrdersById: variationOrders,
    variationAssessments,
    paymentDiscoveredItems,
    packageCodes,
  });
  const schedule = schedules.buildCertificateCostCodeSchedule({
    clientId,
    packageId,
    costCodeMaster: await loadTenantCostCodeMaster(dbClient || { query }, clientId),
    certificateNumber,
    totals: valuation.totals,
    facts,
    priorCertificates: locked,
  });
  // PO-001 Slice 5 (Codex P1-2): source evidence captured directly from the governing
  // records, frozen beside the schedule at lock so the schedule can be corroborated.
  const sourceEvidence = schedules.certificateSourceEvidence({
    clientId, packageId, commercialLines, eventsById: events, variationOrdersById: variationOrders, packageCodes,
    variationAssessments, paymentDiscoveredItems,
  });
  return { schedule, sourceEvidence };
}

// PO-001 Slice 2: negative movements recorded or changed by this save, with the
// previous, movement and revised cumulative positions and the resulting credit.
function changedProgressCorrections(cells, previousProgress) {
  const { progressAssessmentForCell, progressPctForCell, progressQuantityForCell, progressCorrectionReasonForCell } = require("./paymentCertificateFinancials");
  const assessed = (cell) => cell.calculationBasis === "cumulative_assessment_v1";
  return (cells || [])
    .filter((cell) => cell.thisCertificatePct < 0 || cell.thisCertificateQuantity < 0 || (assessed(cell) && cell.thisCertificateValue < 0))
    .filter((cell) => (assessed(cell)
      ? progressAssessmentForCell(previousProgress, cell.plotKey, cell.stageKey) !== cell.cumulativeAssessmentPence
      : cell.thisCertificateQuantity != null
      ? progressQuantityForCell(previousProgress, cell.plotKey, cell.stageKey) !== cell.thisCertificateQuantity
      : progressPctForCell(previousProgress, cell.plotKey, cell.stageKey) !== cell.thisCertificatePct)
      || progressCorrectionReasonForCell(previousProgress, cell.plotKey, cell.stageKey) !== cell.correctionReason)
    .map((cell) => assessed(cell) ? ({
      plotId: cell.plotKey,
      stageKey: cell.stageKey,
      basis: cell.basis,
      calculationBasis: cell.calculationBasis,
      previousCertifiedValue: cell.previousCertifiedValue ?? cell.previousValue,
      revisedCumulativeValue: cell.certifiedToDateValue,
      creditValue: cell.thisCertificateValue,
      reason: cell.correctionReason,
    }) : cell.thisCertificateQuantity != null ? ({
      plotId: cell.plotKey,
      stageKey: cell.stageKey,
      basis: cell.basis,
      unit: cell.unit,
      previousCumulativeQuantity: cell.previousQuantity,
      correctionQuantity: cell.thisCertificateQuantity,
      revisedCumulativeQuantity: cell.cumulativeQuantity,
      creditValue: cell.thisCertificateValue,
      reason: cell.correctionReason,
    }) : ({
      plotId: cell.plotKey,
      stageKey: cell.stageKey,
      previousCumulativePct: cell.previousCumulativePct,
      correctionPct: cell.thisCertificatePct,
      revisedCumulativePct: cell.cumulativePct,
      creditValue: cell.thisCertificateValue,
      reason: cell.correctionReason,
    }));
}

function lockedDocumentsFromRows(rows) {
  return rows
    .filter((row) => row.status === CERTIFICATE_STATUSES.locked)
    .map((row) => {
      const payload = payloadOf(row);
      return {
        certificateNumber: row.certificate_number,
        status: row.status,
        grossValue: row.gross_value,
        matrixGross: row.matrix_gross ?? null,
        retention: row.retention,
        retentionRate: row.retention_rate,
        progress: payload.progress || {},
        commercialLines: payload.commercialLines || [],
        valuationSnapshot: payload.valuationSnapshot || null,
      };
    });
}

function payloadFromRow(row) {
  const payload = payloadOf(row);
  return {
    progress: payload.progress && typeof payload.progress === "object" ? payload.progress : {},
    commercialLines: Array.isArray(payload.commercialLines) ? payload.commercialLines : [],
    valuationSnapshot: payload.valuationSnapshot || null,
    submissionApplicationSnapshot: payload.submissionApplicationSnapshot || null,
    lockedApplicationSnapshot: payload.lockedApplicationSnapshot || null,
    submissionGoverningTermsSnapshot: payload.submissionGoverningTermsSnapshot || null,
    lockedGoverningTermsSnapshot: payload.lockedGoverningTermsSnapshot || null,
    sourceAuthoritySnapshot: payload.sourceAuthoritySnapshot || null,
    variationOnlyConfirmation: payload.variationOnlyConfirmation || null,
    valuationDateEvidence:payload.valuationDateEvidence||null,
  };
}

async function hydrateDocument(clientId, row, dbClient = null, extras = {}) {
  const auditRows = await loadAuditRows(clientId, row.id, dbClient);
  const paymentTimetable = await timetableForRead(dbClient, clientId, row.package_id, row);
  const paymentDiscoveredItems = await listPaymentDiscoveredItems(clientId,row.package_id,row.id,dbClient);
  const variationAssessments=await listVariationAssessments(clientId,row.package_id,row.id,dbClient);
  return rowToDocument(row, auditRows, { ...extras, paymentTimetable, paymentDiscoveredItems,variationAssessments });
}

async function computeLiveTotals(clientId, packageId, row, allRows, dbClient = null) {
  const payload = payloadFromRow(row);
  const matrix = await loadMatrixDocument(clientId, packageId, dbClient);
  if (!matrix && !payload.variationOnlyConfirmation) return { totals: null };
  const pos = await loadPackagePos(clientId, packageId, dbClient);
  const locked = lockedDocumentsFromRows(allRows).filter(
    (item) => item.certificateNumber < row.certificate_number
  );
  const paymentDiscoveredItems = await listPaymentDiscoveredItems(clientId,packageId,row.id,dbClient);
  const variationAssessments=await listVariationAssessments(clientId,packageId,row.id,dbClient);
  const variationAuthorityClassifications=await loadVariationAssessmentAuthority(clientId,packageId,row.id,variationAssessments,dbClient);
  if (payload.variationOnlyConfirmation) {
    const error=variationOnlyError({matrix,progress:payload.progress,confirmation:payload.variationOnlyConfirmation,lockedCertificates:locked,valuationSnapshot:payload.valuationSnapshot});
    if(error)return {totals:null,errors:[error]};
  }
  const valueLines = certificateValueLines(payload, paymentDiscoveredItems, variationAssessments);
  const pkg = await findPackageRow(clientId, packageId, dbClient);
  const valuationContext = await loadValuationContextForPackage(clientId, packageId, dbClient, pkg);
  const live = buildLiveValuation({
    matrix,
    variationOnlyConfirmation: payload.variationOnlyConfirmation,
    progress: payload.progress,
    commercialLines: valueLines,
    lockedCertificates: locked,
    pos,
    valuationContext,
  });
  if (!live.ok) return { totals: null, errors: live.errors };
  const sourceAuthority=buildPaymentCertificateSourceAuthority({certificateId:row.id,matrixGross:live.totals.matrixGrossThisCertificate,matrixCells:live.cells,approvedPos:pos,priorLockedCertificates:locked,commercialLines:payload.commercialLines,paymentDiscoveredItems,variationAssessments,variationAuthorityClassifications});
  // PO-001 Slice 5: live cost-code breakdown preview for contractual packages (frozen at lock).
  const costCodeAttribution = (await buildCostCodeAttribution(dbClient, {
    clientId, packageId, pkg, valuationContext, valuation: live, commercialLines: valueLines,
    variationAssessments, paymentDiscoveredItems, locked, certificateNumber: row.certificate_number,
  }))?.schedule || null;
  return { totals: live.totals, sourceAuthority, ...(costCodeAttribution ? { costCodeAttribution } : {}) };
}

// PO-001 Slice 5 (Codex P1-2): a Locked certificate's frozen cost-code schedule is presented
// only after verification against its independent frozen evidence and the verified earlier
// Locked certificates; rejected evidence is never presented as a reconciled breakdown.
function lockedAttributionExtras(clientId, row, rows) {
  if (row.status !== CERTIFICATE_STATUSES.locked || !payloadOf(row).valuationSnapshot?.costCodeAttribution) return { totals: null };
  const { verifyFrozenCertificateSchedule } = require("./certificateCostCodeSchedule");
  const priorCertificates = rows
    .filter((item) => item.status === CERTIFICATE_STATUSES.locked && item.certificate_number < row.certificate_number)
    .map((item) => rowToDocument(item));
  const verified = verifyFrozenCertificateSchedule(rowToDocument(row), { priorCertificates, clientId });
  return { totals: null, costCodeAttributionVerification: verified.ok ? { ok: true, historyVerified: verified.historyVerified === true } : { ok: false, reason: verified.reason } };
}

async function listCertificatesForPackage(clientId, packageId) {
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();

  const pkg = await findPackageRow(clientId, packageId);
  if (!pkg) {
    return { ok: false, status: 404, message: "Package not found." };
  }

  const rows = await listCertificateRows(clientId, packageId);
  const certificates = [];
  for (const row of rows) {
    const live = row.status === CERTIFICATE_STATUSES.locked
      ? lockedAttributionExtras(clientId, row, rows)
      : await computeLiveTotals(clientId, packageId, row, rows);
    certificates.push(await hydrateDocument(clientId, row, null, live));
  }
  return { ok: true, certificates };
}

async function getCertificateForPackage(clientId, packageId, certificateId) {
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();
  if (!isValidCertificateUuid(certificateId)) return invalidCertificateUuidResult();

  const pkg = await findPackageRow(clientId, packageId);
  if (!pkg) {
    return { ok: false, status: 404, message: "Package not found." };
  }

  const row = await findCertificateRow(clientId, packageId, certificateId);
  if (!row) {
    return { ok: false, status: 404, message: "Certificate not found." };
  }
  const rows = await listCertificateRows(clientId, packageId);
  const live = row.status === CERTIFICATE_STATUSES.locked
    ? lockedAttributionExtras(clientId, row, rows)
    : await computeLiveTotals(clientId, packageId, row, rows);
  return {
    ok: true,
    certificate: await hydrateDocument(clientId, row, null, live),
  };
}

async function createCertificateForPackage(clientId, packageId, body = {}, { actor, auth } = {}) {
  require('../auth/authorization').assertServicePermission(auth, require('../auth/permissions').PERMISSIONS.CERTIFICATE_CREATE);
  const dateErrors=validateValuationInput(body);if(dateErrors.length)return {ok:false,status:400,message:dateErrors[0],errors:dateErrors};
  if(body.contractualValuationDate||body.valuationOverrideReason){try{require('../auth/authorization').assertServicePermission(auth,require('../auth/permissions').PERMISSIONS.CERTIFICATE_EDIT);}catch(error){if(error.status===403)return {ok:false,status:403,message:'Certificate editing authority is required for an explicitly agreed valuation date or override.'};throw error;}}

  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();

  const dbClient = await pool.connect();
  try {
    await dbClient.query("BEGIN");
    const pkg = await findPackageRow(clientId, packageId, dbClient, { forUpdate: true });
    if (!pkg) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Package not found." };
    }

    const existing = await listCertificateRows(clientId, packageId, dbClient, { forUpdate: true });
    const open = existing.find((row) =>
      row.status === CERTIFICATE_STATUSES.draft || row.status === CERTIFICATE_STATUSES.submitted
    );
    if (open) {
      await dbClient.query("ROLLBACK");
      return {
        ok: false,
        status: 409,
        message: `Certificate No. ${open.certificate_number} must be approved before creating the next certificate.`,
      };
    }

    const nextNumber =
      existing.reduce((max, row) => Math.max(max, Number(row.certificate_number) || 0), 0) + 1;
    const now = new Date();
    const certificateDate =
      typeof body.certificateDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.certificateDate)
        ? body.certificateDate
        : now.toISOString().slice(0, 10);

    const inserted = await runQuery(
      dbClient,
      `
        INSERT INTO package_payment_certificates (
          client_id, package_id, development_id, order_key, certificate_number,
          status, certificate_date, payload, version, created_by, updated_by,
          valuation_rounding_version
        )
        VALUES ($1, $2, $3, $4, $5, 'draft', $6, $7::jsonb, 1, $8, $8, $9)
        RETURNING *
      `,
      [
        clientId,
        pkg.id,
        pkg.development_id,
        pkg.order_key,
        nextNumber,
        certificateDate,
        JSON.stringify({ progress: {}, commercialLines: [] }),
        actor || null,
        // PO-001 Slice 4: a new draft is valued under the current rounding version (the
        // column default labels only certificates that existed before migration 077).
        require("./measuredValuation").VALUATION_ROUNDING_VERSION,
      ]
    );

    if(body.valuationMonth||body.contractualValuationDate){const terms=await snapshotForPackage(clientId,packageId,dbClient),resolved=require('./valuationSchedule').resolveValuationCommand({terms,month:body.valuationMonth,manualDate:body.contractualValuationDate,reason:body.valuationOverrideReason,auth});const dated=(await dbClient.query('UPDATE package_payment_certificates SET contractual_valuation_date=$1,payload=payload||$2::jsonb WHERE id=$3 RETURNING *',[resolved.date,JSON.stringify({valuationDateEvidence:resolved.evidence}),inserted.rows[0].id])).rows[0];inserted.rows[0]=dated;}
    await insertAudit(dbClient, {
      clientId,
      certificateId: inserted.rows[0].id,
      action: "created",
      actor,
      newStatus: CERTIFICATE_STATUSES.draft,
    });

    await dbClient.query("COMMIT");
    return {
      ok: true,
      status: 201,
      certificate: await hydrateDocument(clientId, inserted.rows[0], null, { totals: null }),
    };
  } catch (err) {
    await dbClient.query("ROLLBACK");
    if(err.code?.startsWith('VALUATION_'))return {ok:false,status:err.status,message:err.message};
    if (isUniqueViolation(err)) {
      return {
        ok: false,
        status: 409,
        message: "An open payment certificate already exists for this package.",
      };
    }
    throw err;
  } finally {
    dbClient.release();
  }
}

async function patchCertificateForPackage(clientId, packageId, certificateId, body = {}, { actor, auth } = {}) {
  require('../auth/authorization').assertServicePermission(auth, require('../auth/permissions').PERMISSIONS.CERTIFICATE_EDIT);
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();
  if (!isValidCertificateUuid(certificateId)) return invalidCertificateUuidResult();

  const parsed = validateDraftPatchBody(body);
  if (!parsed.ok) {
    return { ok: false, status: 400, message: parsed.errors[0], errors: parsed.errors };
  }

  const dbClient = await pool.connect();
  try {
    await dbClient.query("BEGIN");
    const pkg = await findPackageRow(clientId, packageId, dbClient, { forUpdate: true });
    if (!pkg) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Package not found." };
    }

    const row = await findCertificateRow(clientId, packageId, certificateId, dbClient, {
      forUpdate: true,
    });
    if (!row) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Certificate not found." };
    }

    const current = await hydrateDocument(clientId, row, dbClient);
    const versionCheck = requireVersion(body, row, current);
    if (!versionCheck.ok) {
      await dbClient.query("ROLLBACK");
      return versionCheck;
    }

    if (row.status !== CERTIFICATE_STATUSES.draft) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 409, message: "Only draft certificates can be edited." };
    }

    const currentPayload = payloadFromRow(row);
    let valuationDateEvidence=currentPayload.valuationDateEvidence;
    if(parsed.valuationMonth!==undefined||parsed.valuationOverrideReason!==undefined||parsed.contractualValuationDate!==undefined){
      if(row.contractual_valuation_date && parsed.contractualValuationDate!==undefined && String(parsed.contractualValuationDate)!==String(require('./paymentCertificateTimetable').dateOnly(row.contractual_valuation_date)) && !String(parsed.valuationOverrideReason||'').trim()){
        await dbClient.query('ROLLBACK');return {ok:false,status:400,message:'A reason is required to change an already recorded contractual valuation date.'};
      }
      const terms=await snapshotForPackage(clientId,packageId,dbClient);
      // Legacy manual entry is retained; configured recurring terms are never
      // silently interpreted from an old date or a company default.
      if(parsed.valuationMonth!==undefined||terms.paymentRules?.valuationSchedule||parsed.valuationOverrideReason!==undefined){
        const resolved=require('./valuationSchedule').resolveValuationCommand({terms,month:parsed.valuationMonth,manualDate:parsed.contractualValuationDate,reason:parsed.valuationOverrideReason,auth});
        parsed.contractualValuationDate=resolved.date;valuationDateEvidence=resolved.evidence;
      }
    }
    const nextProgress =
      parsed.progressEntries
        ? progressEntriesToPayload(parsed.progressEntries)
        : currentPayload.progress;
    const nextLines =
      parsed.commercialLines !== null && parsed.commercialLines !== undefined
        ? parsed.commercialLines
        : currentPayload.commercialLines;

    const matrix = await loadMatrixDocument(clientId, packageId, dbClient);
    let confirmation=currentPayload.variationOnlyConfirmation;
    if(parsed.zeroOrderedWorksConfirmed !== undefined){
      if(!auth?.userId || !auth?.membershipId || !auth?.providerUserId){await dbClient.query('ROLLBACK');return {ok:false,status:401,message:'Authenticated QS identity is required for zero-ordered-works confirmation.'};}
      if(parsed.zeroOrderedWorksConfirmed && Object.keys(currentPayload.progress || {}).length){await dbClient.query('ROLLBACK');return {ok:false,status:409,message:'Existing ordered-work progress prevents zero-ordered-works confirmation.'};}
      confirmation=parsed.zeroOrderedWorksConfirmed ? {orderedWorks:0,confirmedAt:new Date().toISOString(),confirmedBy:{userId:auth.userId,membershipId:auth.membershipId,providerUserId:auth.providerUserId,displayName:auth.displayName}} : null;
    }
    if(confirmation){
      const prior=lockedDocumentsFromRows(await listCertificateRows(clientId,packageId,dbClient)).filter(item=>item.certificateNumber<row.certificate_number);
      const error=variationOnlyError({matrix,progress:nextProgress,confirmation,lockedCertificates:prior,valuationSnapshot:currentPayload.valuationSnapshot});
      if(error){await dbClient.query('ROLLBACK');return {ok:false,status:409,message:error};}
    }
    let progressCorrections = [];
    if ((parsed.progressEntries || parsed.commercialLines) && matrix) {
      const live = buildLiveValuation({
        matrix,
        progress: nextProgress,
        commercialLines: nextLines,
        lockedCertificates: lockedDocumentsFromRows(
          await listCertificateRows(clientId, packageId, dbClient)
        ).filter((item) => item.certificateNumber < row.certificate_number),
        pos: await loadPackagePos(clientId, packageId, dbClient),
        valuationContext: await loadValuationContextForPackage(clientId, packageId, dbClient),
      });
      if (!live.ok) {
        await dbClient.query("ROLLBACK");
        return { ok: false, status: 400, message: live.errors[0], errors: live.errors };
      }
      if (parsed.progressEntries) progressCorrections = changedProgressCorrections(live.cells, currentPayload.progress);
    } else if ((parsed.progressEntries || parsed.commercialLines) && !matrix && !confirmation) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 400, message: "A plot-stage order matrix is required." };
    }

    if (parsed.commercialLines) {
      const eventIds = [...new Set(nextLines.filter((line) => line.sourceType !== "variationOrder").map((line) => line.commercialEventId).filter(Boolean))];
      const variationOrderIds = [...new Set(nextLines.filter((line) => line.sourceType === "variationOrder").map((line) => line.variationOrderId).filter(Boolean))];
      const eventsById = await loadEventsByIds(clientId, packageId, eventIds, dbClient);
      const variationOrdersById = await loadVariationOrdersByIds(clientId, variationOrderIds, dbClient);
      const lineCheck = validateLinesAgainstEvents({
        lines: nextLines,
        eventsById,
        packageId: pkg.id,
        orderKey: pkg.order_key,
        lockedCertificates: lockedDocumentsFromRows(
          await listCertificateRows(clientId, packageId, dbClient)
        ),
        variationOrdersById,
      });
      if (!lineCheck.ok) {
        await dbClient.query("ROLLBACK");
        return { ok: false, status: 400, message: lineCheck.errors[0], errors: lineCheck.errors };
      }
    }

    const updated = await runQuery(
      dbClient,
      `
        UPDATE package_payment_certificates
        SET payload = $1::jsonb,
            certificate_date = COALESCE($2::date, certificate_date),
            contractual_valuation_date = CASE WHEN $3::boolean THEN $4::date ELSE contractual_valuation_date END,
            version = version + 1,
            updated_at = NOW(),
            updated_by = $5
        WHERE client_id = $6 AND package_id = $7 AND id = $8
        RETURNING *
      `,
      [
        JSON.stringify({
          progress: nextProgress,
          commercialLines: nextLines,
          variationOnlyConfirmation: confirmation,
          valuationDateEvidence,
          submissionApplicationSnapshot: currentPayload.submissionApplicationSnapshot,
          lockedApplicationSnapshot: currentPayload.lockedApplicationSnapshot,
          submissionGoverningTermsSnapshot: currentPayload.submissionGoverningTermsSnapshot,
          lockedGoverningTermsSnapshot: currentPayload.lockedGoverningTermsSnapshot,
        }),
        parsed.certificateDate || null,
        parsed.contractualValuationDate !== undefined,
        parsed.contractualValuationDate || null,
        actor || null,
        clientId,
        packageId,
        certificateId,
      ]
    );

    if (progressCorrections.length) {
      await insertAudit(dbClient, {
        clientId,
        certificateId,
        action: "progress_correction",
        comment: JSON.stringify({ corrections: progressCorrections }),
        actor,
        priorStatus: CERTIFICATE_STATUSES.draft,
        newStatus: CERTIFICATE_STATUSES.draft,
      });
    }

    await insertAudit(dbClient, {
      clientId,
      certificateId,
      action: parsed.contractualValuationDate !== undefined ? "payment_cycle_updated" : "edited",
      comment: parsed.contractualValuationDate!==undefined ? JSON.stringify({valuationDateEvidence,date:parsed.contractualValuationDate}) : parsed.zeroOrderedWorksConfirmed !== undefined ? JSON.stringify({zeroOrderedWorksConfirmed:parsed.zeroOrderedWorksConfirmed,confirmation}) : '',
      actor,
      priorStatus: CERTIFICATE_STATUSES.draft,
      newStatus: CERTIFICATE_STATUSES.draft,
    });

    await dbClient.query("COMMIT");
    const rows = await listCertificateRows(clientId, packageId);
    const live = await computeLiveTotals(clientId, packageId, updated.rows[0], rows);
    return {
      ok: true,
      certificate: await hydrateDocument(clientId, updated.rows[0], null, live),
    };
  } catch (err) {
    await dbClient.query("ROLLBACK");
    if(err.code?.startsWith('VALUATION_'))return {ok:false,status:err.status,message:err.message};
    throw err;
  } finally {
    dbClient.release();
  }
}

async function submitCertificateForPackage(clientId, packageId, certificateId, body = {}, { actor, auth } = {}) {
  require('../auth/authorization').assertServicePermission(auth, require('../auth/permissions').PERMISSIONS.CERTIFICATE_SUBMIT);
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();
  if (!isValidCertificateUuid(certificateId)) return invalidCertificateUuidResult();

  const dbClient = await pool.connect();
  try {
    await dbClient.query("BEGIN");
    const pkg = await findPackageRow(clientId, packageId, dbClient, { forUpdate: true });
    if (!pkg) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Package not found." };
    }

    const row = await findCertificateRow(clientId, packageId, certificateId, dbClient, {
      forUpdate: true,
    });
    if (!row) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Certificate not found." };
    }

    const current = await hydrateDocument(clientId, row, dbClient);
    const versionCheck = requireVersion(body, row, current);
    if (!versionCheck.ok) {
      await dbClient.query("ROLLBACK");
      return versionCheck;
    }
    if (row.status !== CERTIFICATE_STATUSES.draft) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 409, message: "Only draft certificates can be submitted." };
    }

    const allRows = await listCertificateRows(clientId, packageId, dbClient);
    const prepared = await prepareApprovalInputs(dbClient, {
      clientId,
      packageId,
      pkg,
      row,
      allRows,
      requireMatrix: true,
    });
    if (!prepared.ok) {
      await dbClient.query("ROLLBACK");
      return prepared;
    }

    const termsSnapshot = await snapshotForPackage(clientId, packageId, dbClient);
    const applicationState = await loadTimetableApplication(dbClient, clientId, packageId, row.id, { forUpdate: true });
    const applicationCompleteness = applicationState.document
      ? validateApplicationBasis(applicationState.document)
      : { valid: true, errors: [] };
    if (!applicationCompleteness.valid) {
      await dbClient.query("ROLLBACK");
      return {
        ok: false,
        status: 409,
        message: `Subcontractor application is incomplete: ${applicationCompleteness.errors.map((item) => item.message).join(" ")}`,
      };
    }
    const applicationSnapshot = applicationState.document ? {
      application: { ...applicationState.document, comparison: undefined, auditHistory: undefined },
      comparison: normalizeApplication(applicationState.document, prepared.snapshot.totals),
      capturedAt: new Date().toISOString(),
    } : null;
    const submissionPayload = {
      ...prepared.payload,
      submissionApplicationSnapshot: applicationSnapshot,
      submissionGoverningTermsSnapshot: termsSnapshot,
    };
    await insertSubmissionSnapshot(dbClient, {
      clientId, packageId, developmentId: pkg.development_id, certificateRow: row, actor,
      terms: termsSnapshot, applicationState,
    });

    const updated = await runQuery(
      dbClient,
      `
        UPDATE package_payment_certificates
        SET status = 'submitted',
            payload = $5::jsonb,
            submitted_at = NOW(),
            submitted_by = $1,
            version = version + 1,
            updated_at = NOW(),
            updated_by = $1
        WHERE client_id = $2 AND package_id = $3 AND id = $4
        RETURNING *
      `,
      [actor || null, clientId, packageId, certificateId, JSON.stringify(submissionPayload)]
    );

    await insertAudit(dbClient, {
      clientId,
      certificateId,
      action: "submitted",
      actor,
      priorStatus: CERTIFICATE_STATUSES.draft,
      newStatus: CERTIFICATE_STATUSES.submitted,
    });

    await dbClient.query("COMMIT");
    const live = await computeLiveTotals(clientId, packageId, updated.rows[0], allRows);
    return {
      ok: true,
      certificate: await hydrateDocument(clientId, updated.rows[0], null, live),
    };
  } catch (err) {
    await dbClient.query("ROLLBACK");
    throw err;
  } finally {
    dbClient.release();
  }
}

async function prepareApprovalInputs(dbClient,input){try{return await prepareApprovalInputsUnchecked(dbClient,input);}catch(error){if(error.status||error.httpStatus)return {ok:false,status:error.status||error.httpStatus,message:error.message};throw error;}}

async function prepareApprovalInputsUnchecked(dbClient, {
  clientId,
  packageId,
  pkg,
  row,
  allRows,
  requireMatrix,
}) {
  const payload = payloadFromRow(row);
  const matrix = await loadMatrixDocument(clientId, packageId, dbClient);
  if (requireMatrix && !matrix && !payload.variationOnlyConfirmation) {
    return { ok: false, status: 400, message: "A plot-stage order matrix is required." };
  }

  const pos = await loadPackagePos(clientId, packageId, dbClient);
  const locked = lockedDocumentsFromRows(allRows).filter(
    (item) => item.certificateNumber < row.certificate_number
  );
  const eventIds = [...new Set(payload.commercialLines.filter((line) => line.sourceType !== "variationOrder").map((line) => line.commercialEventId).filter(Boolean))];
  const variationOrderIds = [...new Set(payload.commercialLines.filter((line) => line.sourceType === "variationOrder").map((line) => line.variationOrderId).filter(Boolean))];
  const eventsById = await loadEventsByIds(clientId, packageId, eventIds, dbClient);
  const history=await require('./variationCertificationIntegrity').loadPositions(dbClient||{query},clientId,packageId);
  const variationOrdersById = await loadVariationOrdersByIds(clientId, variationOrderIds, dbClient);
  let lineCheck;try{
  lineCheck = validateLinesAgainstEvents({
    lines: payload.commercialLines,
    eventsById,
    packageId: pkg.id,
    orderKey: pkg.order_key,
    lockedCertificates: locked,
    variationOrdersById,
    variationPositions:history,
  });
  }catch(error){if(error.status||error.httpStatus)return {ok:false,status:error.status||error.httpStatus,message:error.message};throw error;}
  if (!lineCheck.ok) {
    return { ok: false, status: 400, message: lineCheck.errors[0], errors: lineCheck.errors };
  }
  const paymentDiscoveredItems=await listPaymentDiscoveredItems(clientId,packageId,row.id,dbClient);
  const variationAssessments=await listVariationAssessments(clientId,packageId,row.id,dbClient,history);
  try{await require('./variationCertificationIntegrity').validateCertificate(dbClient,clientId,packageId,row,variationAssessments,history);}catch(error){if(error.status)return {ok:false,status:error.status,message:error.message};throw error;}
  const variationAuthorityClassifications=await loadVariationAssessmentAuthority(clientId,packageId,row.id,variationAssessments,dbClient,history);
  const creditConflict=[...variationAuthorityClassifications.values()].find(c=>c.creditConflict);if(creditConflict)return {ok:false,status:409,message:creditConflict.creditConflict};

  if (payload.variationOnlyConfirmation) {
    const error=variationOnlyError({matrix,progress:payload.progress,confirmation:payload.variationOnlyConfirmation,lockedCertificates:locked,valuationSnapshot:payload.valuationSnapshot});
    if(error)return {ok:false,status:409,message:error};
  }

  const valuationContext = await loadValuationContextForPackage(clientId, packageId, dbClient, pkg);
  const valueLines = certificateValueLines(payload, paymentDiscoveredItems, variationAssessments);
  const snapshot = buildValuationSnapshot({
    matrix,
    valuationContext,
    variationOnlyConfirmation:payload.variationOnlyConfirmation,
    progress: payload.progress,
    commercialLines: valueLines,
    lockedCertificates: locked,
    pos,
  });
  if (!snapshot.ok) {
    return { ok: false, status: 400, message: snapshot.errors[0], errors: snapshot.errors };
  }
  // PO-001 Slice 4: a contractual package's progress on a cost code is submitted or locked
  // only while that code's matrix reconciles to the approved order or carries a current,
  // deliberate variance acceptance. Codes without movement do not block.
  if (valuationContext && matrix) {
    const reconciliationRepository = require("./matrixReconciliationRepository");
    const reconciled = reconciliationRepository.reconcileForContext(matrix, valuationContext);
    const blockers = reconciled?.ok ? reconciliationRepository.reconciliationBlockers(reconciled.reconciliation, snapshot.cells) : (reconciled?.errors || []);
    if (blockers.length) {
      return { ok: false, status: 409, reason: "matrix-variance-unaccepted", message: blockers[0], errors: blockers };
    }
  }
  // PO-001 Slice 5: a contractual package's certificate is attributed to canonical cost codes
  // as separate gross and recovery schedules, reconciled exactly to its totals. Unreliable
  // attribution of this certificate's own facts is refused at submission and lock, so it is
  // never frozen; the reconciled schedule is frozen atomically with the valuation at lock.
  const attribution = await buildCostCodeAttribution(dbClient, {
    clientId, packageId, pkg, valuationContext, valuation: snapshot, commercialLines: valueLines,
    eventsById, variationOrdersById, variationAssessments, paymentDiscoveredItems, locked,
    certificateNumber: row.certificate_number,
  });
  if (attribution) {
    const attributionErrors = require("./certificateCostCodeSchedule").attributionBlockers(attribution.schedule);
    if (attributionErrors.length) {
      return { ok: false, status: 409, reason: "certificate-attribution-incomplete", message: attributionErrors[0], errors: attributionErrors };
    }
    snapshot.snapshot.costCodeAttribution = attribution.schedule;
    snapshot.snapshot.attributionSourceEvidence = attribution.sourceEvidence;
  }

  const authorityLines=payload.commercialLines.map(line=>{const authority=line.sourceType==='variationOrder'?variationOrdersById.get(line.variationOrderId):eventsById.get(line.commercialEventId);return {...line,authorityStatus:authority?.status||null,authorityVersion:authority?.version??null};});
  const sourceAuthority=buildPaymentCertificateSourceAuthority({certificateId:row.id,matrixGross:snapshot.totals.matrixGrossThisCertificate,matrixCells:snapshot.cells,approvedPos:pos,priorLockedCertificates:locked,commercialLines:authorityLines,paymentDiscoveredItems,variationAssessments,variationAuthorityClassifications});
  return { ok: true, payload, matrix, pos, locked, snapshot,sourceAuthority,paymentDiscoveredItems,variationAssessments };
}

async function buildApplicationSnapshot(dbClient, clientId, packageId, row, totals, payload, kind) {
  const applicationRow = await loadActiveApplicationForCertificate(clientId, packageId, row.id, dbClient);
  const application = applicationRow ? await mapApplicationRow(clientId, applicationRow, null, dbClient) : null;
  const snapshot = application ? {
    application: { ...application, comparison: undefined, auditHistory: undefined },
    comparison: normalizeApplication(application, totals),
    capturedAt: new Date().toISOString(),
  } : null;
  const termsSnapshot = await snapshotForPackage(clientId, packageId, dbClient);
  return {
    ...payload,
    [kind === "locked" ? "lockedApplicationSnapshot" : "submissionApplicationSnapshot"]: snapshot,
    [kind === "locked" ? "lockedGoverningTermsSnapshot" : "submissionGoverningTermsSnapshot"]: termsSnapshot,
  };
}

async function lockCertificateInTransaction(dbClient, clientId, packageId, certificateId, body = {}, { actor, auth } = {}) {
  require('../auth/authorization').assertServicePermission(auth, require('../auth/permissions').PERMISSIONS.CERTIFICATE_LOCK);
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();
  if (!isValidCertificateUuid(certificateId)) return invalidCertificateUuidResult();

    const pkg = await findPackageRow(clientId, packageId, dbClient, { forUpdate: true });
    if (!pkg) {
      return { ok: false, status: 404, message: "Package not found." };
    }

    const row = await findCertificateRow(clientId, packageId, certificateId, dbClient, {
      forUpdate: true,
    });
    if (!row) {
      return { ok: false, status: 404, message: "Certificate not found." };
    }

    const current = await hydrateDocument(clientId, row, dbClient);
    const versionCheck = requireVersion(body, row, current);
    if (!versionCheck.ok) {
      return versionCheck;
    }
    if (row.status !== CERTIFICATE_STATUSES.submitted) {
      return { ok: false, status: 409, message: "Only submitted certificates can be approved." };
    }

    const allRows = await listCertificateRows(clientId, packageId, dbClient);
    const prepared = await prepareApprovalInputs(dbClient, {
      clientId,
      packageId,
      pkg,
      row,
      allRows,
      requireMatrix: true,
    });
    if (!prepared.ok) {
      return prepared;
    }

    // Net cash cannot hide gross unsupported commercial expenditure. The
    // existing PA decision requires non-zero cash, so a commercial-only grant
    // needs a separately agreed workflow; do not manufacture a cash decision.
    if (Math.round(Number(prepared.snapshot.totals.netPayment)*100) === 0 &&
        (prepared.sourceAuthority.evidence?.variationAssessments||[]).some(a=>Math.round(Number(a.unapprovedAmount||0)*100)!==0)) {
      return {ok:false,status:409,message:'This zero-net certificate contains unsupported variation expenditure. Obtain formal authority for each affected variation before lock; net cash cannot authorise it. A commercial-only exceptional authority decision is not currently supported.'};
    }

    const frozen = documentToLockedColumns(prepared.snapshot.totals);
    const nextPayload = {
      ...prepared.payload,
      valuationSnapshot: prepared.snapshot.snapshot,
      lockedApplicationSnapshot: prepared.payload.submissionApplicationSnapshot || null,
      lockedGoverningTermsSnapshot: prepared.payload.submissionGoverningTermsSnapshot || null,
      sourceAuthoritySnapshot: {...prepared.sourceAuthority,capturedAt:new Date().toISOString(),capturedBy:auth?{userId:auth.userId,membershipId:auth.membershipId,providerUserId:auth.providerUserId,displayName:auth.displayName}:{displayName:actor||null}},
    };
    await lockPaymentDiscoveredItems(dbClient,clientId,packageId,certificateId,auth);
    await lockVariationAssessments(dbClient,clientId,packageId,certificateId,prepared.sourceAuthority,auth);
    await copyLatestSubmissionToLocked(dbClient, {
      clientId, packageId, developmentId: pkg.development_id, certificateRow: row, actor,
    });

    const updated = await runQuery(
      dbClient,
      `
        UPDATE package_payment_certificates
        SET status = 'locked',
            payload = $1::jsonb,
            gross_value = $2,
            net_value = $3,
            matrix_gross = $4,
            commercial_event_gross = $5,
            recovery_signed = $6,
            retention = $7,
            vat = $8,
            retention_rate = $9,
            vat_rate = $10,
            valuation_rounding_version = $15,
            approved_at = NOW(),
            approved_by = $11,
            version = version + 1,
            updated_at = NOW(),
            updated_by = $11
        WHERE client_id = $12 AND package_id = $13 AND id = $14
        RETURNING *
      `,
      [
        JSON.stringify(nextPayload),
        frozen.gross_value,
        frozen.net_value,
        frozen.matrix_gross,
        frozen.commercial_event_gross,
        frozen.recovery_signed,
        frozen.retention,
        frozen.vat,
        frozen.retention_rate,
        frozen.vat_rate,
        actor || null,
        clientId,
        packageId,
        certificateId,
        prepared.snapshot.snapshot.roundingVersion || require("./measuredValuation").VALUATION_ROUNDING_VERSION,
      ]
    );

    await require('./paymentAuthorityCreditRetirement').retireLockedCertificate(dbClient,clientId,updated.rows[0],auth);
    await insertAudit(dbClient, {
      clientId,
      certificateId,
      action: "approved",
      actor,
      priorStatus: CERTIFICATE_STATUSES.submitted,
      newStatus: CERTIFICATE_STATUSES.locked,
    });

    return {
      ok: true,
      certificate: await hydrateDocument(clientId, updated.rows[0], dbClient,
        lockedAttributionExtras(clientId, updated.rows[0], await listCertificateRows(clientId, packageId, dbClient))),
      row: updated.rows[0],
    };
}

async function approveCertificateForPackage(clientId, packageId, certificateId, body = {}, { actor, auth } = {}) {
  const dbClient = await pool.connect();
  try {
    await dbClient.query("BEGIN");
    const result = await lockCertificateInTransaction(dbClient, clientId, packageId, certificateId, body, { actor, auth });
    if (!result.ok) {
      await dbClient.query("ROLLBACK");
      return result;
    }
    await dbClient.query("COMMIT");
    return { ok: true, certificate: result.certificate };
  } catch (err) {
    await dbClient.query("ROLLBACK");
    throw err;
  } finally {
    dbClient.release();
  }
}

async function rejectCertificateForPackage(clientId, packageId, certificateId, body = {}, { actor, auth } = {}) {
  require('../auth/authorization').assertServicePermission(auth, require('../auth/permissions').PERMISSIONS.CERTIFICATE_REJECT);
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();
  if (!isValidCertificateUuid(certificateId)) return invalidCertificateUuidResult();

  const comment = String(body.comment || "").trim();
  if (!comment) {
    return { ok: false, status: 400, message: "A rejection comment is required." };
  }

  const dbClient = await pool.connect();
  try {
    await dbClient.query("BEGIN");
    const pkg = await findPackageRow(clientId, packageId, dbClient, { forUpdate: true });
    if (!pkg) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Package not found." };
    }

    const row = await findCertificateRow(clientId, packageId, certificateId, dbClient, {
      forUpdate: true,
    });
    if (!row) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Certificate not found." };
    }

    const current = await hydrateDocument(clientId, row, dbClient);
    const versionCheck = requireVersion(body, row, current);
    if (!versionCheck.ok) {
      await dbClient.query("ROLLBACK");
      return versionCheck;
    }
    if (row.status !== CERTIFICATE_STATUSES.submitted) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 409, message: "Only submitted certificates can be rejected." };
    }

    const updated = await runQuery(
      dbClient,
      `
        UPDATE package_payment_certificates
        SET status = 'draft',
            submitted_at = NULL,
            submitted_by = NULL,
            version = version + 1,
            updated_at = NOW(),
            updated_by = $1
        WHERE client_id = $2 AND package_id = $3 AND id = $4
        RETURNING *
      `,
      [actor || null, clientId, packageId, certificateId]
    );

    await insertAudit(dbClient, {
      clientId,
      certificateId,
      action: "rejected",
      actor,
      comment,
      priorStatus: CERTIFICATE_STATUSES.submitted,
      newStatus: CERTIFICATE_STATUSES.draft,
    });

    await dbClient.query("COMMIT");
    const rows = await listCertificateRows(clientId, packageId);
    const live = await computeLiveTotals(clientId, packageId, updated.rows[0], rows);
    return {
      ok: true,
      certificate: await hydrateDocument(clientId, updated.rows[0], null, live),
    };
  } catch (err) {
    await dbClient.query("ROLLBACK");
    throw err;
  } finally {
    dbClient.release();
  }
}

async function deleteCertificateForPackage(clientId, packageId, certificateId, body = {}, { actor, auth } = {}) {
  require('../auth/authorization').assertServicePermission(auth, require('../auth/permissions').PERMISSIONS.CERTIFICATE_DELETE_DRAFT);
  if (!isValidPackageUuid(packageId)) return invalidPackageUuidResult();
  if (!isValidCertificateUuid(certificateId)) return invalidCertificateUuidResult();

  const dbClient = await pool.connect();
  try {
    await dbClient.query("BEGIN");
    const pkg = await findPackageRow(clientId, packageId, dbClient, { forUpdate: true });
    if (!pkg) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Package not found." };
    }

    const row = await findCertificateRow(clientId, packageId, certificateId, dbClient, {
      forUpdate: true,
    });
    if (!row) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 404, message: "Certificate not found." };
    }
    if (row.status !== CERTIFICATE_STATUSES.draft) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 409, message: "Only draft certificates can be deleted." };
    }
    if (await hasSubmissionHistory(dbClient, clientId, certificateId)) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 409, message: "This certificate has submission history and must be retained as immutable audit evidence." };
    }

    const immutableBlockers = await dbClient.query(`
      SELECT source FROM (
        SELECT 'locked variation assessment' source FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND certificate_id=$2 AND status='locked'
        UNION ALL SELECT 'locked payment-discovered item' FROM package_payment_discovered_items WHERE client_id=$1 AND certificate_id=$2 AND status='locked'
        UNION ALL SELECT 'payment timetable snapshot' FROM package_payment_certificate_deadline_snapshots WHERE client_id=$1 AND certificate_id=$2
        UNION ALL SELECT 'payment notice' FROM package_payment_notices WHERE client_id=$1 AND certificate_id=$2
        UNION ALL SELECT 'intended-payment decision' FROM package_intended_payment_decisions WHERE client_id=$1 AND certificate_id=$2
        UNION ALL SELECT 'commercial document' FROM commercial_documents WHERE client_id=$1 AND certificate_id=$2
        UNION ALL SELECT 'Payment Authority' FROM payment_authority_decisions WHERE client_id=$1 AND certificate_id=$2
        UNION ALL SELECT 'Payment Release' FROM payment_release_items WHERE client_id=$1 AND certificate_id=$2
      ) blockers LIMIT 1`, [clientId, certificateId]);
    if (immutableBlockers.rows[0]) {
      await dbClient.query("ROLLBACK");
      return { ok: false, status: 409, message: `This Draft contains ${immutableBlockers.rows[0].source} history and cannot be physically deleted.` };
    }

    const itemIds = (await dbClient.query(
      "SELECT id FROM package_payment_discovered_items WHERE client_id=$1 AND certificate_id=$2",
      [clientId, certificateId]
    )).rows.map((item) => item.id);
    if (itemIds.length) {
      await dbClient.query("DELETE FROM package_variation_account_payment_discovered_links WHERE client_id=$1 AND payment_discovered_item_id=ANY($2::uuid[])", [clientId, itemIds]);
      await dbClient.query("DELETE FROM package_payment_discovered_regularisation_links WHERE client_id=$1 AND payment_discovered_item_id=ANY($2::uuid[])", [clientId, itemIds]);
      await dbClient.query("DELETE FROM package_payment_discovered_item_audit WHERE client_id=$1 AND certificate_id=$2", [clientId, certificateId]);
      await dbClient.query("DELETE FROM package_payment_discovered_items WHERE client_id=$1 AND certificate_id=$2", [clientId, certificateId]);
    }

    await dbClient.query("DELETE FROM package_variation_account_certificate_assessment_audit WHERE client_id=$1 AND certificate_id=$2", [clientId, certificateId]);
    await dbClient.query("DELETE FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND certificate_id=$2 AND status<>'locked'", [clientId, certificateId]);

    const applicationIds = (await dbClient.query(
      "SELECT id FROM subcontract_payment_applications WHERE client_id=$1 AND certificate_id=$2",
      [clientId, certificateId]
    )).rows.map((application) => application.id);
    if (applicationIds.length) {
      const lineIds = (await dbClient.query(
        "SELECT id FROM subcontract_payment_application_variation_lines WHERE client_id=$1 AND application_id=ANY($2::uuid[])",
        [clientId, applicationIds]
      )).rows.map((line) => line.id);
      if (lineIds.length) {
        await dbClient.query("DELETE FROM subcontract_payment_application_variation_audit WHERE client_id=$1 AND line_id=ANY($2::uuid[])", [clientId, lineIds]);
        await dbClient.query("DELETE FROM subcontract_payment_application_variation_lines WHERE client_id=$1 AND id=ANY($2::uuid[])", [clientId, lineIds]);
      }
      await dbClient.query("DELETE FROM subcontract_payment_application_audit WHERE client_id=$1 AND application_id=ANY($2::uuid[])", [clientId, applicationIds]);
      const revisions = (await dbClient.query(
        "SELECT id FROM subcontract_payment_applications WHERE client_id=$1 AND id=ANY($2::uuid[]) ORDER BY revision_number DESC",
        [clientId, applicationIds]
      )).rows;
      for (const revision of revisions) await dbClient.query("DELETE FROM subcontract_payment_applications WHERE client_id=$1 AND id=$2", [clientId, revision.id]);
    }

    const disposableVariationIds = (await dbClient.query(`SELECT v.id
      FROM package_variation_account_items v
      WHERE v.client_id=$1 AND v.originating_certificate_id=$2 AND v.forecast_status='pending'
        AND NOT EXISTS (SELECT 1 FROM package_variation_account_certificate_assessments a WHERE a.client_id=v.client_id AND a.variation_account_item_id=v.id)
        AND NOT EXISTS (SELECT 1 FROM subcontract_payment_application_variation_lines l WHERE l.client_id=v.client_id AND l.variation_account_item_id=v.id)`,
    [clientId, certificateId])).rows.map(row => row.id);
    if (disposableVariationIds.length) {
      await dbClient.query("DELETE FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
      await dbClient.query("DELETE FROM package_variation_account_authority_audit WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
      await dbClient.query("DELETE FROM package_variation_account_authority_allocations WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
      await dbClient.query("DELETE FROM package_variation_account_forecast_history WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
      await dbClient.query("DELETE FROM package_variation_account_contractor_positions WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
      await dbClient.query("DELETE FROM package_variation_account_lifecycle_audit WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
      await dbClient.query("DELETE FROM package_variation_account_items WHERE client_id=$1 AND id=ANY($2::uuid[])", [clientId, disposableVariationIds]);
    }

    await runQuery(
      dbClient,
      `
        DELETE FROM package_payment_certificates
        WHERE client_id = $1 AND package_id = $2 AND id = $3
      `,
      [clientId, packageId, certificateId]
    );

    await dbClient.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await dbClient.query("ROLLBACK");
    throw err;
  } finally {
    dbClient.release();
  }
}

module.exports = {
  provisionalActor,
  listCertificatesForPackage,
  getCertificateForPackage,
  createCertificateForPackage,
  patchCertificateForPackage,
  submitCertificateForPackage,
  buildApplicationSnapshot,
  lockCertificateInTransaction,
  approveCertificateForPackage,
  rejectCertificateForPackage,
  deleteCertificateForPackage,
};
