const test=require('node:test');
const assert=require('node:assert/strict');
const {scheduledDate,validateValuationSchedule,resolveValuationCommand}=require('../services/valuationSchedule');
const auth={userId:'u',membershipId:'m',providerUserId:'p'};
const terms=schedule=>({state:'common',termsVersionId:'bound-rev-1',paymentRules:{anchor:{type:'contractual_valuation_date'},...(schedule?{valuationSchedule:schedule}:{})}});
test('month end uses the explicit cycle, including leap years; never today',()=>{
 for(const [month,date] of [['2026-11','2026-11-30'],['2026-12','2026-12-31'],['2027-02','2027-02-28'],['2028-02','2028-02-29']])assert.equal(scheduledDate({mode:'month_end'},month),date);
 assert.throws(()=>scheduledDate({mode:'month_end'}),/valuation month/);
});
test('specified day requires an explicit short-month policy',()=>{
 assert.equal(scheduledDate({mode:'month_day',dayOfMonth:31,shortMonth:'last_day'},'2028-02'),'2028-02-29');
 assert.equal(scheduledDate({mode:'month_day',dayOfMonth:31,shortMonth:'require_manual'},'2028-02'),null);
 assert.equal(scheduledDate({mode:'month_day',dayOfMonth:15,shortMonth:'last_day'},'2028-02'),'2028-02-15');
 assert.ok(validateValuationSchedule({mode:'month_day',dayOfMonth:31},'contractual_valuation_date').length);
 assert.ok(validateValuationSchedule({mode:'month_end'},'application_received_date').length);
});
test('server evidence freezes the bound version, actor, cycle and override; original terms remain immutable',()=>{
 const bound=terms({mode:'month_end'}),before=JSON.stringify(bound);
 const resolved=resolveValuationCommand({terms:bound,month:'2026-11',auth,now:new Date('2026-11-30T12:00:00Z')});
 assert.equal(resolved.date,'2026-11-30');assert.equal(resolved.evidence.termsVersionId,'bound-rev-1');assert.equal(resolved.evidence.recordedBy.membershipId,'m');assert.equal(resolved.evidence.basis,'bound_schedule');
 assert.throws(()=>resolveValuationCommand({terms:bound,month:'2026-11',manualDate:'2026-11-28',auth}),/reason/);
 const override=resolveValuationCommand({terms:bound,month:'2026-11',manualDate:'2026-11-28',reason:'Agreed contractual exception',auth});assert.equal(override.evidence.basis,'authorised_override');assert.equal(JSON.stringify(bound),before);
});
test('old PO-bound versions retain manual dates and never adopt a company default',()=>{
 const legacy=terms();assert.equal(resolveValuationCommand({terms:legacy,manualDate:'2026-11-28',auth}).evidence.schedule,null);
 assert.throws(()=>resolveValuationCommand({terms:legacy,month:'2026-11',auth}),/no structured/);
 assert.throws(()=>resolveValuationCommand({terms:{state:'mixed'},month:'2026-11',auth}),/PO-bound/);
 assert.throws(()=>resolveValuationCommand({terms:legacy,manualDate:'2026-11-28',auth:{}}),{status:401});
 assert.throws(()=>resolveValuationCommand({terms:legacy,manualDate:'2027-02-29',auth}),/valid agreed/);
 assert.equal(resolveValuationCommand({terms:terms({mode:'manual'}),manualDate:'2028-02-29',auth}).date,'2028-02-29');
});
