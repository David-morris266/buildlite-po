import { effectiveExpectedLiability } from '../commercialEvents/commercialEventExpectedLiability';

const knownMoney=v=>v!=null&&v!==''&&Number.isFinite(Number(v));

function eventExpectedValue(event) {
  if (event?.status !== 'submitted') return null;
  if (event.effectiveExpectedLiability != null) return Number(event.effectiveExpectedLiability);
  return effectiveExpectedLiability(event);
}

function sourceIds(vo) {
  return new Set((vo.sourceCommercialEvents || []).map(source => String(source.id || source.commercialEventId || '')));
}

export function buildPackageVariationRows({ events, variationOrders, variationItems, certification, packageExposure = null }) {
  const issued = variationOrders.filter(vo => vo.status === 'issued');
  const supersededIds = new Set(issued.map(vo => vo.supersedesId).filter(Boolean).map(String));
  const instructedEventIds = new Set(issued.flatMap(vo => [...sourceIds(vo)]).filter(Boolean));
  const reversingByPredecessor = new Map(issued.filter(vo => vo.reversesId).map(vo => [String(vo.reversesId), vo.displayReference]));
  const exposureEvidence = packageExposure?.ready ? packageExposure.evidence || [] : [];
  const exposureForCe = id => exposureEvidence.find(entry => String(entry.commercialEventId) === String(id));
  const exposureForVa = id => exposureEvidence.find(entry => String(entry.variationAccountItemId) === String(id));

  const ceRows = events.map(event => {
    const instructed = instructedEventIds.has(String(event.id));
    const exposure = exposureForCe(event.id);
    return {
      key: `ce:${event.id}`,
      kind: 'ce',
      id: event.id,
      reference: event.eventNumber || event.reference || event.id,
      description: event.description || event.title || '',
      costCodes: [event.costCode].filter(Boolean),
      contractorClaim: null,
      contractorPosition: null,
      forecast: eventExpectedValue(event),
      instructed: null,
      certified: null,
      unresolved: exposure?.linked ? null : exposure?.resultingExposure ?? null,
      remainingLiability:null,remainingState:'Unavailable',remainingNote:'CE remaining liability cannot be established from this register evidence. Open the CE and certification evidence; unknown certification is not zero.',
      exposureNote: exposure?.linked ? 'Combined with linked VA assessment' : null,
      status: instructed ? 'Replaced by issued VO' : event.status,
      attention: event.status === 'submitted' && !instructed,
      supporting: instructed || variationItems.some(item=>item.sourceCommercialEventId===event.id||(item.authority?.allocations||[]).some(a=>a.commercialEventId===event.id)),
      related: instructed
        ? issued.filter(vo => sourceIds(vo).has(String(event.id))).map(vo => vo.displayReference)
        : [],
      event,
    };
  });

  const voRows = variationOrders.map(vo => {
    const superseded = supersededIds.has(String(vo.id));
    const reversedBy = reversingByPredecessor.get(String(vo.id));
    const issuedAuthority = vo.status === 'issued';
    const linkedItems = variationItems.filter(item => (item.authority?.allocations || []).some(allocation =>
      allocation.sourceType === 'variation_order_line'
      && vo.lines?.some(line => String(line.id) === String(allocation.variationOrderLineId))
    ));
    const readyLines=(vo.lines||[]).map(line=>certification.find(r=>String(r.variationOrderId)===String(vo.id)&&String(r.variationOrderLineId)===String(line.id)));
    const complete=readyLines.length>0&&readyLines.every(line=>line&&!line.exception&&knownMoney(line.previouslyCertifiedValue)&&knownMoney(line.remainingCertifiableValue));
    return {
      key: `vo:${vo.id}`,
      remainingLiability:complete&&issuedAuthority&&!superseded&&!reversedBy?readyLines.reduce((sum,line)=>sum+Number(line.remainingCertifiableValue),0):null,
      remainingState:reversedBy?'Historical':issuedAuthority?'Unavailable':'Not issued',remainingNote:reversedBy?'Historical authority: review its reversal/successor evidence.':complete?'Remaining instructed value uses authoritative line certification availability; this is not an assumed QS final forecast.':'Full authoritative line certification evidence is missing or conflicted. Open the VO; no remaining balance has been assumed.',
      kind: 'vo',
      id: vo.id,
      reference: vo.displayReference,
      description: vo.description,
      costCodes: [...new Set((vo.lines || []).map(line => line.costCode).filter(Boolean))],
      contractorClaim: null,
      contractorPosition: null,
      forecast: null,
      instructed: issuedAuthority ? superseded ? 0 : Number(vo.totalNetValue || 0) : null,
      certified:complete?readyLines.reduce((sum,line)=>sum+Number(line.previouslyCertifiedValue),0):null,
      unresolved: null,
      status: superseded ? 'Superseded' : reversedBy ? `Reversed by ${reversedBy}` : vo.status,
      attention: (vo.sourceCertificationExceptions || []).length > 0,
      related: [
        ...(vo.sourceCommercialEvents || []).map(source => source.eventNumber || source.id),
        ...linkedItems.map(item => item.reference),
      ].filter(Boolean),
      supporting:linkedItems.length>0||superseded,
      vo,
    };
  });

  const vaRows = variationItems.map(item => ({
    key: `va:${item.id}`,
    kind: 'va',
    id: item.id,
    reference: item.reference,
    description: item.description,
    costCodes: [item.costCode].filter(Boolean),
    contractorClaim: item.contractorValue,
    applicationClaim: item.contractorClaim,
    contractorPosition: item.contractorValue,
    forecast: item.qsForecast,
    claimAssessmentDifference: item.contractorValue == null || item.qsForecast == null
      ? null
      : Number(item.contractorValue) - Number(item.qsForecast),
    instructed: item.authority?.effectiveVoAuthority,
    certified: item.cumulativeLockedCertification??null,
    remainingLiability:item.qsForecast==null||item.cumulativeLockedCertification==null?null:Number(item.qsForecast)-Number(item.cumulativeLockedCertification),
    remainingState:item.qsForecast==null?'Pending forecast':'Unavailable',
    unresolved: exposureForVa(item.id)?.resultingExposure ?? null,
    status: item.exposureClassification === 'fully_instructed' ? 'Fully instructed' : item.status,
    attention: item.forecastStatus === 'pending' || Boolean(item.authority?.exception),
    related: [
      events.find(event => String(event.id) === String(item.sourceCommercialEventId))?.eventNumber,
      ...(item.authority?.allocations || []).map(allocation => allocation.sourceReference),
    ].filter(Boolean),
    item,
  }));

  return [...ceRows, ...voRows, ...vaRows];
}
