import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatMoney } from './poDrawerHelpers';
import { acceptMatrixVariance, getMatrixReconciliation } from '../api/orderMatrices';
import { persistOrderMatrix, resolvePackageUuidFromOrder } from '../payments/orderMatrixServerMutations';
import {
  ITEM_BASIS_LABELS,
  MIXED_VALUATION_MODEL,
  isMixedMatrix,
  itemContractValue,
  itemFromOrderScope,
  newStableId,
  remainingOrderScope,
} from '../payments/measuredValuationClient';

/**
 * PO-001 Slice 4 — contractual packages only. Non-plot works (percentage, measured
 * quantity × agreed rate, agreed work stages) in the same Order Matrix, and the per-code
 * reconciliation of the matrix against the approved order lines. Cost codes are chosen
 * only when the order carries more than one code; a single-code package inherits it.
 * Accepting a variance records judgement only: it changes no commitment, budget or
 * forecast and grants no authority beyond the formal order scope.
 */

function money(value) {
  const n = Number(value) || 0;
  return `${n < 0 ? '−' : ''}£${formatMoney(Math.abs(n))}`;
}

function blankItem(basis) {
  const id = newStableId('item');
  if (basis === 'quantity') return { id, label: '', basis, costCode: '', unit: 'm', quantity: '', rate: '' };
  if (basis === 'stages') return { id, label: '', basis, costCode: '', stages: [{ id: newStableId('is'), label: '', value: '' }] };
  return { id, label: '', basis: 'percent', costCode: '', value: '' };
}

function CodeSelect({ codes, value, onChange, label, allowInherit = true }) {
  return (
    <select className="input po-mixed__code" value={value || ''} onChange={(event) => onChange(event.target.value)} aria-label={label}>
      {allowInherit ? <option value="">Choose cost code…</option> : null}
      {codes.map((code) => (
        <option key={code.costCodeKey} value={code.costCodeKey}>{code.costCodeSnapshot || code.costCodeKey}</option>
      ))}
    </select>
  );
}

function ReconciliationPanel({ reconciliation, packageId, onChanged, loadError }) {
  const [reasons, setReasons] = useState({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  if (loadError) return <p className="po-list-feedback po-list-feedback--error" role="alert">{loadError}</p>;
  if (!reconciliation) return <p className="po-matrix-empty__support" role="status">Loading reconciliation…</p>;

  async function accept(code) {
    const reason = String(reasons[code.costCodeKey] || '').trim();
    if (!reason) return;
    setBusy(code.costCodeKey);
    setError('');
    try {
      const next = await acceptMatrixVariance(packageId, {
        costCodeKey: code.costCodeKey,
        matrixVersion: reconciliation.matrixVersion,
        orderLineFingerprint: reconciliation.orderLineFingerprint,
        variance: code.variance,
        reason,
      });
      setReasons((current) => ({ ...current, [code.costCodeKey]: '' }));
      onChanged(next);
    } catch (err) {
      setError(err?.body?.message || err?.message || 'Unable to accept the variance.');
      if (err?.body?.reconciliation) onChanged(err.body.reconciliation);
    } finally {
      setBusy('');
    }
  }

  const offsetting = reconciliation.totals.variance === 0 && reconciliation.codes.some((code) => code.variance !== 0);
  return (
    <section className="po-mixed__reconciliation" aria-label="Matrix reconciliation by cost code">
      <h3 className="po-matrix-section__title">Matrix against order, by cost code</h3>
      {offsetting ? (
        <p className="po-mixed__warning" role="status">
          The totals agree but individual cost codes do not. Each code is reconciled separately.
        </p>
      ) : null}
      {error ? <p className="po-list-feedback po-list-feedback--error" role="alert">{error}</p> : null}
      <table className="po-data-table po-mixed__table">
        <thead>
          <tr>
            <th scope="col">Cost code</th>
            <th scope="col" className="po-mixed__num">Matrix</th>
            <th scope="col" className="po-mixed__num">Order</th>
            <th scope="col" className="po-mixed__num">Variance</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {reconciliation.codes.map((code) => (
            <tr key={code.costCodeKey}>
              <th scope="row">{code.costCodeSnapshot || code.costCodeKey}</th>
              <td className="po-mixed__num">{money(code.matrixValue)}</td>
              <td className="po-mixed__num">{money(code.orderValue)}</td>
              <td className="po-mixed__num">{code.variance ? money(code.variance) : '—'}</td>
              <td>
                {code.status === 'reconciled' ? <span className="po-mixed__status po-mixed__status--ok">✓ Reconciled</span> : null}
                {code.status === 'accepted' ? (
                  <span className="po-mixed__status po-mixed__status--accepted" title={`Accepted by ${code.acceptance?.acceptedBy || '—'}`}>
                    Accepted: {code.acceptance?.reason}
                  </span>
                ) : null}
                {code.status === 'variance' ? (
                  <div className="po-mixed__accept">
                    <span className="po-mixed__status po-mixed__status--variance">
                      ! Variance blocks certification of this code{code.previousAcceptanceLapsed ? ' (earlier acceptance lapsed after a change)' : ''}
                    </span>
                    <input
                      className="input"
                      maxLength={500}
                      placeholder="Reason to accept this variance"
                      value={reasons[code.costCodeKey] || ''}
                      onChange={(event) => setReasons((current) => ({ ...current, [code.costCodeKey]: event.target.value }))}
                      aria-label={`Reason to accept the variance on ${code.costCodeSnapshot || code.costCodeKey}`}
                    />
                    <button
                      type="button"
                      className="po-list-btn-secondary"
                      disabled={!String(reasons[code.costCodeKey] || '').trim() || busy === code.costCodeKey}
                      onClick={() => accept(code)}
                    >
                      Accept variance
                    </button>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="po-mixed__num">{money(reconciliation.totals.matrixValue)}</td>
            <td className="po-mixed__num">{money(reconciliation.totals.orderValue)}</td>
            <td className="po-mixed__num">{reconciliation.totals.variance ? money(reconciliation.totals.variance) : '—'}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      {reconciliation.unattributed.length ? (
        <div className="po-mixed__warning" role="status">
          <strong>Needs a cost code before it can be certified:</strong>
          <ul>
            {reconciliation.unattributed.map((cell) => (
              <li key={cell.cellId}>{cell.plotLabel} · {cell.stageLabel} ({money(cell.contractValue)})</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="po-mixed__note">
        Accepting a variance records your judgement only. It does not change the order commitment, budget or forecast, and
        ordered certification for each code stays within its order lines. Additional scope goes through the Variation Account.
      </p>
    </section>
  );
}

export default function MixedValuationSetup({ order, matrix, onSaved }) {
  const packageId = resolvePackageUuidFromOrder(order);
  const [reconciliation, setReconciliation] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(false);
  const [items, setItems] = useState(() => (isMixedMatrix(matrix) ? matrix.items : []));
  const [stageCodes, setStageCodes] = useState(() => (isMixedMatrix(matrix) ? matrix.stageCostCodes : []));
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState([]);
  const [scopeBasis, setScopeBasis] = useState({});
  const mixed = isMixedMatrix(matrix);

  const load = useCallback(async () => {
    if (!packageId || !matrix) return;
    try {
      setLoadError('');
      setReconciliation(await getMatrixReconciliation(packageId));
    } catch (err) {
      setLoadError(err?.body?.message || err?.message || 'Unable to load the matrix reconciliation.');
    }
  }, [packageId, matrix]);

  useEffect(() => { load(); }, [load, matrix?.version]);
  useEffect(() => {
    setItems(isMixedMatrix(matrix) ? matrix.items : []);
    setStageCodes(isMixedMatrix(matrix) ? matrix.stageCostCodes : []);
  }, [matrix]);

  const codes = useMemo(() => (reconciliation?.codes || []).filter((code) => code.orderValue !== 0), [reconciliation]);
  const multiCode = codes.length > 1;
  const stages = matrix?.stages || [];

  function updateItem(index, patch) {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }
  function updateItemStage(index, stageIndex, patch) {
    setItems((current) => current.map((item, i) => (i === index
      ? { ...item, stages: item.stages.map((stage, s) => (s === stageIndex ? { ...stage, ...patch } : stage)) }
      : item)));
  }

  async function save() {
    setSaving(true);
    setSaveErrors([]);
    const stageIds = mixed && matrix.stageIds?.length === stages.length
      ? matrix.stageIds
      : stages.map(() => newStableId('st'));
    const result = await persistOrderMatrix(order, {
      orderKey: order.orderKey,
      jobId: order.jobId,
      supplierId: order.supplierId,
      projectLabel: order.projectLabel,
      supplierLabel: order.supplierLabel,
      committedValue: order.committedValue,
      layout: 'plot-stage',
      stages,
      plots: matrix?.plots || [],
      valuationModel: MIXED_VALUATION_MODEL,
      stageIds,
      stageCostCodes: stages.map((_, index) => (multiCode ? stageCodes?.[index] || '' : '')),
      items: items.map((item) => ({
        ...item,
        costCode: multiCode ? item.costCode || '' : '',
        ...(item.basis === 'stages' ? { stages: item.stages.map((stage) => ({ ...stage, costCode: multiCode ? stage.costCode || '' : '' })) } : {}),
      })),
    });
    setSaving(false);
    if (!result.ok) {
      setSaveErrors(result.errors || ['Unable to save the non-plot works.']);
      return;
    }
    setEditing(false);
    onSaved?.();
  }

  const itemsTotal = items.reduce((sum, item) => sum + itemContractValue(item), 0);
  const plotTotal = (matrix?.plots || []).reduce(
    (sum, plot) => sum + (plot.values || []).reduce((plotSum, value) => plotSum + Math.round((Number(value) || 0) * 100), 0),
    0
  ) / 100;
  // S0019 UAT: approved order scope no plot stage or item values yet, adopted from the order
  // lines (description, code, approved value). Recomputed from the draft, so adopting twice,
  // or after a re-import, never allocates a code again.
  const remaining = remainingOrderScope({
    codes,
    plots: matrix?.plots || [],
    stageCostCodes: multiCode ? stageCodes || [] : [],
    items,
  });

  function adoptScope(entries, basisFor = (entry) => scopeBasis[entry.costCodeKey] || 'percent') {
    if (!entries.length) return;
    setItems((current) => [...current, ...entries.map((entry) => itemFromOrderScope(entry, basisFor(entry)))]);
    setEditing(true);
  }

  return (
    <section className="po-module-card po-mixed" aria-label="Non-plot works and reconciliation">
      <div className="po-matrix-imported__header">
        <div>
          <h2 className="po-matrix-section__title">Non-plot works</h2>
          <p className="po-matrix-imported__meta">
            Order scope valued without plots — by % complete, measured quantity × agreed rate, or agreed stages — certified in the same payment certificate as the plot matrix.
          </p>
        </div>
        {!editing ? (
          <button type="button" className="po-list-btn-secondary" onClick={() => setEditing(true)}>
            {items.length || (multiCode && stages.length) ? 'Edit' : 'Add non-plot works'}
          </button>
        ) : null}
      </div>

      {reconciliation ? (
        <dl className="po-matrix-commercial__grid po-mixed__basis" aria-label="Valuation basis">
          <div>
            <dt>Plot matrix</dt>
            <dd>{money(plotTotal)}</dd>
          </div>
          <div>
            <dt>Non-plot works</dt>
            <dd>{money(itemsTotal)}</dd>
          </div>
          <div>
            <dt>Valuation basis</dt>
            <dd>{money(plotTotal + itemsTotal)}</dd>
          </div>
          <div>
            <dt>Approved order</dt>
            <dd>{money(reconciliation.totals.orderValue)}</dd>
          </div>
        </dl>
      ) : null}

      {!editing && multiCode && stages.length && (matrix?.plots || []).length ? (
        <p className="po-mixed__note" data-testid="po-mixed-stage-codes">
          Plot stage cost codes:{' '}
          {stages.map((stage, index) => `${stage} → ${stageCodes?.[index] || 'not chosen'}`).join(' · ')}
        </p>
      ) : null}

      {remaining.length ? (
        <section className="po-mixed__remaining" aria-label="Approved order scope not yet valued">
          <h3 className="po-matrix-section__title">Approved order scope not yet valued</h3>
          <p className="po-mixed__note">
            These order lines are not in the plot matrix or non-plot works. Add them at their approved value and choose how each is valued.
          </p>
          <table className="po-data-table po-mixed__table">
            <thead>
              <tr>
                <th scope="col">Order line</th>
                <th scope="col">Cost code</th>
                <th scope="col" className="po-mixed__num">Approved value</th>
                <th scope="col">Valued by</th>
                <th scope="col"><span className="sr-only">Add</span></th>
              </tr>
            </thead>
            <tbody>
              {remaining.map((entry) => (
                <tr key={entry.costCodeKey}>
                  <th scope="row">{entry.description}</th>
                  <td>{entry.costCodeSnapshot}</td>
                  <td className="po-mixed__num">{money(entry.orderValue)}</td>
                  <td>
                    <select
                      className="input po-mixed__code"
                      value={scopeBasis[entry.costCodeKey] || 'percent'}
                      onChange={(event) => setScopeBasis((current) => ({ ...current, [entry.costCodeKey]: event.target.value }))}
                      aria-label={`Valuation method for ${entry.description}`}
                    >
                      {['percent', 'quantity', 'stages'].map((basis) => (
                        <option key={basis} value={basis}>{ITEM_BASIS_LABELS[basis]}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button type="button" className="po-list-btn-secondary" onClick={() => adoptScope([entry])}>
                      Add
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {remaining.length > 1 ? (
            <div className="po-mixed__actions">
              <button type="button" className="po-btn-primary" onClick={() => adoptScope(remaining, () => 'percent')}>
                Add all {remaining.length} as % complete ({money(remaining.reduce((sum, entry) => sum + entry.orderValue, 0))})
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {!editing && items.length ? (
        <table className="po-data-table po-mixed__table">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Valued by</th>
              {multiCode ? <th scope="col">Cost code</th> : null}
              <th scope="col" className="po-mixed__num">Contract value</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <th scope="row">{item.label}</th>
                <td>
                  {item.basis === 'quantity'
                    ? `${item.quantity} ${item.unit} × £${formatMoney(item.rate)}`
                    : item.basis === 'stages'
                      ? item.stages.map((stage) => stage.label).join(', ')
                      : ITEM_BASIS_LABELS.percent}
                </td>
                {multiCode ? <td>{item.costCode || (item.basis === 'stages' ? 'By stage' : '—')}</td> : null}
                <td className="po-mixed__num">{money(itemContractValue(item))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {editing ? (
        <div className="po-mixed__editor">
          {multiCode && stages.length ? (
            <fieldset className="po-mixed__fieldset">
              <legend>Plot stage cost codes</legend>
              <p className="po-mixed__note">This order has more than one cost code. Choose the code each plot stage belongs to.</p>
              <div className="po-mixed__stage-codes">
                {stages.map((stage, index) => (
                  <label key={`${stage}-${index}`} className="po-mixed__stage-code">
                    <span>{stage}</span>
                    <CodeSelect codes={codes} value={stageCodes?.[index]} label={`Cost code for stage ${stage}`}
                      onChange={(value) => setStageCodes((current) => stages.map((_, i) => (i === index ? value : current?.[i] || '')))} />
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {items.map((item, index) => (
            <fieldset key={item.id} className="po-mixed__fieldset">
              <legend>{item.label || 'New item'} · {ITEM_BASIS_LABELS[item.basis]}</legend>
              <div className="po-mixed__row">
                <input className="input" placeholder="Description" value={item.label} maxLength={120}
                  onChange={(event) => updateItem(index, { label: event.target.value })} aria-label="Item description" />
                {multiCode && item.basis !== 'stages' ? (
                  <CodeSelect codes={codes} value={item.costCode} label={`Cost code for ${item.label || 'item'}`} onChange={(value) => updateItem(index, { costCode: value })} />
                ) : null}
                {item.basis === 'percent' ? (
                  <input className="input po-mixed__num-input" type="number" min="0" step="0.01" placeholder="Value £" value={item.value}
                    onChange={(event) => updateItem(index, { value: event.target.value })} aria-label="Contract value" />
                ) : null}
                {item.basis === 'quantity' ? (
                  <>
                    <input className="input po-mixed__num-input" type="number" min="0" step="0.001" placeholder="Quantity" value={item.quantity}
                      onChange={(event) => updateItem(index, { quantity: event.target.value })} aria-label="Contract quantity" />
                    <input className="input po-mixed__unit" placeholder="Unit" maxLength={20} value={item.unit}
                      onChange={(event) => updateItem(index, { unit: event.target.value })} aria-label="Unit" />
                    <input className="input po-mixed__num-input" type="number" min="0" step="0.0001" placeholder="Rate £" value={item.rate}
                      onChange={(event) => updateItem(index, { rate: event.target.value })} aria-label="Agreed rate" />
                    <span className="po-mixed__derived">= {money(itemContractValue(item))}</span>
                  </>
                ) : null}
                <button type="button" className="po-list-btn-secondary" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}>
                  Remove
                </button>
              </div>
              {item.basis === 'stages' ? (
                <div className="po-mixed__stages">
                  {item.stages.map((stage, stageIndex) => (
                    <div key={stage.id} className="po-mixed__row">
                      <input className="input" placeholder="Stage" value={stage.label} maxLength={120}
                        onChange={(event) => updateItemStage(index, stageIndex, { label: event.target.value })} aria-label="Stage description" />
                      <input className="input po-mixed__num-input" type="number" min="0" step="0.01" placeholder="Value £" value={stage.value}
                        onChange={(event) => updateItemStage(index, stageIndex, { value: event.target.value })} aria-label="Stage value" />
                      {multiCode ? (
                        <CodeSelect codes={codes} value={stage.costCode} label={`Cost code for ${stage.label || 'stage'}`}
                          onChange={(value) => updateItemStage(index, stageIndex, { costCode: value })} />
                      ) : null}
                    </div>
                  ))}
                  <button type="button" className="po-list-btn-secondary"
                    onClick={() => updateItem(index, { stages: [...item.stages, { id: newStableId('is'), label: '', value: '' }] })}>
                    Add stage
                  </button>
                </div>
              ) : null}
            </fieldset>
          ))}

          <div className="po-mixed__add">
            <span>Add item valued by:</span>
            {['quantity', 'percent', 'stages'].map((basis) => (
              <button key={basis} type="button" className="po-list-btn-secondary" onClick={() => setItems((current) => [...current, blankItem(basis)])}>
                {ITEM_BASIS_LABELS[basis]}
              </button>
            ))}
          </div>
          <p className="po-mixed__note">Non-plot works total {money(itemsTotal)}. Values certified in earlier certificates cannot be removed or re-rated.</p>
          {saveErrors.length ? (
            <ul className="po-list-feedback po-list-feedback--error" role="alert">
              {saveErrors.map((message) => <li key={message}>{message}</li>)}
            </ul>
          ) : null}
          <div className="po-mixed__actions">
            <button type="button" className="po-btn-primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="po-list-btn-secondary" disabled={saving} onClick={() => {
              setItems(mixed ? matrix.items : []);
              setStageCodes(mixed ? matrix.stageCostCodes : []);
              setSaveErrors([]);
              setEditing(false);
            }}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {matrix ? (
        <ReconciliationPanel reconciliation={reconciliation} packageId={packageId} loadError={loadError} onChanged={setReconciliation} />
      ) : null}
    </section>
  );
}
