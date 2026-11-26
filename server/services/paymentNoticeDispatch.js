const crypto=require('node:crypto');
const {pool,query}=require('../db');
const {assertServicePermission,resolveBuildLitePrincipal}=require('../auth/authorization');
const {PERMISSIONS:P}=require('../auth/permissions');
const {hashCanonicalJson}=require('./canonicalJsonIntegrity');
const {londonDate}=require('./paymentNoticeReadiness');
const {dateOnly}=require('./paymentCertificateTimetable');
const preparation=require('./paymentNoticePreparation');
const storage=require('./commercialDocumentStorage');
const {companyMailbox}=require('./noticeEmailTransport');
const RETRY_WINDOW_MS=23*3600000;
const retryKey=j=>`buildlite-notice/${j.id}${Number(j.envelope_revision)>1?'/revision-'+j.envelope_revision:''}`;
const withinRetryWindow=(started,now=Date.now())=>!!started&&now-new Date(started).getTime()<RETRY_WINDOW_MS;
const recipientSnapshot=r=>r?{id:r.id,email:r.email,enabled:r.enabled,verificationBasis:r.verification_basis}:null;
const recipientForInstruction=async(db,c,p)=>enabled()?recipientSnapshot(await latestRecipient(db,c,p)):null;

const enabled=()=>process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED==='true';
const suspended=()=>process.env.BUILDLITE_NOTICE_DISPATCH_SUSPENDED!=='false';
const actor=a=>({userId:a.userId,membershipId:a.membershipId,providerUserId:a.providerUserId,displayName:a.displayName,roleKey:a.roleKey});
const error=(message,status=409)=>Object.assign(new Error(message),{status});
const email=v=>typeof v==='string'&&v.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(v)&&!/[\r\n]/.test(v);
function tenant(auth,clientId){if(!auth?.userId||String(auth.clientId)!==String(clientId))throw error('Not found.',404);}
const issuePermissions=[P.PAYMENT_NOTICE_ISSUE,P.DOCUMENT_ISSUE,P.DOCUMENT_GENERATE];
function requireIssue(auth,clientId){tenant(auth,clientId);for(const p of issuePermissions)assertServicePermission(auth,p);}
const latestPolicy=async(db,c)=>(await db.query('SELECT * FROM company_notice_policies WHERE client_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[c])).rows[0]||null;
const latestRecipient=async(db,c,p)=>(await db.query('SELECT * FROM contractual_notice_recipients WHERE client_id=$1 AND package_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1',[c,p])).rows[0]||null;
const event=(db,j,kind,evidence={},providerId=null)=>db.query(`INSERT INTO payment_notice_dispatch_events(client_id,job_id,kind,evidence,provider_event_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(provider_event_id) DO NOTHING`,[j.client_id,j.id,kind,JSON.stringify(evidence),providerId]);
async function transaction(fn){const db=await pool.connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
function validatePolicy(input){
  const s={active:input.active===true,mode:input.mode,segregation:input.segregation===true,fromEmail:String(input.fromEmail||'').trim(),
    displayName:String(input.displayName||'').trim(),replyTo:String(input.replyTo||'').trim(),replyToMonitored:input.replyToMonitored===true,
    warningDays:Number(input.warningDays),escalationEmail:String(input.escalationEmail||'').trim(),suspended:input.suspended!==false};
  if(!['automatic','batch'].includes(s.mode)||!email(s.fromEmail)||!email(s.replyTo)||!email(s.escalationEmail)||!s.replyToMonitored||
    !s.displayName||s.displayName.length>120||/[<>\r\n]/.test(s.displayName)||!Number.isInteger(s.warningDays)||s.warningDays<0||s.warningDays>30)
    throw error('Provide valid company sender, monitored reply-to, escalation address, dispatch mode and warning days (0–30).',400);
  // Verified identities are provisioned by operations only after domain/provider checks.
  // A company cannot declare its own sending domain verified by ticking a box.
  return s;
}
function senderVerified(clientId,settings){
  try{return JSON.parse(process.env.BUILDLITE_NOTICE_VERIFIED_SENDERS||'{}')[clientId]?.includes(settings.fromEmail)===true;}
  catch{return false;}
}
async function configure(clientId,input,auth){tenant(auth,clientId);assertServicePermission(auth,P.COMPANY_SETTINGS_MANAGE);const settings=validatePolicy(input);
  const row=(await query('INSERT INTO company_notice_policies(client_id,settings,actor) VALUES($1,$2,$3) RETURNING *',[clientId,JSON.stringify(settings),JSON.stringify(actor(auth))])).rows[0];return {ok:true,policy:row,senderVerified:senderVerified(clientId,settings)};
}
async function recipient(clientId,packageId,input,auth){tenant(auth,clientId);assertServicePermission(auth,P.COMPANY_SETTINGS_MANAGE);
  if(!email(input.email)||!String(input.verificationBasis||'').trim())throw error('Contractual email and verification basis are required; generic supplier contact is not verification.',400);
  if(!(await query('SELECT 1 FROM packages WHERE client_id=$1 AND id=$2',[clientId,packageId])).rowCount)throw error('Package not found.',404);
  const row=(await query(`INSERT INTO contractual_notice_recipients(client_id,package_id,email,verification_basis,enabled,actor) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[clientId,packageId,input.email.trim(),input.verificationBasis.trim(),input.enabled===true,JSON.stringify(actor(auth))])).rows[0];return {ok:true,recipient:row};
}
// Called inside the existing approval transaction, only for NEW instructions.
async function policyForInstruction(db,clientId){return enabled()?latestPolicy(db,clientId):null;}
async function enroll(db,instruction,policy,auth){
  if(!enabled()||['not_required','existing_notice'].includes(instruction.outcome))return;
  const approvedRecipient=instruction.authority.contractualRecipient;
  const eligible=instruction.outcome==='prepare'&&policy?.settings.active;
  const automatic=eligible&&approvedRecipient?.enabled&&policy.settings.mode==='automatic'&&!policy.settings.segregation&&issuePermissions.every(p=>auth.permissions?.includes(p));
  const row=(await db.query(`INSERT INTO payment_notice_dispatch_jobs(client_id,instruction_id,policy_id,status,release_actor,reason,recipient_id,recipient_authority)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,[instruction.client_id,instruction.id,policy?.id||null,
    !eligible?'exception':automatic?'awaiting_preparation':'awaiting_release',automatic?JSON.stringify(actor(auth)):null,
    !eligible?(instruction.authority.reasons?.join(' ')||(instruction.outcome==='prepare'?'Missing active company notice policy; configure then authorise release':'Notice authority unavailable; commercial escalation required')):automatic?'Awaiting frozen PDF preparation':'Authorised Outbox release and verified recipient confirmation required',approvedRecipient?.id||null,JSON.stringify({recipient:approvedRecipient,actor:actor(auth),reason:'Payment Approval'})])).rows[0];
  await event(db,row,'enrolled',{actor:actor(auth),policyId:policy?.id||null,approvalDecisionId:instruction.decision_id});
}
function deadlineState(deadline,warningDays,now=new Date()){
  const d=dateOnly(deadline);if(!d)return 'unavailable';const today=londonDate(now);if(d<today)return 'overdue';if(d===today)return 'due_today';
  return (Date.parse(d)-Date.parse(today))/86400000<=warningDays?'approaching':'upcoming';
}
function authorityProblem(i,policy,recipient,auth,now=new Date()){
  if(!policy||policy.id!==i.authority.companyPolicyVersion||!policy.settings.active)return 'Company policy changed or is inactive; review required.';
  if(policy.settings.suspended)return 'Company dispatch is suspended.';
  if(!senderVerified(i.client_id,policy.settings))return 'Company From address has not been verified by operations.';
  if(!recipient?.enabled)return 'Verified contractual recipient is missing or withdrawn.';
  if(policy.settings.segregation&&auth.userId===i.authority.actor.userId)return 'Company policy requires a different notice releaser.';
  if(deadlineState(i.authority.deadline,policy.settings.warningDays,now)==='overdue')return 'Notice deadline has passed; exceptional commercial review is required. No backdating.';
  return null;
}
async function release(clientId,ids,auth,confirmations={}){requireIssue(auth,clientId);if(!enabled())throw error('Notice dispatch is disabled.');
  if(!Array.isArray(ids)||!ids.length||ids.length>50)throw error('Select between 1 and 50 notices.',400);
  const results=[];
  for(const id of [...new Set(ids)])try{await transaction(async db=>{
    const j=(await db.query('SELECT * FROM payment_notice_dispatch_jobs WHERE client_id=$1 AND id=$2 FOR UPDATE',[clientId,id])).rows[0];
    if(!j)throw error('Outbox item not found.',404);
    const safe=j.submission_state==='rejected'&&!j.uncertainty_seen&&!j.provider_id;
    if(!['awaiting_release','exception','issue_failed','rejected','failed'].includes(j.status)||j.uncertainty_seen||j.provider_id||(j.window_started_at&&!safe))throw error('Already released or submission requires verification; do not resend.');
    const i=(await db.query('SELECT * FROM payment_notice_instructions WHERE client_id=$1 AND id=$2',[clientId,j.instruction_id])).rows[0];
    if(i.outcome!=='prepare')throw error('No authorised initial notice instruction. Escalate the recorded contractual exception through the existing notice workflow.');
    const policy=await latestPolicy(db,clientId),r=await latestRecipient(db,clientId,i.package_id);
    const problem=authorityProblem({...i,authority:{...i.authority,companyPolicyVersion:policy?.id}},policy,r,auth);if(problem)throw error(problem);
    const changed=r.id!==(j.recipient_authority?.recipient?.id||i.authority.contractualRecipient?.id);
    const confirmation=confirmations[id]||{};
    if(changed && (confirmation.recipientId!==r.id||confirmation.email!==r.email||!String(confirmation.reason||'').trim()))throw error('Recipient changed or was not approved: explicitly confirm the verified email and reason before release.');
    if(safe&&!String(confirmation.reason||'').trim())throw error('Record a recovery reason after correcting the definitive provider rejection.');
    const recipientAuthority=changed?{recipient:recipientSnapshot(r),actor:actor(auth),reason:confirmation.reason.trim(),confirmedAt:new Date().toISOString(),previousRecipient:j.recipient_authority?.recipient||i.authority.contractualRecipient||null}:j.recipient_authority;
    if(changed)await event(db,j,'recipient_confirmed',recipientAuthority);
    let envelope=j.envelope,revision=Number(j.envelope_revision);
    if(envelope){
      envelope={...envelope,envelopeRevision:revision+1,from:companyMailbox(policy.settings.displayName,policy.settings.fromEmail),replyTo:policy.settings.replyTo,to:r.email,recipientId:r.id,policyId:policy.id};
      revision++;
      await event(db,j,'dispatch_reauthorised',{previousEnvelope:j.envelope,previousHash:j.envelope_sha256,newEnvelope:envelope,newHash:hashCanonicalJson(envelope),revision,actor:actor(auth),reason:confirmation.reason||'Authorised release under current policy',previousSubmissionState:j.submission_state});
    }
    await db.query(`UPDATE payment_notice_dispatch_jobs SET status=CASE WHEN envelope IS NULL THEN 'awaiting_preparation' ELSE 'ready' END,
      release_actor=$3,release_policy_id=$4,recipient_authority=$5,recipient_id=$6,envelope=$7,envelope_sha256=$8,envelope_revision=$9,
      submission_state='not_submitted',revision_attempts=0,window_started_at=NULL,reason='Explicitly released under current company policy',available_at=NOW(),updated_at=NOW()
      WHERE client_id=$1 AND id=$2`,[clientId,id,JSON.stringify(actor(auth)),policy.id,JSON.stringify(recipientAuthority),r.id,envelope?JSON.stringify(envelope):null,envelope?hashCanonicalJson(envelope):null,revision]);
    await event(db,j,'released',{actor:actor(auth),policyId:policy.id,recipientAuthority,reason:confirmation.reason||'Authorised release'});
  });results.push({id,ok:true});}catch(e){results.push({id,ok:false,message:e.message});}
  return {ok:true,results};
}
async function outbox(clientId,auth){tenant(auth,clientId);assertServicePermission(auth,P.COMMERCIAL_READ);
  const policy=await latestPolicy({query},clientId);
  const rows=(await query(`SELECT j.id,j.status,j.reason,j.first_submission_at,j.window_started_at,j.submission_state,j.uncertainty_seen,j.recipient_authority,j.recipient_id,j.document_id,j.notice_id,j.provider_id,j.created_at,j.release_actor,
    i.package_id,i.certificate_id,i.notified_sum,i.authority,i.owner_membership_id,i.outcome,
    p.order_key,p.development_id,COALESCE(p.supplier_label,p.order_key) package_description,d.development_name,c.certificate_number,
    (SELECT jsonb_agg(jsonb_build_object('kind',e.kind,'at',e.created_at,'evidence',e.evidence) ORDER BY e.created_at) FROM payment_notice_dispatch_events e WHERE e.client_id=j.client_id AND e.job_id=j.id) events
    FROM payment_notice_dispatch_jobs j JOIN payment_notice_instructions i ON i.client_id=j.client_id AND i.id=j.instruction_id
    JOIN packages p ON p.client_id=i.client_id AND p.id=i.package_id
    JOIN developments d ON d.client_id=p.client_id AND d.id=p.development_id
    JOIN package_payment_certificates c ON c.client_id=i.client_id AND c.id=i.certificate_id
    WHERE j.client_id=$1 ORDER BY CASE WHEN j.status IN ('exception','uncertain','failed','issue_failed','rejected') THEN 0 ELSE 1 END,i.authority->>'deadline' NULLS LAST,j.created_at DESC`,[clientId])).rows;
  const recipients=(await query(`SELECT DISTINCT ON (package_id) * FROM contractual_notice_recipients WHERE client_id=$1 ORDER BY package_id,created_at DESC,id DESC`,[clientId])).rows;
  const packages=(await query('SELECT p.id,p.supplier_label,p.order_key,d.development_name FROM packages p JOIN developments d ON d.client_id=p.client_id AND d.id=p.development_id WHERE p.client_id=$1 ORDER BY d.development_name,p.supplier_label',[clientId])).rows;
  return {ok:true,packages,enabled:enabled(),suspended:suspended(),policy,senderVerified:!!policy&&senderVerified(clientId,policy.settings),recipients,
    items:rows.map(r=>{const currentRecipient=recipients.find(x=>x.package_id===r.package_id);return {...r,approvedRecipient:r.recipient_authority?.recipient||r.authority.contractualRecipient||null,currentRecipient:recipientSnapshot(currentRecipient),deadline:dateOnly(r.authority.deadline),deadlineState:deadlineState(r.authority.deadline,policy?.settings.warningDays??3),
      authority:{actor:r.authority.actor,termsHash:r.authority.termsHash,companyPolicyVersion:r.authority.companyPolicyVersion},serviceStatus:'Contractual service unverified',releasable:r.outcome==='prepare'&&['awaiting_release','exception','issue_failed','rejected','failed'].includes(r.status)&&!r.uncertainty_seen&&!r.provider_id&&(!r.window_started_at||r.submission_state==='rejected')&&issuePermissions.every(p=>auth.permissions?.includes(p)),manualRecoveryAvailable:(r.status==='issue_failed'&&!r.document_id&&!r.first_submission_at)||(r.reason||'').startsWith('Preparation failed'),recoveryAction:r.outcome!=='prepare'?'Commercial escalation: '+((r.authority.reasons||[]).join(' ')||r.reason):r.status==='manual_recovered'?'Continue the existing certificate Notices workflow for the manual draft':r.status==='uncertain'||r.provider_id?'Verify provider and contractual service evidence; no automatic resend':r.status==='issue_failed'?'Retry final rendering or create an authorised manual notice draft':'Correct configuration / confirm recipient, then authorise release'};})};
}
async function claim(db,clientId=null){
  // Leases on issue can be retried: all publication is transactional. Sending leases
  // are different: expired ones are uncertain and keep the SAME provider key/envelope.
  await db.query(`UPDATE payment_notice_dispatch_jobs SET status=CASE WHEN window_started_at IS NULL THEN 'ready' ELSE 'uncertain' END,reason='Submission response lost; verify provider evidence or retry the same key within 24 hours',uncertainty_seen=CASE WHEN window_started_at IS NULL THEN uncertainty_seen ELSE true END,submission_state=CASE WHEN window_started_at IS NULL THEN submission_state ELSE 'uncertain' END,lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE status='sending' AND lease_until<NOW()`);
  return (await db.query(`WITH candidate AS (SELECT j.id FROM payment_notice_dispatch_jobs j
    JOIN payment_notice_preparation_jobs p ON p.client_id=j.client_id AND p.instruction_id=j.instruction_id
    WHERE ((j.status IN ('awaiting_preparation','pending') AND p.status='completed') OR (j.status='issuing' AND j.lease_until<NOW()) OR j.status='ready' OR (j.status='rejected' AND j.reason LIKE 'Provider rate limit%' AND j.revision_attempts<3 AND j.window_started_at>NOW()-INTERVAL '23 hours')
     OR (j.status='uncertain' AND (j.reason LIKE 'Provider submission outcome uncertain%' OR j.reason LIKE 'Submission response lost%') AND j.window_started_at>NOW()-INTERVAL '23 hours' AND j.revision_attempts<3))
    AND j.release_actor IS NOT NULL AND j.available_at<=NOW() AND ($1::uuid IS NULL OR j.client_id=$1)
    ORDER BY j.created_at FOR UPDATE OF j SKIP LOCKED LIMIT 1)
    UPDATE payment_notice_dispatch_jobs j SET status=CASE WHEN j.envelope IS NULL THEN 'issuing' ELSE 'sending' END,
    lease_token=gen_random_uuid(),lease_until=NOW()+INTERVAL '120 seconds',updated_at=NOW() FROM candidate c WHERE j.id=c.id RETURNING j.*`,[clientId])).rows[0]||null;
}
async function validateCurrent(db,j){
  const i=(await db.query('SELECT * FROM payment_notice_instructions WHERE client_id=$1 AND id=$2',[j.client_id,j.instruction_id])).rows[0];
  if(!i||i.outcome!=='prepare')throw error('Initial notice authority is unavailable.');
  const auth=await resolveBuildLitePrincipal({providerUserId:j.release_actor.providerUserId},j.client_id,db);
  requireIssue(auth,j.client_id);
  if(auth.userId!==j.release_actor.userId||auth.membershipId!==j.release_actor.membershipId)throw error('Notice releaser membership changed.');
  const policy=await latestPolicy(db,j.client_id),recipient=await latestRecipient(db,j.client_id,i.package_id);
  const problem=authorityProblem({...i,authority:{...i.authority,companyPolicyVersion:j.release_policy_id||i.authority.companyPolicyVersion}},policy,recipient,auth);if(problem)throw error(problem);
  if((await db.query('SELECT 1 FROM payment_authority_decisions WHERE client_id=$1 AND reverses_decision_id=$2',[j.client_id,i.decision_id])).rowCount)throw error('Payment Approval was reversed.');
  if(recipient.id!==j.recipient_authority?.recipient?.id)throw error('Contractual recipient changed after approval; authorised confirmation is required before issue or dispatch.');
  return {i,auth,policy,recipient};
}
async function publishIssue(j,{render,signal}={}){
  const db=await pool.connect();let built,validated,issuedAt;
  try{
    validated=await validateCurrent(db,j);
    built=await preparation.buildInstructionPayload(db,{...j,instruction_id:j.instruction_id});
    issuedAt=new Date().toISOString();
    built.payload.notice={...built.payload.notice,preparationOnly:false,status:'issued',issuedBy:validated.auth.displayName,issuedAt};
    built.payload.document.generatedAt=issuedAt;
    built.payload.notice.contractualRecipient=validated.recipient;
    let binary;try{binary=Buffer.from(await (render||require('./commercialDocumentRenderer').renderCommercialDocumentPdf)(built.instruction.authority.documentType,built.payload,{signal,timeoutMs:45000}));if(!binary.length)throw Error('Empty issue PDF');}catch(e){e.issueFailure=true;throw e;}
    if(!binary.length||signal?.aborted||!enabled()||suspended())throw error('Issue interrupted or suspended.');
    await db.query('BEGIN');
    await db.query('SELECT id FROM package_payment_certificates WHERE client_id=$1 AND id=$2 FOR UPDATE',[j.client_id,built.instruction.certificate_id]);
    const locked=(await db.query("SELECT * FROM payment_notice_dispatch_jobs WHERE client_id=$1 AND id=$2 AND lease_token=$3 AND lease_until>NOW() AND status='issuing' FOR UPDATE",[j.client_id,j.id,j.lease_token])).rows[0];
    if(!locked){await db.query('ROLLBACK');return;}
    const v=await validateCurrent(db,j);await preparation.buildInstructionPayload(db,j);
    const {i,auth,policy,recipient}=v;
    // Final issue time is the actual commit-time attempt, never the earlier preparation.
    // If rendering straddles a London date, discard this render and require review.
    if(londonDate(new Date())!==londonDate(new Date(issuedAt)))throw error('Date changed during rendering; issue requires review.');
    const certificate=(await db.query('SELECT * FROM package_payment_certificates WHERE client_id=$1 AND id=$2',[j.client_id,i.certificate_id])).rows[0];
    const deadline=(await db.query('SELECT * FROM package_payment_certificate_deadline_snapshots WHERE client_id=$1 AND id=$2',[j.client_id,i.deadline_snapshot_id])).rows[0];
    const n=(await db.query(`INSERT INTO package_payment_notices(client_id,development_id,package_id,certificate_id,notice_type,notice_reference,draft_data,created_by,updated_by,automation_dispatch_id)
      VALUES($1,$2,$3,$4,'payment_notice',$5,$6,$7,$7,$8) RETURNING *`,[i.client_id,certificate.development_id,i.package_id,i.certificate_id,built.reference,
      JSON.stringify({notifiedSum:Number(i.notified_sum),notifiedSumConfirmed:true,basisOfCalculation:i.basis,basisConfirmed:true}),auth.displayName,j.id])).rows[0];
    const authority={certificate,deadline,terms:deadline.governing_terms_snapshot,noticeReadiness:require('./paymentRulesV2').noticeReadiness(deadline.governing_terms_snapshot)};
    const noticeRepo=require('./paymentNoticeRepository');
    await noticeRepo.insertSnapshot(db,authority,n,'prepared',{actor:auth.displayName});
    const snapshot=await noticeRepo.insertSnapshot(db,authority,n,'issued',{actor:auth.displayName});
    await db.query("UPDATE package_payment_notices SET status='issued',version=version+1,updated_by=$3,updated_at=NOW() WHERE client_id=$1 AND id=$2",[i.client_id,n.id,auth.displayName]);
    const sha256=crypto.createHash('sha256').update(binary).digest('hex');
    const envelope={jobId:j.id,envelopeRevision:j.envelope_revision,from:companyMailbox(policy.settings.displayName,policy.settings.fromEmail),to:recipient.email,replyTo:policy.settings.replyTo,
      subject:`${built.payload.presentation.payer.name} - Payment Notice ${built.reference}`,
      text:`${policy.settings.displayName}\n\nPayment Notice ${built.reference} is attached.\nNotified sum: GBP ${Number(i.notified_sum).toFixed(2)}.\n${i.basis}\n\nReplies are monitored at ${policy.settings.replyTo}.`,
      filename:`${built.reference}.pdf`,attachmentSha256:sha256,policyId:policy.id,recipientId:recipient.id};
    const doc=await storage.insert(db,{clientId:i.client_id,developmentId:certificate.development_id,packageId:i.package_id,certificateId:i.certificate_id,documentType:i.authority.documentType,
      documentReference:built.reference,sourceAuthorityType:'issued_payment_notice_dispatch',sourceAuthorityId:snapshot.id,
      sourceSnapshotIds:{...built.sourceSnapshotIds,paymentNoticeId:n.id,paymentNoticeIssuedSnapshotId:snapshot.id,dispatchJobId:j.id},documentSchemaVersion:3,
      templateVersion:built.payload.templateVersion,renderPayload:built.payload,recipientSnapshot:{email:recipient.email,verificationBasis:recipient.verification_basis,recipientId:recipient.id},
      pageCount:null,binary,sha256,actor:auth.displayName,generatedAt:issuedAt});
    await db.query("UPDATE commercial_documents SET status='issued',issued_by=$3,issued_at=$4,version=version+1 WHERE client_id=$1 AND id=$2",[i.client_id,doc.id,auth.displayName,issuedAt]);
    await db.query(`UPDATE payment_notice_dispatch_jobs SET status='ready',envelope=$4,envelope_sha256=$5,document_id=$6,notice_id=$7,recipient_id=$8,reason='Internally issued; not dispatched or served',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE client_id=$1 AND id=$2 AND lease_token=$3`,
      [i.client_id,j.id,j.lease_token,JSON.stringify(envelope),hashCanonicalJson(envelope),doc.id,n.id,recipient.id]);
    await db.query(`INSERT INTO package_payment_notice_audit(client_id,notice_id,action,actor,detail) VALUES($1,$2,'approval_led_issued',$3,$4)`,[i.client_id,n.id,auth.displayName,JSON.stringify({instructionId:i.id,decisionId:i.decision_id,jobId:j.id,policyId:policy.id,actor:actor(auth),snapshotId:snapshot.id,documentId:doc.id,sha256})]);
    await db.query(`INSERT INTO commercial_document_audit(client_id,document_id,action,actor,detail) VALUES($1,$2,'issued',$3,$4)`,[i.client_id,doc.id,auth.displayName,JSON.stringify({jobId:j.id,sha256,actor:actor(auth)})]);
    await event(db,j,'issued',{actor:actor(auth),noticeId:n.id,documentId:doc.id,sha256,issuedAt});
    await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
async function sendEnvelope(j,transport){
  transport.assertConfigured?.();
  // Freeze the first-submission timestamp BEFORE any network call. A crash leaves
  // a durable uncertain attempt and a bounded idempotency window, never a new key.
  const send=await transaction(async db=>{
    const locked=(await db.query("SELECT * FROM payment_notice_dispatch_jobs WHERE client_id=$1 AND id=$2 AND lease_token=$3 AND lease_until>NOW() AND status='sending' FOR UPDATE",[j.client_id,j.id,j.lease_token])).rows[0];
    if(!locked)return null;
    const v=await validateCurrent(db,j);
    const notice=(await db.query("SELECT status FROM package_payment_notices WHERE client_id=$1 AND id=$2",[j.client_id,j.notice_id])).rows[0];
    if(notice?.status!=='issued')throw error('Issued notice authority has changed.');
    const document=await storage.findBinary(db,j.client_id,j.document_id);
    if(!document||document.status!=='issued'||hashCanonicalJson(j.envelope)!==j.envelope_sha256||crypto.createHash('sha256').update(document.binary_data).digest('hex')!==j.envelope.attachmentSha256)throw error('Frozen dispatch evidence integrity check failed.');
    if(locked.window_started_at&&!withinRetryWindow(locked.window_started_at))throw error('Idempotency recovery window expired; provider verification required.');
    await db.query(`UPDATE payment_notice_dispatch_jobs SET first_submission_at=COALESCE(first_submission_at,NOW()),window_started_at=COALESCE(window_started_at,NOW()),attempts=attempts+1,revision_attempts=revision_attempts+1,submission_state='attempting' WHERE client_id=$1 AND id=$2`,[j.client_id,j.id]);
    await event(db,j,'submission_started',{attempt:Number(locked.attempts)+1,key:retryKey(j),actor:actor(v.auth)});
    return document.binary_data;
  });
  if(!send)return;
  if(!enabled()||suspended())throw error('Dispatch is suspended.');
  let result;
  try{result=await transport.send(j.envelope,send,retryKey(j));}
  catch(failure){
    await transaction(async db=>{
      const definitive=failure.definitive===true&&!j.uncertainty_seen;
      const status=definitive?(failure.httpStatus===400||failure.httpStatus===422?'failed':'rejected'):'uncertain';
      const reason=definitive?(failure.retryable?'Provider rate limit; bounded same-key retry scheduled':failure.message):'Provider submission outcome uncertain; same-key retry only within recovery window';
      const updated=await db.query(`UPDATE payment_notice_dispatch_jobs SET status=$4,reason=$5,submission_state=$6,
        uncertainty_seen=uncertainty_seen OR $7,available_at=NOW()+($8*INTERVAL '1 second'),lease_token=NULL,lease_until=NULL,updated_at=NOW()
        WHERE client_id=$1 AND id=$2 AND lease_token=$3 RETURNING id`,[j.client_id,j.id,j.lease_token,status,reason,definitive?'rejected':'uncertain',!definitive,failure.retryAfterSeconds||30]);
      if(updated.rowCount)await event(db,j,definitive?'provider_rejected':'submission_uncertain',{attempt:Number(j.attempts)+1,httpStatus:failure.httpStatus||null,providerCode:failure.providerCode||null,definitive,revision:j.envelope_revision});
    });return;
  }
  await transaction(async db=>{
    // An early webhook may have already stored acceptance; never overwrite it.
    const updated=await db.query("UPDATE payment_notice_dispatch_jobs SET status='accepted',submission_state='accepted',provider_id=$4,reason='Provider accepted; contractual service unverified',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE client_id=$1 AND id=$2 AND lease_token=$3 RETURNING id",[j.client_id,j.id,j.lease_token,result.id]);
    if(updated.rowCount)await event(db,j,'provider_accepted',{providerId:result.id});
  });
}
async function processOne({render,transport,signal,clientId=null}={}){
  if(!enabled()||suspended()||signal?.aborted)return false;
  // Completed preparations only. No retrospective scan/enrollment of approvals.
  await query(`UPDATE payment_notice_dispatch_jobs j SET status='exception',reason='Preparation failed; authorised manual recovery available',updated_at=NOW()
    FROM payment_notice_preparation_jobs p WHERE p.client_id=j.client_id AND p.instruction_id=j.instruction_id AND p.status='failed' AND j.status IN ('awaiting_preparation','awaiting_release')`);
  const j=await claim({query},clientId);if(!j)return false;
  try{if(j.status==='issuing')await publishIssue(j,{render,signal});else await sendEnvelope(j,transport||require('./noticeEmailTransport').resendTransport());}
  catch(e){await transaction(async db=>{
    const updated=await db.query("UPDATE payment_notice_dispatch_jobs SET status=CASE WHEN $5 THEN 'issue_failed' WHEN window_started_at IS NULL OR submission_state='rejected' THEN 'exception' ELSE 'uncertain' END,reason=$4,lease_token=NULL,lease_until=NULL,available_at=NOW()+INTERVAL '30 seconds',updated_at=NOW() WHERE client_id=$1 AND id=$2 AND lease_token=$3 RETURNING id",[j.client_id,j.id,j.lease_token,e.message,j.status==='issuing']);
    if(updated.rowCount)await event(db,j,'exception',{reason:e.message});
  });}return true;
}
async function webhook(raw,headers){
  const verified=require('./noticeEmailTransport').verifyWebhook(raw,headers,process.env.RESEND_WEBHOOK_SECRET);
  const e=verified.event;const id=e.data?.email_id;
  if(!id||!['email.sent','email.delivered','email.bounced','email.complained','email.failed','email.delivery_delayed'].includes(e.type))return {ok:true};
  // Unmatched early events are retried by the provider; do not acknowledge/drop them.
  return transaction(async db=>{
    const correlation=e.data?.tags?.buildlite_notice_job;
    const j=(await db.query('SELECT * FROM payment_notice_dispatch_jobs WHERE provider_id=$1 OR (id::text=$2 AND window_started_at IS NOT NULL AND provider_id IS NULL) FOR UPDATE',[id,correlation||null])).rows[0];
    if(!j)throw error('Dispatch correlation not yet available; retry webhook.',503);
    if(!j.provider_id){
      if(Number(e.data?.tags?.buildlite_notice_revision||1)!==Number(j.envelope_revision))throw error('Webhook envelope revision mismatch; provider evidence requires review.',409);
      if(e.data.from!==j.envelope.from || e.data.subject!==j.envelope.subject || !Array.isArray(e.data.to) || e.data.to.length!==1 || e.data.to[0]!==j.envelope.to)throw error('Webhook dispatch evidence mismatch.',400);
      await db.query("UPDATE payment_notice_dispatch_jobs SET status='accepted',submission_state='accepted',provider_id=$3,reason='Provider accepted; contractual service unverified',lease_token=NULL,lease_until=NULL,updated_at=NOW() WHERE client_id=$1 AND id=$2",[j.client_id,j.id,id]);
    }
    await event(db,j,e.type,{providerId:id,providerTimestamp:e.created_at||null,serviceVerified:false},verified.id);
    if(['email.bounced','email.complained','email.failed'].includes(e.type))await db.query("UPDATE payment_notice_dispatch_jobs SET status='failed',reason='Email failed or bounced; contractual service unverified',updated_at=NOW() WHERE client_id=$1 AND id=$2",[j.client_id,j.id]);
    return {ok:true};
  });
}
module.exports={recipientSnapshot,recipientForInstruction,withinRetryWindow,retryKey,enabled,suspended,actor,validatePolicy,senderVerified,configure,recipient,latestPolicy,policyForInstruction,enroll,deadlineState,authorityProblem,release,outbox,claim,processOne,webhook};
