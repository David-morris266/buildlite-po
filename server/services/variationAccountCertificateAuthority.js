const { query } = require('../db');
const {
  buildProjection,
  mapAllocation,
  mapSubstitution,
  toPence,
  fromPence,
} = require('./variationAccountAuthorityRepository');

const run = (db, sql, params) => db ? db.query(sql, params) : query(sql, params);

function directionalPence(value, direction) {
  const pence = toPence(value);
  return Math.sign(pence) === direction ? Math.abs(pence) : 0;
}

function classifyVariationAssessmentAuthority({ assessment, projection, paymentAuthorityByAssessment = new Map(), priorSupportByAllocation = new Map(), sourceRemaining = null }) {
  const currentPence = toPence(assessment.currentAssessment);
  if (!currentPence) return { priorAuthority: 0, unapprovedAmount: 0, supportingSources: [] };
  const direction = Math.sign(currentPence);
  const previousMagnitude = directionalPence(assessment.previousCertified, direction);
  const priorPaymentAuthorityMagnitude = [...paymentAuthorityByAssessment.entries()]
    .filter(([assessmentId]) => assessmentId !== assessment.id)
    .reduce((sum, [, value]) => sum + directionalPence(value, direction), 0);
  const generalPence = toPence(projection.effectiveCeAuthority) + toPence(projection.effectiveVoAuthority);
  const generalMagnitude = Math.sign(generalPence) === direction ? Math.abs(generalPence) : 0;
  // Additional formal authority does not formalise earlier Payment Authority.
  // Explicit substitution removes PA from the effective projection, at which
  // point that previously certified expenditure consumes the replacement pool.
  const priorGeneralConsumption = Math.max(0,previousMagnitude-priorPaymentAuthorityMagnitude);
  const availableMagnitude = Math.max(0, generalMagnitude - priorGeneralConsumption);
  const previousPence=toPence(assessment.previousCertified);
  const correctionMagnitude=previousPence&&Math.sign(previousPence)!==direction?Math.min(Math.abs(previousPence),Math.abs(currentPence)):0;
  const generalSupported=Math.min(Math.abs(currentPence)-correctionMagnitude,availableMagnitude);
  const supportedMagnitude=correctionMagnitude+generalSupported;

  let remaining = generalSupported;
  const explicitPriorSupport = [...priorSupportByAllocation.values()].reduce((sum, value) => sum + direction*toPence(value), 0);
  let priorToConsume = Math.max(0, Math.min(generalMagnitude, priorGeneralConsumption) - explicitPriorSupport);
  let effectivePoolRemaining = generalMagnitude;
  const supportingSources = [];
  const candidates = (projection.allocations || [])
    .filter(item => ['commercial_event', 'variation_order_line'].includes(item.sourceType))
    .filter(item => directionalPence(item.effectiveAmount, direction) > 0)
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id)));
  for (const source of candidates) {
    if (!remaining || !effectivePoolRemaining) break;
    let sourceAvailable = Math.min(effectivePoolRemaining, directionalPence(source.effectiveAmount, direction));
    effectivePoolRemaining -= sourceAvailable;
    sourceAvailable = Math.max(0, sourceAvailable - direction*toPence(priorSupportByAllocation.get(source.id)));
    const priorApplied = Math.min(priorToConsume, sourceAvailable);
    priorToConsume -= priorApplied;
    sourceAvailable -= priorApplied;
    if(sourceRemaining){const balance=toPence(sourceRemaining.get(source.id));sourceAvailable=Math.min(sourceAvailable,Math.sign(balance)===direction?Math.abs(balance):0);}
    const applied = Math.min(remaining, sourceAvailable);
    if (!applied) continue;
    supportingSources.push({
      allocationId: source.id,
      sourceType: source.sourceType,
      sourceReference: source.sourceReference || null,
      effectiveAmount: fromPence(toPence(source.effectiveAmount)),
      appliedAmount: fromPence(direction * applied),
    });
    remaining -= applied;
  }

  const supportedPence=direction*(correctionMagnitude+generalSupported-remaining);
  const unapprovedPence=currentPence-supportedPence;
  return {
    calculationVersion: 'va_certificate_authority_v3',
    correctionOfPriorCertification:fromPence(direction*correctionMagnitude),
    effectiveRecognisedAuthority: projection.effectiveRecognisedAuthority,
    effectiveCeAuthority: projection.effectiveCeAuthority,
    effectiveVoAuthority: projection.effectiveVoAuthority,
    effectivePaymentAuthority: projection.effectivePaymentAuthority,
    previousCertified: fromPence(toPence(assessment.previousCertified)),
    priorAssessmentPaymentAuthority: fromPence(direction * Math.min(previousMagnitude, priorPaymentAuthorityMagnitude)),
    priorGeneralAuthorityConsumption: fromPence(direction * Math.min(generalMagnitude, priorGeneralConsumption)),
    priorRecordedSupportUsages: [...priorSupportByAllocation.entries()].map(([allocationId, amount]) => ({ allocationId, amount: fromPence(toPence(amount)) })),
    authorityAvailableBeforeAssessment: fromPence(direction * availableMagnitude),
    priorAuthority: fromPence(supportedPence),
    unapprovedAmount: fromPence(unapprovedPence),
    supportingSources,
    projectionSourceIds: {
      allocationIds: (projection.allocations || []).map(item => item.id),
      substitutionIds: (projection.substitutions || []).map(item => item.id),
    },
    opposingSignAuthority: Boolean(generalPence && Math.sign(generalPence) !== direction),
  };
}

async function loadVariationAssessmentAuthority(clientId, packageId, certificateId, assessments, db = null, history = null) {
  if (!(assessments || []).length) return new Map();
  const itemIds = [...new Set(assessments.map(item => item.variationAccountItemId))];
  const [itemsResult, allocationsResult, substitutionsResult, priorAssessmentsResult, supportUsagesResult] = await Promise.all([
    run(db, `SELECT id,variation_reference,current_qs_forecast,forecast_status FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2 AND id=ANY($3::uuid[])`, [clientId, packageId, itemIds]),
    run(db, `SELECT a.*,COALESCE(a.credit_assessment_id,l.assessment_id) payment_authority_assessment_id,ce.value live_source_value,
      CASE WHEN a.source_type<>'variation_order_line' THEN TRUE
           WHEN vo.status<>'issued' THEN FALSE
           WHEN vo.reverses_id IS NOT NULL THEN FALSE
           WHEN EXISTS(SELECT 1 FROM variation_orders successor
                        WHERE successor.client_id=vo.client_id
                          AND (successor.supersedes_id=vo.id OR successor.reverses_id=vo.id)
                          AND successor.status='issued') THEN FALSE
           ELSE TRUE END represented_in_current_contract
      FROM package_variation_account_authority_allocations a
      LEFT JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=a.payment_authority_decision_line_id
      LEFT JOIN variation_order_lines vol ON vol.client_id=a.client_id AND vol.id=a.variation_order_line_id
      LEFT JOIN variation_orders vo ON vo.client_id=vol.client_id AND vo.id=vol.variation_order_id
      LEFT JOIN commercial_events ce ON ce.client_id=a.client_id AND ce.id=a.commercial_event_id
      WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=ANY($3::uuid[])
      ORDER BY a.created_at,a.id`, [clientId, packageId, itemIds]),
    run(db, `SELECT * FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND package_id=$2 AND variation_account_item_id=ANY($3::uuid[]) ORDER BY created_at,id`, [clientId, packageId, itemIds]),
    run(db, `SELECT a.id,a.variation_account_item_id,a.signed_current_assessment,a.source_authority_snapshot,a.previous_certified_at_lock
      FROM package_variation_account_certificate_assessments a
      JOIN package_payment_certificates prior ON prior.client_id=a.client_id AND prior.id=a.certificate_id
      JOIN package_payment_certificates current ON current.client_id=a.client_id AND current.id=$3
      WHERE a.client_id=$1 AND a.package_id=$2 AND a.variation_account_item_id=ANY($4::uuid[])
        AND a.status='locked' AND prior.certificate_number<current.certificate_number`, [clientId, packageId, certificateId, itemIds]),
    run(db, `SELECT l.variation_account_item_id,u.authority_allocation_id,u.signed_applied_amount,l.assessment_id
      FROM payment_authority_support_usages u
      JOIN payment_authority_decision_lines l ON l.client_id=u.client_id AND l.id=u.decision_line_id
      WHERE u.client_id=$1 AND l.package_id=$2 AND l.variation_account_item_id=ANY($3::uuid[])`, [clientId, packageId, itemIds]),
  ]);
  const byItem = values => values.reduce((map, value) => {
    const key = value.variation_account_item_id;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
    return map;
  }, new Map());
  const allocationsByItem = byItem(allocationsResult.rows);
  const substitutionsByItem = byItem(substitutionsResult.rows);
  const priorIds = new Set(priorAssessmentsResult.rows.map(row => row.id));
  const items = new Map(itemsResult.rows.map(row => [row.id, row]));
  const positions=history||await require('./variationCertificationIntegrity').loadPositions(db||{query},clientId,packageId);
  const result = new Map();
  for (const assessment of assessments) {
    const rows = allocationsByItem.get(assessment.variationAccountItemId) || [];
    const allocations = rows.map(row => ({
      ...mapAllocation(row),
      representedInCurrentContract: row.represented_in_current_contract !== false,
    }));
    const projection = buildProjection({
      item: {
        id: assessment.variationAccountItemId,
        reference: items.get(assessment.variationAccountItemId)?.variation_reference,
        qsForecast: items.get(assessment.variationAccountItemId)?.current_qs_forecast==null?null:Number(items.get(assessment.variationAccountItemId).current_qs_forecast),
        forecastStatus:items.get(assessment.variationAccountItemId)?.forecast_status,
      },
      allocations,
      substitutions: (substitutionsByItem.get(assessment.variationAccountItemId) || []).map(mapSubstitution),
    });
    const effectiveById = new Map(projection.allocations.map(item => [item.id, item.effectiveAmount]));
    const paymentAuthorityByAssessment = new Map();
    for (const row of rows.filter(row => row.source_type === 'payment_authority' && priorIds.has(row.payment_authority_assessment_id))) {
      const amount = effectiveById.get(row.id) || 0;
      paymentAuthorityByAssessment.set(row.payment_authority_assessment_id, fromPence(toPence(paymentAuthorityByAssessment.get(row.payment_authority_assessment_id) || 0) + toPence(amount)));
    }
    const priorSupportByAllocation = new Map();
    for (const usage of supportUsagesResult.rows.filter(row => row.variation_account_item_id === assessment.variationAccountItemId && priorIds.has(row.assessment_id))) {
      priorSupportByAllocation.set(usage.authority_allocation_id, fromPence(toPence(priorSupportByAllocation.get(usage.authority_allocation_id) || 0) + toPence(usage.signed_applied_amount)));
    }
    const sourceRemaining=new Map();
    for(const row of rows.filter(r=>['commercial_event','variation_order_line'].includes(r.source_type))){
      const type=row.source_type==='commercial_event'?'ce':'vo',id=row.commercial_event_id||row.variation_order_line_id;
      const p=positions.position(type,id,Infinity,certificateId);
      const value=type==='vo'?positions.formalVoTotal(type,id):Number(row.live_source_value);
      sourceRemaining.set(row.id,p.conflict?0:fromPence(toPence(value)-toPence(p.previousCertified)));
    }
    for(const prior of priorAssessmentsResult.rows.filter(r=>r.variation_account_item_id===assessment.variationAccountItemId)){for(const support of prior.source_authority_snapshot?.authorityClassification?.supportingSources||[]){priorSupportByAllocation.set(support.allocationId,fromPence(toPence(priorSupportByAllocation.get(support.allocationId))+toPence(support.appliedAmount)));}}
    for(const sub of projection.substitutions){const prior=projection.allocations.find(a=>a.id===sub.predecessorAllocationId);if(!prior||prior.sourceType==='payment_authority')continue;const used=toPence(priorSupportByAllocation.get(prior.id)),moved=Math.sign(used)*Math.min(Math.abs(used),Math.abs(toPence(sub.substitutedAmount)));if(moved){priorSupportByAllocation.set(prior.id,fromPence(used-moved));priorSupportByAllocation.set(sub.successorAllocationId,fromPence(toPence(priorSupportByAllocation.get(sub.successorAllocationId))+moved));}}
    const classification=classifyVariationAssessmentAuthority({ assessment, projection, paymentAuthorityByAssessment, priorSupportByAllocation, sourceRemaining });
    if(classification.correctionOfPriorCertification){
      const audit=(await run(db,"SELECT detail FROM package_variation_account_certificate_assessment_audit WHERE client_id=$1 AND assessment_id=$2 AND action IN('created','revised') ORDER BY created_at DESC,id DESC LIMIT 1",[clientId,assessment.id])).rows[0];
      const attribution=audit?.detail?.creditAttribution||assessment.sourceAuthoritySnapshot?.authorityClassification?.creditAttribution;
      if(attribution)classification.creditAttribution=attribution;
      const retirement=require('./paymentAuthorityCreditRetirement'),originals=priorAssessmentsResult.rows.filter(r=>r.variation_account_item_id===assessment.variationAccountItemId),projected={...projection,allocations:projection.allocations.map(a=>({...a,assessmentId:rows.find(r=>r.id===a.id)?.payment_authority_assessment_id}))};
      const alreadyRetired=rows.filter(r=>r.allocation_kind==='credit_retirement'&&r.payment_authority_assessment_id===assessment.id).reduce((sum,r)=>sum+Math.abs(toPence(r.signed_allocated_amount)),0)/100;
      try{
        const plan=retirement.planRetirements({assessment:{id:assessment.id,variation_account_item_id:assessment.variationAccountItemId,source_authority_snapshot:{creditAttribution:attribution}},classification,allocations:projected.allocations,substitutions:projection.substitutions,originalAssessments:originals,alreadyRetired});
        const priorPa=[...paymentAuthorityByAssessment.values()].reduce((sum,v)=>sum+(Math.sign(toPence(v))===Math.sign(toPence(assessment.previousCertified))?Math.abs(toPence(v)):0),0);
        const direction=Math.sign(toPence(assessment.previousCertified));
        const originalUnapproved=originals.reduce((sum,a)=>sum+direction*(toPence(a.source_authority_snapshot?.unapprovedAmount)+toPence(a.source_authority_snapshot?.authorityClassification?.creditOfUnapprovedCertification)),0);
        const originalGrants=rows.filter(r=>r.source_type==='payment_authority'&&r.allocation_kind!=='credit_retirement'&&priorIds.has(r.payment_authority_assessment_id)).reduce((sum,r)=>sum+direction*toPence(r.signed_allocated_amount),0);
        const lateSupport=supportUsagesResult.rows.filter(r=>r.variation_account_item_id===assessment.variationAccountItemId&&priorIds.has(r.assessment_id)).reduce((sum,r)=>sum+direction*toPence(r.signed_applied_amount),0);
        const unsupportedPrior=Math.max(0,originalUnapproved-originalGrants-lateSupport);
        const releases=retirement.planFormalCreditSources({assessment,projection:projected,priorConsumption:priorSupportByAllocation,priorPa,originals,substitutions:projection.substitutions,attribution,retirements:plan,alreadyRetired,unsupportedPrior});
        classification.supportingSources.push(...releases);
        if(releases.unapprovedCreditAmount)classification.creditOfUnapprovedCertification=releases.unapprovedCreditAmount;
        classification.creditRetirements=plan;classification.creditRetirementEvaluationVersion='locked_credit_retirement_v1';
      }catch(error){if(!error.status)throw error;classification.creditConflict=error.message;}
    }
    const historical=require('./paymentAuthorityCreditRetirement').historicalCreditExceptions(priorAssessmentsResult.rows.filter(r=>r.variation_account_item_id===assessment.variationAccountItemId),projection.allocations);
    if(historical.length)classification.creditConflict=historical[0].reason;
    result.set(assessment.id,classification);
  }
  return result;
}

module.exports = { classifyVariationAssessmentAuthority, loadVariationAssessmentAuthority };
