const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {pool,isDbConfigured}=require('../db');
const {prepareIntegrationTestDatabase}=require('./integrationTestSetup');
test('075 migrates legacy nonzero rows without inferring historical rejection; explicit zero and receipt constraints survive replay',async t=>{
 if(!isDbConfigured())return t.skip();await prepareIntegrationTestDatabase(pool);
 const db=await pool.connect(),schema='test_phase2b_'+randomUUID().replaceAll('-','');
 try{
  await db.query('BEGIN');await db.query('CREATE SCHEMA '+schema);await db.query('SET LOCAL search_path TO '+schema+',public');
  await db.query("CREATE TABLE package_variation_account_certificate_assessments(id INT,signed_current_assessment NUMERIC NOT NULL CHECK(signed_current_assessment<>0),status TEXT,previous_certified_at_lock NUMERIC,cumulative_certified_at_lock NUMERIC,source_authority_snapshot JSONB)");
  await db.query('CREATE TABLE subcontract_payment_application_variation_audit(client_id UUID)');
  await db.query(`INSERT INTO package_variation_account_certificate_assessments VALUES(1,100,'locked',0,100,'{"original":true}'),(2,-100,'locked',100,0,'{"original":true}')`);
  const before=(await db.query('SELECT * FROM package_variation_account_certificate_assessments ORDER BY id')).rows;
  const migration=fs.readFileSync(path.join(__dirname,'../migrations/075_cumulative_variation_assessment.sql'),'utf8');await db.query(migration);await db.query(migration);
  const after=(await db.query('SELECT * FROM package_variation_account_certificate_assessments ORDER BY id')).rows;
  assert.deepEqual(after.map(({assessment_decision,...row})=>row),before);assert.ok(after.every(row=>row.assessment_decision==='assessed'));
  async function rejected(sql,params=[]){await db.query('SAVEPOINT bad_input');try{await assert.rejects(db.query(sql,params),e=>['23514','23505'].includes(e.code));}finally{await db.query('ROLLBACK TO SAVEPOINT bad_input');}}
  await rejected("INSERT INTO package_variation_account_certificate_assessments(id,signed_current_assessment,status) VALUES(3,0,'draft')");
  await db.query("INSERT INTO package_variation_account_certificate_assessments(id,signed_current_assessment,status,assessment_decision,previous_certified_at_lock,cumulative_certified_at_lock) VALUES(3,0,'locked','no_current_draw',100,100),(4,-100,'locked','rejected',100,0),(5,0,'locked','rejected',0,0)");
  await rejected("INSERT INTO package_variation_account_certificate_assessments(id,signed_current_assessment,status,assessment_decision,previous_certified_at_lock,cumulative_certified_at_lock) VALUES(6,0,'locked','no_current_draw',100,200)");
  await rejected("INSERT INTO package_variation_account_certificate_assessments(id,signed_current_assessment,status,assessment_decision,previous_certified_at_lock,cumulative_certified_at_lock) VALUES(6,0,'locked','rejected',100,0)");
  const tenant=randomUUID(),request=randomUUID();await db.query('INSERT INTO subcontract_payment_application_variation_audit(client_id,workflow_request_id) VALUES($1,$2)',[tenant,request]);
  await rejected('INSERT INTO subcontract_payment_application_variation_audit(client_id,workflow_request_id) VALUES($1,$2)',[tenant,request]);await db.query('INSERT INTO subcontract_payment_application_variation_audit(client_id,workflow_request_id) VALUES($1,$2)',[randomUUID(),request]);
  await db.query('ROLLBACK');
 }finally{await db.query('ROLLBACK');db.release();}
});
test.after(()=>pool.end());
