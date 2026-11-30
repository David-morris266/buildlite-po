const fail=message=>{throw Object.assign(new Error(message),{status:400,code:'VALUATION_CYCLE_INVALID'});};
function validateValuationSchedule(schedule,anchor){
 if(schedule==null)return [];
 const errors=[];
 if(!schedule||typeof schedule!=='object'||Array.isArray(schedule)||!['month_end','month_day','manual'].includes(schedule.mode))return ['Valuation schedule mode is unsupported.'];
 if(schedule.mode!=='manual'&&anchor!=='contractual_valuation_date')errors.push('Recurring valuation schedules require the contractual valuation date anchor.');
 if(schedule.mode==='month_day'){
  if(!Number.isInteger(schedule.dayOfMonth)||schedule.dayOfMonth<1||schedule.dayOfMonth>31)errors.push('Valuation day must be a whole calendar day from 1 to 31.');
  if(!['last_day','require_manual'].includes(schedule.shortMonth))errors.push('Choose explicit short-month treatment: last day or manual agreement.');
 }
 return errors;
}
function dateValid(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const date=new Date(value+'T12:00:00Z');return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===value;}
function scheduledDate(schedule,month){
 const errors=validateValuationSchedule(schedule,'contractual_valuation_date');if(errors.length)fail(errors.join(' '));
 if(!schedule||schedule.mode==='manual')return null;
 if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))fail('Choose the applicable valuation month; receipt date and today are not valuation-period evidence.');
 const [year,number]=month.split('-').map(Number);if(year<1)fail('Choose a valid contractual valuation year.');
 const calendar=new Date(0);calendar.setUTCFullYear(year,number,0);const last=calendar.getUTCDate();
 let day=schedule.mode==='month_end'?last:schedule.dayOfMonth;
 if(day>last){if(schedule.shortMonth==='require_manual')return null;day=last;}
 return month+'-'+String(day).padStart(2,'0');
}
function resolveValuationCommand({terms,month,manualDate,reason='',auth,now=new Date()}){
 if(!auth?.userId||!auth?.membershipId||!auth?.providerUserId)throw Object.assign(new Error('Authenticated identity is required for valuation-cycle evidence.'),{status:401,code:'VALUATION_ACTOR_REQUIRED'});
 if(!terms||terms.state!=='common')fail('Governing PO-bound terms must be resolved before recording valuation-cycle evidence.');
 const schedule=terms.paymentRules?.valuationSchedule,errors=validateValuationSchedule(schedule,terms.paymentRules?.anchor?.type);if(errors.length)fail(errors.join(' '));
 if(month&&!schedule)fail('These bound terms have no structured valuation schedule. Record an explicitly agreed date; company defaults are not substituted.');
 const proposed=month?scheduledDate(schedule,month):null;
 if(schedule?.mode!=='manual'&&schedule&&manualDate&&!month)fail('Choose the applicable valuation month before overriding a recurring schedule.');
 const date=manualDate||proposed;if(!dateValid(date))fail('Record a valid agreed valuation date for this period.');
 const overridden=Boolean(schedule&&schedule.mode!=='manual'&&date!==proposed);
 if(overridden&&!String(reason).trim())fail('A reason is required for a valuation-date override or manual short-month agreement.');
 return {date,evidence:{basis:overridden?'authorised_override':proposed?'bound_schedule':'manual_agreement',valuationMonth:month||null,date,termsVersionId:terms.termsVersionId||null,schedule:schedule?{...schedule}:null,reason:String(reason).trim()||null,recordedAt:now.toISOString(),recordedBy:{userId:auth.userId,membershipId:auth.membershipId,providerUserId:auth.providerUserId,displayName:auth.displayName}}};
}
module.exports={validateValuationSchedule,scheduledDate,resolveValuationCommand,dateValid};
