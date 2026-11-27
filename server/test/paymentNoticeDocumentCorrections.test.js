const test=require('node:test');
const assert=require('node:assert/strict');
const {allocateNoticeReference}=require('../services/paymentNoticeReference');
const {mapBrandToPdfContext}=require('../services/brandProfile');
const {basisFor}=require('../services/paymentNoticePreparation');
const {renderCommercialDocumentHtml}=require('../services/commercialDocumentRenderer');

test('tenant-scoped reference allocation includes reserved instructions, revisions and custom references',async()=>{
 const calls=[];
 const db={async query(sql,args){calls.push({sql,args});return {rows:sql.includes('UNION ALL')?[{reference:'PN-S0017-01'},{reference:'PN-S0017-01-R02'}]:[]};}};
 assert.equal(await allocateNoticeReference(db,'tenant-a','package',1,'payment_notice','S0017'),'PN-S0017-01-R03');
 assert.equal(await allocateNoticeReference(db,'tenant-a','package',1,'pay_less_notice','S0017'),'PLN-S0017-01');
 await assert.rejects(allocateNoticeReference(db,'tenant-a','package',1,'payment_notice','S0017','PN-S0017-01'),/reserved/);
 assert.equal(await allocateNoticeReference(db,'tenant-a','package',1,'payment_notice','S0017','Historic bespoke ref'),'Historic bespoke ref');
 assert(calls.filter(c=>c.sql.includes('UNION ALL')).every(c=>c.args[0]==='tenant-a'));
 assert(calls[0].sql.includes('pg_advisory_xact_lock'));
});

test('contracting payer uses legal company evidence instead of a trading label or product fallback',()=>{
 assert.equal(mapBrandToPdfContext(null,{name:'Valhalla Homes Ltd'}).contractingCompany,'Valhalla Homes Ltd');
 assert.equal(mapBrandToPdfContext({legal_name:'Contracting Entity Ltd',trading_name:'Brand'}, {name:'Tenant'}).contractingCompany,'Contracting Entity Ltd');
 assert.equal(mapBrandToPdfContext(null,{id:'tenant-only'}).contractingCompany,null);
});

test('commercial basis formats exact frozen signed values and refers to original assessment reasons',()=>{
 const c={certificate_number:1,gross_value:2000,retention:100,recovery_signed:0,vat:0,net_value:1900};
 const before=structuredClone(c),basis=basisFor(c);
 assert.match(basis,/£2,000.00/);assert.match(basis,/retention £100.00/);assert.match(basis,/Notified sum: £1,900.00/);
 assert.match(basis,/individual assessment reasons/);assert.doesNotMatch(basis,/GBP/);assert.deepEqual(c,before);
 assert.match(basisFor({...c,gross_value:-100,net_value:-95}),/-£100.00/);
});

test('Payment Notice, Pay Less and combined templates show the contracting payer with branding',()=>{
 const payload={document:{reference:'PN-S0017-01'},presentation:{payer:{name:'Valhalla Homes Ltd',logo:'data:image/png;base64,test'},payee:{},package:{}},certificate:{},notice:{reference:'PN-S0017-01',notifiedSum:1900,basisOfCalculation:'Authorised assessment reason',assessed:{},timetable:{},terms:{}},payLess:{reference:'PLN-S0017-01',basisOfCalculation:'Specific reduction reason',timetable:{},terms:{}}};
 for(const type of ['payment_notice','pay_less_notice','combined_certificate_payment_notice']){
  const html=renderCommercialDocumentHtml(type,payload);assert.match(html,/Valhalla Homes Ltd/);assert.match(html,/data:image\/png/);
 }
});
