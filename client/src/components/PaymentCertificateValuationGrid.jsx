import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCellKey,
  buildCertificateValuationGrid,
  calculateCertificateCellValues,
  formatMoneyLabel,
  formatPctLabel,
  getPreviousCertificationDetails,
  PROGRESS_PRESETS,
  validateProgressToDatePct,
  getCellVisualState,
} from '../payments/paymentCertificateProgress';
import { entitlementMovementValue } from '../payments/measuredValuationClient';
import PriorEvidenceNotices from './PriorEvidenceNotices';
import MeasuredItemsValuation from './MeasuredItemsValuation';

function formatCompactCumulative(cumulativePct) {
  if (cumulativePct >= 100) return '100% ✓';
  if (cumulativePct <= 0) return '—';
  return formatPctLabel(cumulativePct);
}

// PO-001 Slice 4 (usability B): a changed cell shows this certificate's movement value,
// not the full stage value.
function formatSignedMovement(value) {
  const n = Number(value) || 0;
  return `${n > 0 ? '+' : '−'}${formatMoneyLabel(Math.abs(n))}`;
}

// PO-001 Slice 4 (usability A): colour is never the only signal.
function ValuationLegend() {
  return (
    <ul className="po-cert-grid__legend" aria-label="Valuation cell key">
      <li><span className="po-cert-grid__legend-swatch po-cert-grid__cell--previous" aria-hidden="true" />Previously certified</li>
      <li><span className="po-cert-grid__legend-swatch po-cert-grid__cell--current" aria-hidden="true">+</span>This certificate</li>
      <li><span className="po-cert-grid__legend-swatch po-cert-grid__cell--correction" aria-hidden="true">↓</span>Correction</li>
      <li><span className="po-cert-grid__legend-swatch po-cert-grid__cell--complete" aria-hidden="true">✓</span>Complete (100%)</li>
      <li><span className="po-cert-grid__legend-swatch po-cert-grid__cell--idle" aria-hidden="true" />Not yet certified</li>
    </ul>
  );
}

function buildSelectionSummary(selectedKeys, cellMap) {
  if (!selectedKeys.size) return null;

  let contractValue = 0;
  let thisCertificate = 0;
  let cumulativeTotal = 0;

  selectedKeys.forEach((cellKey) => {
    const cell = cellMap.get(cellKey);
    if (!cell) return;
    contractValue += cell.contractValue;
    thisCertificate += cell.thisCertificateValue;
    cumulativeTotal += cell.cumulativePct;
  });

  return {
    count: selectedKeys.size,
    contractValue,
    thisCertificate,
    averageProgress: cumulativeTotal / selectedKeys.size,
  };
}

function FloatingToolbar({
  visible,
  style,
  onMarkComplete,
  onSetPercentage,
  onClearSelection,
  customPct,
  onCustomPctChange,
  onApplyCustomPct,
  showCustomPct,
  onToggleCustomPct,
}) {
  if (!visible) return null;

  return (
    <div
      className="po-cert-grid__toolbar po-cert-grid__toolbar--floating"
      style={style}
      role="toolbar"
      aria-label="Bulk progress actions"
    >
      <button type="button" className="po-cert-grid__toolbar-btn" onClick={onMarkComplete}>
        Set 100%
      </button>
      <button type="button" className="po-cert-grid__toolbar-btn" onClick={onToggleCustomPct}>
        Set %
      </button>
      <button type="button" className="po-cert-grid__toolbar-btn" onClick={onClearSelection}>
        Clear
      </button>

      {showCustomPct ? (
        <div className="po-cert-grid__toolbar-custom">
          <div className="po-cert-grid__chips" role="group" aria-label="Progress presets">
            {PROGRESS_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="po-cert-grid__chip"
                onClick={() => onSetPercentage(preset)}
              >
                {preset}%
              </button>
            ))}
          </div>
          <div className="po-cert-grid__custom-row">
            <input
              className="input po-cert-grid__custom-input"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={customPct}
              onChange={(event) => onCustomPctChange(event.target.value)}
              aria-label="Custom percentage"
            />
            <button type="button" className="po-list-btn-secondary" onClick={onApplyCustomPct}>
              Apply
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SelectionStatusBar({ summary }) {
  if (!summary) {
    return (
      <footer className="po-cert-grid__status-bar" aria-live="polite">
        <span className="po-cert-grid__status-item po-cert-grid__status-item--muted">
          No cells selected
        </span>
      </footer>
    );
  }

  return (
    <footer className="po-cert-grid__status-bar" aria-live="polite">
      <div className="po-cert-grid__status-item">
        <span className="po-cert-grid__status-label">Selected Cells</span>
        <strong>{summary.count}</strong>
      </div>
      <div className="po-cert-grid__status-item">
        <span className="po-cert-grid__status-label">Contract Value</span>
        <strong>{formatMoneyLabel(summary.contractValue)}</strong>
      </div>
      <div className="po-cert-grid__status-item">
        <span className="po-cert-grid__status-label">This Certificate</span>
        <strong>{formatMoneyLabel(summary.thisCertificate)}</strong>
      </div>
      <div className="po-cert-grid__status-item">
        <span className="po-cert-grid__status-label">Average Progress</span>
        <strong>{formatPctLabel(summary.averageProgress)}</strong>
      </div>
    </footer>
  );
}

function ValuationCell({
  cell,
  errors,
  visualState,
  cellRef,
  onSelect,
  onShiftSelect,
  onOpenPanel,
  onDragEnter,
  onMouseDown,
}) {
  return (
    <td
      ref={cellRef}
      className={`po-cert-grid__cell po-cert-grid__cell--${visualState}${
        cell.selected ? ' po-cert-grid__cell--selected' : ''
      }`}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        onMouseDown?.(cell.cellKey, event);
      }}
      onMouseEnter={() => onDragEnter?.(cell.cellKey)}
      onClick={(event) => {
        if (event.shiftKey) onShiftSelect?.(cell.cellKey);
        else onSelect?.(cell.cellKey);
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        onOpenPanel?.(cell.cellKey);
      }}
      aria-selected={cell.selected || undefined}
      title={`${cell.plotLabel} · ${cell.stageLabel} · ${formatCompactCumulative(cell.cumulativePct)}${
        cell.thisCertificatePct
          ? ` · this certificate ${cell.thisCertificatePct > 0 ? '+' : ''}${formatPctLabel(cell.thisCertificatePct)} (${formatSignedMovement(cell.thisCertificateValue)})`
          : cell.previousCumulativePct > 0 ? ` · previously certified ${formatPctLabel(cell.previousCumulativePct)}` : ''
      } · stage value ${formatMoneyLabel(cell.contractValue)}`}
    >
      <div className="po-cert-grid__cell-compact">
        <span className="po-cert-grid__cell-pct">
          {formatCompactCumulative(cell.cumulativePct)}
        </span>
        {cell.thisCertificatePct ? (
          <span className={`po-cert-grid__cell-movement po-cert-grid__cell-movement--${cell.thisCertificatePct < 0 ? 'correction' : 'current'}`}>
            {formatSignedMovement(cell.thisCertificateValue)}
          </span>
        ) : (
          <span className="po-cert-grid__cell-contract">
            {formatMoneyLabel(cell.contractValue)}
          </span>
        )}
        <span className="po-cert-grid__cell-indicators" aria-hidden="true">
          {errors.length ? (
            <span className="po-cert-grid__cell-indicator po-cert-grid__cell-indicator--warning">
              !
            </span>
          ) : null}
          {cell.thisCertificatePct > 0 ? (
            <span className="po-cert-grid__cell-indicator po-cert-grid__cell-indicator--current">+</span>
          ) : null}
          {cell.thisCertificatePct < 0 ? (
            <span
              className="po-cert-grid__cell-indicator po-cert-grid__cell-indicator--correction"
              title={`Correction ${formatPctLabel(cell.thisCertificatePct)}`}
            >
              ↓
            </span>
          ) : null}
        </span>
      </div>
    </td>
  );
}

// PO-001 Slice 2: correcting previously overstated progress within the ordinary
// progress-to-date entry. The QS states the revised cumulative position; BuildLite
// shows the resulting movement and credit and requires a reason before saving.
function ProgressCorrection({ cell, revisedPct, editable, onApply, onCancel }) {
  const [reason, setReason] = useState(cell.correctionReason || '');
  const raw = calculateCertificateCellValues({
    previousCumulativePct: cell.previousCumulativePct,
    thisCertificatePct: revisedPct - cell.previousCumulativePct,
    contractValue: cell.contractValue,
  });
  const values = { ...raw, thisCertificateValue: entitlementMovementValue(cell, raw, raw.thisCertificatePct !== 0) };
  const saved =
    Math.abs(values.thisCertificatePct - cell.thisCertificatePct) < 0.005 &&
    reason.trim() === (cell.correctionReason || '');
  return (
    <section className="po-cert-grid__correction" aria-label="Progress correction">
      <p className="po-cert-grid__correction-title">Progress correction</p>
      <div className="po-cert-grid__detail-row">
        <span>Previous cumulative</span>
        <strong>{formatPctLabel(cell.previousCumulativePct)}</strong>
      </div>
      <div className="po-cert-grid__detail-row">
        <span>Current correction</span>
        <strong>{formatPctLabel(values.thisCertificatePct)}</strong>
      </div>
      <div className="po-cert-grid__detail-row">
        <span>Revised cumulative</span>
        <strong>{formatPctLabel(values.cumulativePct)}</strong>
      </div>
      <div className="po-cert-grid__detail-row">
        <span>Resulting credit</span>
        <strong>{formatMoneyLabel(values.thisCertificateValue)}</strong>
      </div>
      {editable ? (
        <>
          <label className="po-cert-grid__correction-label" htmlFor={`po-cert-correction-${cell.cellKey}`}>
            Reason for correction (required)
          </label>
          <textarea
            id={`po-cert-correction-${cell.cellKey}`}
            className="input po-cert-grid__correction-reason"
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className="po-cert-grid__correction-actions">
            <button
              type="button"
              className="po-list-btn-primary"
              disabled={!reason.trim() || saved}
              onClick={() => onApply(cell.cellKey, revisedPct, reason.trim())}
            >
              {saved ? 'Correction saved' : 'Apply correction'}
            </button>
            {!saved ? (
              <button type="button" className="po-list-btn-secondary" onClick={() => onCancel(cell.cellKey)}>
                Cancel
              </button>
            ) : null}
          </div>
        </>
      ) : cell.correctionReason ? (
        <p className="po-cert-grid__correction-recorded">Reason: {cell.correctionReason}</p>
      ) : null}
    </section>
  );
}

function ValuationDetailPanel({
  cell,
  editable,
  selectionCount,
  displayPct,
  errors,
  historyDetails,
  auditItems = [],
  onClose,
  onComplete,
  onPctChange,
  onPctCommit,
  onPctCancel,
  onCorrectionApply,
  panelInputRef,
}) {
  if (!cell) return null;
  const revisedPct = Number(displayPct);
  const showCorrection =
    !errors.length &&
    Number.isFinite(revisedPct) &&
    revisedPct < cell.previousCumulativePct - 0.005;

  const previousLabel = cell.previousCertificateNumber
    ? `Cert ${cell.previousCertificateNumber}`
    : '—';

  return (
    <aside
      className="po-cert-grid__detail-panel"
      role="complementary"
      aria-label="Stage details"
    >
      <header className="po-cert-grid__detail-header">
        <div>
          <p className="po-cert-grid__detail-eyebrow">Stage Details</p>
          <h4 className="po-cert-grid__detail-title">
            {cell.plotLabel} · {cell.stageLabel}
          </h4>
        </div>
        <button
          type="button"
          className="po-cert-grid__detail-close"
          onClick={onClose}
          aria-label="Close stage details panel"
        >
          ×
        </button>
      </header>

      {selectionCount > 1 ? (
        <p className="po-cert-grid__detail-selection-note">
          {selectionCount} cells selected — bulk actions apply to all selected cells.
        </p>
      ) : null}

      <div className="po-cert-grid__detail-compact">
        <div className="po-cert-grid__detail-row">
          <span>Contract Value</span>
          <strong>{formatMoneyLabel(cell.contractValue)}</strong>
        </div>
        <div className="po-cert-grid__detail-row">
          <span>
            Previous certified
            <em className="po-cert-grid__detail-muted"> · {previousLabel}</em>
          </span>
          <strong>{formatPctLabel(cell.previousCumulativePct)}</strong>
        </div>
        <div className="po-cert-grid__detail-row po-cert-grid__detail-row--entry">
          <span>Progress to date</span>
          {editable ? (
            <div className="po-cert-grid__detail-controls">
              <input
                id="po-cert-detail-pct"
                ref={panelInputRef}
                className="input po-cert-grid__detail-input"
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={displayPct === 0 ? '' : displayPct}
                onChange={(event) => onPctChange(cell.cellKey, event.target.value)}
                onBlur={(event) => {
                  if (event.relatedTarget?.closest?.('.po-cert-grid__detail-complete')) return;
                  onPctCommit(cell.cellKey, event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    onPctCommit(cell.cellKey, event.currentTarget.value);
                  }
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    onPctCancel(cell.cellKey);
                  }
                }}
                aria-label={`Progress to date percentage for ${cell.plotLabel} ${cell.stageLabel}`}
              />
              <span className="po-cert-grid__detail-input-suffix">%</span>
              <button
                type="button"
                className="po-cert-grid__detail-complete"
                onClick={() => onComplete(cell.cellKey)}
                disabled={cell.cumulativePct >= 100}
              >
                Set to 100%
              </button>
            </div>
          ) : (
            <strong>{formatPctLabel(cell.cumulativePct)}</strong>
          )}
        </div>
        <div className="po-cert-grid__detail-row">
          <span>Status</span>
          <span
            className={`po-cert-grid__detail-status po-cert-grid__detail-status--${
              cell.cumulativePct >= 100 ? 'complete' : cell.cumulativePct > 0 ? 'progress' : 'none'
            }`}
          >
            {cell.cumulativePct >= 100
              ? '✓ Complete'
              : cell.cumulativePct > 0
                ? `In progress · ${formatPctLabel(cell.cumulativePct)}`
                : 'Not started'}
          </span>
        </div>
        {errors.length ? (
          <ul className="po-cert-grid__detail-errors">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        ) : null}
        <PriorEvidenceNotices cell={cell} />
        {showCorrection ? (
          <ProgressCorrection
            key={`${cell.cellKey}:${revisedPct}`}
            cell={cell}
            revisedPct={revisedPct}
            editable={editable}
            onApply={onCorrectionApply}
            onCancel={onPctCancel}
          />
        ) : null}
        <div className="po-cert-grid__detail-row">
          <span>This certificate</span>
          <strong>{formatPctLabel(cell.thisCertificatePct)}</strong>
        </div>
        <div className="po-cert-grid__detail-row">
          <span>Certified to date</span>
          <strong>{formatPctLabel(cell.cumulativePct)}</strong>
        </div>

        <hr className="po-cert-grid__detail-divider" />

        <div className="po-cert-grid__detail-row">
          <span>Previous Value</span>
          <strong>{formatMoneyLabel(cell.previousValue)}</strong>
        </div>
        <div className="po-cert-grid__detail-row">
          <span>This Certificate</span>
          <strong>{formatMoneyLabel(cell.thisCertificateValue)}</strong>
        </div>
        <div className="po-cert-grid__detail-row">
          <span>Certified To Date</span>
          <strong>{formatMoneyLabel(cell.certifiedToDateValue)}</strong>
        </div>
        <div className="po-cert-grid__detail-row">
          <span>Remaining</span>
          <strong>{formatMoneyLabel(cell.remainingValue)}</strong>
        </div>
      </div>

      <details className="po-cert-grid__history-disclosure">
        <summary>History</summary>
        {auditItems.length ? (
          <ul className="po-cert-grid__history-list po-cert-grid__history-list--audit">
            {auditItems.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.label}</strong>
                <span>{entry.actor}</span>
                <span>
                  {entry.dateLabel}
                  {entry.timeLabel ? ` · ${entry.timeLabel}` : ''}
                </span>
                {entry.comment ? <p>{entry.comment}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {historyDetails?.length ? (
          <ul className="po-cert-grid__history-list">
            {historyDetails.map((item) => (
              <li key={item.cellKey}>
                <strong>
                  {item.cellKey === cell.cellKey
                    ? `Certificate ${item.previousCertificateNumber || '—'}`
                    : item.cellKey.replace('::', ' · stage ')}
                </strong>
                <span>
                  Previous {formatPctLabel(item.previousCumulativePct)}
                  {item.previousCertificateNumber
                    ? ` · Cert ${item.previousCertificateNumber}`
                    : ''}
                </span>
                {item.entries.length ? (
                  <ul>
                    {item.entries.map((entry) => (
                      <li key={`${item.cellKey}-${entry.certificateNumber}`}>
                        Certificate {entry.certificateNumber}:{' '}
                        {formatPctLabel(entry.thisCertificatePct)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="po-cert-grid__detail-muted">No previous progress recorded.</p>
                )}
              </li>
            ))}
          </ul>
        ) : !auditItems.length ? (
          <p className="po-cert-grid__detail-muted">No certificate history available.</p>
        ) : null}
      </details>

      <section className="po-cert-grid__detail-notes" aria-label="Commercial notes">
        <h5>Commercial Notes</h5>
        <p className="po-cert-grid__notes-placeholder">
          Notes will be available in a future sprint.
        </p>
      </section>
    </aside>
  );
}

export default function PaymentCertificateValuationGrid({
  orderKey,
  certificate,
  matrix,
  valuationGrid = null,
  developmentId,
  editable = true,
  auditItems = [],
  matrixReady = true,
  matrixLoadState = 'loaded',
  matrixError = null,
  onProgressChange,
}) {
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [anchorKey, setAnchorKey] = useState(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [showCustomPct, setShowCustomPct] = useState(false);
  const [customPct, setCustomPct] = useState('25');
  const [inputDrafts, setInputDrafts] = useState({});
  const [isDragging, setIsDragging] = useState(false);
  const [toolbarStyle, setToolbarStyle] = useState(null);
  const [bulkNotice, setBulkNotice] = useState('');
  const panelInputRef = useRef(null);
  const tableWrapRef = useRef(null);
  const cellRefs = useRef(new Map());

  const grid = useMemo(() => {
    if (valuationGrid?.fromValuationSnapshot) {
      return valuationGrid;
    }
    return buildCertificateValuationGrid(orderKey, certificate, matrix, selectedKeys, {
      developmentId,
      order: { orderKey, developmentId },
    });
  }, [
    orderKey,
    certificate,
    matrix,
    selectedKeys,
    developmentId,
    valuationGrid,
  ]);

  const panelCell =
    isPanelOpen && anchorKey
      ? grid?.cells.find((item) => item.cellKey === anchorKey) || null
      : null;

  const updateToolbarPosition = useCallback(() => {
    if (!selectedKeys.size || !anchorKey) {
      setToolbarStyle(null);
      return;
    }

    const wrap = tableWrapRef.current;
    const cellEl = cellRefs.current.get(anchorKey);
    if (!wrap || !cellEl) {
      setToolbarStyle(null);
      return;
    }

    const cellRect = cellEl.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const toolbarWidth = 320;
    const left = Math.min(
      Math.max(cellRect.left - wrapRect.left + wrap.scrollLeft, 8),
      wrap.clientWidth - toolbarWidth - 8
    );
    const top = cellRect.top - wrapRect.top + wrap.scrollTop - 44;

    setToolbarStyle({
      top: `${Math.max(top, 8)}px`,
      left: `${left}px`,
    });
  }, [selectedKeys, anchorKey]);

  useEffect(() => {
    updateToolbarPosition();
  }, [updateToolbarPosition, grid, showCustomPct]);

  useEffect(() => {
    const wrap = tableWrapRef.current;
    if (!wrap) return undefined;

    wrap.addEventListener('scroll', updateToolbarPosition);
    window.addEventListener('resize', updateToolbarPosition);
    return () => {
      wrap.removeEventListener('scroll', updateToolbarPosition);
      window.removeEventListener('resize', updateToolbarPosition);
    };
  }, [updateToolbarPosition]);

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setIsPanelOpen(false);
        setShowCustomPct(false);
      }
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, []);

  useEffect(() => {
    function handleMouseUp() {
      setIsDragging(false);
    }
    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (!selectedKeys.size || !grid) return;
      // Keys typed into a field (non-plot works, corrections) are not grid navigation.
      if (event.target?.closest?.('.po-cert-items, textarea, select')) return;
      const currentKey = anchorKey || [...selectedKeys][0];
      const cell = grid.cells.find((item) => item.cellKey === currentKey);
      if (!cell || cell.plotIndex == null) return;

      let nextPlot = cell.plotIndex;
      let nextStage = cell.stageIndex;

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        nextStage = Math.min((grid.stages.length || 1) - 1, nextStage + 1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        nextStage = Math.max(0, nextStage - 1);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        nextPlot = Math.min((grid.rows.length || 1) - 1, nextPlot + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        nextPlot = Math.max(0, nextPlot - 1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        setIsPanelOpen(true);
        window.requestAnimationFrame(() => {
          panelInputRef.current?.focus();
          panelInputRef.current?.select();
        });
        return;
      } else {
        return;
      }

      const nextKey = buildCellKey(nextPlot, nextStage);
      setSelectedKeys(new Set([nextKey]));
      setAnchorKey(nextKey);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [grid, selectedKeys, anchorKey, isPanelOpen]);

  if (!matrixReady) {
    return (
      <p className="po-cert-detail__matrix-lead" role="status">
        {matrixLoadState === 'error'
          ? matrixError?.message || 'Unable to load order matrix data. Please try again.'
          : 'Loading matrix data…'}
      </p>
    );
  }

  if (certificate?.status === 'locked' && certificate.valuationSnapshot?.valuationBasis === 'variation_only') {
    return <p className="po-cert-detail__matrix-lead">Frozen variation-only valuation: ordered works assessed at £0. No Order Matrix was used.</p>;
  }

  if (!grid) {
    return (
      <p className="po-cert-detail__matrix-lead">
        Import a plot × stage valuation matrix before recording certificate progress.
      </p>
    );
  }

  function cellMap() {
    const map = new Map();
    grid.cells.forEach((cell) => map.set(cell.cellKey, cell));
    return map;
  }

  function selectSingle(cellKey) {
    setSelectedKeys(new Set([cellKey]));
    setAnchorKey(cellKey);
  }

  function openPanel(cellKey) {
    setSelectedKeys(new Set([cellKey]));
    setAnchorKey(cellKey);
    setIsPanelOpen(true);
  }

  function selectRange(endKey) {
    if (!anchorKey) {
      selectSingle(endKey);
      return;
    }

    const map = cellMap();
    const start = map.get(anchorKey);
    const end = map.get(endKey);
    if (!start || !end || start.plotIndex == null || end.plotIndex == null) return;

    const plotMin = Math.min(start.plotIndex, end.plotIndex);
    const plotMax = Math.max(start.plotIndex, end.plotIndex);
    const stageMin = Math.min(start.stageIndex, end.stageIndex);
    const stageMax = Math.max(start.stageIndex, end.stageIndex);
    const next = new Set();

    grid.cells.forEach((cell) => {
      if (
        cell.plotIndex >= plotMin &&
        cell.plotIndex <= plotMax &&
        cell.stageIndex >= stageMin &&
        cell.stageIndex <= stageMax
      ) {
        next.add(cell.cellKey);
      }
    });

    setSelectedKeys(next);
  }

  function selectRow(plotIndex) {
    const next = new Set(
      grid.cells.filter((cell) => cell.plotIndex === plotIndex).map((cell) => cell.cellKey)
    );
    setSelectedKeys(next);
    setAnchorKey([...next][0] || null);
  }

  function selectColumn(stageIndex) {
    const next = new Set(
      grid.cells.filter((cell) => cell.stageIndex === stageIndex).map((cell) => cell.cellKey)
    );
    setSelectedKeys(next);
    setAnchorKey([...next][0] || null);
  }

  function saveProgressPatch(patch, displayPatch = null) {
    if (!patch || !Object.keys(patch).length) return;
    setInputDrafts((current) => {
      const next = { ...current };
      Object.entries(displayPatch || patch).forEach(([cellKey, value]) => {
        const pct = Number(value?.progressToDatePct ?? value?.thisCertificatePct);
        next[cellKey] = Number.isFinite(pct) ? pct : 0;
      });
      return next;
    });
    const result = onProgressChange?.(patch);
    Promise.resolve(result)
      .then((outcome) => {
        if (outcome?.ok === false) return;
        setInputDrafts((current) => {
          let changed = false;
          const next = { ...current };
          Object.keys(patch).forEach((cellKey) => {
            if (Object.prototype.hasOwnProperty.call(next, cellKey)) {
              delete next[cellKey];
              changed = true;
            }
          });
          return changed ? next : current;
        });
      })
      .catch(() => {
        /* Keep the typed draft; PaymentCertificateDetail surfaces the error. */
      });
  }

  function applyToSelection(updater, options = {}) {
    if (!editable || !selectedKeys.size) return;
    const patch = {};
    const map = cellMap();
    let reductions = 0;

    selectedKeys.forEach((cellKey) => {
      const cell = map.get(cellKey);
      if (!cell) return;
      const rawEntry = updater(cell);
      const validation = validateProgressToDatePct(
        cell.previousCumulativePct,
        rawEntry,
        options
      );
      // Bulk actions never reduce certified progress; a correction needs its own reason.
      if (validation.valid && !validation.isCorrection) {
        patch[cellKey] = { thisCertificatePct: validation.pct };
      } else if (validation.valid && validation.isCorrection) {
        reductions += 1;
      }
    });

    // PO-001 Slice 4 (usability C): quick actions never create ungoverned negatives.
    // Tell the QS where the governed correction is instead of skipping silently.
    setBulkNotice(
      reductions
        ? `${reductions} selected cell${reductions === 1 ? ' is' : 's are'} already certified above that value and ${
            reductions === 1 ? 'was' : 'were'
          } not changed. To reduce certified progress, open the cell (double-click or Enter) and record a correction with a reason in Stage Details.`
        : ''
    );

    saveProgressPatch(
      patch,
      Object.fromEntries(
        Object.keys(patch).map((cellKey) => [
          cellKey,
          {
            progressToDatePct:
              map.get(cellKey).previousCumulativePct + patch[cellKey].thisCertificatePct,
          },
        ])
      )
    );

    setShowCustomPct(false);
    setCustomPct('');
  }

  function handlePctChange(cellKey, rawValue) {
    setInputDrafts((current) => ({ ...current, [cellKey]: rawValue }));
  }

  function clearPctDraft(cellKey) {
    setInputDrafts((current) => {
      if (!Object.prototype.hasOwnProperty.call(current, cellKey)) return current;
      const next = { ...current };
      delete next[cellKey];
      return next;
    });
  }

  function commitPctDraft(cellKey, rawInput = inputDrafts[cellKey]) {
    const cell = cellMap().get(cellKey);
    if (!cell) return;
    const rawValue = rawInput;
    if (String(rawValue).trim() === '') {
      clearPctDraft(cellKey);
      return;
    }
    const validation = validateProgressToDatePct(
      cell.previousCumulativePct,
      rawValue
    );

    // A reduction below the previously certified position is held as a draft until
    // the QS gives a reason in the correction panel; ordinary progress saves at once.
    if (validation.valid && validation.isCorrection) {
      if (validation.pct === cell.thisCertificatePct) clearPctDraft(cellKey);
      return;
    }
    if (validation.valid) {
      saveProgressPatch(
        { [cellKey]: { thisCertificatePct: validation.pct } },
        { [cellKey]: { progressToDatePct: validation.cumulativePct } }
      );
    }
  }

  function applyCorrection(cellKey, revisedCumulativePct, correctionReason) {
    const cell = cellMap().get(cellKey);
    if (!cell || !correctionReason) return;
    const validation = validateProgressToDatePct(cell.previousCumulativePct, revisedCumulativePct);
    if (!validation.valid || !validation.isCorrection) return;
    saveProgressPatch(
      { [cellKey]: { thisCertificatePct: validation.pct, correctionReason } },
      { [cellKey]: { progressToDatePct: validation.cumulativePct } }
    );
  }

  function getCellPresentation(cell) {
    const draft = inputDrafts[cell.cellKey];
    const editingBlank = draft === '';
    const validation = editingBlank
      ? { valid: true, pct: cell.thisCertificatePct, errors: [] }
      : validateProgressToDatePct(
          cell.previousCumulativePct,
          draft ?? cell.cumulativePct
        );
    const displayPct = draft ?? cell.cumulativePct;
    const visualState = getCellVisualState({
      cumulativePct: cell.cumulativePct,
      thisCertificatePct: validation.valid ? validation.pct : displayPct,
      previousCumulativePct: cell.previousCumulativePct,
      hasError: !validation.valid,
      selected: false,
    });

    return {
      displayPct,
      errors: validation.errors,
      visualState,
    };
  }

  function handleDragStart(cellKey, event) {
    if (event.target.closest('input, button')) return;
    setIsDragging(true);
    selectSingle(cellKey);
  }

  function handleDragEnter(cellKey) {
    if (!isDragging) return;
    setSelectedKeys((current) => {
      const next = new Set(current);
      next.add(cellKey);
      return next;
    });
  }

  function closeDetailPanel() {
    setIsPanelOpen(false);
  }

  const map = cellMap();
  const selectionSummary = buildSelectionSummary(selectedKeys, map);
  const panelPresentation = panelCell ? getCellPresentation(panelCell) : null;
  const historyDetails =
    isPanelOpen && anchorKey
      ? getPreviousCertificationDetails(orderKey, certificate, [anchorKey], {
          order: { orderKey, developmentId },
          matrix,
        })
      : [];

  const hasPlotGrid = grid.rows.length > 0;

  return (
    <div className="po-cert-grid">
      {hasPlotGrid ? <ValuationLegend /> : null}
      {bulkNotice ? (
        <p className="po-cert-grid__bulk-notice" role="status">
          <span aria-hidden="true">↓ </span>
          {bulkNotice}
          <button type="button" className="po-cert-grid__bulk-notice-close" onClick={() => setBulkNotice('')} aria-label="Dismiss notice">
            ×
          </button>
        </p>
      ) : null}
      <div
        className={`po-cert-grid__layout${
          isPanelOpen ? ' po-cert-grid__layout--panel-open' : ''
        }`}
      >
        <div className="po-cert-grid__matrix-pane">
          {hasPlotGrid ? (
          <div className="po-cert-grid__table-wrap" ref={tableWrapRef}>
            <FloatingToolbar
              visible={editable && selectedKeys.size > 0}
              style={toolbarStyle}
              onMarkComplete={() =>
                applyToSelection(() => 100, { complete: true })
              }
              onSetPercentage={(pct) => {
                applyToSelection(() => pct);
              }}
              onClearSelection={() =>
                applyToSelection((cell) => cell.previousCumulativePct)
              }
              customPct={customPct}
              onCustomPctChange={setCustomPct}
              onApplyCustomPct={() => {
                applyToSelection(() => Number.parseFloat(customPct) || 0);
              }}
              showCustomPct={showCustomPct}
              onToggleCustomPct={() => setShowCustomPct((value) => !value)}
            />

            <table className="po-data-table po-cert-grid__table">
              <thead>
                <tr>
                  <th className="po-cert-grid__plot-header po-cert-grid__corner">
                    Plot / House Type
                  </th>
                  {grid.stages.map((stage, stageIndex) => (
                    <th key={stage} className="po-cert-grid__stage-header">
                      <button
                        type="button"
                        className="po-cert-grid__header-btn"
                        onClick={() => selectColumn(stageIndex)}
                      >
                        {stage}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((row) => (
                  <tr key={row.plotLabel}>
                    <th scope="row" className="po-cert-grid__plot-header">
                      <button
                        type="button"
                        className="po-cert-grid__header-btn"
                        onClick={() => selectRow(row.plotIndex)}
                      >
                        {row.plotLabel}
                      </button>
                    </th>
                    {row.cells.map((cell) => {
                      const presentation = getCellPresentation(cell);
                      return (
                        <ValuationCell
                          key={cell.cellKey}
                          cell={cell}
                          errors={presentation.errors}
                          visualState={presentation.visualState}
                          cellRef={(node) => {
                            if (node) cellRefs.current.set(cell.cellKey, node);
                            else cellRefs.current.delete(cell.cellKey);
                          }}
                          onSelect={(cellKey) => selectSingle(cellKey)}
                          onShiftSelect={(cellKey) => selectRange(cellKey)}
                          onOpenPanel={(cellKey) => openPanel(cellKey)}
                          onMouseDown={handleDragStart}
                          onDragEnter={handleDragEnter}
                        />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          ) : null}

          {hasPlotGrid ? <SelectionStatusBar summary={selectionSummary} /> : null}
          <MeasuredItemsValuation
            items={grid.items}
            editable={editable && certificate?.status === 'draft' && !grid.fromValuationSnapshot}
            onProgressChange={(patch) => onProgressChange?.(patch)}
          />
        </div>

        {panelCell && panelPresentation ? (
          <ValuationDetailPanel
            cell={panelCell}
            editable={editable && panelCell.editable}
            selectionCount={selectedKeys.size}
            displayPct={panelPresentation.displayPct}
            errors={panelPresentation.errors}
            historyDetails={historyDetails}
            auditItems={auditItems}
            onClose={closeDetailPanel}
            onComplete={(cellKey) => {
              const cell = cellMap().get(cellKey);
              if (!cell) return;
              const validation = validateProgressToDatePct(
                cell.previousCumulativePct,
                100,
                { complete: true }
              );
              if (!validation.valid) return;
              saveProgressPatch(
                { [cellKey]: { thisCertificatePct: validation.pct } },
                { [cellKey]: { progressToDatePct: validation.cumulativePct } }
              );
            }}
            onPctChange={handlePctChange}
            onPctCommit={commitPctDraft}
            onPctCancel={clearPctDraft}
            onCorrectionApply={applyCorrection}
            panelInputRef={panelInputRef}
          />
        ) : null}
      </div>
    </div>
  );
}
