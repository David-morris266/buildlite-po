// Read-only presentation of existing expenditure and authority. Not certification
// authority, a valuation engine, or a stored commercial ledger.
const {toPence:p,fromPence:m}=require('./variationAccountAuthorityRepository');
const known=v=>v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v));
function buildScopePosition({contract,certificates=[],assessments=[],allocations=[],substitutions=[],supportUsages=[],forecast=null,forecastPending=true,sourceConflicts=[],forecastIssues=[]}={}){
 const issues=[...sourceConflicts],entries=new Map();let approved=0,formal=0;
 const add=(id,certificateId,value,supported)=>{
  if(!known(value)||!known(supported)){issues.push('Historical scope attribution is incomplete.');return;}
  const entry={certificateId,value:p(value),formal:p(supported)},prior=entries.get(id);
  if(prior&&(prior.certificateId!==certificateId||prior.value!==entry.value||prior.formal!==entry.formal))issues.push('Historical expenditure has conflicting frozen attribution.');
  else entries.set(id,entry);
 };
 for(const c of certificates.filter(c=>c.status==='locked')){
  if(!known(c.gross_value)){issues.push('Locked gross certification is unavailable.');continue;}approved+=p(c.gross_value);
  const payload=c.payload||{},evidence=payload.sourceAuthoritySnapshot?.evidence;
  add('matrix:'+c.id,c.id,c.matrix_gross,c.matrix_gross);
  const lines=payload.commercialLines;
  if(Array.isArray(lines))for(const l of lines){if(l.lineType&&l.lineType!=='valueInclusion')continue;
   if(!l.id||!(l.variationOrderLineId||l.commercialEventId)){issues.push('A historical commercial line has no governed source identity.');continue;}
   const authorized=[...(evidence?.approvedCeLines||[]),...(evidence?.issuedVoLines||[])].some(x=>x.lineId===l.id);
   if(!authorized){issues.push('A historical commercial line has unresolved frozen formal authority.');add('line:'+c.id+':'+l.id,c.id,l.amountThisCertificate,0);continue;}
   add('line:'+c.id+':'+l.id,c.id,l.amountThisCertificate,l.amountThisCertificate);
  }
  const saved=assessments.filter(a=>a.certificate_id===c.id&&a.status==='locked');
  const frozen=evidence?.variationAssessments||[];
  for(const a of saved){const f=frozen.find(x=>x.id===a.id);if(f&&(!known(f.signedAmount)||p(f.signedAmount)!==p(a.signed_current_assessment)))issues.push('Frozen and typed assessment amounts disagree.');}
  const va=new Map(frozen.filter(a=>a.id).map(a=>[a.id,{id:a.id,certificate_id:c.id,signed_current_assessment:a.signedAmount,source_authority_snapshot:a}]));
  for(const a of saved)va.set(a.id,a);
  for(const a of va.values()){
   const snapshot=a.source_authority_snapshot||{},classification=snapshot.authorityClassification;
   const value=a.signed_current_assessment;
   if(!classification||!Array.isArray(classification.supportingSources)){if(p(value)!==0)issues.push('Historical variation authority attribution was not frozen.');add('assessment:'+a.id,c.id,value,0);continue;}
   if(classification.creditConflict)issues.push(classification.creditConflict);
   if(classification.supportingSources.some(x=>!known(x.appliedAmount)))issues.push('Frozen formal support amount is unavailable.');
   const supported=classification.supportingSources.reduce((s,x)=>s+p(x.appliedAmount),0);
   const usages=supportUsages.filter(u=>u.assessment_id===a.id);
   if(usages.some(u=>!known(u.signed_applied_amount)))issues.push('Historical support usage amount is unavailable.');
   const late=usages.reduce((s,u)=>s+p(u.signed_applied_amount),0);
   let replaced=0;
   for(const sub of substitutions){const original=allocations.find(x=>x.id===sub.predecessor_allocation_id),successor=allocations.find(x=>x.id===sub.successor_allocation_id);
    if(original?.source_type!=='payment_authority'||original.payment_authority_assessment_id!==a.id)continue;
    if(!successor||successor.represented!==true||!known(sub.signed_substituted_amount)){issues.push('Substituted authority requires governed reconciliation.');continue;}
    replaced+=p(sub.signed_substituted_amount);
   }
   const attributed=supported+late+replaced;
   if(attributed&&(Math.sign(attributed)!==Math.sign(p(value))||Math.abs(attributed)>Math.abs(p(value))))issues.push('Formal support exceeds its attributable expenditure.');
   if(classification.correctionOfPriorCertification&&!classification.creditRetirementEvaluationVersion&&!classification.supportingSources.some(x=>x.creditOfPriorConsumption))issues.push('Historical credit needs original expenditure attribution.');
   add('assessment:'+a.id,c.id,value,m(attributed));
  }
  for(const item of evidence?.paymentDiscoveredItems||[]){if(!item.id){issues.push('Legacy expenditure identity is missing.');continue;}add('legacy:'+item.id,c.id,item.signedAmount,0);}
  const reconciled=[...entries.values()].filter(e=>e.certificateId===c.id).reduce((s,e)=>s+e.value,0);
  if(reconciled!==p(c.gross_value))issues.push('Frozen scope detail does not reconcile to authoritative certificate gross.');
 }
 for(const entry of entries.values())formal+=entry.formal;
 const available=issues.length===0&&known(contract?.currentContract),forecastKnown=!forecastPending&&known(forecast);
 return {calculationVersion:'package_scope_presentation_v1',basis:'approved_certification',ready:available,
  originalContract:contract?.originalOrder??null,approvedCeCommitment:contract?.approvedUninstructedValue??null,formalVoCommitment:contract?.issuedVariationOrderValue??null,currentFormalContract:contract?.currentContract??null,
  certificateCount:certificates.length,approvedCertificateCount:certificates.filter(c=>c.status==='locked').length,
  approvedCertification:m(approved),formalScopeCertification:available?m(formal):null,additionalVariationCertification:available?m(approved-formal):null,
  remainingFormalContract:available?m(p(contract.currentContract)-formal):null,formalProgressPct:available&&p(contract.currentContract)>0?Math.round(formal/p(contract.currentContract)*100):null,
  overCertified:available?formal>p(contract.currentContract):false,packageForecastLiability:forecastKnown?Number(forecast):null,remainingForecastLiability:forecastKnown?m(p(forecast)-approved):null,
  forecastBasis:'Current contract plus governed package change exposure, before CVR period absorption, ledger overlap and QS period adjustments.',
  issues:[...new Set(issues)],forecastIssues:[...new Set(forecastIssues)]};
}

async function loadScopePositionsInternal(db,clientId,documents,contracts,{preloadedEvents}={}){
 if(!documents.length)return new Map();const ids=documents.map(d=>d.id);
 const [cs,as,al,ss,us]=await Promise.all([
  db.query("SELECT * FROM package_payment_certificates WHERE client_id=$1 AND package_id=ANY($2::uuid[]) ORDER BY certificate_number,id",[clientId,ids]),
  db.query("SELECT * FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=ANY($2::uuid[]) AND status='locked'",[clientId,ids]),
  db.query(`SELECT a.*,l.assessment_id payment_authority_assessment_id,CASE WHEN a.source_type='commercial_event' THEN ce.status='approved' WHEN a.source_type<>'variation_order_line' THEN FALSE ELSE vo.status='issued' AND vo.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM variation_orders n WHERE n.client_id=vo.client_id AND n.status='issued' AND(n.supersedes_id=vo.id OR n.reverses_id=vo.id)) END represented FROM package_variation_account_authority_allocations a LEFT JOIN commercial_events ce ON ce.client_id=a.client_id AND ce.id=a.commercial_event_id LEFT JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=a.payment_authority_decision_line_id LEFT JOIN variation_order_lines vl ON vl.client_id=a.client_id AND vl.id=a.variation_order_line_id LEFT JOIN variation_orders vo ON vo.client_id=vl.client_id AND vo.id=vl.variation_order_id WHERE a.client_id=$1 AND a.package_id=ANY($2::uuid[])`,[clientId,ids]),
  db.query('SELECT * FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND package_id=ANY($2::uuid[])',[clientId,ids]),
  db.query('SELECT u.*,l.package_id,l.assessment_id FROM payment_authority_support_usages u JOIN payment_authority_decision_lines l ON l.client_id=u.client_id AND l.id=u.decision_line_id WHERE u.client_id=$1 AND l.package_id=ANY($2::uuid[])',[clientId,ids])]);
 const facts=[],events=preloadedEvents?[...preloadedEvents]:[];for(const dev of new Set(documents.map(d=>d.developmentId))){facts.push(...await require('./cvrVariationExposure').loadVariationExposureFacts(db,clientId,dev));if(!preloadedEvents)events.push(...await require('./commercialEventRepository').listCommercialEvents(clientId,{developmentId:dev},db));}
 return new Map(documents.map(d=>{const own=facts.filter(f=>f.packageId===d.id),contract=contracts.get(d.id),exposure=require('./cvrChangeExposure').buildChangeExposureByCostCode(events.filter(e=>e.packageUuid===d.id||e.packageId===d.orderKey),own,[]);
  const pending=own.some(f=>f.finalForecastPending||!f.ready)||exposure.blockers.length>0;
  const forecast=contract.currentContract+[...exposure.totals.values()].reduce((s,v)=>s+v,0);
  const select=result=>result.rows.filter(r=>r.package_id===d.id);
  return [d.id,buildScopePosition({contract,certificates:select(cs),assessments:select(as),allocations:select(al),substitutions:select(ss),supportUsages:select(us),forecast,forecastPending:pending,sourceConflicts:own.flatMap(f=>[...(f.historicalCreditExceptions?.map(x=>x.reason)||[]),...(f.exceptions?.includes('incomplete_source_provenance')?[`${f.reference||'Variation'}: historical source attribution requires review.`]:[])]),forecastIssues:own.flatMap(f=>[...(f.finalForecastPending?[`${f.reference||'Variation'}: final QS forecast is pending; this is not a zero liability.`]:[]),...(f.authorityCertificationReview?[f.authorityCertificationReview.reason]:[]),...(!f.ready?[`${f.reference||'Variation'}: review its governed forecast and authority evidence.`]:[])]).concat(exposure.blockers.length?['Package change exposure requires commercial review.']:[])})];}));
}
function unavailableScopePosition(contract){return {
 calculationVersion:'package_scope_presentation_v1',basis:'unavailable',ready:false,
 originalContract:contract?.originalOrder??null,approvedCeCommitment:contract?.approvedUninstructedValue??null,formalVoCommitment:contract?.issuedVariationOrderValue??null,currentFormalContract:contract?.currentContract??null,
 certificateCount:null,approvedCertificateCount:null,approvedCertification:null,formalScopeCertification:null,additionalVariationCertification:null,remainingFormalContract:null,formalProgressPct:null,overCertified:false,packageForecastLiability:null,remainingForecastLiability:null,
 issues:['Attribution evidence could not be loaded. Refresh the package; if unavailable again, ask support to check certificate/variation evidence. Existing commercial approval checks still apply.'],forecastIssues:['Package forecast evidence is unavailable; no zero liability has been assumed.']};}
function isAccessFailure(error){return [401,403,404].includes(error.status)||['28000','28P01','42501','TENANT_SELECTION_REQUIRED'].includes(error.code);}
async function loadScopePositions(db,clientId,documents,contracts,options){
 try{return await loadScopePositionsInternal(db,clientId,documents,contracts,options);}catch(error){
  if(isAccessFailure(error))throw error;
  return new Map(documents.map(d=>[d.id,unavailableScopePosition(contracts.get(d.id))]));
 }
}
module.exports={buildScopePosition,loadScopePositions,unavailableScopePosition,isAccessFailure};
