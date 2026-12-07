/**
 * PO-001 Slice 4 (Codex P1-1 / P1-2) — client mirror of the server's prior monetary
 * evidence rules (server/services/paymentCertificateFinancials.js priorCertifiedEvidence).
 * The server remains authoritative; the client uses the same rules so its preview never
 * shows a movement the server would value differently, and explains a blocked item.
 *
 * The amount actually certified before for one stable identity is read from Locked frozen
 * snapshot cells only after corroboration: certificates grouped by number (conflicting
 * duplicates and unnumbered records are contradictory), unique cell identities reconciling
 * exactly to the certificate's frozen ordered-work gross (agreeing with its locked record),
 * and each frozen value reproduced exactly by the engine from that cell's own frozen
 * progress, valuation basis and rounding version. It is never substituted.
 */

import { applyCumulativeEntitlement, calculateCertificateCellValues, isAssessmentCell, roundMoney, sumPreviousApprovedProgress } from './paymentCertificateCalculations';
import { buildStableCellId, normalizePlotKey, normalizeStageKey } from './paymentCertificateCellIdentity';

export const EVIDENCE = { trusted: 'trusted', unavailable: 'unavailable', contradictory: 'contradictory' };
const CUMULATIVE_ENTITLEMENT = 'cumulative_entitlement_v1';

const pence = (value) => Math.round((Number(value) || 0) * 100);
function exactPence(value) {
  if (value == null || typeof value === 'boolean' || (typeof value === 'string' && !value.trim())) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const result = Math.round(number * 100);
  return Math.abs(number * 100 - result) > 0.00001 ? null : result;
}
const formatPounds = (pennies) => `£${(pennies / 100).toFixed(2)}`;
const roundQuantity = (value) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;

function cellIdentity(cell) {
  const plot = normalizePlotKey(cell?.plotId || cell?.plotKey);
  const stage = normalizeStageKey(cell?.stageKey);
  return plot && stage ? buildStableCellId(plot, stage) : null;
}
const sameIdentity = (cell, plotKey, stageKey) =>
  normalizePlotKey(cell?.plotId || cell?.plotKey) === plotKey && normalizeStageKey(cell?.stageKey) === stageKey;
const frozenCells = (certificate) => (Array.isArray(certificate?.valuationSnapshot?.cells) ? certificate.valuationSnapshot.cells : []);
const lockedMatrixGross = (certificate) =>
  certificate?.valuationSnapshot?.totals?.matrixGrossThisCertificate ?? certificate?.matrixGross ?? 0;

function reconciles(cells, grossPence) {
  if (!cells.length) return false;
  const ids = cells.map(cellIdentity);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) return false;
  return cells.reduce((sum, cell) => sum + pence(cell?.thisCertificateValue), 0) === grossPence;
}

const fingerprint = (certificate) => JSON.stringify([String(certificate?.status || ''), pence(lockedMatrixGross(certificate)),
  frozenCells(certificate).map((cell) => [cellIdentity(cell), pence(cell?.thisCertificateValue), Number(cell?.thisCertificatePct), String(cell?.correctionReason || ''),
    ...(cell?.thisCertificateQuantity != null ? [Number(cell.thisCertificateQuantity)] : []),
    ...(cell?.cumulativeAssessmentPence != null ? [Number(cell.cumulativeAssessmentPence)] : [])])]);

function grouped(priorCertificates) {
  const groups = new Map();
  const unnumbered = [];
  for (const certificate of priorCertificates || []) {
    const number = certificate?.certificateNumber == null ? NaN : Number(certificate.certificateNumber);
    if (!Number.isInteger(number) || number <= 0) { unnumbered.push({ number: null, variants: [certificate], conflicting: true }); continue; }
    groups.set(number, [...(groups.get(number) || []), certificate]);
  }
  return [
    ...[...groups.entries()].sort(([a], [b]) => a - b).map(([number, variants]) => ({
      number, variants, conflicting: new Set(variants.map(fingerprint)).size > 1,
    })),
    ...unnumbered,
  ];
}

function progressEntry(progress, plotKey, stageKey) {
  const entry = progress?.[buildStableCellId(plotKey, stageKey)];
  if (entry) return entry;
  return Object.values(progress || {}).find((item) => item && typeof item === 'object'
    && normalizePlotKey(item.plotId || item.plotKey) === plotKey && normalizeStageKey(item.stageKey || item.stageId) === stageKey) || null;
}
function progressMoved(progress, plotKey, stageKey, quantity) {
  const entry = progressEntry(progress, plotKey, stageKey);
  if (!quantity && entry?.cumulativeAssessmentPence != null && entry.cumulativeAssessmentPence !== '') return true;
  const value = Number(quantity ? entry?.thisCertificateQuantity : entry?.thisCertificatePct);
  return Number.isFinite(value) && value !== 0;
}

function sumQuantities(movements) {
  let cumulative = 0;
  for (const raw of movements) {
    const n = Number(raw);
    if (Number.isFinite(n) && n !== 0) cumulative = roundQuantity(Math.max(0, cumulative + n));
  }
  return cumulative;
}

export function priorCertifiedEvidence(priorCertificates, plotKey, stageKey, { quantity = false, contractValue = 0, rate = null } = {}) {
  const untrusted = (status, certificateNumber, reason) => ({ status, certificateNumber, reason });
  const currentBasis = quantity ? Number(rate) || 0 : pence(roundMoney(contractValue));
  const pcts = [];
  const quantities = [];
  let certifiedPence = 0;
  let basisChangedFrom = null;
  let lastCumulativePence = 0;
  let lastCalculationBasis = null;
  const mentions = (certificate) => frozenCells(certificate).some((cell) => sameIdentity(cell, plotKey, stageKey))
    || progressMoved(certificate?.progress, plotKey, stageKey, quantity);

  for (const { number, variants, conflicting } of grouped(priorCertificates)) {
    if (!variants.some(mentions)) continue;
    const label = number == null ? 'an unnumbered Locked certificate' : `Locked certificate ${number}`;
    if (conflicting) return untrusted(EVIDENCE.contradictory, number, `${label} has conflicting duplicate records`);
    const certificate = variants[0];
    const snapshot = certificate.valuationSnapshot || null;
    const cells = frozenCells(certificate);
    const matches = cells.filter((cell) => sameIdentity(cell, plotKey, stageKey));
    if (!matches.length) return untrusted(EVIDENCE.unavailable, number, `${label} recorded progress for this work without a frozen certified value`);
    if (matches.length > 1) return untrusted(EVIDENCE.contradictory, number, `${label} records this work more than once`);
    const grossPence = exactPence(lockedMatrixGross(certificate));
    let problem = null;
    const totals = snapshot?.totals || {};
    if (certificate.matrixGross != null && totals.matrixGrossThisCertificate != null
      && exactPence(certificate.matrixGross) !== exactPence(totals.matrixGrossThisCertificate)) {
      problem = problem || `the frozen ordered-work gross on ${label} differs from its locked certificate record`;
    }
    if (certificate.grossValue != null && totals.grossWorksThisCertificate != null
      && exactPence(certificate.grossValue) !== exactPence(totals.grossWorksThisCertificate)) {
      problem = problem || `the frozen gross on ${label} differs from its locked certificate record`;
    }
    if (grossPence == null || !reconciles(cells, grossPence)) {
      problem = problem || `the frozen item values on ${label} do not reconcile to its frozen ordered-work gross${grossPence == null ? '' : ` of ${formatPounds(grossPence)}`}`;
    }
    // Proportionate containment: on a certificate whose monetary evidence is contradictory,
    // a cell that recorded neither movement nor value contributes nothing and stays usable;
    // any identity that moved or holds value there is contradictory.
    if (problem) {
      const only = matches[0];
      const idle = exactPence(only.thisCertificateValue) === 0 && !Number(only.thisCertificatePct || 0) && !Number(only.thisCertificateQuantity || 0);
      if (!idle) return untrusted(EVIDENCE.contradictory, number, problem);
      continue;
    }
    const cell = matches[0];
    if ((cell.basis === 'quantity') !== quantity) return untrusted(EVIDENCE.contradictory, number, `${label} valued this work by a different method`);
    const valuePence = exactPence(cell.thisCertificateValue);
    const movement = Number(quantity ? cell.thisCertificateQuantity : cell.thisCertificatePct);
    const basisRaw = quantity ? cell.rate : cell.contractValue;
    if (valuePence == null || !Number.isFinite(movement)) return untrusted(EVIDENCE.contradictory, number, `${label} holds a malformed frozen value for this work`);
    if (basisRaw == null || !Number.isFinite(Number(basisRaw))) {
      return untrusted(EVIDENCE.unavailable, number, `${label} does not record the ${quantity ? 'rate' : 'contract value'} this work was certified against`);
    }
    if (isAssessmentCell(cell)) {
      // Valhalla UAT (S0019): verified from its frozen pence, never from its indicative %.
      const assessment = Number(cell.cumulativeAssessmentPence);
      if (quantity || cell.basis !== 'percent') return untrusted(EVIDENCE.contradictory, number, `${label} valued this work by a different method`);
      if (!Number.isSafeInteger(assessment) || exactPence(cell.certifiedToDateValue) !== assessment) {
        return untrusted(EVIDENCE.contradictory, number, `${label} holds a malformed frozen assessment for this work`);
      }
      if (assessment - certifiedPence !== valuePence) {
        return untrusted(EVIDENCE.contradictory, number,
          `the frozen value of ${formatPounds(valuePence)} on ${label} is not supported by its frozen cumulative assessment and earlier certified values (${formatPounds(assessment - certifiedPence)} expected)`);
      }
    } else {
    let engine;
    if (quantity) {
      const previous = sumQuantities(quantities);
      const move = roundQuantity(movement);
      const cumulative = roundQuantity(previous + move);
      const agreedRate = Number(basisRaw);
      engine = {
        previousValue: roundMoney(previous * agreedRate),
        thisCertificateValue: roundMoney(move * agreedRate),
        certifiedToDateValue: roundMoney(cumulative * agreedRate),
      };
    } else {
      engine = calculateCertificateCellValues({ previousCumulativePct: sumPreviousApprovedProgress(pcts), thisCertificatePct: movement, contractValue: Number(basisRaw) });
    }
    const expected = snapshot?.roundingVersion === CUMULATIVE_ENTITLEMENT
      ? applyCumulativeEntitlement(engine, { moved: movement !== 0, previousCertifiedValue: certifiedPence / 100 })
      : engine;
    const expectedPence = Math.round(expected.thisCertificateValue * 100);
    if (expectedPence !== valuePence) {
      return untrusted(EVIDENCE.contradictory, number,
        `the frozen value of ${formatPounds(valuePence)} on ${label} is not supported by its recorded progress, valuation basis and earlier certified values (${formatPounds(expectedPence)} expected)`);
    }
    }
    certifiedPence += valuePence;
    lastCumulativePence = exactPence(cell.certifiedToDateValue);
    lastCalculationBasis = cell.calculationBasis || null;
    if (quantity) quantities.push(movement); else pcts.push(movement);
    const cellBasis = quantity ? Number(basisRaw) : pence(roundMoney(Number(basisRaw)));
    if (valuePence !== 0 && cellBasis !== currentBasis) {
      basisChangedFrom = { certificateNumber: number, value: quantity ? cellBasis : cellBasis / 100 };
    }
  }
  return { status: EVIDENCE.trusted, previousCertifiedValue: certifiedPence / 100, basisChangedFrom, lastCumulativePence, lastCalculationBasis };
}

export function evidenceMessage(evidence) {
  const lead = evidence.status === EVIDENCE.contradictory
    ? `The locked certification history for this work is contradictory: ${evidence.reason}.`
    : `BuildLite cannot establish the amount actually certified for this work: ${evidence.reason}.`;
  return `${lead} Its progress cannot be changed on this certificate until the locked history is reconciled; other work can still be certified.`;
}

/** Disclosure of a valuation basis revised after certification (server parity). */
export function valuationBasisDisclosure(evidence, values, { quantity, currentBasisValue, moved }) {
  if (evidence?.status !== EVIDENCE.trusted || !evidence.basisChangedFrom) return null;
  const actualPence = Math.round(evidence.previousCertifiedValue * 100);
  const entitlementPence = Math.round(Number(values.previousValue) * 100);
  if (actualPence === entitlementPence) return null;
  return {
    basis: quantity ? 'rate' : 'contract_value',
    previousBasisValue: evidence.basisChangedFrom.value,
    previousBasisCertificateNumber: evidence.basisChangedFrom.certificateNumber,
    currentBasisValue,
    actualPreviousCertifiedValue: actualPence / 100,
    previousEntitlementAtCurrentBasis: entitlementPence / 100,
    basisAdjustment: (entitlementPence - actualPence) / 100,
    includedThisCertificate: Boolean(moved),
  };
}

/** One-line QS explanation of a disclosed basis change, for the valuation grid. */
export function basisChangeNotice(disclosure) {
  if (!disclosure) return '';
  const prefix = disclosure.basis === 'rate' ? 'rate ' : '';
  const money = (value) => `£${Number(value).toFixed(2)}`;
  return `Valuation basis revised from ${prefix}${money(disclosure.previousBasisValue)} to ${prefix}${money(disclosure.currentBasisValue)} after ${money(disclosure.actualPreviousCertifiedValue)} was certified. `
    + (disclosure.includedThisCertificate
      ? `This movement includes ${money(disclosure.basisAdjustment)} for previously certified progress.`
      : `${money(disclosure.basisAdjustment)} for previously certified progress will be included when this work next moves.`);
}
