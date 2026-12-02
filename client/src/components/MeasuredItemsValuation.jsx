import { useState } from 'react';
import { formatMoneyLabel, formatPctLabel, validateProgressToDatePct } from '../payments/paymentCertificateProgress';
import { calculateCertificateCellValues } from '../payments/paymentCertificateCalculations';
import PriorEvidenceNotices from './PriorEvidenceNotices';
import {
  ITEM_BASIS_LABELS,
  calculateQuantityValues,
  entitlementMovementValue,
  itemProgressPatch,
  roundQuantity,
  validateQuantityToDate,
} from '../payments/measuredValuationClient';

/**
 * PO-001 Slice 4 — non-plot works valued in the same certificate as the plot matrix:
 * percentage complete, measured quantity × agreed rate, or agreed work stages. The QS
 * enters the cumulative position; BuildLite derives the movement. A reduction below the
 * previously certified position is a governed correction that needs a reason.
 */

function formatQuantity(value, unit) {
  const n = roundQuantity(Number(value) || 0);
  return `${n.toLocaleString('en-GB', { maximumFractionDigits: 3 })}${unit ? ` ${unit}` : ''}`;
}

function signedMoney(value) {
  const n = Number(value) || 0;
  if (!n) return '—';
  return `${n > 0 ? '+' : '−'}${formatMoneyLabel(Math.abs(n))}`;
}

function movementSymbol(state) {
  if (state === 'current') return '+';
  if (state === 'correction') return '↓';
  if (state === 'complete') return '✓';
  return '';
}

function ItemEntry({ cell, editable, onSave }) {
  const quantity = cell.basis === 'quantity';
  const saved = quantity ? cell.cumulativeQuantity : cell.cumulativePct;
  const [draft, setDraft] = useState(null);
  const [reason, setReason] = useState(cell.correctionReason || '');
  const value = draft ?? saved;
  const raw = Number(value);

  const check = quantity
    ? validateQuantityToDate(cell.previousQuantity, raw, cell.contractQuantity, cell.unit)
    : (() => {
        const v = validateProgressToDatePct(cell.previousCumulativePct, value);
        return { valid: v.valid, errors: v.errors, movement: v.pct, cumulative: v.cumulativePct, isCorrection: v.isCorrection };
      })();
  const dirty = draft != null && String(draft).trim() !== '' && Math.abs(raw - saved) > (quantity ? 0.0005 : 0.005);
  const preview = quantity
    ? calculateQuantityValues({ previousQuantity: cell.previousQuantity, thisCertificateQuantity: check.movement, rate: cell.rate, contractValue: cell.contractValue })
    : null;
  const previewValues = quantity
    ? preview
    : calculateCertificateCellValues({ previousCumulativePct: cell.previousCumulativePct, thisCertificatePct: check.movement, contractValue: cell.contractValue });
  const previewMovementValue = entitlementMovementValue(cell, previewValues, Boolean(check.movement));
  const needsReason = dirty && check.valid && check.isCorrection;
  const reasonChanged = cell.thisCertificateValue < 0 && reason.trim() !== (cell.correctionReason || '');

  function commit(withReason = '') {
    if (!check.valid) return;
    const movement = check.movement;
    if (movement < 0 && !withReason) return;
    const patch = itemProgressPatch(cell, quantity
      ? { quantity: movement, correctionReason: withReason }
      : { pct: movement, correctionReason: withReason });
    Promise.resolve(onSave(patch)).then((outcome) => {
      if (outcome?.ok !== false) setDraft(null);
    });
  }

  const label = `${cell.plotLabel}${cell.basis === 'item_stage' ? ` · ${cell.stageLabel}` : ''}`;
  return (
    <>
      <td className="po-cert-items__entry">
        {editable ? (
          <span className="po-cert-items__entry-controls">
            <input
              className="input po-cert-items__input"
              type="number"
              step={quantity ? '0.001' : '0.1'}
              min="0"
              max={quantity ? cell.contractQuantity : 100}
              value={value === 0 && draft == null ? '' : value}
              placeholder="0"
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => { if (dirty && !check.isCorrection) commit(); }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && dirty && !check.isCorrection) { event.preventDefault(); commit(); }
                if (event.key === 'Escape') { event.preventDefault(); setDraft(null); }
              }}
              aria-label={`${quantity ? 'Measured quantity' : 'Progress'} to date for ${label}`}
            />
            <span className="po-cert-items__suffix">{quantity ? cell.unit : '%'}</span>
          </span>
        ) : (
          <strong>{quantity ? formatQuantity(cell.cumulativeQuantity, cell.unit) : formatPctLabel(cell.cumulativePct)}</strong>
        )}
        {check.errors.length && dirty ? (
          <ul className="po-cert-grid__detail-errors">{check.errors.map((message) => <li key={message}>{message}</li>)}</ul>
        ) : null}
        <PriorEvidenceNotices cell={cell} />
        {(needsReason || reasonChanged) && editable ? (
          <section className="po-cert-grid__correction" aria-label={`Correction for ${label}`}>
            <p className="po-cert-grid__correction-title">
              ↓ Correction {quantity ? formatQuantity(check.movement, cell.unit) : formatPctLabel(check.movement)} · credit {signedMoney(previewMovementValue)}
            </p>
            <label className="po-cert-grid__correction-label" htmlFor={`po-cert-item-reason-${cell.cellId}`}>Reason for correction (required)</label>
            <textarea
              id={`po-cert-item-reason-${cell.cellId}`}
              className="input po-cert-grid__correction-reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="po-cert-grid__correction-actions">
              <button type="button" className="po-list-btn-primary" disabled={!reason.trim()} onClick={() => commit(reason.trim())}>
                Apply correction
              </button>
              <button type="button" className="po-list-btn-secondary" onClick={() => { setDraft(null); setReason(cell.correctionReason || ''); }}>
                Cancel
              </button>
            </div>
          </section>
        ) : cell.correctionReason && !editable ? (
          <p className="po-cert-grid__correction-recorded">Reason: {cell.correctionReason}</p>
        ) : null}
      </td>
      <td className={`po-cert-items__movement po-cert-items__movement--${cell.visualState}`}>
        <span aria-hidden="true">{movementSymbol(cell.visualState)} </span>
        {quantity
          ? (cell.thisCertificateQuantity ? `${cell.thisCertificateQuantity > 0 ? '+' : ''}${formatQuantity(cell.thisCertificateQuantity, cell.unit)} · ` : '')
          : (cell.thisCertificatePct ? `${cell.thisCertificatePct > 0 ? '+' : ''}${formatPctLabel(cell.thisCertificatePct)} · ` : '')}
        {signedMoney(cell.thisCertificateValue)}
      </td>
    </>
  );
}

export default function MeasuredItemsValuation({ items, editable, onProgressChange }) {
  if (!items?.length) return null;
  return (
    <section className="po-cert-items" aria-label="Non-plot works">
      <header className="po-cert-items__header">
        <h4>Non-plot works</h4>
        {editable ? (
          <p className="po-cert-detail__matrix-lead">
            Enter the cumulative position; the movement this certificate is calculated. Reductions need a correction reason.
          </p>
        ) : null}
      </header>
      <table className="po-data-table po-cert-items__table">
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Valued by</th>
            <th scope="col" className="po-cert-items__num">Contract</th>
            <th scope="col" className="po-cert-items__num">Previously certified</th>
            <th scope="col">To date</th>
            <th scope="col" className="po-cert-items__num">This certificate</th>
            <th scope="col" className="po-cert-items__num">Certified to date</th>
          </tr>
        </thead>
        <tbody>
          {items.flatMap((row) => row.cells.map((cell, index) => {
            const quantity = cell.basis === 'quantity';
            return (
              <tr key={cell.cellId} className={`po-cert-items__row po-cert-items__row--${cell.visualState}`}>
                <th scope="row">
                  {index === 0 ? row.label : ''}
                  {cell.basis === 'item_stage' ? <span className="po-cert-items__stage">{cell.stageLabel}</span> : null}
                </th>
                <td>
                  {quantity ? `${cell.unit} @ ${formatMoneyLabel(cell.rate)}` : ITEM_BASIS_LABELS[row.basis] || row.basis}
                </td>
                <td className="po-cert-items__num">
                  {formatMoneyLabel(cell.contractValue)}
                  {quantity ? <span className="po-cert-items__sub">{formatQuantity(cell.contractQuantity, cell.unit)}</span> : null}
                </td>
                <td className="po-cert-items__num">
                  {quantity ? formatQuantity(cell.previousQuantity, cell.unit) : formatPctLabel(cell.previousCumulativePct)}
                  <span className="po-cert-items__sub">{formatMoneyLabel(cell.previousValue)}</span>
                </td>
                <ItemEntry
                  key={`${cell.cellId}:${quantity ? cell.cumulativeQuantity : cell.cumulativePct}`}
                  cell={cell}
                  editable={editable && cell.editable}
                  onSave={onProgressChange}
                />
                <td className="po-cert-items__num">{formatMoneyLabel(cell.certifiedToDateValue)}</td>
              </tr>
            );
          }))}
        </tbody>
      </table>
    </section>
  );
}
