const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const { buildCellId } = require('../services/paymentCertificateCellIdentity');
const repository = require('../services/paymentAuthorityRepository');
const { PERMISSIONS } = require('../auth/permissions');

const clients = [];
const completeTerms = { rulesSchemaVersion: 2, paymentRules: { configurationState: 'complete', ruleType: 'uk_subcontract_payment_cycle', jurisdiction: 'england_wales', timezone: 'Europe/London', anchor: { type: 'contractual_valuation_date' }, dueDate: { relativeTo:'anchor',direction:'after',days:7,dayBasis:'calendar' }, paymentNoticeDeadline: { relativeTo:'due_date',direction:'after',days:5,dayBasis:'calendar' }, finalDateForPayment: { relativeTo:'due_date',direction:'after',days:28,dayBasis:'calendar' }, payLessNoticeDeadline: { relativeTo:'final_date_for_payment',direction:'before',days:7,dayBasis:'calendar' }, notice: { paymentNoticeMode:'certificate_as_payment_notice',paymentNoticeDocumentIdentity:'combined_certificate_payment_notice',certificateDocumentConstitutesNotice:true,paymentNoticeIssuer:'company',payLessIssuer:'company',payLessWorkflowSupported:true,basisOfCalculationRequired:true } } };

async function seed(label, { warnings = false } = {}) {
  const ids = { client: randomUUID(), user: randomUUID(), membership: randomUUID(), development: `dev-combined-${randomUUID()}`, package: randomUUID(), certificate: randomUUID() };
  const orderKey = `subcontract:${randomUUID()}`;
  const poNumber = `S-COMB-${randomUUID().slice(0, 8)}`;
  const providerUserId = `provider-${randomUUID()}`;
  await pool.query(`INSERT INTO clients(id,code,name,is_active) VALUES($1,$2,$3,false)`, [ids.client, `COMB_${randomUUID().slice(0, 6)}`, `Combined ${label}`]);
  clients.push({ ...ids, poNumber });
  await pool.query(`INSERT INTO developments(id,client_id,job_number,development_name,status,payload) VALUES($1,$2,$3,$4,'live','{}')`, [ids.development,ids.client,label,`Combined ${label}`]);
  const po = { poNumber, type:'S', supplierId:'combined-supplier', supplierSnapshot:{name:'Combined Supplier'}, developmentId:ids.development, developmentNumber:label, developmentName:`Combined ${label}`, costRef:{developmentId:ids.development,costCode:'4330'}, items:[{description:'Works',qty:1,rate:1000,amount:1000,costCode:'4330'}], subtotal:1000, totals:{net:1000,vat:200,gross:1200}, vatRateDefault:.2, retentionRateDefault:.05, approval:{status:'Approved',history:[]}, status:'Approved', archived:false };
  await pool.query(`INSERT INTO purchase_orders(po_number,payload,client_id) VALUES($1,$2,$3)`,[poNumber,JSON.stringify(po),ids.client]);
  await pool.query(`INSERT INTO packages(id,client_id,development_id,supplier_id,cost_code,order_key,supplier_label,development_name,payload) VALUES($1,$2,$3,'combined-supplier','4330',$4,'Combined Supplier',$5,$6)`,[ids.package,ids.client,ids.development,orderKey,`Combined ${label}`,JSON.stringify({description:'Works'})]);
  await pool.query(`INSERT INTO package_purchase_orders(package_id,client_id,po_number) VALUES($1,$2,$3)`,[ids.package,ids.client,poNumber]);
  await pool.query(`INSERT INTO package_order_matrices(client_id,package_id,development_id,order_key,layout,committed_value,payload,created_by) VALUES($1,$2,$3,$4,'plot-stage',1000,$5,'QS')`,[ids.client,ids.package,ids.development,orderKey,JSON.stringify({stages:['Works'],plots:[{id:'plot-1',label:'Plot 1',values:[1000]}]})]);
  const progress = { [buildCellId('plot-1','Works')]: { plotId:'plot-1',stageKey:'Works',thisCertificatePct:100 } };
  await pool.query(`INSERT INTO package_payment_certificates(id,client_id,package_id,development_id,order_key,certificate_number,status,certificate_date,contractual_valuation_date,payload,version,submitted_by,submitted_at,updated_by) VALUES($1,$2,$3,$4,$5,1,'submitted','2026-09-29','2026-09-28',$6,2,'Authenticated QS',NOW(),'Authenticated QS')`,[ids.certificate,ids.client,ids.package,ids.development,orderKey,JSON.stringify({progress,commercialLines:[],submissionApplicationSnapshot:null,submissionGoverningTermsSnapshot:warnings?{}:completeTerms})]);
  await pool.query(`INSERT INTO package_payment_certificate_deadline_snapshots(client_id,certificate_id,package_id,development_id,stage,attempt_number,certificate_version,readiness,calculation_status,calculation_version,rules_schema_version,anchor_type,anchor_value,contractual_valuation_date,due_date,payment_notice_deadline,final_date_for_payment,pay_less_notice_deadline,governing_terms_snapshot,cycle_inputs,reasons,captured_by) VALUES($1,$2,$3,$4,'submission',1,2,$5,$6,'payment-deadlines-v1',$7,'contractual_valuation_date','2026-09-28','2026-09-28',$8,$9,$10,$11,$12,'{}',$13,'Authenticated QS')`,[ids.client,ids.certificate,ids.package,ids.development,warnings?'unavailable':'ready',warnings?'unavailable':'calculated',warnings?null:2,warnings?null:'2026-10-05',warnings?null:'2026-10-10',warnings?null:'2026-10-19',warnings?null:'2026-10-14',JSON.stringify(warnings?{}:completeTerms),JSON.stringify(warnings?['Payment rules unavailable.']:[])]);
  await pool.query(`INSERT INTO buildlite_users(id,auth_provider,provider_user_id,email_snapshot,display_name,status) VALUES($1,'clerk',$2,'approver@test.invalid','Authenticated Approver','active')`,[ids.user,providerUserId]);
  const role=(await pool.query(`SELECT id FROM roles WHERE key='commercial_director'`)).rows[0];
  await pool.query(`INSERT INTO client_user_memberships(id,client_id,user_id,role_id,is_active) VALUES($1,$2,$3,$4,true)`,[ids.membership,ids.client,ids.user,role.id]);
  const auth={userId:ids.user,membershipId:ids.membership,providerUserId,displayName:'Authenticated Approver',roleKey:'commercial_director',permissions:[PERMISSIONS.CERTIFICATE_LOCK,PERMISSIONS.PAYMENT_AUTHORITY_APPROVE,PERMISSIONS.PAYMENT_APPROVAL_RUN_VIEW]};
  return {ids,auth};
}

async function addVaAssessment(fixture, amount=200, reference='VA-COMB-1') {
  const va=randomUUID(),assessment=randomUUID();
  await pool.query(`INSERT INTO package_variation_account_items(id,client_id,development_id,package_id,cost_code,variation_reference,description,status,current_contractor_value,current_qs_forecast,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,'4330',$5,'Combined approval variation','active',$6,$6,$7,$8,$9,'Authenticated Approver')`,[va,fixture.ids.client,fixture.ids.development,fixture.ids.package,reference,amount,fixture.ids.user,fixture.ids.membership,fixture.auth.providerUserId]);
  await pool.query(`INSERT INTO package_variation_account_certificate_assessments(id,client_id,development_id,package_id,certificate_id,variation_account_item_id,signed_current_assessment,assessment_basis,status,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name,updated_by_user_id,updated_by_membership_id,updated_by_provider_user_id,updated_by_display_name) VALUES($1,$2,$3,$4,$5,$6,$7,'Combined approval assessment','draft',$8,$9,$10,'Authenticated Approver',$8,$9,$10,'Authenticated Approver')`,[assessment,fixture.ids.client,fixture.ids.development,fixture.ids.package,fixture.ids.certificate,va,amount,fixture.ids.user,fixture.ids.membership,fixture.auth.providerUserId]);
  return {va,assessment};
}

async function integrityVo(f,va,amount=8000){
 const row=(await pool.query(`INSERT INTO variation_orders(client_id,development_id,package_id,order_key,source_po_number,supplier_id,variation_order_number,description,status,approved_at,issued_at,terms_override)
 SELECT p.client_id,p.development_id,p.id,p.order_key,ppo.po_number,p.supplier_id,$3,'Integrity formalisation','issued',NOW(),NOW(),$4 FROM packages p JOIN package_purchase_orders ppo ON ppo.client_id=p.client_id AND ppo.package_id=p.id WHERE p.client_id=$1 AND p.id=$2 LIMIT 1 RETURNING *`,[f.ids.client,f.ids.package,'VO-'+randomUUID().slice(0,8),JSON.stringify({directInstruction:{schemaVersion:'direct_vo_v1',treatment:'link_variation_account',variationAccountItemId:va,reason:'Formalise this variation'}})])).rows[0];
 const line=(await pool.query("INSERT INTO variation_order_lines(client_id,variation_order_id,line_number,cost_code,description,net_value) VALUES($1,$2,1,'4330','Integrity variation',$3) RETURNING *",[f.ids.client,row.id,amount])).rows[0];
 return {row,line};
}
async function nextIntegrityCertificate(f,number){
 const prior=f.ids.certificate;
 const row=(await pool.query(`INSERT INTO package_payment_certificates(client_id,package_id,development_id,order_key,certificate_number,status,certificate_date,contractual_valuation_date,payload,version)
 SELECT client_id,package_id,development_id,order_key,$2,'draft',certificate_date,contractual_valuation_date,$3,2 FROM package_payment_certificates WHERE id=$1 RETURNING *`,[prior,number,JSON.stringify({progress:{},commercialLines:[],submissionGoverningTermsSnapshot:completeTerms})])).rows[0];
 await pool.query(`INSERT INTO package_payment_certificate_deadline_snapshots(client_id,certificate_id,package_id,development_id,stage,attempt_number,certificate_version,readiness,calculation_status,calculation_version,rules_schema_version,anchor_type,anchor_value,contractual_valuation_date,due_date,payment_notice_deadline,final_date_for_payment,pay_less_notice_deadline,governing_terms_snapshot,cycle_inputs,reasons,captured_by)
 SELECT client_id,$2,package_id,development_id,'submission',1,2,readiness,calculation_status,calculation_version,rules_schema_version,anchor_type,anchor_value,contractual_valuation_date,due_date,payment_notice_deadline,final_date_for_payment,pay_less_notice_deadline,governing_terms_snapshot,cycle_inputs,reasons,captured_by FROM package_payment_certificate_deadline_snapshots WHERE certificate_id=$1 AND stage='submission' LIMIT 1`,[prior,row.id]);
 f.ids.certificate=row.id;return row;
}
async function replacementInput(f,va,amount){const predecessor=(await pool.query("SELECT id,signed_allocated_amount FROM package_variation_account_authority_allocations WHERE client_id=$1 AND variation_account_item_id=$2 AND source_type='payment_authority' AND allocation_kind='authority' ORDER BY created_at,id LIMIT 1",[f.ids.client,va])).rows[0];return {overlapMode:'replaces',predecessorAllocationId:predecessor.id,substitutedAmount:Math.sign(amount)*Math.min(Math.abs(amount),Math.abs(Number(predecessor.signed_allocated_amount)))};}
const integrityAuth=f=>({...f.auth,clientId:f.ids.client,permissions:Object.values(PERMISSIONS)});

test('Phase 2A.1 progressive approvals grant only 2000 / 3000 / 3000; later VO remaining is zero and PA is substituted',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-PROGRESS'),a=await addVaAssessment(f,2000);
 const va=require('../services/variationAccountRepository'),assess=require('../services/variationAccountCertificateAssessmentRepository');
 await va.updateForecast(f.ids.client,a.va,{version:1,qsForecast:8000,reason:'Anticipated final liability'},integrityAuth(f));
 await va.recordContractorPosition(f.ids.client,a.va,{version:2,contractorValue:10000,reason:'Contractor quotation'},integrityAuth(f));
 let prior=0;const frozen=[];
 for(const [index,current] of [2000,3000,3000].entries()){
  let assessmentId=a.assessment;
  if(index){await nextIntegrityCertificate(f,index+1);const saved=await assess.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:current,basis:'Cumulative draw'},integrityAuth(f));assert.equal(saved.ok,true,saved.message);assert.equal(saved.assessment.previousCertified,prior);assessmentId=saved.assessment.id;await pool.query("UPDATE package_payment_certificates SET status='submitted',submitted_at=NOW(),submitted_by='QS' WHERE id=$1",[f.ids.certificate]);}
  const cash=(index?current:1000+current)*1.14;
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:cash,lines:[{assessmentId,newCommercialAuthority:current,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Current expenditure only',basis:'Current expenditure',supportUsages:[]}]}),f.auth);
  assert.equal(approved.ok,true,approved.message);const line=(await pool.query('SELECT * FROM payment_authority_decision_lines WHERE decision_id=$1',[approved.decisionId])).rows[0];assert.equal(Number(line.signed_new_commercial_authority),current);prior+=current;
  frozen.push((await pool.query('SELECT id,payload FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0]);
 }
 const vo=await integrityVo(f,a.va),authority=require('../services/variationAccountAuthorityRepository');
 const formal=await authority.allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:8000,reason:'Formalise previously certified variation',...(await replacementInput(f,a.va,8000))},integrityAuth(f));assert.equal(formal.ok,true,formal.message);let projection=formal.projection;const successor=projection.allocations.find(x=>x.variationOrderLineId===vo.line.id);for(const pa of projection.allocations.filter(x=>x.sourceType==='payment_authority'&&x.effectiveAmount)){const r=await authority.appendSubstitution(f.ids.client,a.va,{successorAllocationId:successor.id,predecessorAllocationId:pa.id,substitutedAmount:pa.effectiveAmount,reason:'Formalise this certified draw'},integrityAuth(f));assert.equal(r.ok,true,r.message);projection=r.projection;}assert.equal(projection.effectivePaymentAuthority,0);assert.equal(projection.effectiveVoAuthority,8000);
 const document=await require('../services/variationOrderRepository').loadVariationOrder(f.ids.client,vo.row.id);assert.equal(document.lines[0].remainingCertifiableValue,0);
 const scope=(await require('../services/packageRepository').findPackageById(f.ids.client,f.ids.package)).commercialPosition;assert.equal(scope.ready,true,JSON.stringify(scope.issues));assert.equal(scope.formalScopeCertification,9000);assert.equal(scope.additionalVariationCertification,0);assert.equal(scope.remainingFormalContract,0);
 for(const original of frozen)assert.deepEqual((await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1',[original.id])).rows[0].payload,original.payload);
});

test('Phase 2A.1 forecast changes are revalidated at real combined approval, with pending distinct from zero',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-STALE'),a=await addVaAssessment(f,200);
 const va=require('../services/variationAccountRepository');await va.updateForecast(f.ids.client,a.va,{version:1,qsForecast:0,reason:'Revised assessment'},integrityAuth(f));
 const result=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1368,lines:[{assessmentId:a.assessment,newCommercialAuthority:200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Work checked',basis:'Current',supportUsages:[]}]}),f.auth);
 assert.equal(result.ok,false);assert.match(result.message,/QS Forecast/);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');assert.equal((await counts(f.ids.certificate)).decisions,0);
});

test('Phase 2A.1 same-certificate VA and direct VO overlap is rejected server-side',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-OVERLAP'),a=await addVaAssessment(f,200),vo=await integrityVo(f,a.va,200);
 const row=(await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0];row.payload.commercialLines=[{id:'direct',sourceType:'variationOrder',variationOrderLineId:vo.line.id,amountThisCertificate:200,lineType:'valueInclusion'}];
 const assessment=(await require('../services/variationAccountCertificateAssessmentRepository').listAssessments(f.ids.client,f.ids.package,f.ids.certificate))[0];
 await assert.rejects(require('../services/variationCertificationIntegrity').validateCertificate(pool,f.ids.client,f.ids.package,row,[assessment]),/competing certificate routes/);
});

test('Phase 2A.1 five thousand VA then eight thousand VO leaves only three thousand certifiable',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-VA-VO'),a=await addVaAssessment(f,5000);
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=10000 WHERE id=$1',[a.va]);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Current draw only',basis:'Current draw',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
 const vo=await integrityVo(f,a.va);const formal=await require('../services/variationAccountAuthorityRepository').allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:8000,reason:'Later formalisation',...(await replacementInput(f,a.va,8000))},integrityAuth(f));assert.equal(formal.ok,true,formal.message);assert.equal(formal.projection.effectivePaymentAuthority,0);
 const document=await require('../services/variationOrderRepository').loadVariationOrder(f.ids.client,vo.row.id);assert.equal(document.lines[0].remainingCertifiableValue,3000);
 await nextIntegrityCertificate(f,2);const assessment=require('../services/variationAccountCertificateAssessmentRepository');
 assert.equal((await assessment.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:3001,basis:'Too much'},integrityAuth(f))).status,409);
 const saved=await assessment.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:3000,basis:'Remaining formal authority'},integrityAuth(f));assert.equal(saved.ok,true,saved.message);assert.equal(saved.assessment.previousCertified,5000);
});

test('Phase 2A.1 direct VO certification is consumed by a subsequent VA assessment',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-VO-VA'),a=await addVaAssessment(f,5000);
 await pool.query("UPDATE package_variation_account_certificate_assessments SET status='withdrawn' WHERE id=$1",[a.assessment]);await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=10000 WHERE id=$1',[a.va]);
 const vo=await integrityVo(f,a.va);await require('../services/variationAccountAuthorityRepository').allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:8000,reason:'Formal instruction'},integrityAuth(f));
 const document=await require('../services/variationOrderRepository').loadVariationOrder(f.ids.client,vo.row.id);
 const commercialLines=[{id:randomUUID(),sourceType:'variationOrder',variationOrderId:vo.row.id,variationOrderLineId:vo.line.id,lineType:'valueInclusion',amountThisCertificate:5000,description:vo.line.description,sourceValue:8000,sourcePreviouslyCertified:0,sourceRemainingAtAdd:8000,sourceReference:document.displayReference,sourcePoNumber:document.sourcePoNumber,sourceCostCode:'4330'}];
 await pool.query("UPDATE package_payment_certificates SET payload=jsonb_set(payload,'{commercialLines}',$2::jsonb) WHERE id=$1",[f.ids.certificate,JSON.stringify(commercialLines)]);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840}),f.auth);assert.equal(approved.ok,true,approved.message);
 await nextIntegrityCertificate(f,2);const assessment=require('../services/variationAccountCertificateAssessmentRepository');
 const tooMuch=await assessment.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:5000,basis:'Duplicate consumed value'},integrityAuth(f));assert.equal(tooMuch.status,409);
 const saved=await assessment.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:3000,basis:'Correct remaining value'},integrityAuth(f));assert.equal(saved.ok,true,saved.message);assert.equal(saved.assessment.previousCertified,5000);
 await pool.query("UPDATE package_payment_certificates SET status='submitted',submitted_at=NOW(),submitted_by='QS' WHERE id=$1",[f.ids.certificate]);
 const result=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:3420,lines:[{assessmentId:saved.assessment.id,newCommercialAuthority:0,basis:'Existing VO authority',supportUsages:[]}]}),f.auth);assert.equal(result.ok,true,result.message);
 const line=(await pool.query('SELECT signed_new_commercial_authority FROM payment_authority_decision_lines WHERE decision_id=$1',[result.decisionId])).rows[0];assert.equal(Number(line.signed_new_commercial_authority),0);
});

test('Phase 2A.1 partial formalisation substitutes positive and negative PA without erasing history',async t=>{
 if(!isDbConfigured())return t.skip();for(const direction of [1,-1]){
  const f=await seed('INTEGRITY-SIGNED-'+direction),a=await addVaAssessment(f,direction*200);
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:(1000+direction*200)*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:direction*200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Signed current expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
  const before=(await pool.query("SELECT id,signed_allocated_amount FROM package_variation_account_authority_allocations WHERE client_id=$1 AND source_type='payment_authority'",[f.ids.client])).rows[0];
  const vo=await integrityVo(f,a.va,direction*150);const formal=await require('../services/variationAccountAuthorityRepository').allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:direction*150,reason:'Partial formalisation',...(await replacementInput(f,a.va,direction*150))},integrityAuth(f));assert.equal(formal.ok,true,formal.message);assert.equal(formal.projection.effectivePaymentAuthority,direction*50);assert.equal(formal.projection.effectiveRecognisedAuthority,direction*200);
  assert.equal(Number((await pool.query('SELECT signed_allocated_amount FROM package_variation_account_authority_allocations WHERE id=$1',[before.id])).rows[0].signed_allocated_amount),direction*200);
  const scope=(await require('../services/packageRepository').findPackageById(f.ids.client,f.ids.package)).commercialPosition;assert.equal(scope.ready,true,JSON.stringify(scope.issues));assert.equal(scope.formalScopeCertification,1000+direction*150);assert.equal(scope.additionalVariationCertification,direction*50);assert.equal(scope.remainingFormalContract,0);

  const reversed=await repository.reverseDecision(f.ids.client,approved.decisionId,{reason:'Cannot silently unwind formalised authority',idempotencyKey:randomUUID()},integrityAuth(f));assert.equal(reversed.status,409);assert.match(reversed.message,/formalised/);
 }
});

test('Phase 2A.1 linked CE certification sees prior VA consumption at real approval',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-CE'),a=await addVaAssessment(f,5000);
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=10000 WHERE id=$1',[a.va]);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Current expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
 const ce='integrity-ce-'+randomUUID();await pool.query(`INSERT INTO commercial_events(id,client_id,development_id,package_id,order_key,event_number,event_type,category,responsibility,description,value,status) SELECT $3,client_id,development_id,id,order_key,$3,'variation','scope','client','Formal CE',8000,'approved' FROM packages WHERE client_id=$1 AND id=$2`,[f.ids.client,f.ids.package,ce]);
 const formal=await require('../services/variationAccountAuthorityRepository').allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:ce,allocatedAmount:8000,reason:'Formalised CE authority',...(await replacementInput(f,a.va,8000))},integrityAuth(f));assert.equal(formal.ok,true,formal.message);assert.equal(formal.projection.effectivePaymentAuthority,0);
 await nextIntegrityCertificate(f,2);const lines=[{id:randomUUID(),commercialEventId:ce,lineType:'valueInclusion',amountThisCertificate:4000,description:'Formal CE'}];
 await pool.query("UPDATE package_payment_certificates SET status='submitted',submitted_at=NOW(),submitted_by='QS',payload=jsonb_set(payload,'{commercialLines}',$2::jsonb) WHERE id=$1",[f.ids.certificate,JSON.stringify(lines)]);
 const rejected=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:4560}),f.auth);assert.equal(rejected.ok,false);assert.match(rejected.message,/remaining event value|Forecast/);
 lines[0].amountThisCertificate=3000;await pool.query("UPDATE package_payment_certificates SET payload=jsonb_set(payload,'{commercialLines}',$2::jsonb) WHERE id=$1",[f.ids.certificate,JSON.stringify(lines)]);
 const result=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:3420}),f.auth);assert.equal(result.ok,true,result.message);
});

test('Phase 2A.1 signed correction needs no false exceptional authority and does not grant a reusable credit',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-CORRECTION'),a=await addVaAssessment(f,200);
 const initial=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1368,lines:[{assessmentId:a.assessment,newCommercialAuthority:200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Current variation',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(initial.ok,true,initial.message);
 await nextIntegrityCertificate(f,2);const assessments=require('../services/variationAccountCertificateAssessmentRepository');
 const credit=await assessments.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-100,basis:'Correct overassessment on Certificate 1'},integrityAuth(f));assert.equal(credit.ok,true,credit.message);
 await pool.query("UPDATE package_payment_certificates SET status='submitted',submitted_at=NOW(),submitted_by='QS' WHERE id=$1",[f.ids.certificate]);
 const result=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:-114,lines:[{assessmentId:credit.assessment.id,newCommercialAuthority:0,basis:'Credit against prior certification',supportUsages:[]}]}),f.auth);assert.equal(result.ok,true,result.message);
 const line=(await pool.query('SELECT signed_new_commercial_authority,source_snapshot FROM payment_authority_decision_lines WHERE decision_id=$1',[result.decisionId])).rows[0];assert.equal(Number(line.signed_new_commercial_authority),0);assert.equal(line.source_snapshot.authorityClassification.correctionOfPriorCertification,-100);
 await nextIntegrityCertificate(f,3);const positive=await assessments.saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:100,basis:'New current expenditure'},integrityAuth(f));assert.equal(positive.ok,true,positive.message);
 const map=await require('../services/variationAccountCertificateAuthority').loadVariationAssessmentAuthority(f.ids.client,f.ids.package,f.ids.certificate,[positive.assessment]);assert.equal(map.get(positive.assessment.id).unapprovedAmount,100);
});

test('Phase 2A.1 approval waits for the package authority fence and rejects the committed forecast cut',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-CONCURRENT'),a=await addVaAssessment(f,200),writer=await pool.connect();let pending;
 try{await writer.query('BEGIN');await require('../services/variationCertificationIntegrity').lockPackage(writer,f.ids.client,f.ids.package);let settled=false;
  pending=repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1368,lines:[{assessmentId:a.assessment,newCommercialAuthority:200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified',basis:'Current',supportUsages:[]}]}),f.auth).finally(()=>{settled=true;});
  await new Promise(resolve=>setTimeout(resolve,40));assert.equal(settled,false);
  await writer.query('UPDATE package_variation_account_items SET current_qs_forecast=100 WHERE client_id=$1 AND id=$2',[f.ids.client,a.va]);await writer.query('COMMIT');
  const result=await pending;assert.equal(result.ok,false);assert.match(result.message,/Forecast/);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');
 }finally{await writer.query('ROLLBACK');writer.release();if(pending)await pending;}
});

test('Phase 2A.1 concurrent formal authority reversal cannot retain stale approval backing',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('INTEGRITY-AUTH-RACE'),a=await addVaAssessment(f,200),vo=await integrityVo(f,a.va,200),authority=require('../services/variationAccountAuthorityRepository');
 const allocated=await authority.allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:200,reason:'Existing formal authority'},integrityAuth(f));assert.equal(allocated.ok,true,allocated.message);
 const allocation=allocated.projection.allocations.find(row=>row.sourceType==='variation_order_line'),fence=await pool.connect();let reversal,approval;
 try{await fence.query('BEGIN');await require('../services/variationCertificationIntegrity').lockPackage(fence,f.ids.client,f.ids.package);let reversed=false,approved=false;
  reversal=authority.reverseAllocation(f.ids.client,a.va,allocation.id,{reason:'Authority withdrawn before approval'},integrityAuth(f)).finally(()=>{reversed=true;});
  await new Promise(resolve=>setTimeout(resolve,20));
  approval=repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1368,lines:[{assessmentId:a.assessment,newCommercialAuthority:0,basis:'Formal authority',supportUsages:[]}]}),f.auth).finally(()=>{approved=true;});
  await new Promise(resolve=>setTimeout(resolve,40));assert.equal(reversed,false);assert.equal(approved,false);await fence.query('COMMIT');
  assert.equal((await reversal).ok,true);const result=await approval;assert.equal(result.ok,false);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');assert.equal((await counts(f.ids.certificate)).decisions,0);
 }finally{await fence.query('ROLLBACK');fence.release();await Promise.allSettled([reversal,approval].filter(Boolean));}
});

function body(fixture, overrides={}) { return { packageId:fixture.ids.package,certificateId:fixture.ids.certificate,certificateVersion:2,cashAmount:1140,reason:'Payment authorisation',idempotencyKey:`combined-${randomUUID()}`,lines:[],warningAcknowledgements:[],...(fixture.noticePreparationDisclosureHash?{noticePreparationDisclosureHash:fixture.noticePreparationDisclosureHash}:{}),...overrides }; }

async function counts(certificateId) {
  const certificate=(await pool.query(`SELECT status,version,gross_value,net_value,approved_by FROM package_payment_certificates WHERE id=$1`,[certificateId])).rows[0];
  const decisions=Number((await pool.query(`SELECT count(*) n FROM payment_authority_decisions WHERE certificate_id=$1`,[certificateId])).rows[0].n);
  const approvedAudits=Number((await pool.query(`SELECT count(*) n FROM package_payment_certificate_audit WHERE certificate_id=$1 AND action='approved'`,[certificateId])).rows[0].n);
  return {certificate,decisions,approvedAudits};
}

test.before(async()=>{if(isDbConfigured()){await prepareIntegrationTestDatabase(pool);if(!(await pool.query("SELECT to_regclass('payment_notice_instructions') name")).rows[0].name)await pool.query(require('fs').readFileSync(require('path').join(__dirname,'../migrations/072_payment_notice_preparation.sql'),'utf8'));}});
test.after(async()=>{
  if(!isDbConfigured())return;
  for(const fixture of clients.reverse()){
    if((await pool.query("SELECT to_regclass('payment_notice_dispatch_jobs') name")).rows[0].name){
      // Test-only cleanup on the guarded disposable database. Production evidence is immutable.
      await pool.query('ALTER TABLE package_payment_notice_snapshots DISABLE TRIGGER USER');
      await pool.query('DELETE FROM package_payment_notice_snapshots WHERE client_id=$1 AND notice_id IN (SELECT id FROM package_payment_notices WHERE client_id=$1 AND automation_dispatch_id IS NOT NULL)',[fixture.client]);
      await pool.query('ALTER TABLE package_payment_notice_snapshots ENABLE TRIGGER USER');
      await pool.query('DELETE FROM package_payment_notice_audit WHERE client_id=$1 AND notice_id IN (SELECT id FROM package_payment_notices WHERE client_id=$1 AND automation_dispatch_id IS NOT NULL)',[fixture.client]);
      await pool.query('DELETE FROM package_payment_notices WHERE client_id=$1 AND automation_dispatch_id IS NOT NULL',[fixture.client]);
      for(const table of ['payment_notice_dispatch_events','payment_notice_dispatch_jobs','contractual_notice_recipients','company_notice_policies']){
        await pool.query('ALTER TABLE '+table+' DISABLE TRIGGER USER');
        await pool.query('DELETE FROM '+table+' WHERE client_id=$1',[fixture.client]);
        await pool.query('ALTER TABLE '+table+' ENABLE TRIGGER USER');
      }
    }
    await pool.query('DELETE FROM payment_notice_preparation_jobs WHERE client_id=$1',[fixture.client]);
    await pool.query('DELETE FROM commercial_document_audit WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE commercial_documents DISABLE TRIGGER USER');
    await pool.query('DELETE FROM commercial_documents WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE commercial_documents ENABLE TRIGGER USER');
    await pool.query('ALTER TABLE payment_notice_instructions DISABLE TRIGGER USER');
    await pool.query('DELETE FROM payment_notice_instructions WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE payment_notice_instructions ENABLE TRIGGER USER');
    for(const table of ['payment_authority_audit','payment_authority_support_usages','package_variation_account_authority_allocations','payment_authority_decision_lines','payment_authority_decisions']) await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    await pool.query(`DELETE FROM payment_authority_audit WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM payment_authority_support_usages WHERE client_id=$1`,[fixture.client]);
    for(const table of ['package_variation_account_authority_audit','package_variation_account_authority_substitutions']){await pool.query('ALTER TABLE '+table+' DISABLE TRIGGER USER');await pool.query('DELETE FROM '+table+' WHERE client_id=$1',[fixture.client]);await pool.query('ALTER TABLE '+table+' ENABLE TRIGGER USER');}
    await pool.query(`DELETE FROM package_variation_account_authority_allocations WHERE client_id=$1`,[fixture.client]);
    for(const table of ['variation_order_audit','variation_order_line_commercial_event_allocations','variation_order_commercial_events','variation_order_lines','variation_orders']){await pool.query('ALTER TABLE '+table+' DISABLE TRIGGER USER');await pool.query('DELETE FROM '+table+' WHERE client_id=$1',[fixture.client]);await pool.query('ALTER TABLE '+table+' ENABLE TRIGGER USER');}
    await pool.query(`DELETE FROM payment_authority_decision_lines WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM payment_authority_decisions WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM payment_authority_runs WHERE client_id=$1`,[fixture.client]);
    for(const table of ['payment_authority_audit','payment_authority_support_usages','package_variation_account_authority_allocations','payment_authority_decision_lines','payment_authority_decisions']) await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
    await pool.query('ALTER TABLE package_payment_notice_snapshots DISABLE TRIGGER USER');
    await pool.query('DELETE FROM package_payment_notice_snapshots WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE package_payment_notice_snapshots ENABLE TRIGGER USER');
    await pool.query('DELETE FROM package_payment_notice_audit WHERE client_id=$1',[fixture.client]);
    await pool.query("DELETE FROM package_payment_notices WHERE client_id=$1 AND notice_type='pay_less_notice'",[fixture.client]);
    await pool.query('DELETE FROM package_payment_notices WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE package_intended_payment_decisions DISABLE TRIGGER USER');
    await pool.query('DELETE FROM package_intended_payment_decisions WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE package_intended_payment_decisions ENABLE TRIGGER USER');
    await pool.query(`ALTER TABLE package_payment_certificate_deadline_snapshots DISABLE TRIGGER USER`);
    await pool.query(`DELETE FROM package_payment_certificate_deadline_snapshots WHERE client_id=$1`,[fixture.client]);
    await pool.query(`ALTER TABLE package_payment_certificate_deadline_snapshots ENABLE TRIGGER USER`);
    await pool.query(`DELETE FROM package_payment_certificate_audit WHERE client_id=$1`,[fixture.client]);
    for(const table of ['package_variation_account_forecast_history','package_variation_account_contractor_positions','package_variation_account_lifecycle_audit','package_variation_account_change_identity_audit']){await pool.query('ALTER TABLE '+table+' DISABLE TRIGGER USER');await pool.query('DELETE FROM '+table+' WHERE client_id=$1',[fixture.client]);await pool.query('ALTER TABLE '+table+' ENABLE TRIGGER USER');}
    for(const table of ['package_variation_account_certificate_assessment_audit','package_variation_account_certificate_assessments','subcontract_payment_application_variation_audit','subcontract_payment_application_variation_lines','package_variation_account_items']) await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    for(const table of ['package_variation_account_certificate_assessment_audit','package_variation_account_certificate_assessments','subcontract_payment_application_variation_audit','subcontract_payment_application_variation_lines','package_variation_account_items']) await pool.query(`DELETE FROM ${table} WHERE client_id=$1`,[fixture.client]);
    for(const table of ['package_variation_account_certificate_assessment_audit','package_variation_account_certificate_assessments','subcontract_payment_application_variation_audit','subcontract_payment_application_variation_lines','package_variation_account_items']) await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
    await pool.query('DELETE FROM subcontract_payment_application_audit WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE subcontract_payment_applications DISABLE TRIGGER USER');
    await pool.query('DELETE FROM subcontract_payment_applications WHERE client_id=$1',[fixture.client]);
    await pool.query('ALTER TABLE subcontract_payment_applications ENABLE TRIGGER USER');
    await pool.query(`DELETE FROM package_payment_certificates WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM package_order_matrices WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM package_purchase_orders WHERE client_id=$1`,[fixture.client]);
    await pool.query('DELETE FROM commercial_event_audit WHERE client_id=$1',[fixture.client]);
    await pool.query('DELETE FROM commercial_events WHERE client_id=$1',[fixture.client]);
    await pool.query(`DELETE FROM packages WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM purchase_orders WHERE client_id=$1`,[fixture.client]);
    await pool.query(`DELETE FROM client_user_memberships WHERE id=$1`,[fixture.membership]);
    await pool.query(`DELETE FROM buildlite_users WHERE id=$1`,[fixture.user]);
    await pool.query(`DELETE FROM developments WHERE client_id=$1`,[fixture.client]);
    await pool.query('DELETE FROM subcontract_terms_audit WHERE client_id=$1',[fixture.client]);
    await pool.query('DELETE FROM subcontract_terms_versions WHERE client_id=$1',[fixture.client]);
    await pool.query('DELETE FROM subcontract_terms_families WHERE client_id=$1',[fixture.client]);
    await pool.query(`DELETE FROM clients WHERE id=$1`,[fixture.client]);
  }
});

test('combined approval atomically locks ordered work and creates canonical Payment Authority once',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('NORMAL');const input=body(fixture);
  const awaiting=await repository.listQueue(fixture.ids.client,fixture.auth);assert.equal(awaiting.length,1);assert.equal(awaiting[0].workflowState,'awaiting_approval');assert.equal(awaiting[0].packageId,fixture.ids.package);assert.equal(awaiting[0].orderedWorks,1000);assert.equal(awaiting[0].variations,0);assert.equal(awaiting[0].unapprovedAtLock,0);assert.equal(awaiting[0].intendedPayment,1140);assert.deepEqual({due:awaiting[0].dueDate,notice:awaiting[0].paymentNoticeDeadline,payLess:awaiting[0].payLessDeadline,final:awaiting[0].finalPaymentDate},{due:'2026-10-05',notice:'2026-10-10',payLess:'2026-10-14',final:'2026-10-19'});assert.equal(awaiting[0].gross,1000);assert.equal(awaiting[0].retention,50);assert.equal(awaiting[0].vat,190);assert.equal(awaiting[0].net,1140);assert.equal(awaiting[0].appliedPriorAuthority,0);
  const result=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);
  assert.equal(result.ok,true,result.message);assert.equal(result.certificateStatus,'locked');assert.equal(result.certificateVersion,3);assert.deepEqual(result.warnings,[]);
  const state=await counts(fixture.ids.certificate);assert.equal(state.certificate.status,'locked');assert.equal(Number(state.certificate.version),3);assert.equal(Number(state.certificate.gross_value),1000);assert.equal(Number(state.certificate.net_value),1140);assert.equal(state.certificate.approved_by,'Authenticated Approver');assert.equal(state.decisions,1);assert.equal(state.approvedAudits,1);
  const decision=(await pool.query(`SELECT * FROM payment_authority_decisions WHERE id=$1`,[result.decisionId])).rows[0];assert.equal(Number(decision.signed_cash_amount),1140);assert.equal(decision.approved_by_user_id,fixture.ids.user);assert.equal(decision.source_snapshot_hash_scheme,'canonical_json_sha256_v1');assert.equal(repository.verifyDecisionSnapshot(decision).valid,true);
  const history=await repository.listQueue(fixture.ids.client,fixture.auth);assert.equal(history.length,1);assert.equal(history[0].workflowState,'authorised');
  const retry=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(retry.idempotent,true);assert.equal(retry.decisionId,result.decisionId);assert.deepEqual(await counts(fixture.ids.certificate),state);
});

test('failure after certificate lock rolls back every combined fact and permits a clean retry',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('ROLLBACK');const input=body(fixture);
  await assert.rejects(()=>repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth,{afterLock:()=>{throw new Error('forced post-lock failure');}}),/forced post-lock failure/);
  let state=await counts(fixture.ids.certificate);assert.equal(state.certificate.status,'submitted');assert.equal(Number(state.certificate.version),2);assert.equal(state.certificate.gross_value,null);assert.equal(state.decisions,0);assert.equal(state.approvedAudits,0);
  assert.equal(Number((await pool.query(`SELECT count(*) n FROM package_payment_certificate_deadline_snapshots WHERE certificate_id=$1 AND stage='locked'`,[fixture.ids.certificate])).rows[0].n),0);
  const retry=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(retry.ok,true,retry.message);state=await counts(fixture.ids.certificate);assert.equal(state.certificate.status,'locked');assert.equal(state.decisions,1);
});

test('combined approval binds new authority to the final Locked VA assessment facts',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('VA');const va=await addVaAssessment(fixture);
  const input=body(fixture,{cashAmount:1368,lines:[{assessmentId:va.assessment,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Work verified; formal instruction outstanding.',newCommercialAuthority:201,basis:'Payment Authority for locked QS assessment',supportUsages:[]}]});
  const excessive=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(excessive.ok,false);assert.match(excessive.message,/exceeds the locked unapproved assessment/);assert.equal((await counts(fixture.ids.certificate)).certificate.status,'submitted');
  assert.equal((await pool.query('SELECT status FROM package_variation_account_certificate_assessments WHERE id=$1',[va.assessment])).rows[0].status,'draft');
  input.lines[0].newCommercialAuthority=200;
  const result=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(result.ok,true,result.message);
  const assessment=(await pool.query('SELECT * FROM package_variation_account_certificate_assessments WHERE id=$1',[va.assessment])).rows[0];assert.equal(assessment.status,'locked');assert.equal(Number(assessment.source_authority_snapshot.unapprovedAmount),200);
  const line=(await pool.query('SELECT * FROM payment_authority_decision_lines WHERE decision_id=$1',[result.decisionId])).rows[0];assert.equal(line.assessment_id,va.assessment);assert.equal(Number(line.signed_assessment),200);assert.equal(Number(line.signed_unapproved_at_lock),200);assert.equal(Number(line.signed_new_commercial_authority),200);
  assert.equal(line.basis,'Work verified; formal instruction outstanding.');
  const decision=(await pool.query('SELECT source_snapshot FROM payment_authority_decisions WHERE id=$1',[result.decisionId])).rows[0];assert.equal(decision.source_snapshot.lines[0].exceptionalAuthorityDecision,'approve');assert.equal(decision.source_snapshot.lines[0].exceptionalAuthorityReason,'Work verified; formal instruction outstanding.');
  const allocation=(await pool.query('SELECT * FROM package_variation_account_authority_allocations WHERE payment_authority_decision_line_id=$1',[line.id])).rows[0];assert.equal(allocation.variation_account_item_id,va.va);assert.equal(Number(allocation.signed_allocated_amount),200);
  const history=(await repository.listQueue(fixture.ids.client,fixture.auth))[0];assert.equal(history.workflowState,'authorised');assert.equal(history.paymentAuthority.decisionId,result.decisionId);assert.equal(history.paymentAuthority.authorisedCash,1368);assert.equal(history.paymentAuthority.approvedBy.displayName,'Authenticated Approver');const historicalLine=history.lines.find(item=>item.assessmentId===va.assessment);assert.equal(historicalLine.unapprovedAtLock,200);assert.deepEqual(historicalLine.exceptionalAuthorityDecisions.map(item=>({granted:item.authorityGranted,active:item.activeAuthority,status:item.status,reason:item.reason,source:item.sourceType})),[{granted:200,active:200,status:'active',reason:'Work verified; formal instruction outstanding.',source:'payment_authority'}]);
});

test('unsupported assessment requires an explicit decision and human reason, while partial authority remains exact',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('EXPLICIT-VA');const va=await addVaAssessment(fixture,300);
  const withoutDecision=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{cashAmount:1482,lines:[{assessmentId:va.assessment,newCommercialAuthority:300,basis:'System default',supportUsages:[]}]}),fixture.auth);
  assert.equal(withoutDecision.ok,false);assert.match(withoutDecision.message,/explicit exceptional-authority decision/i);
  const blankReason=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{cashAmount:1482,lines:[{assessmentId:va.assessment,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'   ',newCommercialAuthority:300,basis:'System default',supportUsages:[]}]}),fixture.auth);
  assert.equal(blankReason.ok,false);assert.match(blankReason.message,/human commercial reason/i);
  const result=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{cashAmount:1482,lines:[{assessmentId:va.assessment,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified portion only.',newCommercialAuthority:200,basis:'System default',supportUsages:[]}]}),fixture.auth);
  assert.equal(result.ok,true,result.message);
  const line=(await pool.query('SELECT signed_new_commercial_authority,basis FROM payment_authority_decision_lines WHERE decision_id=$1',[result.decisionId])).rows[0];assert.equal(Number(line.signed_new_commercial_authority),200);assert.equal(line.basis,'Verified portion only.');
  const allocation=(await pool.query('SELECT signed_allocated_amount FROM package_variation_account_authority_allocations WHERE payment_authority_decision_line_id IN (SELECT id FROM payment_authority_decision_lines WHERE decision_id=$1)',[result.decisionId])).rows[0];assert.equal(Number(allocation.signed_allocated_amount),200);
  const history=(await repository.listQueue(fixture.ids.client,fixture.auth))[0];const evidence=history.lines.find(item=>item.assessmentId===va.assessment).exceptionalAuthorityDecisions[0];assert.equal(evidence.unsupportedAtSubmission,300);assert.equal(evidence.authorityGranted,200);assert.equal(evidence.activeAuthority,200);
});

test('each unsupported VA requires its own explicit decision and persists its own reason',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('MULTI-VA');const one=await addVaAssessment(fixture,100,'VA-A');const two=await addVaAssessment(fixture,150,'VA-B');
  const first={assessmentId:one.assessment,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Reason A',newCommercialAuthority:100,basis:'System provenance',supportUsages:[]};
  const denied=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{cashAmount:1425,lines:[first,{assessmentId:two.assessment,newCommercialAuthority:150,basis:'System provenance',supportUsages:[]}]}),fixture.auth);
  assert.equal(denied.ok,false);assert.match(denied.message,/explicit exceptional-authority decision/i);
  const second={assessmentId:two.assessment,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Reason B',newCommercialAuthority:125,basis:'System provenance',supportUsages:[]};
  const result=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{cashAmount:1425,lines:[first,second]}),fixture.auth);assert.equal(result.ok,true,result.message);
  const lines=(await pool.query('SELECT signed_new_commercial_authority,basis FROM payment_authority_decision_lines WHERE decision_id=$1 ORDER BY signed_new_commercial_authority',[result.decisionId])).rows;
  assert.deepEqual(lines.map(row=>[Number(row.signed_new_commercial_authority),row.basis]),[[100,'Reason A'],[125,'Reason B']]);
  const history=(await repository.listQueue(fixture.ids.client,fixture.auth))[0];assert.deepEqual(history.lines.map(line=>line.exceptionalAuthorityDecisions.map(decision=>decision.reason)).filter(reasons=>reasons.length).sort(),[['Reason A'],['Reason B']]);
});

test('combined approval requires both existing permissions and ignores browser actor fields',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('RBAC');const input=body(fixture,{actor:'Forged Browser Actor'});
  await assert.rejects(()=>repository.approveSubmittedCertificate(fixture.ids.client,input,{...fixture.auth,permissions:[PERMISSIONS.CERTIFICATE_LOCK]}),error=>error.status===403);
  await assert.rejects(()=>repository.approveSubmittedCertificate(fixture.ids.client,input,{...fixture.auth,permissions:[PERMISSIONS.PAYMENT_AUTHORITY_APPROVE]}),error=>error.status===403);
  const result=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(result.ok,true,result.message);
  const decision=(await pool.query(`SELECT approved_by_display_name FROM payment_authority_decisions WHERE id=$1`,[result.decisionId])).rows[0];assert.equal(decision.approved_by_display_name,'Authenticated Approver');assert.notEqual(decision.approved_by_display_name,input.actor);
});

test('combined approval keeps stale versions and tenant boundaries as non-overridable blockers',async t=>{
  if(!isDbConfigured())return t.skip();
  const staleFixture=await seed('STALE');
  const stale=await repository.approveSubmittedCertificate(staleFixture.ids.client,body(staleFixture,{certificateVersion:1,warningAcknowledgements:[{code:'payment_rules_unavailable',acknowledged:true}],warningComment:'Must not override a stale version.'}),staleFixture.auth);
  assert.equal(stale.ok,false);assert.equal(stale.status,409);assert.match(stale.message,/version/i);assert.equal((await counts(staleFixture.ids.certificate)).certificate.status,'submitted');
  const tenantFixture=await seed('TENANT');
  const crossTenant=await repository.approveSubmittedCertificate(randomUUID(),body(tenantFixture,{warningAcknowledgements:[{code:'payment_rules_unavailable',acknowledged:true}],warningComment:'Must not override tenant isolation.'}),tenantFixture.auth);
  assert.equal(crossTenant.ok,false);assert.equal(crossTenant.status,404);assert.equal((await counts(tenantFixture.ids.certificate)).certificate.status,'submitted');
});

test('process warnings are informational and remain immutable canonical evidence',async t=>{
  if(!isDbConfigured())return t.skip();const fixtured=await seed('WARNINGS',{warnings:true});const first=body(fixtured);
  const warningCodes=['payment_rules_unavailable','payment_notice_incomplete','final_payment_date_missing'];
  const result=await repository.approveSubmittedCertificate(fixtured.ids.client,first,fixtured.auth);
  assert.equal(result.ok,true,result.message);assert.deepEqual(result.warnings.map(item=>item.code),warningCodes);const decision=(await pool.query(`SELECT * FROM payment_authority_decisions WHERE id=$1`,[result.decisionId])).rows[0];assert.equal(decision.source_snapshot.approvalWarnings.length,3);assert.equal(decision.source_snapshot.approvalWarnings[0].classification,'process_warning');assert.equal(decision.source_snapshot.approvalWarnings[0].acknowledgementRequired,false);assert.equal(decision.source_snapshot.approvalWarnings[0].acknowledged,undefined);assert.equal(decision.source_snapshot.approvalWarnings[0].approver,undefined);assert.equal(repository.verifyDecisionSnapshot(decision).valid,true);assert.equal(Number((await pool.query(`SELECT count(*) n FROM package_payment_notices WHERE certificate_id=$1`,[fixtured.ids.certificate])).rows[0].n),0);
});

test('exceptional cash authority still requires explicit acknowledgement and reason',async t=>{
  if(!isDbConfigured())return t.skip();const fixture=await seed('CASH-EXCEPTION');const input=body(fixture,{cashAmount:1000});
  const denied=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(denied.ok,false);assert.match(denied.message,/commercial authority exception/i);assert.equal((await counts(fixture.ids.certificate)).certificate.status,'submitted');
  const result=await repository.approveSubmittedCertificate(fixture.ids.client,{...input,warningAcknowledgements:[{code:'cash_differs_from_payment_position',acknowledged:true}],warningComment:'Exceptional cash position approved.'},fixture.auth);
  assert.equal(result.ok,true,result.message);const decision=(await pool.query('SELECT * FROM payment_authority_decisions WHERE id=$1',[result.decisionId])).rows[0];const evidence=decision.source_snapshot.approvalWarnings.find(item=>item.code==='cash_differs_from_payment_position');assert.equal(evidence.classification,'commercial_exception');assert.equal(evidence.acknowledged,true);assert.equal(evidence.acknowledgementComment,'Exceptional cash position approved.');assert.equal(evidence.approver.userId,fixture.ids.user);assert.equal(repository.verifyDecisionSnapshot(decision).valid,true);
});


test('Slice 1 queue exposes frozen deadlines without creating notice or financial facts',async t=>{
 if(!isDbConfigured())return t.skip();const fixture=await seed('NOTICE-DISCLOSURE');
 const financialBefore=await counts(fixture.ids.certificate);
 const noticeCount=async()=>Number((await pool.query('SELECT count(*) n FROM package_payment_notices WHERE client_id=$1',[fixture.ids.client])).rows[0].n);
 const before=await noticeCount();const rows=await repository.listQueue(fixture.ids.client,fixture.auth);
 assert.equal(rows.length,1);const row=rows[0];assert.equal(row.eligible,true);
 assert.equal(row.noticeEvaluation.terms.rulesSchemaVersion,2);assert.equal(row.noticeEvaluation.mode,'certificate_as_payment_notice');
 assert.equal(row.noticeEvaluation.deadline.date,'2026-10-10');assert.equal(row.noticeEvaluation.clockSource,'server');assert.equal(row.noticeEvaluation.timezone,'Europe/London');
 assert.equal(row.noticeEvaluation.notifiedSum,row.net);assert.equal(row.noticeEvaluation.automationActive,false);assert.equal(row.noticeEvaluation.serviceState,'unverified');
 assert.equal(await noticeCount(),before);assert.deepEqual(await counts(fixture.ids.certificate),financialBefore);
});

const preparation=require('../services/paymentNoticePreparation');
async function enabledFixture(label,work){
 const fixture=await seed(label);const prior=process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;
 try{
  process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED='true';
  fixture.auth.permissions.push(PERMISSIONS.PAYMENT_NOTICE_PREPARE,PERMISSIONS.DOCUMENT_GENERATE);
  const family=randomUUID(),version=randomUUID(),rules=structuredClone(completeTerms.paymentRules);
  if(['LOCKED','ISSUED'].includes(label))Object.assign(rules.notice,{paymentNoticeMode:'separate_payment_notice',paymentNoticeDocumentIdentity:'payment_notice',certificateDocumentConstitutesNotice:false});
  await pool.query("INSERT INTO subcontract_terms_families(id,client_id,name) VALUES($1,$2,$3)",[family,fixture.ids.client,'Preparation '+label]);
  await pool.query("INSERT INTO subcontract_terms_versions(id,client_id,family_id,revision_number,version_label,status,rules_schema_version,payment_rules) VALUES($1,$2,$3,2,'Rev 2','published',2,$4)",[version,fixture.ids.client,family,JSON.stringify(rules)]);
  const terms={...structuredClone(completeTerms),termsVersionId:version,paymentRules:rules,familyName:'Frozen terms',versionLabel:'Rev 2'};
  await pool.query("UPDATE package_payment_certificates SET payload=jsonb_set(payload,'{submissionGoverningTermsSnapshot}',$2::jsonb) WHERE id=$1",[fixture.ids.certificate,JSON.stringify(terms)]);
  await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots DISABLE TRIGGER USER');
  try{await pool.query("UPDATE package_payment_certificate_deadline_snapshots SET governing_terms_snapshot=$2,payment_notice_deadline='2099-11-30' WHERE certificate_id=$1",[fixture.ids.certificate,JSON.stringify(terms)]);}finally{await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots ENABLE TRIGGER USER');}
  const queue=await repository.listQueue(fixture.ids.client,fixture.auth);fixture.noticePreparationDisclosureHash=queue[0].noticePreparationOffer.disclosureHash;assert.equal(queue[0].noticePreparationOffer.outcome,'prepare');
  await work(fixture);
 }finally{if(prior===undefined)delete process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;else process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED=prior;}
}
const fakePdf=async()=>Buffer.from('%PDF-1.4 /Type /Page test');

const dispatch=require('../services/paymentNoticeDispatch');
async function dispatchFixture(label,work,{mode='automatic',segregation=false}={}){
 const flags=['BUILDLITE_NOTICE_DISPATCH_ENABLED','BUILDLITE_NOTICE_DISPATCH_SUSPENDED','BUILDLITE_NOTICE_VERIFIED_SENDERS'];
 const previous=flags.map(k=>process.env[k]);
 try{
  if(!(await pool.query("SELECT to_regclass('payment_notice_dispatch_jobs') name")).rows[0].name){
   await pool.query('BEGIN');try{await pool.query(require('fs').readFileSync(require('path').join(__dirname,'../migrations/073_payment_notice_dispatch.sql'),'utf8'));await pool.query('COMMIT');}catch(e){await pool.query('ROLLBACK');throw e;}
  }
  process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED='true';process.env.BUILDLITE_NOTICE_DISPATCH_SUSPENDED='false';
  await enabledFixture(label,async fixture=>{
   fixture.auth={...fixture.auth,clientId:fixture.ids.client,permissions:[...fixture.auth.permissions,PERMISSIONS.PAYMENT_NOTICE_ISSUE,PERMISSIONS.DOCUMENT_ISSUE,PERMISSIONS.COMPANY_SETTINGS_MANAGE,PERMISSIONS.COMMERCIAL_READ]};
   process.env.BUILDLITE_NOTICE_VERIFIED_SENDERS=JSON.stringify({[fixture.ids.client]:['notice@company.test']});
   await dispatch.configure(fixture.ids.client,{active:true,mode,segregation,fromEmail:'notice@company.test',displayName:'Company',replyTo:'qs@company.test',replyToMonitored:true,warningDays:3,escalationEmail:'director@company.test',suspended:false},fixture.auth);
   await dispatch.recipient(fixture.ids.client,fixture.ids.package,{email:'contract@subcontract.test',verificationBasis:'Signed subcontract notice clause and email consent checked',enabled:true},fixture.auth);
   const queue=await repository.listQueue(fixture.ids.client,fixture.auth);fixture.noticePreparationDisclosureHash=queue[0].noticePreparationOffer.disclosureHash;
   await work(fixture);
  });
 }finally{flags.forEach((k,index)=>{if(previous[index]===undefined)delete process.env[k];else process.env[k]=previous[index];});}
}
const dispatchRow=async f=>(await pool.query('SELECT * FROM payment_notice_dispatch_jobs WHERE client_id=$1',[f.ids.client])).rows[0];

async function approveAndPrepareDispatch(f){
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);
 await preparation.processOne({clientId:f.ids.client,render:fakePdf});return approved;
}

test('notice documents freeze the contracting payer and PO reference through preparation and final issue',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DOCUMENT-IDENTITY',async f=>{
  await pool.query('UPDATE clients SET name=$2 WHERE id=$1',[f.ids.client,'Valhalla Homes Ltd']);
  await approveAndPrepareDispatch(f);
  const instruction=(await pool.query('SELECT * FROM payment_notice_instructions WHERE client_id=$1',[f.ids.client])).rows[0];
  const prepared=(await pool.query('SELECT * FROM commercial_documents WHERE client_id=$1',[f.ids.client])).rows[0];
  const reference=instruction.authority.commercialReference;
  assert.equal(reference,`PN-${prepared.render_payload.presentation.package.poReference}-01`);
  assert.equal(prepared.document_reference,reference);
  assert.equal(prepared.render_payload.presentation.payer.name,'Valhalla Homes Ltd');
  assert.equal(prepared.render_payload.notice.basisOfCalculation,instruction.basis);
  assert.match(instruction.basis,/£1,000.00/);assert.doesNotMatch(instruction.basis,/GBP/);
  await pool.query('UPDATE clients SET name=$2 WHERE id=$1',[f.ids.client,'Changed company display']);
  await dispatch.processOne({clientId:f.ids.client,render:fakePdf});
  const job=await dispatchRow(f);assert.equal(job.status,'ready',job.reason);
  const final=(await pool.query('SELECT * FROM commercial_documents WHERE id=$1',[job.document_id])).rows[0];
  assert.equal(final.document_reference,reference);
  assert.equal(final.render_payload.presentation.payer.name,'Valhalla Homes Ltd');
  assert.equal(final.render_payload.notice.notifiedSum,1140);
  assert.equal(final.render_payload.notice.basisOfCalculation,instruction.basis);
  assert.deepEqual((await pool.query('SELECT binary_data FROM commercial_documents WHERE id=$1',[prepared.id])).rows[0].binary_data,prepared.binary_data);
 });
});

test('legacy immutable instructions keep their original UUID reference, payer and authorised basis',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('LEGACY-DOCUMENT',async f=>{
  await approveAndPrepareDispatch(f);
  const legacy=structuredClone((await pool.query('SELECT * FROM payment_notice_instructions WHERE client_id=$1',[f.ids.client])).rows[0]);
  delete legacy.authority.commercialReference;
  legacy.authority.presentation.payer.name='Original frozen payer';
  legacy.basis='Original authorised GBP 1140.00 basis';
  const hash=require('../services/canonicalJsonIntegrity').hashCanonicalJson;
  legacy.authority_sha256=hash({clientId:legacy.client_id,decisionId:legacy.decision_id,certificateId:legacy.certificate_id,packageId:legacy.package_id,deadlineSnapshotId:legacy.deadline_snapshot_id,outcome:legacy.outcome,notifiedSum:Number(legacy.notified_sum),basis:legacy.basis,ownerMembershipId:legacy.owner_membership_id,authority:legacy.authority});
  const db={query(sql,args){return sql==='SELECT * FROM payment_notice_instructions WHERE client_id=$1 AND id=$2'?Promise.resolve({rows:[legacy]}):pool.query(sql,args);}};
  const built=await preparation.buildInstructionPayload(db,{client_id:f.ids.client,instruction_id:legacy.id});
  assert.equal(built.reference,`PN-${legacy.id}`);
  assert.equal(built.payload.presentation.payer.name,'Original frozen payer');
  assert.equal(built.payload.notice.basisOfCalculation,legacy.basis);
 });
});

test('commercial references reserve revisions across manual and automated evidence without renumbering history',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DOCUMENT-REFERENCE',async f=>{
  await approveAndPrepareDispatch(f);
  const instruction=(await pool.query('SELECT * FROM payment_notice_instructions WHERE client_id=$1',[f.ids.client])).rows[0];
  const db=await pool.connect();try{await db.query('BEGIN');
   const allocate=require('../services/paymentNoticeReference').allocateNoticeReference;
   const po=instruction.authority.presentation.package.poReference;
   assert.equal(await allocate(db,f.ids.client,f.ids.package,1,'payment_notice',po),`${instruction.authority.commercialReference}-R02`);
   assert.equal(await allocate(db,f.ids.client,f.ids.package,1,'pay_less_notice',po),`PLN-${po}-01`);
   assert.equal(await allocate(db,f.ids.client,f.ids.package,1,'payment_notice','S0017'),'PN-S0017-01');
   await db.query('ROLLBACK');
  }finally{db.release();}
 });
});
async function withRecoveryPrincipal(f,work){
 const user=(await pool.query("INSERT INTO buildlite_users(auth_provider,provider_user_id,email_snapshot,display_name,status) VALUES('clerk',$1,'recovery@test.invalid','Authorised Recovery User','active') RETURNING *",['recovery-'+randomUUID()])).rows[0];
 const role=(await pool.query("SELECT id FROM roles WHERE key='commercial_manager'")).rows[0];
 const member=(await pool.query('INSERT INTO client_user_memberships(client_id,user_id,role_id,is_active) VALUES($1,$2,$3,true) RETURNING id',[f.ids.client,user.id,role.id])).rows[0];
 try{await work(await require('../auth/authorization').resolveBuildLitePrincipal({providerUserId:user.provider_user_id},f.ids.client,pool));}
 finally{await pool.query('DELETE FROM client_user_memberships WHERE id=$1',[member.id]);await pool.query('DELETE FROM buildlite_users WHERE id=$1',[user.id]);}
}
test('B1 closeout: revoked original approver membership or permissions permits separately authorised manual recovery',async t=>{
 if(!isDbConfigured())return t.skip();for(const revoke of ['membership','permission'])await dispatchFixture('B1-CLOSE-'+revoke,async f=>{
  await approveAndPrepareDispatch(f);
  if(revoke==='membership')await pool.query('UPDATE client_user_memberships SET is_active=false WHERE id=$1',[f.ids.membership]);
  else await pool.query("UPDATE client_user_memberships SET role_id=(SELECT id FROM roles WHERE key='qs') WHERE id=$1",[f.ids.membership]);
  await dispatch.processOne({clientId:f.ids.client,render:()=>assert.fail('Revoked authority must fail before rendering')});
  const j=await dispatchRow(f);assert.equal(j.status,'issue_failed',j.reason);for(const key of ['notice_id','document_id','envelope','window_started_at','first_submission_at'])assert.equal(j[key],null);
  await withRecoveryPrincipal(f,async auth=>{
   const repo=require('../services/paymentNoticeRepository');
   await assert.rejects(repo.createPaymentNotice(f.ids.client,f.ids.package,f.ids.certificate,{}, {auth:{...auth,permissions:[]}}),/Permission required/);
   const manual=await repo.createPaymentNotice(f.ids.client,f.ids.package,f.ids.certificate,{reference:'REC-'+randomUUID(),actor:auth.displayName},{auth});assert.equal(manual.ok,true,manual.message);assert.equal(manual.notice.status,'draft');
  });
  assert.equal((await dispatchRow(f)).status,'manual_recovered');assert.equal(await dispatch.processOne({clientId:f.ids.client,render:fakePdf}),false);
  assert.equal((await counts(f.ids.certificate)).decisions,1);
 });
});
test('B1 closeout: a deadline passed before issue permits a manual draft without bypassing notice safeguards',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('B1-CLOSE-DEADLINE',async f=>{
  await approveAndPrepareDispatch(f);const OriginalDate=Date;
  try{global.Date=class extends OriginalDate {constructor(...args){super(...(args.length?args:['2100-01-01T12:00:00Z']));}static now(){return OriginalDate.parse('2100-01-01T12:00:00Z');}};
   await dispatch.processOne({clientId:f.ids.client,render:()=>assert.fail('Expired deadline must fail before rendering')});
   const j=await dispatchRow(f);assert.equal(j.status,'issue_failed');assert.match(j.reason,/deadline has passed/i);assert.equal(j.envelope,null);
   const manual=await manualNotice(f);assert.equal(manual.ok,true,manual.message);assert.equal(manual.notice.status,'draft');
   const prepared=await require('../services/paymentNoticeRepository').prepare(f.ids.client,manual.notice.id,{actor:f.auth.displayName},{auth:f.auth});assert.equal(prepared.ok,false);assert.match(prepared.message,/explicitly confirmed/i);
  }finally{global.Date=OriginalDate;}
  assert.equal((await dispatchRow(f)).status,'manual_recovered');assert.equal((await counts(f.ids.certificate)).decisions,1);
  const deadline=(await pool.query("SELECT payment_notice_deadline::text deadline FROM package_payment_certificate_deadline_snapshots WHERE client_id=$1 AND stage='locked'",[f.ids.client])).rows[0];assert.equal(deadline.deadline,'2099-11-30');
 });
});
test('closeout: pre-send failure on a later envelope revision preserves history and remains recoverable',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('REVISION-PRESEND',async f=>{
  await approveAndPrepareDispatch(f);await dispatch.processOne({clientId:f.ids.client,render:fakePdf});
  await dispatch.processOne({clientId:f.ids.client,transport:{async send(){throw require('../services/noticeEmailTransport').providerFailure(401,{name:'missing_api_key'});}}});
  let j=await dispatchRow(f);const first=j.first_submission_at;assert(first);assert.equal(j.submission_state,'rejected');
  assert.equal((await dispatch.release(f.ids.client,[j.id],f.auth,{[j.id]:{reason:'Provider credentials corrected'}})).results[0].ok,true);
  await dispatch.processOne({clientId:f.ids.client,transport:{assertConfigured(){throw Error('Provider configuration unavailable before send');},send(){assert.fail('Must not submit');}}});
  j=await dispatchRow(f);assert.equal(j.envelope_revision,2);assert.equal(j.status,'exception');assert.equal(j.window_started_at,null);assert.equal(j.uncertainty_seen,false);assert.deepEqual(j.first_submission_at,first);
  assert.equal((await dispatch.outbox(f.ids.client,f.auth)).items[0].releasable,true);
  assert.equal((await dispatch.release(f.ids.client,[j.id],f.auth)).results[0].ok,true);
  const transport=require('../services/noticeEmailTransport').isolatedTransport();await dispatch.processOne({clientId:f.ids.client,transport});j=await dispatchRow(f);assert.equal(j.status,'accepted',j.reason);assert.deepEqual(j.first_submission_at,first);assert.equal(transport.messages.size,1);
 });
});
test('closeout: actual Outbox ordering prioritises issue_failed and rejected over earlier normal work',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('OUTBOX-ORDER',async f=>{
  await approveAndPrepareDispatch(f);const original=pool.query;let order;
  try{pool.query=function(sql,...args){if(typeof sql==='string'&&sql.includes('FROM payment_notice_dispatch_jobs j JOIN payment_notice_instructions'))order=sql.slice(sql.indexOf('ORDER BY CASE'));return original.call(this,sql,...args);};await dispatch.outbox(f.ids.client,f.auth);}
  finally{pool.query=original;}
  assert(order);
  const result=await pool.query(`SELECT j.status FROM (VALUES ('ready','2026-01-01'),('issue_failed','2099-01-01'),('rejected','2099-02-01')) AS j(status,deadline)
    CROSS JOIN LATERAL (SELECT jsonb_build_object('deadline',j.deadline) AS authority) i
    CROSS JOIN LATERAL (SELECT NOW() AS created_at) dates ${order.replaceAll('j.created_at','dates.created_at')}`);
  assert.deepEqual(result.rows.map(r=>r.status),['issue_failed','rejected','ready']);
 });
});
test('review B1: failed final issue permits manual recovery without reversing Payment Authority and fences workers',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('B1-MANUAL',async f=>{
  const approved=await approveAndPrepareDispatch(f);
  await dispatch.processOne({clientId:f.ids.client,render:async()=>{throw Error('Transient Chromium launch failure');}});
  const failed=await dispatchRow(f);assert.equal(failed.status,'issue_failed');assert.equal(failed.envelope,null);assert.equal(failed.notice_id,null);
  const manual=await manualNotice(f);assert.equal(manual.ok,true,manual.message);assert.equal((await dispatchRow(f)).status,'manual_recovered');
  assert.equal(await dispatch.processOne({clientId:f.ids.client,render:fakePdf}),false);
  const released=await dispatch.release(f.ids.client,[failed.id],f.auth);assert.equal(released.results[0].ok,false);
  assert.equal(Number((await pool.query("SELECT count(*) n FROM payment_authority_decisions WHERE client_id=$1 AND decision_kind='reversal'",[f.ids.client])).rows[0].n),0);
  assert.equal((await preparation.resultForDecision(pool,f.ids.client,approved.decisionId)).status,'completed');
  assert.equal(Number((await pool.query("SELECT count(*) n FROM payment_notice_dispatch_events WHERE job_id=$1 AND kind='manual_recovery'",[failed.id])).rows[0].n),1);
 });
 await dispatchFixture('B1-RACE',async f=>{
  await approveAndPrepareDispatch(f);await dispatch.processOne({clientId:f.ids.client,render:async()=>{throw Error('Renderer unavailable');}});const failed=await dispatchRow(f);
  const [manual,released]=await Promise.allSettled([manualNotice(f),dispatch.release(f.ids.client,[failed.id],f.auth)]);
  const manualWon=manual.status==='fulfilled'&&manual.value.ok;const releaseWon=released.status==='fulfilled'&&released.value.results[0].ok;
  assert.equal(Number(manualWon)+Number(releaseWon),1);
  if(releaseWon){await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'ready');}
  else assert.equal((await dispatchRow(f)).status,'manual_recovered');
 });
});
test('review B2: documented provider rejection is recoverable, timeout remains uncertain',async t=>{
 if(!isDbConfigured())return t.skip();for(const [status,name] of [[400,'validation_error'],[401,'missing_api_key'],[403,'restricted_api_key'],[422,'invalid_attachment'],[429,'rate_limit_exceeded']])await dispatchFixture('B2-'+status,async f=>{
  await approveAndPrepareDispatch(f);await dispatch.processOne({clientId:f.ids.client,render:fakePdf});
  const previous=process.env.BUILDLITE_NOTICE_RESEND_APPROVED;process.env.BUILDLITE_NOTICE_RESEND_APPROVED='true';
  try{const transport=require('../services/noticeEmailTransport').resendTransport({apiKey:'isolated',fetchImpl:async()=>({ok:false,status,headers:{get:()=> '60'},json:async()=>({name})})});await dispatch.processOne({clientId:f.ids.client,transport});}
  finally{if(previous===undefined)delete process.env.BUILDLITE_NOTICE_RESEND_APPROVED;else process.env.BUILDLITE_NOTICE_RESEND_APPROVED=previous;}
  let j=await dispatchRow(f);assert.equal(j.submission_state,'rejected');assert.equal(j.uncertainty_seen,false);assert.equal(j.status,status===400||status===422?'failed':'rejected');
  assert.equal(await dispatch.processOne({clientId:f.ids.client,transport:{send(){throw Error('Must not retry before Retry-After');}}}),false);
  const reasonless=await dispatch.release(f.ids.client,[j.id],f.auth);assert.equal(reasonless.results[0].ok,false);
  const release=await dispatch.release(f.ids.client,[j.id],f.auth,{[j.id]:{reason:'Corrected provider credentials/configuration; confirmed definitive non-acceptance'}});assert.equal(release.results[0].ok,true,release.results[0].message);
  const transport=require('../services/noticeEmailTransport').isolatedTransport();await dispatch.processOne({clientId:f.ids.client,transport});j=await dispatchRow(f);assert.equal(j.status,'accepted',j.reason);assert.equal(j.envelope_revision,2);assert.equal(transport.messages.size,1);assert.equal([...transport.messages.keys()][0],`buildlite-notice/${j.id}/revision-2`);
  assert.equal(Number((await pool.query('SELECT count(*) n FROM package_payment_notices WHERE client_id=$1',[f.ids.client])).rows[0].n),1);
 });
 await dispatchFixture('B2-UNCERTAIN',async f=>{
  await approveAndPrepareDispatch(f);await dispatch.processOne({clientId:f.ids.client,render:fakePdf});await dispatch.processOne({clientId:f.ids.client,transport:{async send(){throw Error('Ambiguous timeout');}}});
  let j=await dispatchRow(f);assert.equal(j.status,'uncertain');assert.equal(j.uncertainty_seen,true);
  await pool.query('UPDATE payment_notice_dispatch_jobs SET available_at=NOW() WHERE id=$1',[j.id]);await dispatch.processOne({clientId:f.ids.client,transport:{async send(){throw require('../services/noticeEmailTransport').providerFailure(401,{name:'missing_api_key'});}}});
  j=await dispatchRow(f);assert.equal(j.status,'uncertain');assert.equal(j.uncertainty_seen,true);
  assert.equal((await dispatch.release(f.ids.client,[j.id],f.auth,{[j.id]:{reason:'Cannot prove original non-acceptance'}})).results[0].ok,false);
 });
});
test('review B3: changed recipients are held and explicitly authorised without another financial approval',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('B3-RECIPIENT',async f=>{
  const approved=await approveAndPrepareDispatch(f);
  const original=(await pool.query('SELECT authority FROM payment_notice_instructions WHERE id=$1',[approved.noticePreparation.instructionId])).rows[0].authority.contractualRecipient;
  const changed=await dispatch.recipient(f.ids.client,f.ids.package,{email:'new@subcontract.test',verificationBasis:'Signed replacement notice address, confirmed in writing',enabled:true},f.auth);
  await dispatch.processOne({clientId:f.ids.client,render:fakePdf});let j=await dispatchRow(f);assert.equal(j.status,'issue_failed');assert.match(j.reason,/recipient changed after approval/i);
  assert.equal((await dispatch.release(f.ids.client,[j.id],f.auth)).results[0].ok,false);
  await assert.rejects(dispatch.release(f.ids.client,[j.id],{...f.auth,permissions:[PERMISSIONS.COMPANY_SETTINGS_MANAGE]}),/Permission required/);
  const confirmation={[j.id]:{recipientId:changed.recipient.id,email:changed.recipient.email,reason:'Authorised contractual recipient change after reviewing signed instructions'}};
  assert.equal((await dispatch.release(f.ids.client,[j.id],f.auth,confirmation)).results[0].ok,true);
  await dispatch.processOne({clientId:f.ids.client,render:fakePdf});j=await dispatchRow(f);assert.equal(j.status,'ready',j.reason);const documentId=j.document_id;
  // A further post-Issue change needs a fresh explicit authorisation; the issued PDF stays immutable.
  const final=await dispatch.recipient(f.ids.client,f.ids.package,{email:'final@subcontract.test',verificationBasis:'Further signed contractual correction',enabled:true},f.auth);
  const transport=require('../services/noticeEmailTransport').isolatedTransport();await dispatch.processOne({clientId:f.ids.client,transport});j=await dispatchRow(f);assert.equal(j.status,'exception');assert.equal(transport.messages.size,0);
  assert.equal((await dispatch.release(f.ids.client,[j.id],f.auth,{[j.id]:{recipientId:final.recipient.id,email:final.recipient.email,reason:'Verified and authorised final contractual address'}})).results[0].ok,true);
  await dispatch.processOne({clientId:f.ids.client,transport});j=await dispatchRow(f);assert.equal(j.status,'accepted',j.reason);assert.equal(j.document_id,documentId);assert.equal(j.envelope.to,final.recipient.email);
  assert.deepEqual((await pool.query('SELECT authority FROM payment_notice_instructions WHERE id=$1',[approved.noticePreparation.instructionId])).rows[0].authority.contractualRecipient,original);
  assert.equal((await counts(f.ids.certificate)).decisions,1);
 });
 await dispatchFixture('B3-STALE-APPROVAL',async f=>{
  await dispatch.recipient(f.ids.client,f.ids.package,{email:'replacement@subcontract.test',verificationBasis:'Changed after the displayed approval disclosure',enabled:true},f.auth);
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,false);assert.match(approved.message,/disclosure changed|recipient changed/i);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');assert.equal(await dispatchRow(f),undefined);
 });
});
test('review: lost provider response is correlated by signed webhook; bounce overrides delivered and Pay Less stays blocked',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('WEBHOOK-LOST',async f=>{
  const approved=await approveAndPrepareDispatch(f);await dispatch.processOne({clientId:f.ids.client,render:fakePdf});
  const isolated=require('../services/noticeEmailTransport').isolatedTransport();await dispatch.processOne({clientId:f.ids.client,transport:{async send(...args){await isolated.send(...args);throw Error('Response lost');}}});let j=await dispatchRow(f);assert.equal(j.status,'uncertain');const message=[...isolated.messages.values()][0];
  const crypto=require('node:crypto'),secret=crypto.randomBytes(32),previous=process.env.RESEND_WEBHOOK_SECRET;process.env.RESEND_WEBHOOK_SECRET='whsec_'+secret.toString('base64');
  try{for(const [index,type] of ['email.delivered','email.bounced','email.delivered'].entries()){
   const raw=Buffer.from(JSON.stringify({type,created_at:new Date().toISOString(),data:{email_id:message.id,from:j.envelope.from,to:[j.envelope.to],subject:j.envelope.subject,tags:{buildlite_notice_job:j.id}}}));const timestamp=String(Math.floor(Date.now()/1000)),id=`lost-${j.id}-${index}`;
   const signature=crypto.createHmac('sha256',secret).update(`${id}.${timestamp}.`).update(raw).digest('base64');const headers={'svix-id':id,'svix-timestamp':timestamp,'svix-signature':`v1,${signature}`};await dispatch.webhook(raw,headers);await dispatch.webhook(raw,headers);
   const view=await preparation.resultForDecision(pool,f.ids.client,approved.decisionId);
   assert.equal(view.dispatch.status,index===0?'accepted':'failed');
   assert(view.dispatch.events.includes(type));assert.match(view.dispatch.reference,/^PN-/);
   assert.equal(await preparation.resultForDecision(pool,randomUUID(),approved.decisionId),null);
  }}finally{if(previous===undefined)delete process.env.RESEND_WEBHOOK_SECRET;else process.env.RESEND_WEBHOOK_SECRET=previous;}
  j=await dispatchRow(f);assert.equal(j.status,'failed');assert.equal(j.provider_id,message.id);assert.equal(isolated.messages.size,1);assert.equal(await dispatch.processOne({clientId:f.ids.client,transport:isolated}),false);
  const noticeRepo=require('../services/paymentNoticeRepository');await noticeRepo.createDecision(f.ids.client,f.ids.package,f.ids.certificate,{intendedAmount:1000,confirm:true,basis:'Later reduction decision',actor:f.auth.displayName},{auth:{...f.auth,permissions:[...f.auth.permissions,PERMISSIONS.INTENDED_PAYMENT_CONFIRM]}});
  assert.equal((await noticeRepo.getWorkspace(f.ids.client,f.ids.package,f.ids.certificate)).payLess.state,'service_verification_required');
  const less=await noticeRepo.createPayLess(f.ids.client,f.ids.package,f.ids.certificate,{}, {auth:{...f.auth,permissions:[...f.auth.permissions,PERMISSIONS.PAY_LESS_PREPARE]}});assert.equal(less.ok,false);assert.match(less.message,/service is unverified/);
 });
});

test('Slice 3 one approval, transactional issue and exact frozen email; concurrent workers do not duplicate',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DISPATCH-AUTO',async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);
  assert.equal((await dispatchRow(f)).status,'awaiting_preparation');
  await preparation.processOne({clientId:f.ids.client,render:fakePdf});
  let renders=0;const render=async(type,payload)=>{renders++;assert.equal(payload.notice.preparationOnly,false);assert.equal(payload.notice.notifiedSum,1140);assert(payload.notice.issuedBy);return Buffer.from('%PDF FINAL ISSUED');};
  const transport=require('../services/noticeEmailTransport').isolatedTransport();
  await Promise.all([dispatch.processOne({clientId:f.ids.client,render,transport}),dispatch.processOne({clientId:f.ids.client,render,transport})]);
  let j=await dispatchRow(f);assert(['ready','accepted'].includes(j.status),j.reason);assert.equal(renders,1);
  const prepared=await preparation.resultForDecision(pool,f.ids.client,approved.decisionId);
  const docs=(await pool.query('SELECT * FROM commercial_documents WHERE client_id=$1 ORDER BY generated_at',[f.ids.client])).rows;
  assert.equal(docs.length,2);assert.equal(docs.find(d=>d.id===prepared.documentId).status,'generated');const final=docs.find(d=>d.id===j.document_id);assert.equal(final.status,'issued');assert.equal(final.render_payload.notice.preparationOnly,false);assert.notEqual(final.id,prepared.documentId);
  await Promise.all([dispatch.processOne({clientId:f.ids.client,transport}),dispatch.processOne({clientId:f.ids.client,transport})]);
  j=await dispatchRow(f);assert.equal(j.status,'accepted',j.reason);assert.equal(transport.messages.size,1);
  const message=[...transport.messages.values()][0];assert.deepEqual(message.binary,final.binary_data);assert.equal(message.envelope.attachmentSha256,final.sha256);assert.equal(message.envelope.to,'contract@subcontract.test');
  const ws=await require('../services/paymentNoticeRepository').getWorkspace(f.ids.client,f.ids.package,f.ids.certificate);assert.equal(ws.notices[0].status,'issued');assert.equal(ws.payLess.state,'service_verification_required');
  assert.equal((await manualNotice(f)).ok,false);
  await assert.rejects(pool.query("UPDATE payment_notice_dispatch_jobs SET envelope='{}' WHERE id=$1",[j.id]),/immutable/);
  const box=await dispatch.outbox(f.ids.client,f.auth);assert.equal(box.items.length,1);assert.equal(box.items[0].serviceStatus,'Contractual service unverified');
  assert.equal((await counts(f.ids.certificate)).decisions,1);
 });
});
test('Slice 3 batch release preserves permissions, segregation and per-certificate results',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DISPATCH-BATCH',async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);
  await preparation.processOne({clientId:f.ids.client,render:fakePdf});const j=await dispatchRow(f);assert.equal(j.status,'awaiting_release');assert.equal(await dispatch.processOne({clientId:f.ids.client,render:fakePdf}),false);
  await assert.rejects(dispatch.release(f.ids.client,[j.id],{...f.auth,permissions:[]}),/Permission required/);
  await assert.rejects(dispatch.outbox(randomUUID(),f.auth),/Not found/);
  const released=await dispatch.release(f.ids.client,[j.id,randomUUID()],f.auth);assert.equal(released.results[0].ok,true);assert.equal(released.results[1].ok,false);
  const again=await dispatch.release(f.ids.client,[j.id],f.auth);assert.equal(again.results[0].ok,false);
  await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'ready');
 },{mode:'batch'});
 await dispatchFixture('DISPATCH-SEGREGATION',async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);const j=await dispatchRow(f);
  const result=await dispatch.release(f.ids.client,[j.id],f.auth);assert.equal(result.results[0].ok,false);assert.match(result.results[0].message,/different notice releaser/);
  const user=(await pool.query("INSERT INTO buildlite_users(auth_provider,provider_user_id,email_snapshot,display_name,status) VALUES('clerk',$1,'release@test.invalid','Separate Releaser','active') RETURNING *",['release-'+randomUUID()])).rows[0];
  const role=(await pool.query("SELECT id FROM roles WHERE key='commercial_manager'")).rows[0];
  const member=(await pool.query('INSERT INTO client_user_memberships(client_id,user_id,role_id,is_active) VALUES($1,$2,$3,true) RETURNING id',[f.ids.client,user.id,role.id])).rows[0];
  try{
   const auth=await require('../auth/authorization').resolveBuildLitePrincipal({providerUserId:user.provider_user_id},f.ids.client,pool);
   const separate=await dispatch.release(f.ids.client,[j.id],auth);assert.equal(separate.results[0].ok,true,separate.results[0].message);
   await preparation.processOne({clientId:f.ids.client,render:fakePdf});await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'ready');
  }finally{await pool.query('DELETE FROM client_user_memberships WHERE id=$1',[member.id]);await pool.query('DELETE FROM buildlite_users WHERE id=$1',[user.id]);}
 },{mode:'automatic',segregation:true});
});
test('Slice 3 missing sender/recipient, changed policy and revoked authority fail closed',async t=>{
 if(!isDbConfigured())return t.skip();for(const change of ['sender','recipient','policy','revoked'])await dispatchFixture('DISPATCH-'+change,async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);await preparation.processOne({clientId:f.ids.client,render:fakePdf});
  if(change==='sender')process.env.BUILDLITE_NOTICE_VERIFIED_SENDERS='{}';
  if(change==='recipient')await dispatch.recipient(f.ids.client,f.ids.package,{email:'contract@subcontract.test',verificationBasis:'Contractual consent withdrawn',enabled:false},f.auth);
  if(change==='policy'){const policy=(await dispatch.latestPolicy(pool,f.ids.client)).settings;await dispatch.configure(f.ids.client,policy,f.auth);}
  if(change==='revoked')await pool.query('UPDATE client_user_memberships SET is_active=false WHERE id=$1',[f.ids.membership]);
  await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'issue_failed');assert.equal(Number((await pool.query("SELECT count(*) n FROM package_payment_notices WHERE client_id=$1",[f.ids.client])).rows[0].n),0);
  if(change==='policy'){
   const j=await dispatchRow(f);const result=await dispatch.release(f.ids.client,[j.id],f.auth);assert.equal(result.results[0].ok,true,result.results[0].message);
   await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'ready');
   const evidence=(await pool.query("SELECT evidence FROM payment_notice_dispatch_events WHERE job_id=$1 AND kind='released'",[j.id])).rows[0].evidence;assert(evidence.policyId);
  }
 });
});
test('Slice 3 frozen notice policy is included in both approval path disclosures and stale approval rolls back',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('LOCKED',async f=>{
  const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{auth:f.auth,actor:f.auth.displayName});assert.equal(locked.ok,true);
  const version=Number((await pool.query('SELECT version FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0].version);
  const run=await repository.approveRun(f.ids.client,{idempotencyKey:randomUUID(),decisions:[body(f,{certificateVersion:version,confirmNoticePreparation:true})]},f.auth);assert.equal(run.results[0].ok,true,run.results[0].message);
  await preparation.processOne({clientId:f.ids.client,render:fakePdf});await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'ready');
 });
 await dispatchFixture('DISPATCH-STALE',async f=>{
  const policy=(await dispatch.latestPolicy(pool,f.ids.client)).settings;await dispatch.configure(f.ids.client,{...policy,mode:'batch'},f.auth);
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,false);assert.match(approved.message,/disclosure changed/);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');assert.equal(await dispatchRow(f),undefined);
 });
});
test('Slice 3 disabled enrollment is unchanged and failed preparation retains authorised manual recovery',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DISPATCH-DISABLED',async f=>{
  process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED='false';const queue=await repository.listQueue(f.ids.client,f.auth);f.noticePreparationDisclosureHash=queue[0].noticePreparationOffer.disclosureHash;
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);assert.equal(await dispatchRow(f),undefined);assert.equal(await dispatch.processOne({clientId:f.ids.client}),false);
 });
 await dispatchFixture('DISPATCH-PREPFAIL',async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);
  for(let n=0;n<3;n++){await pool.query('UPDATE payment_notice_preparation_jobs SET available_at=NOW() WHERE client_id=$1',[f.ids.client]);await preparation.processOne({clientId:f.ids.client,render:async()=>{throw Error('Isolated render failure');}});}
  await dispatch.processOne({clientId:f.ids.client,render:fakePdf});assert.equal((await dispatchRow(f)).status,'exception');const manual=await manualNotice(f);assert.equal(manual.ok,true,manual.message);assert.equal(await dispatch.processOne({clientId:f.ids.client,render:fakePdf}),false);
 });
});
test('Slice 3 real Chromium final issue preserves a separate immutable issue-ready PDF',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DISPATCH-REALPDF',async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);
  await preparation.processOne({clientId:f.ids.client,render:fakePdf});
  const executablePath=process.env.PUPPETEER_EXECUTABLE_PATH || (process.platform==='win32'&&require('fs').existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined);
  await dispatch.processOne({clientId:f.ids.client,render:(type,payload,options)=>require('../services/commercialDocumentRenderer').renderCommercialDocumentPdf(type,payload,{...options,executablePath})});
  const j=await dispatchRow(f);assert.equal(j.status,'ready',j.reason);const doc=(await pool.query('SELECT * FROM commercial_documents WHERE id=$1',[j.document_id])).rows[0];assert.equal(doc.binary_data.subarray(0,4).toString(),'%PDF');assert.equal(doc.status,'issued');assert.equal(doc.render_payload.notice.preparationOnly,false);
  await assert.rejects(pool.query("UPDATE commercial_documents SET binary_data=$2 WHERE id=$1",[doc.id,Buffer.from('replacement')]),/immutable/);
 });
});
test('Slice 3 uncertain provider submission retries one key/envelope, then webhook replay remains one evidence row',async t=>{
 if(!isDbConfigured())return t.skip();await dispatchFixture('DISPATCH-UNCERTAIN',async f=>{
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{confirmNoticePreparation:true}),f.auth);assert.equal(approved.ok,true,approved.message);await preparation.processOne({clientId:f.ids.client,render:fakePdf});await dispatch.processOne({clientId:f.ids.client,render:fakePdf});
  const isolated=require('../services/noticeEmailTransport').isolatedTransport();let first=true;
  const transport={async send(...args){const result=await isolated.send(...args);if(first){first=false;throw new Error('Response lost after acceptance');}return result;}};
  await dispatch.processOne({clientId:f.ids.client,transport});let j=await dispatchRow(f);assert.equal(j.status,'uncertain');await pool.query('UPDATE payment_notice_dispatch_jobs SET available_at=NOW() WHERE id=$1',[j.id]);await dispatch.processOne({clientId:f.ids.client,transport});j=await dispatchRow(f);assert.equal(j.status,'accepted',j.reason);assert.equal(isolated.messages.size,1);
  const crypto=require('node:crypto'),secret=crypto.randomBytes(32),timestamp=String(Math.floor(Date.now()/1000)),previous=process.env.RESEND_WEBHOOK_SECRET;
  process.env.RESEND_WEBHOOK_SECRET='whsec_'+secret.toString('base64');
  try{const raw=Buffer.from(JSON.stringify({type:'email.delivered',created_at:new Date().toISOString(),data:{email_id:j.provider_id}}));const signature=crypto.createHmac('sha256',secret).update(`event-${j.id}.${timestamp}.`).update(raw).digest('base64');
   const headers={'svix-id':`event-${j.id}`,'svix-timestamp':timestamp,'svix-signature':`v1,${signature}`};await dispatch.webhook(raw,headers);await dispatch.webhook(raw,headers);
   assert.equal(Number((await pool.query("SELECT count(*) n FROM payment_notice_dispatch_events WHERE job_id=$1 AND kind='email.delivered'",[j.id])).rows[0].n),1);
   assert.equal((await dispatch.outbox(f.ids.client,f.auth)).items[0].serviceStatus,'Contractual service unverified');
  }finally{if(previous===undefined)delete process.env.RESEND_WEBHOOK_SECRET;else process.env.RESEND_WEBHOOK_SECRET=previous;}
 });
});
test('Slice 2 combined approval freezes one instruction/job; replay and concurrent claims generate one unissued PDF',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('PREPARE',async fixture=>{
  const input=body(fixture,{confirmNoticePreparation:true});
  const [first,replay]=await Promise.all([repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth),repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth)]);
  assert.equal(first.ok,true,first.message);assert.equal(replay.ok,true,replay.message);assert.equal(first.decisionId,replay.decisionId);
  const original=await preparation.resultForDecision(pool,fixture.ids.client,first.decisionId);assert.equal(original.outcome,'prepare');assert(original.jobId);
  const again=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(again.noticePreparation.instructionId,original.instructionId);
  let renders=0;const render=async(...args)=>{renders++;return fakePdf(...args);};await Promise.all([preparation.processOne({clientId:fixture.ids.client,render}),preparation.processOne({clientId:fixture.ids.client,render})]);
  assert.equal(renders,1);const result=await preparation.resultForDecision(pool,fixture.ids.client,first.decisionId);assert.equal(result.status,'completed');
  const doc=(await pool.query('SELECT * FROM commercial_documents WHERE id=$1',[result.documentId])).rows[0];assert.equal(doc.status,'generated');assert.equal(doc.issued_at,null);assert.equal(doc.render_payload.notice.notifiedSum,1140);assert.match(doc.render_payload.notice.basisOfCalculation,/assessed works and variations \u00a31,000.00/);assert.equal(doc.source_authority_id,original.instructionId);
  assert.equal(Number((await pool.query('SELECT count(*) n FROM package_payment_notices WHERE client_id=$1',[fixture.ids.client])).rows[0].n),0);
  await assert.rejects(pool.query("UPDATE payment_notice_instructions SET basis='rewritten' WHERE id=$1",[original.instructionId]),/immutable/);
  const issued=await require('../services/commercialDocumentRepository').issueDocument(fixture.ids.client,doc.id,{}, {auth:{...fixture.auth,permissions:[PERMISSIONS.DOCUMENT_ISSUE]}});assert.equal(issued.ok,false);assert.match(issued.message,/cannot be Issued/);
  const other=await preparation.resultForDecision(pool,randomUUID(),first.decisionId);assert.equal(other,null);
 });
});
test('Slice 2 failed rendering is owned, retried safely, recovers an expired lease and fences stale completion',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('RECOVER',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);
  await preparation.processOne({clientId:fixture.ids.client,render:async()=>{throw new Error('Renderer unavailable');}});
  let result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'pending');assert.match(result.failures[0].reason,/Renderer unavailable/);assert.equal(result.owner.userId,fixture.auth.userId);
  await pool.query("UPDATE payment_notice_preparation_jobs SET status='running',lease_token=gen_random_uuid(),lease_until=NOW()-INTERVAL '1 second',attempts=2 WHERE id=$1",[result.jobId]);
  await preparation.processOne({clientId:fixture.ids.client,render:fakePdf});result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'completed');assert(result.failures.some(f=>/lease expired/.test(f.reason)));
 });
});
test('Slice 2 unsupported authority creates an immutable exception while existing combined approval remains permitted',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('EXCEPTION',async fixture=>{
  fixture.auth.permissions=fixture.auth.permissions.filter(p=>p!==PERMISSIONS.PAYMENT_NOTICE_PREPARE);
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);assert.equal(approved.noticePreparation.outcome,'exception');assert.equal(approved.noticePreparation.jobId,null);
  assert(approved.noticePreparation.reasons.some(r=>/permissions/.test(r)));assert.equal(await preparation.processOne({clientId:fixture.ids.client,render:fakePdf}),false);
 });
});
test('Slice 2 already-Locked approval bypasses only the initial issued-notice prerequisite and retains cash limits',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('LOCKED',async fixture=>{
  const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{version:2},{auth:fixture.auth,actor:fixture.auth.displayName});
  assert.equal(locked.ok,true,locked.message);
  const c=(await pool.query('SELECT version FROM package_payment_certificates WHERE id=$1',[fixture.ids.certificate])).rows[0];
  const input={...body(fixture,{confirmNoticePreparation:true}),certificateVersion:Number(c.version)};
  const unconfirmed=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[{...input,confirmNoticePreparation:false}]},fixture.auth);assert.equal(unconfirmed.results[0].ok,false);assert.match(unconfirmed.results[0].message,/Issued Payment Notice/);
  const excessive=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[{...input,idempotencyKey:randomUUID(),cashAmount:2000}]},fixture.auth);assert.equal(excessive.results[0].ok,false);assert.match(excessive.results[0].message,/exceeds/);
  const run=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[input]},fixture.auth);assert.equal(run.results[0].ok,true,run.results[0].message);assert.equal(run.results[0].noticePreparation.outcome,'prepare');
 });
});

test('Slice 2 bounds retries, retains failures and restricts retry to the correct tenant and permissions',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('RETRIES',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);const instruction=approved.noticePreparation.instructionId;
  for(let n=0;n<3;n++){await pool.query("UPDATE payment_notice_preparation_jobs SET available_at=NOW() WHERE client_id=$1 AND instruction_id=$2",[fixture.ids.client,instruction]);await preparation.processOne({clientId:fixture.ids.client,render:async()=>{throw new Error('Known render failure');}});}
  let result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'failed');assert.equal(result.attempts,3);assert.equal(await preparation.processOne({clientId:fixture.ids.client,render:fakePdf}),false);
  assert.equal((await preparation.retry(randomUUID(),instruction,fixture.auth)).ok,false);
  await assert.rejects(preparation.retry(fixture.ids.client,instruction,{...fixture.auth,permissions:[]}),/Permission required/);
  assert.equal((await preparation.retry(fixture.ids.client,instruction,fixture.auth)).ok,true);
  await preparation.processOne({clientId:fixture.ids.client,render:fakePdf});result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'completed');assert.equal(result.failures.length,4);
 });
});
test('Slice 2 instruction failure rolls back certificate, financial decision and preparation atomically',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('ATOMIC',async fixture=>{
  const original=preparation.persist;preparation.persist=async()=>{throw new Error('Instruction persistence failed');};
  try{await assert.rejects(repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth),/Instruction persistence failed/);}finally{preparation.persist=original;}
  const state=await counts(fixture.ids.certificate);assert.equal(state.certificate.status,'submitted');assert.equal(state.decisions,0);assert.equal(Number((await pool.query('SELECT count(*) n FROM payment_notice_instructions WHERE certificate_id=$1',[fixture.ids.certificate])).rows[0].n),0);
 });
});
test('Slice 2 expired final lease becomes an owned failure; stale worker cannot publish its PDF',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('FENCING',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);
  await preparation.processOne({clientId:fixture.ids.client,render:async()=>{await pool.query("UPDATE payment_notice_preparation_jobs SET lease_until=NOW()-INTERVAL '1 second',attempts=3 WHERE instruction_id=$1",[approved.noticePreparation.instructionId]);return fakePdf();}});
  assert.equal((await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId)).documentId,null);
  await preparation.processOne({clientId:fixture.ids.client,render:fakePdf});const result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'failed');assert.equal(result.documentId,null);
 });
});
test('Slice 2 opt-in never backfills an existing historical approval',async t=>{
 if(!isDbConfigured())return t.skip();const fixture=await seed('HISTORIC'),input=body(fixture);const approved=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(approved.ok,true);
 const previous=process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;try{process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED='true';const replay=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(replay.noticePreparation,null);assert.equal(await preparation.processOne({clientId:fixture.ids.client,render:fakePdf}),false);}finally{if(previous===undefined)delete process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;else process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED=previous;}
});
test('Slice 2 runner is opt-in, serial and aborts its active task on shutdown',async t=>{
 if(!isDbConfigured())return t.skip();const {startPreparationRunner}=require('../services/paymentNoticePreparationRunner');
 const previous=process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;let calls=0;
 try{delete process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;const off=await startPreparationRunner({processOne:async()=>{calls++;}});await off.stop();assert.equal(calls,0);
 process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED='true';const runner=await startPreparationRunner({intervalMs:1,processOne:({signal})=>{calls++;return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));}});await new Promise(resolve=>setTimeout(resolve,15));assert.equal(calls,1);await runner.stop();assert.equal(calls,1);
 }finally{if(previous===undefined)delete process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;else process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED=previous;}
});

test('Slice 2 real Chromium PDF prepares without issue while the API event loop responds',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('CHROMIUM',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);
  const http=require('node:http'),puppeteer=require('puppeteer');
  const server=http.createServer((req,res)=>res.end('responsive'));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;let done=false,requests=0,maxLatency=0;const start=Date.now();
  const executablePath=process.env.PUPPETEER_EXECUTABLE_PATH || (process.platform==='win32'&&require('fs').existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined);
  const render=require('../services/commercialDocumentRenderer').renderCommercialDocumentPdf;
  const working=preparation.processOne({clientId:fixture.ids.client,render:(type,payload,options)=>render(type,payload,{...options,executablePath})}).finally(()=>{done=true;});
  try{while(!done){const at=Date.now();const response=await fetch(url,{signal:AbortSignal.timeout(2000)});assert.equal(await response.text(),'responsive');maxLatency=Math.max(maxLatency,Date.now()-at);requests++;await new Promise(resolve=>setTimeout(resolve,10));}await working;
   const result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'completed',JSON.stringify(result.failures));const doc=(await pool.query('SELECT binary_data,status,sha256 FROM commercial_documents WHERE id=$1',[result.documentId])).rows[0];assert.equal(doc.binary_data.subarray(0,4).toString(),'%PDF');assert.equal(doc.status,'generated');assert(requests>0);t.diagnostic(JSON.stringify({renderMs:Date.now()-start,healthRequests:requests,maxHealthLatencyMs:maxLatency,nodeRssMiB:Math.round(process.memoryUsage().rss/1048576)}));
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 });
});

test('Slice 2 existing issued history prevents duplicate initial preparation and retains Pay Less prerequisites',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('ISSUED',async fixture=>{
  const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{version:2},{auth:fixture.auth,actor:fixture.auth.displayName});assert.equal(locked.ok,true);
  const pn=randomUUID(),pl=randomUUID();
  const addNotice=async(id,type,source)=>{await pool.query("INSERT INTO package_payment_notices(id,client_id,development_id,package_id,certificate_id,notice_type,notice_reference,status,source_notice_id) VALUES($1,$2,$3,$4,$5,$6,$7,'issued',$8)",[id,fixture.ids.client,fixture.ids.development,fixture.ids.package,fixture.ids.certificate,type,'NOTICE-'+id,source]);await pool.query("INSERT INTO package_payment_notice_snapshots(client_id,notice_id,development_id,package_id,certificate_id,notice_type,stage,attempt_number,notice_reference,notified_sum,source_notice_id) VALUES($1,$2,$3,$4,$5,$6,'issued',1,$7,1140,$8)",[fixture.ids.client,id,fixture.ids.development,fixture.ids.package,fixture.ids.certificate,type,'NOTICE-'+id,source]);};
  await addNotice(pn,'payment_notice',null);
  await pool.query("INSERT INTO package_intended_payment_decisions(client_id,development_id,package_id,certificate_id,decision_version,state,intended_amount,basis) VALUES($1,$2,$3,$4,1,'confirmed',1000,'Later confirmed reduction')",[fixture.ids.client,fixture.ids.development,fixture.ids.package,fixture.ids.certificate]);
  const c=(await pool.query('SELECT version FROM package_payment_certificates WHERE id=$1',[fixture.ids.certificate])).rows[0];
  const input=body(fixture,{certificateVersion:Number(c.version),cashAmount:1000,confirmNoticePreparation:true});
  const blocked=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[input]},fixture.auth);assert.equal(blocked.results[0].ok,false);assert.match(blocked.results[0].message,/Pay Less/);
  await addNotice(pl,'pay_less_notice',pn);
  const approved=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[input]},fixture.auth);assert.equal(approved.results[0].ok,true,approved.results[0].message);assert.equal(approved.results[0].noticePreparation.outcome,'existing_notice');assert.equal(approved.results[0].noticePreparation.jobId,null);
 });
});

test('Slice 2 binds approval to its disclosed notice content and keeps jobs invisible before commit',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('DISCLOSURE',async fixture=>{
  const input=body(fixture,{confirmNoticePreparation:true});
  const stale=await repository.approveSubmittedCertificate(fixture.ids.client,{...input,noticePreparationDisclosureHash:'changed'},fixture.auth);assert.equal(stale.ok,false);assert.match(stale.message,/disclosure changed/);assert.equal((await counts(fixture.ids.certificate)).certificate.status,'submitted');
  const persist=preparation.persist;let invisible=false;
  preparation.persist=async(db,...args)=>{const result=await persist(db,...args);assert.equal(await preparation.claim(pool,fixture.ids.client),null);invisible=true;return result;};
  try{const approved=await repository.approveSubmittedCertificate(fixture.ids.client,input,fixture.auth);assert.equal(approved.ok,true,approved.message);assert.equal(invisible,true);assert(approved.noticePreparation.jobId);}finally{preparation.persist=persist;}
 });
});

const noticeRepository=require('../services/paymentNoticeRepository');
const manualNotice=fixture=>noticeRepository.createPaymentNotice(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{reference:'REC-'+randomUUID(),basisOfCalculation:'Manual recovery of certificate valuation',actor:fixture.auth.displayName},{auth:fixture.auth});
async function reversePreparation(fixture,approved){return repository.reverseDecision(fixture.ids.client,approved.decisionId,{idempotencyKey:randomUUID(),reason:'Reviewed reversal for manual notice recovery'},{...fixture.auth,permissions:[...fixture.auth.permissions,PERMISSIONS.PAYMENT_AUTHORITY_REVERSE]});}

test('review correction: failed preparation permits authorised manual recovery, preserves immutable evidence and permanently blocks automation',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('MANUAL-FAILED',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);
  const original=(await pool.query('SELECT * FROM payment_notice_instructions WHERE id=$1',[approved.noticePreparation.instructionId])).rows[0];
  await pool.query('UPDATE payment_notice_preparation_jobs SET attempts=2 WHERE instruction_id=$1',[original.id]);
  await preparation.processOne({clientId:fixture.ids.client,render:async()=>{throw Error('Definitive renderer failure');}});
  assert.equal((await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId)).status,'failed');
  process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED='false';
  await assert.rejects(noticeRepository.createPaymentNotice(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{}, {auth:{...fixture.auth,permissions:[]}}),/Permission required/);
  const [manual,claim]=await Promise.all([manualNotice(fixture),preparation.claim(pool,fixture.ids.client)]);assert.equal(manual.ok,true,manual.message);assert.equal(claim,null);assert.equal(manual.notice.status,'draft');
  assert.equal((await manualNotice(fixture)).ok,false);assert.equal((await preparation.retry(fixture.ids.client,original.id,fixture.auth)).ok,false);
  const audit=(await pool.query("SELECT * FROM package_payment_notice_audit WHERE notice_id=$1 AND action='manual_preparation_recovery'",[manual.notice.id])).rows[0];assert.equal(audit.detail.instructionId,original.id);assert.equal(audit.detail.jobStatus,'failed');
  assert.deepEqual((await pool.query('SELECT * FROM payment_notice_instructions WHERE id=$1',[original.id])).rows[0],original);
  await pool.query("UPDATE package_payment_notices SET status='voided' WHERE id=$1",[manual.notice.id]);assert.equal(await preparation.claim(pool,fixture.ids.client),null);assert.equal((await preparation.retry(fixture.ids.client,original.id,fixture.auth)).ok,false);assert.equal(await preparation.processOne({clientId:fixture.ids.client,render:fakePdf}),false);
 });
});

test('review correction: pending, running and successfully completed preparation still block competing manual notices',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('MANUAL-BLOCKED',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);
  await assert.rejects(manualNotice(fixture),/active or completed/);
  const running=await preparation.claim(pool,fixture.ids.client);assert(running);await assert.rejects(manualNotice(fixture),/active or completed/);
  await pool.query("UPDATE payment_notice_preparation_jobs SET lease_until=NOW()-INTERVAL '1 second' WHERE id=$1",[running.id]);await preparation.processOne({clientId:fixture.ids.client,render:fakePdf});
  assert.equal((await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId)).status,'completed');await assert.rejects(manualNotice(fixture),/active or completed/);
 });
});

test('review correction: reversed approval permits manual recovery from pending and completed jobs without rewriting prepared PDFs',async t=>{
 if(!isDbConfigured())return t.skip();for(const completed of [false,true])await enabledFixture('MANUAL-REVERSED-'+completed,async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);
  if(completed)await preparation.processOne({clientId:fixture.ids.client,render:fakePdf});const before=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);
  const reversed=await reversePreparation(fixture,approved);assert.equal(reversed.ok,true,reversed.message);
  const manual=await manualNotice(fixture);assert.equal(manual.ok,true,manual.message);const after=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(after.status,completed?'completed':'failed');
  if(completed){assert.equal(after.documentId,before.documentId);const doc=(await pool.query('SELECT status,issued_at FROM commercial_documents WHERE id=$1',[after.documentId])).rows[0];assert.equal(doc.status,'generated');assert.equal(doc.issued_at,null);}
  const audit=(await pool.query("SELECT detail FROM package_payment_notice_audit WHERE notice_id=$1 AND action='manual_preparation_recovery'",[manual.notice.id])).rows[0];assert(audit.detail.reversalIds.includes(reversed.decisionId));assert.equal(await preparation.claim(pool,fixture.ids.client),null);
 });
});

test('review correction: manual recovery fences an in-flight worker after reversal and prevents racing job claims',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('MANUAL-RACE',async fixture=>{
  const approved=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture,{confirmNoticePreparation:true}),fixture.auth);assert.equal(approved.ok,true,approved.message);
  let enter,release;const started=new Promise(resolve=>{enter=resolve;}),finish=new Promise(resolve=>{release=resolve;});
  const worker=preparation.processOne({clientId:fixture.ids.client,render:async()=>{enter();await finish;return fakePdf();}});
  try{await started;const reversed=await reversePreparation(fixture,approved);assert.equal(reversed.ok,true,reversed.message);const [manual,claimed]=await Promise.all([manualNotice(fixture),preparation.claim(pool,fixture.ids.client)]);assert.equal(manual.ok,true,manual.message);assert.equal(claimed,null);}finally{release();await worker;}
  const result=await preparation.resultForDecision(pool,fixture.ids.client,approved.decisionId);assert.equal(result.status,'failed');assert.equal(result.documentId,null);assert(result.failures.some(f=>/Manual recovery/.test(f.reason)));assert.equal((await preparation.retry(fixture.ids.client,result.instructionId,fixture.auth)).ok,false);
 });
});

test('review correction: feature disabled preserves both approval paths and creates no instructions or jobs',async t=>{
 if(!isDbConfigured())return t.skip();const previous=process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;try{process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED='false';
 for(const path of ['combined','locked']){const fixture=await seed('DISABLED-'+path);let result;if(path==='combined')result=await repository.approveSubmittedCertificate(fixture.ids.client,body(fixture),fixture.auth);else{const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{version:2},{auth:fixture.auth,actor:fixture.auth.displayName});assert.equal(locked.ok,true);const version=Number((await pool.query('SELECT version FROM package_payment_certificates WHERE id=$1',[fixture.ids.certificate])).rows[0].version);const run=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[body(fixture,{certificateVersion:version})]},fixture.auth);result=run.results[0];}assert.equal(result.ok,true,result.message);assert.equal(Number((await pool.query('SELECT count(*) n FROM payment_notice_instructions WHERE client_id=$1',[fixture.ids.client])).rows[0].n),0);assert.equal(Number((await pool.query('SELECT count(*) n FROM payment_notice_preparation_jobs WHERE client_id=$1',[fixture.ids.client])).rows[0].n),0);}
 }finally{if(previous===undefined)delete process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;else process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED=previous;}
});

test('review correction: legacy Locked certificate without frozen terms gets an exception plan and retains stale/unsupported approval rejection',async t=>{
 if(!isDbConfigured())return t.skip();await enabledFixture('LEGACY-LOCKED',async fixture=>{
  await pool.query("UPDATE package_payment_certificates SET payload=payload-'submissionGoverningTermsSnapshot' WHERE id=$1",[fixture.ids.certificate]);
  const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{version:2},{auth:fixture.auth,actor:fixture.auth.displayName});assert.equal(locked.ok,true,locked.message);
  const facts=await repository.loadLockedFacts(pool,fixture.ids.client,fixture.ids.certificate);assert.equal(preparation.evaluatePreparation(facts,fixture.auth,true).outcome,'exception');assert.equal(repository.eligibility(facts).eligible,true);
  const stale=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[body(fixture,{certificateVersion:999,confirmNoticePreparation:true})]},fixture.auth);assert.equal(stale.results[0].ok,false);assert.match(stale.results[0].message,/version changed/);
  const unsupported={...facts,readiness:{state:'configuration_unavailable',mode:null}};assert.equal(repository.eligibility(unsupported).eligible,false);
  const approved=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[body(fixture,{certificateVersion:Number(facts.certificate.version),confirmNoticePreparation:true})]},fixture.auth);assert.equal(approved.results[0].ok,true,approved.results[0].message);assert.equal(approved.results[0].noticePreparation.outcome,'exception');assert.equal(approved.results[0].noticePreparation.jobId,null);
 });
});

test('review correction: unsupported legacy Locked request remains rejected through the real approval path',async t=>{
 if(!isDbConfigured())return t.skip();const previous=process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;try{process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED='true';const fixture=await seed('UNSUPPORTED-LOCKED',{warnings:true});
 const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(fixture.ids.client,fixture.ids.package,fixture.ids.certificate,{version:2},{auth:fixture.auth,actor:fixture.auth.displayName});assert.equal(locked.ok,true,locked.message);
 const version=Number((await pool.query('SELECT version FROM package_payment_certificates WHERE id=$1',[fixture.ids.certificate])).rows[0].version);
 const run=await repository.approveRun(fixture.ids.client,{idempotencyKey:randomUUID(),decisions:[body(fixture,{certificateVersion:version,confirmNoticePreparation:true})]},fixture.auth);assert.equal(run.results[0].ok,false);assert.match(run.results[0].message,/authority is unavailable|Issued Payment Notice/);assert.equal((await counts(fixture.ids.certificate)).decisions,0);
 }finally{if(previous===undefined)delete process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED;else process.env.BUILDLITE_NOTICE_PREPARATION_ENABLED=previous;}
});

// Independent review challenge cases, retained with tenant-isolated service fixtures.
test('transitive PA formalisation prevents allocation reversal and VO reversal issue before authority is lost',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('TRANSITIVE-REVERSAL'),a=await addVaAssessment(f,200),auth=integrityAuth(f);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1368,lines:[{assessmentId:a.assessment,newCommercialAuthority:200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
 const event=await ce(f,200),formal=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:event,allocatedAmount:200,reason:'Formalise PA',...(await replacementInput(f,a.va,200))},auth);assert.equal(formal.ok,true,formal.message);
 const predecessor=formal.projection.allocations.find(x=>x.commercialEventId===event),vo=await integrityVo(f,a.va,200);
 await pool.query(`INSERT INTO variation_order_line_commercial_event_allocations(client_id,variation_order_id,variation_order_line_id,commercial_event_id,allocated_value) VALUES($1,$2,$3,$4,200)`,[f.ids.client,vo.row.id,vo.line.id,event]);
 const successor=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:200,overlapMode:'replaces',predecessorAllocationId:predecessor.id,substitutedAmount:200,reason:'Explicit VO formalisation of CE'},auth);assert.equal(successor.ok,true,successor.message);
 const allocation=successor.projection.allocations.find(x=>x.variationOrderLineId===vo.line.id),reverse=await authRepo().reverseAllocation(f.ids.client,a.va,allocation.id,{reason:'Attempt reversal'},auth);assert.equal(reverse.status,409);assert.match(reverse.message,/unwind/);
 const reversal=(await pool.query(`INSERT INTO variation_orders(client_id,development_id,package_id,order_key,source_po_number,supplier_id,variation_order_number,description,status,reverses_id,terms_override) SELECT client_id,development_id,package_id,order_key,source_po_number,supplier_id,$3,'Reverse formal authority','submitted',id,terms_override FROM variation_orders WHERE client_id=$1 AND id=$2 RETURNING *`,[f.ids.client,vo.row.id,'VO-REV-'+randomUUID().slice(0,8)])).rows[0];
 const issued=await require('../services/variationOrderRepository').approveAndIssueVariationOrder(f.ids.client,reversal.id,{version:reversal.version,comment:'Reversal request'},{actor:auth.displayName,auth});assert.equal(issued.status,409);assert.match(issued.message,/unwind/);
 assert.equal((await pool.query('SELECT status FROM variation_orders WHERE id=$1',[reversal.id])).rows[0].status,'submitted');
 assert.equal((await authRepo().getProjection(f.ids.client,a.va,auth)).effectiveRecognisedAuthority,200);
});

test('Additional CE preserves PA; explicit replacement substitutes it and reversal is safely blocked',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('ADDITIONAL-V-REPLACES'),a=await addVaAssessment(f,200);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1368,lines:[{assessmentId:a.assessment,newCommercialAuthority:200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
 const id=await ce(f,100),added=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:id,allocatedAmount:100,overlapMode:'additional',reason:'Genuinely additional authority'},integrityAuth(f));assert.equal(added.ok,true,added.message);
 assert.equal(added.projection.effectivePaymentAuthority,200);assert.equal(added.projection.effectiveRecognisedAuthority,300);assert.equal(added.projection.substitutions.length,0);
 const pa=added.projection.allocations.find(x=>x.sourceType==='payment_authority'),formal=added.projection.allocations.find(x=>x.commercialEventId===id);
 const replaced=await authRepo().appendSubstitution(f.ids.client,a.va,{successorAllocationId:formal.id,predecessorAllocationId:pa.id,substitutedAmount:100,reason:'Explicitly formalise previously certified liability'},integrityAuth(f));assert.equal(replaced.ok,true,replaced.message);assert.equal(replaced.projection.effectivePaymentAuthority,100);assert.equal(replaced.projection.effectiveRecognisedAuthority,200);
 const reversed=await authRepo().reverseAllocation(f.ids.client,a.va,formal.id,{reason:'Cannot silently remove formalised PA'},integrityAuth(f));assert.equal(reversed.status,409);assert.match(reversed.message,/unwind/);
 const unchanged=await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f));assert.equal(unchanged.effectiveRecognisedAuthority,200);assert.equal(unchanged.substitutions.length,1);
});

test('signed partial support uses only new source capacity beyond frozen support, with no duplicated PA',async t=>{
 if(!isDbConfigured())return t.skip();for(const sign of [1,-1]){
  const f=await seed('SIGNED-LATE-SUPPORT-'+sign),a=await addVaAssessment(f,sign*200),first=await ce(f,sign*100),lateId='late-'+randomUUID(),supportId=randomUUID();
  const allocated=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:first,allocatedAmount:sign*100,reason:'Initial partial authority'},integrityAuth(f));assert.equal(allocated.ok,true,allocated.message);
  const input=body(f,{cashAmount:(1000+sign*200)*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:sign*50,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Only the remaining unsupported expenditure',basis:'Partial signed support',supportUsages:[{allocationId:supportId,amount:sign*50}]}]});
  const result=await repository.approveSubmittedCertificate(f.ids.client,input,f.auth,{afterLock:async({db})=>{
   // Fixture: authority becomes available after the immutable classification was
   // frozen but before the decision. Production writers use the same fence.
   await db.query(`INSERT INTO commercial_events(id,client_id,development_id,package_id,order_key,event_number,event_type,category,responsibility,description,value,status) SELECT $3,client_id,development_id,id,order_key,$3,'variation','scope','client','Late partial authority',$4,'approved' FROM packages WHERE client_id=$1 AND id=$2`,[f.ids.client,f.ids.package,lateId,sign*50]);
   await db.query(`INSERT INTO package_variation_account_authority_allocations(id,client_id,development_id,package_id,variation_account_item_id,source_type,commercial_event_id,signed_allocated_amount,reason,source_status_snapshot,source_value_snapshot,source_reference_snapshot,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name) VALUES($1,$2,$3,$4,$5,'commercial_event',$6,$7,'Late authority','approved',$7,'Late CE',$8,$9,$10,'Approver')`,[supportId,f.ids.client,f.ids.development,f.ids.package,a.va,lateId,sign*50,f.ids.user,f.ids.membership,f.auth.providerUserId]);
  }});assert.equal(result.ok,true,result.message);
  const decision=(await pool.query('SELECT * FROM payment_authority_decision_lines WHERE decision_id=$1',[result.decisionId])).rows[0];assert.equal(Number(decision.signed_existing_support),sign*50);assert.equal(Number(decision.signed_new_commercial_authority),sign*50);
  const frozen=(await pool.query('SELECT source_authority_snapshot FROM package_variation_account_certificate_assessments WHERE id=$1',[a.assessment])).rows[0].source_authority_snapshot;assert.equal(frozen.priorAuthority,sign*100);assert.equal(frozen.unapprovedAmount,sign*100);
  await nextIntegrityCertificate(f,2);await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=$2,current_contractor_value=$2 WHERE id=$1',[a.va,sign*400]);
  await pool.query("UPDATE package_payment_certificates SET status='submitted',submitted_at=NOW(),submitted_by='QS',payload=jsonb_set(payload,'{commercialLines}',$2::jsonb) WHERE id=$1",[f.ids.certificate,JSON.stringify([{id:randomUUID(),commercialEventId:lateId,lineType:'valueInclusion',amountThisCertificate:sign*50,description:'Late partial authority'}])]);
  const reuse=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:sign*50*1.14}),f.auth);assert.equal(reuse.ok,false,'Late support must also consume the source against later direct certification');assert.match(reuse.message,/remaining|authority/i);
 }
});

test('real variation-only repository path records application once, submits and locks governed 6200 assessment',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('VARIATION-ONLY-REAL'),a=await addVaAssessment(f,6200),auth=integrityAuth(f);
 await pool.query('DELETE FROM package_order_matrices WHERE client_id=$1 AND package_id=$2',[f.ids.client,f.ids.package]);
 await pool.query("UPDATE package_payment_certificates SET status='draft',payload=jsonb_set(payload,'{progress}','{}') WHERE id=$1",[f.ids.certificate]);
 await pool.query("UPDATE purchase_orders SET payload=jsonb_set(payload,'{vatRateDefault}','0') WHERE client_id=$1",[f.ids.client]);
 const application=await require('../services/paymentApplicationRepository').createApplication(f.ids.client,f.ids.package,{certificateId:f.ids.certificate,applicationReference:'Overall application',receivedAt:'2026-09-29',applicationBasis:'current_period_gross',currentPeriodGrossClaimed:8500},{actor:auth.displayName,auth});assert.equal(application.ok,true,application.message);
 const certs=require('../services/paymentCertificateRepository');
 const confirmed=await certs.patchCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2,zeroOrderedWorksConfirmed:true},{actor:auth.displayName,auth});assert.equal(confirmed.ok,true,confirmed.message);
 const submitted=await certs.submitCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:3},{actor:auth.displayName,auth});assert.equal(submitted.ok,true,submitted.message);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{certificateVersion:4,cashAmount:5890,lines:[{assessmentId:a.assessment,newCommercialAuthority:6200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified completed variation',basis:'Current certificate',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
 const c=(await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0];
 assert.equal(c.status,'locked');assert.equal(Number(c.gross_value),6200);assert.equal(Number(c.matrix_gross),0);assert.equal(Number(c.retention),310);assert.equal(Number(c.net_value),5890);
 assert.equal(c.payload.lockedApplicationSnapshot.comparison.applicationCurrentGross,8500);assert.equal(c.payload.lockedApplicationSnapshot.comparison.difference,-2300);
});

test('CE-to-VA creation takes package fence before the CE row',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('LOCK-ORDER-CE'),id=await ce(f,1000,'submitted');await pool.query("UPDATE commercial_events SET cost_code='4330' WHERE id=$1",[id]);
 const blocker=await pool.connect();let pending;
 try{await blocker.query('BEGIN');await integ().lockPackage(blocker,f.ids.client,f.ids.package);
   pending=vaRepo().createFromSubmittedCommercialEvent(f.ids.client,id,{qsForecast:1000,reason:'Assess submitted change'},integrityAuth(f));
   await new Promise(resolve=>setTimeout(resolve,60));
   await blocker.query('SELECT id FROM commercial_events WHERE client_id=$1 AND id=$2 FOR UPDATE NOWAIT',[f.ids.client,id]);
   await blocker.query('COMMIT');const result=await pending;assert.equal(result.ok,true,result.message);
 }finally{await blocker.query('ROLLBACK');blocker.release();if(pending)await pending.catch(()=>{});}
});

const R='../services/';
const vaRepo=()=>require(R+'variationAccountRepository'),authRepo=()=>require(R+'variationAccountAuthorityRepository'),assessRepo=()=>require(R+'variationAccountCertificateAssessmentRepository'),integ=()=>require(R+'variationCertificationIntegrity');
const log=(...a)=>console.log('[CHALLENGE]',...a);
async function submit(f){await pool.query("UPDATE package_payment_certificates SET status='submitted',submitted_at=NOW(),submitted_by='QS' WHERE id=$1",[f.ids.certificate]);}
async function ce(f,value,status='approved'){const id='chal-ce-'+randomUUID();await pool.query(`INSERT INTO commercial_events(id,client_id,development_id,package_id,order_key,event_number,event_type,category,responsibility,description,value,status) SELECT $3,client_id,development_id,id,order_key,$3,'variation','scope','client','Challenge CE',$4,$5 FROM packages WHERE client_id=$1 AND id=$2`,[f.ids.client,f.ids.package,id,value,status]);return id;}

test('CHALLENGE C1: formal VO support cannot be drawn again after classification already consumed it',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C1'),a=await addVaAssessment(f,8000);
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=12000,current_contractor_value=15000 WHERE id=$1',[a.va]);
 const vo=await integrityVo(f,a.va,8000);const alloc=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:8000,reason:'Formal VO'},integrityAuth(f));assert.equal(alloc.ok,true,alloc.message);
 const voAlloc=alloc.projection.allocations.find(x=>x.sourceType==='variation_order_line');
 const c1=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:9000*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:0,basis:'Issued VO',supportUsages:[]}]}),f.auth);assert.equal(c1.ok,true,c1.message);
 await nextIntegrityCertificate(f,2);const s=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:4000,basis:'Further work beyond VO'},integrityAuth(f));assert.equal(s.ok,true,s.message);assert.equal(s.assessment.previousCertified,8000);await submit(f);
 const c2=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:4000*1.14,lines:[{assessmentId:s.assessment.id,newCommercialAuthority:0,exceptionalAuthorityDecision:'approve',basis:'Claim VO support again',supportUsages:[{allocationId:voAlloc.id,amount:4000}]}]}),f.auth);
 log('C1 second-cert approval using £4,000 of an already-consumed £8,000 VO:',c2.ok?'ACCEPTED':'rejected',c2.message||'');
 if(c2.ok){const u=(await pool.query('SELECT COALESCE(SUM(signed_applied_amount),0) n FROM payment_authority_support_usages WHERE client_id=$1',[f.ids.client])).rows[0];const l=(await pool.query('SELECT signed_new_commercial_authority n FROM payment_authority_decision_lines WHERE decision_id=$1',[c2.decisionId])).rows[0];log('C1 support usage recorded £',u.n,'; new PA £',l.n,'; cumulative certified £12,000 against £8,000 formal + £0 PA');}
 assert.equal(c2.ok,false,'Formal VO authority was reused beyond its £8,000 value');
});

test('CHALLENGE C2: legitimate split CE allocation across two VA items does not block assessment readiness',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C2'),a=await addVaAssessment(f,200,'VA-A'),b=await addVaAssessment(f,300,'VA-B');
 const id=await ce(f,1000);
 const r1=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:id,allocatedAmount:600,reason:'Part of CE'},integrityAuth(f));
 const r2=await authRepo().allocateAuthority(f.ids.client,b.va,{sourceType:'commercial_event',sourceId:id,allocatedAmount:400,reason:'Rest of CE'},integrityAuth(f));
 log('C2 split allocation accepted by allocateAuthority:',r1.ok,r2.ok);assert.equal(r1.ok&&r2.ok,true);
 let readiness;try{readiness=await assessRepo().listReadiness(f.ids.client,f.ids.package,f.ids.certificate,integrityAuth(f));}catch(e){readiness={ok:false,message:e.message};}
 log('C2 listReadiness for the certificate:',readiness.ok?'ok':'FAILED',readiness.message||'');
 const approval=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1500*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:0,basis:'CE',supportUsages:[]},{assessmentId:b.assessment,newCommercialAuthority:0,basis:'CE',supportUsages:[]}]}),f.auth).catch(e=>({ok:false,message:e.message}));
 log('C2 approval of both assessments:',approval.ok?'ok':'FAILED',approval.message||'');
 assert.equal(readiness.ok,true,'Readiness list blocked by split CE');assert.equal(approval.ok,true,'Approval blocked by split CE');
});

test('CHALLENGE C2b: a CE mis-allocated, reversed, then correctly allocated is not permanently ambiguous',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C2B'),a=await addVaAssessment(f,200,'VA-WRONG'),b=await addVaAssessment(f,300,'VA-RIGHT');
 await pool.query("UPDATE package_variation_account_certificate_assessments SET status='withdrawn' WHERE id=$1",[a.assessment]);
 const id=await ce(f,1000);const wrong=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:id,allocatedAmount:1000,reason:'Mistake'},integrityAuth(f));assert.equal(wrong.ok,true,wrong.message);
 const wa=wrong.projection.allocations.find(x=>x.sourceType==='commercial_event');const rev=await authRepo().reverseAllocation(f.ids.client,a.va,wa.id,{reason:'Wrong VA'},integrityAuth(f));assert.equal(rev.ok,true,rev.message);
 const right=await authRepo().allocateAuthority(f.ids.client,b.va,{sourceType:'commercial_event',sourceId:id,allocatedAmount:1000,reason:'Correct VA'},integrityAuth(f));assert.equal(right.ok,true,right.message);
 const approval=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1300*1.14,lines:[{assessmentId:b.assessment,newCommercialAuthority:0,basis:'CE',supportUsages:[]}]}),f.auth).catch(e=>({ok:false,message:e.message}));
 log('C2b approval after corrected allocation:',approval.ok?'ok':'FAILED',approval.message||'');assert.equal(approval.ok,true);
});

test('CHALLENGE C3: reversing formal authority that absorbed Payment Authority restores the PA recognition',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C3'),a=await addVaAssessment(f,5000);
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=10000 WHERE id=$1',[a.va]);
 const c1=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6000*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Current expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(c1.ok,true,c1.message);
 const vo=await integrityVo(f,a.va,8000);const al=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:8000,reason:'Formal',...(await replacementInput(f,a.va,8000))},integrityAuth(f));assert.equal(al.ok,true,al.message);
 log('C3 after VO: PA',al.projection.effectivePaymentAuthority,'VO',al.projection.effectiveVoAuthority,'recognised',al.projection.effectiveRecognisedAuthority);
 const voAlloc=al.projection.allocations.find(x=>x.sourceType==='variation_order_line');const rev=await authRepo().reverseAllocation(f.ids.client,a.va,voAlloc.id,{reason:'Allocated to wrong VA'},integrityAuth(f));
 log('C3 reverse VO allocation:',rev.ok?'accepted':'rejected',rev.message||'');
 const p=await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f));log('C3 after reversal: PA',p.effectivePaymentAuthority,'VO',p.effectiveVoAuthority,'recognised',p.effectiveRecognisedAuthority,'(certified £5,000 under governed PA)');
 const pr=await repository.reverseDecision(f.ids.client,c1.decisionId,{reason:'Try unwind',idempotencyKey:randomUUID()},integrityAuth(f));log('C3 PA decision reversal:',pr.status,pr.message||'');
 assert.ok(!rev.ok||p.effectiveRecognisedAuthority===5000,'Governed PA recognition lost after successor reversal');
});

test('CHALLENGE C4: multi-line VO superseded after partial certification remains viewable',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C4');
 const mk=async(number,supersedes)=>{const row=(await pool.query(`INSERT INTO variation_orders(client_id,development_id,package_id,order_key,source_po_number,supplier_id,variation_order_number,description,status,approved_at,issued_at,supersedes_id) SELECT p.client_id,p.development_id,p.id,p.order_key,ppo.po_number,p.supplier_id,$3,'Two-line VO','issued',NOW(),NOW(),$4 FROM packages p JOIN package_purchase_orders ppo ON ppo.client_id=p.client_id AND ppo.package_id=p.id WHERE p.client_id=$1 AND p.id=$2 LIMIT 1 RETURNING *`,[f.ids.client,f.ids.package,number,supersedes])).rows[0];const lines=[];for(const [n,v] of [[1,3000],[2,2000]])lines.push((await pool.query("INSERT INTO variation_order_lines(client_id,variation_order_id,line_number,cost_code,description,net_value) VALUES($1,$2,$3,'4330','Line',$4) RETURNING *",[f.ids.client,row.id,n,v])).rows[0]);return {row,lines};};
 const old=await mk('VO-OLD-'+randomUUID().slice(0,6),null);
 const odoc=await require(R+'variationOrderRepository').loadVariationOrder(f.ids.client,old.row.id);
 await pool.query("UPDATE package_payment_certificates SET payload=jsonb_set(payload,'{commercialLines}',$2::jsonb) WHERE id=$1",[f.ids.certificate,JSON.stringify([{id:randomUUID(),sourceType:'variationOrder',variationOrderId:old.row.id,variationOrderLineId:old.lines[0].id,lineType:'valueInclusion',amountThisCertificate:1000,description:'Line',sourceValue:3000,sourcePreviouslyCertified:0,sourceRemainingAtAdd:3000,sourceReference:odoc.displayReference,sourcePoNumber:odoc.sourcePoNumber,sourceCostCode:'4330'}])]);
 const ap=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:2000*1.14}),f.auth);log('C4 cert1 approval (VO line 1 £1,000):',ap.ok,ap.message||'');assert.equal(ap.ok,true,ap.message);
 const revised=await mk('VO-REV-'+randomUUID().slice(0,6),old.row.id);
 let doc;try{doc=await require(R+'variationOrderRepository').loadVariationOrder(f.ids.client,revised.row.id);}catch(e){doc={error:e.message};}
 log('C4 loadVariationOrder(revised two-line VO):',doc.error?'FAILED '+doc.error:'ok');
 let list;try{list=await require(R+'variationOrderRepository').listCertificateReadyVariationOrderLines(f.ids.client,f.ids.package);}catch(e){list={error:e.message};}
 log('C4 certificate-ready VO list for package:',list.error?'FAILED '+list.error:'ok');
 assert.ok(!doc.error,'Revised VO cannot even be viewed');assert.ok(!list.error,'A single ambiguous source must not block the package list');
 assert.match(doc.lines[0].certificationConflict,/explicit line attribution/);
 assert.equal(doc.lines[0].remainingCertifiableValue,0);
 const unrelated=await mk('VO-OTHER-'+randomUUID().slice(0,6),null);
 let historyReads=0;const reader={query:(sql,params)=>{if(/FROM package_payment_certificates.*status='locked'/.test(sql))historyReads++;return pool.query(sql,params);}};
 const readable=await require(R+'variationOrderRepository').listCertificateReadyVariationOrderLines(f.ids.client,f.ids.package,reader);assert.equal(historyReads,1,'One frozen-history load is shared across the package VO list');
 assert.ok(readable.find(l=>l.variationOrderLineId===unrelated.lines[0].id).eligible);
 const positions=await integ().loadPositions(pool,f.ids.client,f.ids.package);assert.throws(()=>positions.assertPosition('vo',revised.lines[0].id),/explicit line attribution/);
});

test('CHALLENGE C5: two additive CEs on one VA can each be certified to their own value',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C5'),a=await addVaAssessment(f,1);
 await pool.query("UPDATE package_variation_account_certificate_assessments SET status='withdrawn' WHERE id=$1",[a.assessment]);await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=8000 WHERE id=$1',[a.va]);
 const ce1=await ce(f,3000),ce2=await ce(f,5000);
 for(const [id,v] of [[ce1,3000],[ce2,5000]]){const r=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:id,allocatedAmount:v,reason:'Additional'},integrityAuth(f));assert.equal(r.ok,true,r.message);}
 await pool.query("UPDATE package_payment_certificates SET payload=jsonb_set(payload,'{commercialLines}',$2::jsonb) WHERE id=$1",[f.ids.certificate,JSON.stringify([{id:randomUUID(),commercialEventId:ce1,lineType:'valueInclusion',amountThisCertificate:3000,description:'CE1'}])]);
 const ap=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:4000*1.14}),f.auth);log('C5 cert1 approval (CE1 £3,000):',ap.ok,ap.message||'');assert.equal(ap.ok,true,ap.message);
 const cert2=await nextIntegrityCertificate(f,2);cert2.payload={commercialLines:[{id:randomUUID(),commercialEventId:ce2,lineType:'valueInclusion',amountThisCertificate:5000}]};
 const positions=await integ().loadPositions(pool,f.ids.client,f.ids.package);log('C5 CE2 (£5,000) previouslyCertified seen by shared position: £',positions.position('ce',ce2).previousCertified);
 let err=null;try{await integ().validateCertificate(pool,f.ids.client,f.ids.package,cert2,[]);}catch(e){err=e.message;}
 log('C5 certify CE2 £5,000 after CE1 £3,000:',err?'REJECTED '+err:'ok');assert.equal(err,null);
});

test('N1 repeated partial/full credit cycles, signed omissions and immutable PA provenance',async t=>{
 if(!isDbConfigured())return t.skip();for(const sign of [1,-1]){
  const f=await seed('CREDIT-CYCLES-'+sign),a=await addVaAssessment(f,sign*5000);
  if(sign<0){
   await pool.query("UPDATE package_order_matrices SET committed_value=20000,payload=jsonb_set(payload,'{plots,0,values}','[20000]') WHERE client_id=$1 AND package_id=$2",[f.ids.client,f.ids.package]);
   await pool.query("UPDATE purchase_orders SET payload=jsonb_set(jsonb_set(jsonb_set(payload,'{subtotal}','20000'),'{totals,net}','20000'),'{items,0,amount}','20000') WHERE client_id=$1",[f.ids.client]);
  }
  await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=$2,current_contractor_value=$3 WHERE id=$1',[a.va,sign*8000,sign*10000]);
  const first=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:((sign<0?20000:1000)+sign*5000)*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:sign*5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified original expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(first.ok,true,first.message);
  const original=(await pool.query('SELECT * FROM payment_authority_decisions WHERE id=$1',[first.decisionId])).rows[0];
  for(const [index,value] of [-2000,2000,-5000,5000,-1000,1000].entries()){
   await nextIntegrityCertificate(f,index+2);const current=sign*value;
   const saved=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:current,basis:'Audited credit/reassessment cycle'},integrityAuth(f));assert.equal(saved.ok,true,saved.message);await submit(f);
   const newAuthority=value>0?current:0,input=body(f,{cashAmount:current*1.14,lines:[{assessmentId:saved.assessment.id,newCommercialAuthority:newAuthority,...(newAuthority?{exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Fresh current expenditure only'}:{}),basis:'Credit or fresh assessment',supportUsages:[]}]});
   const results=value===-2000?await Promise.all([repository.approveSubmittedCertificate(f.ids.client,input,f.auth),repository.approveSubmittedCertificate(f.ids.client,{...input,idempotencyKey:randomUUID()},f.auth)]):[await repository.approveSubmittedCertificate(f.ids.client,input,f.auth)];
   const result=results.find(r=>r.ok);assert.ok(result,JSON.stringify(results));if(results.length===2)assert.equal(results.filter(r=>r.ok).length,1,'Competing approvals must not retire twice');
   const replay=await repository.approveSubmittedCertificate(f.ids.client,{...input,idempotencyKey:(await pool.query('SELECT idempotency_key FROM payment_authority_decisions WHERE id=$1',[result.decisionId])).rows[0].idempotency_key},f.auth);assert.equal(replay.idempotent,true);
   const expected=sign*(value<0?5000+value:5000)||0;assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,expected);
   const line=(await pool.query('SELECT * FROM payment_authority_decision_lines WHERE decision_id=$1',[result.decisionId])).rows[0];assert.equal(Number(line.signed_new_commercial_authority),newAuthority);
  }
  assert.deepEqual((await pool.query('SELECT * FROM payment_authority_decisions WHERE id=$1',[first.decisionId])).rows[0],original);
  const audit=(await pool.query("SELECT detail FROM package_variation_account_authority_audit WHERE client_id=$1 AND action='credit_retired'",[f.ids.client])).rows;assert.equal(audit.length,4,'Full credit can retire two remaining grants');assert.ok(audit.every(r=>r.detail.cashReversal===false));
 }
});

test('governed explicit formal-credit attribution preserves PA; unattributed mixed credit is PA-first',async t=>{
 if(!isDbConfigured())return t.skip();for(const explicit of [true,false]){
  const f=await seed('CREDIT-ATTRIBUTION-'+explicit),a=await addVaAssessment(f,5000),event=await ce(f,3000),auth=integrityAuth(f);
  const allocation=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'commercial_event',sourceId:event,allocatedAmount:3000,reason:'Additional formal scope'},auth);assert.equal(allocation.ok,true,allocation.message);const formal=allocation.projection.allocations.find(x=>x.commercialEventId===event);
  const first=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:2000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Unsupported balance only',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(first.ok,true,first.message);
  await nextIntegrityCertificate(f,2);
  const invalid=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-1000,basis:'Foreign source is invalid',creditAttribution:[{assessmentId:randomUUID(),amount:-1000}]},auth);assert.equal(invalid.status,409);
  const credit=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-1000,basis:'Correct original formal expenditure',...(explicit?{creditAttribution:[{assessmentId:a.assessment,allocationId:formal.id,amount:-1000}]}:{})},auth);assert.equal(credit.ok,true,credit.message);await submit(f);
  const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:-1140,lines:[{assessmentId:credit.assessment.id,newCommercialAuthority:0,basis:'Approved correction',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
  const p=await authRepo().getProjection(f.ids.client,a.va,auth);assert.equal(p.effectivePaymentAuthority,explicit?2000:1000);assert.equal(p.effectiveCeAuthority,3000);
  const frozen=(await pool.query('SELECT source_authority_snapshot FROM package_variation_account_certificate_assessments WHERE id=$1',[credit.assessment.id])).rows[0].source_authority_snapshot;if(explicit)assert.equal(frozen.authorityClassification.creditAttribution[0].allocationId,formal.id);
  if(!explicit){
   const current=(await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0],line=(await pool.query('SELECT * FROM payment_authority_decision_lines WHERE decision_id=$1',[approved.decisionId])).rows[0],retired=p.allocations.find(x=>x.allocationKind==='credit_retirement');
   await assert.rejects(require('../services/paymentAuthorityCreditRetirement').persistCreditRetirements(pool,f.ids.client,current,{id:credit.assessment.id,variation_account_item_id:a.va},[{originalAllocationId:retired.reversesAllocationId,amount:-5000,originalAssessmentId:a.assessment}],'Invalid excess credit',auth),/retirement|effective/i);
   await assert.rejects(pool.query('UPDATE package_variation_account_authority_allocations SET reason=$2 WHERE id=$1',[retired.id,'Rewrite']),/append-only/i);
   const reversed=await repository.reverseDecision(f.ids.client,first.decisionId,{reason:'Cannot mix credit retirement with cash reversal',idempotencyKey:randomUUID()},auth);assert.equal(reversed.status,409);assert.match(reversed.message,/credit retirement/);
  }
  await nextIntegrityCertificate(f,3);const next=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:1000,basis:'Reassessed expenditure'},auth);assert.equal(next.ok,true,next.message);await submit(f);
  const fresh=explicit?0:1000,result=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1140,lines:[{assessmentId:next.assessment.id,newCommercialAuthority:fresh,...(fresh?{exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Fresh current exceptional expenditure'}:{}),basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(result.ok,true,result.message);
  assert.equal((await authRepo().getProjection(f.ids.client,a.va,auth)).effectivePaymentAuthority,2000);
 }
});

test('credit after partial/full formalisation retires only effective PA and preserves VO commitment',async t=>{
 if(!isDbConfigured())return t.skip();for(const formalAmount of [4000,8000]){
  const f=await seed('CREDIT-FORMAL-'+formalAmount),a=await addVaAssessment(f,5000);await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=10000,current_contractor_value=10000 WHERE id=$1',[a.va]);
  const first=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Original verified expenditure',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(first.ok,true,first.message);
  const vo=await integrityVo(f,a.va,formalAmount),formal=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:formalAmount,reason:'Explicit formalisation',...(await replacementInput(f,a.va,formalAmount))},integrityAuth(f));assert.equal(formal.ok,true,formal.message);
  await nextIntegrityCertificate(f,2);const credit=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-2000,basis:'Correction against previous expenditure'},integrityAuth(f));assert.equal(credit.ok,true,credit.message);await submit(f);
  const result=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:-2280,lines:[{assessmentId:credit.assessment.id,newCommercialAuthority:0,basis:'Credit',supportUsages:[]}]}),f.auth);assert.equal(result.ok,true,result.message);
  const projection=await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f));assert.equal(projection.effectivePaymentAuthority,0);assert.equal(projection.effectiveVoAuthority,formalAmount);
  const retired=Number((await pool.query("SELECT COALESCE(SUM(ABS(signed_allocated_amount)),0) amount FROM package_variation_account_authority_allocations WHERE client_id=$1 AND allocation_kind='credit_retirement'",[f.ids.client])).rows[0].amount);assert.equal(retired,formalAmount===4000?1000:0);
  const scope=(await require('../services/packageRepository').findPackageById(f.ids.client,f.ids.package)).commercialPosition;assert.equal(scope.ready,true,JSON.stringify(scope.issues));assert.equal(scope.approvedCertification,4000);assert.equal(scope.formalScopeCertification,4000);assert.equal(scope.additionalVariationCertification,0);assert.equal(scope.remainingFormalContract,formalAmount-3000);

  await nextIntegrityCertificate(f,3);const current=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:2000,basis:'Reassess completed expenditure'},integrityAuth(f));assert.equal(current.ok,true,current.message);await submit(f);
  const needed=formalAmount===4000?1000:0,approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:2280,lines:[{assessmentId:current.assessment.id,newCommercialAuthority:needed,...(needed?{exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Only expenditure exceeding formal authority'}:{}),basis:'Current assessment',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
  assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,needed);
 }
});

test('N1 credit retirement: repeated certification recognises 5000 PA, never 7000',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C6'),a=await addVaAssessment(f,5000);
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=10000 WHERE id=$1',[a.va]);
 const c1=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6000*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Current',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(c1.ok,true,c1.message);
 await nextIntegrityCertificate(f,2);const cr=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-2000,basis:'Over-assessed'},integrityAuth(f));assert.equal(cr.ok,true,cr.message);await submit(f);
 const c2=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:-2000*1.14,lines:[{assessmentId:cr.assessment.id,newCommercialAuthority:0,basis:'Credit',supportUsages:[]}]}),f.auth);assert.equal(c2.ok,true,c2.message);
 await nextIntegrityCertificate(f,3);const up=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:2000,basis:'Work re-done'},integrityAuth(f));assert.equal(up.ok,true,up.message);await submit(f);
 const map=await require(R+'variationAccountCertificateAuthority').loadVariationAssessmentAuthority(f.ids.client,f.ids.package,f.ids.certificate,[up.assessment]);
 log('C6 cert3 +£2,000 after £5,000 PA and −£2,000 credit: unapproved £',map.get(up.assessment.id).unapprovedAmount);
 const c3=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:2000*1.14,lines:[{assessmentId:up.assessment.id,newCommercialAuthority:2000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Re-done',basis:'Re-done',supportUsages:[]}]}),f.auth);log('C6 cert3 approval',c3.ok,c3.message||'');
 const p=await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f));log('C6 effective PA £',p.effectivePaymentAuthority,'vs cumulative certified £5,000');
 assert.equal(p.effectivePaymentAuthority,5000,'Credit retirement must prevent recognised PA overstatement');
 assert.equal(c3.ok,true,c3.message);
});

// Maintained equivalents of the independent XREV1/XREV5 lifecycle challenges.
async function originalRetirementFixture(label){
 const f=await seed(label),a=await addVaAssessment(f,5000);
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000,current_contractor_value=10000 WHERE id=$1',[a.va]);
 const original=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Original governed expenditure',basis:'Original',supportUsages:[]}]}),f.auth);
 assert.equal(original.ok,true,original.message);await nextIntegrityCertificate(f,2);
 const credit=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-2000,basis:'Correction of earlier expenditure'},integrityAuth(f));assert.equal(credit.ok,true,credit.message);
 return {f,a,credit,original};
}
const retirementRows=async f=>(await pool.query("SELECT * FROM package_variation_account_authority_allocations WHERE client_id=$1 AND allocation_kind='credit_retirement'",[f.ids.client])).rows;

test('XREV1: lock-only credit retires PA before delayed cash approval, with replay and concurrency protection',async t=>{
 if(!isDbConfigured())return t.skip();const {f,a,credit}=await originalRetirementFixture('XREV1');await submit(f);
 const certs=require('../services/paymentCertificateRepository'),lockAuth={...f.auth,permissions:[PERMISSIONS.CERTIFICATE_LOCK]};
 const outcomes=await Promise.all([1,2].map(()=>certs.approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:f.auth.displayName,auth:lockAuth})));
 assert.equal(outcomes.filter(r=>r.ok).length,1);assert.equal(outcomes.find(r=>!r.ok).status,409);
 assert.equal((await counts(f.ids.certificate)).decisions,0,'Lock cannot invent cash authority');
 assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,3000);
 const evidence=await require('../services/variationAccountRepository').getItem(f.ids.client,a.va,integrityAuth(f));const retirementEvidence=evidence.authority.allocations.find(a=>a.allocationKind==='credit_retirement');assert.equal(retirementEvidence.approvalCertificateNumber,1);assert.equal(retirementEvidence.creditCertificateNumber,2);assert.ok(retirementEvidence.decisionId);
 const originalCert=(await pool.query('SELECT id FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND certificate_number=1',[f.ids.client,f.ids.package])).rows[0];const historical=(await require('../services/cumulativeCertificateVariations').read(f.ids.client,f.ids.package,originalCert.id,integrityAuth(f))).rows.find(row=>row.variationAccountItemId===a.va).approvalHistory;assert.equal(historical.grantedAtOriginalApproval,5000);assert.equal(historical.outstandingAtOriginalApproval,0);assert.equal(historical.creditRetirements,-2000);assert.equal(historical.currentLockedCertification,3000);assert.equal(historical.currentVariationOutstanding,0);
 const retired=await retirementRows(f);assert.equal(retired.length,1);assert.equal(retired[0].credit_assessment_id,credit.assessment.id);assert.equal(retired[0].payment_authority_decision_line_id,null);
 const locked=(await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0];
 const decision=body(f,{certificateVersion:locked.version,cashAmount:-2280,lines:[{assessmentId:credit.assessment.id,newCommercialAuthority:0,basis:'Delayed cash decision',supportUsages:[]}]});
 const result=await repository.approveRun(f.ids.client,{idempotencyKey:randomUUID(),decisions:[decision]},f.auth);assert.equal(result.results[0].ok,true,result.results[0].message);
 assert.equal((await retirementRows(f)).length,1,'Cash approval cannot retire twice');
 const replay=await repository.approveRun(f.ids.client,{idempotencyKey:randomUUID(),decisions:[decision]},f.auth);assert.equal(replay.results[0].idempotent,true);
 assert.equal((await retirementRows(f)).length,1);
});

test('XREV5: offsetting zero-net variations retire credit but cannot hide unsupported positive expenditure',async t=>{
 if(!isDbConfigured())return t.skip();const {f,a}=await originalRetirementFixture('XREV5'),positive=await addVaAssessment(f,2000,'VA-OFFSETTING');await submit(f);
 const certs=require('../services/paymentCertificateRepository'),options={actor:f.auth.displayName,auth:f.auth};
 const denied=await certs.approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},options);assert.equal(denied.status,409);assert.match(denied.message,/zero-net.*unsupported/);
 assert.equal((await retirementRows(f)).length,0);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');
 assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,5000);
 const event=await ce(f,2000),formal=await authRepo().allocateAuthority(f.ids.client,positive.va,{sourceType:'commercial_event',sourceId:event,allocatedAmount:2000,reason:'Independent additional formal authority'},integrityAuth(f));assert.equal(formal.ok,true,formal.message);
 const allowed=await certs.approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},options);assert.equal(allowed.ok,true,allowed.message);
 const facts=await counts(f.ids.certificate);assert.equal(Number(facts.certificate.net_value),0);assert.equal(facts.decisions,0);
 assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,3000);
 const p=await authRepo().getProjection(f.ids.client,positive.va,integrityAuth(f));assert.equal(p.effectiveCeAuthority,2000);assert.equal(p.effectivePaymentAuthority,0);
 assert.equal((await retirementRows(f)).length,1);
});

test('lock retirement and certificate evidence roll back together; wrong tenant cannot lock or retire',async t=>{
 if(!isDbConfigured())return t.skip();const {f,a}=await originalRetirementFixture('CREDIT-ROLLBACK');await submit(f);
 const certs=require('../services/paymentCertificateRepository'),db=await pool.connect();
 try{await db.query('BEGIN');const locked=await certs.lockCertificateInTransaction(db,f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:f.auth.displayName,auth:f.auth});assert.equal(locked.ok,true,locked.message);assert.equal((await db.query("SELECT count(*) n FROM package_variation_account_authority_allocations WHERE client_id=$1 AND allocation_kind='credit_retirement'",[f.ids.client])).rows[0].n,'1');await db.query('ROLLBACK');}finally{db.release();}
 assert.equal((await retirementRows(f)).length,0);assert.equal((await counts(f.ids.certificate)).certificate.status,'submitted');assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,5000);
 const other=await seed('CREDIT-OTHER-TENANT'),denied=await certs.approveCertificateForPackage(other.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:other.auth.displayName,auth:other.auth});assert.equal(denied.status,404);assert.equal((await retirementRows(f)).length,0);
});

test('one lock retires multiple variations independently in both signed directions without cash authority',async t=>{
 if(!isDbConfigured())return t.skip();for(const sign of [1,-1]){
  const f=await seed('MULTI-LOCK-'+sign),a=await addVaAssessment(f,sign*5000,'VA-FIRST'),b=await addVaAssessment(f,sign*3000,'VA-SECOND');
  if(sign<0){await pool.query("UPDATE package_order_matrices SET committed_value=20000,payload=jsonb_set(payload,'{plots,0,values}','[20000]') WHERE client_id=$1 AND package_id=$2",[f.ids.client,f.ids.package]);await pool.query("UPDATE purchase_orders SET payload=jsonb_set(jsonb_set(jsonb_set(payload,'{subtotal}','20000'),'{totals,net}','20000'),'{items,0,amount}','20000') WHERE client_id=$1",[f.ids.client]);}
  const first=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:((sign<0?20000:1000)+sign*8000)*1.14,lines:[a,b].map((v,i)=>({assessmentId:v.assessment,newCommercialAuthority:sign*(i?3000:5000),exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Original independent expenditure',basis:'Current',supportUsages:[]}))}),f.auth);assert.equal(first.ok,true,first.message);
  await nextIntegrityCertificate(f,2);for(const [v,amount] of [[a,2000],[b,1000]]){const saved=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:v.va,currentAssessment:-sign*amount,basis:'Signed correction'},integrityAuth(f));assert.equal(saved.ok,true,saved.message);}await submit(f);
  const result=await require('../services/paymentCertificateRepository').approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:f.auth.displayName,auth:f.auth});assert.equal(result.ok,true,result.message);
  assert.equal((await retirementRows(f)).length,2);assert.equal((await counts(f.ids.certificate)).decisions,0);assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,sign*3000);assert.equal((await authRepo().getProjection(f.ids.client,b.va,integrityAuth(f))).effectivePaymentAuthority,sign*2000);
 }
});

test('a credit can lock before original cash authority; later grant against unreconciled earlier expenditure stays held',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CREDIT-BEFORE-ORIGINAL-CASH'),a=await addVaAssessment(f,5000),certs=require('../services/paymentCertificateRepository');
 const originalCertificate=f.ids.certificate,first=await certs.approveCertificateForPackage(f.ids.client,f.ids.package,originalCertificate,{version:2},{actor:f.auth.displayName,auth:f.auth});assert.equal(first.ok,true,first.message);
 await nextIntegrityCertificate(f,2);const credit=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:-2000,basis:'Correct earlier unsupported expenditure'},integrityAuth(f));assert.equal(credit.ok,true,credit.message);await submit(f);
 const locked=await certs.approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:f.auth.displayName,auth:f.auth});assert.equal(locked.ok,true,locked.message);
 const frozen=(await pool.query('SELECT source_authority_snapshot FROM package_variation_account_certificate_assessments WHERE id=$1',[credit.assessment.id])).rows[0].source_authority_snapshot;assert.equal(frozen.authorityClassification.creditOfUnapprovedCertification,-2000);assert.equal((await retirementRows(f)).length,0);assert.equal((await counts(f.ids.certificate)).decisions,0);
 const result=await repository.approveRun(f.ids.client,{idempotencyKey:randomUUID(),decisions:[body(f,{certificateId:originalCertificate,certificateVersion:3,cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Delayed original grant',basis:'Original',supportUsages:[]}]})]},f.auth);
 assert.equal(result.results[0].status,409);assert.match(result.results[0].message,/Later Locked credits/);assert.equal((await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f))).effectivePaymentAuthority,0);
});

test('historical credit without any cash decision is disclosed locally in VA/CVR and blocks only affected certification',async t=>{
 if(!isDbConfigured())return t.skip();const {f,a,credit}=await originalRetirementFixture('HISTORICAL-NO-CASH');
 // A pre-074 locked credit: create frozen legacy fixture evidence once. Do not
 // call the corrected lock routine and then delete or rewrite its evidence.
 const snapshot={id:credit.assessment.id,previousCertified:5000,priorAuthority:-2000,unapprovedAmount:0,authorityClassification:{correctionOfPriorCertification:-2000,effectivePaymentAuthority:5000,supportingSources:[]}};
 await pool.query("UPDATE package_variation_account_certificate_assessments SET status='locked',previous_certified_at_lock=5000,cumulative_certified_at_lock=3000,source_authority_snapshot=$2,locked_at=NOW(),locked_by_user_id=$3 WHERE id=$1",[credit.assessment.id,JSON.stringify(snapshot),f.auth.userId]);
 await pool.query("UPDATE package_payment_certificates SET status='locked',gross_value=-2000,net_value=-2280,matrix_gross=0,commercial_event_gross=-2000,recovery_signed=0,retention=-100,vat=-380,retention_rate=.05,vat_rate=.2,approved_at=NOW(),approved_by='Legacy approver' WHERE id=$1",[f.ids.certificate]);
 assert.equal((await counts(f.ids.certificate)).decisions,0);
 const projection=await authRepo().getProjection(f.ids.client,a.va,integrityAuth(f));assert.equal(projection.historicalCreditExceptions.length,1);assert.equal(projection.historicalCreditExceptions[0].unretiredAmount,2000);
 const diagnostic=require('fs').readFileSync(require('path').join(__dirname,'../scripts/phase2a2_predeployment_readonly.sql'),'utf8').replace(/^\\set.*$/gm,'').replaceAll(":'client_id'",`'${f.ids.client}'`);
 const diagnosticDb=await pool.connect();try{const results=await diagnosticDb.query(diagnostic),review=results.flatMap(r=>r.rows||[]).find(r=>r.assessment_id===credit.assessment.id);assert.ok(review);assert.equal(review.retirement_audit_entries,'0');}finally{await diagnosticDb.query('ROLLBACK');diagnosticDb.release();}
 const facts=await require('../services/cvrVariationExposure').loadVariationExposureFacts(pool,f.ids.client,f.ids.development);const affected=facts.find(v=>v.variationAccountItemId===a.va);assert.equal(affected.ready,false);assert.equal(affected.historicalCreditExceptions.length,1);
 await nextIntegrityCertificate(f,3);const unaffected=await addVaAssessment(f,100,'VA-UNRELATED');assert.deepEqual((await authRepo().getProjection(f.ids.client,unaffected.va,integrityAuth(f))).historicalCreditExceptions,[]);
 const current=await assessRepo().saveAssessment(f.ids.client,f.ids.package,f.ids.certificate,{variationAccountItemId:a.va,currentAssessment:2000,basis:'New expenditure'},integrityAuth(f));assert.equal(current.ok,true,current.message);await submit(f);
 const denied=await require('../services/paymentCertificateRepository').approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:f.auth.displayName,auth:f.auth});assert.equal(denied.status,409);assert.match(denied.message,/Historical Locked credit/);
 assert.equal((await retirementRows(f)).length,0,'No historical backfill');
});

test('CHALLENGE C7: normal VA certification without CE/VO still works and pending forecast is not zero',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C7'),a=await addVaAssessment(f,200);
 await pool.query("UPDATE package_variation_account_items SET current_qs_forecast=NULL,forecast_status='pending' WHERE id=$1",[a.va]);
 const r=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:1200*1.14,lines:[{assessmentId:a.assessment,newCommercialAuthority:200,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Verified',basis:'Current',supportUsages:[]}]}),f.auth);
 log('C7 pending-forecast plain VA approval:',r.ok,r.message||'');assert.equal(r.ok,true,r.message);
});

test('CHALLENGE C8: tenant isolation — another tenant cannot lock or read this package positions',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CHAL-C8'),g=await seed('CHAL-C8-OTHER');await addVaAssessment(f,200);
 assert.equal(await integ().lockPackage(pool,g.ids.client,f.ids.package),undefined);
 const p=await integ().loadPositions(pool,g.ids.client,f.ids.package);assert.equal(p.position('va','anything').item,null);
});

async function cumulativeFixture(label){
 const f=await seed(label);await pool.query("UPDATE package_payment_certificates SET status='draft' WHERE id=$1",[f.ids.certificate]);const auth=integrityAuth(f);
 const app=await require('../services/paymentApplicationRepository').createApplication(f.ids.client,f.ids.package,{certificateId:f.ids.certificate,applicationReference:'One overall application',receivedAt:'2026-09-29',applicationBasis:'current_period_gross',currentPeriodGrossClaimed:8000},{actor:auth.displayName,auth});assert.equal(app.ok,true,app.message);
 return {f,auth,app:app.application,service:require('../services/cumulativeCertificateVariations')};
}
test('Phase 2B transaction creates one pending VA, claim and agreed assessment; replay, conflict and rejection retain evidence',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-CREATE');
 let state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);
 const input={requestId:randomUUID(),applicationId:app.id,expectedToken:state.baseToken,description:'New dayworks, no CE or VO',claimToDate:2000,assessmentToDate:2000,qsAssessedValue:2000};
 // Approved two-section account (11 Dec 2026): unformalised expenditure is released only against an
 // established QS assessed value, recorded in the same transaction through forecast history.
 const ungated=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...input,requestId:randomUUID(),qsAssessedValue:undefined},auth);assert.equal(ungated.status,400);assert.match(ungated.message,/Assess VA-\d+'s overall value before releasing payment/);
 assert.equal((await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows.length,0,'the refused release rolls back the new variation and claim');
 const results=await Promise.all([service.save(f.ids.client,f.ids.package,f.ids.certificate,input,auth),service.save(f.ids.client,f.ids.package,f.ids.certificate,input,auth)]);assert.ok(results.every(r=>r.ok),JSON.stringify(results));assert.equal(results.filter(r=>r.replayed).length,1);
 state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.equal(state.rows.length,1);const row=state.rows[0];assert.equal(row.forecastStatus,'assessed');assert.equal(row.qsForecast,2000);assert.equal(row.valuationBasis,'Agreed as claimed');assert.equal(row.section,'application');assert.equal(row.assessment.currentAssessment,2000);
 assert.equal(Number((await pool.query('SELECT count(*) n FROM package_variation_account_forecast_history WHERE client_id=$1 AND variation_account_item_id=$2',[f.ids.client,row.variationAccountItemId])).rows[0].n),1,'one forecast history record, even with a concurrent replay');assert.equal(row.assessment.basis,'Agreed cumulative application assessment');
 assert.equal(Number((await pool.query('SELECT count(*) n FROM subcontract_payment_applications WHERE client_id=$1',[f.ids.client])).rows[0].n),1,'Stage 1 remains one overall application');
 const changed=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...input,description:'Different payload'},auth);assert.equal(changed.status,409);
 const stale=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...input,requestId:randomUUID(),variationAccountItemId:row.variationAccountItemId,expectedToken:state.baseToken},auth);assert.equal(stale.status,409);
 const rejected={requestId:randomUUID(),applicationId:app.id,variationAccountItemId:row.variationAccountItemId,expectedToken:row.token,claimToDate:2000,assessmentToDate:0,decision:'rejected'};
 assert.equal((await service.save(f.ids.client,f.ids.package,f.ids.certificate,rejected,auth)).status,400,'Material decisions require a reason');
 assert.equal((await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...rejected,requestId:randomUUID(),basis:'Work not evidenced'},auth)).ok,true);
 state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.equal(state.rows[0].assessment.currentAssessment,0);assert.equal(state.rows[0].assessment.decision,'rejected');
 const old=(await pool.query('SELECT count(*) n FROM package_variation_account_certificate_assessment_audit WHERE client_id=$1',[f.ids.client])).rows[0];assert.equal(Number(old.n),2,'One create and one revision, no duplicate assessments on replay');
 const other=await seed('CUMULATIVE-FOREIGN');const isolated=await service.save(other.ids.client,f.ids.package,f.ids.certificate,{...input,requestId:randomUUID()},integrityAuth(other));assert.equal(isolated.status,404);
});
test('Phase 2B claim-only, explicit zero, no draw, rollback and operation permissions remain distinct',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-DECISIONS');let state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);
 const base={applicationId:app.id,expectedToken:state.baseToken,description:'Unassessed application evidence',claimToDate:100};
 const denied=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...base,requestId:randomUUID(),assessmentToDate:100},{...auth,permissions:[PERMISSIONS.VARIATION_ACCOUNT_VIEW,PERMISSIONS.VARIATION_ACCOUNT_CREATE]});assert.equal(denied.status,403);assert.equal((await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows.length,0);
 const invalid=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...base,requestId:randomUUID(),assessmentToDate:101},auth);assert.equal(invalid.status,400);assert.equal((await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows.length,0,'Validation rolls back the VA and claim too');
 const result=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...base,requestId:randomUUID(),assessmentToDate:''},auth);assert.equal(result.ok,true,result.message);
 state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.equal(state.rows[0].assessment,null);
 const r=state.rows[0],saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{applicationId:app.id,variationAccountItemId:r.variationAccountItemId,expectedToken:r.token,requestId:randomUUID(),claimToDate:100,assessmentToDate:0,decision:'no_current_draw',basis:'Not included in this application assessment'},auth);assert.equal(saved.ok,true,saved.message);assert.equal(saved.assessment.decision,'no_current_draw');
 await assessRepo().withdrawAssessment(f.ids.client,f.ids.package,f.ids.certificate,saved.assessment.id,auth);const withdrawn=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];assert.equal(withdrawn.assessment,null);assert.equal(withdrawn.withdrawnDraft,true);
 assert.equal((await pool.query('SELECT status FROM package_variation_account_certificate_assessments WHERE id=$1',[saved.assessment.id])).rows[0].status,'withdrawn');
});
test('Phase 2B Certificate 4: previous 1500, cumulative claim/assessment 8000, current 6500, cumulative package certification 11000',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,service}=await cumulativeFixture('CUMULATIVE-UAT-C4');
 await pool.query("UPDATE package_order_matrices SET committed_value=10000,payload=jsonb_set(payload,'{plots,0,values}','[10000]') WHERE client_id=$1 AND package_id=$2",[f.ids.client,f.ids.package]);
 await pool.query("UPDATE purchase_orders SET payload=jsonb_set(jsonb_set(jsonb_set(payload,'{subtotal}','10000'),'{totals,net}','10000'),'{items,0,amount}','10000') WHERE client_id=$1",[f.ids.client]);
 await pool.query("UPDATE package_payment_certificates SET payload=jsonb_set(payload,'{progress}','{}') WHERE id=$1",[f.ids.certificate]);
 const a=await addVaAssessment(f,2000,'VA-0001'),b=await addVaAssessment(f,1000,'VA-0002'),c=await addVaAssessment(f,1500,'VA-0003');
 await pool.query('UPDATE package_variation_account_items SET current_qs_forecast=8000 WHERE id=$1',[c.va]);
 const originalQuote=(await pool.query(`INSERT INTO package_variation_account_contractor_positions(client_id,variation_account_item_id,contractor_value,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,1500,'Original quotation',1,$3,$4,$5,$6) RETURNING *`,[f.ids.client,c.va,auth.userId,auth.membershipId,auth.providerUserId,auth.displayName])).rows[0];
 const currentApp=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).application;
 const claims=require('../services/applicationVariationRepository');const previousLine=await claims.addLine(f.ids.client,f.ids.package,currentApp.id,{description:'VA-0003 original claim',contractorValue:1500,previousClaim:0,currentClaim:1500,cumulativeClaim:1500},auth);assert.equal(previousLine.ok,true,previousLine.message);await claims.matchLine(f.ids.client,f.ids.package,currentApp.id,previousLine.line.id,c.va,auth);
 await submit(f);const initial=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:5130,lines:[[a,2000],[b,1000],[c,1500]].map(([v,amount])=>({assessmentId:v.assessment,newCommercialAuthority:amount,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Original verified expenditure',basis:'Current',supportUsages:[]}))}),f.auth);assert.equal(initial.ok,true,initial.message);
 await nextIntegrityCertificate(f,4);const app=await require('../services/paymentApplicationRepository').createApplication(f.ids.client,f.ids.package,{certificateId:f.ids.certificate,applicationReference:'Certificate 4 overall application',receivedAt:'2026-09-29',applicationBasis:'current_period_gross',currentPeriodGrossClaimed:6500},{actor:auth.displayName,auth});assert.equal(app.ok,true,app.message);
 let state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);let row=state.rows.find(r=>r.variationAccountItemId===c.va);assert.equal(row.previousCertified,1500);assert.equal(row.previousClaim,1500);
 const input={requestId:randomUUID(),applicationId:app.application.id,variationAccountItemId:c.va,expectedToken:row.token,claimToDate:8000,assessmentToDate:8000,reconcileContractorPosition:true};
 const saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,input,auth);assert.equal(saved.ok,true,saved.message);assert.equal(saved.assessment.currentAssessment,6500);assert.equal(saved.assessment.cumulativeCertified,8000);
 const claimEvidence=(await pool.query('SELECT previous_claim,current_claim,cumulative_claim FROM subcontract_payment_application_variation_lines WHERE id=$1',[saved.claimLineId])).rows[0];assert.deepEqual(Object.values(claimEvidence).map(Number),[1500,6500,8000]);
 assert.equal(Number((await pool.query('SELECT current_period_gross_claimed FROM subcontract_payment_applications WHERE id=$1',[app.application.id])).rows[0].current_period_gross_claimed),6500,'The single overall Stage 1 amount is not rewritten');
 assert.equal((await authRepo().getProjection(f.ids.client,c.va,auth)).effectivePaymentAuthority,1500,'Claim reconciliation grants no new authority');
 assert.equal(Number((await pool.query('SELECT current_contractor_value FROM package_variation_account_items WHERE id=$1',[c.va])).rows[0].current_contractor_value),8000);
 const provenance=(await pool.query('SELECT * FROM package_variation_account_contractor_positions WHERE variation_account_item_id=$1 ORDER BY created_at',[c.va])).rows;assert.ok(provenance.some(r=>Number(r.contractor_value)===8000));
 assert.deepEqual(provenance.find(r=>r.id===originalQuote.id),originalQuote,'Revised payment claim must not rewrite quotation evidence');
 const submitted=await require('../services/paymentCertificateRepository').submitCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:auth.displayName,auth});assert.equal(submitted.ok,true,submitted.message);
 const approved=await repository.approveSubmittedCertificate(f.ids.client,body(f,{certificateVersion:3,cashAmount:7410,lines:[{assessmentId:saved.assessment.id,newCommercialAuthority:6500,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Cumulative verified expenditure above prior certification',basis:'Current',supportUsages:[]}]}),f.auth);assert.equal(approved.ok,true,approved.message);
 const total=Number((await pool.query("SELECT SUM(gross_value) total FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND status='locked'",[f.ids.client,f.ids.package])).rows[0].total);assert.equal(total,11000);
 const live=await require('../services/cvrVariationExposure').loadVariationExposureFacts(pool,f.ids.client,f.ids.development),exposure=require('../services/cvrChangeExposure').buildChangeExposureByCostCode([],live);
 const commitment=Number((await pool.query('SELECT payload FROM purchase_orders WHERE client_id=$1',[f.ids.client])).rows[0].payload.totals.net);
 const forecast=require('../services/cvrCloseFormulas').enrichCvrForecastRow({committed:commitment,certified:total,currentBudget:0,actualCost:0,changeExposure:exposure.totals.get('4330'),changeExposureEvidence:exposure.evidence.get('4330')});assert.equal(commitment,10000);assert.equal(forecast.finalForecast,21000,'Real frozen certification and live VA evidence retain package EFC');assert.equal(forecast.costToComplete,21000,'Accounting CTC deducts ledger actuals/accruals, not certification');assert.equal(forecast.uncommittedForecast,0,'Budget less recognised obligation remains floored at zero');
 const position=(await require('../services/packageCommercialPosition').loadScopePositions(pool,f.ids.client,[{id:f.ids.package,developmentId:f.ids.development,orderKey:f.orderKey}],new Map([[f.ids.package,{originalOrder:10000,approvedUninstructedValue:0,issuedVariationOrderValue:0,currentContract:10000}]]))).get(f.ids.package);
 assert.equal(position.ready,true,JSON.stringify(position.issues));assert.equal(position.approvedCertification,11000);assert.equal(position.formalScopeCertification,0);assert.equal(position.additionalVariationCertification,11000);assert.equal(position.remainingFormalContract,10000);assert.equal(position.packageForecastLiability,21000);assert.equal(position.remainingForecastLiability,10000);
 const packageRead=await require('../services/packageRepository').findPackageById(f.ids.client,f.ids.package);assert.deepEqual(packageRead.commercialPosition,position,'Public package enrichment uses the same governed projection');assert.equal(await require('../services/packageRepository').findPackageById(randomUUID(),f.ids.package),null,'Tenant isolation applies before enrichment');
 const untouched=(await pool.query('SELECT status FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0];assert.equal(untouched.status,'locked');

 state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);row=state.rows.find(r=>r.variationAccountItemId===c.va);assert.equal(row.assessmentToDate,8000);
});

test('Phase 2B formal VO without CE is linked once through the cumulative workflow',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-FORMAL'),vo=await integrityVo(f,null,1000);
 const state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.ok(state.sources.find(s=>s.id==='vo:'+vo.line.id));
 const result=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.id,expectedToken:state.sources.find(s=>s.id==='vo:'+vo.line.id).token,description:'Independent issued VO',claimToDate:1000,assessmentToDate:1000,sourceCandidateId:'vo:'+vo.line.id},auth);assert.equal(result.ok,true,result.message);
 const next=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.equal(next.rows.length,1);assert.equal(next.rows[0].authority.effectiveVoAuthority,1000);assert.equal(next.rows[0].assessment.currentAssessment,1000);assert.equal(next.rows[0].authority.effectivePaymentAuthority,0);
});

test('Phase 2B a partial payment claim does not reduce the quotation or infer final entitlement',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-PARTIAL-CLAIM');
 const created=await require('../services/variationAccountRepository').createItem(f.ids.client,f.ids.package,{description:'Quoted pipework',contractorValue:8500,qsForecast:6200,reason:'Original quotation and independent QS forecast'},auth);assert.equal(created.ok,true,created.message);
 const row=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];
 const saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.id,variationAccountItemId:row.variationAccountItemId,expectedToken:row.token,claimToDate:1500,assessmentToDate:1500},auth);assert.equal(saved.ok,true,saved.message);
 const current=(await pool.query('SELECT current_contractor_value,current_qs_forecast FROM package_variation_account_items WHERE id=$1',[row.variationAccountItemId])).rows[0];assert.equal(Number(current.current_contractor_value),8500);assert.equal(Number(current.current_qs_forecast),6200);assert.equal(saved.assessment.currentAssessment,1500);
});

test('Phase 2B rejection at cumulative zero creates a signed correction and retires PA at lock',async t=>{
 if(!isDbConfigured())return t.skip();const {f,a}=await originalRetirementFixture('CUMULATIVE-REJECT-PRIOR'),auth=integrityAuth(f),service=require('../services/cumulativeCertificateVariations');
 const app=await require('../services/paymentApplicationRepository').createApplication(f.ids.client,f.ids.package,{certificateId:f.ids.certificate,applicationReference:'Credit application',receivedAt:'2026-09-29',applicationBasis:'current_period_gross',currentPeriodGrossClaimed:-5000},{actor:auth.displayName,auth});assert.equal(app.ok,true,app.message);
 const row=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];
 const saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.application.id,variationAccountItemId:a.va,expectedToken:row.token,claimToDate:5000,assessmentToDate:0,decision:'rejected',basis:'Original works rejected after investigation'},auth);assert.equal(saved.ok,true,saved.message);assert.equal(saved.assessment.currentAssessment,-5000);assert.equal(saved.assessment.cumulativeCertified,0);
 await submit(f);const locked=await require('../services/paymentCertificateRepository').approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2},{actor:auth.displayName,auth});assert.equal(locked.ok,true,locked.message);assert.equal((await authRepo().getProjection(f.ids.client,a.va,auth)).effectivePaymentAuthority,0);
 const evidence=(await pool.query('SELECT assessment_decision,status,source_authority_snapshot FROM package_variation_account_certificate_assessments WHERE id=$1',[saved.assessment.id])).rows[0];assert.equal(evidence.assessment_decision,'rejected');assert.equal(evidence.status,'locked');assert.equal(evidence.source_authority_snapshot.decision,'rejected');
});

test('Phase 2B recovery: committed request replay is authoritative, rechecks grants, and identical descriptions can be genuinely new',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-RECOVERY');
 const initial=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth),request={requestId:randomUUID(),applicationId:app.id,expectedToken:initial.baseToken,description:'Same description is not identity',claimToDate:100,assessmentToDate:100,qsAssessedValue:100};
 const committed=await service.save(f.ids.client,f.ids.package,f.ids.certificate,request,auth);assert.equal(committed.ok,true,committed.message);
 // Model a committed response discarded by a gateway. A later independent HTTP
 // request carries exactly the original UUID/payload, not newly generated input.
 const replay=await service.save(f.ids.client,f.ids.package,f.ids.certificate,JSON.parse(JSON.stringify(request)),auth);
 assert.equal(replay.replayed,true);assert.equal(replay.variationAccountItemId,committed.variationAccountItemId);assert.equal(replay.assessment.id,committed.assessment.id);
 const audits=Number((await pool.query('SELECT count(*) n FROM subcontract_payment_application_variation_audit WHERE client_id=$1',[f.ids.client])).rows[0].n);
 await assert.rejects(service.save(f.ids.client,f.ids.package,f.ids.certificate,request,{...auth,permissions:[PERMISSIONS.VARIATION_ACCOUNT_VIEW]}),{status:403});
 const revoked=await service.save(f.ids.client,f.ids.package,f.ids.certificate,request,{...auth,permissions:[PERMISSIONS.VARIATION_ACCOUNT_VIEW,PERMISSIONS.VARIATION_ACCOUNT_CREATE]});assert.equal(revoked.status,403);
 assert.equal(Number((await pool.query('SELECT count(*) n FROM subcontract_payment_application_variation_audit WHERE client_id=$1',[f.ids.client])).rows[0].n),audits);
 const existing=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0],revision={...request,requestId:randomUUID(),variationAccountItemId:existing.variationAccountItemId,expectedToken:existing.token,claimToDate:200,assessmentToDate:200,qsAssessedValue:200,reconcileContractorPosition:true,claimAmendmentReason:'Revised contractor claim evidence'};
 assert.equal((await service.save(f.ids.client,f.ids.package,f.ids.certificate,revision,auth)).ok,true);
 const replayWithoutClaimGrant=await service.save(f.ids.client,f.ids.package,f.ids.certificate,revision,{...auth,permissions:auth.permissions.filter(key=>key!==PERMISSIONS.VARIATION_ACCOUNT_CREATE)});
 assert.equal(replayWithoutClaimGrant.status,403,'Replay must check the original claim mutation grant even though this row now has matching saved claim evidence');
 const second=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...request,requestId:randomUUID()},auth);assert.equal(second.ok,true,second.message);assert.notEqual(second.variationAccountItemId,committed.variationAccountItemId);
 const rows=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.equal(rows.rows.length,2);assert.equal(rows.rows.filter(r=>r.assessment).length,2);
});

test('Phase 2B claim-only revision never turns previous certification into a fresh assessment',async t=>{
 if(!isDbConfigured())return t.skip();const {f,a,credit}=await originalRetirementFixture('CUMULATIVE-CLAIM-ONLY'),auth=integrityAuth(f),service=require('../services/cumulativeCertificateVariations');
 await assessRepo().withdrawAssessment(f.ids.client,f.ids.package,f.ids.certificate,credit.assessment.id,auth);
 const app=await require('../services/paymentApplicationRepository').createApplication(f.ids.client,f.ids.package,{certificateId:f.ids.certificate,applicationReference:'Current claim, not QS decision',receivedAt:'2026-09-29',applicationBasis:'current_period_gross',currentPeriodGrossClaimed:3000},{actor:auth.displayName,auth});assert.equal(app.ok,true,app.message);
 let row=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];assert.equal(row.previousCertified,5000);assert.equal(row.assessmentToDate,null);
 const input={requestId:randomUUID(),applicationId:app.application.id,variationAccountItemId:a.va,expectedToken:row.token,claimToDate:8000};
 const result=await service.save(f.ids.client,f.ids.package,f.ids.certificate,input,auth);assert.equal(result.ok,true,result.message);assert.equal(result.assessment,null);
 row=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];assert.equal(row.claimToDate,8000);assert.equal(row.previousCertified,5000);assert.equal(row.assessment,null);assert.equal(row.assessmentToDate,null);
 const implicit=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...input,requestId:randomUUID(),expectedToken:row.token,assessmentToDate:5000},auth);
 // Product Owner decision 5 (11 Dec 2026): nil this certificate against a larger claim is routine and needs no reason.
 assert.equal(implicit.ok,true,implicit.message);assert.equal(implicit.assessment.currentAssessment,0);assert.equal(implicit.assessment.decision,'no_current_draw');
});

test('Phase 2B multi-line CE/VO review cannot be bypassed using a direct VO candidate',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-MULTILINE');
 const ceId=await ce(f,5000),vo=await integrityVo(f,null,3000);
 await pool.query('UPDATE variation_orders SET normal_source_commercial_event_id=$1 WHERE id=$2',[ceId,vo.row.id]);
 await pool.query('INSERT INTO variation_order_commercial_events(client_id,variation_order_id,commercial_event_id) VALUES($1,$2,$3)',[f.ids.client,vo.row.id,ceId]);
 const second=(await pool.query("INSERT INTO variation_order_lines(client_id,variation_order_id,line_number,cost_code,description,net_value) VALUES($1,$2,2,'4330','Second allocated line',2000) RETURNING *",[f.ids.client,vo.row.id])).rows[0];
 const state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);assert.equal(state.sources.find(s=>s.id==='authority:'+ceId)?.reviewRequired,true);
 for(const id of [vo.line.id,second.id]){assert.ok(!state.sources.some(s=>s.id==='vo:'+id));const saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.id,expectedToken:state.baseToken,sourceCandidateId:'vo:'+id,description:'Bypass attempt',claimToDate:1000,assessmentToDate:1000},auth);assert.equal(saved.status,409);}
 assert.equal((await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows.length,0);
});

test('Phase 2C bound recurring date persists actor evidence and freezes the exact schedule at submission',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth}=await cumulativeFixture('CYCLE-SCHEDULE');
 const terms=require('../services/subcontractTermsRepository'),certs=require('../services/paymentCertificateRepository');
 const family=await terms.createFamily(f.ids.client,{name:'Explicit recurring subcontract',rulesSchemaVersion:2,paymentRules:{...completeTerms.paymentRules,valuationSchedule:{mode:'month_end'}}});
 const published=await terms.publish(f.ids.client,family.version.id);assert.equal(published.ok,true,published.message);
 const po=(await pool.query('SELECT po_number FROM package_purchase_orders WHERE client_id=$1 AND package_id=$2',[f.ids.client,f.ids.package])).rows[0].po_number;
 assert.equal((await terms.confirmLegacy(f.ids.client,po,published.version.id,'Confirmed original agreement')).ok,true);
 const invalid=await certs.patchCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2,valuationMonth:'2028-02',contractualValuationDate:'2028-02-30',valuationOverrideReason:'Agreed exception'},{actor:auth.displayName,auth});assert.equal(invalid.status,400);assert.match(invalid.message,/valid (agreed|calendar)/);assert.equal(Number((await pool.query('SELECT version FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0].version),2,'Invalid cycle rolls back without hiding its validation error');
 const saved=await certs.patchCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:2,valuationMonth:'2028-02'},{actor:auth.displayName,auth});assert.equal(saved.ok,true,saved.message);
 const row=(await pool.query('SELECT * FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0];
 assert.equal(require('../services/paymentCertificateTimetable').dateOnly(row.contractual_valuation_date),'2028-02-29');assert.equal(row.payload.valuationDateEvidence.termsVersionId,published.version.id);assert.equal(row.payload.valuationDateEvidence.recordedBy.userId,auth.userId);
 const denied=await certs.patchCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:3,valuationMonth:'2028-02'},{auth:{...auth,permissions:[]}}).catch(e=>({status:e.status}));assert.equal(denied.status,403);
 const submitted=await certs.submitCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:3},{actor:auth.displayName,auth});assert.equal(submitted.ok,true,submitted.message);
 const snap=(await pool.query("SELECT cycle_inputs,governing_terms_snapshot FROM package_payment_certificate_deadline_snapshots WHERE certificate_id=$1 AND stage='submission' ORDER BY attempt_number DESC LIMIT 1",[f.ids.certificate])).rows[0];assert.deepEqual(snap.cycle_inputs.valuationDateEvidence,row.payload.valuationDateEvidence);assert.equal(snap.governing_terms_snapshot.termsVersionId,published.version.id);
 assert.equal((await certs.patchCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:4,valuationMonth:'2028-03'},{auth})).status,409);
 const locked=await certs.approveCertificateForPackage(f.ids.client,f.ids.package,f.ids.certificate,{version:4},{actor:auth.displayName,auth});assert.equal(locked.ok,true,locked.message);
 const lockedCycle=(await pool.query("SELECT cycle_inputs FROM package_payment_certificate_deadline_snapshots WHERE certificate_id=$1 AND stage='locked' ORDER BY attempt_number DESC LIMIT 1",[f.ids.certificate])).rows[0];assert.deepEqual(lockedCycle.cycle_inputs,snap.cycle_inputs,'Lock copies the submitted cycle evidence rather than deriving dates again');
 const manual=await certs.createCertificateForPackage(f.ids.client,f.ids.package,{valuationMonth:'2028-03',contractualValuationDate:'2028-03-29',valuationOverrideReason:'Authorised agreed exception'},{actor:auth.displayName,auth});assert.equal(manual.ok,true,manual.message);assert.equal(manual.certificate.valuationDateEvidence.basis,'authorised_override');assert.equal(manual.certificate.valuationDateEvidence.reason,'Authorised agreed exception');
 assert.equal((await certs.deleteCertificateForPackage(f.ids.client,f.ids.package,manual.certificate.id,{version:1},{actor:auth.displayName,auth})).ok,true);
 const createOnly={...auth,permissions:[PERMISSIONS.CERTIFICATE_CREATE]};
 const ordinary=await certs.createCertificateForPackage(f.ids.client,f.ids.package,{valuationMonth:'2028-03'},{actor:auth.displayName,auth:createOnly});assert.equal(ordinary.ok,true,ordinary.message);assert.equal(ordinary.certificate.contractualValuationDate,'2028-03-31');assert.equal(ordinary.certificate.valuationDateEvidence.basis,'bound_schedule');assert.equal(ordinary.certificate.valuationDateEvidence.recordedBy.userId,auth.userId);
 const deniedOverride=await certs.createCertificateForPackage(f.ids.client,f.ids.package,{valuationMonth:'2028-04',contractualValuationDate:'2028-04-29',valuationOverrideReason:'Agreed exception'},{auth:createOnly});assert.equal(deniedOverride.status,403);

});

test('Phase 2B predeployment diagnostic executes read-only before 075 and identifies in-flight claim evidence',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CUMULATIVE-DIAGNOSTIC');
 const state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth),saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.id,expectedToken:state.baseToken,description:'Claim requiring deliberate QS decision',claimToDate:100},auth);assert.equal(saved.ok,true,saved.message);
 const unmatched=await require('../services/applicationVariationRepository').addLine(f.ids.client,f.ids.package,app.id,{description:'Unmatched claim',contractorValue:50,previousClaim:0,currentClaim:50,cumulativeClaim:50},auth);assert.equal(unmatched.ok,true,unmatched.message);
 const sql=require('fs').readFileSync(require('path').join(__dirname,'../scripts/phase2b_predeployment_readonly.sql'),'utf8');assert.doesNotMatch(sql,/assessment_decision|workflow_request_id/);
 const db=await pool.connect();try{const results=await db.query(sql.replace(/^\\set.*$/gm,'').replaceAll(":'client_id'",`'${f.ids.client}'`));const rows=results.flatMap(result=>result.rows||[]);assert.ok(rows.some(r=>r.claim_line_id===saved.claimLineId&&r.review_reason==='matched_claim_without_assessment'));assert.ok(rows.some(r=>r.claim_line_id===unmatched.line.id&&r.review_reason==='unmatched_application_claim'));assert.ok(rows.some(r=>r.claim_line_id===saved.claimLineId&&r.review_reason==='prior_claim_evidence_unavailable'));}finally{await db.query('ROLLBACK');db.release();}
 assert.equal((await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0].assessment,null);
});

test('Hosted UAT correction: current claim amendment requires an audited reason and preserves assessment intent',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('UAT-AMEND-CLAIM');
 const initial=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);
 const first=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.id,expectedToken:initial.baseToken,description:'Contractor quote remains separate',contractorReference:'CPH-Q3',claimToDate:8000},auth);assert.equal(first.ok,true,first.message);
 const row=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];assert.equal(row.contractorReference,'CPH-Q3');assert.equal(row.assessment,null);
 const request={requestId:randomUUID(),applicationId:app.id,variationAccountItemId:row.variationAccountItemId,expectedToken:row.token,claimToDate:9000};
 assert.equal((await service.save(f.ids.client,f.ids.package,f.ids.certificate,request,auth)).status,400);
 const saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{...request,claimAmendmentReason:'Revised application received from contractor'},auth);assert.equal(saved.ok,true,saved.message);
 const latest=(await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth)).rows[0];assert.equal(latest.assessment,null);assert.equal(latest.claimHistory.at(-1).reason,'Revised application received from contractor');assert.equal(Number(latest.claimHistory.at(-1).before),8000);assert.equal(Number(latest.claimHistory.at(-1).after),9000);
});

test('closeout: original combined authority survives a later reversal in historical presentation; current shortfall remains visible',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('HISTORICAL-AUTHORITY'),a=await addVaAssessment(f,5000);const decision=await repository.approveSubmittedCertificate(f.ids.client,body(f,{cashAmount:6840,lines:[{assessmentId:a.assessment,newCommercialAuthority:5000,exceptionalAuthorityDecision:'approve',exceptionalAuthorityReason:'Original approval',basis:'Original',supportUsages:[]}]}),f.auth);assert.equal(decision.ok,true,decision.message);
 const before=(await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0].payload;
 const read=()=>require('../services/cumulativeCertificateVariations').read(f.ids.client,f.ids.package,f.ids.certificate,integrityAuth(f));let history=(await read()).rows.find(r=>r.variationAccountItemId===a.va).approvalHistory;assert.equal(history.grantedAtOriginalApproval,5000);assert.equal(history.outstandingAtOriginalApproval,0);
 const reversed=await repository.reverseDecision(f.ids.client,decision.decisionId,{reason:'Cash/authority decision reversed',idempotencyKey:randomUUID()},integrityAuth(f));assert.equal(reversed.ok,true,reversed.message);history=(await read()).rows.find(r=>r.variationAccountItemId===a.va).approvalHistory;assert.equal(history.grantedAtOriginalApproval,5000);assert.equal(history.outstandingAtOriginalApproval,0);assert.equal(history.currentVariationOutstanding,5000);assert.equal(history.subsequentReversals,-5000);assert.deepEqual((await pool.query('SELECT payload FROM package_payment_certificates WHERE id=$1',[f.ids.certificate])).rows[0].payload,before);
});
test('closeout: cross-code authority cannot be allocated to an existing VA, including replacement attempts',async t=>{
 if(!isDbConfigured())return t.skip();const f=await seed('CROSS-CODE-VA'),a=await addVaAssessment(f,5000),vo=await integrityVo(f,null,8000);await pool.query("UPDATE variation_order_lines SET cost_code='OTHER' WHERE id=$1",[vo.line.id]);
 const result=await authRepo().allocateAuthority(f.ids.client,a.va,{sourceType:'variation_order_line',sourceId:vo.line.id,allocatedAmount:5000,reason:'Would split liability across CVR codes'},integrityAuth(f));assert.equal(result.status,409);assert.match(result.message,/Cost Code/);
});

test('closeout: cumulative formal-source matching cannot create a cross-code VA, claim or assessment',async t=>{
 if(!isDbConfigured())return t.skip();const {f,auth,app,service}=await cumulativeFixture('CROSS-CODE-CUMULATIVE'),vo=await integrityVo(f,null,8000);await pool.query("UPDATE variation_order_lines SET cost_code='OTHER' WHERE id=$1",[vo.line.id]);const state=await service.read(f.ids.client,f.ids.package,f.ids.certificate,auth);const source=state.sources.find(s=>s.id==='vo:'+vo.line.id);assert.ok(source);
 const saved=await service.save(f.ids.client,f.ids.package,f.ids.certificate,{requestId:randomUUID(),applicationId:app.id,expectedToken:source.token,sourceCandidateId:source.id,description:'Would reattribute a VO',claimToDate:100,assessmentToDate:100},auth);assert.equal(saved.status,409);assert.match(saved.message,/Cost Code/);assert.equal(Number((await pool.query('SELECT count(*) n FROM package_variation_account_items WHERE client_id=$1',[f.ids.client])).rows[0].n),0);assert.equal(Number((await pool.query('SELECT count(*) n FROM subcontract_payment_application_variation_lines WHERE client_id=$1',[f.ids.client])).rows[0].n),0);
});
