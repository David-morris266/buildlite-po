const { isApprovedPo, getPoCommittedNet, getPoNumber } = require('./purchaseOrderAuthority');
const { buildCellId, normalizePlotKey, normalizeStageKey } = require('./paymentCertificateCellIdentity');

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;
const positive = (value) => Math.max(0, money(value));
const signedSum = (items, selector) => money((items || []).reduce((sum, item) => sum + money(selector(item)), 0));

function lockedMatrixGross(certificate) {
  return money(certificate?.valuationSnapshot?.totals?.matrixGrossThisCertificate ?? certificate?.matrixGross ?? 0);
}

// PO-001 Slice 2 (Product Owner decision, 1 December 2026): a governed ordered-work
// progress correction restores the ordered authority it previously consumed. It is a
// correction of existing contractual scope, not a credit, omission or variation.
//
// Restoration is corroborated, never claimed: Locked certificates are replayed in
// certificate-number order and a per-valuation-identity (plot/stage) balance of
// genuinely consumed, not-yet-restored ordered authority is built from their frozen
// cell values. A governed correction (stable identity, negative movement and value,
// recorded reason) restores at most that identity's balance at that point in history.
// A claimed previousValue is not evidence. Unattributed historic credits, recoveries,
// variation and Payment Authority credits, omissions and other signed adjustments keep
// the conservative rule: historic credits do not restore consumed ordered authority.
// Contradictory, conflicting or unreconciled evidence corroborates nothing.
// Prior certificates are supplied by the repository already scoped to tenant and package.
const pence = (value) => Math.round((Number(value) || 0) * 100);
const fromPence = (value) => money(value / 100);

function cellIdentity(cell) {
  const plot = normalizePlotKey(cell?.plotId || cell?.plotKey);
  const stage = normalizeStageKey(cell?.stageKey);
  return plot && stage ? buildCellId(plot, stage) : null;
}

// A governed correction is a negative percentage movement or (PO-001 Slice 4) a negative
// measured-quantity movement, with a stable identity, a credit value and a reason.
// Valhalla UAT (S0019): a reduced cumulative monetary assessment is a correction by its value.
function isGovernedCorrection(cell) {
  const assessed = cell?.calculationBasis === 'cumulative_assessment_v1';
  return (Number(cell?.thisCertificatePct) < 0 || Number(cell?.thisCertificateQuantity) < 0 || assessed) && pence(cell?.thisCertificateValue) < 0
    && Boolean(cellIdentity(cell)) && Boolean(String(cell?.correctionReason || '').trim());
}

const frozenCells = (certificate) => (Array.isArray(certificate?.valuationSnapshot?.cells) ? certificate.valuationSnapshot.cells : []);

// Cells are usable evidence only if identities are unique and they reconcile exactly
// (in pence) to the certificate's matrix gross.
function reconciledCells(cells, grossPence) {
  if (!Array.isArray(cells) || !cells.length) return null;
  const ids = cells.map(cellIdentity);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) return null;
  const total = cells.reduce((sum, cell) => sum + pence(cell?.thisCertificateValue), 0);
  return total === grossPence ? cells : null;
}

// Ordered-authority components of one certificate (Codex Slice 2 finding P1, aggregation
// corrected 2 December 2026). Consumption is never derived from net matrix gross, because
// that gross also carries credits which do not restore authority. Three components are
// kept distinct:
//   positivePence   - positive ordered-work consumption (sum of positive cell movements);
//   restoredPence   - governed corrections corroborated by the same identity's balance;
//   unsupportedPence - every other credit (residual, never releases authority).
// Net ordered-authority consumption is positivePence - restoredPence. When `balance` is
// supplied and the cells are usable evidence, positive movements add to it and
// corroborated restoration draws it down. Unusable (malformed, unreconciled, conflicting
// or unnumbered) evidence corroborates nothing and consumes the larger of its positive
// gross and its positive cell movements.
function orderedAuthorityComponents(cells, grossPence, balance = null) {
  const usable = balance ? reconciledCells(cells, grossPence) : null;
  if (!usable) {
    const cellPositive = (Array.isArray(cells) ? cells : []).reduce((sum, cell) => sum + Math.max(0, pence(cell?.thisCertificateValue)), 0);
    const positivePence = Math.max(0, grossPence, cellPositive);
    return { positivePence, restoredPence: 0, unsupportedPence: positivePence - grossPence };
  }
  let positivePence = 0; let restoredPence = 0; let creditPence = 0;
  for (const cell of usable) {
    const id = cellIdentity(cell); const value = pence(cell.thisCertificateValue);
    if (value > 0) {
      positivePence += value;
      balance.set(id, (balance.get(id) || 0) + value);
    } else if (value < 0) {
      creditPence -= value;
      if (isGovernedCorrection(cell)) {
        const restorable = Math.min(-value, balance.get(id) || 0);
        balance.set(id, (balance.get(id) || 0) - restorable);
        restoredPence += restorable;
      }
    }
  }
  return { positivePence, restoredPence, unsupportedPence: creditPence - restoredPence };
}

const evidenceFingerprint = (certificate) => JSON.stringify([String(certificate?.status || ''), pence(lockedMatrixGross(certificate)),
  frozenCells(certificate).map((cell) => [cellIdentity(cell), pence(cell?.thisCertificateValue), Number(cell?.thisCertificatePct), String(cell?.correctionReason || ''),
    ...(cell?.thisCertificateQuantity != null ? [Number(cell.thisCertificateQuantity)] : []),
    ...(cell?.cumulativeAssessmentPence != null ? [Number(cell.cumulativeAssessmentPence)] : [])])]);

const conservativeConsumption = (certificate) => orderedAuthorityComponents(frozenCells(certificate), pence(lockedMatrixGross(certificate))).positivePence;

// Groups prior Locked evidence by certificate number. Identical duplicates count once;
// conflicting duplicates become one entry with the most conservative (largest)
// consumption and no corroborating evidence. Unnumbered evidence cannot be ordered and
// corroborates nothing.
function orderedPriorEvidence(certificates) {
  const groups = new Map(); const unnumbered = [];
  for (const certificate of certificates || []) {
    const number = Number(certificate?.certificateNumber);
    if (!Number.isInteger(number)) { unnumbered.push({ certificate, conflicting: true }); continue; }
    groups.set(number, [...(groups.get(number) || []), certificate]);
  }
  const entries = [...groups.entries()].sort(([a], [b]) => a - b).map(([, list]) => {
    if (new Set(list.map(evidenceFingerprint)).size === 1) return { certificate: list[0], conflicting: false };
    const largest = list.reduce((max, item) => (conservativeConsumption(item) > conservativeConsumption(max) ? item : max), list[0]);
    return { certificate: largest, conflicting: true };
  });
  return [...entries, ...unnumbered];
}

// Replays prior Locked evidence chronologically: net ordered consumption (positive
// consumption less corroborated restoration), total corroborated restoration and the
// remaining per-identity balances. Unsupported credits never reduce consumption.
function corroboratedOrderedHistory(priorLockedCertificates) {
  const balance = new Map();
  let consumedPence = 0; let restoredPence = 0;
  for (const { certificate, conflicting } of orderedPriorEvidence(priorLockedCertificates)) {
    const trusted = !conflicting && certificate?.status === 'locked';
    const parts = orderedAuthorityComponents(frozenCells(certificate), pence(lockedMatrixGross(certificate)), trusted ? balance : null);
    restoredPence += parts.restoredPence;
    consumedPence += parts.positivePence - parts.restoredPence;
  }
  return { consumedPence, restoredPence, balance };
}

function buildPaymentCertificateSourceAuthority({
  certificateId,
  matrixGross = 0,
  matrixCells = [],
  approvedPos = [],
  priorLockedCertificates = [],
  commercialLines = [],
  paymentDiscoveredItems = [],
  variationAssessments = [],
  variationAuthorityClassifications = new Map(),
  validatedCommercialLines = null,
  capturedAt = null,
  capturedBy = null,
} = {}) {
  const poFacts = (approvedPos || []).filter(isApprovedPo).map((po) => ({
    poNumber: getPoNumber(po),
    approvedNet: money(getPoCommittedNet(po)),
    status: po?.approval?.status || po?.status || 'approved',
    approvedAt: po?.approval?.decidedAt || po?.approvedAt || null,
    version: po?._rowVersion ?? po?.version ?? null,
  }));
  const approvedPoAuthority = signedSum(poFacts, (po) => po.approvedNet);
  // Each Locked certificate number is counted once (replay cannot restore authority twice).
  const history = corroboratedOrderedHistory(priorLockedCertificates);
  const priorOrderedPositive = positive(fromPence(history.consumedPence));
  const priorProgressCorrectionsRestored = fromPence(history.restoredPence);
  // The current certificate is classified on the same components as historical replay:
  // its positive ordered-work consumption, less only its governed corrections that are
  // corroborated by the replayed balances. Its signed gross (the financial position) is
  // unchanged; residual unsupported credits are signed unapproved credits and never
  // release ordered authority for positive progress elsewhere.
  const current = orderedAuthorityComponents(matrixCells, pence(matrixGross), new Map(history.balance));
  const currentProgressCorrectionGross = fromPence(-current.restoredPence);
  const currentUnsupportedCredits = fromPence(-current.unsupportedPence);
  const remainingPoAuthority = positive(approvedPoAuthority - priorOrderedPositive);
  const orderedPositive = fromPence(current.positivePence);
  const orderedExcess = positive(fromPence(current.positivePence - current.restoredPence) - remainingPoAuthority);

  const validIds = validatedCommercialLines instanceof Set ? validatedCommercialLines : null;
  const ceLines = [];
  const voLines = [];
  const invalidLines = [];
  for (const line of commercialLines || []) {
    if (line.lineType === 'recoveryDeduction') continue;
    const fact = {
      lineId: line.id || null,
      sourceType: line.sourceType || 'commercialEvent',
      commercialEventId: line.commercialEventId || null,
      variationOrderId: line.variationOrderId || null,
      variationOrderLineId: line.variationOrderLineId || null,
      reference: line.sourceReference || line.eventNumber || null,
      amount: money(line.amountThisCertificate),
      authorityStatus: line.authorityStatus || null,
      authorityVersion: line.authorityVersion ?? null,
      sourceValue: money(line.sourceValue),
      sourcePreviouslyCertified: money(line.sourcePreviouslyCertified),
      sourceRemainingAtAdd: money(line.sourceRemainingAtAdd),
    };
    if (validIds && !validIds.has(line.id)) invalidLines.push(fact);
    else if (fact.sourceType === 'variationOrder') voLines.push(fact);
    else ceLines.push(fact);
  }
  const discoveredFacts = (paymentDiscoveredItems || []).map((item) => ({
    id: item.id,
    description: item.description,
    costCode: item.costCode || item.cost_code,
    signedAmount: money(item.signedAmount ?? item.signed_amount),
    basis: item.basis,
    status: item.status,
    createdAt: item.createdAt || item.created_at,
    createdBy: item.createdBy || {
      userId: item.created_by_user_id,
      membershipId: item.created_by_membership_id,
      providerUserId: item.created_by_provider_user_id,
      displayName: item.created_by_display_name,
    },
  }));
  const authorityFor = item => variationAuthorityClassifications instanceof Map
    ? variationAuthorityClassifications.get(item.id)
    : variationAuthorityClassifications?.[item.id];
  const variationAssessmentFacts=(variationAssessments||[]).map(item=>{const classification=authorityFor(item)||{};return {id:item.id,variationAccountItemId:item.variationAccountItemId,variationReference:item.variationReference||null,description:item.description||null,applicationVariationLineId:item.applicationVariationLineId||null,signedAmount:money(item.currentAssessment),previousCertified:money(item.previousCertified),cumulativeCertified:money(item.cumulativeCertified),basis:item.basis,decision:item.decision||'assessed',createdBy:item.createdBy,priorAuthority:money(classification.priorAuthority||0),unapprovedAmount:money(classification.unapprovedAmount??item.currentAssessment),authorityClassification:classification.calculationVersion?classification:null};});
  const recoverySigned = signedSum(commercialLines.filter((line) => line.lineType === 'recoveryDeduction'), (line) => line.amountThisCertificate);
  const discoveredPositive = money(discoveredFacts.reduce((sum, item) => sum + positive(item.signedAmount), 0));
  const variationPositive=money(variationAssessmentFacts.reduce((sum,item)=>sum+positive(item.unapprovedAmount),0));
  const variationCredits=money(variationAssessmentFacts.reduce((sum,item)=>sum+Math.min(0,item.unapprovedAmount),0));
  const discoveredCredits = money(discoveredFacts.reduce((sum, item) => sum + Math.min(0, item.signedAmount), 0));
  const invalidPositive = money(invalidLines.reduce((sum, line) => sum + positive(line.amount), 0));
  const invalidCredits = money(invalidLines.reduce((sum, line) => sum + Math.min(0, line.amount), 0));
  const exceptions = [];
  if (orderedExcess > 0) exceptions.push({ code: 'ordered_authority_exceeded', amount: orderedExcess });
  if (discoveredPositive > 0) exceptions.push({ code: 'legacy_payment_discovered_unapproved', amount: discoveredPositive });
  if (variationPositive > 0) exceptions.push({ code: 'variation_assessment_unapproved', amount: variationPositive });
  if (invalidPositive > 0) exceptions.push({ code: 'commercial_authority_invalid', amount: invalidPositive });

  const approvedCeGross=signedSum(ceLines,(line)=>line.amount);
  const issuedVoGross=signedSum(voLines,(line)=>line.amount);
  const paymentDiscoveredGross=signedSum(discoveredFacts,(item)=>item.signedAmount);
  const variationAssessmentGross=signedSum(variationAssessmentFacts,item=>item.signedAmount);
  const unapprovedCertifiedGross=money(Math.max(0,discoveredPositive+variationPositive+orderedExcess+invalidPositive));
  return {
    schemaVersion: 1,
    state: 'captured',
    certificateId: certificateId || null,
    capturedAt,
    capturedBy,
    orderedWorkGross: money(matrixGross),
    approvedPoAuthority,
    priorOrderedWorkCertifiedPositive: priorOrderedPositive,
    priorOrderedProgressCorrectionsRestored: priorProgressCorrectionsRestored,
    orderedWorkPositiveGross: orderedPositive,
    orderedProgressCorrectionGross: currentProgressCorrectionGross,
    orderedWorkUnsupportedCreditGross: currentUnsupportedCredits,
    remainingApprovedPoAuthorityBeforeCertificate: remainingPoAuthority,
    orderedWorkBackedGross: money(orderedPositive - orderedExcess),
    orderedWorkExcessGross: orderedExcess,
    approvedCeGross,
    issuedVoGross,
    paymentDiscoveredGross,
    variationAssessmentGross,
    paymentDiscoveredPositiveGross: discoveredPositive,
    signedUnapprovedCredits: money(discoveredCredits + variationCredits + invalidCredits + currentUnsupportedCredits),
    invalidCommercialInclusionGross: signedSum(invalidLines, (line) => line.amount),
    unapprovedCertifiedGross,
    recoverySigned,
    ordered_work_gross: money(matrixGross),
    approved_po_authority: approvedPoAuthority,
    approved_ce_gross: approvedCeGross,
    issued_vo_gross: issuedVoGross,
    payment_discovered_gross: paymentDiscoveredGross,
    unapproved_certified_gross: unapprovedCertifiedGross,
    recovery_signed: recoverySigned,
    exceptions,
    evidence: { approvedPos: poFacts, approvedCeLines: ceLines, issuedVoLines: voLines, invalidCommercialLines: invalidLines, paymentDiscoveredItems: discoveredFacts, variationAssessments:variationAssessmentFacts },
  };
}

function legacySourceAuthority() {
  return { schemaVersion: null, state: 'not_captured', message: 'Source authority was not captured when this historic certificate was locked.' };
}

module.exports = {
  buildPaymentCertificateSourceAuthority,
  legacySourceAuthority,
  // PO-001 Slice 4 (P1-2): the same corroboration rules validate prior monetary evidence.
  cellIdentity,
  evidenceFingerprint,
  lockedMatrixGross,
  reconciledCells,
};
