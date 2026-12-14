// Approved two-section variation account reason rules (Product Owner decision 5, 11 Dec 2026). Pure rule; no database.
const test=require('node:test'),assert=require('node:assert/strict');
const {reasonRequirement,valuationReasonRequirement,hasReason,reasonRefusal,AGREED_AS_CLAIMED}=require('../services/variationAssessmentReasonRule');

test('a routine partial release needs no reason, with or without a claim difference',()=>{
 assert.equal(reasonRequirement({cumulative:5500,previousCertified:3000,formalVo:12500}),null,'Brookfield V2: £2,500 of a £12,500 VO');
 assert.equal(reasonRequirement({cumulative:300,previousCertified:0,value:300}),null,'Brookfield V3: one day released against the assessed value');
 assert.equal(reasonRequirement({cumulative:3000,previousCertified:3000,decision:'no_current_draw'}),null,'nil this certificate keeps the previous release');
});
test('negative adjustments, sign changes, rejection and VO overrun need a reason',()=>{
 assert.equal(reasonRequirement({cumulative:2000,previousCertified:3000}),'it reduces the amount previously certified');
 assert.equal(reasonRequirement({cumulative:13000,previousCertified:3000,formalVo:12500}),'it certifies above the issued VO value');
 assert.equal(reasonRequirement({cumulative:12500,previousCertified:3000,formalVo:12500}),null);
 assert.equal(reasonRequirement({cumulative:-600,formalVo:-500}),'it certifies above the issued VO value','a negative VO is exceeded by a larger credit');
 assert.equal(reasonRequirement({cumulative:0,decision:'rejected'}),'it rejects the claim');
});
test('credit (omission) variations: a larger credit is not a reduction; moving back towards zero is',()=>{
 assert.equal(reasonRequirement({cumulative:-800,previousCertified:-500}),null);
 assert.equal(reasonRequirement({cumulative:-300,previousCertified:-500}),'it reduces the amount previously certified');
});
test('the valuation reason belongs to the assessed value: needed only when it differs from the contractor claim',()=>{
 assert.equal(valuationReasonRequirement({value:300,contractorValue:300}),null);
 assert.equal(valuationReasonRequirement({value:300,contractorValue:600}),'the assessed value differs from the contractor’s claim');
 assert.equal(valuationReasonRequirement({value:0,contractorValue:600}),'it rejects the contractor’s claim');
 assert.equal(valuationReasonRequirement({value:300,contractorValue:null}),'there is no contractor claim to agree it with');
});
test('default bases are not reasons; the refusal says nothing was saved',()=>{
 for(const basis of ['','  ','Agreed cumulative application assessment','Previous certification carried forward; no current draw','QS assessment carried forward unchanged; revised claim recorded',AGREED_AS_CLAIMED])assert.equal(hasReason(basis),false,basis);
 assert.equal(hasReason('Only one day to be paid - No formal instruction given'),true);
 assert.equal(reasonRefusal('it reduces the amount previously certified','VA-0007'),'Record a reason for VA-0007: it reduces the amount previously certified. Nothing has been saved.');
});
