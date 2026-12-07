/**
 * BL-031E.2 — Server-side BL-031D commercial formulas.
 * Port of client cvrCalculations / cvrForecastEngine / cvrCertifiedValue.
 * Do not invent a new commercial rule here.
 */

const {
  APPROVED_CERTIFICATE_STATUSES,
  CERTIFICATE_RECOVERY_LINE_TYPE,
} = require("./cvrCloseConstants");

function roundMoney(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function moneyValueExists(value) {
  if (value == null || value === "") return false;
  const money = roundMoney(value);
  return money != null && Math.abs(money) > 0.005;
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normaliseCostCodeKey(costCode) {
  const raw = String(costCode || "").trim();
  if (!raw) return "";

  let codePart = raw.split("—")[0].split(" - ")[0].split(" – ")[0].trim();
  if (codePart.includes("-") && !/\s/.test(codePart)) {
    const hyphenParts = codePart.split("-");
    if (hyphenParts.length === 2 && hyphenParts[0].length <= 12) {
      codePart = hyphenParts[0].trim();
    }
  }

  return codePart.replace(/\s+/g, "").toLowerCase();
}

function buildCostCodeLabel(costCodeKey, fallback = "") {
  const value = String(fallback || costCodeKey || "").trim();
  return value || costCodeKey || "—";
}

function calculateRecognisedObligation({ committed, certified, currentCost }) {
  return Math.max(
    0,
    roundMoney(committed) ?? 0,
    roundMoney(certified) ?? 0,
    roundMoney(currentCost) ?? 0
  );
}

function calculateUncommittedForecast(currentBudget, recognisedObligation = 0) {
  const budget = roundMoney(currentBudget) ?? 0;
  const obligation = roundMoney(recognisedObligation) ?? 0;
  return roundMoney(Math.max(budget - obligation, 0));
}

function calculateSystemForecast({ currentBudget, recognisedObligation = null, committed, certified, currentCost, actualCost }) {
  const obligation = recognisedObligation == null
    ? calculateRecognisedObligation({ committed, certified, currentCost: currentCost ?? actualCost })
    : roundMoney(recognisedObligation) ?? 0;
  return roundMoney(obligation + calculateUncommittedForecast(currentBudget, obligation));
}

function calculateFinalForecast(systemForecast, commercialAdjustment = 0, expectedLiability = 0, vaExposureUplift = 0, recognisedObligation = null, changeExposure = null, forecastFloor = null) {
  const toPence = (value) => Math.round((Number(value) || 0) * 100);
  const exposure = changeExposure == null ? toPence(expectedLiability) + toPence(vaExposureUplift) : toPence(changeExposure);
  const additions = exposure + toPence(commercialAdjustment);

  if (systemForecast == null || systemForecast === "") {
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
  const exposureFloor = (
    toPence(recognisedObligation) +
    exposure
  ) / 100;
  return Math.max(provisional, forecastFloor==null?exposureFloor:forecastFloor);
}

function calculateIncurredCost(actualCost, manualAccrual = 0) {
  if (actualCost == null || actualCost === "") return null;
  const actual = roundMoney(actualCost);
  if (actual == null) return null;
  return roundMoney(actual + (roundMoney(manualAccrual) ?? 0));
}

function calculateCostToComplete(forecastFinalCost, actualCost, manualAccrual = 0) {
  const forecast = roundMoney(forecastFinalCost);
  if (forecast == null) return null;
  const incurred = calculateIncurredCost(actualCost, manualAccrual);
  if (incurred == null) return roundMoney(forecast - (roundMoney(actualCost) ?? 0));
  return roundMoney(forecast - incurred);
}

function calculateVariance(currentBudget, forecastFinalCost) {
  const budget = roundMoney(currentBudget) ?? 0;
  const forecast = roundMoney(forecastFinalCost);
  if (forecast == null) return null;
  return roundMoney(budget - forecast);
}

function calculateOutstandingCertified(certified, actualCost) {
  // Same commercial formula as client Summary "Certified Not in Ledger"
  // when both certified and actual exist: max(0, certified - actual).
  if (certified == null) return null;
  if (actualCost == null) return null;
  const certifiedValue = roundMoney(certified);
  if (certifiedValue == null) return null;
  const actual = roundMoney(actualCost);
  if (actual == null) return null;
  return roundMoney(Math.max(0, certifiedValue - actual));
}

function sumNullable(values) {
  let hasValue = false;
  let total = 0;

  for (const value of values) {
    const n = roundMoney(value);
    if (n == null) continue;
    hasValue = true;
    total += n;
  }

  return hasValue ? roundMoney(total) : null;
}

function readCertificateMoney(...values) {
  for (const value of values) {
    if (value == null || value === "") continue;
    const money = roundMoney(value);
    if (money != null) return money;
  }
  return null;
}

function isApprovedCommercialCertificate(certificate) {
  return APPROVED_CERTIFICATE_STATUSES.has(String(certificate?.status || ""));
}

function reconstructGrossWorks(certificate) {
  const snapshotTotals = certificate?.valuationSnapshot?.totals || {};
  const frozenGross = readCertificateMoney(
    certificate?.grossValue,
    snapshotTotals.grossWorksThisCertificate,
    snapshotTotals.grossThisCertificate
  );
  if (frozenGross != null) return frozenGross;

  const matrixGross = readCertificateMoney(
    certificate?.matrixGross,
    snapshotTotals.matrixGrossThisCertificate
  );
  const commercialEventGross = readCertificateMoney(
    certificate?.commercialEventGross,
    snapshotTotals.commercialEventGrossThisCertificate
  );
  if (matrixGross == null && commercialEventGross == null) return null;
  return roundMoney((matrixGross ?? 0) + (commercialEventGross ?? 0));
}

function reconstructRecoverySigned(certificate) {
  const snapshotTotals = certificate?.valuationSnapshot?.totals || {};
  const frozenHeader = readCertificateMoney(
    certificate?.recoverySigned,
    snapshotTotals.recoveryDeductionSigned
  );
  if (frozenHeader != null) return frozenHeader;

  const frozenLines =
    certificate?.commercialLines ||
    certificate?.valuationSnapshot?.commercialLines ||
    [];
  return (
    roundMoney(
      (Array.isArray(frozenLines) ? frozenLines : [])
        .filter((line) => line?.lineType === CERTIFICATE_RECOVERY_LINE_TYPE)
        .reduce((sum, line) => sum + toNumber(line.amountThisCertificate), 0)
    ) ?? 0
  );
}

function getApprovedCertificateValue(certificate) {
  if (!isApprovedCommercialCertificate(certificate)) return 0;

  const grossWorks = reconstructGrossWorks(certificate);
  if (grossWorks == null) return null;

  return roundMoney(grossWorks + reconstructRecoverySigned(certificate));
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
function formalVariationBudgetRelease(row, currentCost) {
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

function enrichCvrForecastRow(row) {
  const manualAccrual = roundMoney(row.manualAccrual) ?? 0;
  const currentCost = calculateIncurredCost(row.actualCost, manualAccrual);
  const recognisedObligation = calculateRecognisedObligation({
    committed: row.committed,
    certified: row.certified,
    currentCost,
  });
  let uncommittedForecast = calculateUncommittedForecast(row.currentBudget, recognisedObligation);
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
    overlap?.forecastFloor??null
  );
  const costToComplete = calculateCostToComplete(
    finalForecast,
    row.actualCost,
    manualAccrual
  );
  const variance = calculateVariance(row.currentBudget, finalForecast);
  const outstandingCertified = calculateOutstandingCertified(
    row.certified,
    row.actualCost
  );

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
    finalForecast,
    costToComplete,
    outstandingCertified,
    variance,
  };
}

function buildCvrTotals(rows) {
  return {
    currentBudget: sumNullable(rows.map((row) => row.currentBudget)) ?? 0,
    committed: sumNullable(rows.map((row) => row.committed)) ?? 0,
    certified: sumNullable(rows.map((row) => row.certified)) ?? 0,
    actualCost: sumNullable(rows.map((row) => row.actualCost)) ?? 0,
    systemForecast: sumNullable(rows.map((row) => row.systemForecast)) ?? 0,
    expectedLiability: sumNullable(rows.map((row) => row.expectedLiability)) ?? 0,
    vaExposureUplift: sumNullable(rows.map((row) => row.vaExposureUplift)) ?? 0,
    changeExposure: sumNullable(rows.map((row) => row.changeExposure)) ?? 0,
    outstandingCertified: sumNullable(rows.map((row) => row.outstandingCertified)) ?? 0,
    commercialAdjustment: sumNullable(rows.map((row) => row.commercialAdjustment)) ?? 0,
    manualAccrual: sumNullable(rows.map((row) => row.manualAccrual)) ?? 0,
    currentCost: sumNullable(rows.map((row) => row.currentCost)) ?? 0,
    recognisedObligation: sumNullable(rows.map((row) => row.recognisedObligation)) ?? 0,
    uncommittedForecast: sumNullable(rows.map((row) => row.uncommittedForecast)) ?? 0,
    finalForecast: sumNullable(rows.map((row) => row.finalForecast)) ?? 0,
    costToComplete: sumNullable(rows.map((row) => row.costToComplete)) ?? 0,
    variance: sumNullable(rows.map((row) => row.variance)) ?? 0,
  };
}

module.exports = {
  formalVariationBudgetRelease,
  roundMoney,
  moneyValueExists,
  toNumber,
  normaliseCostCodeKey,
  buildCostCodeLabel,
  calculateSystemForecast,
  calculateRecognisedObligation,
  calculateUncommittedForecast,
  calculateFinalForecast,
  calculateIncurredCost,
  calculateCostToComplete,
  calculateVariance,
  calculateOutstandingCertified,
  sumNullable,
  isApprovedCommercialCertificate,
  reconstructGrossWorks,
  reconstructRecoverySigned,
  getApprovedCertificateValue,
  enrichCvrForecastRow,
  buildCvrTotals,
};
