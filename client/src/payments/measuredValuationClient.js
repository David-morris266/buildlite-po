/**
 * PO-001 Slice 4 — client view of mixed valuation (measured non-plot items) in the
 * existing Order Matrix. Mirrors server/services/measuredValuation.js identities and the
 * cumulative_entitlement_v1 rounding and prior-evidence rules; the server remains authoritative.
 *
 *   percent item   plotKey "item:<id>"  stageKey "whole"
 *   quantity item  plotKey "item:<id>"  stageKey "whole"
 *   item stage     plotKey "item:<id>"  stageKey <stable item-stage id>
 */

import {
  applyCumulativeEntitlement,
  calculateAssessmentCellValues,
  calculateCertificateCellValues,
  CALCULATION_BASES,
  roundMoney,
  roundPct,
  validateAssessmentPence,
  validateThisCertificatePct,
} from './paymentCertificateCalculations';
import { buildStableCellId, normalizePlotKey, normalizeStageKey } from './paymentCertificateCellIdentity';
import { EVIDENCE, evidenceMessage, priorCertifiedEvidence, valuationBasisDisclosure } from './priorValuationEvidence';
import { normaliseCostCodeKey } from '../cvr/cvrCalculations';

export const MIXED_VALUATION_MODEL = 2;
export const ITEM_PLOT_PREFIX = 'item:';
export const WHOLE_ITEM_STAGE = 'whole';
export const ITEM_BASIS_LABELS = {
  percent: '% complete',
  quantity: 'Measured quantity × rate',
  stages: 'Agreed work stages',
};

/**
 * Cell visual state (PO-001 Slice 4 usability A/D). For quantity cells pass the quantity
 * movement and previous quantity; "complete" requires a previous position of 100%.
 */
export function cellVisualState({ cumulativePct, thisCertificatePct, previousCumulativePct, hasError, selected, complete = null }) {
  if (hasError) return 'error';
  if (selected) return 'selected';
  const movement = Number(thisCertificatePct) || 0;
  if (movement < 0) return 'correction';
  if (movement > 0) return 'current';
  const previous = previousCumulativePct ?? (Number(cumulativePct) || 0) - movement;
  if (complete ?? previous >= 100) return previous > 0 ? 'complete' : 'idle';
  if (previous > 0) return 'previous';
  return 'idle';
}

export function isMixedMatrix(matrix) {
  return Number(matrix?.valuationModel) === MIXED_VALUATION_MODEL;
}

export function roundQuantity(value) {
  return Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
}

export function newStableId(prefix) {
  const random = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

/**
 * Carry the mixed extension across an Excel re-import of the plot grid: stage ids and
 * stage cost codes follow the stage label (new stages get new ids) and measured items
 * are unchanged. Returns {} for a legacy matrix, so legacy re-import is untouched.
 */
export function carryMixedExtension(existing, stages) {
  if (!isMixedMatrix(existing)) return {};
  const byLabel = new Map((existing.stages || []).map((label, index) => [
    String(label).trim().toLowerCase(),
    { id: existing.stageIds?.[index], code: existing.stageCostCodes?.[index] || '' },
  ]));
  const used = new Set();
  const stageIds = [];
  const stageCostCodes = [];
  for (const label of stages || []) {
    const known = byLabel.get(String(label).trim().toLowerCase());
    const id = known?.id && !used.has(known.id) ? known.id : newStableId('st');
    used.add(id);
    stageIds.push(id);
    stageCostCodes.push(known?.code || '');
  }
  return { valuationModel: MIXED_VALUATION_MODEL, stageIds, stageCostCodes, items: existing.items || [] };
}

/**
 * S0019 UAT (7 Dec 2026): a workbook's cost-code reference row attributes each plot stage on a
 * contractual package. A first import starts the mixed extension with those codes; a re-import
 * fills only stages with no code yet, so a deliberate QS allocation is never overwritten. An
 * existing legacy matrix keeps its identities (the QS can still choose codes in Non-plot works).
 */
export function importMixedExtension(existing, payload, { contractual = false } = {}) {
  const stages = payload?.stages || [];
  const carried = carryMixedExtension(existing, stages);
  const imported = Array.isArray(payload?.stageCostCodes) && payload.stageCostCodes.length === stages.length
    ? payload.stageCostCodes.map((code) => normaliseCostCodeKey(code))
    : null;
  if (!contractual || !imported || !imported.some(Boolean)) return carried;
  if (!isMixedMatrix(carried)) {
    if (existing) return carried;
    return { valuationModel: MIXED_VALUATION_MODEL, stageIds: stages.map(() => newStableId('st')), stageCostCodes: imported, items: [] };
  }
  return { ...carried, stageCostCodes: carried.stageCostCodes.map((code, index) => code || imported[index] || '') };
}

const codeKey = (value) => normaliseCostCodeKey(value);

/**
 * Approved order scope not yet valued anywhere in the matrix: order cost codes with no plot
 * stage and no non-plot item allocated to them. A code that is partly covered is left to the
 * per-code reconciliation (its variance still blocks certification until resolved or accepted).
 */
export function remainingOrderScope({ codes = [], plots = [], stageCostCodes = [], items = [] }) {
  const orderCodes = codes.filter((code) => Number(code.orderValue) > 0);
  if (!orderCodes.length) return [];
  const single = orderCodes.length === 1 ? orderCodes[0].costCodeKey : null;
  const covered = new Set();
  const cover = (value) => {
    const key = codeKey(value) || single;
    if (key) covered.add(key);
  };
  (stageCostCodes.length ? stageCostCodes : plots[0]?.values || []).forEach((code, index) => {
    if (plots.some((plot) => Number(plot.values?.[index]) !== 0)) cover(stageCostCodes[index]);
  });
  for (const item of items) {
    if (item.basis === 'stages') {
      const stageCodes = (item.stages || []).map((stage) => stage.costCode || item.costCode);
      (stageCodes.length ? stageCodes : [item.costCode]).forEach(cover);
    } else {
      cover(item.costCode);
    }
  }
  return orderCodes
    .filter((code) => !covered.has(code.costCodeKey))
    .map((code) => ({
      costCodeKey: code.costCodeKey,
      costCodeSnapshot: code.costCodeSnapshot || code.costCodeKey,
      description: code.description || code.costCodeSnapshot || code.costCodeKey,
      orderValue: Number(code.orderValue),
    }));
}

/** A non-plot item adopting one remaining order code at its approved value (no re-keying). */
export function itemFromOrderScope(scope, basis = 'percent') {
  const id = newStableId('item');
  const label = String(scope.description || scope.costCodeSnapshot).slice(0, 120);
  const value = roundMoney(scope.orderValue);
  if (basis === 'quantity') return { id, label, basis, costCode: scope.costCodeKey, unit: 'item', quantity: 1, rate: value };
  if (basis === 'stages') {
    return { id, label, basis, costCode: scope.costCodeKey, stages: [{ id: newStableId('is'), label, value, costCode: '' }] };
  }
  return { id, label, basis: 'percent', costCode: scope.costCodeKey, value };
}

/** Matrix value per item (quantity items derive value from the agreed rate). */
export function itemContractValue(item) {
  if (item?.basis === 'quantity') return roundMoney(roundQuantity(Number(item.quantity) || 0) * (Number(item.rate) || 0));
  if (item?.basis === 'stages') return roundMoney((item.stages || []).reduce((sum, stage) => sum + (Number(stage.value) || 0), 0));
  return roundMoney(Number(item?.value) || 0);
}

/** Valuation cells for the measured items of a mixed matrix (identity + contract terms). */
export function itemCellsForMatrix(matrix) {
  if (!isMixedMatrix(matrix)) return [];
  const cells = [];
  for (const item of Array.isArray(matrix.items) ? matrix.items : []) {
    const itemId = String(item?.id || '').trim();
    if (!itemId) continue;
    const plotKey = `${ITEM_PLOT_PREFIX}${itemId}`;
    const common = { plotKey, plotId: plotKey, itemId, itemLabel: String(item.label || itemId), rowKind: 'item', declaredCostCode: item.costCode || '' };
    if (item.basis === 'stages') {
      for (const stage of item.stages || []) {
        const stageKey = String(stage?.id || '').trim();
        cells.push({
          ...common,
          cellId: buildStableCellId(plotKey, stageKey),
          stageKey,
          stageLabel: String(stage?.label || stageKey),
          basis: 'item_stage',
          contractValue: Number(stage?.value) || 0,
          declaredCostCode: stage?.costCode || item.costCode || '',
        });
      }
      continue;
    }
    const quantity = item.basis === 'quantity';
    cells.push({
      ...common,
      cellId: buildStableCellId(plotKey, WHOLE_ITEM_STAGE),
      stageKey: WHOLE_ITEM_STAGE,
      stageLabel: quantity ? `Measured (${item.unit})` : '% complete',
      basis: quantity ? 'quantity' : 'percent',
      contractValue: Number(item.value) || 0,
      ...(quantity ? { unit: item.unit, rate: Number(item.rate) || 0, contractQuantity: roundQuantity(item.quantity) } : {}),
    });
  }
  return cells;
}

function findSnapshotCell(snapshot, plotKey, stageKey) {
  const cells = Array.isArray(snapshot?.cells) ? snapshot.cells : [];
  return cells.find((cell) => normalizePlotKey(cell.plotId || cell.plotKey) === plotKey && normalizeStageKey(cell.stageKey) === stageKey) || null;
}

function progressEntry(progress, plotKey, stageKey) {
  if (!progress || typeof progress !== 'object') return null;
  const direct = progress[buildStableCellId(plotKey, stageKey)];
  if (direct && typeof direct === 'object') return direct;
  return Object.values(progress).find((entry) => entry && typeof entry === 'object'
    && normalizePlotKey(entry.plotId || entry.plotKey) === plotKey
    && normalizeStageKey(entry.stageKey || entry.stageId) === stageKey) || null;
}

export function progressQuantity(progress, plotKey, stageKey) {
  const value = Number(progressEntry(progress, plotKey, stageKey)?.thisCertificateQuantity);
  return Number.isFinite(value) ? roundQuantity(value) : 0;
}

function progressPct(progress, plotKey, stageKey) {
  const value = Number(progressEntry(progress, plotKey, stageKey)?.thisCertificatePct);
  return Number.isFinite(value) ? value : 0;
}

/** Signed previous position from prior approved certificates (frozen snapshots first). */
export function previousItemPosition(priorCertificates, cell) {
  let pct = 0;
  let quantity = 0;
  let lastCertificateNumber = null;
  for (const prior of priorCertificates || []) {
    const frozen = findSnapshotCell(prior.valuationSnapshot, cell.plotKey, cell.stageKey);
    if (cell.basis === 'quantity') {
      const move = frozen ? Number(frozen.thisCertificateQuantity) || 0 : progressQuantity(prior.progress, cell.plotKey, cell.stageKey);
      if (move) { quantity = roundQuantity(Math.max(0, quantity + move)); lastCertificateNumber = prior.certificateNumber; }
    } else {
      const move = frozen ? Number(frozen.thisCertificatePct) || 0 : progressPct(prior.progress, cell.plotKey, cell.stageKey);
      if (!move && frozen && Math.round(Number(frozen.thisCertificateValue || 0) * 100)) lastCertificateNumber = prior.certificateNumber;
      if (move) { pct = roundPct(Math.min(100, Math.max(0, pct + move))); lastCertificateNumber = prior.certificateNumber; }
    }
  }
  return { previousCumulativePct: pct, previousQuantity: quantity, previousCertificateNumber: lastCertificateNumber };
}

/**
 * Actual monetary value previously certified for one stable identity, from frozen snapshot
 * cells (mirror of the server). null when frozen history cannot prove it: a prior movement
 * without a frozen value, or a prior value certified at a different contract value or rate.
 */
/**
 * PO-001 Slice 4: the actual value previously certified for one identity, from corroborated
 * frozen evidence (priorValuationEvidence.js). Null when the evidence is not trusted: the
 * caller blocks movement and never substitutes a previous entitlement.
 */
export function previousCertifiedValue(priorCertificates, plotKey, stageKey, { contractValue, rate = null }) {
  const evidence = priorCertifiedEvidence(priorCertificates, plotKey, stageKey, rate != null ? { quantity: true, rate } : { contractValue });
  return evidence.status === EVIDENCE.trusted ? evidence.previousCertifiedValue : null;
}

/**
 * Evidence-aware movement for one cell model (server parity): trusted actual prior value,
 * disclosure of a revised valuation basis, and an explanation that blocks movement when
 * the locked history cannot be corroborated.
 */
export function applyPriorEvidence(raw, { priorCertificates, plotKey, stageKey, quantity = false, contractValue = 0, rate = null, moved }) {
  const evidence = priorCertifiedEvidence(priorCertificates, plotKey, stageKey, quantity ? { quantity: true, rate } : { contractValue });
  const trusted = evidence.status === EVIDENCE.trusted;
  const values = applyCumulativeEntitlement(raw, { moved, previousCertifiedValue: moved && trusted ? evidence.previousCertifiedValue : null });
  const valuationBasisChange = valuationBasisDisclosure(evidence, values, { quantity, moved, currentBasisValue: quantity ? Number(rate) || 0 : roundMoney(contractValue) });
  return {
    values,
    previousCertifiedValue: trusted ? evidence.previousCertifiedValue : null,
    valuationBasisChange,
    priorEvidenceIssue: trusted ? null : { status: evidence.status, certificateNumber: evidence.certificateNumber, reason: evidence.reason },
    evidenceErrors: moved && !trusted ? [evidenceMessage(evidence)] : [],
  };
}

/** Movement value under the frozen rounding rule, for previews of an unsaved entry. */
export function entitlementMovementValue(cell, values, moved) {
  return applyCumulativeEntitlement(values, { moved, previousCertifiedValue: cell.previousCertifiedValue ?? null }).thisCertificateValue;
}

export function calculateQuantityValues({ previousQuantity, thisCertificateQuantity, rate, contractValue }) {
  const previous = roundQuantity(previousQuantity || 0);
  const movement = roundQuantity(thisCertificateQuantity || 0);
  const cumulative = roundQuantity(previous + movement);
  const agreedRate = Number(rate) || 0;
  const certifiedToDateValue = roundMoney(cumulative * agreedRate);
  return {
    previousQuantity: previous,
    thisCertificateQuantity: movement,
    cumulativeQuantity: cumulative,
    previousValue: roundMoney(previous * agreedRate),
    thisCertificateValue: roundMoney(movement * agreedRate),
    certifiedToDateValue,
    remainingValue: roundMoney(Math.max(0, roundMoney(contractValue) - certifiedToDateValue)),
  };
}

export function validateQuantityToDate(previousQuantity, cumulativeQuantity, contractQuantity, unit = '') {
  const errors = [];
  const cumulative = Number(cumulativeQuantity);
  if (!Number.isFinite(cumulative)) errors.push('Enter a measured quantity.');
  else if (cumulative < -0.0005) errors.push('Measured quantity cannot be below zero.');
  else if (cumulative > Number(contractQuantity) + 0.0005) {
    errors.push(`Cannot exceed the contract quantity of ${roundQuantity(contractQuantity)} ${unit}. Instruct additional measured work through the Variation Account.`.replace(/ +\./, '.'));
  }
  const movement = roundQuantity((Number.isFinite(cumulative) ? cumulative : 0) - Number(previousQuantity || 0));
  return { valid: !errors.length, errors, movement, cumulative: roundQuantity(cumulative), isCorrection: movement < 0 };
}

/** Certificate model for one measured-item cell (same shape as plot cells, plus item fields). */
export function buildItemCellModel({ certificate, priorCertificates, cell }) {
  const previous = previousItemPosition(priorCertificates, cell);
  const entry = progressEntry(certificate?.progress, cell.plotKey, cell.stageKey);
  const correctionReason = String(entry?.correctionReason || '').trim();
  const base = {
    ...cell,
    cellKey: cell.cellId,
    plotIndex: null,
    stageIndex: null,
    plotLabel: cell.itemLabel,
    previousCertificateNumber: previous.previousCertificateNumber,
    editable: certificate?.status === 'draft',
    selected: false,
  };
  if (cell.basis === 'quantity') {
    const raw = calculateQuantityValues({
      previousQuantity: previous.previousQuantity,
      thisCertificateQuantity: progressQuantity(certificate?.progress, cell.plotKey, cell.stageKey),
      rate: cell.rate,
      contractValue: cell.contractValue,
    });
    const prior = applyPriorEvidence(raw, { priorCertificates, plotKey: cell.plotKey, stageKey: cell.stageKey, quantity: true, rate: Number(cell.rate) || 0, moved: raw.thisCertificateQuantity !== 0 });
    const values = prior.values;
    const check = validateQuantityToDate(values.previousQuantity, values.cumulativeQuantity, cell.contractQuantity, cell.unit);
    const errors = [...check.errors, ...prior.evidenceErrors];
    return { ...base, ...values, previousCertifiedValue: prior.previousCertifiedValue, valuationBasisChange: prior.valuationBasisChange, priorEvidenceIssue: prior.priorEvidenceIssue, contractValue: roundMoney(cell.contractValue), correctionReason: values.thisCertificateQuantity < 0 ? correctionReason : '', errors, valid: !errors.length };
  }
  if (cell.basis === 'percent') {
    const assessed = assessedItemCell({ cell, entry, previous, priorCertificates, correctionReason });
    if (assessed) return { ...base, ...assessed };
  }
  const thisCertificatePct = progressPct(certificate?.progress, cell.plotKey, cell.stageKey);
  const raw = calculateCertificateCellValues({ previousCumulativePct: previous.previousCumulativePct, thisCertificatePct, contractValue: cell.contractValue });
  const prior = applyPriorEvidence(raw, { priorCertificates, plotKey: cell.plotKey, stageKey: cell.stageKey, contractValue: roundMoney(cell.contractValue), moved: raw.thisCertificatePct !== 0 });
  const values = prior.values;
  return { ...base, ...values, previousCertifiedValue: prior.previousCertifiedValue, valuationBasisChange: prior.valuationBasisChange, priorEvidenceIssue: prior.priorEvidenceIssue, contractValue: roundMoney(cell.contractValue), correctionReason: values.thisCertificatePct < 0 ? correctionReason : '', errors: prior.evidenceErrors, valid: !prior.evidenceErrors.length };
}

/**
 * Valhalla UAT (S0019) — server mirror. A percentage-valued item with a cumulative monetary
 * assessment (or whose locked history is assessed) is valued from exact integer pence: the
 * movement is the assessment less the actual previous certification. Null otherwise, so
 * unassessed items keep the percentage calculation unchanged.
 */
function assessedItemCell({ cell, entry, previous, priorCertificates, correctionReason }) {
  const contractValue = roundMoney(cell.contractValue);
  const evidence = priorCertifiedEvidence(priorCertificates, cell.plotKey, cell.stageKey, { contractValue });
  const trusted = evidence.status === EVIDENCE.trusted;
  const entered = entry?.cumulativeAssessmentPence != null && entry.cumulativeAssessmentPence !== '' ? Number(entry.cumulativeAssessmentPence) : null;
  if (entered == null && !(trusted && evidence.lastCalculationBasis === CALCULATION_BASES.cumulativeAssessment)) return null;
  const previousCumulativePct = previous.previousCumulativePct;
  const previousValuePence = trusted && evidence.lastCumulativePence != null
    ? evidence.lastCumulativePence
    : Math.round(calculateCertificateCellValues({ previousCumulativePct, thisCertificatePct: 0, contractValue }).previousValue * 100);
  const actualPreviousPence = trusted ? Math.round(evidence.previousCertifiedValue * 100) : previousValuePence;
  const errors = [];
  let assessment = entered;
  if (assessment == null) {
    const pctCheck = validateThisCertificatePct(previousCumulativePct, Number(entry?.thisCertificatePct) || 0);
    errors.push(...pctCheck.errors);
    assessment = pctCheck.pct === 0 ? actualPreviousPence : Math.round((Math.round(contractValue * 100) * roundMoney(previousCumulativePct + pctCheck.pct)) / 100);
  }
  errors.push(...validateAssessmentPence(assessment, contractValue));
  const values = calculateAssessmentCellValues({
    cumulativeAssessmentPence: Number.isSafeInteger(assessment) ? assessment : actualPreviousPence,
    previousCumulativePct, previousValuePence, previousCertifiedPence: actualPreviousPence, contractValue,
  });
  const movementPence = Math.round(values.thisCertificateValue * 100);
  if (movementPence && !trusted) errors.push(evidenceMessage(evidence));
  return {
    ...values,
    contractValue,
    previousCertifiedValue: trusted ? evidence.previousCertifiedValue : null,
    valuationBasisChange: null,
    priorEvidenceIssue: trusted ? null : { status: evidence.status, certificateNumber: evidence.certificateNumber, reason: evidence.reason },
    correctionReason: movementPence < 0 ? correctionReason : '',
    errors,
    valid: !errors.length,
  };
}

/** Group item cells into display rows (one per item; item stages as sub-cells). */
export function groupItemRows(itemCells) {
  const rows = new Map();
  for (const cell of itemCells) {
    const row = rows.get(cell.itemId) || { itemId: cell.itemId, label: cell.plotLabel || cell.itemLabel, basis: cell.basis === 'item_stage' ? 'stages' : cell.basis, cells: [] };
    row.cells.push(cell);
    rows.set(cell.itemId, row);
  }
  return [...rows.values()];
}

/** Progress patch entry for one item cell, keyed by its stable identity. */
export function itemProgressPatch(cell, { pct = null, quantity = null, assessmentPence = null, correctionReason = '' }) {
  if (assessmentPence != null) {
    // Valhalla UAT (S0019): the QS's cumulative assessment, exact pence; the reason is kept
    // when it reduces the actual previous certification (the server decides that).
    const value = { plotId: cell.plotKey, stageKey: cell.stageKey, cumulativeAssessmentPence: assessmentPence };
    return { [cell.cellId]: correctionReason ? { ...value, correctionReason } : value };
  }
  const value = quantity != null
    ? { plotId: cell.plotKey, stageKey: cell.stageKey, thisCertificateQuantity: quantity }
    : { plotId: cell.plotKey, stageKey: cell.stageKey, thisCertificatePct: pct };
  const negative = (quantity ?? pct) < 0;
  return { [cell.cellId]: negative && correctionReason ? { ...value, correctionReason } : value };
}
