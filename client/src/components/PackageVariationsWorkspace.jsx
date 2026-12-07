import { Fragment, useEffect, useMemo, useState } from 'react';
import {useOptionalUnsavedChanges} from '../navigation/UnsavedChangesContext';
import {notifyCommercialChanged} from '../commercial/commercialEvents';
import { useBuildLitePermission } from '../auth/BuildLiteAuthProvider';
import { subscribeCommercialChanged } from '../commercial/commercialEvents';
import { listCommercialEventsByPackage } from '../commercialEvents/commercialEventStore';
import {
  getVariationOrder,
  listCertificateReadyVariationOrderLines,
  listVariationOrders,
} from '../api/variationOrders';
import { createVariationAccountItem, loadPackageVariationAccount, reviseVariationForecast } from '../api/variationAccounts';
import PackageCommercialEvents from './PackageCommercialEvents';
import DirectVariationOrderPanel from './DirectVariationOrderPanel';
import PackageVariationAccount from './PackageVariationAccount';
import PackageVariationGroups from './PackageVariationGroups';
import VariationOrderDrawer from './VariationOrderDrawer';
import PODrawerShell from './PODrawerShell';
import { buildPackageVariationRows } from '../payments/packageVariationAccountRows';
import { buildPackageTableCostCodeDisplay } from '../developments/developmentPackageTableDisplay';

const money = value => new Intl.NumberFormat('en-GB', {
  style: 'currency', currency: 'GBP', minimumFractionDigits: 2,
}).format(Number(value) || 0);

const signedMoney = value => {
  const amount = Number(value) || 0;
  return `${amount > 0 ? '+' : amount < 0 ? '-' : ''}${money(Math.abs(amount))}`;
};

const blankIndependentVariation = {
  description: '', contractorReference: '', contractorValue: '', qsForecast: '', reason: '', costCodeId: '',
};

export default function PackageVariationsWorkspace({
  order,
  pkg,
  refreshToken = 0,
  commercialEventTarget = null,
  variationAccountTarget = null,
  commercialEventsLoading = false,
  commercialEventsReady = true,
  onCommercialEventsChanged = null,
  onNavigateToLinkedCommercialEvent = null,
  onOpenCertificates = null,
}) {
  const packageId = pkg?.packageUuid || pkg?.id || order?.packageUuid || order?.packageId || order?.id;
  const canViewVa = useBuildLitePermission('variation_account.view');
  const canCreateVa = useBuildLitePermission('variation_account.create');
  const canForecast = useBuildLitePermission('variation_account.forecast_edit');
  const canCreateVo = useBuildLitePermission('vo.create');
  const [variationOrders, setVariationOrders] = useState([]);
  const [variationItems, setVariationItems] = useState([]);
  const [packageExposure, setPackageExposure] = useState(null);
  const [certification, setCertification] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(new Set());
  const [actionPanel, setActionPanel] = useState(null);
  // Valhalla UAT (S0019): a VO raised from a multi-code variation carries its lines; opening any
  // workbench action dismisses a clean multi-code variation form (unsaved entries are kept).
  const [voPrefill, setVoPrefill] = useState(null);
  const [dismissToken, setDismissToken] = useState(0);
  const openPanel = (panel, prefill = null) => { setVoPrefill(prefill); setActionPanel(panel); setDismissToken(value => value + 1); };
  const [selectedCeTarget, setSelectedCeTarget] = useState(commercialEventTarget);
  const [selectedVaTarget, setSelectedVaTarget] = useState(variationAccountTarget);
  const [selectedVo, setSelectedVo] = useState(null);
  const [voError, setVoError] = useState('');
  const [forecastEdit,setForecastEdit]=useState(null);
  const [forecastBusy,setForecastBusy]=useState(false);
  const [forecastFeedback,setForecastFeedback]=useState('');
  const [independentVariation, setIndependentVariation] = useState(blankIndependentVariation);
  const unsaved=useOptionalUnsavedChanges();
  // PO-001 Slice 6: on a contractual package a new variation is recorded on its own canonical
  // cost code; the package display code is never assumed when the order spans several codes.
  const [grouping, setGrouping] = useState({ groupingAvailable: false, costCodes: [] });
  const orderCodes = grouping.costCodes.filter(code => code.onPackageOrder);
  const codeRequired = grouping.groupingAvailable && orderCodes.length !== 1;
  const hasDraft=Boolean(forecastEdit)||Object.values(independentVariation).some(value=>String(value).trim());
  useEffect(()=>{if(!hasDraft)return;const unregister=unsaved?.registerUnsavedChanges({title:'Unsaved variation changes',message:'A forecast revision or new variation has unsaved changes.'});return ()=>unregister?.();},[hasDraft,unsaved]);
  useEffect(()=>{if(!hasDraft)return;const prevent=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',prevent);return()=>window.removeEventListener('beforeunload',prevent);},[hasDraft]);
  const [localRefresh, setLocalRefresh] = useState(0);

  const [creatingVariation, setCreatingVariation] = useState(false);
  const [createVariationError, setCreateVariationError] = useState('');

  const events = useMemo(() => {
    void refreshToken;
    void localRefresh;
    if (!order?.developmentId || !order?.orderKey) return [];
    return listCommercialEventsByPackage(order.developmentId, order.orderKey);
  }, [order?.developmentId, order?.orderKey, refreshToken, localRefresh]);

  useEffect(() => subscribeCommercialChanged(detail => {
    const event = detail?.detail || {};
    if (event.packageId && String(event.packageId) !== String(packageId)) return;
    setLocalRefresh(value => value + 1);
  }), [packageId]);

  useEffect(() => {
    let active = true;
    if (!packageId) return undefined;
    setLoading(true);
    setError('');
    Promise.all([
      listVariationOrders(packageId),
      canViewVa ? loadPackageVariationAccount(packageId) : Promise.resolve({ items: [], packageExposure: null }),
      listCertificateReadyVariationOrderLines(packageId),
    ]).then(([vos, account, ready]) => {
      if (!active) return;
      setVariationOrders(Array.isArray(vos) ? vos : []);
      setVariationItems(Array.isArray(account?.items) ? account.items : []);
      setPackageExposure(account?.packageExposure || null);
      setCertification(Array.isArray(ready?.lines) ? ready.lines : []);
    }).catch(cause => {
      if (active) setError(cause.message || 'The package Variation Account could not be loaded.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [packageId, canViewVa, localRefresh, refreshToken]);

  useEffect(() => {
    if (commercialEventTarget?.eventId) {
      setSelectedCeTarget(commercialEventTarget);
      setActionPanel('ce');
    }
  }, [commercialEventTarget, commercialEventTarget?.eventId, commercialEventTarget?.navigationKey]);

  useEffect(() => {
    if (variationAccountTarget?.itemId) {
      setSelectedVaTarget(variationAccountTarget);
      setActionPanel('va');
    }
  }, [variationAccountTarget]);

  const rows = useMemo(
    () => buildPackageVariationRows({ events, variationOrders, variationItems, certification, packageExposure }),
    [events, variationOrders, variationItems, certification, packageExposure]
  );
  const visibleRows = rows.filter(row => {
    if(filter==='all'&&row.supporting)return false;
    if (filter !== 'all' && row.kind !== filter) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [row.reference, row.description, row.status, ...row.costCodes, ...row.related]
      .some(value => String(value || '').toLowerCase().includes(query));
  });

  async function saveInlineForecast(){const submitted=forecastEdit;setForecastBusy(true);setForecastFeedback('Saving forecast');try{const saved=await reviseVariationForecast(submitted.id,{version:submitted.version,qsForecast:Number(submitted.amount),reason:submitted.reason});setVariationItems(items=>items.map(item=>item.id===saved.id?{...item,...saved}:item));setForecastEdit(current=>current===submitted?null:current);setForecastFeedback('Forecast saved');setLocalRefresh(v=>v+1);notifyCommercialChanged({source:'variation_forecast',packageId,developmentId:order.developmentId});}catch(e){setForecastFeedback(e.status&&e.status<500?e.message:'Save outcome needs verification. Refresh the saved position before retrying.');}finally{setForecastBusy(false);}}
  const provenance = order?.currentContractProvenance || {};
  const attention = rows.filter(row => row.attention).length;
  const exposureAvailable = canViewVa && packageExposure?.ready && packageExposure?.unresolvedExposure != null;

  function toggleExpanded(key) {
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  async function openVariationOrder(row) {
    setVoError('');
    try {
      const vo = await getVariationOrder(row.id);
      if (!vo || String(vo.id) !== String(row.id)
          || String(vo.packageId) !== String(packageId)
          || String(vo.orderKey) !== String(order.orderKey)) {
        throw new Error('The Variation Order does not belong to this subcontract package.');
      }
      setSelectedVo(vo);
    } catch (cause) {
      setVoError(cause.message || 'The Variation Order could not be opened.');
    }
  }

  function openCommercialEvent(row) {
    setSelectedCeTarget({ eventId: row.id, mode: 'view', navigationKey: `${row.id}:${Date.now()}` });
    setActionPanel('ce');
  }

  async function createIndependentVariation(event) {
    event.preventDefault();
    setCreatingVariation(true);
    setCreateVariationError('');
    try {
      const item = await createVariationAccountItem({
        packageId,
        description: independentVariation.description.trim(),
        contractorReference: independentVariation.contractorReference.trim() || null,
        contractorValue: independentVariation.contractorValue === '' ? null : Number(independentVariation.contractorValue),
        qsForecast: Number(independentVariation.qsForecast),
        reason: independentVariation.reason.trim(),
        contractorReason: independentVariation.reason.trim(),
        creationReason: independentVariation.reason.trim(),
        ...(grouping.groupingAvailable && independentVariation.costCodeId ? { costCodeId: independentVariation.costCodeId } : {}),
      });
      setIndependentVariation(blankIndependentVariation);
      setSelectedVaTarget({ itemId: item.id });
      setActionPanel('va');
      setLocalRefresh(value => value + 1);
    } catch (cause) {
      setCreateVariationError(cause.message || 'The independent variation could not be created.');
    } finally {
      setCreatingVariation(false);
    }
  }

  return <div className="po-variation-account">
    <header className="po-variation-account__header">
      <div>
        <p className="po-cert-detail__eyebrow">Subcontract package</p>
        <h2>Variation Account</h2>
        <p>Contractor positions, QS forecast liability and approved certification.</p>
      </div>
      <div className="po-variation-account__actions">
        <button type="button" className="po-list-btn-secondary" onClick={() => openPanel('ce')}>New / review CE</button>
        {canCreateVo ? <button type="button" className="po-list-btn-secondary" onClick={() => openPanel('vo')}>Create Variation Order</button> : null}
        {canCreateVa ? <button type="button" className="po-list-btn-secondary" onClick={() => { setCreateVariationError(''); openPanel('add-va'); }}>Add Variation</button> : null}
        {canViewVa ? <button type="button" className="po-list-btn-secondary" onClick={() => {setSelectedVaTarget(null);openPanel('va');}}>Authority and history</button> : null}
        <button type="button" className="po-list-btn-secondary" onClick={onOpenCertificates}>Open Certificates</button>
      </div>
    </header>

    <dl className="po-variation-account__summary" aria-label="Package variation account summary">
      {[['Current formal contract',order.commercialPosition?.currentFormalContract??provenance.currentContract??pkg?.currentContractValue],['Additional variation certification',order.commercialPosition?.additionalVariationCertification],['Package forecast liability',order.commercialPosition?.packageForecastLiability],['Remaining forecast liability to certify',order.commercialPosition?.remainingForecastLiability]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value==null?'Unavailable':money(value)}</dd></div>)}
    </dl>
    <p className="po-variation-account__forecast-note">Package forecast is before period-specific CVR absorption and Projected Adjustments.</p>
    <div className="po-variation-account__secondary" aria-label="Package commercial context"><span>Package unresolved exposure: <strong>{exposureAvailable?signedMoney(packageExposure.unresolvedExposure):'Unavailable'}</strong></span><span className={attention?'po-variation-attention':''}>Needs QS attention: <strong>{attention}</strong></span>{buildPackageTableCostCodeDisplay(pkg).multiCode ? <span title={buildPackageTableCostCodeDisplay(pkg).full}>Subcontract account across {buildPackageTableCostCodeDisplay(pkg).compact}</span> : <span>Package cost code {pkg?.costCode||order.costCode||'Unavailable'}</span>}
    <details><summary>Contract and forecast evidence{order.commercialPosition?.issues?.length||order.commercialPosition?.forecastIssues?.length?' · Review required':''}</summary><p>Original subcontract: {money(provenance.originalOrder??pkg?.originalOrderValue)} · Approved, not instructed: {signedMoney(provenance.approvedUninstructedValue)} · Effective issued VOs: {signedMoney(provenance.issuedVariationOrderValue)}</p>{[...(order.commercialPosition?.issues||[]),...(order.commercialPosition?.forecastIssues||[])].map((issue,i)=><p key={i}>{issue}</p>)}</details></div>

    <div className="po-variation-account__filters">
      <label><span className="sr-only">Search Variation Account</span><input className="input" type="search" placeholder="Search reference, description or cost code" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label><span className="sr-only">Filter record type</span><select className="input" value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All records</option><option value="ce">Commercial Events</option><option value="vo">Variation Orders</option><option value="va">QS Assessments</option></select></label>
    </div>

    {error ? <div role="alert" className="po-list-feedback po-list-feedback--error">{error}</div> : null}
    {voError ? <div role="alert" className="po-list-feedback po-list-feedback--error">{voError}</div> : null}
    {loading&&rows.length===0 || commercialEventsLoading || commercialEventsReady === false
      ? <p className="po-list-feedback">Loading package variation evidence…</p>
      : <div className="po-table-wrap po-variation-account__table-wrap"><table className="po-data-table po-variation-account__table po-variation-account__compact">
        <thead><tr><th>Variation / description</th><th>Contractor stated position</th><th>QS forecast liability</th><th>Formal VO</th><th>Approved certification</th><th>Remaining liability</th><th>Evidence</th></tr></thead>
        <tbody>{visibleRows.length?visibleRows.map(row=><Fragment key={row.key}><tr data-variation-key={row.key} className={row.attention?'po-variation-account__row--attention':''}>
          <td><strong>{row.reference}</strong><span className="po-variation-account__description">{row.description}</span>{row.kind!=='va'?<small>{row.kind==='ce'?'Commercial Event':'Variation Order'}</small>:null}{row.costCodes.some(code=>code!==(pkg?.costCode||order.costCode))?<small>{row.costCodes.join(', ')}</small>:null}</td>
          <td className="po-money">{row.contractorClaim==null?'—':money(row.contractorClaim)}</td>
          <td className="po-money">{row.forecast==null?(row.kind==='va'?'Pending forecast':'Source record'):money(row.forecast)}{row.kind==='ce'?<small>CE expected liability</small>:null}{canForecast&&row.kind==='va'&&row.item.status==='active'?<button className="po-cert-workspace__link" aria-label={'Revise forecast '+row.reference} aria-expanded={forecastEdit?.id===row.id} disabled={Boolean(forecastEdit&&forecastEdit.id!==row.id)} onClick={()=>setForecastEdit({id:row.id,version:row.item.version,amount:row.forecast==null?'':String(row.forecast),reason:''})}>Edit</button>:null}</td>
          <td className="po-money">{row.instructed==null?'—':money(row.instructed)}</td><td className="po-money">{row.certified==null?'—':money(row.certified)}</td><td className="po-money">{row.supporting?'Supporting only':row.remainingLiability==null?(row.remainingState||'Unavailable'):money(row.remainingLiability)}</td>
          <td>{row.attention?<span className="po-variation-attention">Review required</span>:null}<button className="po-cert-workspace__link" aria-expanded={expanded.has(row.key)} onClick={()=>toggleExpanded(row.key)}>Evidence</button></td>
        </tr>{forecastEdit?.id===row.id?<tr className="po-variation-forecast-editor"><td colSpan="7"><form onSubmit={e=>{e.preventDefault();saveInlineForecast();}} aria-label={'Revise forecast '+row.reference}><h4>{row.reference} · Revise QS forecast</h4><div className="po-commercial-editor"><label>Revised forecast (£)<input aria-label={row.reference+' revised forecast'} type="number" step="0.01" value={forecastEdit.amount} onChange={e=>setForecastEdit(v=>({...v,amount:e.target.value}))}/></label><label className="po-commercial-editor__narrative">Reason for revision<textarea rows="3" aria-label={row.reference+' forecast reason'} value={forecastEdit.reason} onChange={e=>setForecastEdit(v=>({...v,reason:e.target.value}))}/></label></div><div className="po-commercial-editor__actions"><button disabled={forecastBusy||forecastEdit.amount===''||!forecastEdit.reason.trim()}>{forecastBusy?'Saving forecast':'Save forecast'}</button><button type="button" disabled={forecastBusy} onClick={()=>setForecastEdit(null)}>Cancel</button></div></form></td></tr>:null}{expanded.has(row.key)?<tr className="po-variation-account__evidence"><td colSpan="7"><strong>{row.reference} · {row.status}</strong><p>{row.item?.authority?.exception||row.exposureNote||row.remainingNote||'Supporting commercial evidence'}</p>{row.unresolved!=null?<p>Unresolved exposure {signedMoney(row.unresolved)}</p>:null}{row.claimAssessmentDifference!=null?<p>Claim / forecast difference {signedMoney(row.claimAssessmentDifference)}</p>:null}<p>Cost codes: {row.costCodes.join(', ')||'Unavailable'} · Related: {row.related.join(', ')||'None'}</p>{row.applicationClaim!=null?<p>Payment application claim {money(row.applicationClaim)}; distinct from stated position and final entitlement.</p>:null}{row.kind==='vo'?<><p>VO total is counted once; line allocations provide supporting detail.</p><button onClick={()=>openVariationOrder(row)}>Open VO</button>{row.vo.lines?.map(line=><p key={line.id}>{line.costCode} · {line.description} · {money(line.netValue)}</p>)}</>:row.kind==='ce'?<button onClick={()=>openCommercialEvent(row)}>Open CE</button>:<button onClick={()=>{setSelectedVaTarget({itemId:row.id});setActionPanel('va');}}>Open assessment and authority</button>}</td></tr>:null}</Fragment>):<tr><td colSpan="7">No package variation records match the current filter.</td></tr>}</tbody>
        <tfoot><tr><td>Primary commercial totals<small>Supporting records excluded.</small></td>{['contractorClaim','forecast','instructed','certified','remainingLiability'].map(key=><td key={key} className="po-money">{visibleRows.filter(r=>!r.supporting).length&&visibleRows.filter(r=>!r.supporting).every(row=>row[key]!=null)?money(visibleRows.filter(r=>!r.supporting).reduce((sum,row)=>sum+Number(row[key]),0)):'—'}</td>)}<td>{visibleRows.length} rows</td></tr></tfoot>
      </table></div>}
    {loading&&rows.length>0?<p role="status">Refreshing saved evidence; unsaved forecast retained.</p>:null}
    {forecastFeedback?<p role="status">{forecastFeedback}</p>:null}
    {canViewVa ? <PackageVariationGroups packageId={packageId} canCreate={canCreateVa} refreshToken={refreshToken + localRefresh} onGroupingInfo={setGrouping} dismissToken={dismissToken} onRaiseVariationOrder={canCreateVo ? prefill => openPanel('vo', prefill) : null} onChanged={() => { setLocalRefresh(value => value + 1); notifyCommercialChanged({ source: 'variation_group', packageId, developmentId: order?.developmentId }); }} /> : null}
    <details className="po-variation-account__supporting"><summary>Supporting CE / VO records and history ({rows.filter(row=>row.supporting).length}){rows.some(row=>row.supporting&&row.attention)?` · ${rows.filter(row=>row.supporting&&row.attention).length} require review`:null}</summary>{rows.filter(row=>row.supporting).map(row=><div key={row.key}><strong>{row.reference}</strong> — {row.description} · {row.status}{row.attention?<span role="status"> Review authority</span>:null}<button onClick={()=>row.kind==='vo'?openVariationOrder(row):openCommercialEvent(row)}>Open {row.kind.toUpperCase()}</button></div>)}</details>

    {actionPanel ? <section className="po-variation-account__workbench" aria-label="Variation account workbench">
      <header><h3>{actionPanel === 'ce' ? 'Commercial Event workflow' : actionPanel === 'vo' ? 'Variation Order workflow' : actionPanel === 'add-va' ? 'Add independent variation' : 'Advanced authority and history'}</h3><button type="button" className="po-cert-workspace__link" onClick={() => setActionPanel(null)}>Close workbench</button></header>
      {actionPanel === 'ce' ? <PackageCommercialEvents order={order} refreshToken={refreshToken + localRefresh} commercialEventTarget={selectedCeTarget} commercialEventsLoading={commercialEventsLoading} commercialEventsReady={commercialEventsReady} onCommercialEventsChanged={() => { setLocalRefresh(value => value + 1); onCommercialEventsChanged?.(); }} onNavigateToLinkedCommercialEvent={onNavigateToLinkedCommercialEvent} /> : null}
      {actionPanel === 'vo' ? <DirectVariationOrderPanel key={voPrefill?.groupId || 'direct'} order={order} packageId={packageId} initialOpen prefill={voPrefill} onClose={() => { setActionPanel(null); setVoPrefill(null); }} onChanged={() => { setLocalRefresh(value => value + 1); notifyCommercialChanged({ source: 'variation-order', packageId, developmentId: order?.developmentId }); }} /> : null}
      {actionPanel === 'add-va' ? <PODrawerShell open wide ariaLabel="Add independent variation" onClose={()=>{if(!creatingVariation)setActionPanel(null);}}><form className="po-cert-application__form po-commercial-form" onSubmit={createIndependentVariation}><h3>Add independent variation</h3>
        <p>Record the contractor's position and the QS forecast as one independent package variation. This does not create a Commercial Event or Variation Order.</p>
        {createVariationError ? <div role="alert" className="po-list-feedback po-list-feedback--error">{createVariationError}</div> : null}
        <label><span>Description</span><textarea rows="4" aria-label="Independent variation description" className="input" value={independentVariation.description} onChange={event => setIndependentVariation(value => ({ ...value, description: event.target.value }))} /></label>
        <label><span>Contractor / supporting reference (optional)</span><input aria-label="Independent variation supporting reference" className="input" value={independentVariation.contractorReference} onChange={event => setIndependentVariation(value => ({ ...value, contractorReference: event.target.value }))} /></label>
        <label><span>Contractor claimed value (optional)</span><input aria-label="Independent variation contractor claimed value" className="input" type="number" step="0.01" value={independentVariation.contractorValue} onChange={event => setIndependentVariation(value => ({ ...value, contractorValue: event.target.value }))} /></label>
        <label><span>QS assessment / forecast</span><input aria-label="Independent variation QS assessment" className="input" type="number" step="0.01" value={independentVariation.qsForecast} onChange={event => setIndependentVariation(value => ({ ...value, qsForecast: event.target.value }))} /></label>
        {grouping.groupingAvailable
          ? <label><span>Cost code{codeRequired ? '' : ' (order code by default)'}</span><select aria-label="Independent variation cost code" className="input" value={independentVariation.costCodeId} onChange={event => setIndependentVariation(value => ({ ...value, costCodeId: event.target.value }))}>
            <option value="">{codeRequired ? 'Select cost code' : `${orderCodes[0]?.costCode || 'Order code'}`}</option>
            <optgroup label="On this order">{orderCodes.map(code => <option key={code.costCodeId} value={code.costCodeId}>{code.costCode}{code.description ? ` — ${code.description}` : ''}</option>)}</optgroup>
            <optgroup label="Other cost codes established in this development">{grouping.costCodes.filter(code => !code.onPackageOrder).map(code => <option key={code.costCodeId} value={code.costCodeId}>{code.costCode}{code.description ? ` — ${code.description}` : ''}</option>)}</optgroup>
          </select></label>
          : <label><span>Package cost code</span><input aria-label="Independent variation package cost code" className="input" value={pkg?.costCode || order?.costCode || ''} readOnly /></label>}
        <label><span>Reason / assessment basis</span><textarea rows="3" aria-label="Independent variation reason" className="input" value={independentVariation.reason} onChange={event => setIndependentVariation(value => ({ ...value, reason: event.target.value }))} /></label>
        <div><button type="submit" disabled={creatingVariation || !independentVariation.description.trim() || independentVariation.qsForecast === '' || !independentVariation.reason.trim() || (codeRequired && !independentVariation.costCodeId)}>{creatingVariation ? 'Adding…' : 'Add Variation'}</button><button type="button" className="po-cert-workspace__link" disabled={creatingVariation} onClick={() => { setIndependentVariation(blankIndependentVariation); setCreateVariationError(''); setActionPanel(null); }}>Cancel</button></div>
      </form></PODrawerShell> : null}
      {actionPanel === 'va' ? <PackageVariationAccount authorityOnly packageId={packageId} focusItemId={selectedVaTarget?.itemId || null} /> : null}
    </section> : null}

    <VariationOrderDrawer open={Boolean(selectedVo)} variationOrder={selectedVo} onChanged={vo => { setSelectedVo(vo); setLocalRefresh(value => value + 1); }} onClose={() => setSelectedVo(null)} />
  </div>;
}
