import { useState } from 'react';
import { formatMoneyLabel, formatPctLabel, validateProgressToDatePct } from '../payments/paymentCertificateProgress';
import {
  calculateAssessmentCellValues,
  calculateCertificateCellValues,
  isAssessmentCell,
  parsePoundsToPence,
  validateAssessmentPence,
} from '../payments/paymentCertificateCalculations';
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

const poundsInput = (pence) => (pence / 100).toFixed(2);

/**
 * Valhalla UAT (S0019): a percentage-valued item can be assessed as a cumulative % or as an
 * exact cumulative £ amount. Each field previews the other; only the field the QS edits is
 * saved. A £ entry is saved as exact pence and its % is indicative, so a rounded % never
 * replaces it. Leaving a field unchanged saves nothing.
 */
function PercentItemEntry({ cell, editable, onSave, label }) {
  const contractPence = Math.round((Number(cell.contractValue) || 0) * 100);
  const savedPence = Math.round((Number(cell.certifiedToDateValue) || 0) * 100);
  const previousActualPence = Math.round(Number(cell.previousCertifiedValue ?? cell.previousValue ?? 0) * 100);
  const [draft, setDraft] = useState(null); // { field: 'pct' | 'money', text }
  const [reason, setReason] = useState(cell.correctionReason || '');

  let check;
  if (draft?.field === 'money') {
    const pence = parsePoundsToPence(draft.text);
    const errors = String(draft.text).trim() === '' ? ['Enter an amount in pounds and pence.'] : validateAssessmentPence(pence, cell.contractValue);
    const values = errors.length ? null : calculateAssessmentCellValues({
      cumulativeAssessmentPence: pence, previousCumulativePct: cell.previousCumulativePct,
      previousValuePence: Math.round((Number(cell.previousValue) || 0) * 100), previousCertifiedPence: previousActualPence, contractValue: cell.contractValue,
    });
    check = {
      errors, valid: !errors.length, pence,
      dirty: pence !== savedPence || !isAssessmentCell(cell),
      movementPence: values ? Math.round(values.thisCertificateValue * 100) : 0,
      pctPreview: values ? values.cumulativePct : null,
      moneyPreview: null,
    };
  } else if (draft?.field === 'pct') {
    const v = validateProgressToDatePct(cell.previousCumulativePct, draft.text);
    const values = calculateCertificateCellValues({ previousCumulativePct: cell.previousCumulativePct, thisCertificatePct: v.pct, contractValue: cell.contractValue });
    const cumulativePence = Math.round(values.certifiedToDateValue * 100);
    check = {
      errors: String(draft.text).trim() === '' ? ['Enter a percentage.'] : v.errors,
      valid: v.valid && String(draft.text).trim() !== '', pct: v.pct,
      dirty: Math.abs(Number(draft.text) - cell.cumulativePct) > 0.005,
      movementPence: cumulativePence - previousActualPence,
      pctPreview: null,
      moneyPreview: cumulativePence,
    };
  } else {
    check = { errors: [], valid: true, dirty: false, movementPence: 0 };
  }
  const isCorrection = check.dirty && check.valid && check.movementPence < 0;
  const reasonChanged = cell.thisCertificateValue < 0 && reason.trim() !== (cell.correctionReason || '');

  function commit(withReason = '') {
    if (!check.valid || !check.dirty) return;
    if (check.movementPence < 0 && !withReason) return;
    const patch = draft.field === 'money'
      ? itemProgressPatch(cell, { assessmentPence: check.pence, correctionReason: check.movementPence < 0 ? withReason : '' })
      : itemProgressPatch(cell, { pct: check.pct, correctionReason: withReason });
    Promise.resolve(onSave(patch)).then((outcome) => {
      if (outcome?.ok !== false) setDraft(null);
    });
  }
  const keys = (event) => {
    if (event.key === 'Enter' && check.dirty && !isCorrection) { event.preventDefault(); commit(); }
    if (event.key === 'Escape') { event.preventDefault(); setDraft(null); }
  };
  const pctValue = draft?.field === 'pct' ? draft.text : (check.pctPreview ?? (cell.cumulativePct || ''));
  const moneyValue = draft?.field === 'money' ? draft.text
    : check.moneyPreview != null ? poundsInput(check.moneyPreview)
      : savedPence ? poundsInput(savedPence) : '';

  return (
    <>
      <td className="po-cert-items__entry">
        {editable ? (
          <span className="po-cert-items__entry-controls po-cert-items__entry-controls--dual">
            <input
              className="input po-cert-items__input"
              type="number"
              step="0.01"
              min="0"
              max={100}
              value={pctValue}
              placeholder="0"
              onChange={(event) => setDraft({ field: 'pct', text: event.target.value })}
              onBlur={() => { if (check.dirty && !isCorrection) commit(); }}
              onKeyDown={keys}
              aria-label={`Progress to date for ${label}`}
            />
            <span className="po-cert-items__suffix">%</span>
            <span className="po-cert-items__suffix">£</span>
            <input
              className="input po-cert-items__input po-cert-items__input--money"
              type="text"
              inputMode="decimal"
              value={moneyValue}
              placeholder="0.00"
              onChange={(event) => setDraft({ field: 'money', text: event.target.value })}
              onBlur={() => { if (check.dirty && !isCorrection) commit(); }}
              onKeyDown={keys}
              aria-label={`Assessment to date (£) for ${label}`}
            />
          </span>
        ) : (
          <strong>
            {formatPctLabel(cell.cumulativePct)}
            {isAssessmentCell(cell) ? <span className="po-cert-items__sub">{formatMoneyLabel(cell.certifiedToDateValue)} assessed</span> : null}
          </strong>
        )}
        {editable && isAssessmentCell(cell) && !draft ? <span className="po-cert-items__sub">£ assessed; % indicative</span> : null}
        {check.errors.length && draft ? (
          <ul className="po-cert-grid__detail-errors">{check.errors.map((message) => <li key={message}>{message}</li>)}</ul>
        ) : null}
        {!draft && cell.errors?.length ? (
          <ul className="po-cert-grid__detail-errors">{cell.errors.map((message) => <li key={message}>{message}</li>)}</ul>
        ) : null}
        <PriorEvidenceNotices cell={cell} />
        {(isCorrection || reasonChanged) && editable ? (
          <section className="po-cert-grid__correction" aria-label={`Correction for ${label}`}>
            <p className="po-cert-grid__correction-title">↓ Correction · credit {signedMoney((isCorrection ? check.movementPence : Math.round(cell.thisCertificateValue * 100)) / 100)}</p>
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
              <button type="button" className="po-list-btn-primary" disabled={!reason.trim() || (!isCorrection && !reasonChanged)}
                onClick={() => (isCorrection ? commit(reason.trim()) : reasonOnly())}>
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
        {cell.thisCertificatePct ? `${cell.thisCertificatePct > 0 ? '+' : ''}${formatPctLabel(cell.thisCertificatePct)} · ` : ''}
        {signedMoney(cell.thisCertificateValue)}
      </td>
    </>
  );

  function reasonOnly() {
    // Revise only the recorded reason of an existing correction, keeping its saved entry.
    const patch = isAssessmentCell(cell)
      ? itemProgressPatch(cell, { assessmentPence: savedPence, correctionReason: reason.trim() })
      : itemProgressPatch(cell, { pct: cell.thisCertificatePct, correctionReason: reason.trim() });
    Promise.resolve(onSave(patch));
  }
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
                {cell.basis === 'percent' ? (
                  <PercentItemEntry
                    key={`${cell.cellId}:${cell.cumulativePct}:${cell.certifiedToDateValue}`}
                    cell={cell}
                    label={cell.plotLabel}
                    editable={editable && cell.editable}
                    onSave={onProgressChange}
                  />
                ) : (
                  <ItemEntry
                    key={`${cell.cellId}:${quantity ? cell.cumulativeQuantity : `${cell.cumulativePct}:${cell.certifiedToDateValue}`}`}
                    cell={cell}
                    editable={editable && cell.editable}
                    onSave={onProgressChange}
                  />
                )}
                <td className="po-cert-items__num">{formatMoneyLabel(cell.certifiedToDateValue)}</td>
              </tr>
            );
          }))}
        </tbody>
      </table>
    </section>
  );
}
