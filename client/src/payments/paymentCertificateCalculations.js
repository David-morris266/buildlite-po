/**
 * BL-013 Iteration 3 — Pure certificate progress calculations.
 *
 * Commercial rule:
 *   This Certificate % = Cumulative % − Previous Approved %
 * Complete (✓) sets cumulative progress to 100%.
 */

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function roundPct(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function normalizePct(value) {
  const n = Number.parseFloat(String(value));
  if (!Number.isFinite(n)) return 0;
  return roundPct(n);
}

/**
 * Sum incremental This Certificate % values from prior approved certificates.
 */
export function sumPreviousApprovedProgress(priorThisCertificatePcts = []) {
  let cumulativePct = 0;

  for (const raw of priorThisCertificatePcts) {
    const pct = normalizePct(raw);
    // PO-001 Slice 2: history is signed. A locked negative movement is a
    // reasoned correction of overstated progress; cumulative stays within 0–100%.
    // Legacy history holds only non-negative movements, so results are unchanged.
    if (pct !== 0) {
      cumulativePct = roundPct(Math.min(100, Math.max(0, cumulativePct + pct)));
    }
  }

  return cumulativePct;
}

/**
 * Convert user input into incremental This Certificate %.
 */
export function resolveThisCertificatePct(
  previousCumulativePct,
  rawEntry,
  { complete = false } = {}
) {
  const previous = normalizePct(previousCumulativePct);

  if (complete) {
    return Math.max(0, roundPct(100 - previous));
  }

  if (rawEntry === '' || rawEntry == null) {
    return 0;
  }

  const entry = normalizePct(rawEntry);

  // Entering 100% means complete (cumulative 100%), not incremental 100%.
  if (entry >= 99.995) {
    return Math.max(0, roundPct(100 - previous));
  }

  return entry;
}

export function validateThisCertificatePct(
  previousCumulativePct,
  rawEntry,
  options = {}
) {
  const pct = resolveThisCertificatePct(previousCumulativePct, rawEntry, options);
  const previous = normalizePct(previousCumulativePct);
  const errors = [];

  // Negative movements are permitted corrections (the reason is enforced where
  // the progress entry is recorded); cumulative progress must stay within 0–100%.
  if (previous + pct < -0.005) {
    errors.push('Progress cannot be reduced below 0% cumulative.');
  }

  if (previous + pct > 100.005) {
    errors.push('Progress cannot exceed 100% cumulative.');
  }

  return { pct, errors, valid: errors.length === 0 };
}

/** Convert cumulative QS progress-to-date input to the incremental movement persisted on this certificate. */
export function validateProgressToDatePct(previousCumulativePct, rawEntry) {
  const previous = normalizePct(previousCumulativePct);
  const cumulativePct = normalizePct(rawEntry);
  const errors = [];

  // PO-001 Slice 2: a revised cumulative below the previously certified position is a
  // correction (negative movement). It is valid within 0–100% but needs a reason.
  if (cumulativePct < -0.005) {
    errors.push('Progress cannot be reduced below 0%.');
  }
  if (cumulativePct > 100.005) {
    errors.push('Progress cannot exceed 100%.');
  }
  const pct = roundPct(cumulativePct - previous);

  return {
    cumulativePct,
    pct,
    isCorrection: pct < 0,
    errors,
    valid: errors.length === 0,
  };
}

/**
 * Derive cumulative values for a valuation cell.
 */
export function calculateCertificateCellValues({
  previousCumulativePct,
  thisCertificatePct,
  contractValue,
}) {
  const previous = normalizePct(previousCumulativePct);
  const pct = normalizePct(thisCertificatePct);
  const contract = roundMoney(contractValue) ?? 0;
  const cumulativePct = roundPct(Math.min(100, Math.max(0, previous + pct)));
  const previousValue = roundMoney((contract * previous) / 100);
  const thisCertificateValue = roundMoney((contract * pct) / 100);
  const certifiedToDateValue = roundMoney((contract * cumulativePct) / 100);
  const remainingValue = roundMoney(Math.max(0, contract - certifiedToDateValue));

  return {
    previousCumulativePct: previous,
    thisCertificatePct: pct,
    cumulativePct,
    previousValue,
    thisCertificateValue,
    certifiedToDateValue,
    remainingValue,
  };
}

/**
 * PO-001 Slice 4 (cumulative_entitlement_v1) — mirror of the server rule. previousValue and
 * certifiedToDateValue stay the rounded cumulative entitlements; the movement value is the
 * rounded cumulative entitlement less the actual frozen value previously certified for the
 * identity (or the previous rounded entitlement when that cannot be proven). A zero movement
 * certifies nothing.
 */
export function applyCumulativeEntitlement(values, { moved, previousCertifiedValue = null }) {
  if (!moved) return { ...values, thisCertificateValue: 0 };
  const consumed = previousCertifiedValue == null ? values.previousValue : roundMoney(previousCertifiedValue);
  return { ...values, thisCertificateValue: roundMoney(values.certifiedToDateValue - consumed) };
}

// Valhalla UAT (S0019, 7 Dec 2026) — mirror of the server. A percentage-valued non-plot item
// may be assessed as an exact cumulative amount in integer pence; that amount is the fact and
// its percentages are indicative only. Cells without calculationBasis are valued by percentage.
export const CALCULATION_BASES = Object.freeze({ cumulativeAssessment: 'cumulative_assessment_v1' });

export const isAssessmentCell = (cell) => cell?.calculationBasis === CALCULATION_BASES.cumulativeAssessment;

/** Exact pence from a typed £ amount ("12,500", "£12500.00"); null when not a penny amount. */
export function parsePoundsToPence(raw) {
  const text = String(raw ?? '').replace(/[£,\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.replace('-', '').split('.');
  const pence = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return text.startsWith('-') ? -pence : pence;
}

export function calculateAssessmentCellValues({
  cumulativeAssessmentPence,
  previousCumulativePct = 0,
  previousValuePence = 0,
  previousCertifiedPence = null,
  contractValue,
}) {
  const assessment = Number(cumulativeAssessmentPence);
  const contractPence = Math.round(roundMoney(contractValue) * 100);
  const previousPct = normalizePct(previousCumulativePct);
  const cumulativePct = contractPence > 0 ? roundPct((assessment / contractPence) * 100) : 0;
  const consumed = previousCertifiedPence == null ? previousValuePence : previousCertifiedPence;
  return {
    calculationBasis: CALCULATION_BASES.cumulativeAssessment,
    cumulativeAssessmentPence: assessment,
    previousCumulativePct: previousPct,
    thisCertificatePct: roundPct(cumulativePct - previousPct),
    cumulativePct,
    previousValue: previousValuePence / 100,
    thisCertificateValue: (assessment - consumed) / 100,
    certifiedToDateValue: assessment / 100,
    remainingValue: Math.max(0, contractPence - assessment) / 100,
    ...(consumed === previousValuePence ? {} : { previousCertifiedValue: consumed / 100 }),
  };
}

export function validateAssessmentPence(cumulativeAssessmentPence, contractValue) {
  const errors = [];
  const contractPence = Math.round(roundMoney(contractValue) * 100);
  if (!Number.isSafeInteger(cumulativeAssessmentPence)) errors.push('Enter an amount in pounds and pence.');
  else if (cumulativeAssessmentPence < 0) errors.push('The cumulative assessment cannot be below £0.00.');
  else if (cumulativeAssessmentPence > contractPence) errors.push(`Cannot exceed the approved value of £${(contractPence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}.`);
  return errors;
}
