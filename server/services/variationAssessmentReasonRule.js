// Variation account reason rules (Product Owner decisions, 11 Dec 2026, approved two-section design).
//
// Reasons belong to commercial judgements, not to routine progress:
//   - Valuation: the QS assessed overall value of an unformalised variation needs a reason whenever it
//     differs from the contractor's overall claim (a nil value rejects the claim). An assessed value
//     equal to the claim is recorded as "Agreed as claimed".
//   - Certification: a routine partial release needs no reason. A reason is required for a deliberate
//     negative adjustment (a release that reduces the amount previously certified), a change of sign,
//     a certification rejecting the claim, and certification above the issued VO value (an existing
//     authority exception, which also goes to payment approval).
// The system's own default bases never count as a reason. The rules apply to new saves only; saved and
// locked evidence is never re-evaluated.
const {toPence:p,getProjection}=require('./variationAccountAuthorityRepository');

const AGREED_AS_CLAIMED='Agreed as claimed';
const DEFAULT_BASES=new Set([
  'Agreed cumulative application assessment',
  'Previous certification carried forward; no current draw',
  'QS assessment carried forward unchanged; revised claim recorded',
  'Certified against the assessed value',
  'Certified against the issued VO',
  AGREED_AS_CLAIMED,
]);

const exceeds=(value,limit)=>p(limit)>=0?p(value)>p(limit):p(value)<p(limit);

// Formal VO authority for a variation, or null when it has none (or no longer has any).
async function formalVoAuthority(db,clientId,itemId,auth){
  const projection=await getProjection(clientId,itemId,auth,db);
  const vo=projection?.effectiveVoAuthority;
  return vo==null||p(vo)===0?null:Number(vo);
}

// Why a certification needs a reason, or null. `value` is the variation's current valuation (the QS
// assessed value, or the VO value for an issued VO), used only to tell an omission's direction.
function reasonRequirement({cumulative,previousCertified=0,formalVo=null,decision=null,value=null}){
  const current=p(cumulative)-p(previousCertified);
  // A credit (omission) variation runs negative: a reduction is movement back towards zero.
  const direction=Math.sign(p(previousCertified)||p(formalVo||0)||p(value||0)||p(cumulative))||1;
  if(Math.sign(current)===-direction)return 'it reduces the amount previously certified';
  if(formalVo!=null&&exceeds(cumulative,formalVo))return 'it certifies above the issued VO value';
  if(decision==='rejected')return 'it rejects the claim';
  if(current!==0&&p(previousCertified)!==0&&Math.sign(current)!==Math.sign(p(previousCertified)))return 'it changes sign against the amount previously certified';
  return null;
}

// Why an overall valuation needs a reason, or null.
function valuationReasonRequirement({value,contractorValue}){
  if(contractorValue==null)return 'there is no contractor claim to agree it with';
  if(p(value)===p(contractorValue))return null;
  if(p(value)===0)return 'it rejects the contractor’s claim';
  return 'the assessed value differs from the contractor’s claim';
}

function hasReason(basis){const text=String(basis||'').trim();return Boolean(text)&&!DEFAULT_BASES.has(text);}

function reasonRefusal(requirement,label){
  return `Record a reason for ${label||'this assessment'}: ${requirement}. Nothing has been saved.`;
}

module.exports={AGREED_AS_CLAIMED,DEFAULT_BASES,formalVoAuthority,reasonRequirement,valuationReasonRequirement,hasReason,reasonRefusal,exceeds};
