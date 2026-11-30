const test=require('node:test'),assert=require('node:assert/strict');
const {buildScopePosition}=require('../services/packageCommercialPosition');
const contract={originalOrder:10000,approvedUninstructedValue:0,issuedVariationOrderValue:0,currentContract:10000};
const assessment=(id,amount,sources=[],extra={})=>({id,certificate_id:'c',status:'locked',signed_current_assessment:amount,source_authority_snapshot:{authorityClassification:{supportingSources:sources,...extra}}});
const cert=(amount,matrix=0,lines=[])=>({id:'c',status:'locked',gross_value:amount,matrix_gross:matrix,payload:{commercialLines:lines,sourceAuthoritySnapshot:{evidence:{variationAssessments:[],paymentDiscoveredItems:[],issuedVoLines:lines.map(l=>({lineId:l.id}))}}}});
const position=overrides=>buildScopePosition({contract,forecast:21000,forecastPending:false,...overrides});
test('approved C4: all 11000 is additional; formal remaining 10000, forecast remaining 10000; input facts unchanged',()=>{
 const input={certificates:[cert(11000)],assessments:[assessment('a',2000),assessment('b',1000),assessment('c',8000)]},before=JSON.stringify(input),p=position(input);
 assert.equal(p.ready,true);assert.equal(p.approvedCertification,11000);assert.equal(p.formalScopeCertification,0);assert.equal(p.additionalVariationCertification,11000);assert.equal(p.remainingFormalContract,10000);assert.equal(p.remainingForecastLiability,10000);assert.equal(p.formalProgressPct,0);assert.equal(p.overCertified,false);assert.equal(JSON.stringify(input),before);
});
test('Draft current assessment is never approved certification',()=>{
 const p=position({certificates:[{...cert(4500),id:'prior'},cert(6500)],assessments:[{...assessment('prior',4500),certificate_id:'prior'},{...assessment('draft',6500),status:'draft'}]});
 assert.equal(p.ready,false,'A locked certificate missing its frozen assessment is not repaired using a Draft');
 const clean=position({certificates:[{...cert(4500),id:'prior'},{...cert(6500),status:'draft'}],assessments:[{...assessment('prior',4500),certificate_id:'prior'},{...assessment('draft',6500),status:'draft'}]});assert.equal(clean.approvedCertification,4500);assert.equal(clean.additionalVariationCertification,4500);
});
test('ordered works and direct formal VO attribution are counted once',()=>{
 const lines=[{id:'line',sourceType:'variationOrder',variationOrderLineId:'vo',amountThisCertificate:1000}],p=position({certificates:[cert(4000,3000,lines)]});assert.equal(p.formalScopeCertification,4000);assert.equal(p.additionalVariationCertification,0);assert.equal(p.remainingFormalContract,6000);
});
for(const replaced of [0,2000,5000])test(`Additional versus Replaces: ${replaced} formalises only explicit overlapping expenditure`,()=>{
 const p=position({contract:{...contract,issuedVariationOrderValue:8000,currentContract:18000},certificates:[cert(5000)],assessments:[assessment('a',5000)],allocations:[{id:'pa',source_type:'payment_authority',payment_authority_assessment_id:'a'},{id:'vo',source_type:'variation_order_line',represented:true}],substitutions:replaced?[{predecessor_allocation_id:'pa',successor_allocation_id:'vo',signed_substituted_amount:replaced}]:[]});assert.equal(p.formalScopeCertification,replaced);assert.equal(p.additionalVariationCertification,5000-replaced);assert.equal(p.remainingFormalContract,18000-replaced);assert.equal(p.approvedCertification,5000);
});
test('signed formally supported credit releases consumption without reducing commitment; PA credit stays additional',()=>{
 const p=position({certificates:[cert(3000)],assessments:[assessment('a',4000,[{appliedAmount:2000}]),assessment('credit',-1000,[{appliedAmount:-500,creditOfPriorConsumption:true}],{correctionOfPriorCertification:-1000,creditRetirementEvaluationVersion:'locked_credit_retirement_v1'})]});assert.equal(p.ready,true);assert.equal(p.formalScopeCertification,1500);assert.equal(p.additionalVariationCertification,1500);assert.equal(p.remainingFormalContract,8500);
});
test('typed and frozen assessment evidence is de-duplicated; conflict stays readable and unknown',()=>{
 const c=cert(2000);c.payload.sourceAuthoritySnapshot.evidence.variationAssessments=[{id:'a',signedAmount:2000,authorityClassification:{supportingSources:[]}}];assert.equal(position({certificates:[c],assessments:[assessment('a',2000)]}).ready,true);
 c.payload.sourceAuthoritySnapshot.evidence.variationAssessments[0].signedAmount=3000;const p=position({certificates:[c],assessments:[assessment('a',2000)]});assert.equal(p.ready,false);assert.equal(p.remainingFormalContract,null);assert.equal(p.approvedCertification,2000);
});
test('late formal support is consumption, not a second expenditure',()=>{const p=position({certificates:[cert(2000)],assessments:[assessment('a',2000)],supportUsages:[{assessment_id:'a',signed_applied_amount:700}]});assert.equal(p.approvedCertification,2000);assert.equal(p.formalScopeCertification,700);assert.equal(p.additionalVariationCertification,1300);});
test('unavailable historical detail and reversed substituted authority do not invent a balance',()=>{
 const old=position({certificates:[{...cert(5000),matrix_gross:null,payload:{}}]});assert.equal(old.remainingFormalContract,null);assert.equal(old.approvedCertification,5000);
 const reversed=position({certificates:[cert(1000)],assessments:[assessment('a',1000)],allocations:[{id:'pa',source_type:'payment_authority',payment_authority_assessment_id:'a'},{id:'vo',represented:false}],substitutions:[{predecessor_allocation_id:'pa',successor_allocation_id:'vo',signed_substituted_amount:1000}]});assert.equal(reversed.ready,false);assert.equal(reversed.remainingFormalContract,null);
});
test('genuine formal over-certification remains negative; pending forecast does not become zero',()=>{const p=position({certificates:[cert(11000,11000)],forecastPending:true});assert.equal(p.remainingFormalContract,-1000);assert.equal(p.overCertified,true);assert.equal(p.packageForecastLiability,null);assert.equal(p.remainingForecastLiability,null);});
