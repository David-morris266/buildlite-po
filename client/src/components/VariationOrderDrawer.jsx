import { useEffect, useState } from 'react';
import PODrawerShell from './PODrawerShell';
import { formatMoney, formatPoDateTime } from './poDrawerHelpers';
import { approveAndIssueVariationOrder, listDirectVariationOrderOverlaps, reviewDirectVariationOrderOverlaps, submitVariationOrder, updateVariationOrder } from '../api/variationOrders';
import { formatVariationOrderReference, variationOrderStatusLabel } from '../variationOrders/variationOrderPresentation';
import { getCompanySettings } from '../admin/companyStore';
import { notifyCommercialChanged } from '../commercial/commercialEvents';
import PrelimsCostCodePicker from './PrelimsCostCodePicker';
import { listActiveCostCodesForSelect } from '../admin/costCodeMasterStore';
import { normalizeCostCodeKey } from '../admin/costCodeClassification';

// Same key rule as the server: "5571 — External Works" and "5571" are one Cost Code identity.
function sameCostCodeIdentity(left, right) {
  const a = normalizeCostCodeKey(left).toLowerCase(), b = normalizeCostCodeKey(right).toLowerCase();
  return Boolean(a) && a === b;
}

function DirectPackageCostCode({ line, authority, index }) {
  const label = (code, description) => `${code}${description ? ` — ${description}` : ''}`;
  if (line.costCodeId) {
    return <div className="vo-cost-code-authority" aria-label={`VO line ${index + 1} cost code`}><strong>{label(line.costCode, line.costCodeDescription)}</strong><span className="po-status-badge po-status-badge--success">Package cost code confirmed</span></div>;
  }
  if (authority?.state === 'resolved') {
    return <div className="vo-cost-code-authority" aria-label={`VO line ${index + 1} cost code`}><strong>{label(authority.code, authority.description)}</strong><span className="po-status-badge po-status-badge--success">Package cost code</span><small>Inherited from the subcontract package and confirmed against Company Cost Codes when you save or submit. Source evidence {line.costCodeSourceEvidence || line.costCode} is retained.</small></div>;
  }
  return <div className="vo-cost-code-authority" aria-label={`VO line ${index + 1} cost code`}><strong>{line.costCodeSourceEvidence || line.costCode}</strong><span className="po-status-badge po-status-badge--warning">Package cost code needs Cost Code administrator action</span><small>{authority?.message || 'Package cost code authority is unavailable; reload to check again.'}</small></div>;
}

function formFrom(vo) {
  return {
    reference: vo?.reference || '',
    description: vo?.description || '',
    vatTreatment: vo?.vatTreatment || 'inherit',
    retentionTreatment: vo?.retentionTreatment || 'inherit',
    lines: (vo?.lines || []).map((line) => ({ ...line, netValue: String(line.netValue) })),
    sourceLineAllocations: (vo?.sourceLineAllocations || []).map((item) => ({
      ...item,
      allocatedValue: String(item.allocatedValue),
      historicCertifiedValue: String(item.historicCertifiedValue || 0),
    })),
  };
}

export default function VariationOrderDrawer({ open, variationOrder, onClose, onChanged }) {
  const [vo, setVo] = useState(variationOrder);
  const [form, setForm] = useState(() => formFrom(variationOrder));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveStatus, setSaveStatus] = useState('');
  const [issueComment, setIssueComment] = useState('Formal instruction approved and issued.');
  const [costCodes, setCostCodes] = useState([]);
  const [costCodeError, setCostCodeError] = useState('');
  const [overlapReview, setOverlapReview] = useState(null);
  const [overlapReason, setOverlapReason] = useState('');
  const [overlapConfirmed, setOverlapConfirmed] = useState(false);

  // Reset only when a different VO is opened. Parents echo each saved result back through
  // onChanged; that echo must not clear the save/submit feedback the user has just been given.
  useEffect(() => { setVo(variationOrder); setForm(formFrom(variationOrder)); setError(''); setSaveStatus(''); setOverlapReview(null); setOverlapReason(''); setOverlapConfirmed(false); }, [variationOrder?.id, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!variationOrder) return;
    setVo((current) => current?.id === variationOrder.id && current?.version === variationOrder.version && current?.status === variationOrder.status ? current : variationOrder);
    setForm((current) => vo?.id === variationOrder.id && vo?.version === variationOrder.version && vo?.status === variationOrder.status ? current : formFrom(variationOrder));
  }, [variationOrder]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open || variationOrder?.status !== 'draft') return undefined;
    let current = true;
    setCostCodeError('');
    listActiveCostCodesForSelect({ fresh: true })
      .then((rows) => { if (current) setCostCodes(rows); })
      .catch(() => { if (current) { setCostCodes([]); setCostCodeError('Active Company Cost Codes could not be loaded.'); } });
    return () => { current = false; };
  }, [open, variationOrder?.id, variationOrder?.status]);
  if (!vo) return null;
  const draft = vo.status === 'draft';
  const submitted = vo.status === 'submitted';
  const packageCodeBlocked = draft && Boolean(vo.termsOverride?.directInstruction)
    && Boolean(vo.packageCostCodeAuthority) && vo.packageCostCodeAuthority.state !== 'resolved'
    && form.lines.some((line) => !line.costCodeId && sameCostCodeIdentity(line.costCode, vo.packageCostCode));

  function setLine(index, field, value) {
    setForm((current) => ({ ...current, lines: current.lines.map((line, lineIndex) => lineIndex === index ? { ...line, [field]: value } : line) }));
  }

  // Product Owner decision (7 December 2026): a VO line may use any active company cost code. A line
  // linked to a Variation Account line keeps that line's code (the server refuses re-attribution).
  function permittedCode(index, code) {
    const linked = form.lines[index]?.linkedVariationAccountItem;
    return linked ? sameCostCodeIdentity(code, form.lines[index].costCode) : true;
  }

  // A direct VO line on the package's own code inherits it; lines on other company codes keep their own.
  function directPackageLine(index, line) {
    return Boolean(vo.termsOverride?.directInstruction) && sameCostCodeIdentity(line.costCode, vo.packageCostCode);
  }

  function selectLineCostCode(index, code) {
    const selected = costCodes.find((item) => item.code === code);
    if (!selected || !permittedCode(index, code)) return;
    setError(''); setSaveStatus('');
    setForm((current) => ({ ...current, lines: current.lines.map((line, lineIndex) => lineIndex === index ? {
      ...line,
      costCodeId: selected.id,
      costCode: selected.code,
      costCodeDescription: selected.element || selected.description || '',
      costCodeAuthorityState: 'resolved',
    } : line) }));
  }

  function allocationFor(lineId, commercialEventId) {
    return form.sourceLineAllocations.find((item) => item.variationOrderLineId === lineId && item.commercialEventId === commercialEventId) || null;
  }

  function setAllocation(lineId, commercialEventId, field, value) {
    setForm((current) => {
      const exists = current.sourceLineAllocations.some((item) => item.variationOrderLineId === lineId && item.commercialEventId === commercialEventId);
      const sourceLineAllocations = exists
        ? current.sourceLineAllocations.map((item) => item.variationOrderLineId === lineId && item.commercialEventId === commercialEventId ? { ...item, [field]: value } : item)
        : [...current.sourceLineAllocations, { variationOrderLineId: lineId, commercialEventId, allocatedValue: '', historicCertifiedValue: '0', [field]: value }];
      return { ...current, sourceLineAllocations };
    });
  }

  function apply(next) {
    setVo(next);
    setForm(formFrom(next));
    onChanged?.(next);
    notifyCommercialChanged({ source: 'variation-order', variationOrderId: next.id, packageId: next.packageId, status: next.status });
  }

  async function run(action) {
    setBusy(true); setError(''); setSaveStatus('');
    try {
      if (action === 'save') {
        apply(await updateVariationOrder(vo.id, { ...form, version: vo.version, lines: form.lines.map((line) => ({ ...line, netValue: Number(line.netValue) })), sourceLineAllocations: form.sourceLineAllocations.filter((item) => item.allocatedValue !== '').map((item) => ({ ...item, allocatedValue: Number(item.allocatedValue), historicCertifiedValue: Number(item.historicCertifiedValue || 0) })) }));
      } else if (action === 'submit') {
        const saved = await updateVariationOrder(vo.id, { ...form, version: vo.version, lines: form.lines.map((line) => ({ ...line, netValue: Number(line.netValue) })), sourceLineAllocations: form.sourceLineAllocations.filter((item) => item.allocatedValue !== '').map((item) => ({ ...item, allocatedValue: Number(item.allocatedValue), historicCertifiedValue: Number(item.historicCertifiedValue || 0) })) });
        apply(await submitVariationOrder(saved.id, saved.version));
      } else {
        apply(await approveAndIssueVariationOrder(vo.id, vo.version, issueComment));
      }
      setSaveStatus(action === 'save' ? 'Draft saved' : action === 'submit' ? 'Variation Order submitted' : 'Variation Order issued');
    } catch (err) { setError(err.message || 'Variation Order action failed.'); }
    finally { setBusy(false); }
  }

  async function loadOverlapReview() {
    setBusy(true); setError('');
    try {
      const result = await listDirectVariationOrderOverlaps(vo.packageId);
      setOverlapReview(result.records || []);
      setOverlapReason(''); setOverlapConfirmed(false);
    } catch (err) { setError(err.message || 'Current overlap evidence could not be loaded.'); }
    finally { setBusy(false); }
  }

  async function saveOverlapReview() {
    setBusy(true); setError('');
    try {
      apply(await reviewDirectVariationOrderOverlaps(vo.id, {
        version: vo.version,
        reason: overlapReason,
        reviewedEvidence: (overlapReview || []).map(({ type, id }) => ({ type, id })),
      }));
      setOverlapReview(null); setOverlapConfirmed(false);
    } catch (err) { setError(err.message || 'Overlap review could not be saved.'); }
    finally { setBusy(false); }
  }

  const total = form.lines.reduce((sum, line) => sum + (Number(line.netValue) || 0), 0);
  const company = getCompanySettings();
  return (
    <PODrawerShell open={open} onClose={onClose} wide ariaLabel={formatVariationOrderReference(vo)}>
      <div className="po-ce-drawer vo-drawer">
        <header className="po-ce-drawer__header vo-print-header">
          <div><p className="po-ce-drawer__eyebrow">{company.tradingName || company.companyName || 'BuildLite'} · Variation Order / Formal Instruction</p><h2>{formatVariationOrderReference(vo)}</h2><span className="po-status-badge po-status-badge--muted">{variationOrderStatusLabel(vo.status)}</span></div>
          <div className="vo-screen-actions">{vo.status === 'issued' ? <button type="button" className="po-list-btn-secondary" onClick={() => window.print()}>Print / Save PDF</button> : null}<button type="button" className="po-drawer-close" onClick={onClose}>Close</button></div>
        </header>
        {saveStatus ? <p role="status">{saveStatus}</p> : null}
        {error ? <p className="po-ce-drawer__errors" role="alert">{error}</p> : null}
        <section className="po-ce-drawer__section"><div className="po-ce-drawer__section-body"><dl className="po-ce-drawer__linked-facts">
          <div><dt>Source Purchase Order</dt><dd>{vo.sourcePoNumber}</dd></div><div><dt>Subcontractor</dt><dd>{vo.supplierLabel}</dd></div>
          <div><dt>Development</dt><dd>{vo.developmentName}</dd></div><div><dt>Source CE</dt><dd>{vo.sourceCommercialEvents?.[0]?.eventNumber || '—'}</dd></div>
          <div><dt>Approved</dt><dd>{vo.approvedAt ? `${formatPoDateTime(vo.approvedAt)} · ${vo.approvedBy || '—'}` : '—'}</dd></div>
          <div><dt>Issued</dt><dd>{vo.issuedAt ? `${formatPoDateTime(vo.issuedAt)} · ${vo.issuedBy || '—'}` : '—'}</dd></div>
        </dl></div></section>
        <section className="po-ce-drawer__section"><div className="po-ce-drawer__section-body">
          <label className="po-ce-drawer__field po-ce-drawer__field--wide"><span>Description / scope</span><textarea rows={4} value={form.description} disabled={!draft} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <div className="po-table-wrap"><table className="po-data-table vo-lines-table"><colgroup><col className="vo-lines-table__cost" /><col className="vo-lines-table__description" /><col className="vo-lines-table__value" /></colgroup><thead><tr><th>Cost code</th><th>Description</th><th style={{ textAlign: 'right' }}>Signed net value</th></tr></thead><tbody>
            {form.lines.map((line, index) => <tr key={line.id || index}><td>{line.linkedVariationAccountItem ? <div className="vo-cost-code-authority" aria-label={`VO line ${index + 1} cost code`}><strong>{line.costCode}{line.costCodeDescription ? ` — ${line.costCodeDescription}` : ''}</strong><small>Formalises {line.linkedVariationAccountItem.reference}; its cost code is kept.</small></div> : draft && directPackageLine(index, line) ? <DirectPackageCostCode line={line} authority={vo.packageCostCodeAuthority} index={index} /> : draft ? <div className="vo-cost-code-authority">{!line.costCodeId && line.costCodeSourceEvidence ? <p className="vo-cost-code-authority__source">Current/source evidence: {line.costCodeSourceEvidence}</p> : null}<PrelimsCostCodePicker name={`VO line ${index + 1}`} options={costCodes.filter(option => permittedCode(index, option.code))} value={line.costCodeId ? line.costCode : ''} onChange={(code) => selectLineCostCode(index, code)} contextKey={`${vo.id}:${line.id || index}`} overlayClassName="vo-cost-code-picker-overlay" /><span className={`po-status-badge ${line.costCodeId && permittedCode(index, line.costCode) ? 'po-status-badge--success' : 'po-status-badge--warning'}`}>{line.costCodeId && permittedCode(index, line.costCode) ? 'Cost Code confirmed' : 'Needs Cost Code confirmation'}</span></div> : <span>{line.costCode}{line.costCodeDescription ? ` — ${line.costCodeDescription}` : ''}</span>}</td><td><input value={line.description} disabled={!draft} onChange={(e) => setLine(index, 'description', e.target.value)} /></td><td><input type="number" step="0.01" value={line.netValue} disabled={!draft} onChange={(e) => setLine(index, 'netValue', e.target.value)} /></td></tr>)}
          </tbody><tfoot><tr><th colSpan="2">Total Variation Order</th><th style={{ textAlign: 'right' }}>£{formatMoney(total)}</th></tr></tfoot></table></div>
          {draft && vo.termsOverride?.directInstruction ? <p>Lines may use any active company cost code. A line formalising a Variation Account line keeps that line's cost code; on issue its formal authority replaces the line's forecast exposure.</p> : null}
          {draft && packageCodeBlocked ? <p className="po-ce-drawer__errors" role="alert">{vo.packageCostCodeAuthority?.message || 'The package cost code could not be confirmed against Company Cost Codes.'} The draft is retained.</p> : null}
          {costCodeError ? <p className="po-ce-drawer__errors" role="alert">{costCodeError}</p> : null}
          <p>VAT treatment: {form.vatTreatment === 'inherit' ? 'Inherited from the original order' : form.vatTreatment}. Retention and terms: {form.retentionTreatment === 'inherit' ? 'Inherited from the original order' : form.retentionTreatment}.</p>
          {vo.sourceCommercialEvents?.length && (form.lines.length > 1 || vo.sourceCommercialEvents.length > 1) ? <div className="vo-allocation-readiness vo-screen-actions"><h3>Issue authority allocation</h3><p>Allocate each source CE explicitly to VO lines. Where historic certification exists, allocate that separately; BuildLite will not infer a distribution.</p>{vo.sourceCommercialEvents.map((source) => <div key={source.id} className="vo-allocation-source"><p><strong>{source.eventNumber}</strong> · CE authority £{formatMoney(source.approvedValue)} · Historic certified £{formatMoney(source.historicCertifiedValue || 0)}</p><div className="po-table-wrap"><table className="po-data-table"><thead><tr><th>VO line</th><th>Line value</th><th>CE authority allocated</th><th>Historic certified allocated</th></tr></thead><tbody>{form.lines.map((line) => { const allocation = allocationFor(line.id, source.id); return <tr key={`${source.id}-${line.id}`}><td>{line.costCode} · {line.description}</td><td>£{formatMoney(Number(line.netValue) || 0)}</td><td><input type="number" step="0.01" disabled={!draft} value={allocation?.allocatedValue ?? ''} onChange={(event) => setAllocation(line.id, source.id, 'allocatedValue', event.target.value)} /></td><td><input type="number" step="0.01" disabled={!draft || !(Number(source.historicCertifiedValue) || 0)} value={allocation?.historicCertifiedValue ?? '0'} onChange={(event) => setAllocation(line.id, source.id, 'historicCertifiedValue', event.target.value)} /></td></tr>; })}</tbody></table></div></div>)}</div> : null}
        </div></section>
        {vo.termsOverride?.directInstruction && vo.status !== 'issued' ? <section className="po-ce-drawer__section vo-screen-actions"><div className="po-ce-drawer__section-body"><h3>Direct instruction overlap review</h3><p>Refresh this review if new Commercial Event or Variation Account evidence has appeared since this instruction was created.</p>{overlapReview == null ? <button type="button" className="po-list-btn-secondary" disabled={busy} onClick={loadOverlapReview}>Review current overlaps</button> : <><ul>{overlapReview.length ? overlapReview.map((item) => <li key={`${item.type}:${item.id}`}><strong>{item.reference || item.id}</strong> · {item.type.replace('_', ' ')} · {item.status}</li>) : <li>No current open-risk overlap records.</li>}</ul><label className="po-ce-drawer__field po-ce-drawer__field--wide"><span>Re-review reason{overlapReview.length ? ' (required)' : ''}</span><textarea rows={2} value={overlapReason} onChange={(event) => setOverlapReason(event.target.value)} /></label><label><input type="checkbox" checked={overlapConfirmed} onChange={(event) => setOverlapConfirmed(event.target.checked)} /> I reviewed the current records shown above.</label><button type="button" className="po-btn-primary" disabled={busy || !overlapConfirmed || (overlapReview.length > 0 && !overlapReason.trim())} onClick={saveOverlapReview}>Save overlap re-review</button></>}</div></section> : null}
        {draft ? <div className="po-ce-drawer__actions vo-screen-actions"><button disabled={busy} className="po-list-btn-secondary" onClick={() => run('save')}>Save Draft</button><button disabled={busy || packageCodeBlocked} title={packageCodeBlocked ? 'Package cost code requires Company Cost Code correction' : undefined} className="po-btn-primary" onClick={() => run('submit')}>Submit</button></div> : null}
        {submitted ? <section className="po-ce-drawer__workflow vo-screen-actions"><label className="po-ce-drawer__field po-ce-drawer__field--wide"><span>Issue comment</span><textarea rows={2} value={issueComment} onChange={(e) => setIssueComment(e.target.value)} /></label><button disabled={busy} className="po-btn-primary" onClick={() => run('approveIssue')}>Approve &amp; Issue</button></section> : null}
        {vo.audit?.length ? <section className="po-ce-drawer__section"><div className="po-ce-drawer__section-body"><h3>Audit history</h3><ol className="po-ce-drawer__audit-list">{vo.audit.map((entry) => <li key={entry.id}><strong>{entry.action}</strong><span>{formatPoDateTime(entry.createdAt)}</span><span>{entry.actor || '—'}</span>{entry.comment ? <p>{entry.comment}</p> : null}</li>)}</ol></div></section> : null}
        <footer className="vo-formal-footer"><strong>Formal instruction against Purchase Order {vo.sourcePoNumber}</strong><p>This Variation Order does not replace the original Purchase Order.</p></footer>
        {vo.status === 'issued' ? (
          <article className="vo-print-document" aria-label="Subcontractor-facing Variation Order">
            <header className="vo-print-document__header">
              <p className="vo-print-document__company">{company.tradingName || company.companyName || 'BuildLite'}</p>
              <h1>VARIATION ORDER / FORMAL INSTRUCTION</h1>
              <p className="vo-print-document__reference">{formatVariationOrderReference(vo)}</p>
            </header>
            <dl className="vo-print-document__facts">
              <div><dt>Subcontractor</dt><dd>{vo.supplierLabel}</dd></div>
              <div><dt>Development</dt><dd>{vo.developmentName}</dd></div>
              <div><dt>Original Purchase Order</dt><dd>{vo.sourcePoNumber}</dd></div>
              <div><dt>Issue date</dt><dd>{formatPoDateTime(vo.issuedAt)}</dd></div>
              <div><dt>Source Commercial Event</dt><dd>{vo.sourceCommercialEvents?.[0]?.eventNumber || vo.reference || '—'}</dd></div>
            </dl>
            <section className="vo-print-document__instruction">
              <p><strong>You are instructed to carry out the following variation to the above Purchase Order:</strong></p>
              <p>{vo.description}</p>
              <table>
                <thead><tr><th>Cost code</th><th>Description</th><th>Signed net value</th></tr></thead>
                <tbody>{vo.lines.map((line) => <tr key={line.id || line.lineNumber}><td>{line.costCode}</td><td>{line.description}</td><td>£{formatMoney(line.netValue)}</td></tr>)}</tbody>
              </table>
              <p className="vo-print-document__total"><span>Variation Order value</span><strong>£{formatMoney(vo.totalNetValue)}</strong></p>
            </section>
            <section className="vo-print-document__terms">
              <p><strong>VAT:</strong> {vo.vatTreatment === 'inherit' ? 'VAT treatment follows the original Purchase Order.' : vo.vatTreatment}</p>
              <p>Retention, terms and conditions of the original Purchase Order continue to apply unless expressly varied by this instruction.</p>
            </section>
            <footer className="vo-print-document__authorisation">
              <p><strong>Authorised and issued by:</strong> {vo.issuedBy || '—'}</p>
              <p><strong>Issued:</strong> {formatPoDateTime(vo.issuedAt)}</p>
              <p>This Variation Order amends and does not replace the original Purchase Order.</p>
            </footer>
          </article>
        ) : null}
      </div>
    </PODrawerShell>
  );
}
