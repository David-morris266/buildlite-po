/**
 * BL-012C / BL-012D — CVR forecast engine (system facts + QS judgement).
 * System Forecast hierarchy per Doc 40 — Commercial Cost Code Architecture.
 */

import {
  roundMoney,
  calculateCostToComplete,
  calculateIncurredCost,
  calculateVariance,
  getVarianceState,
} from './cvrCalculations.js';

/**
 * Baseline retention model:
 * recognised obligation = max(commitment, certified, current cost)
 * uncommitted forecast = max(current budget - recognised obligation, 0)
 * system forecast = recognised obligation + uncommitted forecast
 */
export function calculateRecognisedObligation({ committed, certified, currentCost }) {
  return Math.max(
    0,
    roundMoney(committed) ?? 0,
    roundMoney(certified) ?? 0,
    roundMoney(currentCost) ?? 0,
  );
}

export function calculateUncommittedForecast(currentBudget, recognisedObligation = 0) {
  const budget = roundMoney(currentBudget) ?? 0;
  const obligation = roundMoney(recognisedObligation) ?? 0;
  return roundMoney(Math.max(budget - obligation, 0));
}

export function calculateSystemForecast({
  currentBudget,
  recognisedObligation = null,
  committed,
  certified,
  currentCost,
  actualCost,
}) {
  const obligation = recognisedObligation == null
    ? calculateRecognisedObligation({ committed, certified, currentCost: currentCost ?? actualCost })
    : roundMoney(recognisedObligation) ?? 0;
  return roundMoney(obligation + calculateUncommittedForecast(currentBudget, obligation));
}

export function calculateFinalForecast(
  systemForecast,
  commercialAdjustment = 0,
  expectedLiability = 0,
  vaExposureUplift = 0,
  recognisedObligation = null,
  changeExposure = null,
  forecastFloor = null,
) {
  const toPence = (value) => Math.round((Number(value) || 0) * 100);
  const exposure = changeExposure == null ? toPence(expectedLiability) + toPence(vaExposureUplift) : toPence(changeExposure);
  const additions = exposure + toPence(commercialAdjustment);

  if (systemForecast == null || systemForecast === '') {
    const forecast = additions / 100;
    return forecast === 0 ? null : forecast;
  }

  const system = roundMoney(systemForecast);
  if (system == null) {
    const forecast = additions / 100;
    return forecast === 0 ? null : forecast;
  }

  const provisional = (toPence(system) + additions) / 100;
  if (recognisedObligation == null) return provisional;

  // The floor constrains favourable Commercial Adjustment only. Signed CE/VA
  // credits remain authoritative and therefore participate in the floor.
  const exposureFloor = (
    toPence(recognisedObligation) +
    exposure
  ) / 100;
  return Math.max(provisional, forecastFloor==null?exposureFloor:forecastFloor);
}

export function getAdjustmentState(commercialAdjustment) {
  const value = roundMoney(commercialAdjustment) ?? 0;
  if (value > 0.005) return 'positive';
  if (value < -0.005) return 'negative';
  return 'zero';
}

export function validateCommercialAdjustment(commercialAdjustment, commercialReason) {
  const adjustment = roundMoney(commercialAdjustment) ?? 0;
  const reason = String(commercialReason || '').trim();
  const errors = [];

  if (Math.abs(adjustment) > 0.005 && !reason) {
    errors.push('Commercial reason is required when Projected Adjustment is not zero.');
  }

  return {
    commercialAdjustment: adjustment,
    commercialReason: reason,
    errors,
    valid: errors.length === 0,
  };
}

export function applyCostCentreSaveToCvrRow(row, savedCentre = {}) {
  return enrichCvrForecastRow({
    ...row,
    id: savedCentre.id || row.id,
    version: savedCentre.version ?? row.version,
    originalBudget:
      savedCentre.originalBudget !== undefined
        ? savedCentre.originalBudget
        : row.originalBudget,
    currentBudget:
      savedCentre.currentBudget !== undefined
        ? savedCentre.currentBudget
        : row.currentBudget,
    commercialAdjustment:
      savedCentre.commercialAdjustment !== undefined
        ? savedCentre.commercialAdjustment
        : row.commercialAdjustment,
    commercialReason:
      savedCentre.commercialReason !== undefined
        ? savedCentre.commercialReason
        : row.commercialReason,
    adjustmentHistory: savedCentre.adjustmentHistory || row.adjustmentHistory,
    commercialNotes:
      savedCentre.commercialNotes ?? savedCentre.notes ?? row.commercialNotes,
    manualAccrual:
      savedCentre.manualAccrual !== undefined
        ? savedCentre.manualAccrual
        : row.manualAccrual,
  });
}


// Reconcile only identified VA obligations with the existing CVR fact envelope.
// Actuals/accruals are never reduced or declared matched by this calculation.
function variationForecastOverlap(row, recognised, system, currentCost) {
  const p=v=>Math.round((Number(v)||0)*100), m=v=>v/100;
  const evidence=row.changeExposureEvidence||[];
  const identified=evidence.filter(e=>e.va&&(e.va.effectiveVaExposure??e.va.knownMinimumExposure)!=null&&e.va.cumulativeLockedCertification!=null);
  if(!identified.length)return null;
  const seen=new Set();let formal=0,certified=0,full=0,positive=0,negative=0,raw=0;
  function incremental(value,absorbed){const v=p(value),a=p(absorbed);return !a||Math.sign(v)!==Math.sign(a)?v:(v>0?Math.max(0,v-a):Math.min(0,v-a));}
  for(const e of evidence){
    const original=p(e.incrementalExposure??e.resultingExposure);raw+=original;
    let value=original;
    if(e.va&&(e.va.effectiveVaExposure??e.va.knownMinimumExposure)!=null&&e.va.cumulativeLockedCertification!=null){
      const id=e.va.variationAccountItemId||e.va.id;if(!id||seen.has(id))return null;seen.add(id);
      formal+=p(e.va.authorityAlreadyInCurrentContract);certified+=p(e.va.cumulativeLockedCertification);
      let envelope=e.suppressedByTreatment?0:p(e.va.effectiveVaExposure??e.va.knownMinimumExposure);
      const expected=p(e.expectedLiability);
      if(!e.suppressedByTreatment&&expected){if(envelope&&Math.sign(expected)!==Math.sign(envelope))return null;envelope=expected>0?Math.max(envelope,expected):Math.min(envelope,expected);}
      value=incremental(m(envelope),e.absorbedAtSiteStart);
      if(value>0)positive+=value;else negative+=value;
    }
    full+=value;
  }
  const allNegative=evidence.reduce((sum,e)=>{if(e.va&&seen.has(e.va.variationAccountItemId||e.va.id))return sum;return sum+Math.min(0,p(e.incrementalExposure??e.resultingExposure));},negative);
  const baseObligation=Math.max(0,p(row.committed)-formal,p(row.certified)-certified,p(currentCost));
  const baseSystem=Math.max(p(row.currentBudget),baseObligation);
  const contribution=p(system)-baseSystem;
  const overlap=contribution>=0?Math.min(contribution,positive):Math.max(contribution,negative);
  const change=full-overlap;
  const nonAccountingBase=Math.max(0,p(row.committed)-formal,p(row.certified)-certified);
  const floor=Math.max(p(recognised)+allNegative,nonAccountingBase+full);
  return {calculationVersion:'cvr_va_overlap_v1',minimumOnly:evidence.some(e=>e.va?.finalForecastPending),rawChangeExposure:m(raw),fullIncrementalExposure:m(full),formalAuthority:m(formal),certifiedVariation:m(certified),systemOverlap:m(overlap),netChangeExposure:m(change),forecastFloor:m(floor),accountingOverlapUncertain:row.actualCost==null||p(currentCost)>nonAccountingBase,reason:evidence.some(e=>e.va?.finalForecastPending)?'Known minimum liability only; final QS Forecast remains unassessed. Accounting overlap, where relevant, still requires QS judgement.':row.actualCost==null||p(currentCost)>nonAccountingBase?'Accounting/accrual overlap with anticipated variation liability is unverified. QS Projected Adjustment and reason may reconcile it; accounting evidence is unchanged.':null,variationIds:[...seen]};
}

// Valhalla UAT S0019 (7 December 2026). Formal authority (an issued VO line or approved CE in the
// current contract) that formalises an identified variation is already counted once as variation
// liability additional to budget. Formalising it must not consume the budget's uncommitted
// allowance (which would silently absorb the variation and change the EFC); it moves the liability
// from unresolved exposure to commitment. Only the part of each variation not explicitly absorbed at
// Site Start is released, and only certification covered by that formal authority. Actual cost,
// payment-discovered certification without formal authority, held/excluded treatments and
// absorbed amounts keep their existing rule, so no allowance already consumed is released.
export function formalVariationBudgetRelease(row, currentCost) {
  const p=v=>Math.round((Number(v)||0)*100), m=v=>v/100;
  const within=(value,cap)=>!value||!cap||Math.sign(value)!==Math.sign(cap)?0:(value>0?Math.min(value,cap):Math.max(value,cap));
  const seen=new Set();let formal=0,certified=0;
  for(const e of row.changeExposureEvidence||[]){
    if(!(e.va&&(e.va.effectiveVaExposure??e.va.knownMinimumExposure)!=null&&e.va.cumulativeLockedCertification!=null))continue;
    const id=e.va.variationAccountItemId||e.va.id;if(!id||seen.has(id))return null;seen.add(id);
    if(e.suppressedByTreatment)continue;
    let envelope=p(e.va.effectiveVaExposure??e.va.knownMinimumExposure);
    const expected=p(e.expectedLiability);
    if(expected){if(envelope&&Math.sign(expected)!==Math.sign(envelope))return null;envelope=expected>0?Math.max(envelope,expected):Math.min(envelope,expected);}
    const absorbed=p(e.absorbedAtSiteStart);
    const additional=!absorbed||Math.sign(envelope)!==Math.sign(absorbed)?envelope:(envelope>0?Math.max(0,envelope-absorbed):Math.min(0,envelope-absorbed));
    const formalItem=within(p(e.va.authorityAlreadyInCurrentContract),additional);
    formal+=formalItem;certified+=within(p(e.va.cumulativeLockedCertification),formalItem);
  }
  if(!formal)return null;
  return {calculationVersion:'cvr_formal_variation_release_v1',formalAuthority:m(formal),coveredCertification:m(certified),
    baseObligation:calculateRecognisedObligation({committed:m(p(row.committed)-formal),certified:m(p(row.certified)-certified),currentCost})};
}

export function enrichCvrForecastRow(row) {
  const manualAccrual = roundMoney(row.manualAccrual) ?? 0;
  const currentCost = calculateIncurredCost(row.actualCost, manualAccrual);
  const recognisedObligation = calculateRecognisedObligation({
    committed: row.committed,
    certified: row.certified,
    currentCost,
  });
  let uncommittedForecast = calculateUncommittedForecast(
    row.currentBudget,
    recognisedObligation,
  );
  let systemForecast = calculateSystemForecast({
    currentBudget: row.currentBudget,
    recognisedObligation,
  });

  const commercialAdjustment = roundMoney(row.commercialAdjustment) ?? 0;
  const expectedLiability = roundMoney(row.expectedLiability) ?? 0;
  const vaExposureUplift = roundMoney(row.vaExposureUplift) ?? 0;
  let changeExposure = row.changeExposure == null ? roundMoney(expectedLiability + vaExposureUplift) ?? 0 : roundMoney(row.changeExposure) ?? 0;
  let overlap=variationForecastOverlap(row,recognisedObligation,systemForecast,currentCost);
  const release=overlap?formalVariationBudgetRelease(row,currentCost):null;
  if(release){
    const releasedUncommitted=calculateUncommittedForecast(row.currentBudget,release.baseObligation);
    const releasedSystem=roundMoney(recognisedObligation+releasedUncommitted);
    const releasedOverlap=variationForecastOverlap(row,recognisedObligation,releasedSystem,currentCost);
    if(releasedOverlap){uncommittedForecast=releasedUncommitted;systemForecast=releasedSystem;overlap={...releasedOverlap,budgetAllowanceRelease:release};}
  }
  if(overlap)changeExposure=overlap.netChangeExposure;
  const finalForecast = calculateFinalForecast(
    systemForecast,
    commercialAdjustment,
    expectedLiability,
    vaExposureUplift,
    recognisedObligation,
    changeExposure,
    overlap?.forecastFloor??null,
  );
  const costToComplete = calculateCostToComplete(finalForecast, row.actualCost, manualAccrual);
  const variance = calculateVariance(row.currentBudget, finalForecast);

  return {
    ...row,
    ...(overlap?{forecastOverlapEvidence:overlap,displayMetadata:{...(row.displayMetadata||{}),forecastOverlap:overlap,...(row.displayMetadata?.commercialEvidence?{commercialEvidence:{...row.displayMetadata.commercialEvidence,exposure:{...row.displayMetadata.commercialEvidence.exposure,total:changeExposure,authoritativeTotal:changeExposure,supportingTotal:Math.round(((row.displayMetadata.commercialEvidence.exposure?.items||[]).filter(i=>i.type!=='variation_forecast_overlap').reduce((sum,i)=>sum+Number(i.includedAmount||0),0)+changeExposure-overlap.rawChangeExposure)*100)/100,reconciliation:row.displayMetadata.commercialEvidence.exposure?.reconciliation||'unreconciled',items:[...(row.displayMetadata.commercialEvidence.exposure?.items||[]).filter(i=>i.type!=='variation_forecast_overlap'),{type:'variation_forecast_overlap',reference:'VA forecast reconciliation',amount:Math.round((changeExposure-overlap.rawChangeExposure)*100)/100,includedAmount:Math.round((changeExposure-overlap.rawChangeExposure)*100)/100,description:overlap.reason||'Known variation obligation counted once',authority:{calculationVersion:overlap.calculationVersion}}]}}}:{})}}:{}),
    manualAccrual,
    currentCost,
    recognisedObligation,
    uncommittedForecast,
    systemForecast,
    expectedLiability,
    vaExposureUplift,
    changeExposure,
    commercialAdjustment,
    commercialReason: String(row.commercialReason || ''),
    finalForecast,
    forecastFinalCost: finalForecast,
    costToComplete,
    variance,
    varianceState: getVarianceState(variance),
    adjustmentState: getAdjustmentState(commercialAdjustment),
  };
}
