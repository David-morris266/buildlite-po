const {pool,query}=require('../db');
const {assertServicePermission}=require('../auth/authorization');
const {PERMISSIONS}=require('../auth/permissions');
const {toPence:p,fromPence:m,buildProjection,mapAllocation,mapSubstitution}=require('./variationAccountAuthorityRepository');
const integrity=require('./variationCertificationIntegrity');
const assessments=require('./variationAccountCertificateAssessmentRepository');
const workflow=require('./certificateVariationWorkflow');
const {hashCanonicalJson}=require('./canonicalJsonIntegrity');
const reasonRule=require('./variationAssessmentReasonRule');
const valuation=require('./variationValuation');
const error=(status,message)=>Object.assign(new Error(message),{status});
// PO-001 Slice 7B (Codex P1): this route also creates application claim lines, under the package lock.
async function refuseDuplicateReference(db,clientId,applicationId,reference){const refused=await require('./applicationVariationRepository').referenceRefusal(db,clientId,applicationId,reference);if(refused)throw Object.assign(error(409,refused.message),{refusalCode:refused.code});}
const actor=a=>[a.userId,a.membershipId,a.providerUserId,a.displayName];
const uuid=value=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value||'');
function permission(auth,key){assertServicePermission(auth,key);if(!auth.userId||!auth.membershipId||!auth.providerUserId)throw error(401,'Authenticated identity is required.');}
function amount(value,label){if(value==null||String(value).trim()===''||!Number.isFinite(Number(value)))throw error(400,`${label} must be a deliberate signed amount.`);return m(p(value));}
const token=value=>hashCanonicalJson(JSON.parse(JSON.stringify(value)));
async function context(db,clientId,packageId,certificateId){
 const cert=(await db.query('SELECT * FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND id=$3',[clientId,packageId,certificateId])).rows[0];
 if(!cert)throw error(404,'Certificate not found.');
 const app=(await db.query("SELECT * FROM subcontract_payment_applications WHERE client_id=$1 AND package_id=$2 AND certificate_id=$3 AND status='recorded'",[clientId,packageId,certificateId])).rows[0]||null;
 const items=(await db.query("SELECT * FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2 AND status='active' ORDER BY created_at,id",[clientId,packageId])).rows;
 const lines=app?(await db.query('SELECT * FROM subcontract_payment_application_variation_lines WHERE client_id=$1 AND package_id=$2 AND application_id=$3 ORDER BY created_at,id',[clientId,packageId,app.id])).rows:[];
 const previous=(await db.query(`SELECT DISTINCT ON(l.variation_account_item_id) l.*,c.certificate_number
  FROM subcontract_payment_application_variation_lines l JOIN subcontract_payment_applications a ON a.client_id=l.client_id AND a.id=l.application_id
  JOIN package_payment_certificates c ON c.client_id=a.client_id AND c.id=a.certificate_id
  WHERE l.client_id=$1 AND l.package_id=$2 AND c.status='locked' AND a.status='recorded' AND c.certificate_number<$3 AND l.variation_account_item_id IS NOT NULL
  ORDER BY l.variation_account_item_id,c.certificate_number DESC,a.revision_number DESC,l.created_at DESC,l.id DESC`,[clientId,packageId,cert.certificate_number])).rows;
 const history=await integrity.loadPositions(db,clientId,packageId);
 const withdrawn=(await db.query("SELECT DISTINCT ON(variation_account_item_id) variation_account_item_id,id,assessment_basis,version FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND package_id=$2 AND certificate_id=$3 AND status='withdrawn' ORDER BY variation_account_item_id,updated_at DESC,id DESC",[clientId,packageId,certificateId])).rows;
 const saved=await assessments.listAssessments(clientId,packageId,certificateId,db,history);
 const baseToken=token({certificateId,version:cert.version,status:cert.status,applicationId:app?.id,applicationVersion:app?.version});
 return {cert,app,items,lines,previous,history,saved,withdrawn,baseToken};
}
function rowFor(c,item,authority){
 const matched=c.lines.filter(l=>l.variation_account_item_id===item.id);
 const prior=c.previous.find(l=>l.variation_account_item_id===item.id),saved=c.saved.find(a=>a.variationAccountItemId===item.id);
 const pos=c.history.position('va',item.id,c.cert.certificate_number);
 const claim=matched[0]||null,previousClaim=prior?Number(prior.cumulative_claim):null;
 const conflict=matched.length>1?'Multiple current claim lines require reconciliation before editing this variation.':pos.conflict;
 return {variationAccountItemId:item.id,reference:item.variation_reference,contractorReference:item.contractor_reference||null,description:item.description,costCode:item.cost_code||null,costCodeId:item.cost_code_id||null,itemVersion:Number(item.version),contractorPosition:item.current_contractor_value==null?null:Number(item.current_contractor_value),qsForecast:item.current_qs_forecast==null?null:Number(item.current_qs_forecast),forecastStatus:item.forecast_status,
  withdrawnDraft:!saved&&c.withdrawn.some(a=>a.variation_account_item_id===item.id),previousClaim,claimToDate:claim?Number(claim.cumulative_claim):previousClaim,claimLineId:claim?.id||null,assessment:saved||null,previousCertified:saved?.status==='locked'?saved.previousCertified:pos.previousCertified,assessmentToDate:saved?.cumulativeCertified??null,authority,conflict,
  token:token({base:c.baseToken,itemVersion:item.version,assessmentVersion:saved?.version,assessmentId:saved?.id,previousCertified:pos.previousCertified,priorClaimId:prior?.id,priorClaim:previousClaim,claims:matched.map(l=>({id:l.id,claim:l.cumulative_claim,value:l.contractor_variation_value}))})};
}
async function read(clientId,packageId,certificateId,auth,db={query}){
 permission(auth,PERMISSIONS.VARIATION_ACCOUNT_VIEW);if(!uuid(packageId)||!uuid(certificateId))throw error(400,'Valid package and certificate IDs are required.');const c=await context(db,clientId,packageId,certificateId);
 const allocations=(await db.query(`SELECT a.*,CASE WHEN a.source_type='variation_order_line' THEN l.cost_code WHEN a.source_type='commercial_event' THEN COALESCE(ce.cost_code,px.cost_code) ELSE px.cost_code END source_cost_code,pa.assessment_id pa_assessment_id,d.id decision_id,r.id authority_run_id,d.approved_at decision_approved_at,(r.summary->>'combinedApproval')::boolean combined_approval,CASE WHEN a.source_type<>'variation_order_line' THEN TRUE ELSE vo.status='issued' AND vo.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM variation_orders n WHERE n.client_id=vo.client_id AND n.status='issued' AND (n.supersedes_id=vo.id OR n.reverses_id=vo.id)) END represented FROM package_variation_account_authority_allocations a LEFT JOIN payment_authority_decision_lines pa ON pa.client_id=a.client_id AND pa.id=a.payment_authority_decision_line_id LEFT JOIN packages px ON px.client_id=a.client_id AND px.id=a.package_id LEFT JOIN commercial_events ce ON ce.client_id=a.client_id AND ce.id=a.commercial_event_id LEFT JOIN payment_authority_decisions d ON d.client_id=pa.client_id AND d.id=pa.decision_id LEFT JOIN payment_authority_runs r ON r.client_id=d.client_id AND r.id=d.run_id LEFT JOIN variation_order_lines l ON l.client_id=a.client_id AND l.id=a.variation_order_line_id LEFT JOIN variation_orders vo ON vo.client_id=l.client_id AND vo.id=l.variation_order_id WHERE a.client_id=$1 AND a.package_id=$2 ORDER BY a.created_at,a.id`,[clientId,packageId])).rows;
 const subs=(await db.query('SELECT * FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND package_id=$2 ORDER BY created_at,id',[clientId,packageId])).rows;
 const classifications=await require('./variationAccountCertificateAuthority').loadVariationAssessmentAuthority(clientId,packageId,certificateId,c.saved,db,c.history);
 const claimHistory=(await db.query(`SELECT a.line_id,a.action,a.detail,a.created_at,a.actor_display_name FROM subcontract_payment_application_variation_audit a JOIN subcontract_payment_application_variation_lines l ON l.client_id=a.client_id AND l.id=a.line_id WHERE a.client_id=$1 AND l.package_id=$2 AND l.application_id=$3 ORDER BY a.created_at,a.id`,[clientId,packageId,c.app?.id||null])).rows;
 const authorityDecisions=(await db.query(`SELECT l.assessment_id,l.signed_existing_support,r.id authority_run_id,d.approved_at decision_approved_at,(r.summary->>'combinedApproval')::boolean combined_approval FROM payment_authority_decision_lines l JOIN payment_authority_decisions d ON d.client_id=l.client_id AND d.id=l.decision_id JOIN payment_authority_runs r ON r.client_id=d.client_id AND r.id=d.run_id WHERE l.client_id=$1 AND l.package_id=$2 AND d.decision_kind='authority'`,[clientId,packageId])).rows;
 const rows=c.items.map(item=>rowFor(c,item,buildProjection({item:{id:item.id,qsForecast:item.current_qs_forecast,forecastStatus:item.forecast_status},allocations:allocations.filter(a=>a.variation_account_item_id===item.id).map(a=>({...mapAllocation(a),representedInCurrentContract:a.represented!==false})),substitutions:subs.filter(s=>s.variation_account_item_id===item.id).map(mapSubstitution)})));
 for(const row of rows){if(row.assessment&&c.cert.status==='locked')row.approvalHistory=require('./certificateAuthorityPresentation').buildCertificateAuthorityPresentation({certificate:c.cert,assessment:row.assessment,costCode:c.items.find(item=>item.id===row.variationAccountItemId)?.cost_code,projection:row.authority,allocations,decisions:authorityDecisions,currentPosition:c.history.position('va',row.variationAccountItemId,Infinity)});row.claimHistory=claimHistory.filter(a=>a.line_id===row.claimLineId&&a.detail?.after?.cumulative_claim!=null&&(a.detail?.before?.cumulative_claim==null||p(a.detail.before.cumulative_claim)!==p(a.detail.after.cumulative_claim))).map(a=>({action:a.action,at:a.created_at,actor:a.actor_display_name,reason:a.detail?.claimAmendmentReason||null,before:a.detail?.before?.cumulative_claim??null,after:a.detail?.after?.cumulative_claim??null}));const classification=row.assessment?classifications.get(row.assessment.id):null;const frozen=row.assessment?.sourceAuthoritySnapshot?.authorityClassification;row.assessmentAuthority=c.cert.status==='locked'?(frozen||null):(classification||null);if(c.cert.status==='locked'&&row.assessment){row.authority={...row.authority,effectiveVoAuthority:frozen?.effectiveVoAuthority??null,effectiveCeAuthority:frozen?.effectiveCeAuthority??null,effectivePaymentAuthority:frozen?.effectivePaymentAuthority??null};}row.certificatePaymentAuthority=m(allocations.filter(a=>a.pa_assessment_id===row.assessment?.id&&a.allocation_kind==='authority').reduce((sum,a)=>sum+p(a.signed_allocated_amount)+allocations.filter(r=>r.allocation_kind==='reversal'&&r.reverses_allocation_id===a.id).reduce((v,r)=>v+p(r.signed_allocated_amount),0),0));row.certificatePaymentAuthorityNetOfReversals=row.certificatePaymentAuthority;row.certificatePaymentAuthorityGrantedAtOriginalApproval=row.approvalHistory?.grantedAtOriginalApproval??null;if(classification?.creditConflict)row.conflict=classification.creditConflict;}
 // Valhalla UAT (S0019 Certificate 2): lines of a variation group are presented together, as one
 // contractor variation with its current claim allocated across its cost-code lines.
 const groupIds=[...new Set(c.items.filter(i=>i.variation_group_id).map(i=>i.variation_group_id))];
 if(groupIds.length){
  const groups=(await db.query('SELECT id,group_reference,contractor_reference,description,version FROM package_variation_groups WHERE client_id=$1 AND id=ANY($2::uuid[])',[clientId,groupIds])).rows;
  const claims=(await db.query('SELECT DISTINCT ON(variation_group_id) id,variation_group_id,claim_sequence,contractor_claim,source_certificate_id FROM package_variation_group_claims WHERE client_id=$1 AND variation_group_id=ANY($2::uuid[]) ORDER BY variation_group_id,claim_sequence DESC',[clientId,groupIds])).rows;
  const allocated=claims.length?(await db.query(`SELECT a.variation_account_item_id,a.allocated_value,s.claim_id FROM package_variation_group_claim_allocations a JOIN (SELECT DISTINCT ON(claim_id) id,claim_id FROM package_variation_group_claim_allocation_sets WHERE client_id=$1 AND claim_id=ANY($2::uuid[]) ORDER BY claim_id,revision DESC) s ON s.id=a.allocation_set_id WHERE a.client_id=$1`,[clientId,claims.map(claim=>claim.id)])).rows:[];
  for(const row of rows){
   const item=c.items.find(i=>i.id===row.variationAccountItemId);if(!item?.variation_group_id)continue;
   const group=groups.find(g=>g.id===item.variation_group_id),claim=claims.find(entry=>entry.variation_group_id===item.variation_group_id)||null;
   const share=claim?allocated.find(a=>a.claim_id===claim.id&&a.variation_account_item_id===item.id):null;
   row.variationGroup={id:item.variation_group_id,reference:group?.group_reference||null,contractorReference:group?.contractor_reference||null,description:group?.description||null,version:Number(group?.version),line:Number(item.variation_group_line),costCode:item.cost_code,
    currentClaim:claim?{sequence:Number(claim.claim_sequence),contractorClaim:Number(claim.contractor_claim),onThisCertificate:claim.source_certificate_id===certificateId}:null,allocatedClaim:share?Number(share.allocated_value):null,
    // A separate per-line claim recorded on this application before the group workflow applied.
    separateClaimLineId:row.claimLineId||null};
  }
 }
 // Approved two-section account: a variation with live issued VO authority sits under Issued Variation
 // Orders (valued at the VO, no overall assessment); every other variation is an application variation
 // valued by its QS assessed value. A variation later formalised keeps its identity and history.
 const bases=await valuation.latestValuationBases(db,clientId,c.items.map(i=>i.id));
 for(const row of rows){
  const vo=Number(row.authority?.effectiveVoAuthority||0),item=c.items.find(i=>i.id===row.variationAccountItemId);
  row.section=vo!==0?'issued_vo':'application';row.voValue=vo!==0?vo:null;
  const basis=bases.get(row.variationAccountItemId);row.valuationBasis=basis?.reason||null;
  const firstVo=allocations.filter(a=>a.variation_account_item_id===row.variationAccountItemId&&a.source_type==='variation_order_line'&&a.allocation_kind!=='reversal').map(a=>new Date(a.created_at).getTime()).sort((x,y)=>x-y)[0];
  row.formalisedFromApplication=vo!==0&&firstVo!=null&&item&&firstVo>new Date(item.created_at).getTime();
 }
 const sources=await workflow.authorityCandidates(db,clientId,packageId);for(const source of sources){const position=c.history.position(source.sourceType==='commercial_event'?'ce':'vo',source.sourceId,c.cert.certificate_number);source.previousCertified=position.previousCertified;source.token=token({base:c.baseToken,source:source.id,value:source.currentAuthority,previousCertified:position.previousCertified});if(position.conflict){source.reviewRequired=true;source.reviewReason=position.conflict;}}
 // PO-001 Slice 7A (migration 079): a line resolved into a variation group is not unmatched; it is
 // shown against its group claim and is never offered for separate reconciliation.
 const groupedRows=c.lines.some(l=>l.reconciliation_state==='grouped')?(await db.query('SELECT c.id,c.claim_sequence,g.id group_id,g.group_reference FROM package_variation_group_claims c JOIN package_variation_groups g ON g.id=c.variation_group_id WHERE c.client_id=$1 AND c.id=ANY($2::uuid[])',[clientId,c.lines.filter(l=>l.variation_group_claim_id).map(l=>l.variation_group_claim_id)])).rows:[];
 return {rows,unmatchedClaims:c.lines.filter(l=>!l.variation_account_item_id&&l.reconciliation_state!=='grouped').map(l=>({id:l.id,description:l.contractor_description,contractorReference:l.contractor_reference||null,claimToDate:Number(l.cumulative_claim)})),groupedClaims:c.lines.filter(l=>l.reconciliation_state==='grouped').map(l=>{const g=groupedRows.find(r=>r.id===l.variation_group_claim_id);return {id:l.id,description:l.contractor_description,contractorReference:l.contractor_reference||null,claimToDate:Number(l.cumulative_claim),variationGroupId:l.variation_group_id,groupReference:g?.group_reference||null,claimSequence:g?Number(g.claim_sequence):null};}),sources:sources.filter(s=>(s.reviewRequired||Number(s.currentAuthority)!==0)&&!allocations.some(a=>(a.commercial_event_id===s.sourceId||a.variation_order_line_id===s.sourceId)&&c.items.some(i=>i.id===a.variation_account_item_id))),baseToken:c.baseToken,certificateVersion:Number(c.cert.version),application:c.app?{id:c.app.id,version:Number(c.app.version),revisionNumber:c.app.revision_number}:null};
}
async function save(clientId,packageId,certificateId,body,auth){
 permission(auth,PERMISSIONS.VARIATION_ACCOUNT_VIEW);
 if(auth.clientId!==clientId)throw error(403,'The authenticated company does not match this request.');
 if(![PERMISSIONS.VARIATION_ACCOUNT_CREATE,PERMISSIONS.VARIATION_ACCOUNT_ASSESS].some(key=>auth.permissions?.includes(key)))throw error(403,'Variation claim or assessment mutation permission is required.');
 const requiredPermissions=new Set([PERMISSIONS.VARIATION_ACCOUNT_VIEW]);
 const requireMutation=key=>{permission(auth,key);requiredPermissions.add(key);};
 try{
 if(body.assessmentToDate!=null&&String(body.assessmentToDate).trim()!=='')requireMutation(PERMISSIONS.VARIATION_ACCOUNT_ASSESS);
 if(valuation.given(body.thisCertificate))requireMutation(PERMISSIONS.VARIATION_ACCOUNT_ASSESS);
 // Approved two-section account: the contractor's overall claim and the QS assessed value are recorded
 // with the certification, through the existing forecast authority (variation_account.forecast_edit).
 if(valuation.given(body.contractorValue)||valuation.given(body.qsAssessedValue))requireMutation(PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
 if(!body.variationAccountItemId)requireMutation(PERMISSIONS.VARIATION_ACCOUNT_CREATE);
 if(body.reconcileContractorPosition===true)requireMutation(PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
 if(body.sourceCandidateId){requireMutation(PERMISSIONS.VARIATION_ACCOUNT_CREATE);requireMutation(PERMISSIONS.VARIATION_ACCOUNT_ASSESS);requireMutation(PERMISSIONS.VARIATION_ACCOUNT_AUTHORITY_ALLOCATE);}
 }catch(e){if(e.status)return {ok:false,status:e.status,message:e.message};throw e;}
 if(!uuid(packageId)||!uuid(certificateId))return {ok:false,status:400,message:'Valid package and certificate IDs are required.'};
 if(!uuid(body.requestId))return {ok:false,status:400,message:'A durable request ID is required.'};
 const digest=token(body),db=await pool.connect();
 try{
  await db.query('BEGIN');await integrity.lockPackage(db,clientId,packageId);
  const receipt=(await db.query('SELECT * FROM subcontract_payment_application_variation_audit WHERE client_id=$1 AND workflow_request_id=$2',[clientId,body.requestId])).rows[0];
  if(receipt){if(receipt.detail.digest!==digest||receipt.detail.certificateId!==certificateId||receipt.detail.packageId!==packageId)throw error(409,'This request ID belongs to a different saved operation.');for(const key of receipt.detail.requiredPermissions||[PERMISSIONS.VARIATION_ACCOUNT_CREATE])permission(auth,key);await db.query('COMMIT');return {ok:true,status:200,replayed:true,...receipt.detail.result};}
  await db.query('SELECT id FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND id=$3 FOR UPDATE',[clientId,packageId,certificateId]);
  const c=await context(db,clientId,packageId,certificateId);
  if(c.cert.status!=='draft'||!c.app||c.app.id!==body.applicationId)throw error(409,'The application or certificate changed. Load the current Draft application; this request was not replayed.');
  let item=c.items.find(i=>i.id===body.variationAccountItemId),line;
  const newItem=!body.variationAccountItemId;
  if(!newItem&&!item)throw error(409,'This variation is no longer active on the package.');
  const originalRow=item?rowFor(c,item,null):null;
  let expectedToken=originalRow?.token||c.baseToken;
  if(newItem&&body.sourceCandidateId){const source=(await workflow.authorityCandidates(db,clientId,packageId)).find(s=>s.id===body.sourceCandidateId);if(!source||source.reviewRequired)throw error(409,source?.reviewReason||'Formal source is no longer available.');const position=c.history.assertPosition(source.sourceType==='commercial_event'?'ce':'vo',source.sourceId,c.cert.certificate_number);expectedToken=token({base:c.baseToken,source:source.id,value:source.currentAuthority,previousCertified:position.previousCertified});const col=source.sourceType==='commercial_event'?'commercial_event_id':'variation_order_line_id';if((await db.query(`SELECT 1 FROM package_variation_account_authority_allocations a JOIN package_variation_account_items v ON v.client_id=a.client_id AND v.id=a.variation_account_item_id WHERE a.client_id=$1 AND a.package_id=$2 AND a.${col}=$3 AND v.status='active'`,[clientId,packageId,source.sourceId])).rowCount)throw error(409,'This authority already has a Variation Account identity. Use its existing row.');}
  if(body.expectedToken!==expectedToken)throw error(409,'Saved claim, assessment or previous certification changed. Refresh evidence before saving; your entered amounts have been retained.');
  if(originalRow?.conflict)throw error(409,originalRow.conflict);
  // PO-001 Slice 7A (migration 079): when this application's claim for a variation group is resolved
  // against the group, its lines' claims and assessments are recorded through that group only, so
  // no second application claim line is created for the same contractor variation.
  if(item?.variation_group_id&&c.lines.some(l=>l.reconciliation_state==='grouped'&&l.variation_group_id===item.variation_group_id))throw error(409,`${item.variation_reference} is a line of a variation group whose application claim is resolved against the group. Record its claim and assessment through the variation group; nothing has been saved.`);
  // Valhalla UAT (S0019 Certificate 2, 9 Dec 2026): any line of a variation group is claimed and
  // assessed through its group, never as a separate per-line claim on the application (the lines
  // share the group's contractor reference, so a second per-line claim was refused as a duplicate).
  if(item?.variation_group_id){const refused=await require('./applicationVariationRepository').groupLineRefusal(db,clientId,item);throw Object.assign(error(409,refused.message),{refusalCode:refused.code});}
  const cumulativeClaim=amount(body.claimToDate,'Cumulative contractor claim');
  // Direct current-period entry (approved two-section account): this certificate's movement is sent
  // as thisCertificate and converted here against the tokenised previous certification. The legacy
  // cumulative assessmentToDate field is still accepted.
  const byMovement=valuation.given(body.thisCertificate);
  const assess=byMovement||(body.assessmentToDate!=null&&String(body.assessmentToDate).trim()!=='');
  if(assess)permission(auth,PERMISSIONS.VARIATION_ACCOUNT_ASSESS);else if(Object.hasOwn(body,'assessmentToDate')&&originalRow?.assessment)throw error(400,'Use Withdraw draft assessment to remove an existing decision; blank is not a saved zero.');
  let cumulative=assess&&!byMovement?amount(body.assessmentToDate,'Cumulative QS assessment'):null;
  const claimChanged=newItem||!originalRow.claimLineId||p(originalRow.claimToDate)!==p(cumulativeClaim);
  if(claimChanged)requireMutation(PERMISSIONS.VARIATION_ACCOUNT_CREATE);
  if(claimChanged&&originalRow?.claimLineId&&!String(body.claimAmendmentReason||'').trim())throw error(400,'Record a reason for amending the recorded application claim.');
  if(newItem){
   const description=String(body.description||'').trim();if(!description)throw error(400,'Describe the new variation.');
   const pkg=(await db.query('SELECT * FROM packages WHERE client_id=$1 AND id=$2',[clientId,packageId])).rows[0];
   // Claim history has its own immutable source record; it is not a forecast.
   const seedLine={contractor_reference:body.contractorReference||null,contractor_description:description,contractor_variation_value:valuation.given(body.contractorValue)?amount(body.contractorValue,'Contractor claim'):cumulativeClaim,id:null};
   // PO-001 Slice 7B (Codex P1): one contractor reference is one source claim per application.
   await refuseDuplicateReference(db,clientId,c.app.id,seedLine.contractor_reference);
   // Create the claim before its VA so contractor provenance references a real line.
   line=(await db.query(`INSERT INTO subcontract_payment_application_variation_lines(client_id,application_id,package_id,contractor_reference,contractor_description,contractor_variation_value,previous_claim,current_claim,cumulative_claim,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,$5,$6,0,$6,$6,$7,$8,$9,$10) RETURNING *`,[clientId,c.app.id,packageId,seedLine.contractor_reference,description,cumulativeClaim,...actor(auth)])).rows[0];
   if(body.sourceCandidateId){const matched=await workflow.reconcileAndAssessInTransaction(db,clientId,packageId,certificateId,c.app.id,line.id,{candidateId:body.sourceCandidateId,skipAssessment:true,currentAssessment:0,basis:'Canonical formal source linkage'},auth);if(!matched.ok)throw error(matched.status,matched.message);item=(await db.query('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2 AND id=$3',[clientId,packageId,matched.variationAccountItemId])).rows[0];}
   else{
    // PO-001 Slice 6: governed canonical attribution for a new variation on a contractual package
    // (explicit selection when the package spans several codes); legacy packages are unchanged.
    const attribution=await require('./variationCostCodeGovernance').attributionForNewItem(db,{clientId,pkg,costCodeId:body.costCodeId});
    if(!attribution.ok)throw error(attribution.status,attribution.message);
    item=await workflow.createPendingItem(db,{clientId,packageId,pkg,cert:c.cert,line,auth,attribution:attribution.legacy?null:attribution,reason:'Recorded during cumulative certificate assessment'});
   }
  }
  const previousCertified=originalRow?originalRow.previousCertified:(await integrity.loadPositions(db,clientId,packageId)).assertPosition('va',item.id,c.cert.certificate_number).previousCertified;
  const previousClaim=originalRow?.previousClaim??0;
  if(!line&&originalRow.claimLineId)line=c.lines.find(l=>l.id===originalRow.claimLineId);
  const priorLine=line?{...line}:null;
  if(!line)await refuseDuplicateReference(db,clientId,c.app.id,item.contractor_reference);
  if(!line)line=(await db.query(`INSERT INTO subcontract_payment_application_variation_lines(client_id,application_id,package_id,contractor_reference,contractor_description,contractor_variation_value,previous_claim,current_claim,cumulative_claim,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,[clientId,c.app.id,packageId,item.contractor_reference,item.description,valuation.given(body.contractorValue)?amount(body.contractorValue,'Contractor claim'):item.current_contractor_value??cumulativeClaim,previousClaim,m(p(cumulativeClaim)-p(previousClaim)),cumulativeClaim,...actor(auth)])).rows[0];
  if(claimChanged||!line.variation_account_item_id){
   line=(await db.query("UPDATE subcontract_payment_application_variation_lines SET previous_claim=$1,current_claim=$2,cumulative_claim=$3,variation_account_item_id=$4,reconciliation_state='matched',updated_at=NOW() WHERE id=$5 RETURNING *",[previousClaim,m(p(cumulativeClaim)-p(previousClaim)),cumulativeClaim,item.id,line.id])).rows[0];
  }
  const exceedsPosition=item.current_contractor_value!=null&&(Number(item.current_contractor_value)>=0?p(cumulativeClaim)>p(item.current_contractor_value):p(cumulativeClaim)<p(item.current_contractor_value));
  if(body.reconcileContractorPosition===true&&item.current_contractor_value!=null&&p(cumulativeClaim)!==p(item.current_contractor_value)&&!exceedsPosition)throw error(400,'A reduced payment claim does not reduce the contractor quoted total. Retain the quotation or record a deliberate stated-position revision separately.');
  const reconcile=body.reconcileContractorPosition===true&&exceedsPosition;
  if(reconcile){
   requireMutation(PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
   await db.query('UPDATE package_variation_account_items SET current_contractor_value=$1,version=version+1,updated_at=NOW() WHERE id=$2',[cumulativeClaim,item.id]);
   await db.query(`INSERT INTO package_variation_account_contractor_positions(client_id,variation_account_item_id,contractor_value,contractor_reference,source_type,source_id,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,'application_line',$5,'Revised cumulative payment claim; not agreement of final entitlement',$6,$7,$8,$9,$10)`,[clientId,item.id,cumulativeClaim,item.contractor_reference,line.id,Number(item.version)+1,...actor(auth)]);
  }
  if(!assess&&reconcile&&originalRow?.assessment)integrity.assertCeiling({...item,current_contractor_value:cumulativeClaim},originalRow.assessmentToDate);
  // Approved two-section account: the contractor's overall claim and the QS assessed value are recorded
  // in this transaction, before the certification is checked against them (ceilings, release gate).
  const valuationGiven=valuation.given(body.contractorValue)||valuation.given(body.qsAssessedValue);
  if(valuationGiven){const locked=(await db.query('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND id=$2 FOR UPDATE',[clientId,item.id])).rows[0];item=await valuation.applyValuation(db,{clientId,item:locked,auth,contractorValue:body.contractorValue,assessedValue:body.qsAssessedValue,basis:body.valuationBasis,label:item.variation_reference,context:`Payment Certificate ${c.cert.certificate_number}`});}
  let resultAssessment=null;
  if(assess){
   if(byMovement)cumulative=m(p(previousCertified)+p(amount(body.thisCertificate,'This certificate')));
   const current=m(p(cumulative)-p(previousCertified));
   // Unformalised expenditure is released only against an established QS assessed value.
   await valuation.assertReleasable(db,{clientId,item,current,auth});
   const decision=body.decision||(byMovement?valuation.certificationDecision({current,cumulative,item}):(current===0?(cumulative===0?'rejected':'no_current_draw'):'assessed'));
   let basis=String(body.basis||'').trim();
   const unchanged=originalRow?.assessment&&p(originalRow.assessmentToDate)===p(cumulative)&&originalRow.assessment.decision===decision;
   // Product Owner decision 5 (11 Dec 2026): a routine partial release needs no reason. Reasons are
   // required for negative adjustments, sign changes, rejection and certification above the issued
   // VO; the valuation reason is recorded with the QS assessed value (variationValuation).
   const formalVo=await reasonRule.formalVoAuthority(db,clientId,item.id,auth);
   const requirement=reasonRule.reasonRequirement({cumulative,previousCertified,formalVo,decision,value:item.current_qs_forecast});
   if(requirement&&!reasonRule.hasReason(basis))throw error(400,reasonRule.reasonRefusal(requirement,item.variation_reference));
   if(unchanged&&(!basis||basis==='Agreed cumulative application assessment'))basis='QS assessment carried forward unchanged; revised claim recorded';
   if(!basis)basis=decision==='no_current_draw'?'Previous certification carried forward; no current draw':'Agreed cumulative application assessment';
   const saved=await assessments.saveAssessmentInTransaction(db,clientId,packageId,certificateId,{variationAccountItemId:item.id,applicationVariationLineId:line.id,currentAssessment:current,decision,basis,...(body.creditAttribution!==undefined?{creditAttribution:body.creditAttribution}:current===0?{creditAttribution:null}:{})},auth);
   if(!saved.ok)throw error(saved.status,saved.message);resultAssessment=saved.assessment;
   await integrity.validateCertificate(db,clientId,packageId,c.cert,await assessments.listAssessments(clientId,packageId,certificateId,db));
  }else if(valuationGiven){
   // A revised value must still cover what is certified to date on this Draft.
   await integrity.validateCertificate(db,clientId,packageId,c.cert,await assessments.listAssessments(clientId,packageId,certificateId,db));
  }
  const result={variationAccountItemId:item.id,claimLineId:line.id,assessment:resultAssessment,reference:item.variation_reference};
  await db.query(`INSERT INTO subcontract_payment_application_variation_audit(client_id,line_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name,workflow_request_id) VALUES($1,$2,'cumulative_saved',$3,$4,$5,$6,$7,$8)`,[clientId,line.id,JSON.stringify({packageId,certificateId,digest,result,claimAmendmentReason:String(body.claimAmendmentReason||'').trim()||null,requiredPermissions:[...requiredPermissions],previousClaimEvidenceAvailable:originalRow?.previousClaim!=null,before:originalRow?priorLine:null,after:line,createdVariationAccountItem:newItem,createdClaimLine:!originalRow?.claimLineId,contractorPositionReconciled:reconcile,priorContractorPosition:item.current_contractor_value,newContractorPosition:reconcile?cumulativeClaim:item.current_contractor_value,finalEntitlementAgreed:false}),...actor(auth),body.requestId]);
  await db.query('COMMIT');return {ok:true,status:200,...result};
 }catch(e){await db.query('ROLLBACK');if(e.code==='23505'&&e.constraint==='uq_application_variation_workflow_request')return {ok:false,status:409,message:'This request was recorded by another operation. Refresh saved evidence before retrying.'};if(e.status)return {ok:false,status:e.status,message:e.message,...(e.refusalCode?{code:e.refusalCode}:{})};throw e;}finally{db.release();}
}
module.exports={read,save};
