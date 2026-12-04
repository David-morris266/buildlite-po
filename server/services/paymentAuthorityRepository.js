const { packageCodePresentation } = require('./contractAccountCostCodes'); // PO-001 Slice 7B: multi-code account presentation
const preparation = require('./paymentNoticePreparation');
const { evaluateApprovalNotice, compareNoticeDeadline } = require('./paymentApprovalNoticeEvaluation');
const { pool, query } = require('../db');
const { assertServicePermission } = require('../auth/authorization');
const { PERMISSIONS } = require('../auth/permissions');
const { noticeReadiness } = require('./paymentRulesV2');
const { toPence, fromPence } = require('./variationAccountAuthorityRepository');
const { CANONICAL_JSON_SHA256_V1, hashCanonicalJson, verifyJsonIntegrity } = require('./canonicalJsonIntegrity');
const { lockCertificateInTransaction } = require('./paymentCertificateRepository');
const { getCertificateForPackage } = require('./paymentCertificateRepository');
const { dateOnly } = require('./paymentCertificateTimetable');

const fail = (status, message) => ({ ok: false, status, message });
const money = value => fromPence(toPence(value));
const actor = auth => [auth.userId, auth.membershipId, auth.providerUserId, auth.displayName];
const clean = value => String(value ?? '').trim();
function requireActor(auth, permission) {
  assertServicePermission(auth, permission);
  if (!auth?.userId || !auth?.membershipId || !auth?.providerUserId) {
    const error = new Error('Authenticated BuildLite identity is required.'); error.status = 401; throw error;
  }
}

async function loadLockedFacts(db, clientId, certificateId, lock = false) {
  if(lock){const row=(await db.query('SELECT package_id FROM package_payment_certificates WHERE client_id=$1 AND id=$2',[clientId,certificateId])).rows[0];if(row)await require('./variationCertificationIntegrity').lockPackage(db,clientId,row.package_id);}
  const certificate = (await db.query(`SELECT c.*,p.development_name,p.supplier_label,p.cost_code,p.payload package_payload
    FROM package_payment_certificates c JOIN packages p ON p.id=c.package_id AND p.client_id=c.client_id
    WHERE c.client_id=$1 AND c.id=$2${lock ? ' FOR UPDATE OF c' : ''}`, [clientId, certificateId])).rows[0];
  if (!certificate) return null;
  const deadline = (await db.query(`SELECT * FROM package_payment_certificate_deadline_snapshots
    WHERE client_id=$1 AND certificate_id=$2 AND stage='locked' ORDER BY captured_at DESC LIMIT 1`, [clientId, certificateId])).rows[0] || null;
  const issued = async type => (await db.query(`SELECT s.*,to_jsonb(n)->>'automation_dispatch_id' automation_dispatch_id FROM package_payment_notice_snapshots s
    JOIN package_payment_notices n ON n.id=s.notice_id AND n.client_id=s.client_id
    WHERE s.client_id=$1 AND s.certificate_id=$2 AND s.notice_type=$3 AND s.stage='issued' AND n.status='issued'
    ORDER BY s.captured_at DESC LIMIT 1`, [clientId, certificateId, type])).rows[0] || null;
  const paymentNotice = await issued('payment_notice');
  const payLess = await issued('pay_less_notice');
  const intended = (await db.query(`SELECT * FROM package_intended_payment_decisions
    WHERE client_id=$1 AND certificate_id=$2 AND state='confirmed' ORDER BY decision_version DESC LIMIT 1`, [clientId, certificateId])).rows[0] || null;
  const assessments = (await db.query(`SELECT a.*,v.variation_reference,v.description FROM package_variation_account_certificate_assessments a
    JOIN package_variation_account_items v ON v.id=a.variation_account_item_id AND v.client_id=a.client_id
    WHERE a.client_id=$1 AND a.certificate_id=$2 AND a.status='locked' ORDER BY v.variation_reference,a.id`, [clientId, certificateId])).rows;
  const prior = (await db.query(`SELECT
      COALESCE(SUM(d.signed_cash_amount),0) cash,
      COALESCE((SELECT SUM(l.signed_new_commercial_authority)
        FROM payment_authority_decision_lines l
        WHERE l.client_id=$1 AND l.certificate_id=$2),0) commercial
    FROM payment_authority_decisions d
    WHERE d.client_id=$1 AND d.certificate_id=$2`, [clientId, certificateId])).rows[0];
  return { certificate, deadline, paymentNotice, payLess, intended, assessments,
    priorCash: money(prior.cash), priorCommercialAuthority: money(prior.commercial),
    readiness: noticeReadiness(deadline?.governing_terms_snapshot || {}) };
}

function conciseQueueReason(reasons = []) {
  if (reasons.some(reason => reason.includes('Pay Less'))) return 'Pay Less required';
  if (reasons.some(reason => reason.includes('unavailable') || reason.includes('indeterminate') || reason.includes('No Locked'))) return 'Source data incomplete';
  if (reasons.some(reason => reason.includes('Payment Notice'))) return 'Notice issue';
  return 'Needs review';
}

function frozenUnsupportedGross(certificate, lines = []) {
  const source = certificate?.payload?.sourceAuthoritySnapshot || {};
  const frozen = source.unapprovedCertifiedGross ?? source.unapproved_certified_gross;
  return frozen == null
    ? fromPence(lines.reduce((sum, line) => sum + toPence(line.unresolvedAmount), 0))
    : money(frozen);
}

function eligibility(facts) {
  const reasons = [];
  if (facts.certificate.status !== 'locked') reasons.push('Certificate is not Locked.');
  if (facts.readiness.state !== 'ready') reasons.push('Payment Notice authority is unavailable or indeterminate.');
  if (facts.readiness.mode !== 'certificate_as_payment_notice' && !facts.paymentNotice) reasons.push('An Issued Payment Notice is required.');
  const notifiedSum = facts.paymentNotice ? money(facts.paymentNotice.notified_sum) : money(facts.certificate.net_value);
  const intendedPayment = facts.intended ? money(facts.intended.intended_amount) : notifiedSum;
  if (toPence(intendedPayment) < toPence(notifiedSum) && facts.paymentNotice?.automation_dispatch_id) reasons.push('Pay Less cannot rely on an automatically issued notice without verified contractual service; specialist review is required.');
  if (toPence(intendedPayment) < toPence(notifiedSum) && !facts.payLess) reasons.push('A valid Issued Pay Less Notice is required for the reduced intended payment.');
  if (toPence(intendedPayment) === toPence(facts.priorCash)) reasons.push('Payment Authority cash is already fully granted.');
  return { noticeEvaluation: evaluateApprovalNotice(facts), eligible: reasons.length === 0, reasons, noticeMode: facts.readiness.mode, notifiedSum, intendedPayment, payLessReduction: fromPence(toPence(notifiedSum) - toPence(intendedPayment)) };
}

const APPROVAL_WARNING_DEFINITIONS = Object.freeze({
  payment_rules_unavailable: 'Governing payment-rule authority is unavailable or requires review.',
  payment_notice_configuration_unavailable: 'Payment Notice configuration is unavailable or requires review. The submitted payment timetable remains authoritative.',
  payment_notice_incomplete: 'The required Payment Notice has not been issued.',
  pay_less_incomplete: 'The intended payment is below the notified sum and the Pay Less process is incomplete.',
  final_payment_date_missing: 'The final payment date is unavailable.',
  cash_differs_from_payment_position: 'The proposed cash authority differs from the current notified or intended payment position.',
});

function combinedApprovalReadiness(facts) {
  const position = eligibility(facts);
  const warnings = [];
  if (facts.readiness.state !== 'ready') {
    const timetableIsAuthoritative = facts.deadline?.readiness === 'ready' && facts.deadline?.calculation_status === 'calculated' && facts.deadline?.governing_terms_snapshot;
    const code = timetableIsAuthoritative ? 'payment_notice_configuration_unavailable' : 'payment_rules_unavailable';
    warnings.push({ code, classification: 'process_warning', meaning: APPROVAL_WARNING_DEFINITIONS[code], underlyingState: facts.readiness.state || 'unavailable' });
  }
  if (facts.readiness.mode !== 'certificate_as_payment_notice' && !facts.paymentNotice) warnings.push({ code: 'payment_notice_incomplete', classification: 'process_warning', meaning: APPROVAL_WARNING_DEFINITIONS.payment_notice_incomplete, underlyingState: 'not_issued' });
  if (toPence(position.intendedPayment) < toPence(position.notifiedSum) && !facts.payLess) warnings.push({ code: 'pay_less_incomplete', classification: 'process_warning', meaning: APPROVAL_WARNING_DEFINITIONS.pay_less_incomplete, underlyingState: 'not_issued' });
  if (!facts.deadline?.final_date_for_payment) warnings.push({ code: 'final_payment_date_missing', classification: 'process_warning', meaning: APPROVAL_WARNING_DEFINITIONS.final_payment_date_missing, underlyingState: 'missing' });
  return { ...position, eligible: true, reasons: [], noticeMode: position.noticeMode || 'unavailable', warnings };
}

function approvalIssueEvidence(warnings, commercialExceptions, body, submittedVersion, lockedVersion, auth) {
  const supplied = new Map((body.warningAcknowledgements || []).map(item => [clean(item.code), item]));
  const expected = new Set(commercialExceptions.map(item => item.code));
  if (supplied.size !== (body.warningAcknowledgements || []).length) return fail(400, 'Warning acknowledgements must exactly match the current approval warnings.');
  if ([...supplied.keys()].some(code => !expected.has(code))) return fail(400, 'Warning acknowledgements must exactly match the current approval warnings.');
  if (commercialExceptions.some(warning => supplied.get(warning.code)?.acknowledged !== true)) return fail(409, 'Every commercial authority exception must be explicitly acknowledged.');
  const comment = clean(body.warningComment);
  if (commercialExceptions.length && !comment) return fail(400, 'A commercial authority exception comment is required.');
  const acknowledgedAt = new Date().toISOString();
  const processEvidence = warnings.map(warning => ({ ...warning, acknowledgementRequired: false }));
  const exceptionEvidence = commercialExceptions.map(warning => ({ ...warning, classification: 'commercial_exception', acknowledgementRequired: true, acknowledged: true, acknowledgementComment: comment,
    submittedCertificateVersion: Number(submittedVersion), lockedCertificateVersion: Number(lockedVersion), acknowledgedAt,
    approver: { userId: auth.userId, membershipId: auth.membershipId, providerUserId: auth.providerUserId, displayName: auth.displayName, roleKey: auth.roleKey } }));
  return { ok: true, evidence: [...processEvidence, ...exceptionEvidence] };
}

async function supportOptions(db, clientId, assessment, live = null) {
  const rows = (await db.query(`SELECT a.*,
    COALESCE((SELECT SUM(s.signed_substituted_amount) FROM package_variation_account_authority_substitutions s WHERE s.client_id=a.client_id AND s.predecessor_allocation_id=a.id),0) substituted,
    COALESCE((SELECT SUM(u.signed_applied_amount) FROM payment_authority_support_usages u WHERE u.client_id=a.client_id AND u.authority_allocation_id=a.id),0) used,
    COALESCE((SELECT SUM(ABS(r.signed_allocated_amount)) FROM package_variation_account_authority_allocations r WHERE r.client_id=a.client_id AND r.reverses_allocation_id=a.id),0) reversed
    FROM package_variation_account_authority_allocations a
    LEFT JOIN variation_order_lines vol ON vol.client_id=a.client_id AND vol.id=a.variation_order_line_id
    LEFT JOIN variation_orders vo ON vo.client_id=vol.client_id AND vo.id=vol.variation_order_id
    LEFT JOIN commercial_events ce ON ce.client_id=a.client_id AND ce.id=a.commercial_event_id
    WHERE a.client_id=$1 AND a.variation_account_item_id=$2 AND a.allocation_kind='authority' AND a.source_type IN('commercial_event','variation_order_line')
    AND ((a.source_type='commercial_event' AND ce.status IN('approved','includedInCertificate','closed')) OR
      (a.source_type='variation_order_line' AND vo.status='issued' AND vo.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM variation_orders successor WHERE successor.client_id=vo.client_id AND (successor.supersedes_id=vo.id OR successor.reverses_id=vo.id) AND successor.status='issued')))
    ORDER BY a.created_at,a.id`, [clientId, assessment.variation_account_item_id])).rows;
  const frozenSources=assessment.source_authority_snapshot?.authorityClassification?.supportingSources||[];
  const additionalCapacity=id=>{const now=(live?.supportingSources||[]).filter(s=>s.allocationId===id).reduce((sum,s)=>sum+toPence(s.appliedAmount),0),before=frozenSources.filter(s=>s.allocationId===id).reduce((sum,s)=>sum+toPence(s.appliedAmount),0);return Math.sign(now)===Math.sign(now-before)?Math.abs(now-before):0;};
  return rows.map(row => ({ id: row.id, sourceType: row.source_type, reference: row.source_reference_snapshot,
    availableAmount: fromPence(Math.sign(toPence(row.signed_allocated_amount))*Math.max(0,Math.abs(toPence(row.signed_allocated_amount))-(Math.abs(toPence(row.substituted))+Math.abs(toPence(row.used))+Math.abs(toPence(row.reversed))))) }))
    .map(row=>live?{...row,availableAmount:fromPence(Math.sign(toPence(row.availableAmount))*Math.min(Math.abs(toPence(row.availableAmount)),additionalCapacity(row.id)))}:row)
    .filter(row => toPence(row.availableAmount) !== 0);
}
async function priorResolved(db,clientId,assessmentId){const row=(await db.query(`SELECT
 COALESCE((SELECT SUM(signed_new_commercial_authority) FROM payment_authority_decision_lines WHERE client_id=$1 AND assessment_id=$2),0) new_authority,
 COALESCE((SELECT SUM(u.signed_applied_amount) FROM payment_authority_support_usages u JOIN payment_authority_decision_lines l ON l.id=u.decision_line_id AND l.client_id=u.client_id WHERE u.client_id=$1 AND l.assessment_id=$2),0) support`,[clientId,assessmentId])).rows[0];return toPence(row.new_authority)+toPence(row.support);}

async function listQueue(clientId, auth) {
  requireActor(auth, PERMISSIONS.PAYMENT_APPROVAL_RUN_VIEW);
  const certificates = (await query(`SELECT c.id,c.package_id,c.status FROM package_payment_certificates c
    WHERE c.client_id=$1 AND (c.status='submitted' OR EXISTS(SELECT 1 FROM payment_authority_decisions d WHERE d.client_id=c.client_id AND d.certificate_id=c.id))
    ORDER BY COALESCE(c.submitted_at,c.approved_at),c.id`, [clientId])).rows;
  const items = [];
  for (const { id,package_id:packageId,status } of certificates) {
    if(status==='submitted'){
      const preview=await getCertificateForPackage(clientId,packageId,id);
      if(!preview.ok)continue;
      const document=preview.certificate,totals=document.totals,sourceAuthority=document.sourceAuthority||{},application=document.submissionApplicationSnapshot||{};
      const raw=(await query(`SELECT c.*,p.development_name,p.supplier_label,p.cost_code,p.payload package_payload FROM package_payment_certificates c JOIN packages p ON p.id=c.package_id AND p.client_id=c.client_id WHERE c.client_id=$1 AND c.id=$2`,[clientId,id])).rows[0];
      const deadline=(await query(`SELECT * FROM package_payment_certificate_deadline_snapshots WHERE client_id=$1 AND certificate_id=$2 AND stage='submission' ORDER BY captured_at DESC LIMIT 1`,[clientId,id])).rows[0]||null;
      const issued=async type=>(await query(`SELECT s.* FROM package_payment_notice_snapshots s JOIN package_payment_notices n ON n.id=s.notice_id AND n.client_id=s.client_id WHERE s.client_id=$1 AND s.certificate_id=$2 AND s.notice_type=$3 AND s.stage='issued' AND n.status='issued' ORDER BY s.captured_at DESC LIMIT 1`,[clientId,id,type])).rows[0]||null;
      const paymentNotice=await issued('payment_notice'),payLess=await issued('pay_less_notice');
      const intended=(await query(`SELECT * FROM package_intended_payment_decisions WHERE client_id=$1 AND certificate_id=$2 AND state='confirmed' ORDER BY decision_version DESC LIMIT 1`,[clientId,id])).rows[0]||null;
      const assessments=(await query(`SELECT a.*,v.variation_reference,v.description FROM package_variation_account_certificate_assessments a JOIN package_variation_account_items v ON v.id=a.variation_account_item_id AND v.client_id=a.client_id WHERE a.client_id=$1 AND a.certificate_id=$2 AND a.status='draft' ORDER BY v.variation_reference,a.id`,[clientId,id])).rows;
      const facts={certificate:{...raw,status:'locked',net_value:totals?.netPayment||0},deadline,paymentNotice,payLess,intended,assessments,priorCash:0,priorCommercialAuthority:0,readiness:noticeReadiness(deadline?.governing_terms_snapshot||{})};
      const ready=combinedApprovalReadiness(facts),hardBlockers=[];
      ready.noticeEvaluation=evaluateApprovalNotice({...facts,certificate:{...facts.certificate,net_value:totals?.netPayment ?? null}},auth);
      if(!totals)hardBlockers.push('Authoritative certificate calculation is unavailable.');
      const evidence=sourceAuthority.evidence?.variationAssessments||[];
      const lines=[];
      for(const assessment of assessments){const snapshot=evidence.find(item=>item.id===assessment.id)||{};lines.push({assessmentId:assessment.id,variationAccountItemId:assessment.variation_account_item_id,reference:assessment.variation_reference,description:assessment.description,assessment:money(assessment.signed_current_assessment),appliedPriorAuthority:money(snapshot.priorAuthority||0),supportingSources:snapshot.authorityClassification?.supportingSources||[],authorityEnvelope:money(snapshot.authorityClassification?.effectiveRecognisedAuthority||snapshot.priorAuthority||0),unapprovedAtLock:money(snapshot.unapprovedAmount||0),previouslyResolved:0,unresolvedAmount:money(snapshot.unapprovedAmount||0),existingSupportOptions:await supportOptions({query},clientId,{...assessment,source_authority_snapshot:snapshot},snapshot.authorityClassification||{supportingSources:[]})});}
      const unsupported=money(sourceAuthority.unapprovedCertifiedGross||0),notified=paymentNotice?money(paymentNotice.notified_sum):money(totals?.netPayment||0),intendedPayment=intended?money(intended.intended_amount):notified;
      items.push({id,certificateId:id,packageId,certificateVersion:Number(document.version),certificateNumber:Number(document.certificateNumber),development:raw.development_name,subcontractor:raw.supplier_label,packageTrade:raw.package_payload?.description||await packageCodePresentation({query},clientId,packageId,raw.cost_code),costCode:raw.cost_code,dueDate:dateOnly(deadline?.due_date),paymentNoticeDeadline:dateOnly(deadline?.payment_notice_deadline),payLessDeadline:dateOnly(deadline?.pay_less_notice_deadline),finalPaymentDate:dateOnly(deadline?.final_date_for_payment),submittedBy:document.submittedBy,submittedAt:document.submittedAt,contractorApplication:money(application.comparison?.applicationCurrentGross??application.application?.currentPeriodGrossClaimed??0),applicationDifference:money(application.comparison?.difference??0),orderedWorks:money(sourceAuthority.orderedWorkGross??totals?.matrixGrossThisCertificate??0),variations:money(sourceAuthority.variationAssessmentGross??assessments.reduce((sum,item)=>sum+Number(item.signed_current_assessment||0),0)),otherAssessed:money(sourceAuthority.paymentDiscoveredGross||0),appliedPriorAuthority:fromPence(lines.reduce((sum,line)=>sum+toPence(line.appliedPriorAuthority),0)),gross:money(totals?.grossWorksThisCertificate||0),retention:money(totals?.retention||0),recoveries:money(totals?.recoveryDeductionSigned||0),vat:money(totals?.vat||0),net:money(totals?.netPayment||0),notifiedSum:notified,intendedPayment,payLessReduction:fromPence(toPence(notified)-toPence(intendedPayment)),unapprovedAtLock:unsupported,newCommercialAuthorityProposed:unsupported,cashAmountProposed:intendedPayment,priorCashAuthority:0,releaseStatus:'not_released',workflowState:'awaiting_approval',statusSummary:hardBlockers.length?'Approval blocked':ready.warnings.length?`${ready.warnings.length} warning${ready.warnings.length===1?'':'s'}`:'Awaiting Approval',eligible:hardBlockers.length===0,warnings:ready.warnings,hardBlockers,reasons:hardBlockers,noticeEvaluation:ready.noticeEvaluation,lines});
      continue;
    }
    const facts = await loadLockedFacts({ query }, clientId, id);
    const ready = eligibility(facts);
    ready.noticeEvaluation = evaluateApprovalNotice(facts,auth);
    const authorityDecision = (await query(`SELECT d.id,d.run_id,r.run_reference,d.signed_cash_amount,d.reason,d.certificate_version,
      d.approved_by_user_id,d.approved_by_membership_id,d.approved_by_provider_user_id,d.approved_by_display_name,d.approved_role_key,d.approved_at,
      COALESCE((SELECT SUM(i.signed_released_cash) FROM payment_release_items i
        WHERE i.client_id=d.client_id AND i.payment_authority_decision_id=d.id),0) released_cash,
      (SELECT i.external_status FROM payment_release_items i
        WHERE i.client_id=d.client_id AND i.payment_authority_decision_id=d.id ORDER BY i.created_at DESC,i.id DESC LIMIT 1) external_status
      FROM payment_authority_decisions d JOIN payment_authority_runs r ON r.id=d.run_id AND r.client_id=d.client_id
      WHERE d.client_id=$1 AND d.certificate_id=$2 AND d.decision_kind='authority' ORDER BY d.approved_at DESC,d.id DESC LIMIT 1`,[clientId,id])).rows[0]||null;
    const exceptionalRows=(await query(`SELECT l.assessment_id,l.variation_account_item_id,l.signed_unapproved_at_lock,l.signed_new_commercial_authority,l.basis,
      d.id decision_id,d.run_id,d.approved_by_user_id,d.approved_by_membership_id,d.approved_by_provider_user_id,d.approved_by_display_name,d.approved_role_key,d.approved_at,
      r.run_reference,a.id authority_allocation_id,a.source_type,a.source_reference_snapshot,
      COALESCE((SELECT SUM(ABS(reversal.signed_allocated_amount)) FROM package_variation_account_authority_allocations reversal
        WHERE reversal.client_id=a.client_id AND reversal.reverses_allocation_id=a.id AND reversal.allocation_kind='reversal'),0) reversed_amount,
      COALESCE((SELECT SUM(ABS(retirement.signed_allocated_amount)) FROM package_variation_account_authority_allocations retirement WHERE retirement.client_id=a.client_id AND retirement.reverses_allocation_id=a.id AND retirement.allocation_kind='credit_retirement'),0) retired_amount
      FROM payment_authority_decision_lines l
      JOIN payment_authority_decisions d ON d.id=l.decision_id AND d.client_id=l.client_id AND d.decision_kind='authority'
      JOIN payment_authority_runs r ON r.id=d.run_id AND r.client_id=d.client_id
      LEFT JOIN package_variation_account_authority_allocations a ON a.client_id=l.client_id AND a.payment_authority_decision_line_id=l.id AND a.allocation_kind='authority'
      WHERE l.client_id=$1 AND l.certificate_id=$2 AND l.signed_new_commercial_authority<>0 ORDER BY d.approved_at,d.id,l.id`,[clientId,id])).rows;
    const currentAssessments=await require('./variationAccountCertificateAssessmentRepository').listAssessments(clientId,facts.certificate.package_id,facts.certificate.id);
    const liveClassifications=await require('./variationAccountCertificateAuthority').loadVariationAssessmentAuthority(clientId,facts.certificate.package_id,facts.certificate.id,currentAssessments);
    const exceptionalByAssessment=exceptionalRows.reduce((map,row)=>{const granted=money(row.signed_new_commercial_authority),reversed=money(row.reversed_amount),retired=money(row.retired_amount),remaining=fromPence(toPence(granted)-Math.sign(toPence(granted))*(Math.abs(toPence(reversed))+Math.abs(toPence(retired))));const decision={decisionId:row.decision_id,runId:row.run_id,runReference:row.run_reference,authorityAllocationId:row.authority_allocation_id,sourceType:row.source_type,sourceReference:row.source_reference_snapshot,unsupportedAtSubmission:money(row.signed_unapproved_at_lock),authorityGranted:granted,reversedAmount:reversed,creditRetiredAmount:retired,activeAuthority:remaining,status:toPence(retired)?(toPence(remaining)?'partially_retired':'retired'):toPence(reversed)===0?'active':Math.abs(toPence(reversed))>=Math.abs(toPence(granted))?'reversed':'partially_reversed',reason:row.basis,approvedBy:{userId:row.approved_by_user_id,membershipId:row.approved_by_membership_id,providerUserId:row.approved_by_provider_user_id,displayName:row.approved_by_display_name,roleKey:row.approved_role_key},approvedAt:row.approved_at};if(!map.has(row.assessment_id))map.set(row.assessment_id,[]);map.get(row.assessment_id).push(decision);return map;},new Map());
    const lines = [];
    for (const assessment of facts.assessments) {
      const snapshot = assessment.source_authority_snapshot || {};
      const resolved=await priorResolved({query},clientId,assessment.id);lines.push({ assessmentId: assessment.id, variationAccountItemId: assessment.variation_account_item_id,
        reference: assessment.variation_reference, description: assessment.description,
        assessment: money(assessment.signed_current_assessment), appliedPriorAuthority: money(snapshot.priorAuthority || 0),
        supportingSources: snapshot.authorityClassification?.supportingSources || [],
        authorityEnvelope: money(snapshot.authorityClassification?.effectiveRecognisedAuthority || snapshot.priorAuthority || 0),
        unapprovedAtLock: money(snapshot.unapprovedAmount || 0),previouslyResolved:fromPence(resolved),unresolvedAmount:fromPence(toPence(snapshot.unapprovedAmount||0)-resolved),
        exceptionalAuthorityDecisions: exceptionalByAssessment.get(assessment.id)||[],
        existingSupportOptions: await supportOptions({ query }, clientId, assessment, liveClassifications.get(assessment.id)) });
    }
    const sourceAuthority = facts.certificate.payload?.sourceAuthoritySnapshot || {};
    const application = facts.certificate.payload?.lockedApplicationSnapshot || {};
    const unapprovedAtLock = frozenUnsupportedGross(facts.certificate, lines);
    const appliedPriorAuthority = fromPence(lines.reduce((sum, line) => sum + toPence(line.appliedPriorAuthority), 0));
    const workflowState = 'authorised';
    items.push({ id, certificateId: id, certificateVersion: Number(facts.certificate.version), certificateNumber: Number(facts.certificate.certificate_number),
      development: facts.certificate.development_name, subcontractor: facts.certificate.supplier_label,
      packageTrade: facts.certificate.package_payload?.description || await packageCodePresentation({ query }, clientId, facts.certificate.package_id, facts.certificate.cost_code), costCode: facts.certificate.cost_code,
      dueDate: dateOnly(facts.deadline?.due_date), paymentNoticeDeadline: dateOnly(facts.deadline?.payment_notice_deadline),
      payLessDeadline: dateOnly(facts.deadline?.pay_less_notice_deadline), finalPaymentDate: dateOnly(facts.deadline?.final_date_for_payment),
      submittedBy: facts.certificate.submitted_by || null, submittedAt: facts.certificate.submitted_at || null,
      approvedBy: facts.certificate.approved_by || null, approvedAt: facts.certificate.approved_at || null,
      contractorApplication: money(application.comparison?.applicationCurrentGross ?? application.application?.currentPeriodGrossClaimed ?? 0),
      applicationDifference: money(application.comparison?.difference ?? 0),
      orderedWorks: money(sourceAuthority.orderedWorkGross ?? sourceAuthority.ordered_work_gross ?? facts.certificate.matrix_gross),
      variations: money(sourceAuthority.variationAssessmentGross ?? facts.assessments.reduce((sum, assessment) => sum + Number(assessment.signed_current_assessment || 0), 0)),
      otherAssessed: money(sourceAuthority.paymentDiscoveredGross ?? sourceAuthority.payment_discovered_gross ?? 0),
      appliedPriorAuthority, gross: money(facts.certificate.gross_value),
      retention: money(facts.certificate.retention), recoveries: money(facts.certificate.recovery_signed), vat: money(facts.certificate.vat), net: money(facts.certificate.net_value),
      priorCashAuthority: facts.priorCash, authorisedCashAmount: facts.priorCash,
      authorisedNewCommercialAuthority: facts.priorCommercialAuthority, unapprovedAtLock,
      newCommercialAuthorityProposed: unapprovedAtLock,
      cashAmountProposed: fromPence(toPence(ready.intendedPayment) - toPence(facts.priorCash)),
      releaseStatus: toPence(authorityDecision?.released_cash) ? 'released' : 'ready_for_finance',
      externalStatus: authorityDecision?.external_status || null,
      workflowState, statusSummary: 'Payment Authorised', paymentAuthority:authorityDecision?{decisionId:authorityDecision.id,runId:authorityDecision.run_id,runReference:authorityDecision.run_reference,authorisedCash:money(authorityDecision.signed_cash_amount),reason:authorityDecision.reason,certificateVersion:Number(authorityDecision.certificate_version),approvedBy:{userId:authorityDecision.approved_by_user_id,membershipId:authorityDecision.approved_by_membership_id,providerUserId:authorityDecision.approved_by_provider_user_id,displayName:authorityDecision.approved_by_display_name,roleKey:authorityDecision.approved_role_key},approvedAt:authorityDecision.approved_at}:null,
      severity: workflowState, ...ready, lines });
  }
  if(preparation.enabled())for(const item of items){
    const deadline=(await query(`SELECT * FROM package_payment_certificate_deadline_snapshots WHERE client_id=$1 AND certificate_id=$2 ORDER BY CASE WHEN stage='locked' THEN 0 ELSE 1 END,captured_at DESC LIMIT 1`,[clientId,item.id])).rows[0];
    const c=(await query('SELECT * FROM package_payment_certificates WHERE client_id=$1 AND id=$2',[clientId,item.id])).rows[0];
    const preview={...c,status:'locked',gross_value:item.gross,retention:item.retention,recovery_signed:item.recoveries,vat:item.vat,net_value:item.net,payload:{...c.payload,lockedGoverningTermsSnapshot:c.payload?.lockedGoverningTermsSnapshot||c.payload?.submissionGoverningTermsSnapshot}};
    item.noticePreparationOffer=await preparation.evaluateForApproval({query},clientId,{certificate:preview,deadline,paymentNotice:item.noticeEvaluation.paymentNotice,intended:item.noticeEvaluation.type==='pay_less_notice'?{intended_amount:item.intendedPayment}:null},auth,true);
    const decision=(await query("SELECT id FROM payment_authority_decisions WHERE client_id=$1 AND certificate_id=$2 AND decision_kind='authority' ORDER BY approved_at DESC LIMIT 1",[clientId,item.id])).rows[0];
    item.noticePreparation=decision?await preparation.resultForDecision({query},clientId,decision.id):null;
  }
  const rank = { awaiting_approval: 0, authorised: 1 };
  return items.sort((a, b) => (rank[a.workflowState] - rank[b.workflowState])
    || compareNoticeDeadline(a,b)
    || String(a.finalPaymentDate || '9999').localeCompare(String(b.finalPaymentDate || '9999'))
    || Math.abs(b.unapprovedAtLock) - Math.abs(a.unapprovedAtLock));
}

async function approveRun(clientId, body, auth) {
  requireActor(auth, PERMISSIONS.PAYMENT_AUTHORITY_APPROVE);
  const inputs=body.decisions||[], runKey=clean(body.idempotencyKey);
  if(!runKey||!inputs.length)return fail(400,'Run idempotency key and at least one decision are required.');
  const db=await pool.connect();
  try{
    let run=(await db.query('SELECT * FROM payment_authority_runs WHERE client_id=$1 AND idempotency_key=$2',[clientId,runKey])).rows[0];
    if(run&&run.status!=='draft')return {ok:true,status:200,runId:run.id,runStatus:run.status,results:run.summary?.results||[],idempotent:true};
    if(!run){run=(await db.query(`INSERT INTO payment_authority_runs(client_id,run_reference,idempotency_key,created_by_user_id,
      created_by_membership_id,created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT(client_id,idempotency_key) DO NOTHING RETURNING *`,[clientId,clean(body.reference)||`PAR-${Date.now()}`,runKey,...actor(auth)])).rows[0];
      if(!run)run=(await db.query('SELECT * FROM payment_authority_runs WHERE client_id=$1 AND idempotency_key=$2',[clientId,runKey])).rows[0];
      else await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,'run_created','{}',$3,$4,$5,$6)`,[clientId,run.id,...actor(auth)]);}
    const results=[];
    for(const input of inputs){
      try{await db.query('BEGIN');const result=await approveDecision(db,clientId,run.id,input,auth);if(!result.ok)throw Object.assign(new Error(result.message),{status:result.status});await db.query('COMMIT');results.push({certificateId:input.certificateId,...result});}
      catch(error){await db.query('ROLLBACK');results.push({certificateId:input.certificateId,ok:false,status:error.status||500,message:error.message});await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,'row_failed',$3,$4,$5,$6,$7)`,[clientId,run.id,JSON.stringify({certificateId:input.certificateId,message:error.message}),...actor(auth)]);}
    }
    const runStatus=results.every(result=>result.ok)?'completed':'completed_with_exceptions';
    await db.query(`UPDATE payment_authority_runs SET status=$3,summary=$4,completed_at=NOW() WHERE client_id=$1 AND id=$2 AND status='draft'`,[clientId,run.id,runStatus,JSON.stringify({results})]);
    await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,'run_completed',$3,$4,$5,$6,$7)`,[clientId,run.id,JSON.stringify({runStatus,results}),...actor(auth)]);
    return {ok:true,status:200,runId:run.id,runStatus,results};
  }finally{db.release();}
}

async function reverseDecision(clientId,decisionId,body,auth){
  requireActor(auth,PERMISSIONS.PAYMENT_AUTHORITY_REVERSE);
  const reason=clean(body.reason),key=clean(body.idempotencyKey);if(!reason||!key)return fail(400,'Reversal reason and idempotency key are required.');
  const db=await pool.connect();try{await db.query('BEGIN');
    const integrityPackage=(await db.query('SELECT package_id FROM payment_authority_decisions WHERE client_id=$1 AND id=$2',[clientId,decisionId])).rows[0];
    if(integrityPackage)await require('./variationCertificationIntegrity').lockPackage(db,clientId,integrityPackage.package_id);
    const original=(await db.query(`SELECT * FROM payment_authority_decisions WHERE client_id=$1 AND id=$2 AND decision_kind='authority' FOR UPDATE`,[clientId,decisionId])).rows[0];
    if(!original){await db.query('ROLLBACK');return fail(404,'Original Payment Authority not found.');}
    if((await db.query(`SELECT 1 FROM package_variation_account_authority_allocations r LEFT JOIN package_variation_account_certificate_assessments credit ON credit.client_id=r.client_id AND credit.id=r.credit_assessment_id LEFT JOIN payment_authority_decisions credit_cash ON credit_cash.client_id=credit.client_id AND credit_cash.certificate_id=credit.certificate_id LEFT JOIN package_variation_account_authority_allocations origin ON origin.client_id=r.client_id AND origin.id=r.reverses_allocation_id LEFT JOIN payment_authority_decision_lines old ON old.client_id=origin.client_id AND old.id=origin.payment_authority_decision_line_id WHERE r.client_id=$1 AND r.allocation_kind='credit_retirement' AND (credit_cash.id=$2 OR old.decision_id=$2) LIMIT 1`,[clientId,decisionId])).rowCount){await db.query('ROLLBACK');return fail(409,'Payment Authority has credit retirement evidence. A governed commercial unwind is required before reversing this cash decision.');}
    if((await db.query('SELECT 1 FROM package_variation_account_authority_substitutions s JOIN package_variation_account_authority_allocations a ON a.client_id=s.client_id AND a.id=s.predecessor_allocation_id JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=a.payment_authority_decision_line_id WHERE s.client_id=$1 AND l.decision_id=$2 LIMIT 1',[clientId,decisionId])).rowCount){await db.query('ROLLBACK');return fail(409,'Payment Authority has been formalised. Commercial review is required before reversing cash and commercial authority together.');}
    if((await db.query('SELECT 1 FROM payment_authority_decisions WHERE client_id=$1 AND reverses_decision_id=$2',[clientId,decisionId])).rows[0]){await db.query('ROLLBACK');return fail(409,'Payment Authority has already been reversed.');}
    const run=(await db.query(`INSERT INTO payment_authority_runs(client_id,run_reference,idempotency_key,status,summary,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name,completed_at) VALUES($1,$2,$3,'completed','{}',$4,$5,$6,$7,NOW()) RETURNING *`,[clientId,`PAR-REV-${Date.now()}`,`run:${key}`,...actor(auth)])).rows[0];
    const reversalSnapshot=original.source_snapshot;
    const reversal=(await db.query(`INSERT INTO payment_authority_decisions(client_id,run_id,development_id,package_id,certificate_id,certificate_version,decision_kind,reverses_decision_id,signed_cash_amount,certified_gross,retention,recoveries,vat,certificate_net,notified_sum,intended_payment,pay_less_reduction,final_payment_date,intended_payment_decision_id,intended_payment_decision_version,payment_notice_snapshot_id,pay_less_snapshot_id,deadline_snapshot_id,notice_mode,reason,source_snapshot,source_snapshot_sha256,source_snapshot_hash_scheme,idempotency_key,approved_by_user_id,approved_by_membership_id,approved_by_provider_user_id,approved_by_display_name,approved_role_key)
      SELECT client_id,$3,development_id,package_id,certificate_id,certificate_version,'reversal',id,-signed_cash_amount,certified_gross,retention,recoveries,vat,certificate_net,notified_sum,intended_payment,pay_less_reduction,final_payment_date,intended_payment_decision_id,intended_payment_decision_version,payment_notice_snapshot_id,pay_less_snapshot_id,deadline_snapshot_id,notice_mode,$4,source_snapshot,$5,$6,$7,$8,$9,$10,$11,$12 FROM payment_authority_decisions WHERE id=$2 AND client_id=$1 RETURNING *`,[clientId,decisionId,run.id,reason,hashCanonicalJson(reversalSnapshot),CANONICAL_JSON_SHA256_V1,key,...actor(auth),auth.roleKey])).rows[0];
    const lines=(await db.query('SELECT * FROM payment_authority_decision_lines WHERE client_id=$1 AND decision_id=$2',[clientId,decisionId])).rows;
    for(const old of lines){const line=(await db.query(`INSERT INTO payment_authority_decision_lines(client_id,decision_id,package_id,certificate_id,variation_account_item_id,assessment_id,signed_assessment,signed_unapproved_at_lock,signed_existing_support,signed_unresolved_amount,signed_new_commercial_authority,basis,source_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,0,0,$9,$10,$11) RETURNING *`,[clientId,reversal.id,old.package_id,old.certificate_id,old.variation_account_item_id,old.assessment_id,old.signed_assessment,old.signed_unapproved_at_lock,-Number(old.signed_new_commercial_authority),reason,old.source_snapshot])).rows[0];
      const allocation=(await db.query(`SELECT * FROM package_variation_account_authority_allocations WHERE client_id=$1 AND payment_authority_decision_line_id=$2 AND allocation_kind='authority'`,[clientId,old.id])).rows[0];
      if(allocation)await db.query(`INSERT INTO package_variation_account_authority_allocations(client_id,development_id,package_id,variation_account_item_id,source_type,future_source_id,payment_authority_decision_line_id,signed_allocated_amount,allocation_kind,reverses_allocation_id,reason,source_status_snapshot,source_value_snapshot,source_reference_snapshot,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,'payment_authority',$5::text,$5::uuid,$6,'reversal',$7,$8,'reversed',$6,$9,$10,$11,$12,$13)`,[clientId,original.development_id,old.package_id,old.variation_account_item_id,line.id,-Number(old.signed_new_commercial_authority),allocation.id,reason,allocation.source_reference_snapshot,...actor(auth)]);}
    await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,decision_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,'reversed',$4,$5,$6,$7,$8)`,[clientId,run.id,reversal.id,JSON.stringify({reversesDecisionId:decisionId}),...actor(auth)]);
    await db.query('COMMIT');return {ok:true,status:201,decisionId:reversal.id};
  }catch(error){await db.query('ROLLBACK');if(error.code==='23505')return fail(409,'Duplicate reversal request.');throw error;}finally{db.release();}
}

async function approveDecision(db, clientId, runId, input, auth, options = {}) {
  const facts = await loadLockedFacts(db, clientId, input.certificateId, true);
  if (!facts) return fail(404, 'Certificate not found.');
  let ready = options.readiness || eligibility(facts);
  const plan = preparation.enabled() ? await preparation.evaluateForApproval(db,clientId,facts,auth,input.confirmNoticePreparation) : null;
  if(plan?.outcome==='prepare' && input.noticePreparationDisclosureHash!==plan.disclosureHash)
    return fail(409,'Notice preparation disclosure changed or is missing. Refresh Payment Approval before confirming.');
  if (plan?.outcome === 'prepare' && !ready.eligible) {
    const remaining = ready.reasons.filter(reason => reason !== 'An Issued Payment Notice is required.');
    ready = {...ready,eligible:remaining.length===0,reasons:remaining};
  }
  if (Number(input.certificateVersion) !== Number(facts.certificate.version)) return fail(409, 'Certificate version changed; refresh the Approval Run.');
  const reason = clean(input.reason), key = clean(input.idempotencyKey);
  if (!reason || !key) return fail(400, 'Approval reason and idempotency key are required.');
  const duplicate = (await db.query('SELECT id,certificate_id,package_id FROM payment_authority_decisions WHERE client_id=$1 AND idempotency_key=$2', [clientId, key])).rows[0];
  if (duplicate) {
    if(duplicate.certificate_id!==input.certificateId || (input.packageId && duplicate.package_id!==input.packageId))return fail(409,'Idempotency key belongs to another certificate/package.');
    return {ok:true,status:200,decisionId:duplicate.id,idempotent:true,...(preparation.enabled()?{noticePreparation:await preparation.resultForDecision(db,clientId,duplicate.id)}:{})};
  }
  const history=await require('./variationCertificationIntegrity').loadPositions(db,clientId,facts.certificate.package_id);
  const currentAssessments=await require('./variationAccountCertificateAssessmentRepository').listAssessments(clientId,facts.certificate.package_id,facts.certificate.id,db,history);
  try{await require('./variationCertificationIntegrity').validateCertificate(db,clientId,facts.certificate.package_id,facts.certificate,currentAssessments,history);}catch(error){if(error.status)return fail(error.status,error.message);throw error;}
  const currentAuthority=await require('./variationAccountCertificateAuthority').loadVariationAssessmentAuthority(clientId,facts.certificate.package_id,facts.certificate.id,currentAssessments,db,history);
  for(const assessment of facts.assessments){const live=currentAuthority.get(assessment.id);if(live?.creditConflict)return fail(409,live.creditConflict);const frozen=assessment.source_authority_snapshot||{};if(!live||Math.abs(toPence(live.priorAuthority))<Math.abs(toPence(frozen.priorAuthority)))return fail(409,'Variation authority changed since certificate lock. Commercial reconciliation is required before Payment Authority.');}
  if (!ready.eligible) return fail(409, ready.reasons.join(' '));
  const cash = toPence(input.cashAmount), remainingCash = toPence(ready.intendedPayment) - toPence(facts.priorCash);
  if (!cash || Math.sign(cash) !== Math.sign(remainingCash) || Math.abs(cash) > Math.abs(remainingCash)) return fail(409, 'Cash authority exceeds the unresolved intended payment.');
  const requested = new Map((input.lines || []).map(line => [line.assessmentId, line]));
  const frozen = [];
  for (const assessment of facts.assessments) {
    const line = requested.get(assessment.id), snapshot = assessment.source_authority_snapshot || {};
    if (!line) return fail(400, 'Every Locked VA assessment requires an explicit decision line.');
    const unapproved = toPence(snapshot.unapprovedAmount || 0)-(await priorResolved(db,clientId,assessment.id)), options = await supportOptions(db, clientId, assessment, currentAuthority.get(assessment.id)), supports = [];
    let supported = 0;const selectedSupport=new Set();
    for (const usage of line.supportUsages || []) {
      const source = options.find(option => option.id === usage.allocationId), amount = toPence(usage.amount);
      if (selectedSupport.has(usage.allocationId))return fail(409,'The same support allocation cannot be selected twice.');selectedSupport.add(usage.allocationId);
      if (!source || !amount || Math.sign(amount) !== Math.sign(unapproved) || Math.abs(amount) > Math.abs(toPence(source.availableAmount))) return fail(409, 'Existing CE/VO support is invalid or exceeds available authority.');
      supported += amount; supports.push({ source, amount: fromPence(amount) });
    }
    const frozenPrior=toPence(snapshot.priorAuthority),livePrior=toPence(currentAuthority.get(assessment.id)?.priorAuthority);
    const additionalPrior=Math.sign(livePrior)===Math.sign(unapproved)?Math.max(0,Math.abs(livePrior)-Math.abs(frozenPrior)):0;
    if(Math.abs(supported)>additionalPrior)return fail(409,'Existing support has already been consumed by certification or is not newly available for this locked assessment.');
    const newly = toPence(line.newCommercialAuthority);
    const live=currentAuthority.get(assessment.id);
    const exceptionalDecision = clean(line.exceptionalAuthorityDecision);
    const exceptionalReason = clean(line.exceptionalAuthorityReason);
    if (unapproved && exceptionalDecision !== 'approve') return fail(400, 'Each unsupported VA assessment requires an explicit exceptional-authority decision.');
    if (newly && !exceptionalReason) return fail(400, 'A human commercial reason is required for exceptional authority.');
    if ((supported && Math.sign(supported)!==Math.sign(unapproved)) || (newly && Math.sign(newly)!==Math.sign(unapproved))) return fail(409, 'Authority sign must match the locked assessment.');
    if (Math.abs(supported + newly) > Math.abs(unapproved)) return fail(409, 'Support plus new Payment Authority exceeds the locked unapproved assessment.');
    if(live&&Math.abs(newly)>Math.abs(toPence(live.unapprovedAmount)))return fail(409,'New Payment Authority exceeds the currently unsupported assessment. Refresh and use existing formal support where applicable.');
    const basis = newly ? exceptionalReason : clean(line.basis);
    if (!basis) return fail(400, 'Each VA decision line requires a basis.');
    if(newly)await require('./paymentAuthorityCreditRetirement').assertNoUnretiredLegacyCredit(db,clientId,facts.certificate,assessment);
    const creditRetirements=snapshot.authorityClassification?.creditRetirements||[];
    frozen.push({ assessment, snapshot, unapproved, supported, newly, supports, basis, creditRetirements, exceptionalDecision: exceptionalDecision || null, exceptionalReason: exceptionalReason || null });
  }
  const sourceSnapshot = { certificateId: facts.certificate.id, certificateVersion: Number(facts.certificate.version), noticeMode: ready.noticeMode,
    deadlineSnapshotId: facts.deadline?.id || null, paymentNoticeSnapshotId: facts.paymentNotice?.id || null, payLessSnapshotId: facts.payLess?.id || null,
    intendedPaymentDecisionId: facts.intended?.id || null, intendedPaymentDecisionVersion: facts.intended?.decision_version || null,
    approvalWarnings: options.approvalWarnings || [],
    lines: frozen.map(item => ({ assessmentId: item.assessment.id, sourceAuthoritySnapshot: item.snapshot, supports: item.supports, creditRetirements:item.creditRetirements,
      exceptionalAuthorityDecision: item.exceptionalDecision, exceptionalAuthorityReason: item.exceptionalReason })) };
  const c = facts.certificate;
  const decision = (await db.query(`INSERT INTO payment_authority_decisions(
    client_id,run_id,development_id,package_id,certificate_id,certificate_version,signed_cash_amount,certified_gross,retention,recoveries,vat,certificate_net,
    notified_sum,intended_payment,pay_less_reduction,final_payment_date,intended_payment_decision_id,intended_payment_decision_version,
    payment_notice_snapshot_id,pay_less_snapshot_id,deadline_snapshot_id,notice_mode,reason,source_snapshot,source_snapshot_sha256,source_snapshot_hash_scheme,idempotency_key,
    approved_by_user_id,approved_by_membership_id,approved_by_provider_user_id,approved_by_display_name,approved_role_key)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32) RETURNING *`,
    [clientId,runId,c.development_id,c.package_id,c.id,c.version,fromPence(cash),c.gross_value,c.retention,c.recovery_signed,c.vat,c.net_value,
      ready.notifiedSum,ready.intendedPayment,ready.payLessReduction,facts.deadline?.final_date_for_payment||null,facts.intended?.id||null,
      facts.intended?.decision_version||null,facts.paymentNotice?.id||null,facts.payLess?.id||null,facts.deadline?.id||null,ready.noticeMode,
      reason,JSON.stringify(sourceSnapshot),hashCanonicalJson(sourceSnapshot),CANONICAL_JSON_SHA256_V1,key,...actor(auth),auth.roleKey])).rows[0];
  for (const item of frozen) {
    const line = (await db.query(`INSERT INTO payment_authority_decision_lines(client_id,decision_id,package_id,certificate_id,
      variation_account_item_id,assessment_id,signed_assessment,signed_unapproved_at_lock,signed_existing_support,signed_unresolved_amount,
      signed_new_commercial_authority,basis,source_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [clientId,decision.id,c.package_id,c.id,item.assessment.variation_account_item_id,item.assessment.id,item.assessment.signed_current_assessment,
        fromPence(item.unapproved),fromPence(item.supported),fromPence(item.unapproved-item.supported),fromPence(item.newly),item.basis,JSON.stringify({...item.snapshot,creditRetirements:item.creditRetirements})])).rows[0];
    for (const support of item.supports) await db.query(`INSERT INTO payment_authority_support_usages
      (client_id,decision_line_id,authority_allocation_id,signed_applied_amount,source_snapshot) VALUES($1,$2,$3,$4,$5)`,
      [clientId,line.id,support.source.id,support.amount,JSON.stringify(support.source)]);
    if (item.newly) await db.query(`INSERT INTO package_variation_account_authority_allocations(client_id,development_id,package_id,
      variation_account_item_id,source_type,future_source_id,payment_authority_decision_line_id,signed_allocated_amount,reason,
      source_status_snapshot,source_value_snapshot,source_reference_snapshot,created_by_user_id,created_by_membership_id,
      created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,'payment_authority',$5::text,$5::uuid,$6,$7,'approved',$6,$8,$9,$10,$11,$12)`,
      [clientId,c.development_id,c.package_id,item.assessment.variation_account_item_id,line.id,fromPence(item.newly),item.basis,
        `Payment Authority · Certificate ${c.certificate_number}`,...actor(auth)]);
  }
  await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,decision_id,action,detail,actor_user_id,actor_membership_id,
    actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,'approved',$4,$5,$6,$7,$8)`,
    [clientId,runId,decision.id,JSON.stringify({cashAmount:fromPence(cash),warningCodes:(options.approvalWarnings||[]).map(item=>item.code),warningAcknowledgementComment:options.warningComment||null}),...actor(auth)]);
  const noticePreparation=plan ? await preparation.persist(db,clientId,decision,facts,auth,plan) : null;
  return {ok:true,status:201,decisionId:decision.id,...(plan?{noticePreparation}:{})};
}

async function approveSubmittedCertificate(clientId, body, auth, options = {}) {
  requireActor(auth, PERMISSIONS.CERTIFICATE_LOCK);
  assertServicePermission(auth, PERMISSIONS.PAYMENT_AUTHORITY_APPROVE);
  const certificateId = clean(body.certificateId), packageId = clean(body.packageId), idempotencyKey = clean(body.idempotencyKey);
  if (!certificateId || !packageId || !idempotencyKey) return fail(400, 'Package, certificate and idempotency key are required.');
  const existing = (await query(`SELECT d.id decision_id,d.package_id,d.certificate_id,d.certificate_version,d.run_id,c.status certificate_status,c.version current_certificate_version
    FROM payment_authority_decisions d JOIN package_payment_certificates c ON c.id=d.certificate_id AND c.client_id=d.client_id
    WHERE d.client_id=$1 AND d.idempotency_key=$2`, [clientId, idempotencyKey])).rows[0];
  if (existing) {
    if (existing.certificate_id !== certificateId || existing.package_id !== packageId) return fail(409, 'Idempotency key belongs to another certificate.');
    return { ok: true, status: 200, idempotent: true, decisionId: existing.decision_id, runId: existing.run_id,
      certificateId, certificateStatus: existing.certificate_status, certificateVersion: Number(existing.current_certificate_version),...(preparation.enabled()?{noticePreparation:await preparation.resultForDecision({query},clientId,existing.decision_id)}:{}) };
  }
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const locked = await lockCertificateInTransaction(db, clientId, packageId, certificateId, { version: body.certificateVersion }, { actor: auth.displayName, auth });
    if (!locked.ok) {
      const concurrent = (await db.query('SELECT id,run_id,certificate_id FROM payment_authority_decisions WHERE client_id=$1 AND idempotency_key=$2',[clientId,idempotencyKey])).rows[0];
      await db.query('ROLLBACK');
      if (concurrent?.certificate_id === certificateId) return {ok:true,status:200,idempotent:true,decisionId:concurrent.id,runId:concurrent.run_id,certificateId,certificateStatus:'locked',...(preparation.enabled()?{noticePreparation:await preparation.resultForDecision({query},clientId,concurrent.id)}:{})};
      return locked;
    }
    if (options.afterLock) await options.afterLock({ db, locked });
    const facts = await loadLockedFacts(db, clientId, certificateId, true);
    const readiness = combinedApprovalReadiness(facts);
    const commercialExceptions = [];
    if (toPence(body.cashAmount) !== toPence(readiness.intendedPayment)) commercialExceptions.push({ code:'cash_differs_from_payment_position', meaning:APPROVAL_WARNING_DEFINITIONS.cash_differs_from_payment_position, underlyingState:{proposedCash:money(body.cashAmount),intendedPayment:readiness.intendedPayment} });
    const acknowledgement = approvalIssueEvidence(readiness.warnings, commercialExceptions, body, body.certificateVersion, locked.row.version, auth);
    if (!acknowledgement.ok) { await db.query('ROLLBACK'); return acknowledgement; }
    const run = (await db.query(`INSERT INTO payment_authority_runs(client_id,run_reference,idempotency_key,status,summary,
      created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name,completed_at)
      VALUES($1,$2,$3,'completed','{}',$4,$5,$6,$7,NOW()) RETURNING *`, [clientId, clean(body.runReference)||`PAR-COMB-${idempotencyKey}`, `combined:${idempotencyKey}`,...actor(auth)])).rows[0];
    await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,'run_created',$3,$4,$5,$6,$7)`, [clientId,run.id,JSON.stringify({combinedApproval:true,certificateId}),...actor(auth)]);
    const decisionInput = { ...body, certificateVersion: Number(locked.row.version) };
    const decision = await approveDecision(db, clientId, run.id, decisionInput, auth, { readiness, approvalWarnings: acknowledgement.evidence, warningComment: clean(body.warningComment) || null });
    if (!decision.ok) { await db.query('ROLLBACK'); return decision; }
    await db.query(`UPDATE payment_authority_runs SET summary=$3 WHERE client_id=$1 AND id=$2`, [clientId,run.id,JSON.stringify({combinedApproval:true,certificateId,decisionId:decision.decisionId})]);
    await db.query(`INSERT INTO payment_authority_audit(client_id,run_id,decision_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,$3,'run_completed',$4,$5,$6,$7,$8)`, [clientId,run.id,decision.decisionId,JSON.stringify({combinedApproval:true,certificateId}),...actor(auth)]);
    await db.query('COMMIT');
    return { ok:true,status:201,runId:run.id,decisionId:decision.decisionId,certificateId,certificateStatus:'locked',certificateVersion:Number(locked.row.version),warnings:acknowledgement.evidence,...(preparation.enabled()?{noticePreparation:decision.noticePreparation}:{}) };
  } catch (error) {
    await db.query('ROLLBACK');
    if (error.code === '23505') {
      const retry = (await query('SELECT id,run_id,certificate_id FROM payment_authority_decisions WHERE client_id=$1 AND idempotency_key=$2',[clientId,idempotencyKey])).rows[0];
      if (retry?.certificate_id === certificateId) return {ok:true,status:200,idempotent:true,decisionId:retry.id,runId:retry.run_id,certificateId,certificateStatus:'locked',...(preparation.enabled()?{noticePreparation:await preparation.resultForDecision({query},clientId,retry.id)}:{})};
    }
    if(error.status||error.httpStatus)return fail(error.status||error.httpStatus,error.message);
    throw error;
  } finally { db.release(); }
}

module.exports = { listQueue, approveRun, approveSubmittedCertificate, reverseDecision, loadLockedFacts, eligibility, combinedApprovalReadiness, approvalIssueEvidence, supportOptions, conciseQueueReason, frozenUnsupportedGross,
  verifyDecisionSnapshot: decision => verifyJsonIntegrity(decision.source_snapshot, decision.source_snapshot_sha256, decision.source_snapshot_hash_scheme) };
