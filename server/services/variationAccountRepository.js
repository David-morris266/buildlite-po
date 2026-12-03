const { pool, query } = require('../db');
const { assertServicePermission } = require('../auth/authorization');
const { PERMISSIONS } = require('../auth/permissions');

const text = value => String(value ?? '').trim();
const money = value => Math.round(Number(value) * 100) / 100;
const runWith = db => db?.query ? db.query.bind(db) : query;
const fail = (status, message, code) => ({ ok:false, status, message, ...(code ? { code } : {}) });

function requireActor(auth, permission) {
  assertServicePermission(auth, permission);
  if (!auth?.userId || !auth?.membershipId || !auth?.providerUserId) {
    const error = new Error('Authenticated BuildLite identity is required.');
    error.status = 401;
    throw error;
  }
}

function mapItem(row) {
  return row && {
    id:row.id, clientId:row.client_id, developmentId:row.development_id,
    packageId:row.package_id, costCode:row.cost_code, reference:row.variation_reference,
    // PO-001 Slice 6: governed canonical attribution and allocation-line identity (NULL on legacy items).
    costCodeId:row.cost_code_id || null, variationGroupId:row.variation_group_id || null,
    groupLine:row.variation_group_line == null ? null : Number(row.variation_group_line),
    contractorReference:row.contractor_reference, description:row.description,
    contractorValue:row.current_contractor_value == null ? null : Number(row.current_contractor_value),
    qsForecast:row.current_qs_forecast == null ? null : Number(row.current_qs_forecast),
    forecastStatus:row.forecast_status || (row.current_qs_forecast == null ? 'pending' : 'assessed'),
    sourceCommercialEventId:row.source_commercial_event_id || null,
    status:row.status, version:Number(row.version),
    createdAt:row.created_at, updatedAt:row.updated_at,
    createdBy:{ userId:row.created_by_user_id, membershipId:row.created_by_membership_id,
      providerUserId:row.created_by_provider_user_id, displayName:row.created_by_display_name },
  };
}

async function allocateReference(db, clientId, packageId) {
  const { rows } = await db.query(
    `INSERT INTO package_variation_account_sequences(client_id,package_id,next_number) VALUES($1,$2,2)
     ON CONFLICT(client_id,package_id) DO UPDATE SET next_number=package_variation_account_sequences.next_number+1
     RETURNING next_number-1 allocated`, [clientId,packageId]);
  return `VA-${String(rows[0].allocated).padStart(4,'0')}`;
}

async function listItems(clientId, { packageId, status = null } = {}, auth, db = null) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
  if (!packageId) return [];
  const params=[clientId,packageId]; let suffix='';
  if (status) { params.push(status); suffix=` AND status=$${params.length}`; }
  const { rows } = await runWith(db)(
    `SELECT * FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2${suffix} ORDER BY created_at,id`,params);
  const items=rows.map(mapItem);
  const authority=require('./variationAccountAuthorityRepository');
  const exposureRows = items.length
    ? await require('./cvrVariationExposure').loadVariationExposureFacts(db || { query }, clientId, items[0].developmentId)
    : [];
  const exposureById = new Map(exposureRows.map(item => [item.variationAccountItemId, item]));
  return Promise.all(items.map(async item => {
    const live = exposureById.get(item.id);
    const storedAuthority = live?.provenance ? authority.buildProjection({item:{id:item.id,reference:item.reference,qsForecast:item.qsForecast,forecastStatus:item.forecastStatus},allocations:live.provenance.allocations,substitutions:live.provenance.substitutions}) : await authority.getProjection(clientId,item.id,auth,db);
    if(live?.historicalCreditExceptions?.length){storedAuthority.historicalCreditExceptions=live.historicalCreditExceptions;storedAuthority.exception=live.historicalCreditExceptions[0].reason;}
    if(live?.authorityCertificationReview&&!live?.historicalCreditExceptions?.length)storedAuthority.exception=live.authorityCertificationReview.reason;
    const liveAuthority = live ? {
      ...storedAuthority,
      effectiveCeAuthority: live.authorityComposition.effectiveCommercialEvent,
      effectiveVoAuthority: live.authorityComposition.effectiveVariationOrder,
      effectivePaymentAuthority: live.authorityComposition.effectivePaymentAuthority,
      effectiveRecognisedAuthority: live.effectiveRecognisedAuthority,
      remainingForecastExposure: live.remainingForecastExposure,
    } : storedAuthority;
    return {...item,authority:liveAuthority,
      exposureClassification: live?.exposureClassification || null,
      effectiveVaExposure: live?.effectiveVaExposure ?? null,
      vaExposureUplift: live?.vaExposureUplift ?? null,
      contractorClaim: live?.contractorClaim ?? null,
      cumulativeLockedCertification: live?.cumulativeLockedCertification ?? null,
    };
  }));
}

async function buildPackageExposureProjection(clientId, packageId, items, auth, db = null) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
  const run=runWith(db);
  const pkg=(await run('SELECT id,development_id FROM packages WHERE client_id=$1 AND id=$2',[clientId,packageId])).rows[0];
  if(!pkg)return null;
  const events=await require('./commercialEventRepository').listCommercialEvents(clientId,{packageUuid:packageId},db);
  const projectionItems=items.map(item=>({...item,variationAccountItemId:item.id}));
  const projection=require('./cvrChangeExposure').buildChangeExposureByCostCode(events,projectionItems,[]);
  const byCostCode=[...projection.totals.entries()].map(([costCode,value])=>({
    costCode,
    unresolvedExposure:Number(value),
    evidenceCount:(projection.evidence.get(costCode)||[]).length,
  }));
  const evidence=[...projection.evidence.entries()].flatMap(([costCode,entries])=>entries.map(entry=>({
    costCode,
    linked:Boolean(entry.linked),
    commercialEventId:entry.commercialEvent?.id || null,
    variationAccountItemId:entry.va?.id || null,
    resultingExposure:Number(entry.resultingExposure || 0),
    expectedTreatment:entry.expectedTreatment || null,
    suppressedByTreatment:Boolean(entry.suppressedByTreatment),
  })));
  return {
    scope:'live_package_before_period_absorption',
    calculation:'cvr_change_exposure',
    ready:projection.blockers.length===0,
    unresolvedExposure:projection.blockers.length?null:money(byCostCode.reduce((sum,row)=>sum+row.unresolvedExposure,0)),
    byCostCode,
    evidence,
    blockers:projection.blockers,
  };
}

async function getItem(clientId, id, auth, db = null) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
  const run=runWith(db);
  const { rows }=await run('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND id=$2',[clientId,id]);
  if (!rows[0]) return null;
  const [forecasts,positions,lifecycle,compatibility]=await Promise.all([
    run('SELECT * FROM package_variation_account_forecast_history WHERE client_id=$1 AND variation_account_item_id=$2 ORDER BY created_at,id',[clientId,id]),
    run('SELECT * FROM package_variation_account_contractor_positions WHERE client_id=$1 AND variation_account_item_id=$2 ORDER BY created_at,id',[clientId,id]),
    run('SELECT * FROM package_variation_account_lifecycle_audit WHERE client_id=$1 AND variation_account_item_id=$2 ORDER BY created_at,id',[clientId,id]),
    run('SELECT payment_discovered_item_id,linked_at FROM package_variation_account_payment_discovered_links WHERE client_id=$1 AND variation_account_item_id=$2 ORDER BY linked_at,id',[clientId,id]),
  ]);
  const mapped=mapItem(rows[0]);
  const authority=await require('./variationAccountAuthorityRepository').getProjection(clientId,id,auth,db);
  const references=(await run(`SELECT a.id,d.id decision_id,c.certificate_number approval_certificate_number,cc.certificate_number credit_certificate_number
    FROM package_variation_account_authority_allocations a
    LEFT JOIN package_variation_account_authority_allocations original ON original.client_id=a.client_id AND original.id=a.reverses_allocation_id
    LEFT JOIN payment_authority_decision_lines l ON l.client_id=a.client_id AND l.id=COALESCE(a.payment_authority_decision_line_id,original.payment_authority_decision_line_id)
    LEFT JOIN payment_authority_decisions d ON d.client_id=l.client_id AND d.id=l.decision_id
    LEFT JOIN package_payment_certificates c ON c.client_id=l.client_id AND c.id=l.certificate_id
    LEFT JOIN package_variation_account_certificate_assessments credit ON credit.client_id=a.client_id AND credit.id=a.credit_assessment_id
    LEFT JOIN package_payment_certificates cc ON cc.client_id=credit.client_id AND cc.id=credit.certificate_id
    WHERE a.client_id=$1 AND a.variation_account_item_id=$2`,[clientId,id])).rows;
  return {...mapped,authority:{...authority,allocations:authority.allocations.map(a=>{const ref=references.find(r=>r.id===a.id);return {...a,decisionId:ref?.decision_id||null,approvalCertificateNumber:ref?.approval_certificate_number??null,creditCertificateNumber:ref?.credit_certificate_number??null};})},
    forecastHistory:forecasts.rows.map(row=>({id:row.id,priorValue:row.prior_qs_forecast==null?null:Number(row.prior_qs_forecast),newValue:Number(row.new_qs_forecast),reason:row.reason,itemVersion:Number(row.item_version),at:row.created_at,actor:{userId:row.actor_user_id,membershipId:row.actor_membership_id,providerUserId:row.actor_provider_user_id,displayName:row.actor_display_name}})),
    contractorPositionHistory:positions.rows.map(row=>({id:row.id,value:Number(row.contractor_value),contractorReference:row.contractor_reference,sourceType:row.source_type,sourceId:row.source_id,reason:row.reason,itemVersion:Number(row.item_version),at:row.created_at})),
    lifecycleHistory:lifecycle.rows.map(row=>({id:row.id,action:row.action,priorStatus:row.prior_status,newStatus:row.new_status,reason:row.reason,itemVersion:Number(row.item_version),at:row.created_at})),
    paymentDiscoveredLinks:compatibility.rows.map(row=>({paymentDiscoveredItemId:row.payment_discovered_item_id,linkedAt:row.linked_at})),
  };
}

function readerAuth(auth) {
  return {...auth,permissions:[...new Set([...(auth.permissions||[]),PERMISSIONS.VARIATION_ACCOUNT_VIEW])]};
}

async function createItem(clientId, packageId, body, auth) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_CREATE);
  const description=text(body.description), forecast=Number(body.qsForecast), reason=text(body.reason);
  const contractor=body.contractorValue==null||body.contractorValue===''?null:Number(body.contractorValue);
  if(!description)return fail(400,'Description is required.');
  if(!Number.isFinite(forecast))return fail(400,'QS Forecast must be a valid signed amount.');
  if(contractor!=null&&!Number.isFinite(contractor))return fail(400,'Contractor value must be a valid signed amount.');
  if(!reason)return fail(400,'An assessment reason is required.');
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const pkg=(await db.query('SELECT id,development_id,cost_code,identity_basis FROM packages WHERE client_id=$1 AND id=$2',[clientId,packageId])).rows[0];
    if(!pkg){await db.query('ROLLBACK');return fail(404,'Package not found.');}
    // PO-001 Slice 6: on a contractual package the item carries a governed canonical code (the sole
    // order code, or the QS's explicit selection when the package spans several codes). Legacy
    // packages are unchanged and keep the package code.
    const attribution=await require('./variationCostCodeGovernance').attributionForNewItem(db,{clientId,pkg,costCodeId:body.costCodeId});
    if(!attribution.ok){await db.query('ROLLBACK');return fail(attribution.status,attribution.message);}
    const sourceCommercialEventId=text(body.sourceCommercialEventId)||null;
    if(sourceCommercialEventId){const source=(await db.query(`SELECT id,event_number,cost_code,payload FROM commercial_events WHERE client_id=$1 AND package_id=$2 AND id=$3 AND status IN('draft','submitted','approved','includedInCertificate','closed') AND COALESCE(relationship_type,'')<>'recovery' FOR SHARE`,[clientId,packageId,sourceCommercialEventId])).rows[0];if(!source){await db.query('ROLLBACK');return fail(409,'Commercial Event change identity is not valid for this tenant/package.');}
      // PO-001 Slice 6 correction (Codex P1): a link never moves the event's exposure to another code.
      const conflict=await require('./variationCostCodeGovernance').linkedCommercialEventConflict(db,{clientId,event:source,subject:{costCodeId:attribution.costCodeId,costCode:attribution.costCode}});if(conflict){await db.query('ROLLBACK');return conflict;}const existing=(await db.query('SELECT 1 FROM package_variation_account_items WHERE client_id=$1 AND source_commercial_event_id=$2',[clientId,sourceCommercialEventId])).rows[0];if(existing){await db.query('ROLLBACK');return fail(409,'Commercial Event change identity is already retained by another Variation Account item.');}}
    const reference=await allocateReference(db,clientId,packageId);
    const values={forecast:money(forecast),contractor:contractor==null?null:money(contractor),contractorReference:text(body.contractorReference)||null};
    const item=(await db.query(`INSERT INTO package_variation_account_items
      (client_id,development_id,package_id,cost_code,variation_reference,contractor_reference,description,current_contractor_value,current_qs_forecast,source_commercial_event_id,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name,cost_code_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [clientId,pkg.development_id,packageId,attribution.costCode,reference,values.contractorReference,description,values.contractor,values.forecast,sourceCommercialEventId,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName,attribution.costCodeId])).rows[0];
    await db.query(`INSERT INTO package_variation_account_forecast_history
      (client_id,variation_account_item_id,prior_qs_forecast,new_qs_forecast,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,NULL,$3,$4,1,$5,$6,$7,$8)`,[clientId,item.id,values.forecast,reason,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    if(values.contractor!=null)await db.query(`INSERT INTO package_variation_account_contractor_positions
      (client_id,variation_account_item_id,contractor_value,contractor_reference,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,$3,$4,$5,1,$6,$7,$8,$9)`,[clientId,item.id,values.contractor,values.contractorReference,text(body.contractorReason)||reason,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    await db.query(`INSERT INTO package_variation_account_lifecycle_audit
      (client_id,variation_account_item_id,action,prior_status,new_status,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,'created',NULL,'active',$3,1,$4,$5,$6,$7)`,[clientId,item.id,text(body.creationReason)||reason,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    await db.query('COMMIT');
    return {ok:true,status:201,item:await getItem(clientId,item.id,readerAuth(auth))};
  } catch(error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}

async function createFromSubmittedCommercialEvent(clientId, commercialEventId, body, auth) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_CREATE);
  const forecast=Number(body.qsForecast),reason=text(body.reason);
  if(!Number.isFinite(forecast)||!reason)return fail(400,'A valid signed QS Forecast and reason are required.');
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const target=(await db.query('SELECT package_id FROM commercial_events WHERE client_id=$1 AND id=$2',[clientId,commercialEventId])).rows[0];
    if(target?.package_id)await require('./variationCertificationIntegrity').lockPackage(db,clientId,target.package_id);
    const event=(await db.query(`SELECT * FROM commercial_events WHERE client_id=$1 AND id=$2 FOR UPDATE`,[clientId,commercialEventId])).rows[0];
    if(!event){await db.query('ROLLBACK');return fail(404,'Commercial Event not found.');}
    if(event.package_id!==target?.package_id){await db.query('ROLLBACK');return fail(409,'Commercial Event package changed; refresh before creating its Variation Account item.');}
    const eligible=event.status==='submitted' && event.event_type!=='budgetTransfer' && event.financial_treatment!=='recoverableDeduction' && (event.relationship_type||'')!=='recovery';
    if(!eligible){await db.query('ROLLBACK');return fail(409,'Only an eligible Submitted contract-value Commercial Event can be forecast in the Variation Account.');}
    if(!event.package_id||!text(event.cost_code)){await db.query('ROLLBACK');return fail(409,'Commercial Event package and Cost Code authority is incomplete.');}
    const pkg=(await db.query('SELECT id,development_id,cost_code,identity_basis FROM packages WHERE client_id=$1 AND id=$2 FOR NO KEY UPDATE',[clientId,event.package_id])).rows[0];
    // PO-001 Slice 6: on a contractual package the item takes the Commercial Event's governed
    // (server-owned, explicit) cost-code selection, validated against the development's codes;
    // legacy packages keep the established package-code identity rule unchanged.
    let ceCostCodeId=null;
    if(pkg?.identity_basis==='contract'){
      const selection=event.payload?.costCodeSelection;
      const governed=selection?.provenance==='explicit'&&selection.costCodeId?await require('./variationCostCodeGovernance').resolveGovernedCode(db,{clientId,pkg,costCodeId:selection.costCodeId}):null;
      if(!governed?.ok||require('./costCodeIdentity').costCodeKey(governed.costCode)!==require('./costCodeIdentity').costCodeKey(event.cost_code)){await db.query('ROLLBACK');return fail(409,governed&&!governed.ok?governed.message:'Confirm the Commercial Event cost code selection before forecasting it in the Variation Account.');}
      ceCostCodeId=governed.costCodeId;
    } else if(!pkg||text(pkg.cost_code)!==text(event.cost_code)){await db.query('ROLLBACK');return fail(409,'Commercial Event package or Cost Code authority has changed.');}
    const existing=(await db.query('SELECT id FROM package_variation_account_items WHERE client_id=$1 AND source_commercial_event_id=$2',[clientId,event.id])).rows[0];
    if(existing){await db.query('ROLLBACK');return fail(409,'This Commercial Event already has a Variation Account forecast.');}
    const reference=await allocateReference(db,clientId,pkg.id),value=money(forecast);
    const item=(await db.query(`INSERT INTO package_variation_account_items
      (client_id,development_id,package_id,cost_code,variation_reference,description,current_qs_forecast,source_commercial_event_id,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name,cost_code_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [clientId,pkg.development_id,pkg.id,event.cost_code,reference,event.description,value,event.id,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName,ceCostCodeId])).rows[0];
    await db.query(`INSERT INTO package_variation_account_forecast_history
      (client_id,variation_account_item_id,prior_qs_forecast,new_qs_forecast,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,NULL,$3,$4,1,$5,$6,$7,$8)`,[clientId,item.id,value,reason,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    await db.query(`INSERT INTO package_variation_account_change_identity_audit
      (client_id,variation_account_item_id,prior_commercial_event_id,new_commercial_event_id,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,NULL,$3,$4,1,$5,$6,$7,$8)`,[clientId,item.id,event.id,reason,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    await db.query(`INSERT INTO package_variation_account_lifecycle_audit
      (client_id,variation_account_item_id,action,prior_status,new_status,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,'created',NULL,'active',$3,1,$4,$5,$6,$7)`,[clientId,item.id,`Created from Submitted Commercial Event ${event.event_number}: ${reason}`,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    await db.query('COMMIT');
    return {ok:true,status:201,item:await getItem(clientId,item.id,readerAuth(auth))};
  } catch(error) {
    await db.query('ROLLBACK');
    if(error?.code==='23505'&&String(error.constraint||'').includes('source_commercial_event'))return fail(409,'This Commercial Event already has a Variation Account forecast.');
    throw error;
  } finally { db.release(); }
}

async function updateChangeIdentity(clientId,id,body,auth){
  requireActor(auth,PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
  const sourceId=text(body.sourceCommercialEventId)||null,reason=text(body.reason);
  if(!reason)return fail(400,'A change identity reason is required.');
  const db=await pool.connect();try{await db.query('BEGIN');const lock=await lockedItem(db,clientId,id,body.version);if(lock.error){await db.query('ROLLBACK');return lock.error;}
    if(sourceId){const ce=(await db.query(`SELECT id,event_number,cost_code,payload FROM commercial_events WHERE client_id=$1 AND package_id=$2 AND id=$3 AND COALESCE(relationship_type,'')<>'recovery' FOR SHARE`,[clientId,lock.row.package_id,sourceId])).rows[0];if(!ce){await db.query('ROLLBACK');return fail(409,'Commercial Event change identity is not valid for this tenant/package.');}
      const conflict=await require('./variationCostCodeGovernance').linkedCommercialEventConflict(db,{clientId,event:ce,subject:{costCodeId:lock.row.cost_code_id,costCode:lock.row.cost_code},subjectLabel:`${lock.row.variation_reference}`});if(conflict){await db.query('ROLLBACK');return conflict;}const existing=(await db.query('SELECT 1 FROM package_variation_account_items WHERE client_id=$1 AND source_commercial_event_id=$2 AND id<>$3',[clientId,sourceId,id])).rows[0];if(existing){await db.query('ROLLBACK');return fail(409,'Commercial Event change identity is already retained by another Variation Account item.');}}
    if((lock.row.source_commercial_event_id||null)===(sourceId||null)){await db.query('ROLLBACK');return fail(400,'Change identity is unchanged.');}
    await db.query('UPDATE package_variation_account_items SET source_commercial_event_id=$3,version=$4,updated_at=NOW() WHERE client_id=$1 AND id=$2',[clientId,id,sourceId,lock.next]);
    await db.query(`INSERT INTO package_variation_account_change_identity_audit(client_id,variation_account_item_id,prior_commercial_event_id,new_commercial_event_id,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[clientId,id,lock.row.source_commercial_event_id,sourceId,reason,lock.next,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);
    await db.query('COMMIT');return {ok:true,status:200,item:await getItem(clientId,id,readerAuth(auth))};
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

async function listChangeIdentitySources(clientId,id,auth){
  requireActor(auth,PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
  const item=(await query('SELECT package_id FROM package_variation_account_items WHERE client_id=$1 AND id=$2',[clientId,id])).rows[0];
  if(!item)return fail(404,'Variation Account item not found.');
  const rows=(await query(`SELECT id,event_number,description,status,value FROM commercial_events WHERE client_id=$1 AND package_id=$2 AND status='submitted' AND COALESCE(relationship_type,'')<>'recovery' ORDER BY event_number`,[clientId,item.package_id])).rows;
  return {ok:true,status:200,sources:rows.map(row=>({id:row.id,reference:row.event_number,description:row.description,status:row.status,submittedValue:Number(row.value||0)}))};
}

async function lockedItem(db,clientId,id,version) {
  await require('./variationCertificationIntegrity').lockItemPackage(db,clientId,id);
  const row=(await db.query('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND id=$2 FOR UPDATE',[clientId,id])).rows[0];
  if(!row)return {error:fail(404,'Variation Account item not found.')};
  if(Number(version)!==Number(row.version))return {error:fail(409,'Variation Account item changed elsewhere. Refresh and retry.')};
  return {row,next:Number(row.version)+1};
}

async function updateForecast(clientId,id,body,auth) {
  requireActor(auth,PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
  const value=Number(body.qsForecast),reason=text(body.reason);
  if(!Number.isFinite(value)||!reason)return fail(400,'A valid signed QS Forecast and reason are required.');
  const db=await pool.connect();try{await db.query('BEGIN');const lock=await lockedItem(db,clientId,id,body.version);if(lock.error){await db.query('ROLLBACK');return lock.error;}if(lock.row.status==='withdrawn'){await db.query('ROLLBACK');return fail(409,'Withdrawn Variation Account items cannot be edited.');}
    const nextValue=money(value);await db.query("UPDATE package_variation_account_items SET current_qs_forecast=$3,forecast_status='assessed',version=$4,updated_at=NOW() WHERE client_id=$1 AND id=$2",[clientId,id,nextValue,lock.next]);
    await db.query(`INSERT INTO package_variation_account_forecast_history(client_id,variation_account_item_id,prior_qs_forecast,new_qs_forecast,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[clientId,id,lock.row.current_qs_forecast,nextValue,reason,lock.next,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);await db.query('COMMIT');return {ok:true,status:200,item:await getItem(clientId,id,readerAuth(auth))};
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

async function recordContractorPosition(clientId,id,body,auth) {
  requireActor(auth,PERMISSIONS.VARIATION_ACCOUNT_FORECAST_EDIT);
  const value=Number(body.contractorValue),reason=text(body.reason);if(!Number.isFinite(value)||!reason)return fail(400,'A valid signed contractor value and reconciliation reason are required.');
  const db=await pool.connect();try{await db.query('BEGIN');const lock=await lockedItem(db,clientId,id,body.version);if(lock.error){await db.query('ROLLBACK');return lock.error;}if(lock.row.status==='withdrawn'){await db.query('ROLLBACK');return fail(409,'Withdrawn Variation Account items cannot be edited.');}
    const nextValue=money(value),contractorReference=text(body.contractorReference)||lock.row.contractor_reference;await db.query('UPDATE package_variation_account_items SET current_contractor_value=$3,contractor_reference=$4,version=$5,updated_at=NOW() WHERE client_id=$1 AND id=$2',[clientId,id,nextValue,contractorReference,lock.next]);
    await db.query(`INSERT INTO package_variation_account_contractor_positions(client_id,variation_account_item_id,contractor_value,contractor_reference,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[clientId,id,nextValue,contractorReference,reason,lock.next,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);await db.query('COMMIT');return {ok:true,status:200,item:await getItem(clientId,id,readerAuth(auth))};
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

async function transitionItem(clientId,id,action,body,auth) {
  requireActor(auth,PERMISSIONS.VARIATION_ACCOUNT_RESOLVE);
  const rules={resolve:['active','resolved','resolved'],reopen:['resolved','active','reopened'],withdraw:['active','withdrawn','withdrawn']};const rule=rules[action],reason=text(body.reason);if(!rule)return fail(400,'Unsupported lifecycle action.');if(!reason)return fail(400,'A reason is required.');
  const db=await pool.connect();try{await db.query('BEGIN');const lock=await lockedItem(db,clientId,id,body.version);if(lock.error){await db.query('ROLLBACK');return lock.error;}if(lock.row.status!==rule[0]){await db.query('ROLLBACK');return fail(409,`Only ${rule[0]} Variation Account items can ${action}.`);}
    await db.query('UPDATE package_variation_account_items SET status=$3,version=$4,updated_at=NOW() WHERE client_id=$1 AND id=$2',[clientId,id,rule[1],lock.next]);await db.query(`INSERT INTO package_variation_account_lifecycle_audit(client_id,variation_account_item_id,action,prior_status,new_status,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[clientId,id,rule[2],lock.row.status,rule[1],reason,lock.next,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName]);await db.query('COMMIT');return {ok:true,status:200,item:await getItem(clientId,id,readerAuth(auth))};
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

module.exports={listItems,buildPackageExposureProjection,getItem,createItem,createFromSubmittedCommercialEvent,updateForecast,updateChangeIdentity,listChangeIdentitySources,recordContractorPosition,transitionItem,mapItem};
