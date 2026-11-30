const test=require('node:test'),assert=require('node:assert/strict');
const {loadScopePositions}=require('../services/packageCommercialPosition');
const docs=[{id:'package',developmentId:'dev',orderKey:'key'}],contracts=new Map([['package',{originalOrder:10000,currentContract:10000}]]);
function assertUnavailable(result){const p=result.get('package');assert.equal(p.ready,false);assert.equal(p.currentFormalContract,10000);for(const key of ['approvedCertification','formalScopeCertification','additionalVariationCertification','remainingFormalContract','packageForecastLiability','remainingForecastLiability','certificateCount'])assert.equal(p[key],null,key);assert.match(p.issues.join(' '),/Refresh the package/);}
test('failure of attribution history does not remove otherwise readable package context',async()=>{
 assertUnavailable(await loadScopePositions({query:async()=>{throw Error('Supporting query unavailable');}},'tenant',docs,contracts));
});
test('CVR/CE supporting loads fail explicitly without fabricating zero evidence',async()=>{
 const cvr=require('../services/cvrVariationExposure'),ce=require('../services/commercialEventRepository'),priorCvr=cvr.loadVariationExposureFacts,priorCe=ce.listCommercialEvents;
 try{cvr.loadVariationExposureFacts=async()=>{throw Error('CVR facts unavailable');};assertUnavailable(await loadScopePositions({query:async()=>({rows:[]})},'tenant',docs,contracts));
 cvr.loadVariationExposureFacts=async()=>[];ce.listCommercialEvents=async()=>{throw Error('CE facts unavailable');};assertUnavailable(await loadScopePositions({query:async()=>({rows:[]})},'tenant',docs,contracts));
 }finally{cvr.loadVariationExposureFacts=priorCvr;ce.listCommercialEvents=priorCe;}
});
test('authentication, tenant denial and database privilege errors are not downgraded',async()=>{
 for(const evidence of [{status:401},{status:403},{status:404},{code:'42501'},{code:'28P01'},{status:409,code:'TENANT_SELECTION_REQUIRED'}])await assert.rejects(loadScopePositions({query:async()=>{throw Object.assign(new Error('Denied'),evidence);}},'tenant',docs,contracts),evidence);
});
test('preloaded CE forecast evidence avoids a second load and retains expected-liability overrides',async()=>{
 const cvr=require('../services/cvrVariationExposure'),ce=require('../services/commercialEventRepository'),priorCvr=cvr.loadVariationExposureFacts,priorCe=ce.listCommercialEvents;
 try{cvr.loadVariationExposureFacts=async()=>[];ce.listCommercialEvents=async()=>{throw Error('Redundant load');};
 const p=(await loadScopePositions({query:async()=>({rows:[]})},'tenant',docs,contracts,{preloadedEvents:[{id:'ce',packageUuid:'package',status:'submitted',eventType:'variation',value:500,costCode:'4330',expectedTreatment:'override',expectedAmount:150}]})).get('package');assert.equal(p.ready,true);assert.equal(p.packageForecastLiability,10150);
 }finally{cvr.loadVariationExposureFacts=priorCvr;ce.listCommercialEvents=priorCe;}
});
test('a primary package read failure still rejects before optional enrichment',async()=>{
 const db=require('../db'),prior=db.query,path=require.resolve('../services/packageRepository');
 try{db.query=async()=>{throw Error('Primary package read failed');};delete require.cache[path];await assert.rejects(require(path).findPackageById('tenant','package'),/Primary package read failed/);}finally{db.query=prior;delete require.cache[path];}
});
test('optional CE metadata failure falls back to the established contract read, never a fabricated forecast',async()=>{
 const db=require('../db'),authority=require('../services/variationOrderAuthority'),terms=require('../services/subcontractTermsRepository'),path=require.resolve('../services/packageRepository');
 const originals={query:db.query,events:authority.listContractEventFacts,vos:authority.listVariationOrderAuthorityFacts,terms:terms.resolveForPackage};let reads=0;
 try{
  db.query=async sql=>({rows:/SELECT \*\s+FROM packages/.test(sql)?[{id:'package',client_id:'tenant',development_id:'dev',order_key:'key',payload:{}}]:[]});
  authority.listContractEventFacts=async(db,tenant,options)=>{reads++;if(options.includeForecastEvidence)throw Error('Optional metadata failed');return [];};authority.listVariationOrderAuthorityFacts=async()=>[];terms.resolveForPackage=async()=>({state:'unconfigured'});
  delete require.cache[path];const result=await require(path).findPackageById('tenant','package');assert.equal(result.id,'package');assert.equal(result.commercialPosition.ready,false);assert.equal(result.commercialPosition.approvedCertification,null);assert.equal(result.commercialPosition.packageForecastLiability,null);assert.equal(reads,2);
  authority.listContractEventFacts=async()=>{throw Error('Primary contract evidence failed');};delete require.cache[path];await assert.rejects(require(path).findPackageById('tenant','package'),/Primary contract evidence failed/);
 }finally{db.query=originals.query;authority.listContractEventFacts=originals.events;authority.listVariationOrderAuthorityFacts=originals.vos;terms.resolveForPackage=originals.terms;delete require.cache[path];}
});
