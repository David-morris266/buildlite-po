/**
 * BL-030A — Pure certificate progress calculations.
 * Port of client/src/payments/paymentCertificateCalculations.js — do not redesign.
 *
 * Commercial rule:
 *   This Certificate % = Cumulative % − Previous Approved %
 * Complete (✓) sets cumulative progress to 100%.
 */

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function roundPct(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function normalizePct(value) {
  const n = Number.parseFloat(String(value));
  if (!Number.isFinite(n)) return 0;
  return roundPct(n);
}

function sumPreviousApprovedProgress(priorThisCertificatePcts = []) {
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

function resolveThisCertificatePct(
  previousCumulativePct,
  rawEntry,
  { complete = false } = {}
) {
  const previous = normalizePct(previousCumulativePct);

  if (complete) {
    return Math.max(0, roundPct(100 - previous));
  }

  if (rawEntry === "" || rawEntry == null) {
    return 0;
  }

  const entry = normalizePct(rawEntry);

  if (entry >= 99.995) {
    return Math.max(0, roundPct(100 - previous));
  }

  return entry;
}

function validateThisCertificatePct(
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
    errors.push("Progress cannot be reduced below 0% cumulative.");
  }

  if (previous + pct > 100.005) {
    errors.push("Progress cannot exceed 100% cumulative.");
  }

  return { pct, errors, valid: errors.length === 0 };
}

function calculateCertificateCellValues({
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

// PO-001 Slice 4 rounding versions, frozen per certificate at lock.
//   cell_movement_v1          movement value = round(contract × movement). A correction and
//                             recertification of a half-penny cell drifts by 1p per cycle.
//   cumulative_entitlement_v1 movement value = rounded cumulative entitlement less the actual
//                             frozen value previously certified for the same stable identity.
const ROUNDING_VERSIONS = Object.freeze({
  cellMovement: "cell_movement_v1",
  cumulativeEntitlement: "cumulative_entitlement_v1",
});
const CURRENT_ROUNDING_VERSION = ROUNDING_VERSIONS.cumulativeEntitlement;

/**
 * Apply the cumulative-entitlement rule to values from calculateCertificateCellValues or
 * calculateQuantityCellValues. previousValue and certifiedToDateValue stay the rounded
 * cumulative entitlements; only the movement value changes. A zero movement certifies
 * nothing. previousCertifiedValue is the actual frozen value previously certified for the
 * identity, or null when that cannot be proven (no frozen value, or a revised contract
 * value or rate), in which case the previous rounded entitlement is used instead.
 */
function applyCumulativeEntitlement(values, { moved, previousCertifiedValue = null }) {
  if (!moved) return { ...values, thisCertificateValue: 0 };
  const consumed = previousCertifiedValue == null ? values.previousValue : roundMoney(previousCertifiedValue);
  // The actual previous consumption is frozen on the cell only where it differs from the
  // previous rounded entitlement (historic drift being recovered): that is the evidence the
  // document schedule needs to verify the movement. Otherwise the cell shape is unchanged.
  return {
    ...values,
    thisCertificateValue: roundMoney(values.certifiedToDateValue - consumed),
    ...(consumed === values.previousValue ? {} : { previousCertifiedValue: consumed }),
  };
}

module.exports = {
  ROUNDING_VERSIONS,
  CURRENT_ROUNDING_VERSION,
  applyCumulativeEntitlement,
  roundMoney,
  roundPct,
  normalizePct,
  sumPreviousApprovedProgress,
  resolveThisCertificatePct,
  validateThisCertificatePct,
  calculateCertificateCellValues,
};
