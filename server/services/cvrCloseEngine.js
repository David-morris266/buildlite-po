/**
 * BL-031E.2 — Server CVR close calculation engine.
 *
 * Reconstructs the complete BL-031D commercial position for one
 * client/development/period from Postgres. Returns a candidate snapshot
 * model only. Does not persist. Approve & Lock (BL-031E.3B) persists the
 * candidate inside the same transaction when `dbClient` is supplied.
 */

const { buildSubcontractOrderKey } = require("./packageKey");
const {
  CVR_SNAPSHOT_SCHEMA_VERSION,
  PACKAGE_VALUE_STATUSES,
  RECOVERY_RELATIONSHIP_TYPE,
} = require("./cvrCloseConstants");
const {
  buildCostCodeLabel,
  buildCvrTotals,
  enrichCvrForecastRow,
  isApprovedCommercialCertificate,
  normaliseCostCodeKey,
  reconstructGrossWorks,
  reconstructRecoverySigned,
  roundMoney,
} = require("./cvrCloseFormulas");
const { ATTRIBUTION_MODES, attributeCommitment, attributeCertificate, requireReconciledSchedule } = require("./costCodeAttribution");
const { contractFactsOf, contractContextOf, claimsContractPackage } = require("./contractPackageFacts");
const { verifyFrozenCertificateSchedule } = require("./certificateCostCodeSchedule");
const { buildChangeExposureByCostCode } = require("./cvrChangeExposure");
const {
  getPoCommittedNet,
  getPoCostCode,
  getPoNumber,
  isApprovedPo,
  loadCvrCloseSources,
  sourceReadinessDocument,
} = require("./cvrCloseSources");
const { isApprovedSubcontractPo } = require("./packagePoExtract");
const {
  effectiveExpectedLiability,
  isEligibleContractValueEvent,
  normalizeTreatment,
} = require("./commercialEventExpectedLiability");
const {
  COMMERCIAL_EVIDENCE_KEY,
  buildCommercialEvidenceByCostCode,
  stripReservedCommercialEvidence,
} = require('./cvrCommercialEvidence');

function isRecoveryCommercialEvent(event) {
  return event?.relationshipType === RECOVERY_RELATIONSHIP_TYPE;
}

function isApprovedContractValueEvent(event) {
  return (
    PACKAGE_VALUE_STATUSES.has(event?.status) && !isRecoveryCommercialEvent(event)
  );
}

function eventsForOrder(events, orderKey) {
  return (events || []).filter(
    (event) => event.orderKey === orderKey || event.packageId === orderKey
  );
}

function approvedContractValueMovement(events) {
  return (events || []).reduce((total, event) => {
    if (!isApprovedContractValueEvent(event)) return total;
    const value = Number(event.value);
    return total + (Number.isFinite(value) ? value : 0);
  }, 0);
}

function notReadyResult({ clientId, developmentId, periodId, sources, blockers }) {
  return {
    ready: false,
    complete: false,
    canLock: false,
    clientId,
    developmentId,
    periodId,
    blockers,
    sourceReadiness: sourceReadinessDocument(sources),
    snapshot: null,
  };
}

function collectSourceBlockers(sources) {
  const blockers = [];
  for (const [source, state] of Object.entries(sources || {})) {
    if (!state?.loaded || !state?.ready) {
      blockers.push({
        source,
        reason: state?.reason || "source-unavailable",
        error: state?.error || null,
      });
    }
  }
  return blockers;
}

// PO-001 Slice 3: an order with contractual membership is grouped by its contract
// package key (memberships are authoritative, including cancelled ones whose frozen lines
// remain history). Its original order value and lines are the frozen approval facts.
function addContractOrder(groups, po, facts) {
  const existing = groups.get(facts.orderKey) || {
    orderKey: facts.orderKey,
    developmentId: null,
    supplierId: po.supplierId ? String(po.supplierId) : "",
    costCode: facts.packageCostCode,
    identityBasis: ATTRIBUTION_MODES.contract,
    committedValue: 0,
    orderLines: [],
    descriptiveLines: [],
    poNumbers: [],
    purchaseOrders: [],
  };
  existing.committedValue = roundMoney(existing.committedValue + facts.orderNetValue);
  // Financial lines only, by the classification persisted at approval; descriptive notes
  // stay with the order as evidence and never enter attribution.
  existing.orderLines.push(...facts.lines);
  existing.descriptiveLines.push(...(facts.descriptiveLines || []));
  existing.purchaseOrders.push(po);
  const poNumber = getPoNumber(po);
  if (poNumber && !existing.poNumbers.includes(poNumber)) existing.poNumbers.push(poNumber);
  groups.set(facts.orderKey, existing);
}

function contractOrderCodeKeys(order) {
  return [...new Set((order.orderLines || []).map((line) => normaliseCostCodeKey(line.costCodeKey || line.costCode)).filter(Boolean))];
}

function buildSubcontractOrders(pos, developmentId) {
  const groups = new Map();

  for (const po of pos || []) {
    if (!isApprovedSubcontractPo(po)) continue;
    const contractFacts = contractFactsOf(po);
    if (contractFacts) {
      addContractOrder(groups, po, contractFacts);
      continue;
    }
    // A payload claiming contractual membership without its database facts is never
    // regrouped by cost code; consumers report it as a blocker.
    if (claimsContractPackage(po)) continue;
    const supplierId = po.supplierId ? String(po.supplierId) : "";
    if (!supplierId) continue;

    const costCode = getPoCostCode(po);
    const orderKey = buildSubcontractOrderKey(developmentId, supplierId, costCode);
    const existing = groups.get(orderKey) || {
      orderKey,
      developmentId: String(developmentId),
      supplierId,
      costCode,
      committedValue: 0,
      poNumbers: [],
      purchaseOrders: [],
    };

    existing.committedValue += getPoCommittedNet(po);
    existing.purchaseOrders.push(po);
    const poNumber = getPoNumber(po);
    if (poNumber && !existing.poNumbers.includes(poNumber)) {
      existing.poNumbers.push(poNumber);
    }
    groups.set(orderKey, existing);
  }

  return [...groups.values()];
}

function addAmount(map, key, amount) {
  map.set(key, (map.get(key) || 0) + amount);
}

function buildCommitmentsByCostCode(developmentId, pos, events, variationOrders = []) {
  const totals = new Map();
  const labels = new Map();
  const evidence = new Map();

  const blockers = contractFactBlockers(pos);
  const context = contractContextOf(pos);

  for (const order of buildSubcontractOrders(pos, developmentId)) {
    if (order.identityBasis === ATTRIBUTION_MODES.contract) {
      addContractCommitment({ order, events, variationOrders, context, totals, labels, evidence, blockers });
      continue;
    }
    const key = normaliseCostCodeKey(order.costCode);
    if (!key) continue;
    // PO-001: commitment is attributed through the shared engine. Every package built
    // here is a legacy single-code package, so the whole current contract stays on the
    // package code, exactly as before.
    const { authority, schedule } = attributeCommitment({
      mode: ATTRIBUTION_MODES.legacy,
      packageCostCode: order.costCode,
      originalOrderValue: order.committedValue,
      events: eventsForOrder(events, order.orderKey),
      variationOrders: variationOrders.filter((vo) => vo.orderKey === order.orderKey),
    });
    for (const line of schedule.lines) addAmount(totals, line.costCodeKey, line.amount);
    const facts = evidence.get(key) || [];
    facts.push({
      order,
      authority,
      events: eventsForOrder(events, order.orderKey),
      variationOrders: variationOrders.filter((vo) => vo.orderKey === order.orderKey),
    });
    evidence.set(key, facts);
    if (!labels.has(key)) {
      labels.set(key, buildCostCodeLabel(key, order.costCode));
    }
  }

  for (const po of pos || []) {
    if (!isApprovedPo(po) || isApprovedSubcontractPo(po)) continue;
    const costCode = getPoCostCode(po);
    const key = normaliseCostCodeKey(costCode);
    if (!key) continue;
    addAmount(totals, key, getPoCommittedNet(po));
    evidence.set(key, [...(evidence.get(key) || []), {
      order: null,
      authority: { currentContract: getPoCommittedNet(po) },
      purchaseOrder: po,
      events: [],
      variationOrders: [],
    }]);
    if (!labels.has(key)) {
      labels.set(key, buildCostCodeLabel(key, costCode));
    }
  }

  return { totals, labels, evidence, blockers };
}

function contractFactBlockers(pos) {
  return (pos || [])
    .filter((po) => isApprovedSubcontractPo(po) && claimsContractPackage(po) && !contractFactsOf(po))
    .map((po) => ({ source: "purchaseOrders", reason: "contract-package-facts-missing", poNumber: getPoNumber(po) }));
}

// Contract mode: the current contract is attributed from frozen order lines plus CE/VO
// facts against the tenant Cost Code Master. Values are adopted only from a complete,
// reconciled schedule; otherwise the close is blocked (no guessing, no redistribution).
function addContractCommitment({ order, events, variationOrders, context, totals, labels, evidence, blockers }) {
  const orderEvents = eventsForOrder(events, order.orderKey);
  const orderVos = variationOrders.filter((vo) => vo.orderKey === order.orderKey);
  if (!context?.clientId || !Array.isArray(context.costCodeMaster)) {
    blockers.push({ source: "purchaseOrders", reason: "contract-cost-code-master-unavailable", orderKey: order.orderKey });
    return;
  }
  let result;
  try {
    result = attributeCommitment({
      mode: ATTRIBUTION_MODES.contract,
      originalOrderValue: order.committedValue,
      orderLines: order.orderLines,
      events: orderEvents,
      variationOrders: orderVos,
      clientId: context.clientId,
      costCodeMaster: context.costCodeMaster,
    });
    requireReconciledSchedule(result.schedule);
  } catch (error) {
    blockers.push({
      source: "purchaseOrders",
      reason: "contract-commitment-attribution-not-reconciled",
      orderKey: order.orderKey,
      message: error.message,
      issues: error.issues || result?.schedule?.issues || [],
    });
    return;
  }
  for (const line of result.schedule.lines) {
    addAmount(totals, line.costCodeKey, line.amount);
    evidence.set(line.costCodeKey, [...(evidence.get(line.costCodeKey) || []), {
      order,
      authority: result.authority,
      attributedAmount: line.amount,
      events: orderEvents,
      variationOrders: orderVos,
    }]);
    if (!labels.has(line.costCodeKey)) labels.set(line.costCodeKey, buildCostCodeLabel(line.costCodeKey, line.costCode));
  }
}

// PO-001 Slice 5: adopts a contractual package's approved certificates per cost code from
// their frozen schedules, after verifying each against the certificate's frozen totals and
// corroborating every fact with independent frozen source evidence and the verified earlier
// certificates (requireReconciledSchedule equivalent; Codex P1-2). Gross and recovery are
// verified separately; the CVR certified position is their per-code combination. Nothing is
// guessed: an unverifiable certificate on a multi-code package blocks the close.
function addContractCertificates({ order, approved, single, totals, labels, hasPackage, incomplete, certificateCodes, clientId = null }) {
  const packagePence = new Map();
  for (const certificate of approved) {
    let lines = null;
    if (certificate.valuationSnapshot?.costCodeAttribution) {
      const priorCertificates = approved.filter((prior) => Number(prior.certificateNumber) < Number(certificate.certificateNumber));
      const verified = verifyFrozenCertificateSchedule(certificate, { priorCertificates, clientId });
      if (!verified.ok) {
        incomplete.push({ source: "certificates", reason: "contract-certificate-attribution-not-reconciled", orderKey: order.orderKey, certificateId: certificate.id || null, message: verified.reason });
        continue;
      }
      lines = [...verified.combined].map(([costCodeKey, pence]) => ({ costCodeKey, pence, costCode: verified.labels.get(costCodeKey)?.costCode || costCodeKey }));
    } else if (single) {
      const grossTotal = reconstructGrossWorks(certificate);
      if (grossTotal == null) {
        incomplete.push({ source: "certificates", reason: "approved-certificate-gross-unresolved", certificateId: certificate.id || null, orderKey: order.orderKey });
        continue;
      }
      const { combined } = attributeCertificate({ mode: ATTRIBUTION_MODES.legacy, packageCostCode: order.costCode, grossTotal, recoveryTotal: reconstructRecoverySigned(certificate) });
      lines = combined.lines.map((line) => ({ costCodeKey: line.costCodeKey, pence: line.pence, costCode: order.costCode }));
    } else {
      incomplete.push({ source: "certificates", reason: "contract-multi-code-certificate-attribution-unavailable", orderKey: order.orderKey, certificateId: certificate.id || null });
      continue;
    }
    for (const line of lines) {
      packagePence.set(line.costCodeKey, (packagePence.get(line.costCodeKey) || 0) + line.pence);
      hasPackage.add(line.costCodeKey);
      if (!labels.has(line.costCodeKey)) labels.set(line.costCodeKey, buildCostCodeLabel(line.costCodeKey, line.costCode));
    }
    if (certificate.id) certificateCodes.set(certificate.id, lines.map(({ costCodeKey, pence }) => ({ costCodeKey, amount: pence / 100 })));
  }
  for (const [costCodeKey, pence] of packagePence) addAmount(totals, costCodeKey, roundMoney(pence / 100) ?? 0);
}

function buildCertifiedByCostCode(developmentId, pos, certificates) {
  const totals = new Map();
  const labels = new Map();
  const hasPackage = new Set();
  const incomplete = [];
  // Per-certificate per-code certified amounts for contractual packages (evidence drill-down).
  const certificateCodes = new Map();

  const certsByOrder = new Map();
  for (const certificate of certificates || []) {
    const orderKey = certificate.orderKey;
    if (!orderKey) continue;
    const list = certsByOrder.get(orderKey) || [];
    list.push(certificate);
    certsByOrder.set(orderKey, list);
  }

  for (const order of buildSubcontractOrders(pos, developmentId)) {
    if (order.identityBasis === ATTRIBUTION_MODES.contract) {
      const codeKeys = contractOrderCodeKeys(order);
      const approved = (certsByOrder.get(order.orderKey) || []).filter((certificate) =>
        certificate.status && !["draft", "submitted"].includes(certificate.status) && isApprovedCommercialCertificate(certificate));
      // PO-001 Slice 5: each approved certificate of a contractual package is adopted per
      // code only from its frozen, verified gross and recovery schedules (combined position).
      // A multi-code package without such evidence is contained (the close is blocked); a
      // single-code package without it keeps its established single-code treatment.
      const frozen = approved.some((certificate) => certificate.valuationSnapshot?.costCodeAttribution);
      if (codeKeys.length > 1 || frozen) {
        for (const codeKey of codeKeys) hasPackage.add(codeKey);
        addContractCertificates({ order, approved, single: codeKeys.length <= 1, totals, labels, hasPackage, incomplete, certificateCodes, clientId: contractContextOf(pos)?.clientId || null });
        continue;
      }
    }
    const key = normaliseCostCodeKey(order.costCode);
    if (!key) continue;
    hasPackage.add(key);
    if (!labels.has(key)) {
      labels.set(key, buildCostCodeLabel(key, order.costCode));
    }

    const packageCerts = certsByOrder.get(order.orderKey) || [];
    const packageTotalsPence = new Map([[key, 0]]);
    for (const certificate of packageCerts) {
      if (!certificate.status || ["draft", "submitted"].includes(certificate.status)) {
        continue;
      }
      if (!isApprovedCommercialCertificate(certificate)) continue;
      const grossTotal = reconstructGrossWorks(certificate);
      if (grossTotal == null) {
        incomplete.push({
          source: "certificates",
          reason: "approved-certificate-gross-unresolved",
          certificateId: certificate.id || null,
          orderKey: order.orderKey,
          costCodeKey: key,
        });
        continue;
      }
      // PO-001 (B1): gross certification and signed recoveries are attributed as
      // separate schedules; the CVR certified position is their combination. Legacy
      // packages attribute both to the package code, reproducing the previous value.
      const { combined } = attributeCertificate({
        mode: ATTRIBUTION_MODES.legacy,
        packageCostCode: order.costCode,
        grossTotal,
        recoveryTotal: reconstructRecoverySigned(certificate),
      });
      for (const line of combined.lines) packageTotalsPence.set(line.costCodeKey, (packageTotalsPence.get(line.costCodeKey) || 0) + line.pence);
    }
    for (const [costCodeKey, pence] of packageTotalsPence) addAmount(totals, costCodeKey, roundMoney(pence / 100) ?? 0);
  }

  return { totals, labels, hasPackage, incomplete, certificateCodes };
}

function buildActualsByCostCode(transactions) {
  const totals = new Map();
  const labels = new Map();

  for (const txn of transactions || []) {
    const key = normaliseCostCodeKey(txn.costCodeKey || txn.costCode);
    if (!key) continue;
    addAmount(totals, key, Number(txn.netAmount) || 0);
    if (!labels.has(key)) {
      labels.set(key, buildCostCodeLabel(key, txn.costCodeKey || txn.costCode));
    }
  }

  return { totals, labels };
}

function buildExpectedLiabilityByCostCode(events) {
  const totals = new Map();
  const labels = new Map();
  const provenance = new Map();
  for (const event of events || []) {
    const costCode = event.costCode || event.costCodeKey;
    const key = normaliseCostCodeKey(costCode);
    if (!key) continue;
    if (!isEligibleContractValueEvent(event) || event.status !== "submitted") continue;
    const amount = effectiveExpectedLiability(event);
    if (!Number.isFinite(amount)) continue;
    addAmount(totals, key, amount);
    if (!labels.has(key)) labels.set(key, buildCostCodeLabel(key, costCode));
    const treatment = normalizeTreatment(event.expectedTreatment);
    const entries = provenance.get(key) || [];
    entries.push({
      ceId: event.id || null,
      ceReference: event.eventNumber || event.reference || event.id || null,
      eventNumber: event.eventNumber || null,
      costCode: String(costCode),
      factualValue: roundMoney(event.value) ?? 0,
      statusAtLock: event.status,
      expectedTreatment: treatment,
      overrideAmount: treatment === "override" ? roundMoney(event.expectedAmount) : null,
      effectiveExpectedAmount: roundMoney(amount) ?? 0,
      reason: treatment === "default" ? null : String(event.expectedReason || "").trim() || null,
    });
    provenance.set(key, entries);
  }
  return { totals, labels, provenance };
}

function collectCostCodeKeys(sources, inputs) {
  const keys = new Set();
  for (const source of sources) {
    for (const key of source.totals.keys()) keys.add(key);
    if (source.hasPackage) {
      for (const key of source.hasPackage) keys.add(key);
    }
  }
  for (const input of inputs || []) {
    const key = normaliseCostCodeKey(input.costCodeKey);
    if (key) keys.add(key);
  }
  return keys;
}

function moneyOrZero(value) {
  return roundMoney(value) ?? 0;
}

function snapshotRowFromEnriched(row) {
  return {
    costCodeKey: row.costCodeKey,
    costCodeLabel: row.costCodeLabel,
    description: row.description || "",
    commercialHead: row.commercialHead || "",
    commercialFamily: row.commercialFamily || "",
    trade: row.trade || "",
    active: row.active !== false,
    originalBudget: row.originalBudget,
    currentBudget: row.currentBudget,
    commercialAdjustment: moneyOrZero(row.commercialAdjustment),
    adjustmentReason: row.adjustmentReason || "",
    manualAccrual: moneyOrZero(row.manualAccrual),
    notes: row.notes || "",
    committed: moneyOrZero(row.committed),
    certified: moneyOrZero(row.certified),
    actualCost: moneyOrZero(row.actualCost),
    currentCost: moneyOrZero(row.currentCost),
    recognisedObligation: moneyOrZero(row.recognisedObligation),
    uncommittedForecast: moneyOrZero(row.uncommittedForecast),
    systemForecast: moneyOrZero(row.systemForecast),
    expectedLiability: moneyOrZero(row.expectedLiability),
    vaExposureUplift: moneyOrZero(row.vaExposureUplift),
    changeExposure: moneyOrZero(row.changeExposure),
    changeExposureEvidence: Array.isArray(row.changeExposureEvidence) ? row.changeExposureEvidence : [],
    variationExposureItems: Array.isArray(row.variationExposureItems) ? row.variationExposureItems : [],
    expectedLiabilityProvenance: Array.isArray(row.expectedLiabilityProvenance)
      ? row.expectedLiabilityProvenance
      : [],
    finalForecast: moneyOrZero(row.finalForecast),
    costToComplete: moneyOrZero(row.costToComplete),
    outstandingCertified: moneyOrZero(row.outstandingCertified),
    variance: moneyOrZero(row.variance),
    displayMetadata:
      row.displayMetadata && typeof row.displayMetadata === "object"
        ? row.displayMetadata
        : {},
  };
}

async function buildCvrCloseCandidate({
  clientId,
  developmentId,
  periodId,
  actor = null,
  dbClient = null,
  loadSources = loadCvrCloseSources,
  variationExposureDocument = null,
  developmentBudgetDocument = null,
  commercialHierarchyDocument = null,
  afterSourceRead = null,
} = {}) {
  const loaded = await loadSources({
    clientId,
    developmentId,
    periodId,
    dbClient,
    afterSourceRead,
  });
  const sources = loaded.sources || {};
  const sourceBlockers = collectSourceBlockers(sources);

  if (!loaded.ok || sourceBlockers.length) {
    return notReadyResult({
      clientId,
      developmentId,
      periodId,
      sources,
      blockers: sourceBlockers.length
        ? sourceBlockers
        : [{ source: "close-sources", reason: "incomplete" }],
    });
  }

  const period = sources.period.value;
  const inputs = sources.inputs.value || [];
  const pos = sources.purchaseOrders.value || [];
  const events = sources.commercialEvents.value || [];
  const variationOrders = sources.variationOrders?.value || [];
  const certificates = sources.certificates.value || [];
  const transactions = sources.ledger.value || [];

  const commitments = buildCommitmentsByCostCode(developmentId, pos, events, variationOrders);
  if (commitments.blockers.length) {
    return notReadyResult({ clientId, developmentId, periodId, sources, blockers: commitments.blockers });
  }
  const certified = buildCertifiedByCostCode(developmentId, pos, certificates);
  if (certified.incomplete.length) {
    return notReadyResult({
      clientId,
      developmentId,
      periodId,
      sources,
      blockers: certified.incomplete,
    });
  }

  const actuals = buildActualsByCostCode(transactions);
  const expectedLiabilities = buildExpectedLiabilityByCostCode(events);
  const changeExposure = buildChangeExposureByCostCode(
    events,
    variationExposureDocument?.items || [],
    developmentBudgetDocument?.absorbedChangeExposure || []
  );
  if (changeExposure.blockers.length) {
    return notReadyResult({ clientId, developmentId, periodId, sources, blockers: changeExposure.blockers });
  }
  const commercialEvidenceByCostCode = buildCommercialEvidenceByCostCode({
    developmentId,
    commitmentAuthority: commitments,
    changeExposure,
    certifiedAuthority: certified,
    actualAuthority: actuals,
    certificates,
    ledgerTransactions: transactions,
    inputs,
  });
  const hierarchyByCostCode = new Map((commercialHierarchyDocument?.costCodes || []).map((entry) => [normaliseCostCodeKey(entry.costCodeKey), entry]));
  const variationExposureByCostCode = new Map();
  const siteStartBudgetDocument = period.periodType === 'site_start'
    ? period.budgetSource?.document || null
    : null;
  const authoritativeBudgetDocument = developmentBudgetDocument || siteStartBudgetDocument;
  const authorityBudgetByCostCode = new Map((authoritativeBudgetDocument?.positions || []).map((p) => [normaliseCostCodeKey(p.costCode), p]));
  const usesDevelopmentBudget = Boolean(authoritativeBudgetDocument);
  for (const item of variationExposureDocument?.items || []) {
    const key = normaliseCostCodeKey(item.costCode);
    if (!key || item.vaExposureUplift == null) continue;
    const entry = variationExposureByCostCode.get(key) || { pence: 0, items: [] };
    entry.pence += Math.round(Number(item.vaExposureUplift) * 100);
    entry.items.push(item);
    variationExposureByCostCode.set(key, entry);
  }
  const manualByKey = new Map();
  for (const input of inputs) {
    const key = normaliseCostCodeKey(input.costCodeKey);
    if (!key) continue;
    if (!manualByKey.has(key)) {
      manualByKey.set(key, { ...input, costCodeKey: key });
    }
  }

  const allKeys = collectCostCodeKeys(
    [commitments, certified, actuals, expectedLiabilities],
    inputs
  );
  for (const key of variationExposureByCostCode.keys()) allKeys.add(key);
  for (const key of changeExposure.totals.keys()) allKeys.add(key);
  for (const key of authorityBudgetByCostCode.keys()) allKeys.add(key);
  const rows = [...allKeys].map((key) => {
    const manual = manualByKey.get(key);
    const authorityBudget = authorityBudgetByCostCode.get(key);
    const hasManualBudget =
      manual && (manual.originalBudget != null || manual.currentBudget != null);
    const hasInput = Boolean(manual);
    const hasPackage = certified.hasPackage.has(key);

    const label =
      manual?.costCodeLabel ||
      commitments.labels.get(key) ||
      certified.labels.get(key) ||
      actuals.labels.get(key) ||
      expectedLiabilities.labels.get(key) ||
      buildCostCodeLabel(
        key,
        authorityBudget?.description
          ? `${authorityBudget.costCode || key} — ${authorityBudget.description}`
          : authorityBudget?.costCode
      );

    const committed = commitments.totals.has(key)
      ? commitments.totals.get(key)
      : hasManualBudget || hasInput
        ? 0
        : 0;
    const certifiedValue = hasPackage
      ? certified.totals.get(key) ?? 0
      : hasManualBudget || hasInput
        ? 0
        : 0;
    const actualCost = actuals.totals.has(key) ? actuals.totals.get(key) : 0;
    const hierarchy = hierarchyByCostCode.get(key) || (commercialHierarchyDocument ? {
      costCodeId: null, costCodeKey: key, costCodeLabel: '', costCodeActive: false,
      resolutionState: 'missing_cost_code', head: null, family: null, reportingGroup: null,
      legacyEvidence: { commercialHead: null, commercialFamily: null, reportingGroup: null },
    } : null);
    const resolvedHierarchy = hierarchy && ['allocated', 'archived_assignment'].includes(hierarchy.resolutionState);

    return enrichCvrForecastRow({
      costCodeKey: manual?.costCodeKey || key,
      costCodeLabel: label,
      // PO closeout 7 Dec 2026: a code recognised only through a commitment (no budget line or manual
      // input) takes its description from the company cost-code master carried by the commercial
      // hierarchy document (live for a Draft; the submitted document at Lock; Locked snapshots unchanged).
      description: manual?.description || authorityBudget?.description || hierarchy?.costCodeLabel || "",
      commercialHead: hierarchy ? (resolvedHierarchy ? hierarchy.head?.name || '' : '') : manual?.commercialHead || "",
      commercialFamily: hierarchy ? (resolvedHierarchy ? hierarchy.family?.name || '' : '') : manual?.commercialFamily || "",
      trade: hierarchy ? (resolvedHierarchy ? hierarchy.reportingGroup?.name || '' : '') : manual?.trade || "",
      active: manual?.active !== false,
      originalBudget: usesDevelopmentBudget ? (authorityBudget?.originalPence || 0) / 100 : (manual?.originalBudget ?? null),
      currentBudget: usesDevelopmentBudget ? (authorityBudget?.currentPence || 0) / 100 : (manual?.currentBudget ?? null),
      commercialAdjustment: manual?.commercialAdjustment ?? 0,
      adjustmentReason: manual?.adjustmentReason || "",
      notes: manual?.notes || "",
      displayMetadata: {
        ...stripReservedCommercialEvidence(manual?.displayMetadata || {}),
        ...(hierarchy ? { commercialHierarchy: hierarchy } : {}),
        [COMMERCIAL_EVIDENCE_KEY]: commercialEvidenceByCostCode.get(key) || {
          version: 'cvr_commercial_evidence_v1', captured: true,
          commitment: { count: 0, total: 0, reconciliation: 'reconciled', items: [] },
          exposure: { count: 0, total: 0, reconciliation: 'reconciled', items: [] },
          certified: { count: 0, total: 0, reconciliation: 'reconciled', items: [] },
          actual: { count: 0, sourceCount: 0, omittedCount: 0, total: 0, reconciliation: 'reconciled', items: [] },
          qsJudgement: { count: 0, total: 0, items: [] },
        },
      },
      committed: roundMoney(committed) ?? 0,
      certified: roundMoney(certifiedValue) ?? 0,
      actualCost: roundMoney(actualCost) ?? 0,
      expectedLiability: roundMoney(expectedLiabilities.totals.get(key)) ?? 0,
      vaExposureUplift: (variationExposureByCostCode.get(key)?.pence || 0) / 100,
      changeExposure: roundMoney(changeExposure.totals.get(key)) ?? 0,
      changeExposureEvidence: changeExposure.evidence.get(key) || [],
      variationExposureItems: variationExposureByCostCode.get(key)?.items || [],
      expectedLiabilityProvenance: expectedLiabilities.provenance.get(key) || [],
      manualAccrual: manual?.manualAccrual ?? 0,
    });
  });

  rows.sort((a, b) =>
    String(a.costCodeLabel).localeCompare(String(b.costCodeLabel), undefined, {
      sensitivity: "base",
    })
  );

  const snapshotRows = rows.map(snapshotRowFromEnriched);
  const totals = buildCvrTotals(snapshotRows);
  const sourceReadiness = sourceReadinessDocument(sources);

  return {
    ready: true,
    complete: true,
    canLock: true,
    clientId,
    developmentId,
    periodId,
    blockers: [],
    sourceReadiness,
    snapshot: {
      clientId,
      developmentId,
      periodId,
      periodKey: period.periodKey,
      schemaVersion: CVR_SNAPSHOT_SCHEMA_VERSION,
      commentary: period.commentary || {},
      sourceReadiness,
      ...totals,
      rows: snapshotRows,
      createdAt: null,
      createdBy: actor || null,
    },
  };
}

module.exports = {
  buildCvrCloseCandidate,
  buildCommitmentsByCostCode,
  buildCertifiedByCostCode,
  buildActualsByCostCode,
  buildExpectedLiabilityByCostCode,
  buildSubcontractOrders,
  isRecoveryCommercialEvent,
  isApprovedContractValueEvent,
};
