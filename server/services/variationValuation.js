// Approved two-section variation account (Product Owner, 11 Dec 2026). The contractor's overall claim
// and the QS assessed overall value of a variation are recorded inside the same transaction as the
// certificate's claim and certification, through the existing Variation Account mechanisms only:
//   - contractor overall claim: package_variation_account_items.current_contractor_value with an
//     append-only package_variation_account_contractor_positions record;
//   - QS assessed value: current_qs_forecast / forecast_status 'assessed' with an append-only
//     package_variation_account_forecast_history record (the QS Forecast that CVR already reads).
// Both require variation_account.forecast_edit, exactly as the Variation Account register does. Neither
// authorises payment nor creates commitment: Payment Authority still classifies each certificate's
// movement against formal CE/VO authority, and CVR still counts only CE/VO authority as commitment.
// A variation without a live issued VO cannot be released until its overall value is assessed.
const {PERMISSIONS}=require('../auth/permissions');
const {toPence:p,fromPence:m,getProjection}=require('./variationAccountAuthorityRepository');
const rule=require('./variationAssessmentReasonRule');

const failure=(status,message,code)=>Object.assign(new Error(message),{status,...(code?{code}:{})});
const given=value=>value!==undefined&&value!==null&&String(value).trim()!=='';
function amount(value,label){if(!Number.isFinite(Number(value)))throw failure(400,`${label} must be an amount.`);return m(p(value));}
function forecastEditor(auth){if(!auth?.permissions?.includes(PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT))throw failure(403,'Recording a contractor claim or QS assessed value requires Variation Account forecast permission.');}

// Applies a revised contractor overall claim and/or QS assessed value to a locked item (the caller
// holds the package fence). Returns the item as it now stands. Unchanged values write nothing.
async function applyValuation(db,{clientId,item,auth,contractorValue,assessedValue,basis,label,context}){
  const name=label||item.variation_reference;
  let current=item;
  const reason=String(basis||'').trim();
  if(given(contractorValue)){
    const next=amount(contractorValue,`${name} contractor claim`);
    if(current.current_contractor_value==null||p(next)!==p(current.current_contractor_value)){
      forecastEditor(auth);
      current=(await db.query('UPDATE package_variation_account_items SET current_contractor_value=$3,version=version+1,updated_at=NOW() WHERE client_id=$1 AND id=$2 RETURNING *',[clientId,item.id,next])).rows[0];
      await db.query(`INSERT INTO package_variation_account_contractor_positions(client_id,variation_account_item_id,contractor_value,contractor_reference,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [clientId,item.id,next,current.contractor_reference,`Contractor overall claim recorded${context?` on ${context}`:''}; not agreement of value`,Number(current.version),auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    }
  }
  if(given(assessedValue)){
    const next=amount(assessedValue,`${name} QS assessed value`);
    const pending=current.forecast_status==='pending'||current.current_qs_forecast==null;
    // A revised valuation comment on an unchanged value is recorded too, so the comment shown on the
    // account always has its own history entry.
    const latest=pending?null:(await db.query('SELECT reason FROM package_variation_account_forecast_history WHERE client_id=$1 AND variation_account_item_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1',[clientId,item.id])).rows[0];
    const revisedReason=!pending&&rule.hasReason(reason)&&latest?.reason!==reason;
    if(pending||p(next)!==p(current.current_qs_forecast)||revisedReason){
      forecastEditor(auth);
      const contractor=current.current_contractor_value==null?null:Number(current.current_contractor_value);
      const requirement=rule.valuationReasonRequirement({value:next,contractorValue:contractor});
      if(requirement&&!rule.hasReason(reason))throw failure(400,rule.reasonRefusal(requirement,`${name}'s assessed value`),'valuation-reason-required');
      const recorded=requirement?reason:(rule.hasReason(reason)?reason:rule.AGREED_AS_CLAIMED);
      const prior=current.current_qs_forecast;
      current=(await db.query("UPDATE package_variation_account_items SET current_qs_forecast=$3,forecast_status='assessed',version=version+1,updated_at=NOW() WHERE client_id=$1 AND id=$2 RETURNING *",[clientId,item.id,next])).rows[0];
      await db.query(`INSERT INTO package_variation_account_forecast_history(client_id,variation_account_item_id,prior_qs_forecast,new_qs_forecast,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [clientId,item.id,prior,next,recorded,Number(current.version),auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    }
  }
  return current;
}

// A movement on a variation with no live issued VO needs an established QS assessed value first.
async function assertReleasable(db,{clientId,item,current,auth,label}){
  if(!p(current))return;
  const pending=item.forecast_status==='pending'||item.current_qs_forecast==null;
  if(!pending)return;
  const projection=await getProjection(clientId,item.id,auth,db);
  if(projection&&p(projection.effectiveVoAuthority||0)!==0)return;
  throw failure(400,`Assess ${label||item.variation_reference}'s overall value before releasing payment against it. Nothing has been saved.`,'valuation-required');
}

// The certification decision for a movement: a nil movement is "no current draw" unless the variation
// is valued at nil and nothing remains certified, which rejects the claim.
function certificationDecision({current,cumulative,item}){
  if(p(current)!==0)return 'assessed';
  const valuedNil=item&&item.forecast_status!=='pending'&&item.current_qs_forecast!=null&&p(item.current_qs_forecast)===0;
  return valuedNil&&p(cumulative)===0?'rejected':'no_current_draw';
}

// Latest recorded valuation reason for each item (the comment shown on the account).
async function latestValuationBases(db,clientId,itemIds){
  if(!itemIds.length)return new Map();
  const rows=(await db.query(`SELECT DISTINCT ON(variation_account_item_id) variation_account_item_id,reason,new_qs_forecast,created_at FROM package_variation_account_forecast_history WHERE client_id=$1 AND variation_account_item_id=ANY($2::uuid[]) ORDER BY variation_account_item_id,created_at DESC,id DESC`,[clientId,itemIds])).rows;
  return new Map(rows.map(r=>[r.variation_account_item_id,{reason:r.reason,value:Number(r.new_qs_forecast),at:r.created_at}]));
}

module.exports={applyValuation,assertReleasable,certificationDecision,latestValuationBases,given};
