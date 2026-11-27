const test=require('node:test'),assert=require('node:assert/strict');
const {buildPositions,assertCeiling}=require('../services/variationCertificationIntegrity');
const {classifyVariationAssessmentAuthority}=require('../services/variationAccountCertificateAuthority');
const {buildProjection}=require('../services/variationAccountAuthorityRepository');
const item={id:'va',status:'active',current_qs_forecast:8000,current_contractor_value:10000};
const cert=(id,number,lines=[])=>({id,certificate_number:number,status:'locked',payload:{commercialLines:lines}});
const line=(amount,extra={})=>({id:'line',lineType:'valueInclusion',amountThisCertificate:amount,...extra});
const assessment=(amount,id='a')=>({id,variation_account_item_id:'va',certificate_id:'c1',signed_current_assessment:amount,status:'locked'});
test('one explicit identity carries VA, CE, VO and legacy amounts once',()=>{
 const facts=buildPositions({items:[{...item,source_commercial_event_id:'ce'}],voLines:[{id:'vo',net_value:8000,live_authority:true,direct_item_id:'va'}],certificates:[cert('c1',1),cert('c2',2,[line(1000,{commercialEventId:'ce'})]),cert('c3',3,[line(500,{sourceType:'variationOrder',variationOrderLineId:'vo'})])],assessments:[assessment(5000)]});
 assert.equal(facts.position('vo','vo').previousCertified,6500);assert.equal(facts.position('va','va',3).previousCertified,6000);assert.equal(facts.position('ce','ce').previousCertified,6500);
});
test('frozen assessment snapshots do not duplicate canonical rows',()=>{
 const c=cert('c1',1);c.payload.sourceAuthoritySnapshot={evidence:{variationAssessments:[{id:'a',variationAccountItemId:'va',signedAmount:5000}]}};
 assert.equal(buildPositions({items:[item],certificates:[c],assessments:[assessment(5000)]}).position('va','va').previousCertified,5000);
 assert.equal(buildPositions({items:[item],certificates:[c]}).position('va','va').previousCertified,5000);
});
test('ambiguous historical source splits fail closed instead of assigning money by amount or description',()=>{
 const f=buildPositions({items:[{...item,source_commercial_event_id:'ce'},{...item,id:'other',source_commercial_event_id:'ce'}]});
 assert.match(f.position('ce','ce').conflict,/Conflicting explicit/);assert.throws(()=>f.assertPosition('ce','ce'),/Conflicting explicit/);assert.equal(f.position('va','unrelated').conflict,null);
});
test('contradictory frozen certification is blocked rather than silently deduplicated',()=>{
 const c=cert('c1',1);c.payload.sourceAuthoritySnapshot={evidence:{variationAssessments:[{id:'a',variationAccountItemId:'va',signedAmount:4999}]}};
 const p=buildPositions({items:[item],certificates:[c],assessments:[assessment(5000)]});assert.match(p.position('va','va').conflict,/inconsistent/);assert.throws(()=>p.assertPosition('va','va'),/inconsistent/);
});
test('missing frozen assessment identity is not silently treated as zero',()=>{
 const c=cert('c1',1);c.payload.sourceAuthoritySnapshot={evidence:{variationAssessments:[{variationAccountItemId:'va',signedAmount:5000}]}};
 const p=buildPositions({items:[item],certificates:[c]});assert.match(p.position('va','va').conflict,/identity is incomplete/);assert.equal(p.position('va','unrelated').conflict,null);
});
test('pending forecast is unknown while assessed zero remains a real ceiling',()=>{
 assert.doesNotThrow(()=>assertCeiling({...item,current_qs_forecast:null,forecast_status:'pending'},2000));
 assert.throws(()=>assertCeiling({...item,current_qs_forecast:0,forecast_status:'assessed'},2000),/QS Forecast/);
});
test('one-line successor carries predecessor history, without guessing multiline successor allocation',()=>{
 const f=buildPositions({voLines:[{id:'old',variation_order_id:'old-order',net_value:8000},{id:'new',variation_order_id:'new-order',supersedes_id:'old-order',net_value:8000,live_authority:true}],certificates:[cert('c1',1,[line(5000,{sourceType:'variationOrder',variationOrderLineId:'old'})])]});
 assert.equal(f.position('vo','new').previousCertified,5000);
});
test('additional formal authority does not implicitly replace earlier PA',()=>{
 const p=buildProjection({item:{qsForecast:8000},allocations:[{id:'vo',sourceType:'variation_order_line',allocatedAmount:8000}]});
 const result=classifyVariationAssessmentAuthority({assessment:{id:'new',currentAssessment:8000,previousCertified:5000},projection:p,paymentAuthorityByAssessment:new Map([['old',5000]])});
 assert.equal(result.priorAuthority,8000);assert.equal(result.unapprovedAmount,0);
});
test('signed correction consumes only prior certified money, without creating reusable authority',()=>{
 const projection=buildProjection({item:{qsForecast:8000},allocations:[]});
 for(const [current,supported,unsupported] of [[-2000,-2000,0],[-6000,-5000,-1000]]){
  const result=classifyVariationAssessmentAuthority({assessment:{id:'new',previousCertified:5000,currentAssessment:current},projection});
  assert.equal(result.priorAuthority,supported);assert.equal(result.unapprovedAmount,unsupported);assert.equal(result.supportingSources.length,0);
 }
});

test('split CE shares retain separate VA consumption and attribute frozen source usage once',()=>{
 const allocations=[{id:'share-a',variation_account_item_id:'a',commercial_event_id:'ce',signed_allocated_amount:600},{id:'share-b',variation_account_item_id:'b',commercial_event_id:'ce',signed_allocated_amount:400}];
 const assessments=[['a',200,'share-a'],['b',300,'share-b']].map(([va,amount,id])=>({...assessment(amount,va),variation_account_item_id:va,source_authority_snapshot:{authorityClassification:{supportingSources:[{allocationId:id,appliedAmount:amount}]}}}));
 const p=buildPositions({items:[{...item,id:'a'},{...item,id:'b'}],allocations,assessments,certificates:[cert('c1',1)]});
 assert.equal(p.position('va','a').previousCertified,200);assert.equal(p.position('va','b').previousCertified,300);assert.equal(p.position('ce','ce').previousCertified,500);
});
test('additive sources on one VA retain their own frozen consumption',()=>{
 const allocations=[{id:'first',variation_account_item_id:'va',commercial_event_id:'ce1',signed_allocated_amount:3000},{id:'second',variation_account_item_id:'va',commercial_event_id:'ce2',signed_allocated_amount:5000}];
 const a={...assessment(8000),source_authority_snapshot:{authorityClassification:{supportingSources:[{allocationId:'first',appliedAmount:3000},{allocationId:'second',appliedAmount:5000}]}}};
 const p=buildPositions({items:[item],allocations,assessments:[a],certificates:[cert('c1',1)]});
 assert.equal(p.position('ce','ce1').previousCertified,3000);assert.equal(p.position('ce','ce2').previousCertified,5000);assert.equal(p.position('va','va').previousCertified,8000);
});
test('reversed mistaken allocations do not create permanent identity relationships',()=>{
 const allocations=[{id:'wrong',variation_account_item_id:'wrong',commercial_event_id:'ce',signed_allocated_amount:1000},{id:'reverse',variation_account_item_id:'wrong',commercial_event_id:'ce',signed_allocated_amount:-1000,reverses_allocation_id:'wrong',allocation_kind:'reversal'},{id:'right',variation_account_item_id:'right',commercial_event_id:'ce',signed_allocated_amount:1000}];
 const p=buildPositions({items:[{...item,id:'wrong'},{...item,id:'right'}],allocations,certificates:[cert('c1',1,[line(300,{commercialEventId:'ce'})])]});
 assert.equal(p.position('va','wrong').previousCertified,0);assert.equal(p.position('va','right').previousCertified,300);
});
test('additional authority is not a replacement; only explicit substitution attributes earlier PA to it',()=>{
 const allocations=[{id:'pa',variation_account_item_id:'va',source_type:'payment_authority',payment_authority_assessment_id:'a',signed_allocated_amount:5000},{id:'formal',variation_account_item_id:'va',commercial_event_id:'ce',signed_allocated_amount:8000}];
 const facts={items:[item],allocations,certificates:[cert('c1',1)],assessments:[assessment(5000)]};
 assert.equal(buildPositions(facts).position('ce','ce').previousCertified,0);
 const p=buildPositions({...facts,substitutions:[{id:'sub',successor_allocation_id:'formal',predecessor_allocation_id:'pa',signed_substituted_amount:5000}]});
 assert.equal(p.position('ce','ce').previousCertified,5000);assert.equal(p.position('va','va').previousCertified,5000);
});
test('late support usage consumes source authority without duplicating the VA assessment',()=>{
 const facts={items:[item],allocations:[{id:'formal',variation_account_item_id:'va',commercial_event_id:'ce',signed_allocated_amount:8000}],certificates:[cert('c1',1)],assessments:[assessment(5000)],supportUsages:[{id:'usage',assessment_id:'a',authority_allocation_id:'formal',signed_applied_amount:3000}]};
 const p=buildPositions(facts);assert.equal(p.position('ce','ce').previousCertified,3000);assert.equal(p.position('va','va').previousCertified,5000);
 assert.equal(p.position('ce','ce',Infinity,'c1').previousCertified,0);
});
