const test=require('node:test'),assert=require('node:assert/strict');
const {planRetirements,planFormalCreditSources}=require('../services/paymentAuthorityCreditRetirement');
const {historicalCreditExceptions}=require('../services/paymentAuthorityCreditRetirement');
const origin=(id,amount,assessmentId=id)=>({id,sourceType:'payment_authority',allocationKind:'authority',allocatedAmount:amount,assessmentId,createdAt:id});
const args=(amount=-2000)=>({assessment:{id:'credit',variation_account_item_id:'va'},classification:{correctionOfPriorCertification:amount},allocations:[origin('a',5000)],originalAssessments:[{id:'a',signed_current_assessment:5000}]});
test('partial/full credits retire oldest effective exceptional PA without reusable balances',()=>{
 for(const credit of [-2000,-5000,-6000]){const x=args(credit);assert.equal(planRetirements(x).reduce((s,r)=>s+r.amount,0),Math.max(-5000,credit));}
 assert.equal(planRetirements({...args(),alreadyRetired:2000}).length,0);
});
test('signed omission corrections retire negative PA in the opposite direction',()=>{
 const x=args(2000);x.allocations=[origin('a',-5000)];x.originalAssessments=[{id:'a',signed_current_assessment:-5000}];assert.equal(planRetirements(x)[0].amount,2000);
});
test('explicit formal expenditure attribution preserves unrelated PA',()=>{
 const x=args();x.originalAssessments.push({id:'formal',signed_current_assessment:3000});x.assessment.source_authority_snapshot={creditAttribution:[{assessmentId:'formal',amount:-2000}]};assert.deepEqual(planRetirements(x),[]);
 x.assessment.source_authority_snapshot.creditAttribution=[{assessmentId:'a',amount:-2000}];assert.equal(planRetirements(x)[0].originalAllocationId,'a');
});
test('contradictory and foreign attribution is an identity-local 409',()=>{
 const x=args();x.assessment.source_authority_snapshot={creditAttribution:[{assessmentId:'foreign',amount:-2000}]};assert.throws(()=>planRetirements(x),{status:409});
 x.assessment.source_authority_snapshot.creditAttribution=[{assessmentId:'a',amount:2000}];assert.throws(()=>planRetirements(x),{status:409});
});

test('repeated explicit credits cannot reuse original expenditure even where another assessment uses the same formal source',()=>{
 const x=args();x.originalAssessments.push({id:'formal',signed_current_assessment:3000},{id:'earlier-credit',signed_current_assessment:-2000,source_authority_snapshot:{authorityClassification:{creditAttribution:[{assessmentId:'formal',amount:-2000}]}}});
 x.assessment.source_authority_snapshot={creditAttribution:[{assessmentId:'formal',amount:-2000}]};
 assert.throws(()=>planRetirements(x),{status:409});
 x.assessment.source_authority_snapshot.creditAttribution[0].amount=-1000;
 x.classification.correctionOfPriorCertification=-1000;
 assert.deepEqual(planRetirements(x),[]);
});

test('frozen attribution and retirement count the same earlier credit only once',()=>{
 const x=args(-2000);x.originalAssessments.push({id:'earlier-credit',signed_current_assessment:-2000,source_authority_snapshot:{authorityClassification:{creditAttribution:[{assessmentId:'a',amount:-2000}]}}});
 x.allocations.push({...origin('retired',-2000,'earlier-credit'),allocationKind:'credit_retirement',reversesAllocationId:'a'});
 x.assessment.source_authority_snapshot={creditAttribution:[{assessmentId:'a',amount:-2000}]};
 assert.equal(planRetirements(x)[0].amount,-2000);
});

test('partial attribution and the PA-first remainder persist one retirement per original grant',()=>{
 const x=args();x.assessment.source_authority_snapshot={creditAttribution:[{assessmentId:'a',amount:-1000}]};
 assert.deepEqual(planRetirements(x),[{originalAllocationId:'a',originalAssessmentId:'a',amount:-2000}]);
});

test('a larger original assessment does not permit repeated credit of its smaller formal-backed portion',()=>{
 const x=args();x.allocations.push({id:'formal-source',sourceType:'commercial_event',allocationKind:'authority',allocatedAmount:8000});
 x.originalAssessments.push({id:'mixed',signed_current_assessment:5000,source_authority_snapshot:{authorityClassification:{supportingSources:[{allocationId:'formal-source',appliedAmount:3000}]}}},{id:'prior-credit',signed_current_assessment:-2000,source_authority_snapshot:{authorityClassification:{creditAttribution:[{assessmentId:'mixed',allocationId:'formal-source',amount:-2000}]}}});
 x.assessment.source_authority_snapshot={creditAttribution:[{assessmentId:'mixed',allocationId:'formal-source',amount:-2000}]};
 assert.throws(()=>planRetirements(x),{status:409});
});
test('PA-first mixed sources retire only unsubstituted residual and preserve formal VO',()=>{
 const x=args();x.allocations.push({id:'vo',sourceType:'variation_order_line',allocationKind:'authority',allocatedAmount:4000,representedInCurrentContract:true});x.substitutions=[{id:'sub',predecessorAllocationId:'a',successorAllocationId:'vo',substitutedAmount:4000}];assert.equal(planRetirements(x)[0].amount,-1000);
 x.substitutions[0].substitutedAmount=5000;x.allocations[1].allocatedAmount=5000;assert.deepEqual(planRetirements(x),[]);
 x.allocations[1].representedInCurrentContract=false;assert.throws(()=>planRetirements(x),{status:409});
});
test('past retirements reduce availability, never retire a future or different assessment grant',()=>{
 const x=args(-5000);x.allocations.push({...origin('retired',-2000,'credit-before'),allocationKind:'credit_retirement',reversesAllocationId:'a'});x.allocations.push(origin('future',5000,'future-assessment'));assert.equal(planRetirements(x).reduce((s,r)=>s+r.amount,0),-3000);
});
test('signed formal credit releases only consumed support after PA-first retirement',()=>{
 for(const sign of [1,-1]){
  const source={id:'ce',sourceType:'commercial_event',effectiveAmount:sign*3000,sourceReference:'CE',createdAt:'2026-01-01'};
  const input={assessment:{currentAssessment:-sign*2500,previousCertified:sign*5000},projection:{allocations:[source]},priorConsumption:new Map([['ce',sign*3000]]),priorPa:2000,originals:[],substitutions:[],attribution:null,retirements:[{originalAllocationId:'pa',amount:-sign*2000}]};
  const releases=planFormalCreditSources(input);assert.equal(releases[0].appliedAmount,-sign*500);assert.equal(releases[0].allocationId,'ce');assert.equal(source.effectiveAmount,sign*3000);
  input.assessment.currentAssessment=-sign*1000;input.retirements=[{originalAllocationId:'pa',amount:-sign*1000}];assert.deepEqual(planFormalCreditSources(input),[]);
 }
});

test('historical credit disclosure needs no cash decision and does not treat absent evidence as zero',()=>{
 const old={id:'legacy-credit',certificateId:'legacy-certificate',currentAssessment:-2000,previousCertifiedAtLock:5000,sourceAuthoritySnapshot:{authorityClassification:{effectivePaymentAuthority:5000}}};
 assert.equal(historicalCreditExceptions([old])[0].unretiredAmount,2000);
 const retired=[{allocationKind:'credit_retirement',creditAssessmentId:old.id,allocatedAmount:-2000}];assert.deepEqual(historicalCreditExceptions([old],retired),[]);
 assert.equal(historicalCreditExceptions([{...old,sourceAuthoritySnapshot:{}}])[0].unretiredAmount,null);
 assert.equal(historicalCreditExceptions([{...old,previousCertifiedAtLock:null}])[0].correction,null);
 assert.deepEqual(historicalCreditExceptions([{...old,sourceAuthoritySnapshot:{authorityClassification:{effectivePaymentAuthority:0,effectiveCeAuthority:5000,effectiveVoAuthority:0}}}]),[],'Formal-only credit does not retire PA');
 assert.equal(historicalCreditExceptions([{...old,sourceAuthoritySnapshot:{authorityClassification:{effectivePaymentAuthority:0,effectiveCeAuthority:0,effectiveVoAuthority:0}}}])[0].unretiredAmount,null,'A historical credit before commercial authority is not proof that a later PA grant is safe');
 assert.deepEqual(historicalCreditExceptions([{...old,sourceAuthoritySnapshot:{authorityClassification:{creditRetirementEvaluationVersion:'locked_credit_retirement_v1'}}}]),[]);
});
