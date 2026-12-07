/**
 * BL-030A — Certificate financial composition (parity with client works totals).
 */

const {
  CERTIFICATE_LINE_TYPES,
  DEFAULT_RETENTION_RATE,
  DEFAULT_VAT_RATE,
  VALUATION_SNAPSHOT_VERSION,
} = require("./paymentCertificateConstants");
const {
  applyCumulativeEntitlement,
  calculateAssessmentCellValues,
  calculateCertificateCellValues,
  isAssessmentCell,
  validateAssessmentPence,
  CURRENT_ROUNDING_VERSION,
  normalizePct,
  ROUNDING_VERSIONS,
  roundMoney,
  sumPreviousApprovedProgress,
  validateThisCertificatePct,
} = require("./paymentCertificateCalculations");
const {
  buildCellId,
  indexMatrixCells,
  normalizePlotKey,
  normalizeStageKey,
} = require("./paymentCertificateCellIdentity");
const { variationOnlyError } = require('./variationOnlyValuation');
const measured = require('./measuredValuation');

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function extractPoVatRate(po) {
  const raw = Number(po?.totals?.vatRate ?? po?.vatRateDefault ?? DEFAULT_VAT_RATE);
  if (raw === 0) return 0;
  if (Math.abs(raw - 0.05) < 0.001) return 0.05;
  if (Math.abs(raw - 0.2) < 0.001) return 0.2;
  if (raw > 1) {
    if (raw === 5) return 0.05;
    if (raw === 20) return 0.2;
    return raw / 100;
  }
  return Number.isFinite(raw) ? raw : DEFAULT_VAT_RATE;
}

function extractPoRetentionRate(po) {
  const raw = Number(
    po?.totals?.retentionRate ?? po?.retentionRateDefault ?? DEFAULT_RETENTION_RATE
  );
  if (raw === 0) return 0;
  if (raw > 1) return raw / 100;
  return Number.isFinite(raw) ? raw : DEFAULT_RETENTION_RATE;
}

function getPackageVatAndRetentionRates(pos = []) {
  if (!Array.isArray(pos) || !pos.length) {
    return { vatRate: DEFAULT_VAT_RATE, retentionRate: DEFAULT_RETENTION_RATE };
  }

  let primary = pos[0];
  let maxNet = 0;
  for (const po of pos) {
    const net = Number(po.subtotal) || Number(po.totals?.net) || 0;
    if (net >= maxNet) {
      maxNet = net;
      primary = po;
    }
  }

  return {
    vatRate: extractPoVatRate(primary),
    retentionRate: extractPoRetentionRate(primary),
  };
}

function listProgressEntries(progress) {
  if (Array.isArray(progress)) return progress.filter(Boolean);
  if (!progress || typeof progress !== "object") return [];
  return Object.entries(progress).map(([cellId, value]) => {
    if (value && typeof value === "object") {
      return { cellId, ...value };
    }
    return { cellId, thisCertificatePct: value };
  });
}

function progressEntryForCell(progress, plotKey, stageKey) {
  const wantedId = buildCellId(plotKey, stageKey);
  for (const entry of listProgressEntries(progress)) {
    const entryPlot = normalizePlotKey(entry.plotId || entry.plotKey);
    const entryStage = normalizeStageKey(entry.stageKey || entry.stageId);
    if (entryPlot && entryStage) {
      if (entryPlot === plotKey && entryStage === stageKey) return entry;
      continue;
    }
    if (entry.cellId === wantedId) return entry;
  }
  return null;
}

function progressPctForCell(progress, plotKey, stageKey) {
  const entry = progressEntryForCell(progress, plotKey, stageKey);
  return entry ? normalizePct(entry.thisCertificatePct) : 0;
}

// Valhalla UAT (S0019): the QS's cumulative monetary assessment for a percentage-valued
// non-plot item, as exact integer pence; null when the entry records a percentage instead.
function progressAssessmentForCell(progress, plotKey, stageKey) {
  const entry = progressEntryForCell(progress, plotKey, stageKey);
  if (entry?.cumulativeAssessmentPence == null || entry.cumulativeAssessmentPence === '') return null;
  const pence = Number(entry.cumulativeAssessmentPence);
  return Number.isSafeInteger(pence) ? pence : NaN;
}

// PO-001 Slice 2: the QS reason recorded with a negative (correction) movement.
function progressCorrectionReasonForCell(progress, plotKey, stageKey) {
  const entry = progressEntryForCell(progress, plotKey, stageKey);
  return String(entry?.correctionReason ?? '').trim();
}

// PO-001 Slice 4: signed measured-quantity movement recorded against a quantity cell.
function progressQuantityForCell(progress, plotKey, stageKey) {
  const entry = progressEntryForCell(progress, plotKey, stageKey);
  const n = Number(entry?.thisCertificateQuantity);
  return entry && entry.thisCertificateQuantity != null && Number.isFinite(n) ? measured.roundQuantity(n) : 0;
}

function collectLockedQuantities(lockedCertificates, plotKey, stageKey) {
  const ordered = [...(lockedCertificates || [])].sort((a, b) => a.certificateNumber - b.certificateNumber);
  return ordered.map((certificate) => {
    const match = (certificate.valuationSnapshot?.cells || []).find((cell) =>
      normalizePlotKey(cell.plotId || cell.plotKey) === plotKey && normalizeStageKey(cell.stageKey) === stageKey);
    return match ? Number(match.thisCertificateQuantity) || 0 : progressQuantityForCell(certificate.progress, plotKey, stageKey);
  });
}

function collectLockedThisCertificatePcts(lockedCertificates, plotKey, stageKey) {
  const pcts = [];
  const ordered = [...(lockedCertificates || [])].sort(
    (a, b) => a.certificateNumber - b.certificateNumber
  );

  for (const certificate of ordered) {
    const snapshotCells = certificate.valuationSnapshot?.cells;
    if (Array.isArray(snapshotCells) && snapshotCells.length) {
      const match = snapshotCells.find(
        (cell) =>
          normalizePlotKey(cell.plotId || cell.plotKey) === plotKey &&
          normalizeStageKey(cell.stageKey) === stageKey
      );
      if (match) {
        pcts.push(normalizePct(match.thisCertificatePct));
        continue;
      }
    }
    pcts.push(progressPctForCell(certificate.progress, plotKey, stageKey));
  }

  return pcts;
}

// ---------------------------------------------------------------- prior monetary evidence
//
// PO-001 Slice 4 (cumulative_entitlement_v1, corrected for Codex P1-1 and P1-2). The amount
// actually certified before for one stable valuation identity is an immutable financial
// fact. It is read from Locked frozen snapshot cells, and only after that evidence is
// corroborated with the Slice 2 rules:
//   - certificates are grouped by number; conflicting duplicates and unnumbered records are
//     contradictory for the identities they mention;
//   - each certificate's frozen cells must have unique identities and reconcile exactly to
//     its frozen ordered-work gross (matrix gross, never total gross with variations or
//     recoveries), which must agree with the locked certificate record;
//   - the identity's frozen value must be exactly what the engine produces from that
//     cell's own frozen progress, valuation basis and rounding version, replayed in
//     certificate order (a v1 movement is rounded on its own; a v2 movement reconciles to
//     the rounded cumulative entitlement less the value actually certified before it).
// Legitimate historical rounding differences therefore pass; unsupported or contradictory
// values do not. Missing evidence is "unavailable", never substituted. Locked history is
// read, never recalculated or repaired.
const EVIDENCE = { trusted: "trusted", unavailable: "unavailable", contradictory: "contradictory" };

function exactPence(value) {
  if (value == null || typeof value === "boolean" || (typeof value === "string" && !value.trim())) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const result = Math.round(number * 100);
  return Math.abs(number * 100 - result) > 0.00001 ? null : result;
}

const formatPounds = (pennies) => `£${(pennies / 100).toFixed(2)}`;
const sameIdentity = (cell, plotKey, stageKey) =>
  normalizePlotKey(cell?.plotId || cell?.plotKey) === plotKey && normalizeStageKey(cell?.stageKey) === stageKey;

function groupedPriorEvidence(lockedCertificates) {
  const { evidenceFingerprint } = require("./paymentCertificateSourceAuthority");
  const groups = new Map();
  const unnumbered = [];
  for (const certificate of lockedCertificates || []) {
    const number = certificate?.certificateNumber == null ? NaN : Number(certificate.certificateNumber);
    if (!Number.isInteger(number) || number <= 0) { unnumbered.push({ number: null, variants: [certificate], conflicting: true }); continue; }
    groups.set(number, [...(groups.get(number) || []), certificate]);
  }
  return [
    ...[...groups.entries()].sort(([a], [b]) => a - b).map(([number, variants]) => ({
      number, variants, conflicting: new Set(variants.map(evidenceFingerprint)).size > 1,
    })),
    ...unnumbered,
  ];
}

function priorCertifiedEvidence(lockedCertificates, plotKey, stageKey, { quantity = false, contractValue = 0, rate = null } = {}) {
  const { lockedMatrixGross, reconciledCells } = require("./paymentCertificateSourceAuthority");
  const untrusted = (status, certificateNumber, reason) => ({ status, certificateNumber, reason });
  const currentBasis = quantity ? Number(rate) || 0 : Math.round(roundMoney(contractValue) * 100);
  const pcts = [];
  const quantities = [];
  let certifiedPence = 0;
  let basisChangedFrom = null;
  let everCertified = false;
  // The last frozen cumulative for the identity (the opening position of a monetary
  // assessment) and the calculation basis it was frozen under.
  let lastCumulativePence = 0;
  let lastCalculationBasis = null;
  const mentions = (certificate) =>
    (Array.isArray(certificate?.valuationSnapshot?.cells) ? certificate.valuationSnapshot.cells : []).some((cell) => sameIdentity(cell, plotKey, stageKey))
    || Boolean(quantity ? progressQuantityForCell(certificate?.progress, plotKey, stageKey) : progressPctForCell(certificate?.progress, plotKey, stageKey))
    || (!quantity && progressAssessmentForCell(certificate?.progress, plotKey, stageKey) != null);

  for (const { number, variants, conflicting } of groupedPriorEvidence(lockedCertificates)) {
    if (!variants.some(mentions)) continue;
    const label = number == null ? "an unnumbered Locked certificate" : `Locked certificate ${number}`;
    if (conflicting) return untrusted(EVIDENCE.contradictory, number, `${label} has conflicting duplicate records`);
    const certificate = variants[0];
    const snapshot = certificate.valuationSnapshot || null;
    const cells = Array.isArray(snapshot?.cells) ? snapshot.cells : [];
    const matches = cells.filter((cell) => sameIdentity(cell, plotKey, stageKey));
    if (!matches.length) return untrusted(EVIDENCE.unavailable, number, `${label} recorded progress for this work without a frozen certified value`);
    if (matches.length > 1) return untrusted(EVIDENCE.contradictory, number, `${label} records this work more than once`);
    const grossPence = exactPence(lockedMatrixGross(certificate));
    let problem = null;
    const totals = snapshot.totals || {};
    if (certificate.matrixGross != null && totals.matrixGrossThisCertificate != null
      && exactPence(certificate.matrixGross) !== exactPence(totals.matrixGrossThisCertificate)) {
      problem = problem || `the frozen ordered-work gross on ${label} differs from its locked certificate record`;
    }
    if (certificate.grossValue != null && totals.grossWorksThisCertificate != null
      && exactPence(certificate.grossValue) !== exactPence(totals.grossWorksThisCertificate)) {
      problem = problem || `the frozen gross on ${label} differs from its locked certificate record`;
    }
    if (grossPence == null || !reconciledCells(cells, grossPence)) {
      problem = problem || `the frozen item values on ${label} do not reconcile to its frozen ordered-work gross${grossPence == null ? "" : ` of ${formatPounds(grossPence)}`}`;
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
    if ((cell.basis === measured.BASES.quantity) !== quantity) {
      return untrusted(EVIDENCE.contradictory, number, `${label} valued this work by a different method`);
    }
    const valuePence = exactPence(cell.thisCertificateValue);
    const movement = Number(quantity ? cell.thisCertificateQuantity : cell.thisCertificatePct);
    const cellBasisRaw = quantity ? cell.rate : cell.contractValue;
    if (valuePence == null || !Number.isFinite(movement)) {
      return untrusted(EVIDENCE.contradictory, number, `${label} holds a malformed frozen value for this work`);
    }
    if (cellBasisRaw == null || !Number.isFinite(Number(cellBasisRaw))) {
      return untrusted(EVIDENCE.unavailable, number, `${label} does not record the ${quantity ? "rate" : "contract value"} this work was certified against`);
    }
    if (isAssessmentCell(cell)) {
      // A cumulative monetary assessment is verified from its own frozen pence and the
      // actual value certified before it, never recalculated from its indicative percentage.
      const assessment = Number(cell.cumulativeAssessmentPence);
      if (quantity || cell.basis !== measured.BASES.percent) {
        return untrusted(EVIDENCE.contradictory, number, `${label} valued this work by a different method`);
      }
      if (!Number.isSafeInteger(assessment) || exactPence(cell.certifiedToDateValue) !== assessment) {
        return untrusted(EVIDENCE.contradictory, number, `${label} holds a malformed frozen assessment for this work`);
      }
      const expectedPence = assessment - certifiedPence;
      if (expectedPence !== valuePence) {
        return untrusted(EVIDENCE.contradictory, number,
          `the frozen value of ${formatPounds(valuePence)} on ${label} is not supported by its frozen cumulative assessment and earlier certified values (${formatPounds(expectedPence)} expected)`);
      }
    } else {
    const engine = quantity
      ? measured.calculateQuantityCellValues({
        previousQuantity: measured.sumPreviousQuantity(quantities), thisCertificateQuantity: movement,
        contractQuantity: cell.contractQuantity, rate: Number(cellBasisRaw), contractValue: cell.contractValue,
      })
      : calculateCertificateCellValues({ previousCumulativePct: sumPreviousApprovedProgress(pcts), thisCertificatePct: movement, contractValue: Number(cellBasisRaw) });
    const expected = snapshot.roundingVersion === ROUNDING_VERSIONS.cumulativeEntitlement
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
    if (movement !== 0 || valuePence !== 0) everCertified = true;
    if (quantity) quantities.push(movement); else pcts.push(movement);
    const cellBasis = quantity ? Number(cellBasisRaw) : Math.round(roundMoney(Number(cellBasisRaw)) * 100);
    if (valuePence !== 0 && cellBasis !== currentBasis) {
      basisChangedFrom = { certificateNumber: number, value: quantity ? cellBasis : cellBasis / 100 };
    }
  }
  return { status: EVIDENCE.trusted, previousCertifiedValue: certifiedPence / 100, basisChangedFrom, everCertified, lastCumulativePence, lastCalculationBasis };
}

function evidenceMessage(evidence) {
  const lead = evidence.status === EVIDENCE.contradictory
    ? `The locked certification history for this work is contradictory: ${evidence.reason}.`
    : `BuildLite cannot establish the amount actually certified for this work: ${evidence.reason}.`;
  return `${lead} Its progress cannot be changed on this certificate until the locked history is reconciled; other work can still be certified.`;
}

// PO-001 Slice 4 (P1-1): a valuation basis revised after certification is disclosed, never
// absorbed silently. The actual previously certified value stays the fact; the difference
// between it and the previous entitlement at the current basis is the basis adjustment that
// this certificate's movement includes (only when the work moves).
function valuationBasisDisclosure(evidence, values, { quantity, currentBasisValue, moved }) {
  if (evidence?.status !== EVIDENCE.trusted || !evidence.basisChangedFrom) return null;
  const actualPence = Math.round(evidence.previousCertifiedValue * 100);
  const entitlementPence = Math.round(Number(values.previousValue) * 100);
  if (actualPence === entitlementPence) return null;
  return {
    basis: quantity ? "rate" : "contract_value",
    previousBasisValue: evidence.basisChangedFrom.value,
    previousBasisCertificateNumber: evidence.basisChangedFrom.certificateNumber,
    currentBasisValue,
    actualPreviousCertifiedValue: actualPence / 100,
    previousEntitlementAtCurrentBasis: entitlementPence / 100,
    basisAdjustment: (entitlementPence - actualPence) / 100,
    includedThisCertificate: Boolean(moved),
  };
}

function previousCumulativeForCell(lockedCertificates, plotKey, stageKey) {
  return sumPreviousApprovedProgress(
    collectLockedThisCertificatePcts(lockedCertificates, plotKey, stageKey)
  );
}

function sumValueInclusionLines(commercialLines = []) {
  return roundMoney(
    (commercialLines || [])
      .filter((line) => !line.lineType || line.lineType === CERTIFICATE_LINE_TYPES.valueInclusion)
      .reduce((sum, line) => sum + toNumber(line.amountThisCertificate), 0)
  );
}

function sumRecoverySignedLines(commercialLines = []) {
  return roundMoney(
    (commercialLines || [])
      .filter((line) => line.lineType === CERTIFICATE_LINE_TYPES.recoveryDeduction)
      .reduce((sum, line) => sum + toNumber(line.amountThisCertificate), 0)
  );
}

function cumulativeRetentionPosition(lockedCertificates = []) {
  return (lockedCertificates || [])
    .filter((certificate) => !certificate.status || certificate.status === "locked")
    .reduce(
    (position, certificate) => ({
      previousGross: roundMoney(position.previousGross + toNumber(certificate.grossValue)),
      previousRetentionHeld: roundMoney(
        position.previousRetentionHeld + toNumber(certificate.retention)
      ),
      priorRates: [
        ...position.priorRates,
        Number(certificate.retentionRate),
      ].filter(Number.isFinite),
    }),
    { previousGross: 0, previousRetentionHeld: 0, priorRates: [] }
  );
}

function calculateRetentionMovement({
  currentGross,
  retentionRate,
  previousGross = 0,
  previousRetentionHeld = 0,
  priorRates = [],
}) {
  const newCumulativeGross = roundMoney(previousGross + currentGross);
  if (newCumulativeGross < -Number.EPSILON) {
    return {
      ok: false,
      errors: ["This certificate would reduce cumulative certified gross below £0."],
      newCumulativeGross,
    };
  }

  const held = roundMoney(Math.max(0, previousRetentionHeld));
  const rateChanged = priorRates.some(
    (rate) => Math.abs(rate - retentionRate) > Number.EPSILON
  );
  const uncappedMovement = rateChanged
    ? roundMoney(currentGross * retentionRate)
    : roundMoney(Math.max(0, newCumulativeGross * retentionRate) - held);
  const retention = roundMoney(Math.max(-held, uncappedMovement));
  const cumulativeRetentionHeld = roundMoney(Math.max(0, held + retention));

  return {
    ok: true,
    errors: [],
    retention,
    newCumulativeGross,
    cumulativeRetentionHeld,
    retentionRateChangeDeferred: rateChanged,
  };
}

function buildCertificateWorksTotals(cells, {
  commercialLines = [],
  vatRate = DEFAULT_VAT_RATE,
  retentionRate = DEFAULT_RETENTION_RATE,
  previousGross = 0,
  previousRetentionHeld = 0,
  priorRates = [],
} = {}) {
  const matrixGrossThisCertificate = roundMoney(
    cells.reduce((sum, cell) => sum + toNumber(cell.thisCertificateValue), 0)
  );
  const commercialEventGrossThisCertificate = sumValueInclusionLines(commercialLines);
  const grossWorksThisCertificate = roundMoney(
    matrixGrossThisCertificate + commercialEventGrossThisCertificate
  );
  const recoveryDeductionSigned = sumRecoverySignedLines(commercialLines);
  const retentionResult = calculateRetentionMovement({
    currentGross: grossWorksThisCertificate,
    retentionRate,
    previousGross,
    previousRetentionHeld,
    priorRates,
  });
  const retention = retentionResult.ok ? retentionResult.retention : 0;
  const vat = roundMoney((grossWorksThisCertificate - retention) * vatRate);
  const netPayment = roundMoney(
    grossWorksThisCertificate - retention + recoveryDeductionSigned + vat
  );

  return {
    matrixGrossThisCertificate,
    commercialEventGrossThisCertificate,
    recoveryDeductionSigned,
    grossWorksThisCertificate,
    retention,
    vat,
    netPayment,
    vatRate,
    retentionRate,
    retentionErrors: retentionResult.errors || [],
    cumulativeRetentionHeld: retentionResult.cumulativeRetentionHeld,
    retentionRateChangeDeferred: retentionResult.retentionRateChangeDeferred || false,
  };
}

function buildLiveValuation({
  matrix,
  variationOnlyConfirmation = null,
  progress = {},
  commercialLines = [],
  lockedCertificates = [],
  pos = [],
  valuationContext = null,
}) {
  if (variationOnlyConfirmation || !matrix) {
    const error = variationOnlyError({matrix, progress, confirmation: variationOnlyConfirmation, lockedCertificates});
    if (error) return {ok:false,errors:[error]};
  }
  // PO-001 Slice 4: mixed matrices (measured items, stable stage ids) exist only for
  // contractual packages. Legacy matrices index and value exactly as before.
  const mixed = measured.isMixedMatrix(matrix);
  const contract = Boolean(valuationContext?.contract);
  if (mixed && !contract) {
    return { ok: false, errors: ["Mixed valuation methods are available only for contractual packages."] };
  }
  const indexed = matrix ? (mixed ? measured.indexMixedMatrixCells(matrix) : indexMatrixCells(matrix)) : {ok:true,cells:[]};
  if (!indexed.ok) {
    return { ok: false, errors: indexed.errors };
  }
  // Contractual packages inherit each cell's cost code from the frozen approved order lines.
  const codes = contract ? measured.orderLineCodes(valuationContext.contractLines || []) : null;
  const valuationCells = codes ? measured.attributeCells(indexed.cells, codes) : indexed.cells;
  const extended = mixed || contract;

  const rates = getPackageVatAndRetentionRates(pos);
  const retentionPosition = cumulativeRetentionPosition(lockedCertificates);
  const cells = [];
  const progressErrors = [];

  // PO-001 Slice 4 (P1-3): a contractual identity with certified history keeps the canonical
  // cost code it was certified against. Reattribution (explicit or inherited) is disclosed
  // and blocks movement; scope is always accounted against the historical code.
  const certifiedPositions = codes ? measured.certifiedIdentityPositions(lockedCertificates) : null;
  const scopeCumulativePence = new Map();

  for (const valuationCell of valuationCells) {
    let indexedCell = valuationCell;
    const attributionErrors = [];
    const position = certifiedPositions?.get(buildCellId(valuationCell.plotKey, valuationCell.stageKey));
    if (position?.everCertified && position.costCodeKey && !measured.sameCanonicalCode(position, valuationCell)) {
      const { attributionIssue, declaredCostCode, ...rest } = valuationCell;
      indexedCell = {
        ...rest,
        costCodeId: position.costCodeId ?? null,
        costCodeKey: position.costCodeKey,
        costCodeSnapshot: position.costCodeSnapshot ?? position.costCodeKey,
        attributionConflict: {
          certifiedCostCode: position.costCodeSnapshot || position.costCodeKey,
          currentCostCode: valuationCell.costCodeSnapshot || declaredCostCode || null,
        },
      };
      attributionErrors.push(measured.attributionConflictMessage(indexedCell).replace(/^[^:]+: /, ""));
    } else if (position?.everCertified && position.costCodeKey && !codes.has(position.costCodeKey)) {
      attributionErrors.push(`cost code ${position.costCodeSnapshot || position.costCodeKey}, against which this work was certified, is no longer on the approved order.`);
    }
    const entry = progressEntryForCell(progress, indexedCell.plotKey, indexedCell.stageKey);
    const extra = extended ? {
      rowKind: indexedCell.rowKind || measured.ROW_KINDS.plot,
      basis: indexedCell.basis || measured.BASES.plotStage,
      ...(indexedCell.itemId ? { itemId: indexedCell.itemId } : {}),
      ...(indexedCell.stageId ? { stageId: indexedCell.stageId } : {}),
      ...(indexedCell.itemStageId ? { itemStageId: indexedCell.itemStageId } : {}),
      costCodeId: indexedCell.costCodeId ?? null,
      costCodeKey: indexedCell.costCodeKey ?? null,
      costCodeSnapshot: indexedCell.costCodeSnapshot ?? null,
      ...(indexedCell.attributionIssue ? { attributionIssue: indexedCell.attributionIssue } : {}),
      ...(indexedCell.attributionConflict ? { attributionConflict: indexedCell.attributionConflict } : {}),
    } : {};
    const identity = {
      cellId: indexedCell.cellId,
      plotId: indexedCell.plotKey,
      plotKey: indexedCell.plotKey,
      plotLabel: indexedCell.plotLabel,
      houseType: indexedCell.houseType || null,
      stageKey: indexedCell.stageKey,
      stageLabel: indexedCell.stageLabel,
    };
    const quantity = indexedCell.basis === measured.BASES.quantity;
    const evidence = priorCertifiedEvidence(lockedCertificates, indexedCell.plotKey, indexedCell.stageKey, quantity
      ? { quantity: true, rate: Number(indexedCell.rate) || 0 }
      : { contractValue: roundMoney(indexedCell.contractValue) });
    const trusted = evidence.status === EVIDENCE.trusted;
    // Evidence and basis disclosures; never a substituted previous entitlement.
    const disclose = (values, moved, { basisDisclosure = true } = {}) => {
      const basisChange = basisDisclosure && valuationBasisDisclosure(evidence, values, {
        quantity, moved, currentBasisValue: quantity ? Number(indexedCell.rate) || 0 : roundMoney(indexedCell.contractValue),
      });
      const actualCumulative = moved || !trusted
        ? Math.round(Number(values.certifiedToDateValue || 0) * 100)
        : Math.round(evidence.previousCertifiedValue * 100);
      if (indexedCell.costCodeKey) {
        scopeCumulativePence.set(indexedCell.costCodeKey, (scopeCumulativePence.get(indexedCell.costCodeKey) || 0) + actualCumulative);
      }
      return {
        ...(basisChange ? { valuationBasisChange: basisChange } : {}),
        ...(trusted ? {} : { priorEvidenceIssue: { status: evidence.status, certificateNumber: evidence.certificateNumber, reason: evidence.reason } }),
      };
    };
    const evidenceErrors = (moved) => [
      ...(moved && !trusted ? [evidenceMessage(evidence)] : []),
      ...(moved ? attributionErrors : []),
    ];

    // A monetary assessment is refused for every unsupported valuation method (measured,
    // staged, plot-cell) before any method-specific branch can value or carry the cell.
    const percentItem = extended && indexedCell.basis === measured.BASES.percent;
    const assessmentEntry = progressAssessmentForCell(progress, indexedCell.plotKey, indexedCell.stageKey);
    if (assessmentEntry != null && !percentItem) {
      progressErrors.push(`${indexedCell.plotLabel} / ${indexedCell.stageLabel}: a cumulative monetary assessment is available only for non-plot items valued by percentage complete.`);
    }
    if (quantity) {
      if (entry && entry.thisCertificateQuantity == null && Number(entry.thisCertificatePct)) {
        progressErrors.push(`${indexedCell.plotLabel}: this item is measured by quantity; record a cumulative quantity, not a percentage.`);
      }
      const movement = progressQuantityForCell(progress, indexedCell.plotKey, indexedCell.stageKey);
      const previousQuantity = measured.sumPreviousQuantity(collectLockedQuantities(lockedCertificates, indexedCell.plotKey, indexedCell.stageKey));
      const check = measured.validateQuantityMovement({
        previousQuantity, thisCertificateQuantity: movement, contractQuantity: indexedCell.contractQuantity, unit: indexedCell.unit,
      });
      const correctionReason = movement < 0 ? String(entry?.correctionReason ?? '').trim() : '';
      if (movement < 0 && !correctionReason) check.errors.push("A correction reason is required to reduce previously certified quantity.");
      if (codes && !indexedCell.costCodeKey && movement !== 0) check.errors.push(measured.attributionMessage(indexedCell).replace(/^[^:]+: /, ''));
      check.errors.push(...evidenceErrors(movement !== 0));
      if (check.errors.length) progressErrors.push(`${indexedCell.plotLabel} / ${indexedCell.stageLabel}: ${check.errors.join(" ")}`);
      const values = applyCumulativeEntitlement(measured.calculateQuantityCellValues({
        previousQuantity,
        thisCertificateQuantity: movement,
        contractQuantity: indexedCell.contractQuantity,
        rate: indexedCell.rate,
        contractValue: indexedCell.contractValue,
      }), {
        moved: movement !== 0,
        previousCertifiedValue: movement !== 0 && trusted ? evidence.previousCertifiedValue : null,
      });
      cells.push({
        ...identity,
        contractValue: roundMoney(indexedCell.contractValue),
        unit: indexedCell.unit,
        ...values,
        ...extra,
        ...disclose(values, movement !== 0),
        ...(correctionReason ? { correctionReason } : {}),
      });
      continue;
    }
    // Valhalla UAT (S0019): a percentage-valued non-plot item may be assessed as an exact
    // cumulative amount. Once an identity carries a frozen assessment, its later entries are
    // valued the same way, so its opening position is always the actual frozen cumulative.
    if (percentItem && (assessmentEntry != null || (trusted && isAssessmentCell({ calculationBasis: evidence.lastCalculationBasis })))) {
      const contractValue = roundMoney(indexedCell.contractValue);
      const contractPence = Math.round(contractValue * 100);
      const previousCumulativePct = previousCumulativeForCell(lockedCertificates, indexedCell.plotKey, indexedCell.stageKey);
      const previousValuePence = trusted && evidence.lastCumulativePence != null
        ? evidence.lastCumulativePence
        : Math.round(calculateCertificateCellValues({ previousCumulativePct, thisCertificatePct: 0, contractValue }).previousValue * 100);
      const actualPreviousPence = trusted ? Math.round(evidence.previousCertifiedValue * 100) : previousValuePence;
      const errors = [];
      let assessment = assessmentEntry;
      if (assessment == null) {
        // A percentage entry on an assessed identity sets the cumulative entitlement at the
        // approved value; no entry keeps the actual certified position.
        const pctCheck = validateThisCertificatePct(previousCumulativePct, progressPctForCell(progress, indexedCell.plotKey, indexedCell.stageKey));
        errors.push(...pctCheck.errors);
        assessment = pctCheck.pct === 0
          ? actualPreviousPence
          : Math.round((contractPence * roundMoney(previousCumulativePct + pctCheck.pct)) / 100);
      }
      if (Number.isNaN(assessment)) errors.push("The cumulative assessment must be an exact amount in pence.");
      else errors.push(...validateAssessmentPence(assessment, contractValue));
      const values = calculateAssessmentCellValues({
        cumulativeAssessmentPence: Number.isSafeInteger(assessment) ? assessment : actualPreviousPence,
        previousCumulativePct,
        previousValuePence,
        previousCertifiedPence: actualPreviousPence,
        contractValue,
      });
      const movementPence = Math.round(values.thisCertificateValue * 100);
      const moved = movementPence !== 0;
      const correctionReason = movementPence < 0 ? progressCorrectionReasonForCell(progress, indexedCell.plotKey, indexedCell.stageKey) : '';
      if (movementPence < 0 && !correctionReason) errors.push("A correction reason is required to reduce previously certified value.");
      if (codes && !indexedCell.costCodeKey && moved) errors.push(measured.attributionMessage(indexedCell).replace(/^[^:]+: /, ''));
      errors.push(...evidenceErrors(moved));
      if (errors.length) progressErrors.push(`${indexedCell.plotLabel} / ${indexedCell.stageLabel}: ${errors.join(" ")}`);
      cells.push({
        ...identity,
        contractValue,
        ...values,
        ...extra,
        ...disclose(values, moved, { basisDisclosure: false }),
        ...(correctionReason ? { correctionReason } : {}),
      });
      continue;
    }
    if (extended && entry && entry.thisCertificateQuantity != null && Number(entry.thisCertificateQuantity)) {
      progressErrors.push(`${indexedCell.plotLabel} / ${indexedCell.stageLabel}: this work is valued by percentage complete, not by quantity.`);
    }
    const thisCertificatePct = progressPctForCell(
      progress,
      indexedCell.plotKey,
      indexedCell.stageKey
    );
    const previousCumulativePct = previousCumulativeForCell(
      lockedCertificates,
      indexedCell.plotKey,
      indexedCell.stageKey
    );
    const validation = validateThisCertificatePct(
      previousCumulativePct,
      thisCertificatePct
    );
    const correctionReason = validation.pct < 0
      ? progressCorrectionReasonForCell(progress, indexedCell.plotKey, indexedCell.stageKey)
      : '';
    if (validation.pct < 0 && !correctionReason) {
      validation.errors.push("A correction reason is required to reduce previously certified progress.");
      validation.valid = false;
    }
    if (codes && !indexedCell.costCodeKey && validation.pct !== 0) {
      validation.errors.push(measured.attributionMessage(indexedCell).replace(/^[^:]+: /, ''));
      validation.valid = false;
    }
    const blocked = evidenceErrors(validation.pct !== 0);
    if (blocked.length) {
      validation.errors.push(...blocked);
      validation.valid = false;
    }
    if (!validation.valid) {
      progressErrors.push(
        `${indexedCell.plotLabel} / ${indexedCell.stageLabel}: ${validation.errors.join(" ")}`
      );
    }
    const values = applyCumulativeEntitlement(calculateCertificateCellValues({
      previousCumulativePct,
      thisCertificatePct: validation.pct,
      contractValue: indexedCell.contractValue,
    }), {
      moved: validation.pct !== 0,
      previousCertifiedValue: validation.pct !== 0 && trusted ? evidence.previousCertifiedValue : null,
    });
    cells.push({
      ...identity,
      contractValue: roundMoney(indexedCell.contractValue),
      ...values,
      ...extra,
      ...disclose(values, validation.pct !== 0),
      // Frozen with the certificate snapshot as correction evidence.
      ...(correctionReason ? { correctionReason } : {}),
    });
  }

  // PO-001 Slice 4: ordered certification per cost code stays within that code's formal
  // order-line scope, whatever the matrix says or any accepted variance. Additional scope
  // is certified through the Variation Account. Only an increase can breach the bound.
  // Cumulative is the actual certified position: moving work at its new cumulative
  // entitlement, unmoved work at the value actually certified (never a revised entitlement),
  // and certified work under its historical cost code.
  if (codes) {
    const byCode = new Map();
    for (const cell of cells) {
      if (!cell.costCodeKey) continue;
      byCode.set(cell.costCodeKey, (byCode.get(cell.costCodeKey) || 0) + Math.round(Number(cell.thisCertificateValue || 0) * 100));
    }
    for (const [key, movement] of byCode) {
      const code = codes.get(key);
      const cumulative = scopeCumulativePence.get(key) || 0;
      if (code && movement > 0 && cumulative > code.orderPence) {
        progressErrors.push(`Cost code ${code.costCodeSnapshot}: ordered work certified to date (£${(cumulative / 100).toFixed(2)}) would exceed the formal order scope of £${(code.orderPence / 100).toFixed(2)} for this code. Certify additional scope through the Variation Account.`);
      }
    }
  }

  for (const entry of listProgressEntries(progress)) {
    const plotKey = normalizePlotKey(entry.plotId || entry.plotKey);
    const stageKey = normalizeStageKey(entry.stageKey || entry.stageId);
    if (!plotKey || !stageKey) continue;
    const exists = valuationCells.some(
      (cell) => cell.plotKey === plotKey && cell.stageKey === stageKey
    );
    if (!exists) {
      progressErrors.push(
        `Progress cell ${plotKey} / ${stageKey} is not in the current order matrix.`
      );
    }
  }

  if (progressErrors.length) {
    return { ok: false, errors: progressErrors, cells };
  }

  const totals = buildCertificateWorksTotals(cells, {
    commercialLines,
    vatRate: rates.vatRate,
    retentionRate: rates.retentionRate,
    ...retentionPosition,
  });
  if (variationOnlyConfirmation) {
    totals.previousCertified = retentionPosition.previousGross;
    totals.certifiedToDate = roundMoney(retentionPosition.previousGross + totals.grossWorksThisCertificate);
  }

  if (totals.retentionErrors.length) {
    return { ok: false, errors: totals.retentionErrors, cells, totals };
  }

  return {
    ok: true,
    errors: [],
    cells,
    totals,
    indexed,
    extended,
    roundingVersion: CURRENT_ROUNDING_VERSION,
  };
}

function buildValuationSnapshot({
  matrix,
  variationOnlyConfirmation = null,
  progress,
  commercialLines,
  lockedCertificates,
  pos,
  capturedAt,
  valuationContext = null,
}) {
  const live = buildLiveValuation({
    matrix,
    variationOnlyConfirmation,
    progress,
    commercialLines,
    lockedCertificates,
    pos,
    valuationContext,
  });
  if (!live.ok) return live;

  return {
    ok: true,
    snapshot: {
      snapshotVersion: VALUATION_SNAPSHOT_VERSION,
      capturedAt: capturedAt || new Date().toISOString(),
      matrixId: matrix?.id || null,
      matrixVersion: matrix?.version ?? null,
      ...(variationOnlyConfirmation ? {valuationBasis:'variation_only',variationOnlyConfirmation} : {}),
      // PO-001 Slice 4: contractual valuations freeze their matrix model and rounding version.
      ...(live.extended ? { valuationModel: measured.isMixedMatrix(matrix) ? measured.MIXED_VALUATION_MODEL : 1 } : {}),
      roundingVersion: live.roundingVersion,
      totals: live.totals,
      cells: live.cells,
    },
    totals: live.totals,
    cells: live.cells,
  };
}

module.exports = {
  progressAssessmentForCell,
  EVIDENCE,
  priorCertifiedEvidence,
  extractPoVatRate,
  extractPoRetentionRate,
  getPackageVatAndRetentionRates,
  listProgressEntries,
  progressPctForCell,
  progressCorrectionReasonForCell,
  progressQuantityForCell,
  previousCumulativeForCell,
  sumValueInclusionLines,
  sumRecoverySignedLines,
  cumulativeRetentionPosition,
  calculateRetentionMovement,
  buildCertificateWorksTotals,
  buildLiveValuation,
  buildValuationSnapshot,
};
