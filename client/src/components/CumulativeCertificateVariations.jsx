import {Fragment,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useOptionalUnsavedChanges} from '../navigation/UnsavedChangesContext';
import {useBuildLitePermission} from '../auth/BuildLiteAuthProvider';
import {listCumulativeVariations,saveCumulativeVariation,withdrawVariationAssessment} from '../api/paymentCertificates';
import {saveVariationGroup} from '../api/variationAccounts';
import {listPaymentApplications,revisePaymentApplication} from '../api/paymentApplications';
import {getAccountCostCodes} from '../api/packages';
import {refreshCertificatesForPackage} from '../payments/paymentCertificateServerCache';
import {LegacyVariationEvidence} from './LegacyCertificateVariationEvidence';
import PackageVariationGroups from './PackageVariationGroups';
import ApplicationVariationLineEntry from './ApplicationVariationLineEntry';

// Approved two-section variation account (Product Owner, 11 Dec 2026). One continuous account:
// Issued Variation Orders (valued at the VO, certify progress only) above Application variations not
// formally ordered (contractor claim, QS assessed value, then certification). The contractor's overall
// claim, the application to date, the QS assessed value and this certificate's movement are separate
// facts; the assessed value and the certification of a variation are saved together in one governed
// request (forecast authority and history on the server). This certificate is entered directly. An
// application variation cannot be released until its value is assessed. A routine partial release needs
// no comment; a comment is needed where the value differs from the claim, for a negative adjustment and
// above the issued VO value. Payment approval uses the server's own uncovered-expenditure calculation.
// The save, verification and submission protections assured in 7ba8269 are unchanged: each variation is
// saved by its own request (a multi-code variation in one request), an unconfirmed outcome is retried
// with the identical request, and a confirmed write keeps its protection until current evidence shows it.

const gbp=v=>v==null||!Number.isFinite(Number(v))?'—':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(v)||0);
const number=v=>v==null?'':String(v);
const pence=v=>Math.round(Number(v)*100);
const round2=v=>Math.round(Number(v)*100)/100;
const AGREED='Agreed as claimed';
const DEFAULT_BASES=['Agreed cumulative application assessment','Previous certification carried forward; no current draw','QS assessment carried forward unchanged; revised claim recorded','Certified against the assessed value','Certified against the issued VO',AGREED];
const reasonText=basis=>DEFAULT_BASES.includes(String(basis||'').trim())?'':String(basis||'');
const uncertainFailure=e=>!e?.status||e.status>=500||e.code==='request-in-flight';
const exceeds=(value,limit)=>pence(limit)>=0?pence(value)>pence(limit):pence(value)<pence(limit);
const selectAll=e=>{try{e.target.select();}catch{/* not selectable in this browser */}};
const isBlank=v=>String(v??'').trim()==='';
const num=v=>isBlank(v)?0:Number(v);
const codeKey=v=>String(v||'').toLowerCase().replace(/\s+/g,'').split(/[—–-]/)[0];
const newLine=()=>({key:crypto.randomUUID(),costCodeId:'',claim:'',applied:'',value:'',thisCert:'',comment:''});

// The approved comment rules, mirroring the server (variationAssessmentReasonRule). Returns the prompt, or ''.
function valuationNeed(claim,value){
 if(isBlank(value)||!Number.isFinite(Number(value)))return '';
 if(isBlank(claim))return 'Comment needed · no contractor claim';
 if(pence(value)===pence(claim))return '';
 return pence(value)===0?'Comment needed · claim rejected':'Comment needed · value differs from claim';
}
function certificationNeed({previous,current,vo,value}){
 if(!Number.isFinite(current))return '';
 const direction=Math.sign(pence(previous)||pence(vo||0)||pence(value||0)||pence(previous+current))||1;
 if(Math.sign(pence(current))===-direction)return 'Comment needed · negative adjustment';
 if(vo&&exceeds(previous+current,vo))return 'Comment needed · above the VO value';
 return '';
}

export default function CumulativeCertificateVariations({packageId,certificate,editable,onChanged,onDirtyChange,onSavedPosition,applicationRefreshKey=0,onApplicationRevised}){
 const canAssess=useBuildLitePermission('variation_account.assess'),canCreate=useBuildLitePermission('variation_account.create'),canValue=useBuildLitePermission('variation_account.forecast_edit'),canReviseApplication=useBuildLitePermission('application.record');
 const [data,setData]=useState({rows:[],sources:[]}),[drafts,setDrafts]=useState({}),[states,setStates]=useState({}),[error,setError]=useState(''),[showRecovery,setShowRecovery]=useState(false),[expandedEvidence,setExpandedEvidence]=useState({});
 const [accountCodes,setAccountCodes]=useState({contract:false,codes:[]});
 // Multi-code variations: inline line entries (group id -> item id -> line entry).
 const [groupDrafts,setGroupDrafts]=useState({}),[groupStates,setGroupStates]=useState({}),[expandedGroups,setExpandedGroups]=useState({});
 // Added rows: issued VOs/approved CEs not yet on the account ('source:'), unlinked application claims
 // ('app:') and new variations ('new:'). Drafts and save states are keyed by the row key.
 const [added,setAdded]=useState([]),[addedDrafts,setAddedDrafts]=useState({}),[addedStates,setAddedStates]=useState({});
 const [saving,setSaving]=useState(false),[verifying,setVerifying]=useState(false),[summary,setSummary]=useState(null),[confirmDiscard,setConfirmDiscard]=useState(false),[appLinesOpen,setAppLinesOpen]=useState(false);
 const [combineTarget,setCombineTarget]=useState(null),[combineBusy,setCombineBusy]=useState(false),[combineError,setCombineError]=useState('');
 const [hosts,setHosts]=useState({}),[openRequest,setOpenRequest]=useState(null),[activeGroup,setActiveGroup]=useState(null);
 const [appliedOpen,setAppliedOpen]=useState({});
 const hostCallbacks=useRef(new Map());const hostRef=id=>{if(!hostCallbacks.current.has(id))hostCallbacks.current.set(id,el=>setHosts(c=>(c[id]||null)===el?c:el?{...c,[id]:el}:Object.fromEntries(Object.entries(c).filter(([k])=>k!==id))));return hostCallbacks.current.get(id);};
 const inFlight=useRef(new Set());
 const baseRef=useRef('');const [loadedScope,setLoadedScope]=useState(null);
 const seq=useRef(0),scopeRef=useRef(''),draftRef=useRef(drafts);draftRef.current=drafts;
 const statesRef=useRef(states);statesRef.current=states;const groupDraftRef=useRef(groupDrafts);groupDraftRef.current=groupDrafts;const groupStateRef=useRef(groupStates);groupStateRef.current=groupStates;
 const addedDraftRef=useRef(addedDrafts);addedDraftRef.current=addedDrafts;const addedStateRef=useRef(addedStates);addedStateRef.current=addedStates;
 const scope=`${packageId}:${certificate?.id}:${applicationRefreshKey}`;
 const load=async()=>{const request=++seq.current;setLoadedScope(null);const result=await listCumulativeVariations(packageId,certificate.id);if(request===seq.current){setLoadedScope(scope);setData(result);}return request===seq.current?result:null;};
 useEffect(()=>{const previousScope=scopeRef.current;scopeRef.current=scope;if(previousScope&&previousScope!==scope&&baseRef.current===`${packageId}:${certificate?.id}`)setStates(current=>Object.fromEntries(Object.entries(current).map(([key,value])=>[key,value.status==='Saving'?{...value,status:'Application changed; verify the earlier save before retrying.',failed:true}:value])));if(baseRef.current!==`${packageId}:${certificate?.id}`){baseRef.current=`${packageId}:${certificate?.id}`;setDrafts({});setStates({});setGroupDrafts({});setGroupStates({});setAdded([]);setAddedDrafts({});setAddedStates({});setSummary(null);setData({rows:[],sources:[]});}load().catch(e=>setError(e.message));return()=>{seq.current++;};},[scope,certificate?.version]);
 useEffect(()=>{let live=true;Promise.resolve().then(()=>getAccountCostCodes(packageId)).then(result=>{if(live)setAccountCodes(result||{contract:false,codes:[]});}).catch(()=>{if(live)setAccountCodes({contract:false,codes:[]});});return()=>{live=false;};},[packageId]);
 const clearSettledSummary=()=>{setSummary(s=>s&&['ok','info'].includes(s.kind)?null:s);setConfirmDiscard(false);};
 // Client-owned codes as the account endpoint returns them: {costCodeId, code, label: 'code — trade — element', active}.
 // Variations may use any active, unique company cost code (variationCodes, package codes first);
 // the account's own codes are the fallback where the server offers no wider list.
 const codeSource=(accountCodes.variationCodes||[]).length?accountCodes.variationCodes:(accountCodes.codes||[]);
 const codes=codeSource.filter(c=>c.active!==false).map(c=>{const code=String(c.code??c.costCode??'');const label=String(c.label||'');const name=c.description||(label.startsWith(code)?label.slice(code.length).replace(/^\s*[—–-]\s*/,''):label);return {costCodeId:c.costCodeId,costCode:code,description:name,onOrder:c.orderLine===true};});
 const orderCodes=codes.filter(c=>c.onOrder);
 // The issued VO's own reference for a variation it formalises.
 const voRef=row=>{const a=(row?.authority?.allocations||[]).find(x=>x.sourceType==='variation_order_line'&&Number(x.effectiveAmount)!==0);return a?.sourceReference?String(a.sourceReference).split('/').pop():'';};
 const codeText=(code,id)=>{const found=(id&&codes.find(c=>String(c.costCodeId)===String(id)))||(code&&codes.find(c=>codeKey(c.costCode)===codeKey(code)));if(found)return {code:found.costCode,name:found.description||''};return {code:code||'',name:''};};
 const isVoRow=row=>row.section?row.section==='issued_vo':Number(row.authority?.effectiveVoAuthority||0)!==0;
 const voValueOf=row=>row.voValue!=null?Number(row.voValue):Number(row.authority?.effectiveVoAuthority||0)||null;
 // A formalised variation keeps the contractor's recorded overall claim (facts flow once); the VO value
 // stands in only where no contractor claim was ever recorded.
 const voClaimOf=row=>row.contractorPosition!=null?Number(row.contractorPosition):voValueOf(row);
 const assessedOf=row=>row.forecastStatus!=='pending'&&row.qsForecast!=null?Number(row.qsForecast):null;

 // ---- Existing single-code rows ------------------------------------------------------------------
 // claim: the contractor's overall claim; applied: the application to date ('' = same as the claim, or
 // the VO value on an issued VO); value: QS assessed value; thisCert: this certificate's movement.
 const blank=row=>{const vo=isVoRow(row),claim=vo?'':number(row.contractorPosition??row.claimToDate);const same=row.claimToDate==null||pence(row.claimToDate)===pence(vo?voClaimOf(row):(row.contractorPosition??row.claimToDate));
  return {claim,applied:same?'':number(row.claimToDate),value:vo||assessedOf(row)==null?'':number(assessedOf(row)),thisCert:row.assessment?number(row.assessment.currentAssessment):'',comment:vo?reasonText(row.assessment?.basis):(reasonText(row.valuationBasis)||reasonText(row.assessment?.basis)),description:row.description,claimAmendmentReason:'',dirty:false};};
 const appliedOf=(row,d)=>!isBlank(d.applied)?d.applied:isVoRow(row)?number(row.claimToDate??voClaimOf(row)):d.claim;
 const edit=(key,row,field,value)=>{setDrafts(current=>{const base=current[key]||blank(row);return {...current,[key]:{...base,[field]:value,dirty:true,expectedToken:base.expectedToken||row.token||data.baseToken}};});
  setStates(s=>s[key]?.invalid?{...s,[key]:s[key].committed?{...s[key],invalid:false}:{}}:s);clearSettledSummary();};
 const claimAmended=(row,d)=>Boolean(row.claimLineId)&&!isBlank(appliedOf(row,d))&&pence(appliedOf(row,d))!==pence(row.claimToDate);
 const singleNeed=(row,d)=>{const vo=isVoRow(row),init=blank(row);const v=vo||d.value===init.value?'':valuationNeed(d.claim,d.value);const c=isBlank(d.thisCert)?'':certificationNeed({previous:Number(row.previousCertified||0),current:Number(d.thisCert),vo:vo?voValueOf(row):null,value:vo?voValueOf(row):(isBlank(d.value)?null:Number(d.value))});return c||v;};
 // The governed request for a changed single-code row, or {error}.
 function planSingle(row,d){
  const name=row.contractorReference||row.description||row.reference,vo=isVoRow(row),init=blank(row),previous=Number(row.previousCertified||0);
  const applied=appliedOf(row,d);
  if(!vo&&isBlank(d.claim))return {error:`${name}: enter the contractor claim.`};
  if(!vo&&!Number.isFinite(Number(d.claim)))return {error:`${name}: the contractor claim must be an amount.`};
  if(isBlank(applied)||!Number.isFinite(Number(applied)))return {error:`${name}: the application to date must be an amount.`};
  if(!isBlank(d.value)&&!Number.isFinite(Number(d.value)))return {error:`${name}: the assessed value must be an amount.`};
  if(!isBlank(d.thisCert)&&!Number.isFinite(Number(d.thisCert)))return {error:`${name}: this certificate must be an amount.`};
  if(!vo&&isBlank(d.value)&&!isBlank(init.value))return {error:`${name}: an assessed value cannot be removed here. Enter the revised value.`};
  if(isBlank(d.thisCert)&&!isBlank(init.thisCert))return {error:`${name}: to remove this certificate's saved entry, use Withdraw draft assessment in the row details.`};
  const current=num(d.thisCert);
  if(!vo&&pence(current)!==0&&isBlank(d.value))return {error:`${name}: assess the value before releasing payment.`};
  if(!vo&&!isBlank(d.value)&&exceeds(previous+current,Number(d.value)))return {error:`${name}: certified to date would exceed the assessed value.`};
  if(claimAmended(row,d)&&!d.claimAmendmentReason.trim())return {error:`${name}: give the reason for amending the claim recorded on this application.`};
  const need=singleNeed(row,d);if(need&&!d.comment.trim())return {error:`${name}: ${need.replace('Comment needed · ','add a comment (')})`};
  const contractorValue=!vo&&(d.claim!==init.claim||row.contractorPosition==null)?d.claim:undefined;
  const valueChanged=!vo&&!isBlank(d.value)&&(d.value!==init.value||(d.comment!==init.comment&&!isBlank(d.comment)));
  const thisChanged=!isBlank(d.thisCert)&&(d.thisCert!==init.thisCert||d.comment!==init.comment);
  if((contractorValue!==undefined||valueChanged)&&!canValue)return {error:`${name}: you do not have permission to record contractor claims or assessed values.`};
  if(thisChanged&&!canAssess)return {error:`${name}: you do not have permission to certify variations.`};
  const comment=d.comment.trim();
  return {request:{requestId:crypto.randomUUID(),applicationId:data.application.id,variationAccountItemId:row.variationAccountItemId,expectedToken:d.expectedToken||row.token||data.baseToken,description:d.description,claimToDate:applied,
   contractorValue,qsAssessedValue:valueChanged?d.value:undefined,valuationBasis:valueChanged?(comment||undefined):undefined,
   thisCertificate:thisChanged?d.thisCert:undefined,basis:thisChanged?(comment||undefined):undefined,claimAmendmentReason:d.claimAmendmentReason||undefined}};
 }
 // Current evidence shows a cumulative save only when every value it sent is present.
 const showsRequest=(r,q)=>Boolean(r)&&pence(r.claimToDate)===pence(q.claimToDate)
  &&(q.thisCertificate===undefined||(Boolean(r.assessment)&&pence(r.assessment.currentAssessment)===pence(q.thisCertificate)))
  &&(q.assessmentToDate===undefined||(Boolean(r.assessment)&&pence(r.assessmentToDate)===pence(q.assessmentToDate)))
  &&(q.qsAssessedValue===undefined||(r.qsForecast!=null&&pence(r.qsForecast)===pence(q.qsAssessedValue)))
  &&(q.contractorValue===undefined||(r.contractorPosition!=null&&pence(r.contractorPosition)===pence(q.contractorValue)));

 // ---- Multi-code variations ----------------------------------------------------------------------
 const lineInit=row=>({claim:row.variationGroup?.allocatedClaim!=null?String(row.variationGroup.allocatedClaim):'',value:assessedOf(row)==null?'':String(assessedOf(row)),thisCert:row.assessment?String(row.assessment.currentAssessment):'',comment:isVoRow(row)?reasonText(row.assessment?.basis):(reasonText(row.valuationBasis)||reasonText(row.assessment?.basis))});
 const groupLine=(snapshot,gid,row)=>({...lineInit(row),...(snapshot[gid]?.lines?.[row.variationAccountItemId]||{})});
 const lineChanged=(snapshot,gid,row)=>{const d=snapshot[gid]?.lines?.[row.variationAccountItemId];if(!d)return false;const init=lineInit(row);return ['claim','value','thisCert','comment'].some(f=>d[f]!==init[f]);};
 const editGroup=(gid,row,field,value)=>{setGroupDrafts(c=>{const cur=c[gid]||{lines:{}};return {...c,[gid]:{...cur,lines:{...cur.lines,[row.variationAccountItemId]:{...lineInit(row),...(cur.lines[row.variationAccountItemId]||{}),[field]:value}}}};});setGroupStates(s=>s[gid]?.invalid?{...s,[gid]:s[gid].committed?{...s[gid],invalid:false}:{}}:s);clearSettledSummary();};
 const groupVo=lines=>lines.every(isVoRow);

 // ---- Added rows -----------------------------------------------------------------------------------
 const contract=accountCodes.contract===true;
 const sourceSeed=s=>({origin:'source',source:s,contractorReference:'',description:s.description||'',lines:[{...newLine(),key:'l1'}]});
 const appSeed=u=>({origin:'application',application:u,contractorReference:u.contractorReference||'',description:u.description||'',lines:[{...newLine(),key:'l1',claim:String(u.claimToDate??'')}]});
 const addedKeys=()=>{const keys=[];const seen=new Set();const push=k=>{if(!seen.has(k)){seen.add(k);keys.push(k);}};
  for(const s of data.sources||[])push('source:'+s.id);
  if(contract)for(const u of data.unmatchedClaims||[])push('app:'+u.id);
  for(const entry of added)push(entry.key);
  for(const [k,v] of Object.entries(addedStates))if(v.committed||v.pending)push(k);
  return keys;};
 const addedSeed=key=>key.startsWith('source:')?(()=>{const s=(data.sources||[]).find(x=>'source:'+x.id===key);return s?sourceSeed(s):null;})():key.startsWith('app:')?(()=>{const u=(data.unmatchedClaims||[]).find(x=>'app:'+x.id===key);return u?appSeed(u):null;})():null;
 const addedEntry=key=>{const draft=addedDrafts[key];if(draft)return draft;const state=addedStates[key];if(state?.committedDraft)return state.committedDraft;if(state?.pendingDraft)return state.pendingDraft;
  if(key.startsWith('source:')||key.startsWith('app:'))return addedSeed(key);
  return added.find(e=>e.key===key)?.entry||null;};
 // A seeded row's line keys are fixed ('l1'), so comparing against the seed is stable.
 const addedChanged=key=>{if(key.startsWith('new:'))return true;const d=addedDrafts[key];if(!d)return false;return JSON.stringify(d)!==JSON.stringify(addedSeed(key));};
 const editAdded=(key,mutate)=>{setAddedDrafts(c=>{const cur=c[key]||addedEntry(key);if(!cur)return c;return {...c,[key]:mutate({...cur,lines:cur.lines.map(l=>({...l}))})};});setAddedStates(s=>s[key]?.invalid?{...s,[key]:s[key].committed?{...s[key],invalid:false}:{}}:s);clearSettledSummary();};
 const editAddedLine=(key,lineKey,field,value)=>editAdded(key,e=>({...e,lines:e.lines.map(l=>l.key===lineKey?{...l,[field]:value}:l)}));
 const addVariation=()=>{const key='new:'+crypto.randomUUID();const entry={origin:'new',contractorReference:'',description:'',lines:[{...newLine(),costCodeId:codes.length===1?String(codes[0].costCodeId):orderCodes.length===1&&codes.length===orderCodes.length?String(orderCodes[0].costCodeId):''}]};setAdded(list=>[...list,{key,entry}]);setAddedDrafts(c=>({...c,[key]:entry}));clearSettledSummary();requestAnimationFrame(()=>document.querySelector(`[data-added-description="${key}"]`)?.focus());};
 const removeAdded=key=>{setAdded(list=>list.filter(e=>e.key!==key));setAddedDrafts(c=>{const n={...c};delete n[key];return n;});setAddedStates(s=>{const n={...s};delete n[key];return n;});};
 const addedVo=entry=>entry.origin==='source'&&entry.source?.sourceType==='variation_order_line'?Number(entry.source.currentAuthority||0):null;
 const addedPrevious=entry=>entry.origin==='source'?Number(entry.source?.previousCertified||0):0;

 const navigation=useOptionalUnsavedChanges();
 // Loaded rows created by an added row whose save is not yet verified stay hidden behind that added row.
 const hiddenItems=new Set(),hiddenGroups=new Set();
 for(const v of Object.values(addedStates))if(v.committed&&v.result){if(v.result.variationAccountItemId)hiddenItems.add(v.result.variationAccountItemId);if(v.result.groupId)hiddenGroups.add(v.result.groupId);}
 const rows=data.rows.filter(r=>!hiddenItems.has(r.variationAccountItemId)&&!hiddenGroups.has(r.variationGroup?.id));
 const entries=[];{const seen=new Map();for(const row of rows){const g=row.variationGroup;if(!g){entries.push({row});continue;}if(!seen.has(g.id)){const entry={group:g,lines:[]};seen.set(g.id,entry);entries.push(entry);}seen.get(g.id).lines.push(row);}for(const entry of seen.values())entry.lines.sort((a,b)=>a.variationGroup.line-b.variationGroup.line);}
 const addedList=addedKeys().map(key=>({key,entry:addedEntry(key)})).filter(x=>x.entry);
 // Entry states (Codex P1, 10 Dec 2026): unsaved; failed (definite refusal); uncertain (outcome unknown,
 // retried with the identical request); committed awaiting verification (write succeeded, authoritative
 // evidence not yet refreshed and reconciled); saved and verified. Only the last clears the entries.
 const dirtyGroupCount=entries.filter(e=>e.group&&!groupStates[e.group.id]?.committed&&(e.lines.some(row=>lineChanged(groupDrafts,e.group.id,row))||groupStates[e.group.id]?.pending)).length;
 const dirtyAddedCount=addedList.filter(({key})=>!addedStates[key]?.committed&&(addedChanged(key)||addedStates[key]?.pending)).length;
 const unverifiedGroupIds=Object.entries(groupStates).filter(([,v])=>v.committed).map(([k])=>k);
 const unverifiedAddedKeys=Object.entries(addedStates).filter(([,v])=>v.committed).map(([k])=>k);
 const unverifiedCount=unverifiedGroupIds.length+unverifiedAddedKeys.length+Object.values(states).filter(s=>s.committed&&s.failed).length;
 const dirtySingleCount=rows.filter(row=>{const key=row.variationAccountItemId;return drafts[key]?.dirty||states[key]?.pending;}).length;
 const changeCount=dirtyGroupCount+dirtySingleCount+dirtyAddedCount;
 const hasUnsaved=Object.values(drafts).some(d=>d.dirty)||Object.values(states).some(s=>s.status==='Saving'||s.pending||(s.failed&&s.committed))||dirtyGroupCount>0||Object.values(groupStates).some(s=>s.saving||s.pending||s.committed)||dirtyAddedCount>0||Object.values(addedStates).some(s=>s.saving||s.pending||s.committed);
 useEffect(()=>{onDirtyChange?.(hasUnsaved);},[hasUnsaved,onDirtyChange]);useEffect(()=>()=>onDirtyChange?.(false),[onDirtyChange]);
 useEffect(()=>{if(!hasUnsaved)return;const before=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);const unregister=navigation?.registerUnsavedChanges({title:'Unsaved variation account entries',message:'Variation claims, assessed values or certification have unsaved changes. Leave only if you intend to discard them.'});return()=>{window.removeEventListener('beforeunload',before);unregister?.();};},[hasUnsaved,navigation]);
 const active=editable&&certificate?.status==='draft'&&Boolean(data.application);
 // Payment Authority stays server-calculated: a chip appears only where the server classifies this
 // certificate's saved movement as uncovered by formal authority.
 const authorityChip=row=>{const lockedHistory=certificate?.status==='locked'?row.approvalHistory:null;
  if(lockedHistory){const text=!lockedHistory.originalApprovalKnown?'Original approval evidence unavailable':lockedHistory.currentVariationOutstanding==null?'Original approval recorded; current authority unavailable':lockedHistory.currentVariationOutstanding!==0?`Original approval ${lockedHistory.outstandingAtOriginalApproval===0?'covered':'incomplete'}; current authority shortfall ${gbp(lockedHistory.currentVariationOutstanding)}`:lockedHistory.outstandingAtOriginalApproval===0?'Authorised at original approval':'Subsequent authority recorded; original position retained';return <span className={'bl-chip'+(lockedHistory.currentVariationOutstanding?' bl-chip--warn':'')}>{text}</span>;}
  const unapproved=Math.abs(Number(row.assessmentAuthority?.unapprovedAmount||0))>Math.abs(Number(row.certificatePaymentAuthority||0));
  if(unapproved)return <span className="bl-chip bl-chip--warn">{gbp(row.assessmentAuthority.unapprovedAmount)} for payment approval</span>;
  return null;};
 // A multi-code variation shows the total the server classifies as uncovered across all of its lines.
 const groupAuthorityChip=lines=>{if(certificate?.status==='locked')return lines.map(authorityChip).find(Boolean)||null;
  const amount=round2(lines.filter(row=>Math.abs(Number(row.assessmentAuthority?.unapprovedAmount||0))>Math.abs(Number(row.certificatePaymentAuthority||0))).reduce((t,row)=>t+Number(row.assessmentAuthority.unapprovedAmount),0));
  return amount?<span className="bl-chip bl-chip--warn">{gbp(amount)} for payment approval</span>:null;};
 const withdraw=async(key,row)=>{try{await withdrawVariationAssessment(packageId,certificate.id,row.assessment.id);setDrafts(current=>{const next={...current};delete next[key];return next;});await load();await refreshCertificatesForPackage(packageId);await onChanged?.();}catch(e){setError(e.message);}};

 // The governed group save payload for a multi-code variation's inline entries: a changed claim is
 // recorded once (the sum of its cost-code lines) with a complete contractor-breakdown allocation; each
 // line's assessed value is recorded through forecast authority; each line's movement on this certificate
 // is its signed current assessment. All in one request.
 function planGroup(g,lines,snapshot){
  const value=row=>groupLine(snapshot,g.id,row),label=row=>`${g.contractorReference||g.description} · ${row.variationGroup.costCode}`;
  if(lines.some(row=>row.variationGroup.separateClaimLineId))return {error:`${g.contractorReference||g.description}: this application records part of its claim separately. Combine the claim before saving.`};
  const vo=groupVo(lines);
  const claimChanged=!vo&&lines.some(row=>value(row).claim!==lineInit(row).claim);
  const payload={requestId:crypto.randomUUID(),packageId,groupId:g.id,expectedVersion:g.version};
  if(claimChanged){
   if(!canCreate||!canValue)return {error:'You do not have permission to record contractor claims.'};
   const blanks=lines.filter(row=>isBlank(value(row).claim));
   if(blanks.length)return {error:`Enter the contractor claim for every cost code (0 where nothing is claimed): ${blanks.map(label).join(', ')}.`};
   const bad=lines.find(row=>!Number.isFinite(Number(value(row).claim)));if(bad)return {error:`${label(bad)}: the contractor claim must be an amount.`};
   payload.claim={contractorClaim:round2(lines.reduce((t,row)=>t+Number(value(row).claim),0)),certificateId:certificate.id};
   payload.allocation={basis:'contractor_breakdown',lines:lines.map(row=>({ref:row.variationAccountItemId,value:round2(value(row).claim)}))};
  }
  const valuations=[],assessments=[];
  for(const row of lines){const v=value(row),init=lineInit(row),previous=Number(row.previousCertified||0),rowVo=isVoRow(row);
   if(!rowVo){
    if(!isBlank(v.value)&&!Number.isFinite(Number(v.value)))return {error:`${label(row)}: the assessed value must be an amount.`};
    if(isBlank(v.value)&&!isBlank(init.value))return {error:`${label(row)}: an assessed value cannot be removed here. Enter the revised value.`};
    const valueChanged=!isBlank(v.value)&&(v.value!==init.value||(v.comment!==init.comment&&!isBlank(v.comment)));
    if(claimChanged||valueChanged){
     if(!canValue)return {error:'You do not have permission to record assessed values.'};
     const need=valueChanged?valuationNeed(v.claim,v.value):'';if(need&&!v.comment.trim())return {error:`${label(row)}: ${need.replace('Comment needed · ','add a comment (')})`};
     valuations.push({ref:row.variationAccountItemId,contractorValue:isBlank(v.claim)?undefined:round2(v.claim),qsAssessedValue:valueChanged?round2(v.value):undefined,basis:valueChanged?(v.comment.trim()||undefined):undefined});
    }
   }
   const touched=v.thisCert!==init.thisCert||(v.comment!==init.comment&&!isBlank(v.thisCert));if(!touched)continue;
   if(!canAssess)return {error:'You do not have permission to certify variations.'};
   if(isBlank(v.thisCert))return {error:`${label(row)}: to remove this certificate's saved entry, use Withdraw draft assessment in the row details.`};
   const current=Number(v.thisCert);if(!Number.isFinite(current))return {error:`${label(row)}: this certificate must be an amount.`};
   if(!rowVo&&pence(current)!==0&&isBlank(v.value))return {error:`${label(row)}: assess the value before releasing payment.`};
   if(!rowVo&&exceeds(previous+current,Number(v.value)))return {error:`${label(row)}: certified to date would exceed the assessed value.`};
   const need=certificationNeed({previous,current,vo:rowVo?voValueOf(row):null,value:rowVo?voValueOf(row):Number(v.value)});
   if(need&&!v.comment.trim())return {error:`${label(row)}: ${need.replace('Comment needed · ','add a comment (')})`};
   assessments.push({ref:row.variationAccountItemId,currentAssessment:round2(current),basis:v.comment.trim()||undefined});
  }
  if(valuations.length){payload.valuations=valuations;payload.certificateId=certificate.id;}
  if(assessments.length){payload.certificateId=certificate.id;payload.assessments=assessments;}
  if(!payload.claim&&!assessments.length&&!valuations.length)return {nothing:true};
  return {payload};
 }
 async function saveGroupEntry(g,lines){
  const gs=groupStateRef.current[g.id]||{};
  let payload=gs.pending,captured=gs.pendingDraft;
  if(!payload){const plan=planGroup(g,lines,groupDraftRef.current);
   if(plan.nothing)return {ok:true,nothing:true};
   if(plan.error){setGroupStates(s=>({...s,[g.id]:{status:plan.error,invalid:true}}));return {ok:false,message:plan.error};}
   payload=plan.payload;captured=groupDraftRef.current[g.id];}
  setGroupStates(s=>({...s,[g.id]:{status:'Saving',saving:true,pending:payload,pendingDraft:captured}}));
  const name=g.contractorReference||g.description||'Variation';
  try{const saved=await saveVariationGroup(payload);
   // The write is confirmed. It is never replayed; the entries stay until current evidence confirms it.
   setGroupStates(s=>({...s,[g.id]:{status:'Saved; verifying against current evidence…',committed:true,committedPayload:payload,committedDraft:captured}}));
   return {ok:true,saved,item:{id:g.id,reference:name,payload,captured}};
  }catch(e){
   if(uncertainFailure(e)){const status=`Save not confirmed: ${e.message}. Your entries are kept; Save again retries the same request.`;setGroupStates(s=>({...s,[g.id]:{status,failed:true,pending:payload,pendingDraft:captured}}));return {ok:false,uncertain:true,message:`${name}: save not confirmed.`};}
   setGroupStates(s=>({...s,[g.id]:{status:`Not saved: ${e.message}`,failed:true}}));return {ok:false,message:`${name}: ${e.message}`};
  }
 }
 async function saveRow(key,row){
  const name=row.contractorReference||row.description||row.reference;
  const flightKey=scopeRef.current+':'+key;if(inFlight.current.has(flightKey))return {ok:false,message:`${name}: a save is already in progress.`};
  const state=statesRef.current[key]||{},captured=state.pendingDraft||draftRef.current[key]||blank(row);
  let request=state.pending;
  if(!request){const plan=planSingle(row,captured);if(plan.error){setStates(s=>({...s,[key]:{...(s[key]||{}),status:plan.error,invalid:true}}));return {ok:false,message:plan.error};}request=plan.request;}
  const scopeAtSave=scopeRef.current;setStates(s=>({...s,[key]:{status:'Saving',pending:request,pendingDraft:captured}}));
  let committed=false;inFlight.current.add(flightKey);
  try{
   const saved=await saveCumulativeVariation(packageId,certificate.id,request);
   if(scopeRef.current!==scopeAtSave){if(baseRef.current===`${packageId}:${certificate?.id}`)setStates(current=>({...current,[key]:{status:'Saved against an earlier application revision; refresh current evidence.',failed:true,committed:true,committedRequest:request,result:saved}}));return {ok:false,committed:true,message:`${name}: saved against an earlier application revision; refresh evidence.`};}
   // The write has completed. A failed subsequent refresh never replays it.
   committed=true;setStates(s=>({...s,[key]:{status:'Saved; refreshing evidence',committed:true,committedRequest:request,result:saved}}));
   const refreshed=await load();if(!refreshed)throw new Error('Application changed while refreshing evidence.');
   const savedRow=refreshed.rows.find(r=>r.variationAccountItemId===saved.variationAccountItemId);if(!savedRow)throw new Error('Saved row is not available in current evidence.');if(refreshed.application?.id!==request.applicationId)throw new Error('The save belongs to an earlier application revision. Review the current claim before saving again.');
   // Reconcile: current evidence must show what was saved before the entries are released.
   if(!showsRequest(savedRow,request))throw new Error('current evidence does not yet show the saved values');
   setDrafts(current=>{if(current[key]!==captured&&current[key])return {...current,[key]:{...current[key],expectedToken:savedRow.token,dirty:true}};return {...current,[key]:blank(savedRow)};});
   setStates(s=>({...s,[key]:{status:'Saved'}}));
   try{await refreshCertificatesForPackage(packageId);await onChanged?.();}catch{setStates(s=>({...s,[key]:{status:'Saved. Certificate summary refresh pending; refresh evidence before submission.',failed:true,committed:true,committedRequest:request,result:saved}}));return {ok:false,committed:true,message:`${name}: saved; the certificate summary has not refreshed. Refresh evidence before submission.`};}
   return {ok:true};
  }catch(e){if(scopeRef.current!==scopeAtSave)return {ok:false,message:`${name}: the application changed during the save.`};const rejected=!state.pending&&e.status>=400&&e.status<500&&![408,425,429].includes(e.status);setStates(s=>({...s,[key]:{status:rejected&&!committed?`Save failed: ${e.message}`:`Save outcome needs verification: ${e.message}`,pending:rejected||committed?null:request,pendingDraft:rejected||committed?null:captured,failed:true,committed,...(committed?{committedRequest:request}:{}),result:s[key]?.result}}));return committed?{ok:false,committed:true,message:`${name}: saved, awaiting verification (${e.message}); refresh evidence to confirm.`}:{ok:false,uncertain:!rejected,message:`${name}: ${rejected?e.message:'save outcome needs verification.'}`};}finally{inFlight.current.delete(flightKey);}
 }
 // Refresh a single row's evidence. A committed write is released only when current evidence shows the
 // saved request; otherwise it stays committed and protected.
 async function refreshRow(key,row,d,state){
  try{const fresh=await load();const r=fresh?.rows.find(r=>r.variationAccountItemId===row.variationAccountItemId);
   if(state.committed){
    const matches=Boolean(fresh&&r)&&(state.committedRequest?showsRequest(r,state.committedRequest):false);
    if(!matches){setStates(s=>({...s,[key]:{...(s[key]||state),invalid:false,mismatch:true,status:'Saved, but current evidence does not yet show the saved values. Entries are kept and will not be re-sent; refresh evidence again.'}}));return;}
    await refreshCertificatesForPackage(packageId);await onChanged?.();
    setDrafts(current=>({...current,[key]:blank(r)}));
    setStates(s=>({...s,[key]:{status:'Saved operation verified; review current evidence.'}}));return;}
   if(r)setDrafts(current=>({...current,[key]:{...(current[key]||d),expectedToken:r.token,dirty:true}}));
   if(!state.pending)setStates(s=>({...s,[key]:{status:'Evidence refreshed; review before saving.'}}));
  }catch(e){setError(e.message);}
 }
 // Why a changed single-code row cannot be sent yet (null: it can; 'clean': nothing to send).
 const singleBlocked=(row,d,state)=>{
  const name=row.contractorReference||row.description||row.reference;
  if(state.status==='Saving')return `${name}: a save is already in progress.`;
  if(state.committed&&state.failed)return `${name}: refresh evidence before saving again.`;
  if(state.pending)return null;
  if(!d.dirty)return 'clean';
  const plan=planSingle(row,d);return plan.error||null;
 };

 // Added rows: a formal source or a new single-code variation is saved by the cumulative save; a new
 // multi-code variation, or an unlinked application claim, by one group save (one request).
 function planAdded(key,entry){
  const name=entry.contractorReference||entry.description||(entry.origin==='new'?'New variation':'Variation');
  if(!canCreate)return {error:'You do not have permission to record variations.'};
  if(entry.origin==='new'&&isBlank(entry.description))return {error:`${name}: describe the variation.`,field:'description'};
  const lines=entry.lines,multi=lines.length>1,vo=addedVo(entry),previous=addedPrevious(entry);
  if(entry.origin!=='source'&&contract&&(multi||entry.origin==='application')){const missing=lines.findIndex(l=>!l.costCodeId);if(missing>=0)return {error:`${name}: choose the cost code${multi?` for line ${missing+1}`:''}.`,field:'code'};
   const used=new Set();for(const l of lines){if(used.has(l.costCodeId))return {error:`${name}: each cost code can appear once.`,field:'code'};used.add(l.costCodeId);}}
  if(entry.origin==='new'&&contract&&!multi&&!lines[0].costCodeId&&codes.length>1)return {error:`${name}: choose the cost code.`,field:'code'};
  for(const [i,l] of lines.entries()){const at=multi?` on line ${i+1}`:'';
   if(vo==null){if(isBlank(l.claim))return {error:`${name}: enter the contractor claim${at}.`,field:'claim'};if(!Number.isFinite(Number(l.claim)))return {error:`${name}: the contractor claim must be an amount.`,field:'claim'};}
   if(!isBlank(l.applied)&&!Number.isFinite(Number(l.applied)))return {error:`${name}: the application to date must be an amount.`,field:'claim'};
   if(!isBlank(l.value)&&!Number.isFinite(Number(l.value)))return {error:`${name}: the assessed value must be an amount.`,field:'value'};
   if(!isBlank(l.thisCert)&&!Number.isFinite(Number(l.thisCert)))return {error:`${name}: this certificate must be an amount.`,field:'this'};
   const current=num(l.thisCert);
   if(vo==null&&pence(current)!==0&&isBlank(l.value))return {error:`${name}: assess the value before releasing payment${at}.`,field:'this'};
   if(vo==null&&!isBlank(l.value)&&exceeds(previous+current,Number(l.value)))return {error:`${name}: certified to date would exceed the assessed value${at}.`,field:'this'};
   if(vo==null&&!isBlank(l.value)&&!canValue)return {error:'You do not have permission to record assessed values.',field:'value'};
   if(!isBlank(l.thisCert)&&!canAssess)return {error:'You do not have permission to certify variations.',field:'this'};
   const need=(isBlank(l.thisCert)?'':certificationNeed({previous,current,vo,value:vo??(isBlank(l.value)?null:Number(l.value))}))||(vo==null?valuationNeed(l.claim,l.value):'');
   if(need&&isBlank(l.comment))return {error:`${name}: ${need.replace('Comment needed · ','add a comment (')})${at}.`,field:'comment'};}
  if(entry.origin==='application'&&pence(lines.reduce((t,l)=>t+Number(l.claim||0),0))!==pence(entry.application.claimToDate))return {error:`${name}: the cost-code claims must add up to the contractor's claim of ${gbp(entry.application.claimToDate)}.`,field:'claim'};
  const comment=l=>l.comment.trim()||undefined;
  if(!multi&&entry.origin!=='application'){const l=lines[0],source=entry.origin==='source'?entry.source:null;
   const applied=!isBlank(l.applied)?l.applied:vo!=null?String(vo):l.claim;
   return {kind:'cumulative',payload:{requestId:crypto.randomUUID(),applicationId:data.application.id,expectedToken:source?.token||data.baseToken,description:entry.description,claimToDate:applied,
    contractorValue:vo==null&&canValue?l.claim:undefined,qsAssessedValue:vo==null&&!isBlank(l.value)?l.value:undefined,valuationBasis:vo==null&&!isBlank(l.value)?comment(l):undefined,
    thisCertificate:isBlank(l.thisCert)?undefined:l.thisCert,basis:isBlank(l.thisCert)?undefined:comment(l),
    sourceCandidateId:source?.id,costCodeId:!source&&contract&&l.costCodeId?l.costCodeId:undefined,contractorReference:entry.contractorReference||undefined}};}
  const ref=l=>'new:'+l.key;
  const payload={requestId:crypto.randomUUID(),packageId,description:entry.description,contractorReference:entry.contractorReference||undefined,lines:lines.map(l=>({key:l.key,costCodeId:l.costCodeId})),
   claim:{contractorClaim:round2(lines.reduce((t,l)=>t+Number(l.claim),0)),certificateId:certificate.id,...(entry.origin==='application'?{applicationVariationLineId:entry.application.id}:{})},
   allocation:{basis:'contractor_breakdown',lines:lines.map(l=>({ref:ref(l),value:round2(l.claim)}))}};
  if(canValue)payload.valuations=lines.map(l=>({ref:ref(l),contractorValue:round2(l.claim),qsAssessedValue:isBlank(l.value)?undefined:round2(l.value),basis:isBlank(l.value)?undefined:comment(l)}));
  const assessments=lines.filter(l=>!isBlank(l.thisCert)).map(l=>({ref:ref(l),currentAssessment:round2(l.thisCert),basis:comment(l)}));
  if(assessments.length||payload.valuations){payload.certificateId=certificate.id;}
  if(assessments.length)payload.assessments=assessments;
  return {kind:'group',payload};
 }
 async function saveAddedEntry(key){
  const st=addedStateRef.current[key]||{};const entry=st.pendingDraft||addedDraftRef.current[key]||addedEntry(key);if(!entry)return {ok:true,nothing:true};
  const name=entry.contractorReference||entry.description||'New variation';
  let plan=st.pending?{kind:st.kind,payload:st.pending}:null;
  if(!plan){plan=planAdded(key,entry);if(plan.error){setAddedStates(s=>({...s,[key]:{status:plan.error,invalid:true,field:plan.field}}));return {ok:false,message:plan.error};}}
  setAddedStates(s=>({...s,[key]:{status:'Saving',saving:true,kind:plan.kind,pending:plan.payload,pendingDraft:entry}}));
  try{const saved=plan.kind==='group'?await saveVariationGroup(plan.payload):await saveCumulativeVariation(packageId,certificate.id,plan.payload);
   const result=plan.kind==='group'?{groupId:saved.groupId,lines:saved.lines||[]}:{variationAccountItemId:saved.variationAccountItemId};
   setAddedStates(s=>({...s,[key]:{status:'Saved; verifying against current evidence…',committed:true,kind:plan.kind,committedPayload:plan.payload,committedDraft:entry,result}}));
   return {ok:true,item:{key,reference:name,kind:plan.kind,payload:plan.payload,result,captured:entry}};
  }catch(e){
   if(uncertainFailure(e)){setAddedStates(s=>({...s,[key]:{status:`Save not confirmed: ${e.message}. Your entries are kept; Save again retries the same request.`,failed:true,kind:plan.kind,pending:plan.payload,pendingDraft:entry}}));return {ok:false,uncertain:true,message:`${name}: save not confirmed.`};}
   if(st.pending){setAddedStates(s=>({...s,[key]:{status:`Save outcome needs verification: ${e.message}. Your entries are kept; Save again retries the same request.`,failed:true,kind:plan.kind,pending:plan.payload,pendingDraft:entry}}));return {ok:false,uncertain:true,message:`${name}: save outcome needs verification.`};}
   setAddedStates(s=>({...s,[key]:{status:`Not saved: ${e.message}`,failed:true}}));return {ok:false,message:`${name}: ${e.message}`};
  }
 }
 async function retryAdded(key){if(saving||verifying)return;setSaving(true);setSummary(null);try{const r=await saveAddedEntry(key);if(r.ok){const v=await verifyItems([],[r.item]);setSummary(outcomeSummary({verified:v.verified.length,awaiting:v.awaiting,review:v.review,failed:[],uncertain:[]}));}}finally{setSaving(false);}}
 // A group save is shown by current evidence when its allocation, each valuation and each movement are present.
 const groupShows=(lines,payload,idOf)=>{const find=ref=>lines.find(l=>l.variationAccountItemId===idOf(ref));
  const allocationOk=!payload.allocation||payload.allocation.lines.every(a=>{const r=find(a.ref);return r&&r.variationGroup.allocatedClaim!=null&&pence(r.variationGroup.allocatedClaim)===pence(a.value);});
  const valuationsOk=(payload.valuations||[]).every(v=>{const r=find(v.ref);return r&&(v.qsAssessedValue===undefined||(r.qsForecast!=null&&pence(r.qsForecast)===pence(v.qsAssessedValue)));});
  const assessmentsOk=(payload.assessments||[]).every(a=>{const r=find(a.ref);return r?.assessment&&pence(r.assessment.currentAssessment)===pence(a.currentAssessment);});
  return lines.length>0&&allocationOk&&valuationsOk&&assessmentsOk;};
 function addedVerified(fresh,item){
  if(item.kind==='cumulative')return showsRequest(fresh.rows.find(x=>x.variationAccountItemId===item.result.variationAccountItemId),item.payload);
  const lines=fresh.rows.filter(r=>r.variationGroup?.id===item.result.groupId);
  return groupShows(lines,item.payload,ref=>item.result.lines.find(l=>l.ref===ref)?.variationAccountItemId);
 }
 // Confirmed writes are reconciled against freshly loaded evidence. Entries clear only then (later
 // edits are kept as unsaved).
 function settle(fresh,groups,adds){
  const verified=[],differing=[];
  for(const item of groups){const lines=fresh.rows.filter(r=>r.variationGroup?.id===item.id);(groupShows(lines,item.payload,ref=>ref)?verified:differing).push(item);}
  const addVerified=[],addDiffering=[];for(const item of adds)(addedVerified(fresh,item)?addVerified:addDiffering).push(item);
  setGroupDrafts(c=>{const next={...c};for(const item of verified)if(next[item.id]===item.captured)delete next[item.id];return next;});
  setGroupStates(s=>{const next={...s};for(const item of verified)next[item.id]={status:'Saved'};for(const item of differing)next[item.id]={status:'Saved, but current evidence does not yet show these entries. They stay protected and will not be re-sent; refresh evidence to verify.',committed:true,failed:true,mismatch:true,committedPayload:item.payload,committedDraft:item.captured};return next;});
  const doneKeys=new Set(addVerified.map(i=>i.key));
  setAdded(list=>list.filter(e=>!doneKeys.has(e.key)));
  setAddedDrafts(c=>{const next={...c};for(const k of doneKeys)delete next[k];return next;});
  setAddedStates(s=>{const next={...s};for(const k of doneKeys)delete next[k];for(const item of addDiffering)next[item.key]={status:'Saved, but current evidence does not yet show these entries. They stay protected and will not be re-sent; refresh evidence to verify.',committed:true,failed:true,mismatch:true,kind:item.kind,committedPayload:item.payload,committedDraft:item.captured,result:item.result};return next;});
  return {verified:[...verified,...addVerified],differing:[...differing,...addDiffering]};
 }
 async function verifyItems(groups,adds){
  const items=[...groups,...adds];let fresh;
  try{fresh=await load();if(!fresh)throw new Error('the evidence changed while refreshing');}
  catch(e){
   const status=`Saved; awaiting verification. The evidence refresh failed (${e.message}). Entries are kept and nothing will be re-sent; refresh evidence to confirm.`;
   setGroupStates(s=>{const next={...s};for(const item of groups)next[item.id]={status,committed:true,failed:true,committedPayload:item.payload,committedDraft:item.captured};return next;});
   setAddedStates(s=>{const next={...s};for(const item of adds)next[item.key]={status,committed:true,failed:true,kind:item.kind,committedPayload:item.payload,committedDraft:item.captured,result:item.result};return next;});
   return {verified:[],review:[],awaiting:items.map(item=>`${item.reference}: saved, awaiting verification (evidence refresh failed).`),error:e};
  }
  const {verified,differing}=settle(fresh,groups,adds);
  const review=differing.map(item=>`${item.reference}: saved, but current evidence does not yet show it.`);
  if(verified.length){try{await refreshCertificatesForPackage(packageId);await onChanged?.();}catch{
   // Verified against the evidence, but the certificate totals are stale: submission stays held.
   const status='Saved and verified; the certificate summary has not refreshed. Refresh evidence before submission.';
   setGroupStates(s=>{const next={...s};for(const item of verified)if(item.id)next[item.id]={status,committed:true,failed:true,committedPayload:item.payload,committedDraft:item.captured};return next;});
   setAddedStates(s=>{const next={...s};for(const item of verified)if(item.key)next[item.key]={status,committed:true,failed:true,kind:item.kind,committedPayload:item.payload,committedDraft:item.captured,result:item.result};return next;});
   return {verified:[],review,awaiting:verified.map(item=>`${item.reference}: saved; the certificate summary has not refreshed.`)};}}
  return {verified,review,awaiting:[]};
 }
 // One Save: every changed variation is saved through its own governed save, one after another.
 // The result reports exactly what was and was not saved; unsaved entries always stay on screen.
 async function saveAll(){
  if(saving||loadedScope!==scope)return;
  setSaving(true);setSummary(null);setConfirmDiscard(false);
  // Every attempted variation lands in exactly one outcome, so the counts always add up.
  const out={verified:0,awaiting:[],review:[],failed:[],uncertain:[]},committedGroups=[],committedAdded=[];
  try{
   for(const entry of entries){
    if(entry.group){const {group:g,lines}=entry;const gs=groupStateRef.current[g.id]||{};
     if(gs.committed)continue; // saved already: verify it, never re-send it
     if(!lines.some(row=>lineChanged(groupDraftRef.current,g.id,row))&&!gs.pending)continue;
     if(activeGroup===g.id){out.failed.push(`${g.contractorReference||g.description}: save or cancel its allocation form first.`);continue;}
     const result=await saveGroupEntry(g,lines);if(result.nothing)continue;if(result.ok)committedGroups.push(result.item);else (result.uncertain?out.uncertain:out.failed).push(result.message);continue;}
    const row=entry.row,key=row.variationAccountItemId,d=draftRef.current[key]||blank(row),state=statesRef.current[key]||{};
    if(!d.dirty&&!state.pending)continue;
    const blocked=singleBlocked(row,d,state);if(blocked==='clean')continue;
    if(blocked){out.failed.push(blocked);setStates(s=>({...s,[key]:{...(s[key]||{}),status:blocked,invalid:true}}));continue;}
    const result=await saveRow(key,row);if(result?.ok)out.verified++;else if(result?.committed)out.awaiting.push(result.message);else (result?.uncertain?out.uncertain:out.failed).push(result?.message||`${row.description}: not saved.`);
   }
   for(const {key} of addedList){const st=addedStateRef.current[key]||{};if(st.committed)continue;if(!st.pending&&!addedChanged(key))continue;
    const result=await saveAddedEntry(key);if(result.nothing)continue;if(result.ok)committedAdded.push(result.item);else (result.uncertain?out.uncertain:out.failed).push(result.message);}
  }catch(e){out.failed.push(e.message||'The save was interrupted.');}
  try{if(committedGroups.length||committedAdded.length){const v=await verifyItems(committedGroups,committedAdded);out.verified+=v.verified.length;out.awaiting.push(...v.awaiting);out.review.push(...v.review);}}
  finally{setSaving(false);}
  setSummary(outcomeSummary(out));
  if(out.failed.length)requestAnimationFrame(()=>document.querySelector('.bl-va-table .bl-input--invalid')?.focus());
 }
 function outcomeSummary({verified,awaiting,review,failed,uncertain}){
  const total=verified+awaiting.length+review.length+failed.length+uncertain.length;
  if(!total)return {kind:'info',text:'Nothing to save.'};
  if(verified===total)return {kind:'ok',text:`Saved ${verified} variation${verified===1?'':'s'}.`};
  const head=verified?`Saved and verified ${verified} of ${total}.`:awaiting.length||review.length?'':uncertain.length?'Nothing was confirmed as saved.':'Nothing was saved.';
  const parts=[head,
   awaiting.length?`${awaiting.length} saved but awaiting verification; entries are kept and nothing will be re-sent. Refresh evidence to confirm; submission is held until then.`:'',
   review.length?`${review.length} saved, but current evidence does not yet show ${review.length===1?'it':'them'}; entries are kept and protected until verified, and nothing will be re-sent.`:'',
   failed.length?`${failed.length} not saved; those entries are kept and highlighted.`:'',
   uncertain.length?`${uncertain.length} not confirmed; Save retries the same request.`:'',
   ...awaiting,...review,...failed,...uncertain];
  return {kind:verified||awaiting.length||review.length?'partial':'error',text:parts.filter(Boolean).join(' ')};
 }
 // Retry the authoritative refresh for confirmed writes. Never re-sends a write.
 async function verifyCommitted(){
  const groups=entries.filter(e=>e.group&&groupStateRef.current[e.group.id]?.committed).map(e=>{const gs=groupStateRef.current[e.group.id];return {id:e.group.id,reference:e.group.contractorReference||e.group.description,payload:gs.committedPayload,captured:gs.committedDraft};});
  // A group whose rows are hidden (its lines no longer load) is still verified from its saved state.
  for(const [id,gs] of Object.entries(groupStateRef.current))if(gs.committed&&!groups.some(g=>g.id===id))groups.push({id,reference:'Variation',payload:gs.committedPayload,captured:gs.committedDraft});
  const adds=Object.entries(addedStateRef.current).filter(([,v])=>v.committed).map(([key,v])=>({key,reference:v.committedDraft?.contractorReference||v.committedDraft?.description||'New variation',kind:v.kind,payload:v.committedPayload,result:v.result,captured:v.committedDraft}));
  const count=groups.length+adds.length;if(!count||verifying||saving)return;
  setVerifying(true);setSummary(null);
  try{const v=await verifyItems(groups,adds);
   setSummary(v.error?{kind:'partial',text:`Evidence refresh failed again (${v.error.message}). ${count} saved variation${count===1?'':'s'} still awaiting verification; nothing has been re-sent and the entries are kept.`}:outcomeSummary({verified:v.verified.length,awaiting:v.awaiting,review:v.review,failed:[],uncertain:[]}));
  }finally{setVerifying(false);}
 }
 const keep=v=>v.pending||v.committed;
 const discardAll=()=>{
  setDrafts(c=>Object.fromEntries(Object.entries(c).filter(([k])=>statesRef.current[k]&&keep(statesRef.current[k]))));
  setGroupDrafts(c=>Object.fromEntries(Object.entries(c).filter(([k])=>groupStateRef.current[k]&&keep(groupStateRef.current[k]))));
  setAdded(list=>list.filter(e=>addedStateRef.current[e.key]&&keep(addedStateRef.current[e.key])));
  setAddedDrafts(c=>Object.fromEntries(Object.entries(c).filter(([k])=>addedStateRef.current[k]&&keep(addedStateRef.current[k]))));
  setStates(s=>Object.fromEntries(Object.entries(s).filter(([,v])=>keep(v))));
  setGroupStates(s=>Object.fromEntries(Object.entries(s).filter(([,v])=>keep(v))));
  setAddedStates(s=>Object.fromEntries(Object.entries(s).filter(([,v])=>keep(v))));
  setConfirmDiscard(false);setSummary({kind:'info',text:'Unsaved entries discarded.'});
 };
 // Approved recovery (10 Dec 2026): a claim recorded separately against one line of a multi-code
 // variation is combined into the variation by the governed application revision, after explicit
 // confirmation. The superseded application and its line stay as history; saved assessments remain.
 async function combineGroup(){
  const {group:g,lines}=combineTarget;const separate=lines.filter(row=>row.variationGroup.separateClaimLineId);const name=g.contractorReference||g.description;
  setCombineBusy(true);setCombineError('');
  try{
   const applications=await listPaymentApplications(packageId,certificate.id);const current=applications.find(a=>a.status==='recorded');
   if(!current||current.id!==data.application?.id)throw new Error('The contractor application has changed since this page loaded. Refresh the page, then combine again.');
   await revisePaymentApplication(packageId,current.id,{...current,receivedAt:String(current.receivedAt||'').slice(0,10),certificateId:certificate.id,comment:`Combined ${separate.map(row=>`${row.contractorReference||row.reference} (${row.reference})`).join(', ')} into ${g.reference}; the separate claim line is kept as history.`});
   setGroupDrafts(c=>{const cur=c[g.id]||{lines:{}};const next={...cur.lines};for(const row of separate)next[row.variationAccountItemId]={...lineInit(row),...(cur.lines[row.variationAccountItemId]||{}),claim:String(row.claimToDate??'')};return {...c,[g.id]:{...cur,lines:next}};});
   setCombineTarget(null);
   setSummary({kind:'info',text:`Application revised. The separate claim is kept as history and saved assessments are retained. Enter ${name}'s contractor claim on each cost code, then Save.`});
   if(onApplicationRevised)await onApplicationRevised();else await load();
  }catch(e){setCombineError(e.message||'The application could not be revised. Nothing has changed.');}
  finally{setCombineBusy(false);}
 }

 // ---- Keyboard ---------------------------------------------------------------------------------------
 // Excel-style movement: Enter / Down to the next row in the same column, Shift+Enter / Up back.
 const onGridKeyDown=e=>{const col=e.target?.dataset?.gridCol;if(!col)return;let step=0;if(e.key==='Enter')step=e.shiftKey?-1:1;else if(e.key==='ArrowDown')step=1;else if(e.key==='ArrowUp')step=-1;else return;
  e.preventDefault();const cells=[...e.currentTarget.querySelectorAll(`[data-grid-col="${col}"]:not(:disabled)`)];const next=cells[cells.indexOf(e.target)+step];if(next){next.focus();selectAll({target:next});}};
 const onSectionKeyDown=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&active){e.preventDefault();saveAll();}};
 // This certificate: B = remaining balance, N = nil. Assessed value: C = as claimed.
 const keys=map=>e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const fn=map[e.key.toLowerCase()];if(fn){e.preventDefault();fn();}};
 const toggle=(open,label,onClick)=><button type="button" className="bl-va-toggle" aria-expanded={open} aria-label={label} title={label} onClick={onClick}>{open?'▾':'▸'}</button>;
 const money=v=>v==null?<span className="bl-muted">—</span>:<span className={'bl-num'+(pence(v)<0?' bl-num--neg':'')}>{gbp(v)}</span>;
 const statusLine=(st,extra)=>st?.status&&st.status!=='Saved'?<small role={st.failed||st.invalid?'alert':'status'} className={'bl-va-status'+(st.failed||st.invalid?' bl-va-status--failed':'')}>{st.status}{extra}</small>:null;
 const codeCell=(code,id)=>{const t=codeText(code,id);return t.code?<span className="bl-va-code"><strong>{t.code}</strong>{t.name?<span> {t.name}</span>:null}</span>:<span className="bl-muted">—</span>;};
 const codeOption=c=><option key={c.costCodeId} value={c.costCodeId}>{c.costCode}{c.description?` · ${c.description}`:''}</option>;
 const codeSelect=(value,onChange,label,invalid,disabled,dataKey)=>contract&&codes.length?<select className={'bl-input'+(invalid?' bl-input--invalid':'')} aria-label={label} value={value} disabled={disabled} data-code-select={dataKey} onChange={e=>onChange(e.target.value)}><option value="">Choose cost code…</option>{orderCodes.length&&orderCodes.length<codes.length?<><optgroup label="On this order">{orderCodes.map(codeOption)}</optgroup><optgroup label="Other company cost codes">{codes.filter(c=>!c.onOrder).map(codeOption)}</optgroup></>:codes.map(codeOption)}</select>:<span className="bl-muted">Package cost code</span>;
 const numInput=({label,col,value,onChange,onKeyDown,dirty,invalid,disabled,placeholder})=><input className={'bl-input bl-input--num'+(dirty?' bl-input--dirty':'')+(invalid?' bl-input--invalid':'')} aria-label={label} inputMode="decimal" data-grid-col={col} value={value} placeholder={placeholder} disabled={disabled} onFocus={selectAll} onKeyDown={onKeyDown} onChange={e=>onChange(e.target.value)}/>;
 const quick=(items,disabled)=>disabled?null:<span className="bl-quick">{items.map(([text,title,fn])=><button key={text} type="button" tabIndex={-1} title={title} onClick={fn}>{text}</button>)}</span>;

 // ---- One display model per account line -----------------------------------------------------------
 // Every line, whatever its save path, is drawn by lineCells() from this model, so both sections and
 // their totals follow one calculation: remaining balance = value − certified to date; outstanding
 // claim balance = contractor claim − certified to date (certified to date = previous + this certificate).
 const T=()=>({claim:0,value:0,prev:0,cur:0,bal:0,out:0,pending:false});
 const addTo=(t,m)=>{const cert=m.prev+m.cur;t.claim+=m.claimN??0;t.prev+=m.prev;t.cur+=m.cur;if(m.claimN!=null)t.out+=m.claimN-cert;if(m.valueN==null)t.pending=true;else{t.value+=m.valueN;t.bal+=m.valueN-cert;}};
 const totals={issued_vo:T(),application:T()};
 const lineCells=m=>{const cert=m.prev+m.cur,blocked=!m.vo&&m.valueN==null&&pence(m.cur)===0&&!m.thisDirty;
  return <>
   <td className="bl-n">{m.claimInput||<div>{money(m.claimN)}</div>}
    {m.appliedInput?m.appliedInput:m.appliedText?<small className="bl-muted bl-va-applied">{m.appliedText}{m.onChangeApplied?<> <button type="button" className="bl-link" tabIndex={-1} onClick={m.onChangeApplied}>Change</button></>:null}</small>:null}</td>
   <td className="bl-n">{m.valueInput||money(m.valueN)}</td>
   <td className="bl-n">{money(m.prev)}</td>
   <td className="bl-n">{m.thisInput&&!blocked?m.thisInput:m.thisInput&&blocked?<div className="bl-va-blocked">Assess the value before releasing payment</div>:<span className="bl-strong">{money(m.cur)}</span>}</td>
   <td className="bl-n">{m.valueN==null?<span className="bl-muted">—</span>:money(round2(m.valueN-cert))}</td>
   <td className="bl-n">{m.claimN==null?<span className="bl-muted">—</span>:money(round2(m.claimN-cert))}</td>
   <td className="bl-va-commentcell">{m.commentInput||(m.comment?<p className="bl-va-comment-text">{m.comment}</p>:m.commentDefault?<p className="bl-va-comment-text bl-muted">{m.commentDefault}</p>:null)}</td>
  </>;};
 const commentBox=({label,value,onChange,need,invalid,disabled,placeholder})=><label className="bl-va-commentfield">{need?<span className={'bl-va-need'+(invalid?' bl-va-need--missing':'')}>{need}</span>:null}<textarea className={'bl-input bl-va-comment'+(invalid?' bl-input--invalid':'')} rows={2} aria-label={label} data-grid-col="comment" value={value} placeholder={placeholder} disabled={disabled} onChange={e=>onChange(e.target.value)}/></label>;
 const refCell=(primary,cref,chips,extra)=><td><div className="bl-va-ref">{extra?.toggle||<span className="bl-va-toggle-space"/>}<div><strong>{String(primary).split(' · ').map((part,i)=><Fragment key={i}>{i?' · ':''}<span className="bl-va-refpart">{part}</span></Fragment>)}</strong>{cref?<div className="bl-muted bl-va-cref">{cref}</div>:null}{chips}</div></div></td>;
 const autoComment=(vo,voReference,claim,value)=>vo?`As issued variation order${voReference?` ${voReference}`:''}`:!isBlank(value)&&!isBlank(claim)&&pence(value)===pence(claim)?AGREED:'';

 const singleRow=row=>{const key=row.variationAccountItemId,d=drafts[key]||blank(row),state=states[key]||{},init=blank(row);
  const vo=isVoRow(row),previous=Number(row.previousCertified||0),voValue=voValueOf(row),ref=voRef(row);
  const canEdit=active&&!row.conflict,locked=Boolean(state.status==='Saving'||(state.committed&&state.failed)),invalid=Boolean(state.invalid);
  const expanded=Boolean(expandedEvidence[key]);const amended=canEdit&&claimAmended(row,d);
  const name=row.contractorReference||row.description;
  const need=canEdit?singleNeed(row,d):'';
  const label=row.reference;
  const m={vo,prev:previous,cur:num(d.thisCert),thisDirty:d.thisCert!==init.thisCert,
   claimN:vo?voClaimOf(row):isBlank(d.claim)||!Number.isFinite(Number(d.claim))?null:Number(d.claim),
   valueN:vo?voValue:isBlank(d.value)||!Number.isFinite(Number(d.value))?null:Number(d.value),
   comment:d.comment||'',commentDefault:autoComment(vo,ref,d.claim,d.value)};
  addTo(totals[vo?'issued_vo':'application'],m);
  const applied=appliedOf(row,d),appliedDiffers=!isBlank(d.applied);
  m.appliedText=appliedDiffers?`Applied to date ${gbp(applied)}`:vo&&pence(voClaimOf(row))===pence(voValue)?'Applied to date = VO value':'Applied to date = claim';
  if(canEdit&&canCreate&&!locked){if(appliedOpen[key]||appliedDiffers)m.appliedInput=<input className={'bl-input bl-input--num bl-va-applied-input'+(d.applied!==init.applied?' bl-input--dirty':'')} aria-label={`${label} applied to date`} inputMode="decimal" placeholder="Applied to date" value={d.applied} onFocus={selectAll} onChange={e=>edit(key,row,'applied',e.target.value)}/>;else m.onChangeApplied=()=>{setAppliedOpen(o=>({...o,[key]:true}));requestAnimationFrame(()=>document.querySelector(`[aria-label="${label} applied to date"]`)?.focus());};}
  if(canEdit&&!vo&&canValue&&canCreate)m.claimInput=numInput({label:`${label} contractor claim`,col:'claim',value:d.claim,dirty:d.claim!==init.claim,disabled:locked,onChange:v=>edit(key,row,'claim',v)});
  if(canEdit&&!vo&&canValue)m.valueInput=<>{numInput({label:`${label} QS assessed value`,col:'value',value:d.value,placeholder:'Assess',dirty:d.value!==init.value,disabled:locked,onChange:v=>edit(key,row,'value',v),onKeyDown:keys({c:()=>edit(key,row,'value',d.claim)})})}{quick([['As claimed','Assess at the contractor’s claim (C)',()=>edit(key,row,'value',d.claim)]],locked)}</>;
  const target=m.valueN==null?null:round2(m.valueN-previous);
  if(canEdit&&canAssess)m.thisInput=<>{numInput({label:`${label} this certificate`,col:'this',value:d.thisCert,placeholder:'0.00',dirty:m.thisDirty,disabled:locked,onChange:v=>edit(key,row,'thisCert',v),onKeyDown:keys({b:()=>target!=null&&edit(key,row,'thisCert',String(target)),n:()=>edit(key,row,'thisCert','0')})})}{quick([['Balance','Release the remaining balance (B)',()=>target!=null&&edit(key,row,'thisCert',String(target))],['Nil','Nothing this certificate (N)',()=>edit(key,row,'thisCert','0')]],locked)}</>;
  if(canEdit&&(canAssess||canValue))m.commentInput=commentBox({label:`${label} comments`,value:d.comment,need,invalid:invalid&&Boolean(need)&&!d.comment.trim(),disabled:locked,placeholder:m.commentDefault||'Comment',onChange:v=>edit(key,row,'comment',v)});
  const statusText=state.invalid?state.status:d.dirty&&!state.failed&&state.status!=='Saving'?'':state.status||'';
  const chips=<div className="bl-va-chips">{d.dirty||state.pending||state.committed?<span className="bl-chip bl-chip--unsaved">{state.committed?'Saved – awaiting check':'Unsaved'}</span>:null}
   {row.formalisedFromApplication?<span className="bl-chip bl-chip--formal">Formalised from application</span>:null}
   {!vo&&m.valueN==null?<span className="bl-chip bl-chip--pend">Assessment pending</span>:null}{authorityChip(row)}</div>;
  return <Fragment key={key}><tr data-variation-id={key} className={'bl-va-row bl-va-row--end'+(d.dirty||state.committed?' bl-va-row--dirty':'')+(row.formalisedFromApplication?' bl-va-row--moved':'')}>
   {refCell(`${row.reference}${ref?` · ${ref}`:''}`,row.contractorReference?`Contractor ref ${row.contractorReference}`:'No contractor ref',chips,{toggle:toggle(expanded,`${name} details and history`,()=>setExpandedEvidence(v=>({...v,[key]:!v[key]})))})}
   <td><div className="bl-va-desc">{row.description}{row.conflict?<span role="alert" className="bl-va-status bl-va-status--failed">{row.conflict}</span>:null}
    {statusText?<small role="status" className={'bl-va-status'+(state.failed||state.invalid?' bl-va-status--failed':'')}>{statusText}</small>:null}
    {state.pending&&d!==state.pendingDraft?<small className="bl-va-status">Later edits retained. Recover the original save before saving these changes.</small>:null}
    {state.pending&&state.failed&&!state.committed&&canEdit?<button type="button" className="bl-link" disabled={saving} onClick={()=>saveRow(key,row)}>Retry same save</button>:null}
    {state.failed?<button type="button" className="bl-link" onClick={()=>refreshRow(key,row,d,state)}>Refresh evidence</button>:null}</div>
    {amended?<label className={'bl-reason'+(state.invalid&&!d.claimAmendmentReason.trim()?' bl-reason--missing':'')}><span>Reason required · Amends the claim recorded on this application</span><input className="bl-input" aria-label={`${row.reference} claim amendment reason`} value={d.claimAmendmentReason} disabled={locked} placeholder="Reason for amending the recorded claim" onChange={e=>edit(key,row,'claimAmendmentReason',e.target.value)}/></label>:null}</td>
   <td>{codeCell(row.costCode,row.costCodeId)}</td>
   {lineCells(m)}</tr>
   {expanded?<tr className="bl-va-details"><td colSpan="10"><div className="bl-va-evidence"><h4>{name} · claim, valuation and certification evidence</h4>
    <p>Contractor reference: {row.contractorReference||'Not recorded'}; internal reference {row.reference}. Contractor overall claim {gbp(row.contractorPosition)}. {vo?`Issued VO value ${gbp(voValue)}.`:`QS assessed value ${assessedOf(row)==null?'pending':gbp(assessedOf(row))}${row.valuationBasis?` (${row.valuationBasis})`:''}.`}</p>
    <p>{row.claimLineId?'Application to date recorded on the current application.':row.claimToDate!=null?'Previous application carried forward; not yet recorded on this application.':'No application recorded on this certificate.'} Certification basis: {row.assessment?.basis||'not certified on this certificate'}.</p>
    {row.claimHistory?.length?<details><summary>Application claim history</summary>{row.claimHistory.map((entry,i)=><p key={i}>{entry.at} {entry.actor||'Actor not captured'}: {gbp(entry.before)} to {gbp(entry.after)} {entry.reason}</p>)}</details>:null}
    {row.assessment&&canEdit&&canAssess?<button type="button" className="bl-link" onClick={()=>withdraw(key,row)}>Withdraw draft assessment</button>:null}
   </div></td></tr>:null}</Fragment>;
 };

 const groupBlock=({group:g,lines})=>{
  const separate=lines.filter(row=>row.variationGroup.separateClaimLineId),claim=g.currentClaim,gs=groupStates[g.id]||{},formOpen=activeGroup===g.id,open=Boolean(expandedGroups[g.id]);
  // Entries stay visible while a save is in flight or unconfirmed; they are locked until it is resolved.
  const inlineEditable=active&&!formOpen&&!separate.length,locked=Boolean(gs.saving||(gs.pending&&gs.failed)||gs.committed);
  const vo=groupVo(lines),section=vo?'issued_vo':'application',changed=lines.some(row=>lineChanged(groupDrafts,g.id,row));
  const name=g.contractorReference||g.description,sub=T();
  const openForm=basis=>{if(gs.committed)return;if(changed){setGroupStates(s=>({...s,[g.id]:{status:'Save or discard these entries before changing the allocation method.',invalid:true}}));return;}setOpenRequest({groupId:g.id,...(basis?{basis}:{}),nonce:`${g.id}:${Date.now()}:${Math.random()}`});};
  const chips=<div className="bl-va-chips">{changed||gs.committed||gs.pending?<span className="bl-chip bl-chip--unsaved">{gs.committed?'Saved – awaiting check':'Unsaved'}</span>:null}{lines.some(r=>r.formalisedFromApplication)?<span className="bl-chip bl-chip--formal">Formalised from application</span>:null}{groupAuthorityChip(lines)}</div>;
  const body=lines.map((row,i)=>{const key=row.variationAccountItemId,vg=row.variationGroup,v=groupLine(groupDrafts,g.id,row),init=lineInit(row),label=`${row.reference} · ${vg.costCode}`;
   const rowVo=isVoRow(row),previous=Number(row.previousCertified||0),voValue=voValueOf(row),first=i===0,last=i===lines.length-1;
   const m={vo:rowVo,prev:previous,cur:num(v.thisCert),thisDirty:v.thisCert!==init.thisCert,
    claimN:rowVo?voClaimOf(row):isBlank(v.claim)||!Number.isFinite(Number(v.claim))?null:Number(v.claim),
    valueN:rowVo?voValue:isBlank(v.value)||!Number.isFinite(Number(v.value))?null:Number(v.value),
    comment:v.comment,commentDefault:autoComment(rowVo,voRef(row),v.claim,v.value)};
   addTo(sub,m);addTo(totals[section],m);
   if(!rowVo)m.appliedText=first&&claim?`Applied to date = claim · ${gbp(claim.contractorClaim)} across codes`:'';
   if(inlineEditable&&!rowVo&&canCreate&&canValue)m.claimInput=numInput({label:`${label} contractor claim`,col:'claim',value:v.claim,dirty:v.claim!==init.claim,disabled:locked,onChange:x=>editGroup(g.id,row,'claim',x)});
   if(inlineEditable&&!rowVo&&canValue)m.valueInput=<>{numInput({label:`${label} QS assessed value`,col:'value',value:v.value,placeholder:'Assess',dirty:v.value!==init.value,disabled:locked,onChange:x=>editGroup(g.id,row,'value',x),onKeyDown:keys({c:()=>editGroup(g.id,row,'value',v.claim)})})}{quick([['As claimed','Assess at the contractor’s claim (C)',()=>editGroup(g.id,row,'value',v.claim)]],locked)}</>;
   const target=m.valueN==null?null:round2(m.valueN-previous);
   if(inlineEditable&&canAssess&&!row.conflict)m.thisInput=<>{numInput({label:`${label} this certificate`,col:'this',value:v.thisCert,placeholder:'0.00',dirty:m.thisDirty,disabled:locked,onChange:x=>editGroup(g.id,row,'thisCert',x),onKeyDown:keys({b:()=>target!=null&&editGroup(g.id,row,'thisCert',String(target)),n:()=>editGroup(g.id,row,'thisCert','0')})})}{quick([['Balance','Release the remaining balance (B)',()=>target!=null&&editGroup(g.id,row,'thisCert',String(target))],['Nil','Nothing this certificate (N)',()=>editGroup(g.id,row,'thisCert','0')]],locked)}</>;
   const need=inlineEditable?(isBlank(v.thisCert)?'':certificationNeed({previous,current:Number(v.thisCert),vo:rowVo?voValue:null,value:m.valueN}))||(!rowVo&&v.value!==init.value?valuationNeed(v.claim,v.value):''):'';
   if(inlineEditable&&(canAssess||canValue))m.commentInput=commentBox({label:`${label} comments`,value:v.comment,need,invalid:gs.invalid&&Boolean(need)&&!v.comment.trim(),disabled:locked,placeholder:m.commentDefault||'Comment',onChange:x=>editGroup(g.id,row,'comment',x)});
   const lineDirty=lineChanged(groupDrafts,g.id,row);
   return <tr key={key} className={'bl-va-row'+(lineDirty||locked?' bl-va-row--dirty':'')+(last&&lines.length===1?' bl-va-row--end':'')} data-variation-id={key} {...(first?{'data-variation-group':g.reference}:{})}>
    {first?refCell(`${g.reference}`,g.contractorReference?`Contractor ref ${g.contractorReference}`:'No contractor ref',chips,{toggle:toggle(open,`${name} details and history`,()=>setExpandedGroups(x=>({...x,[g.id]:!x[g.id]})))}):<td/>}
    <td>{first?<div className="bl-va-desc">{g.description}{formOpen?<small className="bl-va-status">Allocation form open below</small>:null}{statusLine(gs)}</div>:null}</td>
    <td>{codeCell(vg.costCode,vg.costCodeId)}{vg.separateClaimLineId?<small className="bl-muted"> Separate claim {gbp(row.claimToDate)} on this application</small>:null}</td>
    {lineCells(m)}
   </tr>;});
  return <Fragment key={'group:'+g.id}>
   {body}
   {lines.length>1?<tr className="bl-va-row bl-va-row--sub bl-va-row--end"><td/><td>{name} total · {lines.length} cost codes</td><td/><td className="bl-n">{gbp(round2(sub.claim))}</td><td className="bl-n">{sub.pending?'Pending':gbp(round2(sub.value))}</td><td className="bl-n">{gbp(round2(sub.prev))}</td><td className="bl-n">{money(round2(sub.cur))}</td><td className="bl-n">{sub.pending?'—':money(round2(sub.bal))}</td><td className="bl-n">{money(round2(sub.out))}</td><td/></tr>:null}
   {separate.length?<tr className="bl-va-note"><td colSpan="10"><div className="bl-va-combine"><p role="note">Part of {name}'s claim is recorded on this application against one cost code only ({separate.map(row=>`${row.variationGroup.costCode}, ${gbp(row.claimToDate)}`).join('; ')}). {name} is one contractor variation across {lines.length} cost codes, so its claim is recorded once.</p>
    {active&&canCreate&&canReviseApplication?<button type="button" className="bl-btn" onClick={()=>{setCombineError('');setCombineTarget({group:g,lines});}}>Combine the claim</button>:<p>Record a revised application to supersede the separate claim, then record {name}'s claim here.</p>}</div></td></tr>:null}
   {open?<tr className="bl-va-details"><td colSpan="10"><div className="bl-va-evidence"><h4>{name} · claim, valuation and history</h4>
    <p>Contractor reference: {g.contractorReference||'Not recorded'}. Internal reference {g.reference}. {claim?`Current contractor claim: ${gbp(claim.contractorClaim)} (${claim.onThisCertificate?'this application':'an earlier application'}).`:'No contractor claim recorded yet.'}</p>
    <ul>{lines.map(row=><li key={row.variationAccountItemId}>{row.reference} · {row.variationGroup.costCode}: {isVoRow(row)?`issued VO ${gbp(voValueOf(row))}`:`QS assessed value ${assessedOf(row)==null?'pending':gbp(assessedOf(row))}`}; certification basis: {row.assessment?.basis||'not certified on this certificate'}. {row.assessment&&active&&canAssess&&!row.conflict?<button type="button" className="bl-link" onClick={()=>withdraw(row.variationAccountItemId,row)}>Withdraw draft assessment</button>:null}</li>)}</ul>
    {active&&canCreate&&!separate.length?<label className="bl-va-alloc">Claim allocation method <select aria-label={`${name} allocation method`} value={formOpen?'form':'contractor_breakdown'} disabled={formOpen||Boolean(gs.committed)} onChange={e=>openForm(e.target.value)}><option value="contractor_breakdown">Contractor breakdown (entered on each cost code)</option><option value="qs_allocation">QS allocation…</option><option value="pro_rata">Pro-rata proposal…</option>{formOpen?<option value="form">Allocation form open below</option>:null}</select></label>:null}
   </div></td></tr>:null}
   <tr className="bl-va-host po-variation-group-entry" hidden={!formOpen}><td colSpan="10"><div ref={hostRef(g.id)}/></td></tr>
  </Fragment>;};

 const newKeys=addedList.filter(x=>x.key.startsWith('new:')).map(x=>x.key);
 const addedBlock=({key,entry})=>{const newOrdinal=newKeys.indexOf(key)+1;const st=addedStates[key]||{},locked=Boolean(st.saving||(st.pending&&st.failed)||st.committed);
  const lines=entry.lines,multi=lines.length>1,previous=addedPrevious(entry),vo=addedVo(entry),isNew=entry.origin==='new',isApp=entry.origin==='application',isSource=entry.origin==='source';
  const section=vo!=null?'issued_vo':'application';
  const editableRow=active&&canCreate&&!locked;const name=entry.contractorReference||entry.description||'New variation';
  const chipText=st.committed?'Saved – awaiting check':isNew?'New · unsaved':addedChanged(key)?'Unsaved':isApp?'Claimed · not yet assessed':isSource&&vo!=null?'Issued VO · not yet on the account':'Approved CE · not yet on the account';
  const chips=<div className="bl-va-chips"><span className={'bl-chip'+(isNew||st.committed||addedChanged(key)?' bl-chip--unsaved':isSource?' bl-chip--formal':'')}>{chipText}</span></div>;
  const fieldInvalid=f=>st.invalid&&st.field===f;const sub=T();
  if(isSource&&entry.source.reviewRequired)return <tr key={key} className="bl-va-row bl-va-row--end"><td><strong>{entry.source.reference}</strong><div><span className="bl-chip bl-chip--warn">Needs commercial review</span></div></td><td colSpan="9"><div className="bl-va-desc">{entry.source.description}<small className="bl-va-status">{entry.source.reviewReason}</small></div></td></tr>;
  const sourceRef=isSource?String(entry.source.sourceReference||entry.source.reference).split('/').pop():'';
  const body=lines.map((l,i)=>{const first=i===0,last=i===lines.length-1;
   const base=(isNew?`New variation${newOrdinal>1?` ${newOrdinal}`:''}`:isApp?`Claim ${entry.contractorReference||entry.description}`:entry.source.reference)+(multi?` line ${i+1}`:'');
   const m={vo:vo!=null,prev:previous,cur:num(l.thisCert),thisDirty:!isBlank(l.thisCert),
    claimN:vo!=null?vo:isBlank(l.claim)||!Number.isFinite(Number(l.claim))?null:Number(l.claim),
    valueN:vo!=null?vo:isBlank(l.value)||!Number.isFinite(Number(l.value))?null:Number(l.value),
    comment:l.comment,commentDefault:autoComment(vo!=null,sourceRef,l.claim,l.value)};
   addTo(sub,m);addTo(totals[section],m);
   const claimFixed=isApp&&!multi;
   if(vo==null&&editableRow&&!claimFixed)m.claimInput=numInput({label:`${base} contractor claim`,col:'claim',value:l.claim,dirty:true,invalid:fieldInvalid('claim'),onChange:v=>editAddedLine(key,l.key,'claim',v)});
   if(!multi){m.appliedText=!isBlank(l.applied)?`Applied to date ${gbp(l.applied)}`:vo!=null?'Applied to date = VO value':'Applied to date = claim';
    if(editableRow&&(appliedOpen[key]||!isBlank(l.applied)))m.appliedInput=<input className="bl-input bl-input--num bl-va-applied-input bl-input--dirty" aria-label={`${base} applied to date`} inputMode="decimal" placeholder="Applied to date" value={l.applied} onFocus={selectAll} onChange={e=>editAddedLine(key,l.key,'applied',e.target.value)}/>;
    else if(editableRow)m.onChangeApplied=()=>setAppliedOpen(o=>({...o,[key]:true}));}
   else if(isApp&&first)m.appliedText=`Contractor's claim ${gbp(entry.application.claimToDate)} across codes`;
   if(vo==null&&active&&canValue&&!locked)m.valueInput=<>{numInput({label:`${base} QS assessed value`,col:'value',value:l.value,placeholder:'Assess',dirty:true,invalid:fieldInvalid('value'),onChange:v=>editAddedLine(key,l.key,'value',v),onKeyDown:keys({c:()=>editAddedLine(key,l.key,'value',l.claim)})})}{quick([['As claimed','Assess at the contractor’s claim (C)',()=>editAddedLine(key,l.key,'value',l.claim)]],locked)}</>;
   const target=m.valueN==null?null:round2(m.valueN-previous);
   if(active&&canAssess&&!locked)m.thisInput=<>{numInput({label:`${base} this certificate`,col:'this',value:l.thisCert,placeholder:'0.00',dirty:true,invalid:fieldInvalid('this'),onChange:v=>editAddedLine(key,l.key,'thisCert',v),onKeyDown:keys({b:()=>target!=null&&editAddedLine(key,l.key,'thisCert',String(target)),n:()=>editAddedLine(key,l.key,'thisCert','0')})})}{quick([['Balance','Release the remaining balance (B)',()=>target!=null&&editAddedLine(key,l.key,'thisCert',String(target))],['Nil','Nothing this certificate (N)',()=>editAddedLine(key,l.key,'thisCert','0')]],locked)}</>;
   const need=(isBlank(l.thisCert)?'':certificationNeed({previous,current:Number(l.thisCert),vo,value:m.valueN}))||(vo==null?valuationNeed(l.claim,l.value):'');
   if(active&&!locked)m.commentInput=commentBox({label:`${base} comments`,value:l.comment,need,invalid:fieldInvalid('comment')&&isBlank(l.comment),placeholder:m.commentDefault||'Comment',onChange:v=>editAddedLine(key,l.key,'comment',v)});
   return <tr key={l.key} className={'bl-va-row bl-va-row--dirty'+(last&&!multi?' bl-va-row--end':'')} data-added-key={key}>
    {first?<td><div className="bl-va-ref"><span className="bl-va-toggle-space"/><div>{isNew&&editableRow?<input className="bl-input" aria-label={`New variation${newOrdinal>1?` ${newOrdinal}`:''} contractor reference`} placeholder="Contractor ref" value={entry.contractorReference} onChange={e=>editAdded(key,x=>({...x,contractorReference:e.target.value}))}/>:<strong>{isSource?`${entry.source.reference}`:entry.contractorReference||'—'}</strong>}{isSource?<div className="bl-muted bl-va-cref">From {vo!=null?'issued VO':'approved CE'} {sourceRef}</div>:null}{chips}{isNew&&!locked&&!st.pending?<button type="button" className="bl-link" onClick={()=>removeAdded(key)}>Remove</button>:null}</div></div></td>:<td/>}
    <td>{first?<div className="bl-va-desc">{isNew&&editableRow?<input className={'bl-input'+(fieldInvalid('description')?' bl-input--invalid':'')} aria-label={`New variation${newOrdinal>1?` ${newOrdinal}`:''} description`} placeholder="Describe the variation" data-added-description={key} value={entry.description} onChange={e=>editAdded(key,x=>({...x,description:e.target.value}))}/>:entry.description}{statusLine(st)}{st.pending&&st.failed&&!st.saving?<button type="button" className="bl-link" disabled={saving} onClick={()=>retryAdded(key)}>Retry same save</button>:null}</div>:null}</td>
    <td>{isSource?<span className="bl-muted">From {vo!=null?'issued VO':'approved CE'}</span>:editableRow?codeSelect(l.costCodeId,value=>editAddedLine(key,l.key,'costCodeId',value),`${base} cost code`,fieldInvalid('code')&&!l.costCodeId,false,l.key):codeCell('',l.costCodeId)}
     {!isSource&&editableRow&&contract&&codes.length?<div className="bl-va-lineactions">{last?<button type="button" className="bl-link" onClick={()=>{const nl=newLine();editAdded(key,x=>({...x,lines:[...x.lines,nl]}));requestAnimationFrame(()=>document.querySelector(`[data-code-select="${nl.key}"]`)?.focus());}}>+ Add cost code</button>:null}{multi?<button type="button" className="bl-link" onClick={()=>editAdded(key,x=>({...x,lines:x.lines.filter(y=>y.key!==l.key)}))}>Remove code</button>:null}</div>:null}</td>
    {lineCells(m)}
   </tr>;});
  return <Fragment key={key}>{body}
   {multi?<tr className="bl-va-row bl-va-row--sub bl-va-row--end"><td/><td>{name} total · {lines.length} cost codes</td><td/><td className="bl-n">{gbp(round2(sub.claim))}</td><td className="bl-n">{sub.pending?'Pending':gbp(round2(sub.value))}</td><td className="bl-n">{gbp(round2(sub.prev))}</td><td className="bl-n">{money(round2(sub.cur))}</td><td className="bl-n">{sub.pending?'—':money(round2(sub.bal))}</td><td className="bl-n">{money(round2(sub.out))}</td><td/></tr>:null}
  </Fragment>;};

 // Sections: issued VOs above application variations; each line is drawn once, in its section.
 const sectionOf=x=>x.added?(addedVo(x.entry)!=null?'issued_vo':'application'):x.group?(groupVo(x.lines)?'issued_vo':'application'):isVoRow(x.row)?'issued_vo':'application';
 const all=[...entries,...addedList.map(x=>({...x,added:true}))];
 const draw=x=>x.added?addedBlock(x):x.group?groupBlock(x):singleRow(x.row);
 const issuedBody=all.filter(x=>sectionOf(x)==='issued_vo').map(draw);
 const appBody=all.filter(x=>sectionOf(x)==='application').map(draw);
 const fmtT=t=><><td className="bl-n">{gbp(round2(t.claim))}</td><td className="bl-n">{gbp(round2(t.value))}{t.pending?<small className="bl-muted"> + pending</small>:null}</td><td className="bl-n">{gbp(round2(t.prev))}</td><td className="bl-n">{money(round2(t.cur))}</td><td className="bl-n">{money(round2(t.bal))}</td><td className="bl-n">{money(round2(t.out))}</td><td/></>;
 const grand=T();for(const k of ['claim','value','prev','cur','bal','out'])grand[k]=totals.issued_vo[k]+totals.application[k];

 const savedCurrent=data.rows.reduce((s,r)=>s+Number(r.assessment?.currentAssessment||0),0);
 // Server-calculated, saved: this certificate's variation movement not covered by formal authority.
 const savedUnapproved=round2(data.rows.reduce((total,row)=>total+Number(row.assessmentAuthority?.unapprovedAmount||0),0));
 const unverifiedTotals=unverifiedCount>0;
 useEffect(()=>{if(loadedScope===scope)onSavedPosition?.({savedVariationGross:unverifiedTotals?null:savedCurrent,unapprovedAmount:data.rows.reduce((total,row)=>total+Number(row.assessmentAuthority?.unapprovedAmount||0),0)});},[loadedScope,scope,savedCurrent,unverifiedTotals,onSavedPosition,data]);
 const attention=Object.values(states).some(s=>s.failed||s.invalid)||Object.values(groupStates).some(s=>s.failed||s.invalid)||Object.values(addedStates).some(s=>s.failed||s.invalid);
 const statusText=saving?'Saving…':verifying?'Refreshing evidence…':summary?summary.text:unverifiedCount?`${unverifiedCount} saved variation${unverifiedCount===1?'':'s'} awaiting verification. Refresh evidence to confirm; submission is held until then.`:loadedScope!==scope?'Loading current evidence…':changeCount?`${changeCount} variation${changeCount===1?'':'s'} with unsaved entries. Unsaved entries are not certified.`:attention?'Some variations need attention; see the highlighted rows.':'All variation entries are saved.';
 const statusKind=summary?.kind==='error'||summary?.kind==='partial'?'failed':summary?.kind==='ok'?'ok':changeCount||unverifiedCount?'dirty':'';
 const anyCommitted=unverifiedGroupIds.length||unverifiedAddedKeys.length;
 const header=<thead><tr>
   <th scope="col" className="bl-va-c-ref">Ref</th><th scope="col" className="bl-va-c-desc">Description</th><th scope="col" className="bl-va-c-code">Cost code</th>
   <th scope="col" className="bl-n bl-va-c-num">Contractor claim</th><th scope="col" className="bl-n bl-va-c-num">Value<small>VO value / QS assessed</small></th><th scope="col" className="bl-n bl-va-c-num">Previously certified</th>
   <th scope="col" className="bl-n bl-va-c-this">This certificate</th><th scope="col" className="bl-n bl-va-c-num">Remaining balance<small>value − certified</small></th><th scope="col" className="bl-n bl-va-c-num">Outstanding claim balance<small>claim − certified</small></th><th scope="col" className="bl-va-c-comment">Comments</th>
  </tr></thead>;
 return <section className="bl-va" aria-label="Variation account" onKeyDown={onSectionKeyDown}>
  <div className="bl-va-head"><h3>Variation account</h3>
   <div className={'bl-va-savebar po-variation-savebar'+(statusKind?` po-variation-savebar--${statusKind}`:'')}>
    <p role="status" className={'bl-va-savebar__status'+(statusKind?` bl-va-savebar__status--${statusKind}`:'')}>{statusText}</p>
    {active&&(canAssess||canCreate)?<div className="bl-va-savebar__actions">
     {changeCount&&!saving?(confirmDiscard?<><span>Discard all unsaved variation entries?</span><button type="button" className="bl-btn bl-btn--quiet" onClick={discardAll}>Discard entries</button><button type="button" className="bl-btn bl-btn--quiet" onClick={()=>setConfirmDiscard(false)}>Keep</button></>:<button type="button" className="bl-link" onClick={()=>setConfirmDiscard(true)}>Discard changes</button>):null}
     {anyCommitted?<button type="button" className="bl-btn bl-btn--quiet" onClick={verifyCommitted} disabled={verifying||saving}>{verifying?'Refreshing evidence…':'Refresh evidence to verify'}</button>:null}
     <button type="button" className="bl-btn bl-btn--primary" aria-label="Save variations" onClick={saveAll} disabled={saving||verifying||loadedScope!==scope||!changeCount}>{saving?'Saving…':'Save'}</button>
    </div>:null}
   </div>
  </div>
  <p className="bl-muted bl-va-keys">Enter or ↓ next row · ↑ previous · This certificate: B = remaining balance, N = nil · Assessed value: C = as claimed · Ctrl+S saves</p>
  {!data.application?<p role="status" className="bl-muted">Record the contractor's application before entering variation claims.</p>:null}
  {error?<p role="alert" className="bl-va-status bl-va-status--failed">{error}</p>:null}
  <div className="bl-va-scroll" onKeyDown={onGridKeyDown}><table className="bl-va-table bl-va-table--account">{header}
   <tbody>
    <tr className="bl-va-sec"><td colSpan="10">Issued Variation Orders<span>Formal value established by the VO · certify progress only</span></td></tr>
    {issuedBody.length?issuedBody:<tr><td colSpan="10" className="bl-muted">No issued Variation Orders on this account.</td></tr>}
    <tr className="bl-va-stot"><td colSpan="3">Issued Variation Orders total</td>{fmtT(totals.issued_vo)}</tr>
   </tbody>
   <tbody>
    <tr className="bl-va-sec"><td colSpan="10">Application variations — not formally ordered<span>QS assesses the overall value before any release · payment approval applies at certificate approval</span></td></tr>
    {appBody.length?appBody:<tr><td colSpan="10" className="bl-muted">No application variations.</td></tr>}
    {active&&canCreate?<tr><td colSpan="10"><button type="button" className="bl-btn bl-btn--outline" onClick={addVariation}>+ Add application variation</button></td></tr>:null}
    <tr className="bl-va-stot"><td colSpan="3">Application variations total</td>{fmtT(totals.application)}</tr>
   </tbody>
   <tfoot><tr><td colSpan="3">Variation account total</td>{fmtT(grand)}</tr></tfoot></table></div>
  <div className="bl-va-foot">
   <div className="bl-va-approval" role="note"><strong>Payment approval</strong>
    <span>{unverifiedTotals?'Saved variation certification is awaiting verification.':pence(savedUnapproved)!==0?`${gbp(savedUnapproved)} of the saved variation certification is not covered by an issued VO or approved CE. It goes to payment approval with the certificate, as today. QS assessed values do not authorise payment on their own.`:'Every saved variation payment on this certificate is covered by formal authority. No additional payment approval is needed for variations.'}{changeCount?' Recalculated when unsaved entries are saved.':''}</span></div>
   <p className="bl-va-saved">Saved variations this certificate: <strong>{unverifiedTotals?'awaiting verification':gbp(savedCurrent)}</strong></p>
  </div>
  {!contract&&data.unmatchedClaims?.length?<p role="alert" className="bl-va-status bl-va-status--failed">{data.unmatchedClaims.length} application claim(s) are not yet linked to a variation. <button type="button" className="bl-link" onClick={()=>setAppLinesOpen(true)}>Review application lines</button></p>:null}
  {!contract&&active&&canCreate?<details className="bl-va-more" open={appLinesOpen} onToggle={e=>setAppLinesOpen(e.currentTarget.open)}><summary>Contractor's application lines</summary><ApplicationVariationLineEntry packageId={packageId} certificate={certificate} application={data.application} resolutionKey={JSON.stringify([data.unmatchedClaims||[],data.groupedClaims||[]])} onRecorded={async()=>{await load();await onChanged?.();}}/></details>:null}
  <details className="bl-va-more"><summary>Allocation methods and earlier evidence</summary>
   {/* The alternative allocation form for an existing multi-code variation is hosted in its row. */}
   {editable&&certificate?.status==='draft'?<PackageVariationGroups packageId={packageId} canCreate={canCreate} certificate={certificate} applicationLines={contract?[]:data.unmatchedClaims||[]} groupedApplicationLines={data.groupedClaims||[]} groupsInTable formHosts={hosts} openRequest={openRequest} certificateRows={data.rows} onActiveGroupChange={setActiveGroup} onChanged={async saved=>{if(saved?.groupReference)setSummary({kind:'ok',text:'Variation saved: claim and assessments recorded once for all its cost codes.'});await load();try{await refreshCertificatesForPackage(packageId);}catch{/* refreshed on the next certificate load */}await onChanged?.();}}/>:null}
   <details onToggle={e=>setShowRecovery(e.currentTarget.open)}><summary>Existing claim recovery and source evidence</summary>{showRecovery?<LegacyVariationEvidence recoveryOnly packageId={packageId} certificate={certificate} editable={editable} onChanged={async()=>{await load();await onChanged?.();}} applicationRefreshKey={applicationRefreshKey}/>:null}</details>
  </details>
  {combineTarget?createPortal(<div className="po-cert-delete-backdrop" role="presentation"><div className="po-cert-delete modal" role="dialog" aria-modal="true" aria-labelledby="po-variation-combine-title">
   <h3 id="po-variation-combine-title">Combine the claim for {combineTarget.group.contractorReference||combineTarget.group.description}?</h3>
   <p>{combineTarget.lines.filter(row=>row.variationGroup.separateClaimLineId).map(row=>`${gbp(row.claimToDate)} against ${row.variationGroup.costCode}`).join(', ')} is recorded on this application as a separate claim. This is one contractor variation across {combineTarget.lines.length} cost codes, so its claim is recorded once.</p>
   <p>Combining records a revised contractor application through the governed revision process. The current application is superseded and kept as history, including the separate claim line. Saved assessments on this certificate are retained.</p>
   <p>Afterwards, enter the contractor claim on each cost code and save.</p>
   {combineError?<p className="po-list-feedback po-list-feedback--error" role="alert">{combineError}</p>:null}
   <div className="po-cert-delete__actions modal-actions"><button type="button" className="po-list-btn-secondary" disabled={combineBusy} onClick={()=>setCombineTarget(null)}>Cancel</button><button type="button" className="po-btn-primary" disabled={combineBusy} onClick={combineGroup} autoFocus>{combineBusy?'Revising application…':'Revise application and combine'}</button></div>
  </div></div>,document.body):null}
 </section>;
}
