import { useEffect, useMemo, useRef, useState } from 'react';
import { useBuildLitePermission } from '../auth/BuildLiteAuthProvider';
import { createDirectVariationOrder, listDirectVariationOrderOverlaps } from '../api/variationOrders';
import { listVariationAccount } from '../api/variationAccounts';
import { listActiveCostCodesForSelect } from '../admin/costCodeMasterStore';
import { useOptionalUnsavedChanges } from '../navigation/UnsavedChangesContext';
import VariationOrderDrawer from './VariationOrderDrawer';
import PODrawerShell from './PODrawerShell';

const money = (value) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(value) || 0);
let lineSequence = 0;
const nextKey = () => `line-${++lineSequence}`;

// A blank line on the package code (inherited and confirmed by the server, as before), or the lines
// of an existing multi-code variation: one VO line per VA line, on that line's governed cost code.
function initialForm(order, prefill) {
  if (prefill) {
    return {
      description: prefill.description || '', reference: prefill.reference || '', reason: prefill.reason || '', treatment: 'link_variation_account',
      lines: prefill.lines.map((line) => ({ key: nextKey(), itemId: line.variationAccountItemId, itemReference: line.reference, costCodeId: line.costCodeId || '', costCode: line.costCode || '',
        costCodeLabel: line.costCodeLabel || line.costCode || '', description: line.description || '', amount: line.amount == null ? '' : String(line.amount) })),
    };
  }
  return { description: '', reference: '', reason: '', treatment: 'independent', lines: [{ key: nextKey(), itemId: '', costCodeId: '', costCode: order?.costCode || '', description: '', amount: '' }] };
}

/**
 * Direct Variation Order creation. One VO may carry several cost-code lines on any active company
 * cost code (Product Owner decision, 7 December 2026). When it formalises existing Variation
 * Account lines, each VO line is linked to its own VA line and cost code; issue replaces that
 * line's forecast exposure with formal authority (no duplicate liability).
 */
export default function DirectVariationOrderPanel({ order, packageId, onChanged = null, initialOpen = false, prefill = null, onClose = null }) {
  const allowed = useBuildLitePermission('vo.create');
  const [form, setForm] = useState(() => (initialOpen ? initialForm(order, prefill) : null));
  const [drawerOpen, setDrawerOpen] = useState(Boolean(initialOpen));
  const [variationOrder, setVariationOrder] = useState(null);
  const [items, setItems] = useState([]);
  const [overlaps, setOverlaps] = useState([]);
  const [costCodes, setCostCodes] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pristine = useRef(form ? JSON.stringify(form) : null);
  const navigation = useOptionalUnsavedChanges();

  useEffect(() => {
    let active = true;
    Promise.all([listVariationAccount(packageId), listDirectVariationOrderOverlaps(packageId)])
      .then(([value, overlapResult]) => { if (active) { setItems(value || []); setOverlaps(overlapResult?.records || []); } })
      .catch(() => { if (active) { setItems([]); setOverlaps([]); } });
    listActiveCostCodesForSelect({ fresh: true }).then((rows) => { if (active) setCostCodes(rows || []); }).catch(() => { if (active) setCostCodes([]); });
    return () => { active = false; };
  }, [packageId]);

  const dirty = Boolean(form) && JSON.stringify(form) !== pristine.current;
  useEffect(() => {
    if (!dirty) return undefined;
    return navigation?.registerUnsavedChanges({ title: 'Unsaved Variation Order', message: 'The Variation Order being created has not been saved.' });
  }, [dirty, navigation]);

  const itemById = useMemo(() => new Map(items.map((item) => [String(item.id), item])), [items]);
  if (!allowed || !order || !packageId) return null;

  const open = () => { const next = form || initialForm(order, prefill); pristine.current = form ? pristine.current : JSON.stringify(next); setForm(next); setDrawerOpen(true); };
  const close = () => { if (busy) return; setDrawerOpen(false); setForm(null); setError(''); onClose?.(); };
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const updateLine = (key, patch) => setForm((current) => ({ ...current, lines: current.lines.map((line) => line.key === key ? { ...line, ...patch } : line) }));
  const linked = form?.treatment === 'link_variation_account';
  const prefilled = Boolean(prefill);
  const chooseCode = (key, id) => {
    const code = costCodes.find((entry) => String(entry.id) === String(id));
    updateLine(key, code ? { costCodeId: code.id, costCode: code.code } : { costCodeId: '', costCode: order.costCode || '' });
  };
  const chooseItem = (key, id) => {
    const item = itemById.get(String(id));
    updateLine(key, { itemId: id, itemReference: item?.reference || '', costCodeId: item?.costCodeId || '', costCode: item?.costCode || '', costCodeLabel: item?.costCode || '' });
  };
  const total = (form?.lines || []).reduce((sum, line) => sum + (Number(line.amount) || 0), 0);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const created = await createDirectVariationOrder({
        developmentId: order.developmentId,
        packageId,
        sourcePoNumber: order.poNumbers?.[0] || order.poNumber,
        supplierId: order.supplierId,
        reference: form.reference.trim(),
        description: form.description.trim(),
        lines: form.lines.map((line) => ({ ...(line.costCodeId ? { costCodeId: line.costCodeId } : {}), costCode: line.costCode, description: line.description.trim() || form.description.trim(), netValue: Number(line.amount) })),
        directInstruction: {
          treatment: form.treatment,
          reason: form.reason,
          ...(linked ? { lineLinks: form.lines.map((line, lineIndex) => ({ lineIndex, variationAccountItemId: line.itemId })) } : { variationAccountItemId: null }),
          reviewedEvidence: overlaps.map(({ type, id }) => ({ type, id })),
        },
      });
      setVariationOrder(created);
      setForm(null);
      setDrawerOpen(false);
      onChanged?.(created);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  };

  const lineInvalid = (line) => line.amount === '' || !Number.isFinite(Number(line.amount)) || !(line.costCodeId || line.costCode) || (linked && !line.itemId);
  const invalid = !form?.description?.trim() || !form?.lines?.length || form.lines.some(lineInvalid) || (overlaps.length > 0 && !form?.reason?.trim()) || (linked && !form?.reason?.trim());

  return (
    <section className="po-module-card">
      <h3>Variation Orders</h3>
      {error && !drawerOpen ? <div role="alert" className="po-list-feedback po-list-feedback--error">{error}</div> : null}
      {form && drawerOpen ? (
        <PODrawerShell open onClose={close} wide ariaLabel="Create Variation Order"><div className="po-cert-application__form po-commercial-form"><h3>{prefilled ? `Raise Variation Order · ${prefill.groupReference || ''}` : 'Create Variation Order'}</h3>{error ? <div role="alert">{error}</div> : null}
          {prefilled ? <p role="note">Each line formalises its own Variation Account line on that line's cost code. Values are pre-filled from the QS forecast and remain editable; on issue the formal authority replaces the forecast exposure, without adding to it.</p> : null}
          <label><span>Description</span><textarea rows="3" aria-label="Variation Order description" className="input" value={form.description} onChange={(event) => update('description', event.target.value)} /></label>
          <label><span>Contractor / instruction reference (optional)</span><input aria-label="Variation Order reference" className="input" value={form.reference} onChange={(event) => update('reference', event.target.value)} /></label>
          {!prefilled ? <label>
            <span>Existing evidence treatment</span>
            <select aria-label="Existing evidence treatment" className="input" value={form.treatment} onChange={(event) => setForm((current) => ({ ...current, treatment: event.target.value, lines: current.lines.map((line) => ({ ...line, itemId: '', itemReference: '' })) }))}>
              <option value="independent">Independent instructed work</option>
              <option value="link_variation_account">Reconciles existing Variation Account items</option>
            </select>
          </label> : null}
          <div className="po-table-wrap direct-vo-lines"><table className="po-data-table" aria-label="Variation Order lines">
            <thead><tr><th>{linked ? 'Variation Account line / cost code' : 'Cost code'}</th><th>Line description</th><th>Signed net value (£)</th><th /></tr></thead>
            <tbody>{form.lines.map((line, index) => <tr key={line.key}>
              <td>{linked && prefilled ? <><strong>{line.itemReference}</strong> · {line.costCodeLabel || line.costCode}<small>Linked Variation Account line; its cost code is kept.</small></>
                : linked ? <><select aria-label={`Line ${index + 1} Variation Account item`} className="input" value={line.itemId} onChange={(event) => chooseItem(line.key, event.target.value)}>
                  <option value="">Select item</option>
                  {items.map((item) => <option key={item.id} value={item.id}>{item.reference} — {item.costCode} — {item.description}</option>)}
                </select>{line.itemId ? <small>Cost code {line.costCode} (from the Variation Account line)</small> : null}</>
                : <select aria-label={`Line ${index + 1} cost code`} className="input" value={line.costCodeId} onChange={(event) => chooseCode(line.key, event.target.value)}>
                  <option value="">{order.costCode ? `${order.costCode} (package cost code)` : 'Select cost code'}</option>
                  {costCodes.map((code) => <option key={code.id} value={code.id}>{code.code}{code.description || code.element ? ` — ${code.description || code.element}` : ''}</option>)}
                </select>}</td>
              <td><input aria-label={`Line ${index + 1} description`} className="input" value={line.description} placeholder={form.description} onChange={(event) => updateLine(line.key, { description: event.target.value })} /></td>
              <td><input aria-label={`Line ${index + 1} signed net value`} className="input" type="number" step="0.01" value={line.amount} onChange={(event) => updateLine(line.key, { amount: event.target.value })} /></td>
              <td>{form.lines.length > 1 ? <button type="button" className="po-cert-workspace__link" aria-label={`Remove line ${index + 1}`} onClick={() => setForm((current) => ({ ...current, lines: current.lines.filter((entry) => entry.key !== line.key) }))}>Remove</button> : null}</td>
            </tr>)}</tbody>
            <tfoot><tr><th colSpan="2">Total Variation Order</th><th className="po-money">{money(total)}</th><th /></tr></tfoot>
          </table></div>
          {!prefilled ? <button type="button" className="po-cert-workspace__link direct-vo-lines__add" onClick={() => setForm((current) => ({ ...current, lines: [...current.lines, { key: nextKey(), itemId: '', costCodeId: '', costCode: order.costCode || '', description: '', amount: '' }] }))}>Add line</button> : null}
          {overlaps.length ? <div role="note"><strong>Potential overlapping evidence reviewed</strong><ul>{overlaps.map((item) => <li key={`${item.type}:${item.id}`}>{item.reference} — {item.description} ({item.status})</li>)}</ul></div> : null}
          <label><span>{overlaps.length || linked ? 'Audited independent/linkage reason' : 'Commercial note (optional)'}</span><textarea rows="3" aria-label="Variation Order reason" className="input" value={form.reason} onChange={(event) => update('reason', event.target.value)} /></label>
          <button type="button" disabled={busy || invalid} onClick={create}>{busy ? 'Creating…' : 'Create Draft VO'}</button>
          <button type="button" disabled={busy} onClick={close}>Cancel</button>
        </div></PODrawerShell>
      ) : (
        <button type="button" onClick={open}>Create Variation Order</button>
      )}
      <VariationOrderDrawer open={Boolean(variationOrder)} variationOrder={variationOrder} onChanged={(next) => { setVariationOrder(next); onChanged?.(next); }} onClose={() => { setVariationOrder(null); onClose?.(); }} />
    </section>
  );
}
