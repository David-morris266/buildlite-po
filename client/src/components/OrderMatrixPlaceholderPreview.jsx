import { useRef, useState } from 'react';
import OrderMatrixImportWizard from './OrderMatrixImportWizard';
import { formatMoney, formatPoDate } from './poDrawerHelpers';
import { hasOrderMatrix, loadOrderMatrix, resolveOrderMatrixForPackage } from '../payments/orderMatrixStore';
import { isOrderMatrixServerAuthorityEnabled } from '../payments/orderMatrixAuthority';
import { persistOrderMatrix } from '../payments/orderMatrixServerMutations';
import { recordMatrixSaved } from '../payments/subcontractPackageStore';
import { carryMixedExtension } from '../payments/measuredValuationClient';
import MixedValuationSetup from './MixedValuationSetup';

function ImportedMatrixTable({ matrix }) {
  if (
    matrix?.layout === 'plot-stage' &&
    Array.isArray(matrix.stages) &&
    matrix.stages.length &&
    Array.isArray(matrix.plots) &&
    matrix.plots.length
  ) {
    return (
      <div className="po-table-wrap po-matrix-imported__table-wrap">
        <table className="po-data-table po-matrix-imported__table">
          <thead>
            <tr>
              <th className="po-matrix-imported__plot">Plot</th>
              {matrix.stages.map((stage) => (
                <th key={stage} className="po-matrix-imported__stage">
                  {stage}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.plots.map((plot) => (
              <tr key={plot.label || plot.id}>
                <th scope="row" className="po-matrix-imported__plot">
                  {plot.label}
                </th>
                {(plot.values || []).map((value, index) => (
                  <td
                    key={`${plot.label || plot.id}-${index}`}
                    className="po-matrix-imported__value"
                  >
                    £{formatMoney(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <p className="po-matrix-empty__support">
      No matrix content is recorded for this package yet.
    </p>
  );
}

export default function OrderMatrixPlaceholderPreview({
  order,
  hasMatrix = false,
  onCancel,
  onMatrixImported,
  embedded = false,
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saveLockRef = useRef(false);
  const authorityEnabled = isOrderMatrixServerAuthorityEnabled();
  const matrixResolution = resolveOrderMatrixForPackage(order);
  const matrixExistsForOrder = authorityEnabled
    ? matrixResolution.ready && matrixResolution.present
    : hasOrderMatrix(order.orderKey);
  const showImportedMatrix = hasMatrix || matrixExistsForOrder;
  const matrix = showImportedMatrix
    ? authorityEnabled
      ? matrixResolution.matrix
      : loadOrderMatrix(order.orderKey)
    : null;
  // PO-001 Slice 4 (dormant for legacy packages): mixed valuation is offered only for
  // contractual packages under server authority.
  const mixedValuationAvailable = authorityEnabled && order?.identityBasis === 'contract';

  async function handleImportComplete(payload) {
    if (payload?.layout !== 'plot-stage') return;
    if (saveLockRef.current) return;

    saveLockRef.current = true;
    setSaving(true);
    setSaveError('');

    const isFirstSave = authorityEnabled
      ? !matrixResolution.present
      : !hasOrderMatrix(order.orderKey);

    const result = await persistOrderMatrix(order, {
      orderKey: order.orderKey,
      jobId: order.jobId,
      supplierId: order.supplierId,
      projectLabel: order.projectLabel,
      supplierLabel: order.supplierLabel,
      committedValue: order.committedValue,
      layout: 'plot-stage',
      stages: payload.stages,
      plots: payload.plots,
      // PO-001 Slice 4: re-importing the plot grid keeps stage ids (by label), stage
      // cost codes and non-plot works of a mixed matrix. Legacy matrices are unchanged.
      ...carryMixedExtension(matrix, payload.stages),
    });

    if (!result.ok) {
      setSaveError(result.errors?.[0] || 'Unable to save the order matrix.');
      setSaving(false);
      saveLockRef.current = false;
      return;
    }

    recordMatrixSaved(order.orderKey, { isFirstSave });
    setSaving(false);
    saveLockRef.current = false;
    setImportOpen(false);
    onMatrixImported?.();
  }

  if (importOpen) {
    return (
      <div className={`po-matrix-page${embedded ? ' po-matrix-page--embedded' : ''}`}>
        {saveError ? (
          <div className="po-list-feedback po-list-feedback--error" role="alert">
            {saveError}
          </div>
        ) : null}
        {saving ? (
          <p className="po-matrix-empty__support" role="status">
            Saving matrix…
          </p>
        ) : null}
        <OrderMatrixImportWizard
          order={order}
          requirePlotStageLayout
          importing={saving}
          onCancel={() => {
            if (saving) return;
            setSaveError('');
            setImportOpen(false);
          }}
          onImport={handleImportComplete}
        />
      </div>
    );
  }

  if (authorityEnabled && !matrixResolution.ready) {
    const isError = matrixResolution.loadState === 'error';
    return (
      <div className={`po-matrix-page${embedded ? ' po-matrix-page--embedded' : ''}`}>
        <section className="po-module-card po-matrix-empty">
          <h2 className="po-matrix-section__title">
            {isError ? 'Unable to load order matrix' : 'Loading matrix data…'}
          </h2>
          <p className="po-matrix-empty__support" role={isError ? 'alert' : 'status'}>
            {isError
              ? matrixResolution.error?.message ||
                'Order matrix data could not be loaded. Please try again.'
              : 'Loading matrix data…'}
          </p>
        </section>
        {embedded ? (
          <footer className="po-matrix-footer">
            <button type="button" className="po-matrix-footer__back" onClick={onCancel}>
              Back to Overview
            </button>
          </footer>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`po-matrix-page${embedded ? ' po-matrix-page--embedded' : ''}`}>
      {!showImportedMatrix ? (
        <section className="po-module-card po-matrix-empty po-matrix-empty--housebuilder">
          <h2 className="po-matrix-section__title">Import your valuation matrix</h2>
          <p className="po-matrix-empty__lead">
            Bring in the spreadsheet you already use on site — plots down the
            left, payment stages across the top, values in each cell.
          </p>
          <p className="po-matrix-empty__support">
            BuildLite preserves your existing commercial valuation layout.
          </p>
          <div className="po-matrix-empty__actions">
            <button
              type="button"
              className="po-btn-primary"
              onClick={() => setImportOpen(true)}
            >
              Import your valuation matrix
            </button>
          </div>
          <p className="po-matrix-empty__future">
            When Payment Certificates are available, certified values will update
            inside your imported matrix — your plot and stage layout stays intact.
          </p>
        </section>
      ) : (
        <section className="po-module-card po-matrix-imported">
          <div className="po-matrix-imported__header">
            <div>
              <h2 className="po-matrix-section__title">Order Matrix</h2>
              <p className="po-matrix-imported__meta">
                {order.projectLabel} · {order.supplierLabel}
                {matrix?.updatedAt
                  ? ` · Updated ${formatPoDate(matrix.updatedAt)}`
                  : null}
              </p>
            </div>
            <button
              type="button"
              className="po-list-btn-secondary"
              onClick={() => setImportOpen(true)}
            >
              Import again
            </button>
          </div>

          <dl className="po-matrix-commercial__grid po-matrix-imported__summary">
            <div>
              <dt>Committed value</dt>
              <dd>£{formatMoney(order.committedValue)}</dd>
            </div>
            <div>
              <dt>Layout</dt>
              <dd>Plot × payment stage</dd>
            </div>
            <div>
              <dt>Plots</dt>
              <dd>{matrix?.plots?.length ?? '—'}</dd>
            </div>
            <div>
              <dt>Stages</dt>
              <dd>{matrix?.stages?.length ?? '—'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>Imported</dd>
            </div>
          </dl>

          <ImportedMatrixTable matrix={matrix} />
        </section>
      )}

      {mixedValuationAvailable ? (
        <MixedValuationSetup order={order} matrix={matrix} onSaved={() => onMatrixImported?.()} />
      ) : null}

      {embedded ? (
        <footer className="po-matrix-footer">
          <button
            type="button"
            className="po-matrix-footer__back"
            onClick={onCancel}
          >
            Back to Overview
          </button>
        </footer>
      ) : null}
    </div>
  );
}
