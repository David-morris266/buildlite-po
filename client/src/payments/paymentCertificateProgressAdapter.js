/**
 * BL-030C — Convert positional UI cell keys to stable server progress identity.
 *
 * UI may render by plotIndex::stageIndex. Server payloads must use plotId + stageKey.
 */

import {
  buildStableCellId,
  getProgressPctByStableIdentity,
  indexMatrixForCertificates,
  looksLikePositionalCellKey,
  normalizePlotKey,
  normalizeStageKey,
  parsePositionalCellKey,
  parseStableCellId,
  positionalKeyToStable,
  progressUsesStableIdentity,
  snapshotCellForIdentity,
} from './paymentCertificateCellIdentity';
import { roundPct } from './paymentCertificateCalculations';
import { cellVisualState, groupItemRows, ITEM_PLOT_PREFIX, progressQuantity } from './measuredValuationClient';

export {
  buildStableCellId,
  getProgressPctByStableIdentity,
  looksLikePositionalCellKey,
  positionalKeyToStable,
  progressUsesStableIdentity,
  snapshotCellForIdentity,
};

function readThisCertificatePct(value) {
  const pct = Number.parseFloat(String(value?.thisCertificatePct ?? value));
  return Number.isFinite(pct) ? pct : 0;
}

// PO-001 Slice 2: the QS reason stored with a negative (correction) movement.
export function getProgressCorrectionReasonByStableIdentity(progress, plotId, stageKey) {
  const plotKey = normalizePlotKey(plotId);
  const stage = normalizeStageKey(stageKey);
  if (!plotKey || !stage || !progress || typeof progress !== 'object') return '';
  const direct = progress[buildStableCellId(plotKey, stage)];
  if (direct && typeof direct === 'object') return String(direct.correctionReason || '').trim();
  for (const entry of Object.values(progress)) {
    if (!entry || typeof entry !== 'object') continue;
    if (normalizePlotKey(entry.plotId || entry.plotKey) === plotKey && normalizeStageKey(entry.stageKey || entry.stageId) === stage) {
      return String(entry.correctionReason || '').trim();
    }
  }
  return '';
}

// Valhalla UAT (S0019): a percentage item's exact cumulative assessment in integer pence.
function readAssessmentPence(value) {
  if (!value || typeof value !== 'object' || value.cumulativeAssessmentPence == null || value.cumulativeAssessmentPence === '') return null;
  const pence = Number(value.cumulativeAssessmentPence);
  return Number.isSafeInteger(pence) ? pence : null;
}

function assessmentByStableIdentity(progress, plotId, stageKey) {
  const plotKey = normalizePlotKey(plotId);
  const stage = normalizeStageKey(stageKey);
  if (!plotKey || !stage || !progress || typeof progress !== 'object') return null;
  const direct = progress[buildStableCellId(plotKey, stage)];
  if (direct && typeof direct === 'object') return readAssessmentPence(direct);
  const entry = Object.values(progress).find((item) => item && typeof item === 'object'
    && normalizePlotKey(item.plotId || item.plotKey) === plotKey && normalizeStageKey(item.stageKey || item.stageId) === stage);
  return readAssessmentPence(entry);
}

function assessmentEntry(plotId, stageKey, pence, reason) {
  return { plotId, stageKey, cumulativeAssessmentPence: pence, ...(reason ? { correctionReason: reason } : {}) };
}

function readThisCertificateQuantity(value) {
  if (!value || typeof value !== 'object' || value.thisCertificateQuantity == null || value.thisCertificateQuantity === '') return null;
  const quantity = Number(value.thisCertificateQuantity);
  return Number.isFinite(quantity) ? Math.round((quantity + Number.EPSILON) * 1000) / 1000 : null;
}

function quantityEntry(plotId, stageKey, quantity, reason) {
  return {
    plotId,
    stageKey,
    thisCertificateQuantity: quantity,
    ...(quantity < 0 && reason ? { correctionReason: reason } : {}),
  };
}

function progressEntry(plotId, stageKey, pct, reason) {
  return {
    plotId,
    stageKey,
    thisCertificatePct: pct,
    ...(pct < 0 && reason ? { correctionReason: reason } : {}),
  };
}

export function resolveCurrentCertificateMatrix(matrixResolution) {
  if (!matrixResolution?.ready) {
    return {
      ok: false,
      errors: [
        matrixResolution?.error?.message ||
          'Unable to save progress because the order matrix is not loaded.',
      ],
      matrix: null,
    };
  }
  if (!matrixResolution.matrix) {
    return {
      ok: false,
      errors: ['A plot-stage order matrix is required to save certificate progress.'],
      matrix: null,
    };
  }
  const indexed = indexMatrixForCertificates(matrixResolution.matrix);
  if (!indexed.ok) {
    return { ok: false, errors: indexed.errors, matrix: null };
  }
  return { ok: true, errors: [], matrix: matrixResolution.matrix, indexed };
}

/**
 * Merge a positional UI patch onto existing (usually stable) progress using the
 * current authoritative matrix. Removed matrix cells are dropped from drafts.
 */
export function applyPositionalProgressPatch(existingProgress, positionalPatch, matrix) {
  const indexed = indexMatrixForCertificates(matrix);
  if (!indexed.ok) {
    return { ok: false, errors: indexed.errors };
  }

  const next = {};
  for (const cell of indexed.cells) {
    if (cell.basis === 'quantity') {
      const quantity = progressQuantity(existingProgress, cell.plotKey, cell.stageKey);
      if (quantity !== 0) {
        next[cell.cellId] = quantityEntry(cell.plotId, cell.stageKey, quantity,
          getProgressCorrectionReasonByStableIdentity(existingProgress, cell.plotId, cell.stageKey));
      }
      continue;
    }
    if (cell.basis === 'percent') {
      const pence = assessmentByStableIdentity(existingProgress, cell.plotId, cell.stageKey);
      if (pence != null) {
        next[cell.cellId] = assessmentEntry(cell.plotId, cell.stageKey, pence,
          getProgressCorrectionReasonByStableIdentity(existingProgress, cell.plotId, cell.stageKey));
        continue;
      }
    }
    const pct = getProgressPctByStableIdentity(
      existingProgress,
      cell.plotId,
      cell.stageKey
    );
    if (pct !== 0) {
      next[cell.cellId] = progressEntry(
        cell.plotId,
        cell.stageKey,
        pct,
        getProgressCorrectionReasonByStableIdentity(existingProgress, cell.plotId, cell.stageKey)
      );
    }
  }

  const cellsById = new Map(indexed.cells.map((cell) => [cell.cellId, cell]));
  for (const [cellKey, value] of Object.entries(positionalPatch || {})) {
    // PO-001 Slice 4: measured items (and any cell) may be patched by stable cell id.
    const stableCell = looksLikePositionalCellKey(cellKey) ? null : cellsById.get(cellKey);
    if (!stableCell && !looksLikePositionalCellKey(cellKey)) {
      return { ok: false, errors: [`Progress cell ${cellKey} is not in the current order matrix.`] };
    }
    const mapped = stableCell
      ? { ok: true, plotId: stableCell.plotId, stageKey: stableCell.stageKey, cellId: stableCell.cellId }
      : positionalKeyToStable(cellKey, matrix);
    if (!mapped.ok) {
      return mapped;
    }
    if (stableCell?.basis === 'quantity') {
      const quantity = readThisCertificateQuantity(value);
      if (!quantity) delete next[mapped.cellId];
      else next[mapped.cellId] = quantityEntry(mapped.plotId, mapped.stageKey, quantity, String(value?.correctionReason || '').trim());
      continue;
    }
    if (stableCell?.basis === 'percent' && readAssessmentPence(value) != null) {
      next[mapped.cellId] = assessmentEntry(mapped.plotId, mapped.stageKey, readAssessmentPence(value), String(value?.correctionReason || '').trim());
      continue;
    }
    const pct = readThisCertificatePct(value);
    if (!pct) {
      delete next[mapped.cellId];
    } else {
      next[mapped.cellId] = progressEntry(
        mapped.plotId,
        mapped.stageKey,
        pct,
        String(value?.correctionReason || '').trim()
      );
    }
  }

  return { ok: true, progress: next };
}

export function toServerProgress(uiProgress, matrix) {
  return applyPositionalProgressPatch({}, uiProgress, matrix);
}

export function getUiCellProgress(certificate, cellKey, matrix = null) {
  const direct = certificate?.progress?.[cellKey]?.thisCertificatePct;
  if (
    direct != null &&
    (!progressUsesStableIdentity(certificate?.progress) || !matrix)
  ) {
    return direct ?? 0;
  }

  if (matrix && looksLikePositionalCellKey(cellKey)) {
    const mapped = positionalKeyToStable(cellKey, matrix);
    if (mapped.ok) {
      return getProgressPctByStableIdentity(
        certificate?.progress,
        mapped.plotId,
        mapped.stageKey
      );
    }
  }

  return direct ?? 0;
}

export function getPriorThisCertificatePct(priorCertificate, plotId, stageKey) {
  const snapshotCell = snapshotCellForIdentity(
    priorCertificate?.valuationSnapshot,
    plotId,
    stageKey
  );
  if (snapshotCell) {
    const pct = Number(snapshotCell.thisCertificatePct);
    return Number.isFinite(pct) ? pct : 0;
  }
  return getProgressPctByStableIdentity(priorCertificate?.progress, plotId, stageKey);
}

export function sumPreviousStableProgress(priorCertificates, plotId, stageKey) {
  let cumulativePct = 0;
  let lastCertNumber = null;

  for (const priorCert of priorCertificates) {
    const pct = getPriorThisCertificatePct(priorCert, plotId, stageKey);
    // Signed history: locked corrections reduce the carried-forward position.
    if (pct !== 0) {
      cumulativePct = roundPct(Math.min(100, Math.max(0, cumulativePct + pct)));
      lastCertNumber = priorCert.certificateNumber;
    }
  }

  return {
    previousCumulativePct: cumulativePct,
    previousCertificateNumber: lastCertNumber,
  };
}

export function resolveStableIdentityForUiCell(cellKey, matrix, plotId = null, stageKey = null) {
  if (plotId && stageKey) {
    const normalizedPlot = normalizePlotKey(plotId);
    const normalizedStage = normalizeStageKey(stageKey);
    return {
      ok: true,
      plotId: normalizedPlot,
      stageKey: normalizedStage,
      cellId: buildStableCellId(normalizedPlot, normalizedStage),
    };
  }
  if (looksLikePositionalCellKey(cellKey)) {
    if (!matrix) {
      return { ok: false, errors: ['Order matrix is required for stable cell identity.'] };
    }
    return positionalKeyToStable(cellKey, matrix);
  }
  const parsed = parseStableCellId(cellKey);
  if (parsed) {
    return {
      ok: true,
      plotId: parsed.plotKey,
      stageKey: parsed.stageKey,
      cellId: cellKey,
    };
  }
  if (!matrix) {
    return { ok: false, errors: ['Order matrix is required for stable cell identity.'] };
  }
  return positionalKeyToStable(cellKey, matrix);
}

/**
 * Historical locked grid from valuationSnapshot. Live matrix must not rewrite this.
 */
export function buildValuationGridFromSnapshot(certificate, selectedKeys = new Set()) {
  const allCells = Array.isArray(certificate?.valuationSnapshot?.cells)
    ? certificate.valuationSnapshot.cells
    : [];
  if (!allCells.length) return null;
  // PO-001 Slice 4: measured non-plot items are frozen alongside plot cells; they are
  // shown beneath the plot grid rather than as artificial plots.
  const isItemCell = (cell) => cell.rowKind === 'item' || normalizePlotKey(cell.plotId || cell.plotKey).startsWith(ITEM_PLOT_PREFIX);
  const cells = allCells.filter((cell) => !isItemCell(cell));
  const itemCells = allCells.filter(isItemCell).map((cell) => {
    const quantity = cell.basis === 'quantity';
    const cellId = cell.cellId || buildStableCellId(normalizePlotKey(cell.plotId || cell.plotKey), normalizeStageKey(cell.stageKey));
    const plotKey = normalizePlotKey(cell.plotId || cell.plotKey);
    return {
      ...cell,
      cellKey: cellId,
      cellId,
      plotKey,
      itemId: cell.itemId || plotKey.slice(ITEM_PLOT_PREFIX.length),
      plotIndex: null,
      stageIndex: null,
      plotLabel: String(cell.plotLabel || plotKey).trim(),
      stageLabel: String(cell.stageLabel || cell.stageKey || '').trim(),
      contractValue: Number(cell.contractValue) || 0,
      previousCumulativePct: Number(cell.previousCumulativePct) || 0,
      thisCertificatePct: Number(cell.thisCertificatePct) || 0,
      cumulativePct: Number(cell.cumulativePct) || 0,
      previousValue: Number(cell.previousValue) || 0,
      thisCertificateValue: Number(cell.thisCertificateValue) || 0,
      certifiedToDateValue: Number(cell.certifiedToDateValue) || 0,
      remainingValue: Number(cell.remainingValue) || 0,
      correctionReason: String(cell.correctionReason || '').trim(),
      errors: [],
      valid: true,
      editable: false,
      selected: selectedKeys.has(cellId),
      snapshotCell: true,
      visualState: quantity
        ? cellVisualState({ thisCertificatePct: Number(cell.thisCertificateQuantity) || 0, previousCumulativePct: Number(cell.previousQuantity) || 0,
            complete: (Number(cell.previousQuantity) || 0) >= (Number(cell.contractQuantity) || Infinity) })
        : cellVisualState({ thisCertificatePct: Number(cell.thisCertificatePct) || 0, previousCumulativePct: Number(cell.previousCumulativePct) || 0 }),
    };
  });

  const stageOrder = [];
  const seenStages = new Set();
  const plotOrder = [];
  const plots = new Map();

  cells.forEach((cell) => {
    const plotKey = normalizePlotKey(cell.plotId || cell.plotKey);
    const stageKey = normalizeStageKey(cell.stageKey);
    const stageLabel = String(cell.stageLabel || cell.stageKey || '').trim() || stageKey;
    if (stageKey && !seenStages.has(stageKey)) {
      seenStages.add(stageKey);
      stageOrder.push(stageLabel);
    }
    if (!plots.has(plotKey)) {
      plots.set(plotKey, {
        plotKey,
        plotLabel: String(cell.plotLabel || plotKey).trim() || plotKey,
        houseType: cell.houseType || '',
        cells: [],
      });
      plotOrder.push(plotKey);
    }
  });

  const rows = plotOrder.map((plotKey, plotIndex) => {
    const plot = plots.get(plotKey);
    const plotCells = cells.filter(
      (cell) => normalizePlotKey(cell.plotId || cell.plotKey) === plotKey
    );
    const mappedCells = plotCells.map((cell, stageIndex) => {
      const cellId =
        cell.cellId ||
        buildStableCellId(
          normalizePlotKey(cell.plotId || cell.plotKey),
          normalizeStageKey(cell.stageKey)
        );
      const previousCumulativePct = Number(cell.previousCumulativePct) || 0;
      const thisCertificatePct = Number(cell.thisCertificatePct) || 0;
      const cumulativePct = Number(cell.cumulativePct) || previousCumulativePct + thisCertificatePct;
      return {
        cellKey: cellId,
        plotIndex,
        stageIndex,
        plotLabel: plot.plotLabel,
        houseType: plot.houseType,
        stageLabel: String(cell.stageLabel || cell.stageKey || '').trim(),
        contractValue: Number(cell.contractValue) || 0,
        previousCumulativePct,
        previousCertificateNumber: null,
        thisCertificatePct,
        cumulativePct,
        previousValue: Number(cell.previousValue) || 0,
        thisCertificateValue: Number(cell.thisCertificateValue) || 0,
        certifiedToDateValue: Number(cell.certifiedToDateValue) || 0,
        remainingValue: Number(cell.remainingValue) || 0,
        correctionReason: String(cell.correctionReason || '').trim(),
        errors: [],
        valid: true,
        editable: false,
        selected: selectedKeys.has(cellId),
        visualState: cellVisualState({ cumulativePct, thisCertificatePct, previousCumulativePct }),
        snapshotCell: true,
      };
    });

    return {
      plotIndex,
      plotLabel: plot.plotLabel,
      houseType: plot.houseType,
      cells: mappedCells,
    };
  });

  const plotCells = rows.flatMap((row) => row.cells);
  return {
    stages: stageOrder,
    rows,
    plotCells,
    items: groupItemRows(itemCells),
    cells: [...plotCells, ...itemCells],
    fromValuationSnapshot: true,
  };
}

export function parsePositionalCellKeySafe(cellKey) {
  return parsePositionalCellKey(cellKey);
}
