// Phase 2A.2 independent numerical acceptance. No database reads or writes: production close engine receives complete, synthetic source fixtures.
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildCvrCloseCandidate}=require('../services/cvrCloseEngine');
const {sourceOk}=require('../services/cvrCloseSources');
const {calculateVariationExposure}=require('../services/cvrVariationExposure');
const {buildSubcontractOrderKey}=require('../services/packageKey');

async function candidate({budget=0,commitment=0,orderedCertified=0,variationCertified=0,formal=0,actual=0,accrual=0,adjustment=0,forecast=8000,pending=false,absorbed=0,extraVariations=[],otherPackage=null,linkedCe=null}={}){
 const developmentId='phase2a2-synthetic',orderKey=buildSubcontractOrderKey(developmentId,'supplier','4330');
 const item={id:'va',reference:'VA-ACCEPTANCE',status:'active',packageId:'package',developmentId,costCode:'4330',qsForecast:pending?null:forecast,...(linkedCe?{sourceCommercialEventId:linkedCe.id}:{})};
 const allocations=[];const substitutions=[];
 if(variationCertified)allocations.push({id:'pa',sourceType:'payment_authority',allocatedAmount:variationCertified,sourceReference:'PA',sourceStatus:'approved'});
 if(formal){allocations.push({id:'formal',sourceType:'variation_order_line',allocatedAmount:formal,sourceReference:'VO',sourceStatus:'issued',representedInCurrentContract:true});if(variationCertified)substitutions.push({id:'replacement',predecessorAllocationId:'pa',successorAllocationId:'formal',substitutedAmount:Math.sign(formal)*Math.min(Math.abs(formal),Math.abs(variationCertified))});}
 const exposure=calculateVariationExposure({item,packageCostCode:'4330',allocations,substitutions,lockedAssessments:variationCertified?[{id:'assessment',certificateId:'certificate',currentAssessment:variationCertified,lockedAt:'2026-11-28T00:00:00Z'}]:[]});
 assert.equal(exposure.ready,!pending,JSON.stringify(exposure.exceptions));
 const sources={
  development:sourceOk({id:developmentId}),period:sourceOk({id:'period',periodKey:'P01',status:'draft',commentary:{}}),
  inputs:sourceOk([{costCodeKey:'4330',originalBudget:budget,currentBudget:budget,manualAccrual:accrual,commercialAdjustment:adjustment,adjustmentReason:adjustment?'Explicit QS EFC judgement':''}]),
  purchaseOrders:sourceOk([{poNumber:'S-ACCEPTANCE',type:'S',developmentId,supplierId:'supplier',costCode:'4330',costRef:{developmentId,costCode:'4330'},approval:{status:'Approved'},status:'Approved',subtotal:commitment,totals:{net:commitment},items:[{costCode:'4330',amount:commitment}]}]),
  commercialEvents:sourceOk(linkedCe?[linkedCe]:[]),variationOrders:sourceOk(formal?[{id:'vo',orderKey,status:'issued',signedValue:formal,sourceCommercialEvents:[]}]:[]),
  certificates:sourceOk(orderedCertified||variationCertified?[{id:'certificate',orderKey,status:'locked',grossValue:orderedCertified+variationCertified,recoverySigned:0,matrixGross:orderedCertified,commercialEventGross:variationCertified}]:[]),
  ledger:sourceOk(actual?[{id:'invoice',costCodeKey:'4330',netAmount:actual,supplier:'Supplier',invoiceNumber:'INV-1',description:'Imported accounting evidence'}]:[]),
 };
 const exposures=[exposure,...extraVariations.map((v,i)=>calculateVariationExposure({item:{...item,id:'extra-'+i,qsForecast:v.forecast,sourceCommercialEventId:null},packageCostCode:'4330',lockedAssessments:v.certified?[{id:'extra-a-'+i,certificateId:'certificate',currentAssessment:v.certified,lockedAt:'2026-11-28T00:00:00Z'}]:[]}))];
 const extraCertified=extraVariations.reduce((sum,v)=>sum+Number(v.certified||0),0);if(extraCertified){if(!sources.certificates.value.length)sources.certificates.value.push({id:'certificate',orderKey,status:'locked',grossValue:0,recoverySigned:0,matrixGross:0,commercialEventGross:0});sources.certificates.value[0].grossValue+=extraCertified;sources.certificates.value[0].commercialEventGross+=extraCertified;}
 if(otherPackage){const key=buildSubcontractOrderKey(developmentId,'other','4330');sources.purchaseOrders.value.push({...sources.purchaseOrders.value[0],supplierId:'other',poNumber:'S-OTHER',subtotal:otherPackage.commitment,totals:{net:otherPackage.commitment},items:[{costCode:'4330',amount:otherPackage.commitment}]});sources.certificates.value.push({id:'other-cert',orderKey:key,status:'locked',grossValue:otherPackage.certified,recoverySigned:0});}
 const frozen=JSON.stringify(sources);
 const result=await buildCvrCloseCandidate({clientId:'synthetic-client',developmentId,periodId:'period',loadSources:async()=>({ok:true,sources}),variationExposureDocument:{items:exposures},...(absorbed?{developmentBudgetDocument:{positions:[{costCode:'4330',originalPence:budget*100,currentPence:budget*100}],absorbedChangeExposure:[{identity:linkedCe?'ce:'+linkedCe.id:'va:va',amountPence:absorbed*100}]}}:{})});
 assert.equal(result.ready,true,JSON.stringify(result.blockers));assert.equal(JSON.stringify(sources),frozen,'Calculation must not rewrite financial source evidence');
 const row=result.snapshot.rows.find(r=>r.costCodeKey==='4330');assert.ok(row);assert.equal(result.snapshot.finalForecast,row.finalForecast,'Summary reconciles to its sole cost-code row');
 return row;
}

for(const certified of [0,2000,5000,8000])test(`Acceptance A: no original budget/commitment, certified ${certified}, EFC 8000`,async()=>{
 const row=await candidate({variationCertified:certified});assert.equal(row.finalForecast,8000);
});
for(const certified of [2000,5000,8000]){
 test(`Acceptance B: ordered works fully certified plus variation ${certified}, EFC 108000`,async()=>{
  const row=await candidate({budget:100000,commitment:100000,orderedCertified:100000,variationCertified:certified});assert.equal(row.finalForecast,108000);
 });
 test(`Acceptance C: ordered works half certified plus variation ${certified}, EFC 108000`,async()=>{
  const row=await candidate({budget:100000,commitment:100000,orderedCertified:50000,variationCertified:certified});assert.equal(row.finalForecast,108000);
 });
}
test('Acceptance D: formal 8000 replacing PA-backed certification 5000, EFC 8000',async()=>{
 assert.equal((await candidate({variationCertified:5000,formal:8000})).finalForecast,8000);
});
test('Acceptance E: formal 4000 partially replacing PA-backed certification 5000, EFC 8000',async()=>{
 assert.equal((await candidate({variationCertified:5000,formal:4000})).finalForecast,8000);
});
for(const [adjustment,expected] of [[-10000,98000],[-8000,100000]])test(`Acceptance F: existing Projected Adjustment ${adjustment} represents EFC ${expected}`,async()=>{
 const row=await candidate({budget:100000,commitment:90000,adjustment});assert.equal(row.finalForecast,expected);assert.equal(row.recognisedObligation,90000);assert.equal(row.uncommittedForecast,10000);assert.equal(row.systemForecast,100000);
});
test('Baseline: accounting actuals and accrual are retained exactly, never reduced by certification',async()=>{
 for(const [actual,accrual] of [[0,0],[1000,0],[2000,0],[4000,0],[1000,1000],[10000,500]]){
  const row=await candidate({variationCertified:2000,actual,accrual});assert.equal(row.actualCost,actual);assert.equal(row.manualAccrual,accrual);assert.equal(row.currentCost,actual+accrual);
 }
});
test('Uncertain accounting: existing QS adjustment distinguishes overlapping and genuinely additional expenditure',async()=>{
 const matching=await candidate({variationCertified:2000,actual:2000,adjustment:-2000});
 const additional=await candidate({variationCertified:2000,actual:2000});
 assert.equal(matching.finalForecast,8000);assert.equal(additional.finalForecast,10000);assert.equal(matching.actualCost,2000);assert.equal(additional.actualCost,2000);assert.equal(matching.displayMetadata.forecastOverlap.accountingOverlapUncertain,true);
 assert.match(matching.displayMetadata.forecastOverlap.reason,/unverified/);
 // Intended outturn differs (8000 versus 10000); the stored facts contain no
 // authority identifying which invoice story applies. Do not infer by amount.
});

test('accounting/accrual uncertainty permits reasoned reconciliation and preserves genuine cost floors',async()=>{
 for(const [actual,accrual,expectedDefault,adjustment,expectedQs] of [[1000,0,9000,-1000,8000],[4000,0,12000,-4000,8000],[10000,0,18000,-8000,10000],[1000,1000,10000,-2000,8000]]){
  const raw=await candidate({variationCertified:2000,actual,accrual});assert.equal(raw.finalForecast,expectedDefault);
  const qs=await candidate({variationCertified:2000,actual,accrual,adjustment});assert.equal(qs.finalForecast,expectedQs);assert.equal(qs.currentCost,actual+accrual);
  assert.equal((await candidate({variationCertified:2000,actual,accrual,adjustment:-50000})).finalForecast,expectedQs);
 }
 const additional=await candidate({budget:100000,commitment:100000,orderedCertified:50000,variationCertified:2000,actual:1000,adjustment:1000});
 assert.equal(additional.finalForecast,109000);assert.equal(additional.actualCost,1000);assert.equal(additional.uncommittedForecast,0);
 // Accounting below the existing commitment cannot change the overlap: retain
 // the QS's additional expenditure judgement without a routine warning.
 assert.equal(additional.displayMetadata.forecastOverlap.accountingOverlapUncertain,false);
});
test('procurement saving remains a QS judgement after variation certification and formalisation',async()=>{
 for(const variationCertified of [0,2000,5000,8000])for(const formal of [0,4000,8000])for(const [adjustment,expected] of [[-10000,98000],[-8000,100000]]){
  const row=await candidate({budget:100000,commitment:90000,variationCertified,formal,adjustment});assert.equal(row.finalForecast,expected);
  // Valhalla UAT S0019 (PO decision 7 Dec 2026): formal variation authority, and the certification it covers, does not consume the uncommitted allowance.
  assert.equal(row.uncommittedForecast,Math.max(100000-Math.max(90000,variationCertified-Math.min(variationCertified,formal)),0));
 }
});
test('budget absorption is applied to the full liability once, including subsequent formalisation',async()=>{
 for(const formal of [0,4000,8000])for(const variationCertified of [0,2000,8000]){
  const row=await candidate({budget:8000,variationCertified,formal,absorbed:8000});assert.equal(row.finalForecast,8000);
 }
 assert.equal((await candidate({budget:8000,variationCertified:5000,formal:4000,absorbed:8000,forecast:10000})).finalForecast,10000);
});
test('multiple variations and multiple packages at one Cost Code retain one coherent forecast',async()=>{
 const row=await candidate({variationCertified:2000,extraVariations:[{forecast:3000,certified:1000}],otherPackage:{commitment:100000,certified:100000}});
 assert.equal(row.finalForecast,111000);assert.equal(row.certified,103000);assert.equal(row.committed,100000);
 assert.equal(row.displayMetadata.commercialEvidence.exposure.total,row.changeExposure);
 assert.equal(row.displayMetadata.commercialEvidence.exposure.supportingTotal,row.changeExposure);
});
test('linked CE expectation/hold remains authoritative without duplicate VA liability',async()=>{
 const ce={id:'ce',status:'submitted',eventType:'variation',value:8000,costCode:'4330',expectedTreatment:'default'};
 assert.equal((await candidate({variationCertified:2000,linkedCe:ce})).finalForecast,8000);
 assert.equal((await candidate({variationCertified:2000,linkedCe:{...ce,expectedTreatment:'hold',expectedReason:'Await design'}})).finalForecast,2000);
});
test('signed omissions preserve the existing budget allowance and respect an explicit QS EFC',async()=>{
 assert.equal((await candidate({forecast:-8000,variationCertified:-2000})).finalForecast,-8000);
 assert.equal((await candidate({budget:100000,commitment:100000,orderedCertified:100000,forecast:-8000,variationCertified:-2000})).finalForecast,92000);
 assert.equal((await candidate({budget:100000,commitment:100000,orderedCertified:100000,forecast:-8000,variationCertified:-2000,formal:-4000,adjustment:-4000})).finalForecast,92000);
});

test('Phase 2B Certificate 4 forecast: progressive VA3 certification 1500 to 8000 preserves package EFC 21000',async()=>{for(const variationCertified of [1500,8000]){const row=await candidate({commitment:10000,variationCertified,forecast:8000,extraVariations:[{forecast:2000,certified:2000},{forecast:1000,certified:1000}]});assert.equal(row.finalForecast,21000);assert.equal(row.certified,3000+variationCertified);}});
test('Phase 2B pending forecast keeps known minimum counted once without inferring final liability',async()=>{for(const [input,expected] of [[{variationCertified:3000},3000],[{budget:10000,variationCertified:3000},13000],[{commitment:10000,variationCertified:3000},13000],[{commitment:10000,orderedCertified:10000,variationCertified:3000},13000],[{budget:3000,variationCertified:3000,absorbed:3000},3000],[{variationCertified:-2000},-2000]]){const row=await candidate({...input,pending:true});assert.equal(row.finalForecast,expected);assert.equal(row.displayMetadata.forecastOverlap.minimumOnly,true);assert.equal(row.changeExposureEvidence[0].va.qsForecast,null);assert.equal(row.changeExposureEvidence[0].va.finalForecastPending,true);assert.equal(row.uncommittedForecast,Math.max((input.budget||0)-row.recognisedObligation,0));}});
