import {Fragment,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useOptionalUnsavedChanges} from '../navigation/UnsavedChangesContext';
import {useBuildLitePermission} from '../auth/BuildLiteAuthProvider';
import {listCumulativeVariations,saveCumulativeVariation,withdrawVariationAssessment} from '../api/paymentCertificates';
import {saveVariationGroup} from '../api/variationAccounts';
import {listPaymentApplications,revisePaymentApplication} from '../api/paymentApplications';
import {refreshCertificatesForPackage} from '../payments/paymentCertificateServerCache';
import {LegacyVariationEvidence} from './LegacyCertificateVariationEvidence';
import PackageVariationGroups from './PackageVariationGroups';
import ApplicationVariationLineEntry from './ApplicationVariationLineEntry';
const gbp=v=>v==null?'—':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(v)||0);
const number=v=>v==null?'':String(v);
const blank=row=>({claim:number(row.claimToDate),assessment:row.assessment?number(row.assessmentToDate):'',basis:row.assessment?.basis||'',decision:row.assessment?.decision||'',description:row.description,claimEditing:false,claimAmendmentReason:'',contractorReference:row.contractorReference||'',dirty:false,assessmentDirty:false});
const pence=v=>Math.round(Number(v)*100);
const round2=v=>Math.round(Number(v)*100)/100;
const DEFAULT_BASIS='Agreed cumulative application assessment',NO_DRAW_BASIS='Previous certification carried forward; no current draw';
const DEFAULT_BASES=[DEFAULT_BASIS,NO_DRAW_BASIS,'QS assessment carried forward unchanged; revised claim recorded'];
const uncertainFailure=e=>!e?.status||e.status>=500||e.code==='request-in-flight';
const deriveDecision=(cumulative,previous)=>{const current=round2(cumulative-previous);return current===0?(cumulative===0?'rejected':'no_current_draw'):'assessed';};
// Mirrors the server's cumulative-assessment rule (cumulativeCertificateVariations.save): a recorded
// reason is required when the assessment differs from the claim, rejects, reduces or reverses
// certification. Otherwise the established default basis is recorded.
function assessmentNeedsReason({cumulative,previous,claim,saved,decision}){
 const current=round2(cumulative-previous);
 if(saved&&pence(saved.cumulative)===pence(cumulative)&&saved.decision===decision)return false;
 return decision==='rejected'||current<0||(current!==0&&previous!==0&&Math.sign(current)!==Math.sign(previous))||claim==null||!Number.isFinite(claim)||pence(cumulative)!==pence(claim)||(saved&&pence(cumulative)<pence(saved.cumulative))||(decision==='no_current_draw'&&saved&&pence(saved.current)!==0);
}
const savedAssessment=row=>row.assessment?{cumulative:Number(row.assessmentToDate),current:Number(row.assessment.currentAssessment),decision:row.assessment.decision||'assessed'}:null;
const selectAll=e=>{try{e.target.select();}catch{/* not selectable in this browser */}};
const moneyClass=v=>'po-money'+(v>0?' po-variation-positive':v<0?' po-variation-negative':'');
// Approved certificate usability design (Product Owner, 10 Dec 2026): one Variations table for single
// and multi-code variations; cumulative claim and QS assessment are typed directly into each cost-code
// line (Excel-style keyboard movement), this certificate is calculated from previous certification, and
// one Save records every changed variation through its existing governed save. A multi-code variation's
// contractor claim is the sum of its lines (contractor breakdown); the alternative allocation methods
// open the existing group form in place. Evidence, history and exceptional actions stay collapsed.
export default function CumulativeCertificateVariations({packageId,certificate,editable,onChanged,onDirtyChange,onSavedPosition,applicationRefreshKey=0,onApplicationRevised}){
 const canAssess=useBuildLitePermission('variation_account.assess'),canCreate=useBuildLitePermission('variation_account.create'),canReconcile=useBuildLitePermission('variation_account.forecast_edit'),canReviseApplication=useBuildLitePermission('application.record');
 const [data,setData]=useState({rows:[],sources:[]}),[drafts,setDrafts]=useState({}),[newRows,setNewRows]=useState([]),[states,setStates]=useState({}),[error,setError]=useState(''),[showRecovery,setShowRecovery]=useState(false),[expandedEvidence,setExpandedEvidence]=useState({});
 // Multi-code variations: inline line entries (group id -> item id -> {claim, assessment, reason}) and
 // the state of each group's governed save (a save with an unconfirmed outcome keeps its exact request).
 const [groupDrafts,setGroupDrafts]=useState({}),[groupStates,setGroupStates]=useState({}),[expandedGroups,setExpandedGroups]=useState({});
 const [saving,setSaving]=useState(false),[verifying,setVerifying]=useState(false),[summary,setSummary]=useState(null),[confirmDiscard,setConfirmDiscard]=useState(false),[appLinesOpen,setAppLinesOpen]=useState(false);
 const [combineTarget,setCombineTarget]=useState(null),[combineBusy,setCombineBusy]=useState(false),[combineError,setCombineError]=useState('');
 // One PackageVariationGroups instance hosts the alternative allocation form in the group's entry row.
 const [hosts,setHosts]=useState({}),[openRequest,setOpenRequest]=useState(null),[activeGroup,setActiveGroup]=useState(null);
 const hostCallbacks=useRef(new Map());const hostRef=id=>{if(!hostCallbacks.current.has(id))hostCallbacks.current.set(id,el=>setHosts(c=>(c[id]||null)===el?c:el?{...c,[id]:el}:Object.fromEntries(Object.entries(c).filter(([k])=>k!==id))));return hostCallbacks.current.get(id);};
 const inFlight=useRef(new Set());const localRows=useRef(newRows);localRows.current=newRows;
 const baseRef=useRef('');const [loadedScope,setLoadedScope]=useState(null);
 const seq=useRef(0),scopeRef=useRef(''),draftRef=useRef(drafts);draftRef.current=drafts;
 const statesRef=useRef(states);statesRef.current=states;const groupDraftRef=useRef(groupDrafts);groupDraftRef.current=groupDrafts;const groupStateRef=useRef(groupStates);groupStateRef.current=groupStates;
 const scope=`${packageId}:${certificate?.id}:${applicationRefreshKey}`;
 const load=async()=>{const request=++seq.current;setLoadedScope(null);const result=await listCumulativeVariations(packageId,certificate.id);if(request===seq.current){setLoadedScope(scope);setData({...result,rows:result.rows.filter(r=>!localRows.current.some(local=>local.variationAccountItemId===r.variationAccountItemId))});setNewRows(current=>current.map(local=>{const saved=result.rows.find(r=>r.variationAccountItemId===local.variationAccountItemId);return saved?{...saved,localKey:local.localKey}:local;}));}return request===seq.current?result:null;};
 useEffect(()=>{const previousScope=scopeRef.current;scopeRef.current=scope;if(previousScope&&previousScope!==scope&&baseRef.current===`${packageId}:${certificate?.id}`)setStates(current=>Object.fromEntries(Object.entries(current).map(([key,value])=>[key,value.status==='Saving'?{...value,status:'Application changed; verify the earlier save before retrying.',failed:true}:value])));if(baseRef.current!==`${packageId}:${certificate?.id}`){baseRef.current=`${packageId}:${certificate?.id}`;setDrafts({});setNewRows([]);setStates({});setGroupDrafts({});setGroupStates({});setSummary(null);setData({rows:[],sources:[]});}load().catch(e=>setError(e.message));return()=>{seq.current++;};},[scope,certificate?.version]);
 const clearSettledSummary=()=>{setSummary(s=>s&&['ok','info'].includes(s.kind)?null:s);setConfirmDiscard(false);};
 const edit=(key,row,field,value)=>{const source=field==='sourceCandidateId'?data.sources.find(s=>s.id===value):null;if(field==='sourceCandidateId'&&row.localKey)setNewRows(rows=>rows.map(local=>local.localKey===key?{...local,previousCertified:source?.previousCertified||0,authority:{effectiveVoAuthority:source?.sourceType==='variation_order_line'?source.currentAuthority:0,effectiveCeAuthority:source?.sourceType==='commercial_event'?source.currentAuthority:0}}:local));setDrafts(current=>({...current,[key]:{...(current[key]||blank(row)),...(source&&!current[key]?.description?{description:source.description}:{}),[field]:value,dirty:true,...(['assessment','decision'].includes(field)?{assessmentDirty:true}:{}),expectedToken:field==='sourceCandidateId'?(source?.token||data.baseToken):(current[key]?.expectedToken||row.token||data.baseToken)}}));setStates(s=>s[key]?.invalid?{...s,[key]:s[key].committed?{...s[key],invalid:false}:{}}:s);clearSettledSummary();};
 const lineInit=row=>({claim:row.variationGroup?.allocatedClaim!=null?String(row.variationGroup.allocatedClaim):'',assessment:row.assessment?String(row.assessmentToDate):'',reason:''});
 const groupLine=(snapshot,gid,row)=>({...lineInit(row),...(snapshot[gid]?.lines?.[row.variationAccountItemId]||{})});
 const lineChanged=(snapshot,gid,row)=>{const d=snapshot[gid]?.lines?.[row.variationAccountItemId];if(!d)return false;const init=lineInit(row);return d.claim!==init.claim||d.assessment!==init.assessment;};
 const editGroup=(gid,row,field,value)=>{setGroupDrafts(c=>{const cur=c[gid]||{lines:{}};return {...c,[gid]:{...cur,lines:{...cur.lines,[row.variationAccountItemId]:{...lineInit(row),...(cur.lines[row.variationAccountItemId]||{}),[field]:value}}}};});setGroupStates(s=>s[gid]?.invalid?{...s,[gid]:s[gid].committed?{...s[gid],invalid:false}:{}}:s);clearSettledSummary();};
 const navigation=useOptionalUnsavedChanges();
 const rows=[...data.rows,...newRows];
 const entries=[];{const seen=new Map();for(const row of rows){const g=row.variationGroup;if(!g){entries.push({row});continue;}if(!seen.has(g.id)){const entry={group:g,lines:[]};seen.set(g.id,entry);entries.push(entry);}seen.get(g.id).lines.push(row);}for(const entry of seen.values())entry.lines.sort((a,b)=>a.variationGroup.line-b.variationGroup.line);}
 // Entry states (Codex P1, 10 Dec 2026): unsaved; failed (definite refusal); uncertain (outcome unknown,
 // retried with the identical request); committed awaiting verification (write succeeded, authoritative
 // evidence not yet refreshed and reconciled); saved and verified. Only the last clears the entries.
 const dirtyGroupCount=entries.filter(e=>e.group&&!groupStates[e.group.id]?.committed&&(e.lines.some(row=>lineChanged(groupDrafts,e.group.id,row))||groupStates[e.group.id]?.pending)).length;
 const unverifiedGroupIds=Object.entries(groupStates).filter(([,v])=>v.committed).map(([k])=>k);
 const unverifiedCount=unverifiedGroupIds.length+Object.values(states).filter(s=>s.committed&&s.failed).length;
 const dirtySingleCount=rows.filter(row=>{const key=row.localKey||row.variationAccountItemId;return drafts[key]?.dirty||states[key]?.pending;}).length;
 const changeCount=dirtyGroupCount+dirtySingleCount;
 const hasUnsaved=Object.values(drafts).some(d=>d.dirty)||newRows.some(r=>!r.variationAccountItemId)||Object.values(states).some(s=>s.status==='Saving'||s.pending||(s.failed&&s.committed))||dirtyGroupCount>0||Object.values(groupStates).some(s=>s.saving||s.pending||s.committed);
 useEffect(()=>{onDirtyChange?.(hasUnsaved);},[hasUnsaved,onDirtyChange]);useEffect(()=>()=>onDirtyChange?.(false),[onDirtyChange]);
 useEffect(()=>{if(!hasUnsaved)return;const before=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);const unregister=navigation?.registerUnsavedChanges({title:'Unsaved variation assessment',message:'Variation claims or assessments have unsaved changes. Leave only if you intend to discard them.'});return()=>{window.removeEventListener('beforeunload',before);unregister?.();};},[hasUnsaved,navigation]);
 const active=editable&&certificate?.status==='draft'&&Boolean(data.application);
 const authorityLabel=row=>{const a=row.authority||{},lockedHistory=certificate?.status==='locked'?row.approvalHistory:null;
  const lockedAuthorityLabel=certificate?.status!=='locked'?null:!lockedHistory?.originalApprovalKnown?'Original approval evidence unavailable':lockedHistory.currentVariationOutstanding==null?'Original approval recorded; current authority unavailable':lockedHistory.currentVariationOutstanding!==0?`Original approval ${lockedHistory.outstandingAtOriginalApproval===0?'covered':'incomplete'}; current authority shortfall ${gbp(lockedHistory.currentVariationOutstanding)}`:lockedHistory.outstandingAtOriginalApproval===0?'Authorised at original approval':'Subsequent authority recorded; original position retained';
  return <span className={lockedHistory?.currentVariationOutstanding||Math.abs(Number(row.assessmentAuthority?.unapprovedAmount||0))>Math.abs(Number(row.certificatePaymentAuthority||0))?'po-variation-attention':'po-variation-authority'}>{lockedAuthorityLabel|| (Math.abs(Number(row.assessmentAuthority?.unapprovedAmount||0))>Math.abs(Number(row.certificatePaymentAuthority||0))?`${gbp(row.assessmentAuthority.unapprovedAmount)} requires approval`:row.certificatePaymentAuthority?'Exceptional Payment Authority':a.effectiveVoAuthority?'Issued VO':a.effectiveCeAuthority?'Approved CE':a.effectivePaymentAuthority?'Prior Payment Authority':'Unapproved')}</span>;};
 const sum=values=>Math.round(values.reduce((t,v)=>t+Math.round(Number(v||0)*100),0))/100;
 const withdraw=async(key,row)=>{try{await withdrawVariationAssessment(packageId,certificate.id,row.assessment.id);setDrafts(current=>{const next={...current};delete next[key];return next;});await load();await refreshCertificatesForPackage(packageId);await onChanged?.();}catch(e){setError(e.message);}};
 const singleNeedsReason=(row,d)=>{const cumulative=Number(d.assessment);if(d.assessment===''||!Number.isFinite(cumulative))return false;const previous=Number(row.previousCertified||0);return assessmentNeedsReason({cumulative,previous,claim:d.claim===''?null:Number(d.claim),saved:savedAssessment(row),decision:d.decision||deriveDecision(cumulative,previous)});};

 // The governed group save payload for a multi-code variation's inline entries: a changed claim is
 // recorded once (the sum of its cost-code lines) with a complete contractor-breakdown allocation; a
 // changed cumulative assessment becomes that line's signed movement on this certificate.
 function planGroup(g,lines,snapshot){
  const value=row=>groupLine(snapshot,g.id,row),label=row=>`${row.reference} · ${row.variationGroup.costCode}`;
  if(lines.some(row=>row.variationGroup.separateClaimLineId))return {error:`${g.reference} has a separate claim on this application. Combine it into ${g.reference} before saving.`};
  const claimChanged=lines.some(row=>value(row).claim!==lineInit(row).claim);
  const payload={requestId:crypto.randomUUID(),packageId,groupId:g.id,expectedVersion:g.version};
  if(claimChanged){
   if(!canCreate)return {error:'You do not have permission to record contractor claims.'};
   const blanks=lines.filter(row=>String(value(row).claim).trim()==='');
   if(blanks.length)return {error:`Enter claimed to date for every cost code of ${g.reference} (0 where nothing is claimed): ${blanks.map(label).join(', ')}.`};
   const bad=lines.find(row=>!Number.isFinite(Number(value(row).claim)));if(bad)return {error:`${label(bad)}: claimed to date must be an amount.`};
   payload.claim={contractorClaim:round2(lines.reduce((t,row)=>t+Number(value(row).claim),0)),certificateId:certificate.id};
   payload.allocation={basis:'contractor_breakdown',lines:lines.map(row=>({ref:row.variationAccountItemId,value:round2(value(row).claim)}))};
  }
  const assessments=[];
  for(const row of lines){const v=value(row);if(v.assessment===lineInit(row).assessment)continue;
   if(!canAssess)return {error:'You do not have permission to assess variations.'};
   if(String(v.assessment).trim()==='')return {error:`${label(row)}: to remove a saved assessment, use Withdraw draft assessment in ${g.reference}'s details.`};
   const cumulative=Number(v.assessment);if(!Number.isFinite(cumulative))return {error:`${label(row)}: assessed to date must be an amount.`};
   const previous=Number(row.previousCertified||0),decision=deriveDecision(cumulative,previous),reason=(v.reason||'').trim();
   const claim=String(v.claim).trim()===''?null:Number(v.claim);
   if(!reason&&assessmentNeedsReason({cumulative,previous,claim,saved:savedAssessment(row),decision}))return {error:`${label(row)}: give a reason for this assessment (it differs from the claim, or reduces or rejects certification).`};
   assessments.push({ref:row.variationAccountItemId,currentAssessment:round2(cumulative-previous),decision,basis:reason||(decision==='no_current_draw'?NO_DRAW_BASIS:DEFAULT_BASIS)});
  }
  if(assessments.length){payload.certificateId=certificate.id;payload.assessments=assessments;}
  if(!payload.claim&&!assessments.length)return {nothing:true};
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
  try{const saved=await saveVariationGroup(payload);
   // The write is confirmed. It is never replayed; the entries stay until current evidence confirms it.
   setGroupStates(s=>({...s,[g.id]:{status:'Saved; verifying against current evidence…',committed:true,committedPayload:payload,committedDraft:captured}}));
   return {ok:true,saved,item:{id:g.id,reference:g.reference,payload,captured}};
  }catch(e){
   if(uncertainFailure(e)){const status=`Save not confirmed: ${e.message}. Your entries are kept; Save again retries the same request.`;setGroupStates(s=>({...s,[g.id]:{status,failed:true,pending:payload,pendingDraft:captured}}));return {ok:false,uncertain:true,message:`${g.reference}: save not confirmed.`};}
   setGroupStates(s=>({...s,[g.id]:{status:`Not saved: ${e.message}`,failed:true}}));return {ok:false,message:`${g.reference}: ${e.message}`};
  }
 }
 async function saveRow(key,row){
  const flightKey=scopeRef.current+':'+key;if(inFlight.current.has(flightKey))return {ok:false,message:`${row.reference}: a save is already in progress.`};
  const state=statesRef.current[key]||{},captured=state.pendingDraft||draftRef.current[key]||blank(row);
  const request=state.pending||{requestId:crypto.randomUUID(),applicationId:data.application.id,variationAccountItemId:row.variationAccountItemId||undefined,expectedToken:captured.expectedToken||row.token||data.baseToken,description:captured.description,claimToDate:captured.claim,assessmentToDate:canAssess&&captured.assessmentDirty?captured.assessment:undefined,basis:captured.basis,decision:captured.assessmentDirty?captured.decision||undefined:undefined,reconcileContractorPosition:canReconcile&&row.contractorPosition!=null&&(Number(row.contractorPosition)>=0?Number(captured.claim)>Number(row.contractorPosition):Number(captured.claim)<Number(row.contractorPosition)),sourceCandidateId:captured.sourceCandidateId||undefined,claimAmendmentReason:captured.claimAmendmentReason||undefined,contractorReference:captured.contractorReference||undefined};
  const scopeAtSave=scopeRef.current;setStates(s=>({...s,[key]:{status:'Saving',pending:request,pendingDraft:captured}}));
  let committed=false;inFlight.current.add(flightKey);
  try{
   const saved=await saveCumulativeVariation(packageId,certificate.id,request);
   if(scopeRef.current!==scopeAtSave){if(baseRef.current===`${packageId}:${certificate?.id}`)setStates(current=>({...current,[key]:{status:'Saved against an earlier application revision; refresh current evidence.',failed:true,committed:true,committedRequest:request,result:saved}}));return {ok:false,committed:true,message:`${row.reference}: saved against an earlier application revision; refresh evidence.`};}
   // The write has completed. A failed subsequent refresh never replays it.
   committed=true;setStates(s=>({...s,[key]:{status:'Saved; refreshing evidence',committed:true,committedRequest:request,result:saved}}));
   const refreshed=await load();if(!refreshed)throw new Error('Application changed while refreshing evidence.');
   const savedRow=refreshed.rows.find(r=>r.variationAccountItemId===saved.variationAccountItemId);if(!savedRow)throw new Error('Saved row is not available in current evidence.');if(refreshed.application?.id!==request.applicationId)throw new Error('The save belongs to an earlier application revision. Review the current claim before saving again.');
   // Reconcile: current evidence must show what was saved before the entries are released.
   if(pence(savedRow.claimToDate)!==pence(request.claimToDate)||(request.assessmentToDate!==undefined&&(!savedRow.assessment||pence(savedRow.assessmentToDate)!==pence(request.assessmentToDate))))throw new Error('current evidence does not yet show the saved values');
   // Keep the same React key for a newly established VA; do not relocate it.
   if(row.localKey){setNewRows(current=>current.map(r=>r.localKey===key?{...savedRow,localKey:key}:r));setData(current=>({...current,rows:current.rows.filter(r=>r.variationAccountItemId!==saved.variationAccountItemId)}));}
   setDrafts(current=>{if(current[key]!==captured&&current[key])return {...current,[key]:{...current[key],expectedToken:savedRow.token,dirty:true}};return {...current,[key]:blank(savedRow)};});
   setStates(s=>({...s,[key]:{status:'Saved'}}));
   try{await refreshCertificatesForPackage(packageId);await onChanged?.();}catch{setStates(s=>({...s,[key]:{status:'Saved. Certificate summary refresh pending; refresh evidence before submission.',failed:true,committed:true,committedRequest:request,result:saved}}));return {ok:false,committed:true,message:`${row.reference}: saved; the certificate summary has not refreshed. Refresh evidence before submission.`};}
   return {ok:true};
  }catch(e){if(scopeRef.current!==scopeAtSave)return {ok:false,message:`${row.reference}: the application changed during the save.`};const rejected=!state.pending&&e.status>=400&&e.status<500&&![408,425,429].includes(e.status);setStates(s=>({...s,[key]:{status:rejected&&!committed?`Save failed: ${e.message}`:`Save outcome needs verification: ${e.message}`,pending:rejected||committed?null:request,pendingDraft:rejected||committed?null:captured,failed:true,committed,...(committed?{committedRequest:request}:{}),result:s[key]?.result}}));return committed?{ok:false,committed:true,message:`${row.reference}: saved, awaiting verification (${e.message}); refresh evidence to confirm.`}:{ok:false,uncertain:!rejected,message:`${row.reference}: ${rejected?e.message:'save outcome needs verification.'}`};}finally{inFlight.current.delete(flightKey);}
 }
 // Refresh a single row's evidence. A committed write is released only when current evidence shows the
 // saved request (claim, and assessment where one was sent); otherwise it stays committed and protected.
 async function refreshRow(key,row,d,state){
  try{const fresh=await load();const id=row.variationAccountItemId||state.result?.variationAccountItemId;const r=fresh?.rows.find(r=>r.variationAccountItemId===id);
   if(r&&row.localKey){setNewRows(rows=>rows.map(local=>local.localKey===key?{...r,localKey:key}:local));setData(current=>({...current,rows:current.rows.filter(item=>item.variationAccountItemId!==id)}));}
   if(state.committed){
    const q=state.committedRequest;
    const matches=Boolean(fresh&&r)&&(q?pence(r.claimToDate)===pence(q.claimToDate)&&(q.assessmentToDate===undefined||(Boolean(r.assessment)&&pence(r.assessmentToDate)===pence(q.assessmentToDate))):Number(d.claim)===Number(r.claimToDate)&&(d.assessment===''?!r.assessment:Number(d.assessment)===Number(r.assessmentToDate)));
    if(!matches){setStates(s=>({...s,[key]:{...(s[key]||state),invalid:false,mismatch:true,status:'Saved, but current evidence does not yet show the saved values. Entries are kept and will not be re-sent; refresh evidence again.'}}));return;}
    await refreshCertificatesForPackage(packageId);await onChanged?.();
    setDrafts(current=>({...current,[key]:blank(r)}));
    setStates(s=>({...s,[key]:{status:'Saved operation verified; review current evidence.'}}));return;}
   if(r)setDrafts(current=>({...current,[key]:{...(current[key]||d),expectedToken:r.token,dirty:true}}));
   else if(row.localKey&&!state.pending&&fresh){const source=fresh.sources.find(source=>source.id===d.sourceCandidateId);setDrafts(current=>({...current,[key]:{...(current[key]||d),expectedToken:source?.token||fresh.baseToken}}));}
   if(!state.pending)setStates(s=>({...s,[key]:{status:'Evidence refreshed; review before saving.'}}));
  }catch(e){setError(e.message);}
 }
 // Why a changed single-code row cannot be sent yet (null: it can; 'clean': nothing to send).
 const singleBlocked=(row,d,state)=>{
  if(state.status==='Saving')return `${row.reference}: a save is already in progress.`;
  if(state.committed&&state.failed)return `${row.reference}: refresh evidence before saving again.`;
  if(state.pending)return null;
  if(!d.dirty)return 'clean';
  if(d.claim==='')return `${row.reference}: enter claimed to date.`;
  if(row.claimLineId&&Number(d.claim)!==Number(row.claimToDate)&&!d.claimAmendmentReason.trim())return `${row.reference}: record the reason for amending the recorded claim.`;
  if(canAssess&&d.assessmentDirty&&singleNeedsReason(row,d)&&(!d.basis.trim()||DEFAULT_BASES.includes(d.basis.trim())))return `${row.reference}: give a reason for this assessment (it differs from the claim, or reduces or rejects certification).`;
  return null;
 };
 // One Save: every changed variation is saved through its own governed save, one after another.
 // The result reports exactly what was and was not saved; unsaved entries always stay on screen.
 async function saveAll(){
  if(saving||loadedScope!==scope)return;
  setSaving(true);setSummary(null);setConfirmDiscard(false);
  // Every attempted variation lands in exactly one outcome, so the counts always add up.
  const out={verified:0,awaiting:[],review:[],failed:[],uncertain:[]},committedGroups=[];
  try{
   for(const entry of entries){
    if(entry.group){const {group:g,lines}=entry;const gs=groupStateRef.current[g.id]||{};
     if(gs.committed)continue; // saved already: verify it, never re-send it
     if(!lines.some(row=>lineChanged(groupDraftRef.current,g.id,row))&&!gs.pending)continue;
     if(activeGroup===g.id){out.failed.push(`${g.reference}: save or cancel its allocation form first.`);continue;}
     const result=await saveGroupEntry(g,lines);if(result.nothing)continue;if(result.ok)committedGroups.push(result.item);else (result.uncertain?out.uncertain:out.failed).push(result.message);continue;}
    const row=entry.row,key=row.localKey||row.variationAccountItemId,d=draftRef.current[key]||blank(row),state=statesRef.current[key]||{};
    if(!d.dirty&&!state.pending)continue;
    const blocked=singleBlocked(row,d,state);if(blocked==='clean')continue;
    if(blocked){out.failed.push(blocked);setStates(s=>({...s,[key]:{...(s[key]||{}),status:blocked,invalid:true}}));if(row.claimLineId&&d.claimEditing)setExpandedEvidence(v=>({...v,[key]:true}));continue;}
    const result=await saveRow(key,row);if(result?.ok)out.verified++;else if(result?.committed)out.awaiting.push(result.message);else (result?.uncertain?out.uncertain:out.failed).push(result?.message||`${row.reference}: not saved.`);
   }
  }catch(e){out.failed.push(e.message||'The save was interrupted.');}
  try{if(committedGroups.length){const v=await verifyGroups(committedGroups);out.verified+=v.verified.length;out.awaiting.push(...v.awaiting);out.review.push(...v.review);}}
  finally{setSaving(false);}
  setSummary(outcomeSummary(out));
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
 // A confirmed group write is reconciled against freshly loaded evidence: the saved allocation and
 // each saved movement must be present. Entries clear only then (later edits are kept as unsaved).
 function settleGroups(fresh,items){
  const verified=[],differing=[];
  for(const item of items){const lines=fresh.rows.filter(r=>r.variationGroup?.id===item.id),find=ref=>lines.find(l=>l.variationAccountItemId===ref);
   const allocationOk=!item.payload.allocation||item.payload.allocation.lines.every(a=>{const r=find(a.ref);return r&&r.variationGroup.allocatedClaim!=null&&pence(r.variationGroup.allocatedClaim)===pence(a.value);});
   const assessmentsOk=(item.payload.assessments||[]).every(a=>{const r=find(a.ref);return r?.assessment&&pence(r.assessment.currentAssessment)===pence(a.currentAssessment);});
   (lines.length&&allocationOk&&assessmentsOk?verified:differing).push(item);}
  setGroupDrafts(c=>{const next={...c};for(const item of verified)if(next[item.id]===item.captured)delete next[item.id];return next;});
  setGroupStates(s=>{const next={...s};for(const item of verified)next[item.id]={status:'Saved'};for(const item of differing)next[item.id]={status:'Saved, but current evidence does not yet show these entries. They stay protected and will not be re-sent; refresh evidence to verify.',committed:true,failed:true,mismatch:true,committedPayload:item.payload,committedDraft:item.captured};return next;});
  return {verified,differing};
 }
 async function verifyGroups(items){
  let fresh;
  try{fresh=await load();if(!fresh)throw new Error('the evidence changed while refreshing');}
  catch(e){
   setGroupStates(s=>{const next={...s};for(const item of items)next[item.id]={status:`Saved; awaiting verification. The evidence refresh failed (${e.message}). Entries are kept and nothing will be re-sent; refresh evidence to confirm.`,committed:true,failed:true,committedPayload:item.payload,committedDraft:item.captured};return next;});
   return {verified:[],review:[],awaiting:items.map(item=>`${item.reference}: saved, awaiting verification (evidence refresh failed).`),error:e};
  }
  const {verified,differing}=settleGroups(fresh,items);
  const review=differing.map(item=>`${item.reference}: saved, but current evidence does not yet show it.`);
  if(verified.length){try{await refreshCertificatesForPackage(packageId);await onChanged?.();}catch{
   // Verified against the evidence, but the certificate totals are stale: submission stays held.
   setGroupStates(s=>{const next={...s};for(const item of verified)next[item.id]={status:'Saved and verified; the certificate summary has not refreshed. Refresh evidence before submission.',committed:true,failed:true,committedPayload:item.payload,committedDraft:item.captured};return next;});
   return {verified:[],review,awaiting:verified.map(item=>`${item.reference}: saved; the certificate summary has not refreshed.`)};}}
  return {verified,review,awaiting:[]};
 }
 // Retry the authoritative refresh for confirmed writes. Never re-sends a write.
 async function verifyCommitted(){
  const items=entries.filter(e=>e.group&&groupStateRef.current[e.group.id]?.committed).map(e=>{const gs=groupStateRef.current[e.group.id];return {id:e.group.id,reference:e.group.reference,payload:gs.committedPayload,captured:gs.committedDraft};});
  if(!items.length||verifying||saving)return;
  setVerifying(true);setSummary(null);
  try{const v=await verifyGroups(items);
   setSummary(v.error?{kind:'partial',text:`Evidence refresh failed again (${v.error.message}). ${items.length} saved variation${items.length===1?'':'s'} still awaiting verification; nothing has been re-sent and the entries are kept.`}:outcomeSummary({verified:v.verified.length,awaiting:v.awaiting,review:v.review,failed:[],uncertain:[]}));
  }finally{setVerifying(false);}
 }
 const discardAll=()=>{
  setDrafts(c=>Object.fromEntries(Object.entries(c).filter(([k])=>statesRef.current[k]?.pending||statesRef.current[k]?.committed)));
  setGroupDrafts(c=>Object.fromEntries(Object.entries(c).filter(([k])=>groupStateRef.current[k]?.pending||groupStateRef.current[k]?.committed)));
  setNewRows(list=>list.filter(r=>r.variationAccountItemId||statesRef.current[r.localKey]?.pending||statesRef.current[r.localKey]?.committed));
  setStates(s=>Object.fromEntries(Object.entries(s).filter(([,v])=>v.pending||v.committed)));
  setGroupStates(s=>Object.fromEntries(Object.entries(s).filter(([,v])=>v.pending||v.committed)));
  setConfirmDiscard(false);setSummary({kind:'info',text:'Unsaved entries discarded.'});
 };
 // Approved recovery (10 Dec 2026): a claim recorded separately against one line of a multi-code
 // variation is combined into the variation by the governed application revision, after explicit
 // confirmation. The superseded application and its line stay as history; saved assessments remain.
 async function combineGroup(){
  const {group:g,lines}=combineTarget;const separate=lines.filter(row=>row.variationGroup.separateClaimLineId);
  setCombineBusy(true);setCombineError('');
  try{
   const applications=await listPaymentApplications(packageId,certificate.id);const current=applications.find(a=>a.status==='recorded');
   if(!current||current.id!==data.application?.id)throw new Error('The contractor application has changed since this page loaded. Refresh the page, then combine again.');
   await revisePaymentApplication(packageId,current.id,{...current,receivedAt:String(current.receivedAt||'').slice(0,10),certificateId:certificate.id,comment:`Combined ${separate.map(row=>`${row.contractorReference||row.reference} (${row.reference})`).join(', ')} into ${g.reference}; the separate claim line is kept as history.`});
   setGroupDrafts(c=>{const cur=c[g.id]||{lines:{}};const next={...cur.lines};for(const row of separate)next[row.variationAccountItemId]={...lineInit(row),...(cur.lines[row.variationAccountItemId]||{}),claim:String(row.claimToDate??'')};return {...c,[g.id]:{...cur,lines:next}};});
   setCombineTarget(null);
   setSummary({kind:'info',text:`Application revised. The separate claim is kept as history and saved assessments are retained. Enter ${g.reference}'s claimed to date on each cost code, then Save.`});
   if(onApplicationRevised)await onApplicationRevised();else await load();
  }catch(e){setCombineError(e.message||'The application could not be revised. Nothing has changed.');}
  finally{setCombineBusy(false);}
 }
 // Excel-style movement: Enter / Down to the next row in the same column, Shift+Enter / Up back.
 const onGridKeyDown=e=>{const col=e.target?.dataset?.gridCol;if(!col)return;let step=0;if(e.key==='Enter')step=e.shiftKey?-1:1;else if(e.key==='ArrowDown')step=1;else if(e.key==='ArrowUp')step=-1;else return;
  e.preventDefault();const cells=[...e.currentTarget.querySelectorAll(`input[data-grid-col="${col}"]:not(:disabled)`)];const next=cells[cells.indexOf(e.target)+step];if(next){next.focus();selectAll({target:next});}};
 const onSectionKeyDown=e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&active){e.preventDefault();saveAll();}};
 const toggleButton=(open,label,onClick)=><button type="button" className="po-variation-toggle" aria-expanded={open} aria-label={label} title={label} onClick={onClick}>{open?'▾':'▸'}</button>;

 const groupBlock=({group:g,lines})=>{
  const separate=lines.filter(row=>row.variationGroup.separateClaimLineId),claim=g.currentClaim,gs=groupStates[g.id]||{},formOpen=activeGroup===g.id,open=Boolean(expandedGroups[g.id]);
  // Entries stay visible while a save is in flight or unconfirmed; they are locked until it is resolved.
  const inlineEditable=active&&!formOpen&&!separate.length,locked=Boolean(gs.saving||(gs.pending&&gs.failed)||gs.committed);
  const values=lines.map(row=>groupLine(groupDrafts,g.id,row)),changed=lines.some(row=>lineChanged(groupDrafts,g.id,row));
  const claimTotal=values.every(v=>String(v.claim).trim()==='')?null:round2(values.reduce((t,v)=>t+(Number(v.claim)||0),0));
  const cumulativeOf=(row,v)=>String(v.assessment).trim()===''?Number(row.previousCertified||0):Number(v.assessment)||0;
  const assessedTotal=round2(lines.reduce((t,row,i)=>t+cumulativeOf(row,values[i]),0)),previousTotal=sum(lines.map(row=>row.previousCertified));
  const movementTotal=changed?round2(assessedTotal-previousTotal):sum(lines.map(row=>row.assessment?.currentAssessment));
  const formal=sum(lines.map(row=>row.authority?.effectiveVoAuthority));
  const openForm=basis=>{if(gs.committed)return;if(changed){setGroupStates(s=>({...s,[g.id]:{status:`Save or discard the entries for ${g.reference} before opening its allocation form.`,invalid:true}}));return;}setOpenRequest({groupId:g.id,...(basis?{basis}:{}),nonce:`${g.id}:${Date.now()}:${Math.random()}`});};
  return <Fragment key={'group:'+g.id}><tr className={'po-variation-group-row'+(changed?' po-variation-row--dirty':'')} data-variation-group={g.reference}>
   <td><div className="po-variation-name">{toggleButton(open,`${g.reference} details and history`,()=>setExpandedGroups(v=>({...v,[g.id]:!v[g.id]})))}<div>
    <strong>{g.reference}</strong> <span className="po-variation-ref">{g.contractorReference?`Contractor ref ${g.contractorReference}`:'Contractor ref not recorded'}</span><span className="po-variation-description">{g.description}</span>
    <small>One contractor variation across {lines.length} cost code{lines.length===1?'':'s'}</small>
    {active&&canCreate?<label className="po-variation-alloc"><span>Allocation</span><select aria-label={`${g.reference} allocation method`} value={formOpen?'form':'contractor_breakdown'} disabled={formOpen||Boolean(separate.length)||Boolean(gs.committed)} onChange={e=>openForm(e.target.value)}><option value="contractor_breakdown">Contractor breakdown</option><option value="qs_allocation">QS allocation…</option><option value="pro_rata">Pro-rata proposal…</option>{formOpen?<option value="form">Allocation form open below</option>:null}</select></label>:null}
    {gs.status&&gs.status!=='Saved'?<small role={gs.failed||gs.invalid?'alert':'status'} className={gs.failed||gs.invalid?'po-variation-row-status po-variation-row-status--failed':'po-variation-row-status'}>{gs.status}</small>:null}
   </div></div></td>
   <td className="po-money">{gbp(formal)}</td>
   <td className="po-money">{claimTotal!=null?gbp(claimTotal):claim?gbp(claim.contractorClaim):'No claim recorded'}<small className="po-variation-claim-note">{changed&&claimTotal!=null?'Sum of cost-code lines · unsaved':claim?`Claim ${claim.sequence}${claim.onThisCertificate?' · this application':' · earlier application'}`:'Enter the claim on each cost code'}</small></td>
   <td className="po-money">{gbp(assessedTotal)}</td>
   <td className="po-money">{gbp(previousTotal)}</td>
   <td className={moneyClass(movementTotal)}>{gbp(movementTotal)}{changed?<small>Provisional</small>:null}</td>
   <td className="po-money">{formal?gbp(round2(formal-assessedTotal)):'—'}</td></tr>
   {lines.map((row,i)=>{const key=row.variationAccountItemId,vg=row.variationGroup,v=values[i],init=lineInit(row),label=`${row.reference} · ${vg.costCode}`;
    const claimDirty=v.claim!==init.claim,assessmentDirty=v.assessment!==init.assessment,previous=Number(row.previousCertified||0);
    const cumulative=String(v.assessment).trim()===''?null:Number(v.assessment),valid=cumulative!=null&&Number.isFinite(cumulative);
    const formalLine=Number(row.authority?.effectiveVoAuthority||0),balance=formalLine?round2(formalLine-(valid?cumulative:row.assessment?Number(row.assessmentToDate):previous)):null;
    const reasonNeeded=assessmentDirty&&valid&&assessmentNeedsReason({cumulative,previous,claim:String(v.claim).trim()===''?null:Number(v.claim),saved:savedAssessment(row),decision:deriveDecision(cumulative,previous)});
    return <Fragment key={key}><tr className={'po-variation-group-line'+(claimDirty||assessmentDirty?' po-variation-row--dirty':'')} data-variation-id={key}>
     <td><span className="po-variation-group-line__label">{label}</span><span className="po-variation-description">{row.description}</span><span className="po-variation-row-meta">{authorityLabel(row)}{row.conflict?<span role="alert">{row.conflict}</span>:null}</span></td>
     <td className="po-money">{gbp(formalLine)}</td>
     <td className="po-money">{inlineEditable&&canCreate?<input className={claimDirty?'po-cell--dirty':undefined} aria-label={`${label} claimed to date`} type="number" step="0.01" inputMode="decimal" data-grid-col="claim" value={v.claim} disabled={locked} onFocus={selectAll} onChange={e=>editGroup(g.id,row,'claim',e.target.value)}/>:vg.allocatedClaim!=null?gbp(vg.allocatedClaim):'—'}
      <small className="po-variation-claim-note">{vg.separateClaimLineId?`Separate claim ${gbp(row.claimToDate)} on this application`:claimDirty?'Unsaved':vg.allocatedClaim!=null?`Allocated from ${g.reference} claim ${claim?.sequence??''}`.trim():'Not allocated'}</small></td>
     <td className="po-money">{inlineEditable&&canAssess&&!row.conflict?<input className={assessmentDirty?'po-cell--dirty':undefined} aria-label={`${label} assessed to date`} type="number" step="0.01" inputMode="decimal" data-grid-col="assessment" value={v.assessment} disabled={locked} onFocus={selectAll} onChange={e=>editGroup(g.id,row,'assessment',e.target.value)}/>:row.assessment?gbp(row.assessmentToDate):'Unassessed'}
      <small>{assessmentDirty?'Unsaved':row.assessment?.decision==='rejected'?'Rejected at zero':row.assessment?.decision==='no_current_draw'?'No current draw':row.assessment?.currentAssessment<0?'Credit / signed correction':''}</small></td>
     <td className="po-money">{gbp(row.previousCertified)}</td>
     <td className={moneyClass(assessmentDirty&&valid?cumulative-previous:row.assessment?.currentAssessment)}>{assessmentDirty?<>{valid?gbp(round2(cumulative-previous)):'—'}<small>Provisional</small></>:gbp(row.assessment?.currentAssessment??null)}</td>
     <td className={balance<0?'po-money po-variation-over':'po-money'}>{balance==null?'—':gbp(balance)}{balance<0?<small>Above formal VO · approval route applies</small>:null}</td></tr>
     {(reasonNeeded||v.reason)&&inlineEditable?<tr className="po-variation-reason-row"><td colSpan="7"><label>Reason for {label} assessment<input aria-label={`${label} assessment reason`} value={v.reason||''} placeholder="Required: the assessment differs from the claim, or reduces or rejects certification" disabled={locked} onChange={e=>editGroup(g.id,row,'reason',e.target.value)}/></label></td></tr>:null}
    </Fragment>;})}
   {separate.length?<tr className="po-variation-group-note"><td colSpan="7"><div className="po-variation-combine"><p role="note">{separate.map(row=>`${row.reference} (${row.contractorReference||'no reference'}, ${gbp(row.claimToDate)})`).join(', ')} {separate.length===1?'is':'are'} recorded on this application as a separate claim. {g.reference} is one contractor variation across {lines.length} cost codes, so its claim is recorded once.</p>
    {active&&canCreate&&canReviseApplication?<button type="button" className="po-btn-primary" onClick={()=>{setCombineError('');setCombineTarget({group:g,lines});}}>Combine into {g.reference}</button>:<p>Record a revised application in Stage 1 to supersede the separate claim, then record {g.reference}'s claim here.</p>}</div></td></tr>:null}
   {open?<tr className="po-variation-expanded-evidence"><td colSpan="7"><div className="po-variation-row-evidence"><h4>{g.reference} · claim, evidence and history</h4>
    <p>Contractor reference: {g.contractorReference||'Not recorded'}. {claim?`Current contractor claim: claim ${claim.sequence}, ${gbp(claim.contractorClaim)} (${claim.onThisCertificate?'this application':'an earlier application'}).`:'No contractor claim recorded yet.'}</p>
    <ul>{lines.map(row=><li key={row.variationAccountItemId}>{row.reference} · {row.variationGroup.costCode}: formal VO {gbp(row.authority?.effectiveVoAuthority||0)}; assessment basis: {row.assessment?.basis||'not assessed'}. {row.assessment&&active&&canAssess&&!row.conflict?<button type="button" className="po-cert-workspace__link" onClick={()=>withdraw(row.variationAccountItemId,row)}>Withdraw draft assessment</button>:null}</li>)}</ul>
    {active&&canCreate&&!separate.length?<button type="button" className="po-cert-workspace__link" disabled={formOpen} onClick={()=>openForm(null)}>Add a cost code or amend the claim in the full form</button>:null}
   </div></td></tr>:null}
   <tr className="po-variation-group-entry" hidden={!formOpen}><td colSpan="7"><div ref={hostRef(g.id)}/></td></tr>
  </Fragment>;};

 const singleRow=row=>{const key=row.localKey||row.variationAccountItemId,d=drafts[key]||blank(row),state=states[key]||{},a=row.authority||{};
  const current=d.assessment===''||row.previousCertified==null?null:Math.round((Number(d.assessment)-Number(row.previousCertified||0))*100)/100;
  const canEdit=active&&!row.conflict;const claimEditable=!row.claimLineId||d.claimEditing;const changedPosition=canReconcile&&row.contractorPosition!=null&&d.claim!==''&&(Number(row.contractorPosition)>=0?Number(d.claim)>Number(row.contractorPosition):Number(d.claim)<Number(row.contractorPosition));
  const isNew=row.localKey&&!row.variationAccountItemId,cumulative=d.assessment===''?null:Number(d.assessment),formalLine=Number(a.effectiveVoAuthority||0);
  const balance=formalLine?round2(formalLine-(cumulative!=null&&Number.isFinite(cumulative)?cumulative:row.assessment?Number(row.assessmentToDate):Number(row.previousCertified||0))):null;
  const reasonNeeded=canEdit&&canAssess&&d.assessmentDirty&&singleNeedsReason(row,d);
  const expanded=Boolean(expandedEvidence[key]||d.claimEditing);
  const claimDirty=d.dirty&&d.claim!==blank(row).claim,assessmentDirty=d.dirty&&d.assessmentDirty;
  const statusText=state.invalid?state.status:d.dirty&&!state.failed&&state.status!=='Saving'?'Unsaved changes':state.status||'';
  return <Fragment key={key}><tr data-variation-id={key} className={d.dirty?'po-variation-row--dirty':undefined}><td><div className="po-variation-name">{toggleButton(expanded,`${row.reference} details and history`,()=>setExpandedEvidence(v=>({...v,[key]:!v[key]})))}<div><strong>{row.reference}</strong>{isNew?<textarea rows="2" aria-label={`${row.reference} description`} value={d.description||''} onChange={e=>edit(key,row,'description',e.target.value)}/>:<span className="po-variation-description">{row.description}</span>}
    <span className="po-variation-row-meta">{authorityLabel(row)}{row.conflict?<span role="alert">{row.conflict}</span>:null}</span>
    <small role="status" className={state.failed||state.invalid?'po-variation-row-status po-variation-row-status--failed':'po-variation-row-status'}>{statusText}</small>
    {state.pending&&d!==state.pendingDraft?<small>Later edits retained. Recover the original save before saving these changes.</small>:null}
    {state.pending&&state.failed&&!state.committed&&canEdit?<button type="button" className="po-cert-workspace__link" disabled={saving} onClick={()=>saveRow(key,row)}>Retry same save</button>:null}
    {state.failed?<button type="button" className="po-cert-workspace__link" onClick={()=>refreshRow(key,row,d,state)}>Refresh evidence</button>:null}
    {isNew?<button type="button" className="po-cert-workspace__link" disabled={state.status==='Saving'||Boolean(state.pending)||Boolean(state.committed)} onClick={()=>{setNewRows(rows=>rows.filter(r=>r.localKey!==key));setDrafts(current=>{const next={...current};delete next[key];return next;});setStates(current=>{const next={...current};delete next[key];return next;});}}>Discard new row</button>:null}
   </div></div></td>
   <td className="po-money">{gbp(a.effectiveVoAuthority||0)}</td>
   <td>{canEdit&&canCreate&&claimEditable?<input className={claimDirty?'po-cell--dirty':undefined} aria-label={`${row.reference} claim to date`} type="number" step="0.01" inputMode="decimal" data-grid-col="claim" value={d.claim} onFocus={selectAll} onChange={e=>edit(key,row,'claim',e.target.value)}/>:gbp(row.claimToDate)}<small className="po-variation-claim-note" title={row.claimLineId?'Recorded claim for the active application':'Previous claim carried forward; not yet recorded this application'}>{row.claimLineId?'Recorded current application claim':row.claimToDate!=null?'Carried forward; not recorded':'Enter current application claim'}</small>{canEdit&&canCreate&&row.claimLineId&&!d.claimEditing?<button type="button" className="po-cert-workspace__link" onClick={e=>{const cell=e.currentTarget.closest('td');setDrafts(v=>({...v,[key]:{...(v[key]||blank(row)),claimEditing:true}}));requestAnimationFrame(()=>cell.querySelector('input')?.focus());}}>Amend claim</button>:null}</td>
   <td>{canEdit&&canAssess?<input className={assessmentDirty?'po-cell--dirty':undefined} aria-label={`${row.reference} QS assessment to date`} type="number" step="0.01" inputMode="decimal" data-grid-col="assessment" value={d.assessment} onFocus={selectAll} onChange={e=>edit(key,row,'assessment',e.target.value)}/>:row.assessment?gbp(row.assessmentToDate):'Unassessed'}<small>{row.assessment?.decision==='rejected'?'Rejected at zero':row.assessment?.decision==='no_current_draw'?'No current draw':row.assessment?.currentAssessment<0?'Credit / signed correction':!row.assessment?(row.withdrawnDraft?'Withdrawn draft':'Unassessed'):''}</small></td>
   <td className="po-money">{gbp(row.previousCertified)}</td><td className={moneyClass(d.dirty?current:row.assessment?.currentAssessment)}>{d.dirty?<><span>{gbp(current)}</span><small>{current<0?'Provisional credit':'Provisional'}</small></>:gbp(row.assessment?.currentAssessment??null)}</td>
   <td className={balance<0?'po-money po-variation-over':'po-money'}>{balance==null?'—':gbp(balance)}{balance<0?<small>Above formal VO · approval route applies</small>:null}</td></tr>
   {reasonNeeded?<tr className="po-variation-reason-row"><td colSpan="7"><label>Reason for {row.reference} assessment<input aria-label={`${row.reference} reason for assessment`} value={d.basis} placeholder="Required: the assessment differs from the claim, or reduces or rejects certification" onChange={e=>edit(key,row,'basis',e.target.value)}/></label></td></tr>:null}
   {expanded?<tr className="po-variation-expanded-evidence"><td colSpan="7"><div className="po-variation-row-evidence"><h4>{row.reference} · Claim and assessment evidence</h4>{d.claimEditing?<label>Claim amendment reason (required)<textarea rows="3" aria-label={row.reference+' claim amendment reason'} value={d.claimAmendmentReason} onChange={e=>edit(key,row,'claimAmendmentReason',e.target.value)}/></label>:null}{changedPosition?<p>Save reconciles the stated position to {gbp(d.claim)}; quotation history is retained. This is not agreement of final entitlement.</p>:null}<p>Contractor reference: {row.contractorReference||'Not recorded'}; permanent identity: {row.reference}.</p>{isNew?<label>Contractor reference (optional)<input aria-label={row.reference+' contractor reference'} value={d.contractorReference} onChange={e=>edit(key,row,'contractorReference',e.target.value)}/></label>:null}{row.claimHistory?.length?<details><summary>Application claim history</summary>{row.claimHistory.map((entry,i)=><p key={i}>{entry.at} {entry.actor||'Actor not captured'}: {gbp(entry.before)} to {gbp(entry.after)} {entry.reason}</p>)}</details>:null}<p>Recorded contractor position {gbp(row.contractorPosition)}. QS forecast {row.forecastStatus==='pending'||row.qsForecast==null?'Pending':gbp(row.qsForecast)}.</p>
    {canEdit?<><label>Assessment reason<textarea rows="3" aria-label={`${row.reference} assessment reason`} value={d.basis} onChange={e=>edit(key,row,'basis',e.target.value)}/></label><label>Decision<select aria-label={`${row.reference} decision`} value={d.decision||''} onChange={e=>{edit(key,row,'decision',e.target.value);if(e.target.value)edit(key,row,'assessment',e.target.value==='rejected'?'0':String(row.previousCertified||0));}}><option value="">Assess cumulative amount</option><option value="rejected">Reject at zero</option><option value="no_current_draw">No current draw</option></select></label></>:<p>{row.assessment?.basis||'Unassessed'}</p>}
    {isNew?<label>Existing formal authority (optional)<select aria-label="New variation formal authority" value={d.sourceCandidateId||''} onChange={e=>edit(key,row,'sourceCandidateId',e.target.value)}><option value="">Unapproved / independent variation</option>{data.sources.filter(s=>!s.reviewRequired).map(s=><option key={s.id} value={s.id}>{s.reference} — {s.description}</option>)}</select></label>:null}
    {row.assessment&&canEdit&&canAssess?<button type="button" onClick={()=>withdraw(key,row)}>Withdraw draft assessment</button>:null}
    {d.claimEditing?<button type="button" disabled={Boolean(state.pending)||state.status==='Saving'} onClick={()=>setDrafts(v=>({...v,[key]:{...(v[key]||d),claim:blank(row).claim,claimEditing:false,claimAmendmentReason:'',dirty:Boolean(d.assessmentDirty||d.basis!==(row.assessment?.basis||''))}}))}>Cancel claim amendment</button>:null}</div></td></tr>:null}</Fragment>;
 };

 const savedCurrent=data.rows.reduce((s,r)=>s+Number(r.assessment?.currentAssessment||0),0)+newRows.filter(r=>r.variationAccountItemId).reduce((s,r)=>s+Number(r.assessment?.currentAssessment||0),0);
 const unverifiedTotals=unverifiedCount>0;
 useEffect(()=>{if(loadedScope===scope)onSavedPosition?.({savedVariationGross:unverifiedTotals?null:savedCurrent,unapprovedAmount:rows.reduce((sum,row)=>sum+Number(row.assessmentAuthority?.unapprovedAmount||0),0)});},[loadedScope,scope,savedCurrent,unverifiedTotals,onSavedPosition,data]);
 const attention=Object.values(states).some(s=>s.failed||s.invalid)||Object.values(groupStates).some(s=>s.failed||s.invalid);
 const statusText=saving?'Saving…':verifying?'Refreshing evidence…':summary?summary.text:unverifiedCount?`${unverifiedCount} saved variation${unverifiedCount===1?'':'s'} awaiting verification. Refresh evidence to confirm; submission is held until then.`:loadedScope!==scope?'Loading current evidence…':changeCount?`${changeCount} variation${changeCount===1?'':'s'} with unsaved entries. Unsaved entries are not certified.`:attention?'Some variations need attention; see the highlighted rows.':'All variation entries are saved.';
 const knownPrevious=rows.every(r=>r.previousCertified!=null&&!r.conflict)?rows.reduce((s,r)=>s+Number(r.previousCertified),0):null;
 return <section className="po-module-card po-cumulative-variations" aria-label="Cumulative variation assessment" onKeyDown={onSectionKeyDown}>
  <div className="po-variation-register-heading"><div><h3>Variations</h3><p>Enter claimed and assessed to date. This certificate is calculated from previous certification.</p></div>{active&&canCreate?<button className="po-list-btn-secondary" type="button" onClick={()=>setNewRows(rows=>[...rows,{localKey:crypto.randomUUID(),description:'',reference:rows.length?'New variation '+(rows.length+1):'New variation',previousCertified:0,claimToDate:null}])}>Add variation</button>:null}</div>
  {!data.application?<p role="status">Record the single overall application in Stage 1 before entering variation claims.</p>:null}
  {error?<p role="alert">{error}</p>:null}
  <div className="po-variation-table-scroll" onKeyDown={onGridKeyDown}><table className="po-variation-register"><thead><tr><th>Variation</th><th>Formal VO</th><th>Claimed to date</th><th>Assessed to date (QS)</th><th>Previously certified</th><th>This certificate</th><th>VO balance</th></tr></thead><tbody>
   {entries.map(entry=>entry.group?groupBlock(entry):singleRow(entry.row))}
  </tbody><tfoot><tr><td colSpan="4">Saved current assessment <small>Unassessed rows remain unassessed; unsaved entries excluded.</small></td><td className="po-money">{gbp(knownPrevious)}</td><td className="po-money">{unverifiedTotals?'Awaiting verification':gbp(savedCurrent)}</td><td>Following approval {unverifiedTotals?'awaiting verification':gbp(knownPrevious==null?null:knownPrevious+savedCurrent)}</td></tr></tfoot></table></div>
  <div className={'po-variation-savebar'+(changeCount||unverifiedCount?' po-variation-savebar--dirty':'')+(summary&&['partial','error'].includes(summary.kind)?' po-variation-savebar--failed':'')}>
   <p role="status" className="po-variation-savebar__status">{statusText}</p>
   <p className="po-variation-saved-summary">Saved variation assessment this certificate: <strong>{unverifiedTotals?'awaiting verification':gbp(savedCurrent)}</strong></p>
   {active&&(canAssess||canCreate)?<div className="po-variation-savebar__actions">
    {changeCount&&!saving?(confirmDiscard?<><span>Discard all unsaved variation entries?</span><button type="button" className="po-list-btn-secondary" onClick={discardAll}>Discard entries</button><button type="button" className="po-list-btn-secondary" onClick={()=>setConfirmDiscard(false)}>Keep</button></>:<button type="button" className="po-list-btn-secondary" onClick={()=>setConfirmDiscard(true)}>Discard changes</button>):null}
    {unverifiedGroupIds.length?<button type="button" className="po-list-btn-secondary" onClick={verifyCommitted} disabled={verifying||saving}>{verifying?'Refreshing evidence…':'Refresh evidence to verify'}</button>:null}
    <button type="button" className="po-btn-primary" onClick={saveAll} disabled={saving||verifying||!changeCount||loadedScope!==scope}>{saving?'Saving…':'Save variations'}</button>
   </div>:null}
  </div>
  {data.unmatchedClaims?.length?<p role="alert" className="po-variation-attention">{data.unmatchedClaims.length} application claim(s) await reconciliation: resolve a claim on one cost code under claim recovery, or group it across cost codes as one multi-code variation; do not create duplicates. <button type="button" className="po-cert-workspace__link" onClick={()=>setAppLinesOpen(true)}>Review application lines</button></p>:null}
  {/* PO-001 Slice 7B: record the contractor's application variation lines in the Draft certificate; they are then resolved (one code) or grouped (several codes). Collapsed by default. */}
  {active&&canCreate?<details className="po-variation-more" open={appLinesOpen} onToggle={e=>setAppLinesOpen(e.currentTarget.open)}><summary>Contractor's application lines</summary><ApplicationVariationLineEntry packageId={packageId} certificate={certificate} application={data.application} resolutionKey={JSON.stringify([data.unmatchedClaims||[],data.groupedClaims||[]])} onRecorded={async()=>{await load();await onChanged?.();}}/></details>:null}
  <details className="po-variation-more"><summary>New multi-code variation and claim recovery</summary>
   {/* PO-001 Slice 7A: a new multi-code variation is created here; existing groups are entered in the table above, and their alternative allocation form is hosted in the group's entry row. Legacy packages render nothing. */}
   {editable&&certificate?.status==='draft'?<PackageVariationGroups packageId={packageId} canCreate={canCreate} certificate={certificate} applicationLines={data.unmatchedClaims||[]} groupedApplicationLines={data.groupedClaims||[]} groupsInTable formHosts={hosts} openRequest={openRequest} certificateRows={data.rows} onActiveGroupChange={setActiveGroup} onChanged={async saved=>{if(saved?.groupReference)setSummary({kind:'ok',text:`${saved.groupReference} saved: claim and assessments recorded once for all its cost codes.`});await load();try{await refreshCertificatesForPackage(packageId);}catch{/* refreshed on the next certificate load */}await onChanged?.();}}/>:null}
   <details onToggle={e=>setShowRecovery(e.currentTarget.open)}><summary>Existing claim recovery and source evidence</summary>{showRecovery?<LegacyVariationEvidence recoveryOnly packageId={packageId} certificate={certificate} editable={editable} onChanged={async()=>{await load();await onChanged?.();}} applicationRefreshKey={applicationRefreshKey}/>:null}</details>
  </details>
  {combineTarget?createPortal(<div className="po-cert-delete-backdrop" role="presentation"><div className="po-cert-delete modal" role="dialog" aria-modal="true" aria-labelledby="po-variation-combine-title">
   <h3 id="po-variation-combine-title">Combine into {combineTarget.group.reference}?</h3>
   <p>{combineTarget.lines.filter(row=>row.variationGroup.separateClaimLineId).map(row=>`${row.contractorReference||row.reference} (${gbp(row.claimToDate)} against ${row.reference} · ${row.variationGroup.costCode})`).join(', ')} is recorded on this application as a separate claim. {combineTarget.group.reference} is one contractor variation across {combineTarget.lines.length} cost codes, so its claim is recorded once.</p>
   <p>Combining records a revised contractor application through the governed revision process. The current application is superseded and kept as history, including the separate claim line. Saved assessments on this certificate are retained.</p>
   <p>Afterwards, enter {combineTarget.group.reference}'s claimed to date on each cost code and save.</p>
   {combineError?<p className="po-list-feedback po-list-feedback--error" role="alert">{combineError}</p>:null}
   <div className="po-cert-delete__actions modal-actions"><button type="button" className="po-list-btn-secondary" disabled={combineBusy} onClick={()=>setCombineTarget(null)}>Cancel</button><button type="button" className="po-btn-primary" disabled={combineBusy} onClick={combineGroup} autoFocus>{combineBusy?'Revising application…':'Revise application and combine'}</button></div>
  </div></div>,document.body):null}
 </section>;
}
