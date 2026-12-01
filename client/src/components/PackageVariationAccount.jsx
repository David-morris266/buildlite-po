import { useEffect, useRef, useState } from 'react';
import {useOptionalUnsavedChanges} from '../navigation/UnsavedChangesContext';
import { useBuildLitePermission } from '../auth/BuildLiteAuthProvider';
import { notifyCommercialChanged } from '../commercial/commercialEvents';
import { refreshCertificatesForPackage } from '../payments/paymentCertificateServerCache';
import {
  getVariationAccountEvidence,
  allocateVariationAuthority,
  listEligibleVariationAuthority,
  listVariationChangeIdentities,
  listVariationAccount,
  reviseVariationForecast,
  reverseVariationAuthority,
  updateVariationChangeIdentity,
} from '../api/variationAccounts';

const gbp = value => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(value || 0));
const blank = { source: '', amount: '', overlapMode: 'additional', predecessorAllocationId: '', substitutedAmount: '', reason: '' };
const loadChangeIdentities = async id => {
  try { return await listVariationChangeIdentities(id) || []; }
  catch { return []; }
};

export default function PackageVariationAccount({ packageId, focusItemId = null, authorityOnly = false }) {
  const canAllocate = useBuildLitePermission('variation_account.authority_allocate');
  const canReviseForecast = useBuildLitePermission('variation_account.forecast_edit');
  const [items, setItems] = useState([]);
  const focused=useRef(null);
  const [evidence,setEvidence]=useState({});
  const [sources, setSources] = useState({});
  const [changeSources, setChangeSources] = useState({});
  const [forms, setForms] = useState({});
  const [error, setError] = useState('');
  const [feedback,setFeedback]=useState('');
  const [busy, setBusy] = useState(false);
  const [forecastEditor, setForecastEditor] = useState(null);
  const navigation=useOptionalUnsavedChanges();const forecastDirty=Boolean(forecastEditor&&(forecastEditor.amount!==forecastEditor.initialAmount||forecastEditor.reason.trim()));
  useEffect(()=>{if(!forecastDirty)return;const before=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);const unregister=navigation?.registerUnsavedChanges({title:'Unsaved variation forecast',message:'Save or deliberately discard the forecast revision before leaving.'});return()=>{window.removeEventListener('beforeunload',before);unregister?.();};},[forecastDirty,navigation]);
  const load = async () => {
    if (!packageId) return;
    const next = await listVariationAccount(packageId);
    setItems(next);
    return next;

  };
  useEffect(() => { load().catch(e => setError(e.message)); }, [packageId]);
  const form = id => forms[id] || blank;
  const set = (id, key, value) => setForms(current => ({ ...current, [id]: { ...(current[id] || blank), [key]: value } }));
  const run = async (action, change) => {
    setBusy(true);
    setError('');setFeedback('Saving');let recorded=false;
    try {
      await action();recorded=true;
      await refreshCertificatesForPackage(packageId);
      await load();
      const refreshed=await Promise.all(Object.keys(evidence).map(async id=>[id,await getVariationAccountEvidence(id)]));setEvidence(Object.fromEntries(refreshed));
      notifyCommercialChanged({ packageId, ...change });
      setFeedback('Saved');return true;
    } catch (e) {
      setFeedback('');setError(recorded?`Change recorded; evidence refresh failed. ${e.message}`:!e.status?`Save outcome needs verification. ${e.message}`:e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const allocate = item => {
    const f = form(item.id), [sourceType, sourceId] = f.source.split('|');
    return run(
      () => allocateVariationAuthority(item.id, { sourceType, sourceId, allocatedAmount: Number(f.amount), overlapMode: f.overlapMode, predecessorAllocationId: f.predecessorAllocationId || null, substitutedAmount: f.overlapMode === 'replaces' ? Number(f.substitutedAmount) : null, reason: f.reason }),
      { source: 'variation_account_authority', variationAccountItemId: item.id },
    );
  };
  const beginForecastRevision = item => setForecastEditor({ itemId: item.id, version:item.version, amount: item.qsForecast == null ? '' : String(item.qsForecast), initialAmount:item.qsForecast == null ? '' : String(item.qsForecast), reason: '' });
  const saveForecastRevision = async item => {
    const saved = await run(() => reviseVariationForecast(item.id, {
      version: forecastEditor.version,
      qsForecast: Number(forecastEditor.amount),
      reason: forecastEditor.reason.trim(),
    }), { source: 'variation_account_forecast', variationAccountItemId: item.id });
    if (saved) {
      setForecastEditor(null);
    }
  };
  useEffect(() => {
    if (!focusItemId || focused.current===focusItemId || !items.some(item => item.id === focusItemId)) return;focused.current=focusItemId;
    document.getElementById(`variation-account-item-${focusItemId}`)?.scrollIntoView?.({ block: 'start' });
  }, [focusItemId, items]);
  const changeIdentity = item => { const reason = window.prompt('Reason for changing the underlying change identity'); if (!reason) return; return run(() => updateVariationChangeIdentity(item.id, { version: item.version, sourceCommercialEventId: form(item.id).changeIdentity || null, reason }), { source: 'variation_account_change_identity', variationAccountItemId: item.id }); };
  if(authorityOnly)return <section className="po-module-card"><h3>Authority and history</h3><p>Routine QS forecasts are edited in the primary register. Select a variation for allocation, substitution and historical evidence.</p>{error?<p role="alert">{error}</p>:null}{feedback?<p role="status">{feedback}</p>:null}{items.filter(item=>!focusItemId||item.id===focusItemId).map(item=><details key={item.id} id={`variation-account-item-${item.id}`} open={focusItemId===item.id} onToggle={async e=>{if(!e.currentTarget.open||evidence[item.id])return;try{const detail=await getVariationAccountEvidence(item.id);setEvidence(v=>({...v,[item.id]:detail}));if(canAllocate){const next=await listEligibleVariationAuthority(item.id);setSources(v=>({...v,[item.id]:next}));}if(canReviseForecast){const next=await loadChangeIdentities(item.id);setChangeSources(v=>({...v,[item.id]:next}));}}catch(e){setError(e.message);}}}><summary>{item.reference} {item.description}</summary><AuthorityItem showForecast={false} evidence={evidence[item.id]} item={item} sources={sources[item.id]||[]} changeSources={changeSources[item.id]||[]} form={form(item.id)} set={(key,value)=>set(item.id,key,value)} allocate={()=>allocate(item)} saveChangeIdentity={()=>changeIdentity(item)} reverse={allocation=>{const reason=window.prompt('Reason for authority reversal');if(reason)run(()=>reverseVariationAuthority(item.id,allocation.id,reason),{source:'variation_account_authority_reversal'});}} canAllocate={canAllocate} canReviseForecast={canReviseForecast} busy={busy}/></details>)}</section>;
  return <section className="po-module-card"><h3>Variation Account</h3>{error?<p role="alert">{error}</p>:null}{feedback?<p role="status">{feedback}</p>:null}{/recorded|verification/.test(error)?<button onClick={async()=>{try{const latest=await load();await refreshCertificatesForPackage(packageId);const current=latest?.find(item=>item.id===forecastEditor?.itemId);if(current&&Number(current.qsForecast)===Number(forecastEditor.amount))setForecastEditor(null);else if(current)setForecastEditor(editor=>({...editor,version:current.version}));setError('');setFeedback('Saved evidence refreshed; review current values.');}catch(e){setError(e.message);}}}>Refresh saved evidence</button>:null}<div className="po-variation-table-scroll"><table className="po-variation-register"><thead><tr><th>Variation</th><th>Contractor stated value</th><th>QS anticipated liability</th><th>Formal VO</th><th>Certified to date</th><th>Remaining liability</th><th>Evidence / exceptions</th></tr></thead><tbody>{items.map(item=><RegisterRow key={item.id} item={item} canEdit={canReviseForecast&&item.status==='active'} busy={busy} editor={forecastEditor?.itemId===item.id?forecastEditor:null} begin={()=>beginForecastRevision(item)} update={setForecastEditor} save={()=>saveForecastRevision(item)} open={async()=>{try{const detail=await getVariationAccountEvidence(item.id);setEvidence(v=>({...v,[item.id]:detail}));if(canAllocate){const next=await listEligibleVariationAuthority(item.id);setSources(v=>({...v,[item.id]:next}));}if(canReviseForecast){const next=await loadChangeIdentities(item.id);setChangeSources(v=>({...v,[item.id]:next}));}}catch(e){setError(e.message);}}}><AuthorityItem showForecast={false} evidence={evidence[item.id]} item={item} sources={sources[item.id] || []} changeSources={changeSources[item.id] || []} form={form(item.id)} set={(key, value) => set(item.id, key, value)} allocate={() => allocate(item)} saveChangeIdentity={() => changeIdentity(item)} reverse={allocation => { const reason = window.prompt('Reason for authority reversal'); if (reason) run(() => reverseVariationAuthority(item.id, allocation.id, reason), { source: 'variation_account_authority_reversal', variationAccountItemId: item.id, allocationId: allocation.id }); }} canAllocate={canAllocate} canReviseForecast={canReviseForecast} forecastEditor={null} setForecastEditor={setForecastEditor} beginForecastRevision={() => beginForecastRevision(item)} saveForecastRevision={() => saveForecastRevision(item)} busy={busy} /></RegisterRow>)}</tbody></table></div>{!items.length?<p>No Variation Account items on this package.</p>:null}</section>;
}

function RegisterRow({item,canEdit,busy,editor,begin,update,save,open,children}){
 const a=item.authority||{};const [opened,setOpened]=useState(false);
 return <tr id={`variation-account-item-${item.id}`}><td><strong>{item.reference}</strong><span className="po-variation-description">{item.description}</span></td><td className="po-money">{item.contractorValue==null?'—':gbp(item.contractorValue)}</td><td>{editor?<><input aria-label={`${item.reference} revised QS Forecast`} type="number" step="0.01" value={editor.amount} onChange={e=>update(v=>({...v,amount:e.target.value}))}/><input aria-label={`${item.reference} forecast revision reason`} placeholder="Reason for revision" value={editor.reason} onChange={e=>update(v=>({...v,reason:e.target.value}))}/><button disabled={busy||editor.amount===''||!editor.reason.trim()} onClick={save}>Save revised forecast</button><button onClick={()=>update(null)}>Cancel</button></>:<><span className="po-money">{item.forecastStatus==='pending'||item.qsForecast==null?'Pending':gbp(item.qsForecast)}</span>{canEdit?<button onClick={begin}>Revise Forecast</button>:null}</>}</td><td className="po-money">{gbp(a.effectiveVoAuthority)}</td><td className="po-money">{item.cumulativeLockedCertification==null?'—':gbp(item.cumulativeLockedCertification)}</td><td className="po-money">{item.qsForecast==null?'Unknown':gbp(Number(item.qsForecast)-Number(item.cumulativeLockedCertification||0))}</td><td>{a.exception?<p role="alert">{a.exception}</p>:null}<details onToggle={e=>{if(e.currentTarget.open){setOpened(true);open();}}}><summary>Authority &amp; evidence</summary>{opened?children:null}</details></td></tr>;
}

function AuthorityItem({ showForecast=true,evidence,item, sources, changeSources, form, set, allocate, saveChangeIdentity, reverse, canAllocate, canReviseForecast, forecastEditor, setForecastEditor, beginForecastRevision, saveForecastRevision, busy }) {
  const p = (evidence?.authority||item.authority) || {}, allocations = p.allocations || [];
  const blurOnWheel = event => event.currentTarget.blur();
  const selectPredecessor = event => {
    const id = event.target.value, predecessor = allocations.find(allocation => allocation.id === id);
    set('predecessorAllocationId', id);
    set('substitutedAmount', predecessor ? Number(predecessor.effectiveAmount).toFixed(2) : '');
  };
  return <article id={`variation-account-item-${item.id}-authority`} className="po-cert-detail__readonly-note" tabIndex={-1}>
    <h4>Variation Account item {item.reference} — {item.description}</h4>
    <dl className="po-cert-detail__commercial-grid"><div><dt>QS Forecast</dt><dd>{item.exposureClassification === 'fully_instructed' ? 'Fully instructed — no additional forecast' : item.forecastStatus === 'pending' || item.qsForecast == null ? 'Pending assessment' : gbp(item.qsForecast)}</dd></div><div><dt>Allocated Commercial Event (CE) authority</dt><dd>{gbp(p.allocatedCeAuthority)}</dd></div><div><dt>Allocated Issued Variation Order (VO) authority</dt><dd>{gbp(p.allocatedVoAuthority)}</dd></div><div><dt>Effective recognised authority</dt><dd>{gbp(p.effectiveRecognisedAuthority)}</dd></div><div><dt>Remaining forecast exposure</dt><dd>{item.exposureClassification === 'fully_instructed' ? gbp(0) : p.remainingForecastExposure == null ? 'Forecast required' : gbp(p.remainingForecastExposure)}</dd></div></dl>
    {showForecast && canReviseForecast && item.status === 'active' ? forecastEditor ? <div className="po-cert-application__form">
      <label><span>Revised QS Forecast</span><input aria-label={`${item.reference} revised QS Forecast`} className="input" type="number" step="0.01" value={forecastEditor.amount} onWheel={blurOnWheel} onChange={event => setForecastEditor(current => ({ ...current, amount: event.target.value }))} /></label>
      <label><span>Reason</span><input aria-label={`${item.reference} forecast revision reason`} className="input" value={forecastEditor.reason} onChange={event => setForecastEditor(current => ({ ...current, reason: event.target.value }))} /></label>
      <button type="button" disabled={busy || forecastEditor.amount === '' || !forecastEditor.reason.trim()} onClick={saveForecastRevision}>Save revised forecast</button>
      <button type="button" disabled={busy} onClick={() => setForecastEditor(null)}>Cancel</button>
    </div> : <button type="button" disabled={busy} onClick={beginForecastRevision}>Revise Forecast</button> : null}
    {canReviseForecast && item.status === 'active' ? <div className="po-cert-application__form"><label><span>Underlying change</span><select className="input" value={form.changeIdentity ?? item.sourceCommercialEventId ?? ''} onChange={event => set('changeIdentity', event.target.value)}><option value="">Independent change exposure</option>{changeSources.map(source => <option key={source.id} value={source.id}>{source.reference} — {source.description}</option>)}</select></label><button type="button" disabled={busy || (form.changeIdentity ?? item.sourceCommercialEventId ?? '') === (item.sourceCommercialEventId ?? '')} onClick={saveChangeIdentity}>Save change identity</button></div> : null}
    {evidence?.contractorPositionHistory?.length?<details><summary>Contractor quotation / claim history</summary><ul>{evidence.contractorPositionHistory.map(entry=><li key={entry.id}>{gbp(entry.value)} ? {entry.sourceType==='application_line'?'Payment claim; not final entitlement':'Contractor quotation / stated position'} ? {entry.reason}</li>)}</ul></details>:null}
    {p.exception ? <div role="alert" className="po-list-feedback po-list-feedback--error">{p.exception}</div> : null}
    {p.substitutions?.length?<details><summary>Authority substitutions</summary>{p.substitutions.map(s=><p key={s.id}>{s.predecessorAllocationId} to {s.successorAllocationId}: {gbp(s.substitutedAmount)}. {s.reason}</p>)}</details>:null}{allocations.length ? <ul>{allocations.map(a => <li key={a.id}>{a.sourceType === 'payment_authority' ? (a.allocationKind==='credit_retirement'?'Payment Authority credit retirement':'Payment Authority') : a.sourceType === 'commercial_event' ? 'Commercial Event (CE)' : 'Issued Variation Order (VO)'} {a.sourceReference} {a.approvalCertificateNumber!=null?`Certificate ${a.approvalCertificateNumber}`:null}{a.creditCertificateNumber!=null?` / Credit certificate ${a.creditCertificateNumber}`:null} {a.decisionId?` / Decision ${a.decisionId}`:null} {a.createdAt} {a.createdBy?.displayName}: allocated {gbp(a.allocatedAmount)}, effective {gbp(a.effectiveAmount)}. {a.reason} {a.creditAssessmentId?`Credit assessment ${a.creditAssessmentId}`:null} {canAllocate && a.allocationKind === 'authority' ? <button type="button" disabled={busy} onClick={() => reverse(a)}>Reverse</button> : null}</li>)}</ul> : <p>No authority linked.</p>}
    {canAllocate ? <div className="po-cert-application__form">
      <label><span>Authority source</span><select className="input" value={form.source} onChange={e => set('source', e.target.value)}><option value="">Select eligible authority</option>{sources.filter(s => Math.abs(s.availableAmount) > .004).map(s => <option key={`${s.sourceType}|${s.sourceId}`} value={`${s.sourceType}|${s.sourceId}`}>{s.sourceType === 'commercial_event' ? 'Commercial Event (CE)' : 'Issued Variation Order (VO)'} {s.reference} — {gbp(s.availableAmount)} available</option>)}</select></label>
      <label><span>Signed allocation</span><input className="input" type="number" step="0.01" value={form.amount} onWheel={blurOnWheel} onChange={e => set('amount', e.target.value)} /></label>
      <label><span>Commercial treatment</span><select className="input" value={form.overlapMode} onChange={e => set('overlapMode', e.target.value)}><option value="additional">Additional authority</option><option value="replaces">Replaces existing authority</option></select></label>
      {form.overlapMode === 'replaces' ? <><label><span>Authority being replaced</span><select className="input" value={form.predecessorAllocationId} onChange={selectPredecessor}><option value="">Select existing allocation</option>{allocations.filter(a => Math.abs(a.effectiveAmount) > .004).map(a => <option key={a.id} value={a.id}>{a.sourceReference} — {gbp(a.effectiveAmount)}</option>)}</select></label><label><span>Amount replaced</span><input className="input" type="number" step="0.01" value={form.substitutedAmount} onWheel={blurOnWheel} onChange={e => set('substitutedAmount', e.target.value)} /></label></> : null}
      <label><span>Reason</span><textarea rows="3" className="input" value={form.reason} onChange={e => set('reason', e.target.value)} /></label>
      <button type="button" disabled={busy || !form.source || !form.amount || !form.reason || (form.overlapMode === 'replaces' && (!form.predecessorAllocationId || !form.substitutedAmount))} onClick={allocate}>Link authority</button>
    </div> : null}
  </article>;
}
