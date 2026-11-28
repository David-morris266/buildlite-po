const {toPence,fromPence,buildProjection,mapAllocation,mapSubstitution}=require('./variationAccountAuthorityRepository');
const conflict=message=>Object.assign(new Error(message),{status:409});

// Attribution identifies expenditure, not just a reusable source pool. Count a
// prior credit once even when both its frozen attribution and typed retirement
// describe the same correction.
function assertAttributedExpenditureRemaining(entries, originals, allocations, currentAssessmentId){
 for(const entry of entries||[]){
  const original=originals.find(a=>a.id===entry.assessmentId);if(!original)throw conflict('Original credit expenditure is unavailable for this variation.');
  const byCredit=new Map();
  for(const prior of originals.filter(a=>a.id!==currentAssessmentId)){
   const attributed=prior.source_authority_snapshot?.creditAttribution||prior.source_authority_snapshot?.authorityClassification?.creditAttribution||[];
   const amount=attributed.filter(a=>a.assessmentId===entry.assessmentId).reduce((s,a)=>s+Math.abs(toPence(a.amount)),0);
   if(amount)byCredit.set(prior.id,amount);
  }
  const retired=new Map();
  for(const row of allocations.filter(a=>a.allocationKind==='credit_retirement'&&a.assessmentId!==currentAssessmentId)){
   const parent=allocations.find(a=>a.id===row.reversesAllocationId);
   if(parent?.assessmentId===entry.assessmentId)retired.set(row.assessmentId,(retired.get(row.assessmentId)||0)+Math.abs(toPence(row.allocatedAmount)));
  }
  for(const [id,amount] of retired)byCredit.set(id,Math.max(byCredit.get(id)||0,amount));
  const consumed=[...byCredit.values()].reduce((s,v)=>s+v,0);
  if(consumed+Math.abs(toPence(entry.amount))>Math.abs(toPence(original.signed_current_assessment)))throw conflict('The attributed original expenditure has already been credited. Review this variation and its original certification evidence.');
  if(entry.allocationId){
   const source=allocations.find(a=>a.id===entry.allocationId);
   if(source&&source.sourceType!=='payment_authority'){
    const originalSupport=(original.source_authority_snapshot?.authorityClassification?.supportingSources||[]).filter(s=>s.allocationId===entry.allocationId).reduce((sum,s)=>sum+Math.abs(toPence(s.appliedAmount)),0);
    const priorAttributed=originals.filter(a=>a.id!==currentAssessmentId).flatMap(a=>a.source_authority_snapshot?.creditAttribution||a.source_authority_snapshot?.authorityClassification?.creditAttribution||[]).filter(a=>a.assessmentId===entry.assessmentId&&a.allocationId===entry.allocationId).reduce((sum,a)=>sum+Math.abs(toPence(a.amount)),0);
    if(priorAttributed+Math.abs(toPence(entry.amount))>originalSupport)throw conflict('The attributed original formal source has already been credited. Review this variation.');
   }
  }
 }
}

// The owner-approved fallback is PA first, oldest effective grant first. Formal
// commitment is never retired. Explicit frozen expenditure attribution narrows
// the eligible grants; free-text reasons and matching amounts are not identity.
function planRetirements({assessment,classification,allocations,substitutions=[],originalAssessments=[],alreadyRetired=0}){
 const correction=toPence(classification?.correctionOfPriorCertification);
 if(!correction)return [];
 const direction=Math.sign(correction);
 const projection=buildProjection({item:{id:assessment.variation_account_item_id},allocations,substitutions});
 const byId=new Map(projection.allocations.map(a=>[a.id,a]));
 if(projection.allocations.some(a=>a.sourceType==='payment_authority'&&a.allocationKind==='authority'&&toPence(a.effectiveAmount)&&Math.sign(toPence(a.effectiveAmount))!==Math.sign(toPence(a.allocatedAmount))))throw conflict('Effective PA has contradictory signed retirement evidence for this variation.');
 for(const sub of substitutions){
  const prior=byId.get(sub.predecessorAllocationId),successor=byId.get(sub.successorAllocationId);
  if(prior?.sourceType==='payment_authority'&&successor?.representedInCurrentContract===false)
   throw conflict('This variation has substituted PA whose formal authority is no longer effective. Commercial reconciliation is required before credit retirement.');
 }
 const candidates=projection.allocations.filter(a=>a.sourceType==='payment_authority'&&a.allocationKind==='authority'
   &&originalAssessments.some(original=>original.id===a.assessmentId)&&a.assessmentId!==assessment.id&&Math.sign(toPence(a.effectiveAmount))===-direction)
   .sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))||String(a.id).localeCompare(String(b.id)));
 const explicit=assessment.source_authority_snapshot?.creditAttribution||assessment.source_authority_snapshot?.authorityClassification?.creditAttribution;
 let remaining=Math.max(0,Math.abs(correction)-Math.abs(toPence(alreadyRetired)));const planned=[];
 function retire(amount,pool){for(const a of pool){if(!amount||!remaining)break;const prior=planned.filter(p=>p.originalAllocationId===a.id).reduce((s,p)=>s+Math.abs(toPence(p.amount)),0);const take=Math.min(amount,remaining,Math.max(0,Math.abs(toPence(a.effectiveAmount))-prior));if(take){planned.push({originalAllocationId:a.id,originalAssessmentId:a.assessmentId,amount:fromPence(direction*take)});amount-=take;remaining-=take;}}}
 if(explicit!=null){
  if(!Array.isArray(explicit)||!explicit.length)throw conflict('Credit expenditure attribution is incomplete for this variation.');
  assertAttributedExpenditureRemaining(explicit,originalAssessments,projection.allocations.map(a=>({...a,assessmentId:allocations.find(row=>row.id===a.id)?.assessmentId})),assessment.id);
  const seen=new Set();let attributed=0;
  for(const entry of explicit){const original=originalAssessments.find(a=>a.id===entry.assessmentId);const amount=toPence(entry.amount);
   if(seen.has(entry.assessmentId)||!original||Math.sign(amount)!==direction||Math.sign(toPence(original.signed_current_assessment))!==-direction||Math.abs(amount)>Math.abs(toPence(original.signed_current_assessment)))throw conflict('Credit attribution contradicts the original Locked expenditure for this variation.');
   seen.add(entry.assessmentId);attributed+=Math.abs(amount);if(attributed>Math.abs(correction))throw conflict('Credit attribution exceeds this certificate correction.');
   let pool=candidates.filter(a=>a.assessmentId===entry.assessmentId);
   if(entry.allocationId){
    const allocation=byId.get(entry.allocationId),support=original.source_authority_snapshot?.authorityClassification?.supportingSources?.find(s=>s.allocationId===entry.allocationId);
    if(!allocation||(allocation.sourceType==='payment_authority'?allocation.assessmentId!==original.id:!support||Math.abs(toPence(support.appliedAmount))<Math.abs(amount)))throw conflict('Credit source attribution is not supported by the original frozen assessment.');
    pool=pool.filter(a=>a.id===entry.allocationId);
   }
   const target=Math.min(Math.abs(amount),remaining);retire(target,pool);
   // An explicitly formal-backed portion must not retire unrelated exceptional PA.
   remaining=Math.max(0,Math.abs(correction)-Math.abs(toPence(alreadyRetired))-attributed);
  }
 }
 retire(remaining,candidates);
 // Explicit and fallback portions can retire the same original grant. Persist
 // one delta per credit/original pair, matching the database replay constraint.
 const combined=new Map();for(const row of planned){const previous=combined.get(row.originalAllocationId);combined.set(row.originalAllocationId,{...row,amount:fromPence(toPence(previous?.amount)+toPence(row.amount))});}return [...combined.values()];
}

async function captureCreditAttribution(db,clientId,packageId,certificate,itemId,current,previous,body,existing){
 let entries=body.creditAttribution;
 if(entries===undefined&&existing){const prior=(await db.query("SELECT detail FROM package_variation_account_certificate_assessment_audit WHERE client_id=$1 AND assessment_id=$2 AND action IN('created','revised') ORDER BY created_at DESC,id DESC LIMIT 1",[clientId,existing.id])).rows[0];entries=prior?.detail?.creditAttribution;}
 if(entries==null||Array.isArray(entries)&&!entries.length)return null;
 if(!Array.isArray(entries)||!toPence(previous)||Math.sign(toPence(current))===Math.sign(toPence(previous)))throw conflict('Original expenditure attribution is only valid for a correction of earlier certification.');
 const seen=new Set(),result=[];let sum=0;
 for(const entry of entries){const amount=toPence(entry.amount);if(!amount||Math.sign(amount)!==Math.sign(toPence(current))||seen.has(entry.assessmentId))throw conflict('Credit attribution must contain distinct original assessments and same-sign non-zero credit amounts.');seen.add(entry.assessmentId);
  const original=(await db.query(`SELECT a.* FROM package_variation_account_certificate_assessments a JOIN package_payment_certificates c ON c.client_id=a.client_id AND c.id=a.certificate_id WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=$3 AND a.id=$4 AND a.status='locked' AND c.status='locked' AND c.certificate_number<$5`,[clientId,packageId,itemId,entry.assessmentId,certificate.certificate_number])).rows[0];
  if(!original||Math.sign(toPence(original.signed_current_assessment))===Math.sign(amount)||Math.abs(amount)>Math.abs(toPence(original.signed_current_assessment)))throw conflict('Original credit expenditure is not eligible for this tenant, variation and certificate.');
  if(entry.allocationId){const source=(await db.query('SELECT a.*,l.assessment_id FROM package_variation_account_authority_allocations a LEFT JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=a.payment_authority_decision_line_id WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=$3 AND a.id=$4 AND a.allocation_kind=\'authority\'',[clientId,packageId,itemId,entry.allocationId])).rows[0],support=original.source_authority_snapshot?.authorityClassification?.supportingSources?.find(s=>s.allocationId===entry.allocationId);
   if(!source||(source.source_type==='payment_authority'?source.assessment_id!==original.id:!support||Math.abs(toPence(support.appliedAmount))<Math.abs(amount)))throw conflict('The original assessment does not contain that frozen authority source.');
  }
  sum+=Math.abs(amount);result.push({assessmentId:entry.assessmentId,amount:fromPence(amount),...(entry.allocationId?{allocationId:entry.allocationId}:{})});
 }
 if(sum>Math.min(Math.abs(toPence(current)),Math.abs(toPence(previous))))throw conflict('Original expenditure attribution exceeds this certificate correction.');
 return result;
}

// A formal-backed credit releases certified consumption, not the formal grant.
// PA-backed consumption is retired instead and cannot become reusable support.
function planFormalCreditSources({assessment,projection,priorConsumption,priorPa,originals,substitutions,attribution,retirements,alreadyRetired=0,unsupportedPrior=0}){
 const current=toPence(assessment.currentAssessment),previous=toPence(assessment.previousCertified),direction=Math.sign(previous);
 let remaining=Math.max(0,Math.min(Math.abs(current),Math.abs(previous))-Math.abs(toPence(alreadyRetired))-retirements.reduce((s,r)=>s+Math.abs(toPence(r.amount)),0));
 if(!remaining)return [];
 const candidates=projection.allocations.filter(a=>['commercial_event','variation_order_line'].includes(a.sourceType)&&Math.sign(toPence(a.effectiveAmount))===direction).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))||String(a.id).localeCompare(String(b.id)));
 let fallback=Math.max(0,Math.abs(previous)-priorPa-[...priorConsumption.values()].reduce((s,v)=>s+direction*toPence(v),0));
 const consumed=new Map();for(const a of candidates){const known=direction*toPence(priorConsumption.get(a.id)),unattributed=Math.min(fallback,Math.max(0,Math.abs(toPence(a.effectiveAmount))-known));fallback-=unattributed;consumed.set(a.id,Math.max(0,known+unattributed));}
 const result=[];
 function release(amount,ids,strict=false){let needed=Math.min(amount,remaining);const target=needed;for(const a of candidates.filter(a=>!ids||ids.has(a.id))){const used=result.filter(r=>r.allocationId===a.id).reduce((s,r)=>s+Math.abs(toPence(r.appliedAmount)),0),take=Math.min(needed,Math.max(0,consumed.get(a.id)-used));if(take){result.push({allocationId:a.id,sourceType:a.sourceType,sourceReference:a.sourceReference||null,effectiveAmount:a.effectiveAmount,appliedAmount:fromPence(-direction*take),creditOfPriorConsumption:true});needed-=take;remaining-=take;}if(!needed)break;}if(strict&&needed)throw conflict('The attributed original formal expenditure has already been credited or cannot be established. Review this variation.');return target-needed;}
 for(const entry of attribution||[]){
  const original=originals.find(o=>o.id===entry.assessmentId),retired=retirements.filter(r=>r.originalAssessmentId===entry.assessmentId).reduce((s,r)=>s+Math.abs(toPence(r.amount)),0);let amount=Math.max(0,Math.abs(toPence(entry.amount))-retired);if(!amount)continue;
  const supports=original?.source_authority_snapshot?.authorityClassification?.supportingSources||[];let ids=new Set(supports.map(s=>s.allocationId));
  if(entry.allocationId&&candidates.some(a=>a.id===entry.allocationId))ids=new Set([entry.allocationId]);
  else if(entry.allocationId||!candidates.some(a=>ids.has(a.id))){const origins=projection.allocations.filter(a=>entry.allocationId?a.id===entry.allocationId:ids.has(a.id)||a.sourceType==='payment_authority'&&a.assessmentId===entry.assessmentId);const visited=new Set(origins.map(a=>a.id));let changed=true;while(changed){changed=false;for(const s of substitutions)if(visited.has(s.predecessorAllocationId)&&!visited.has(s.successorAllocationId)){visited.add(s.successorAllocationId);changed=true;}}ids=new Set(candidates.filter(a=>visited.has(a.id)).map(a=>a.id));if(ids.size!==1)throw conflict('Original authority was substituted into ambiguous formal sources. Review the attributed credit for this variation.');}
  release(amount,ids,true);
 }
 release(remaining,null);
 // Earlier lock-only certification may still be commercially unsupported. A
 // credit can reduce that expenditure without inventing formal support or PA.
 if(remaining&&remaining<=unsupportedPrior){result.unapprovedCreditAmount=fromPence(-direction*remaining);remaining=0;}
 if(remaining)throw conflict('Prior formal credit consumption cannot be established for this variation. Review the original certification sources.');return result;
}

async function planCreditRetirements(db,clientId,certificate,assessment,classification){
 if(!toPence(classification?.correctionOfPriorCertification))return [];
 if(assessment.previous_certified_at_lock==null)throw conflict('This Locked credit lacks frozen previous-certification evidence. Commercial reconciliation is required for this variation before retirement.');
 const rows=(await db.query(`SELECT a.*,COALESCE(a.credit_assessment_id,l.assessment_id) assessment_id,vo.status vo_status,
   CASE WHEN a.source_type<>'variation_order_line' THEN TRUE ELSE vo.status='issued' AND vo.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM variation_orders next WHERE next.client_id=vo.client_id AND next.status='issued' AND (next.supersedes_id=vo.id OR next.reverses_id=vo.id)) END represented
   FROM package_variation_account_authority_allocations a
   LEFT JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=a.payment_authority_decision_line_id
   LEFT JOIN variation_order_lines vl ON vl.client_id=a.client_id AND vl.id=a.variation_order_line_id
   LEFT JOIN variation_orders vo ON vo.client_id=vl.client_id AND vo.id=vl.variation_order_id
   WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=$3 ORDER BY a.created_at,a.id`,[clientId,certificate.package_id,assessment.variation_account_item_id])).rows;
 const substitutions=(await db.query('SELECT * FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND package_id=$2 AND variation_account_item_id=$3',[clientId,certificate.package_id,assessment.variation_account_item_id])).rows;
 const originals=(await db.query(`SELECT a.* FROM package_variation_account_certificate_assessments a JOIN package_payment_certificates c ON c.client_id=a.client_id AND c.id=a.certificate_id WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=$3 AND a.status='locked' AND c.status='locked' AND c.certificate_number<$4`,[clientId,certificate.package_id,assessment.variation_account_item_id,certificate.certificate_number])).rows;
 const retired=rows.filter(a=>a.allocation_kind==='credit_retirement'&&a.assessment_id===assessment.id).reduce((s,a)=>s+Math.abs(toPence(a.signed_allocated_amount)),0)/100;
 return planRetirements({assessment,classification,allocations:rows.map(r=>({...mapAllocation(r),assessmentId:r.assessment_id,representedInCurrentContract:r.represented!==false})),substitutions:substitutions.map(mapSubstitution),originalAssessments:originals,alreadyRetired:retired});
}

async function persistCreditRetirements(db,clientId,certificate,assessment,retirements,basis,auth){
 for(const retirement of retirements){
  const row=(await db.query(`INSERT INTO package_variation_account_authority_allocations
   (client_id,development_id,package_id,variation_account_item_id,source_type,future_source_id,credit_assessment_id,signed_allocated_amount,allocation_kind,reverses_allocation_id,reason,source_status_snapshot,source_value_snapshot,source_reference_snapshot,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name)
   VALUES($1,$2,$3,$4,'payment_authority',$5::text,$5::uuid,$6,'credit_retirement',$7,$8,'credit_retired',$6,$9,$10,$11,$12,$13) RETURNING id`,[clientId,certificate.development_id,certificate.package_id,assessment.variation_account_item_id,assessment.id,retirement.amount,retirement.originalAllocationId,basis,`Credit retirement · Certificate ${certificate.certificate_number}`,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]).catch(error=>{if((error.code==='P0001'&&/credit retirement|cumulative retirement/i.test(error.message))||error.code==='23505'&&error.constraint==='uq_va_credit_retirement_assessment_origin')throw conflict('Credit retirement evidence changed or was already recorded. Refresh this variation before approval.');throw error;})).rows[0];
  await db.query(`INSERT INTO package_variation_account_authority_audit(client_id,variation_account_item_id,allocation_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,'credit_retired',$4,$5,$6,$7,$8)`,[clientId,assessment.variation_account_item_id,row.id,JSON.stringify({kind:'credit_retirement',...retirement,creditAssessmentId:assessment.id,cashReversal:false}),auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
 }
}

// Lock is the authoritative expenditure event. No credit-certificate cash
// decision is required. Frozen plans were validated under the package fence.
async function retireLockedCertificate(db,clientId,certificate,auth){
 const assessments=(await db.query("SELECT * FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=$2 AND certificate_id=$3 AND status='locked'",[clientId,certificate.package_id,certificate.id])).rows;
 for(const assessment of assessments){
  const classification=assessment.source_authority_snapshot?.authorityClassification;
  if(!classification?.correctionOfPriorCertification)continue;
  if(classification.creditRetirementEvaluationVersion!=='locked_credit_retirement_v1')throw conflict('Credit retirement provenance is unavailable for this variation. Refresh and reassess before lock.');
  await persistCreditRetirements(db,clientId,certificate,assessment,classification.creditRetirements||[],assessment.assessment_basis,auth);
 }
}

function historicalCreditExceptions(assessments=[],allocations=[]){
 const exceptions=[];
 for(const a of assessments){
  const snapshot=a.sourceAuthoritySnapshot||a.source_authority_snapshot||{},classification=snapshot.authorityClassification||{};
  const current=toPence(a.currentAssessment??a.signed_current_assessment),rawPrevious=a.previousCertifiedAtLock??a.previous_certified_at_lock??snapshot.previousCertified??classification.previousCertified;
  const previous=rawPrevious==null?null:toPence(rawPrevious),correction=toPence(classification.correctionOfPriorCertification)|| (previous&&Math.sign(previous)!==Math.sign(current)?Math.sign(current)*Math.min(Math.abs(current),Math.abs(previous)):0);
  if(classification.creditRetirementEvaluationVersion==='locked_credit_retirement_v1')continue;
  if(!correction){
   if(previous==null&&current&&classification.effectivePaymentAuthority!=null&&Math.sign(toPence(classification.effectivePaymentAuthority))===-Math.sign(current))exceptions.push({assessmentId:a.id,certificateId:a.certificateId||a.certificate_id,correction:null,unretiredAmount:null,reason:'Historical Locked assessment lacks previous-certification evidence for a possible PA credit. Governed reconciliation is required for this variation.'});
   continue;
  }
  const retired=allocations.filter(r=>r.allocationKind==='credit_retirement'&&r.creditAssessmentId===a.id).reduce((sum,r)=>sum+Math.abs(toPence(r.allocatedAmount)),0);
  const pa=classification.effectivePaymentAuthority;
  // An old credit with no frozen authority breakdown is unknown, not zero.
  const formalKnown=classification.effectiveCeAuthority!=null&&classification.effectiveVoAuthority!=null;
  const formalMagnitude=Math.abs(toPence(classification.effectiveCeAuthority)+toPence(classification.effectiveVoAuthority));
  const expected=pa==null||(!toPence(pa)&&(!formalKnown||formalMagnitude<Math.abs(previous||0)))?null:Math.sign(toPence(pa))===-Math.sign(correction)?Math.min(Math.abs(toPence(pa)),Math.abs(correction)):0;
  if(expected==null||retired<expected)exceptions.push({assessmentId:a.id,certificateId:a.certificateId||a.certificate_id,correction:fromPence(correction),unretiredAmount:expected==null?null:fromPence(expected-retired),reason:'Historical Locked credit has unresolved Payment Authority retirement evidence. Governed reconciliation is required for this variation.'});
 }
 return exceptions;
}

async function assertNoUnretiredLegacyCredit(db,clientId,certificate,assessment){
 const prior=(await db.query(`SELECT a.*,c.certificate_number FROM package_variation_account_certificate_assessments a JOIN package_payment_certificates c ON c.client_id=a.client_id AND c.id=a.certificate_id WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=$3 AND a.status='locked' AND c.status='locked'`,[clientId,certificate.package_id,assessment.variation_account_item_id])).rows;
 const rows=(await db.query('SELECT * FROM package_variation_account_authority_allocations WHERE client_id=$1 AND package_id=$2 AND variation_account_item_id=$3',[clientId,certificate.package_id,assessment.variation_account_item_id])).rows;
 const issue=historicalCreditExceptions(prior,rows.map(mapAllocation))[0];if(issue)throw conflict(issue.reason);
 if(prior.some(a=>a.certificate_number>certificate.certificate_number&&toPence(a.source_authority_snapshot?.authorityClassification?.creditOfUnapprovedCertification)))throw conflict('Later Locked credits reduced unsupported expenditure on this variation. Governed reconciliation is required before granting authority to the earlier certificate.');
}
module.exports={planRetirements,planFormalCreditSources,planCreditRetirements,persistCreditRetirements,retireLockedCertificate,historicalCreditExceptions,assertNoUnretiredLegacyCredit,captureCreditAttribution};
