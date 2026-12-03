const {
  buildProjection,
  mapAllocation,
  mapSubstitution,
  toPence,
  fromPence,
} = require('./variationAccountAuthorityRepository');

const CALCULATION_VERSION = 'va_expected_exposure_v4';

const EXCEPTIONS = Object.freeze({
  FORECAST_BELOW_RECOGNISED_AUTHORITY: 'forecast_below_recognised_authority',
  FORECAST_BELOW_LOCKED_CERTIFICATION: 'forecast_below_locked_certification',
  CERTIFIED_ABOVE_FORECAST: 'certified_above_forecast',
  OPPOSING_SIGN_EXPOSURE: 'opposing_sign_exposure',
  COST_CODE_MAPPING_AMBIGUOUS: 'cost_code_mapping_ambiguous',
  INCOMPLETE_SOURCE_PROVENANCE: 'incomplete_source_provenance',
  FORECAST_UNASSESSED: 'forecast_unassessed',
  PAYMENT_AUTHORITY_CERTIFICATION_REVIEW: 'payment_authority_certification_review',
});

function sameMaterialDirection(values) {
  const signs = new Set(values.map(toPence).filter(Boolean).map(Math.sign));
  return signs.size <= 1;
}

function belowInDirection(forecast, floor) {
  const floorPence = toPence(floor);
  if (floorPence > 0) return toPence(forecast) < floorPence;
  if (floorPence < 0) return toPence(forecast) > floorPence;
  return false;
}

function directionalEnvelope(values) {
  const pence = values.map(toPence);
  const material = pence.filter(Boolean);
  if (!material.length) return 0;
  if (!sameMaterialDirection(values)) return null;
  return fromPence(material[0] > 0 ? Math.max(...pence) : Math.min(...pence));
}

function unique(values) {
  return [...new Set(values)];
}

function calculateVariationExposure({
  item,
  packageCostCode,
  packageIdentityBasis = null,
  allocations = [],
  substitutions = [],
  lockedAssessments = [],
  draftAssessments = [],
  certificationPosition = null,
} = {}) {
  const exceptions = [];
  const historicalCreditExceptions=require('./paymentAuthorityCreditRetirement').historicalCreditExceptions(lockedAssessments,allocations);
  if(historicalCreditExceptions.length)exceptions.push(EXCEPTIONS.INCOMPLETE_SOURCE_PROVENANCE);
  const itemCostCode = String(item?.costCode || '').trim();
  const canonicalPackageCostCode = String(packageCostCode || '').trim();
  // PO-001 Slice 6: an item on a contractual package carrying a governed canonical code (an
  // allocation line or a governed single item) is attributed to its own code; legacy items keep
  // the package-code identity rule.
  const governedCode = packageIdentityBasis === 'contract' && Boolean(item?.costCodeId) && Boolean(itemCostCode);
  if (!governedCode && (!itemCostCode || !canonicalPackageCostCode || itemCostCode.toLowerCase() !== canonicalPackageCostCode.toLowerCase())) {
    exceptions.push(EXCEPTIONS.COST_CODE_MAPPING_AMBIGUOUS);
  }

  const incompleteAllocation = allocations.some((allocation) =>
    !allocation?.id || !allocation?.sourceType || allocation.allocatedAmount == null ||
    !allocation.sourceReference || !allocation.sourceStatus
  );
  if(certificationPosition?.conflict)exceptions.push(EXCEPTIONS.INCOMPLETE_SOURCE_PROVENANCE);
  const incompleteAssessment = lockedAssessments.some((assessment) =>
    !assessment?.id || !assessment?.certificateId || assessment.currentAssessment == null || !assessment.lockedAt
  );
  const allocationIds = new Set(allocations.map((allocation) => allocation?.id).filter(Boolean));
  const incompleteSubstitution = substitutions.some((substitution) =>
    !substitution?.id || substitution.substitutedAmount == null ||
    !allocationIds.has(substitution.predecessorAllocationId) ||
    !allocationIds.has(substitution.successorAllocationId)
  );
  const forecastPending = item?.forecastStatus === 'pending' || item?.qsForecast == null;
  if (!item?.id || incompleteAllocation || incompleteAssessment || incompleteSubstitution) {
    exceptions.push(EXCEPTIONS.INCOMPLETE_SOURCE_PROVENANCE);
  }

  const projection = buildProjection({
    item: { id: item?.id, reference: item?.reference, qsForecast: item?.qsForecast },
    allocations,
    substitutions,
  });
  const forecastPence = forecastPending ? null : toPence(item?.qsForecast);
  const recognisedPence = toPence(projection.effectiveRecognisedAuthority);
  const certifiedPence = certificationPosition ? toPence(certificationPosition.previousCertified) : lockedAssessments.reduce(
    (sum, assessment) => sum + toPence(assessment.currentAssessment),
    0
  );
  // Formal additional authority may legitimately precede expenditure. Exceptional
  // PA in the current workflow is certificate-backed, not an advance commitment.
  // Preserve every fact/forecast, but do not certify a pending minimum from an
  // unexplained excess (including unretired historical credits).
  const exceptionalPence=toPence(projection.effectivePaymentAuthority);
  // Signed formal additions/omissions can offset exceptional expenditure in
  // net certification. Do not mistake that legitimate mixed-source position
  // for an unretired exceptional credit by comparing PA with the net alone.
  const opposingFormalPence=projection.allocations.filter(a=>['commercial_event','variation_order_line'].includes(a.sourceType)&&Math.sign(toPence(a.effectiveAmount))===-Math.sign(exceptionalPence)).reduce((sum,a)=>sum+toPence(a.effectiveAmount),0);
  const certificationCapacityPence=certifiedPence-opposingFormalPence;
  const authorityCertificationReview=exceptionalPence!==0&&
    (certificationCapacityPence===0||Math.sign(exceptionalPence)!==Math.sign(certificationCapacityPence)||Math.abs(exceptionalPence)>Math.abs(certificationCapacityPence))
    ? {reason:'Effective exceptional Payment Authority exceeds corresponding signed locked certification after allowing for opposing formal authority. Review original decisions, credits and substitutions for this variation; no evidence has been rewritten.',effectivePaymentAuthority:fromPence(exceptionalPence),lockedCertification:fromPence(certifiedPence),opposingFormalAuthority:fromPence(opposingFormalPence)}:null;
  if(authorityCertificationReview)exceptions.push(EXCEPTIONS.PAYMENT_AUTHORITY_CERTIFICATION_REVIEW);
  const withinAuthority = value => {
    const amount = toPence(value);
    if (!amount) return true;
    if (!recognisedPence || Math.sign(amount) !== Math.sign(recognisedPence)) return false;
    return Math.abs(amount) <= Math.abs(recognisedPence);
  };
  const effectiveAllocations = projection.allocations.filter(entry => toPence(entry.effectiveAmount));
  const fullyInstructed = Boolean(item?.id) && forecastPending && recognisedPence !== 0 && effectiveAllocations.length > 0 &&
    effectiveAllocations.every(entry => entry.sourceType === 'variation_order_line' && entry.sourceStatus === 'issued') &&
    effectiveAllocations.every(entry => entry.representedInCurrentContract !== false) &&
    withinAuthority(item?.contractorValue) && withinAuthority(item?.contractorClaim) &&
    withinAuthority(fromPence(certifiedPence)) && draftAssessments.every(entry => withinAuthority(fromPence(certifiedPence + toPence(entry.currentAssessment))));
  if (forecastPending && !fullyInstructed) exceptions.push(EXCEPTIONS.FORECAST_UNASSESSED);
  const facts = fullyInstructed ? [recognisedPence, certifiedPence].map(fromPence) : forecastPending ? [recognisedPence, certifiedPence].map(fromPence) : [forecastPence, recognisedPence, certifiedPence].map(fromPence);
  const opposingSigns = !sameMaterialDirection(facts);
  if (opposingSigns) exceptions.push(EXCEPTIONS.OPPOSING_SIGN_EXPOSURE);

  if (!forecastPending && !opposingSigns && belowInDirection(fromPence(forecastPence), fromPence(recognisedPence))) {
    exceptions.push(EXCEPTIONS.FORECAST_BELOW_RECOGNISED_AUTHORITY);
  }
  if (!forecastPending && !opposingSigns && belowInDirection(fromPence(forecastPence), fromPence(certifiedPence))) {
    exceptions.push(EXCEPTIONS.FORECAST_BELOW_LOCKED_CERTIFICATION);
    exceptions.push(EXCEPTIONS.CERTIFIED_ABOVE_FORECAST);
  }

  const cannotCalculate = opposingSigns || exceptions.includes(EXCEPTIONS.COST_CODE_MAPPING_AMBIGUOUS) ||
    exceptions.includes(EXCEPTIONS.INCOMPLETE_SOURCE_PROVENANCE) || exceptions.includes(EXCEPTIONS.FORECAST_UNASSESSED);
  const effectiveExposure = cannotCalculate ? null : directionalEnvelope(facts);
  const effectiveById = new Map(projection.allocations.map((entry) => [entry.id, entry]));
  const authorityInCurrentContractPence = allocations.reduce((sum, allocation) => {
    if (!['commercial_event', 'variation_order_line'].includes(allocation.sourceType)) return sum;
    if (allocation.representedInCurrentContract === false) return sum;
    return sum + toPence(effectiveById.get(allocation.id)?.effectiveAmount);
  }, 0);

  return {
    historicalCreditExceptions,
    calculationVersion: CALCULATION_VERSION,
    ready: !cannotCalculate&&!authorityCertificationReview,
    authorityCertificationReview,
    variationAccountItemId: item?.id || null,
    sourceCommercialEventId: item?.sourceCommercialEventId || null,
    reference: item?.reference || null,
    description: item?.description || null,
    status: item?.status || null,
    itemVersion: item?.version == null ? null : Number(item.version),
    developmentId: item?.developmentId || null,
    packageId: item?.packageId || null,
    costCode: itemCostCode || null,
    costCodeId: item?.costCodeId || null,
    contractorValue: item?.contractorValue == null ? null : fromPence(toPence(item.contractorValue)),
    contractorClaim: item?.contractorClaim == null ? null : fromPence(toPence(item.contractorClaim)),
    qsForecast: forecastPending ? null : fromPence(forecastPence),
    forecastHistory: Array.isArray(item?.forecastHistory)
      ? item.forecastHistory.map((entry) => ({ ...entry }))
      : [],
    forecastStatus: forecastPending ? 'pending' : 'assessed',
    exposureClassification: fullyInstructed ? 'fully_instructed' : forecastPending ? 'unassessed' : 'qs_forecast',
    effectiveRecognisedAuthority: fromPence(recognisedPence),
    cumulativeLockedCertification: fromPence(certifiedPence),
    knownMinimumExposure: forecastPending&&!authorityCertificationReview&&!opposingSigns&&!exceptions.includes(EXCEPTIONS.COST_CODE_MAPPING_AMBIGUOUS)&&!exceptions.includes(EXCEPTIONS.INCOMPLETE_SOURCE_PROVENANCE)?directionalEnvelope([fromPence(recognisedPence),fromPence(certifiedPence)]):null,
    knownMinimumUplift: forecastPending&&!authorityCertificationReview&&!opposingSigns&&!exceptions.includes(EXCEPTIONS.COST_CODE_MAPPING_AMBIGUOUS)&&!exceptions.includes(EXCEPTIONS.INCOMPLETE_SOURCE_PROVENANCE)?fromPence(toPence(directionalEnvelope([fromPence(recognisedPence),fromPence(certifiedPence)]))-authorityInCurrentContractPence):null,
    finalForecastPending: forecastPending&&!fullyInstructed,
    effectiveVaExposure: effectiveExposure,
    authorityAlreadyInCurrentContract: fromPence(authorityInCurrentContractPence),
    vaExposureUplift: effectiveExposure == null
      ? null
      : fullyInstructed ? 0 : fromPence(toPence(effectiveExposure) - authorityInCurrentContractPence),
    remainingForecastExposure: effectiveExposure == null
      ? null
      : fromPence(toPence(effectiveExposure) - recognisedPence),
    authorityComposition: {
      effectiveCommercialEvent: projection.effectiveCeAuthority,
      effectiveVariationOrder: projection.effectiveVoAuthority,
      effectivePaymentAuthority: projection.effectivePaymentAuthority,
    },
    exceptions: unique(exceptions),
    sourceVersions: {
      variationAccountItemVersion: item?.version == null ? null : Number(item.version),
      allocationIds: allocations.map((entry) => entry.id),
      substitutionIds: substitutions.map((entry) => entry.id),
      lockedAssessmentIds: lockedAssessments.map((entry) => entry.id),
    },
    // Draft identity/version is not submitted evidence. Its monetary effect is
    // represented by the classification and exceptions above, so harmless
    // draft autosaves cannot invalidate a Submitted CVR.
    provenance: { allocations, substitutions, lockedAssessments,...(certificationPosition?{certificationEntries:certificationPosition.entries}:{} ) },
  };
}

async function loadVariationExposureFacts(db, clientId, developmentId) {
  const { rows: itemRows } = await db.query(`
    SELECT va.*, p.cost_code AS package_cost_code, p.identity_basis AS package_identity_basis
      FROM package_variation_account_items va
      JOIN packages p ON p.id=va.package_id AND p.client_id=va.client_id
     WHERE va.client_id=$1 AND va.development_id=$2 AND va.status<>'withdrawn'
     ORDER BY va.package_id,va.created_at,va.id`, [clientId, developmentId]);
  if (!itemRows.length) return [];
  const ids = itemRows.map((row) => row.id);
  const [{ rows: allocationRows }, { rows: substitutionRows }, { rows: assessmentRows }, { rows: claimRows }, { rows: supersededCeRows }, { rows: forecastHistoryRows }] = await Promise.all([
    db.query(`SELECT a.*,
      CASE WHEN a.source_type='variation_order_line' THEN vo.status ELSE a.source_status_snapshot END live_source_status,
      CASE WHEN a.source_type<>'variation_order_line' THEN TRUE
           WHEN vo.status<>'issued' THEN FALSE
           WHEN vo.reverses_id IS NOT NULL THEN FALSE
           WHEN EXISTS(SELECT 1 FROM variation_orders successor
                        WHERE successor.client_id=vo.client_id
                          AND (successor.supersedes_id=vo.id OR successor.reverses_id=vo.id)
                          AND successor.status='issued') THEN FALSE
           ELSE TRUE END represented_in_current_contract
      FROM package_variation_account_authority_allocations a
      LEFT JOIN variation_order_lines vol ON vol.client_id=a.client_id AND vol.id=a.variation_order_line_id
      LEFT JOIN variation_orders vo ON vo.client_id=vol.client_id AND vo.id=vol.variation_order_id
      WHERE a.client_id=$1 AND a.variation_account_item_id=ANY($2::uuid[])
      ORDER BY a.created_at,a.id`, [clientId, ids]),
    db.query(`SELECT * FROM package_variation_account_authority_substitutions WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[]) ORDER BY created_at,id`, [clientId, ids]),
    db.query(`SELECT id,certificate_id,variation_account_item_id,application_variation_line_id,signed_current_assessment,previous_certified_at_lock,cumulative_certified_at_lock,source_authority_snapshot,locked_at,locked_by_user_id,status,version FROM package_variation_account_certificate_assessments WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[]) AND status<>'withdrawn' ORDER BY created_at,id`, [clientId, ids]),
    db.query(`SELECT l.variation_account_item_id,COALESCE(SUM(l.current_claim),0) contractor_claim
      FROM subcontract_payment_application_variation_lines l
      JOIN subcontract_payment_applications app ON app.id=l.application_id AND app.client_id=l.client_id
     WHERE l.client_id=$1 AND l.variation_account_item_id=ANY($2::uuid[])
       AND l.reconciliation_state='matched' AND app.status='recorded'
     GROUP BY l.variation_account_item_id`, [clientId, ids]),
    db.query(`SELECT DISTINCT link.commercial_event_id
      FROM variation_order_line_commercial_event_allocations link
      JOIN variation_order_lines line ON line.id=link.variation_order_line_id AND line.client_id=link.client_id
      JOIN variation_orders vo ON vo.id=line.variation_order_id AND vo.client_id=line.client_id
     WHERE link.client_id=$1 AND vo.development_id=$2 AND vo.status='issued'`, [clientId, developmentId]),
    db.query(`SELECT id,variation_account_item_id,prior_qs_forecast,new_qs_forecast,reason,item_version,
        actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name,created_at
      FROM package_variation_account_forecast_history
      WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[])
      ORDER BY variation_account_item_id,item_version,created_at,id`, [clientId, ids]),
  ]);
  const group = (rows, key) => rows.reduce((map, row) => {
    const id = row[key];
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(row);
    return map;
  }, new Map());
  const allocationsByItem = group(allocationRows, 'variation_account_item_id');
  const substitutionsByItem = group(substitutionRows, 'variation_account_item_id');
  const assessmentsByItem = group(assessmentRows, 'variation_account_item_id');
  const forecastHistoryByItem = group(forecastHistoryRows, 'variation_account_item_id');
  const claims = new Map(claimRows.map((row) => [row.variation_account_item_id, row.contractor_claim]));
  const supersededCeIds = new Set(supersededCeRows.map((row) => String(row.commercial_event_id)));

  const histories=new Map();for(const row of itemRows)if(!histories.has(row.package_id))histories.set(row.package_id,await require('./variationCertificationIntegrity').loadPositions(db,clientId,row.package_id));
  return itemRows.map((row) => calculateVariationExposure({
    certificationPosition:histories.get(row.package_id).position('va',row.id),
    item: {
      id: row.id,
      reference: row.variation_reference,
      description: row.description,
      status: row.status,
      version: row.version,
      developmentId: row.development_id,
      packageId: row.package_id,
      costCode: row.cost_code,
      costCodeId: row.cost_code_id || null,
      variationGroupId: row.variation_group_id || null,
      sourceCommercialEventId: row.source_commercial_event_id || null,
      contractorValue: row.current_contractor_value,
      contractorClaim: claims.get(row.id) ?? null,
      qsForecast: row.current_qs_forecast,
      forecastStatus: row.forecast_status,
      forecastHistory: (forecastHistoryByItem.get(row.id) || []).map((entry) => ({
        id: entry.id,
        priorValue: entry.prior_qs_forecast == null ? null : Number(entry.prior_qs_forecast),
        newValue: Number(entry.new_qs_forecast),
        reason: entry.reason,
        itemVersion: Number(entry.item_version),
        at: entry.created_at,
        actor: {
          userId: entry.actor_user_id,
          membershipId: entry.actor_membership_id,
          providerUserId: entry.actor_provider_user_id,
          displayName: entry.actor_display_name,
        },
      })),
    },
    packageCostCode: row.package_cost_code,
    packageIdentityBasis: row.package_identity_basis,
    allocations: (allocationsByItem.get(row.id) || []).map((allocationRow) => ({
      ...mapAllocation(allocationRow),
      sourceStatus: allocationRow.live_source_status || allocationRow.source_status_snapshot,
      representedInCurrentContract: allocationRow.source_type === 'commercial_event'
        ? !supersededCeIds.has(String(allocationRow.commercial_event_id))
        : allocationRow.represented_in_current_contract !== false,
    })),
    substitutions: (substitutionsByItem.get(row.id) || []).map(mapSubstitution),
    lockedAssessments: (assessmentsByItem.get(row.id) || []).filter((assessment) => !assessment.status || assessment.status === 'locked').map((assessment) => ({
      id: assessment.id,
      certificateId: assessment.certificate_id,
      applicationVariationLineId: assessment.application_variation_line_id,
      currentAssessment: Number(assessment.signed_current_assessment),
      previousCertifiedAtLock: assessment.previous_certified_at_lock==null?null:Number(assessment.previous_certified_at_lock),
      cumulativeCertifiedAtLock: Number(assessment.cumulative_certified_at_lock),
      sourceAuthoritySnapshot: assessment.source_authority_snapshot,
      lockedAt: assessment.locked_at,
      lockedByUserId: assessment.locked_by_user_id,
      version: Number(assessment.version),
    })),
    draftAssessments: (assessmentsByItem.get(row.id) || []).filter((assessment) => assessment.status === 'draft').map((assessment) => ({
      id: assessment.id,
      currentAssessment: Number(assessment.signed_current_assessment),
      version: Number(assessment.version),
    })),
  }));
}

module.exports = {
  CALCULATION_VERSION,
  EXCEPTIONS,
  calculateVariationExposure,
  directionalEnvelope,
  loadVariationExposureFacts,
};
