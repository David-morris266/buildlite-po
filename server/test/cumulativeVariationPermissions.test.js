const test=require('node:test'),assert=require('node:assert/strict');
let connections=0;
const dbPath=require.resolve('../db');
require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:{query:async()=>{throw Error('Unexpected query');},pool:{connect:async()=>{connections++;throw Error('Unexpected connection');}}}};
const service=require('../services/cumulativeCertificateVariations');
const auth={clientId:'tenant',userId:'user',membershipId:'membership',providerUserId:'provider',permissions:['variation_account.view']};
const base={requestId:'4a96ad5a-4163-4665-b313-87e8a5daf54b',variationAccountItemId:'existing',claimToDate:100};

test('view-only cumulative write and receipt replay are rejected before connecting or auditing',async()=>{
 for(const request of [base,{...base,assessmentToDate:100},{...base,variationAccountItemId:null}])await assert.rejects(service.save('tenant','package','certificate',request,auth),{status:403});
 assert.equal(connections,0);
});
test('relevant assessment and reconciliation grants are checked before database work',async()=>{
 const creator={...auth,permissions:[...auth.permissions,'variation_account.create']};
 for(const request of [{...base,assessmentToDate:100},{...base,reconcileContractorPosition:true},{...base,sourceCandidateId:'vo:source'}]){
  const result=await service.save('tenant','package','certificate',request,creator);assert.equal(result.status,403);
 }
 assert.equal(connections,0);
});
test('authenticated tenant identity cannot be substituted on cumulative writes',async()=>{
 await assert.rejects(service.save('other-tenant','package','certificate',base,{...auth,permissions:[...auth.permissions,'variation_account.create']}),{status:403});assert.equal(connections,0);
});
