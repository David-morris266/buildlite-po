const test=require('node:test'),assert=require('node:assert/strict'),request=require('supertest'),express=require('express');
let connections=0,auth;
const dbPath=require.resolve('../db'),activePath=require.resolve('../services/activeClient');
require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:{isDbConfigured:()=>true,query:async(sql)=>{if(/INSERT INTO authorization_action_audit/.test(sql))return {rows:[]};throw Error('Unexpected financial query');},pool:{connect:async()=>{connections++;throw Error('Unexpected connection');}}}};
require.cache[activePath]={id:activePath,filename:activePath,loaded:true,exports:{getActiveClient:async()=>({id:'tenant'})}};
const app=express();app.use(express.json());app.use((req,res,next)=>{req.buildliteAuth=auth;next();});app.use('/api/packages',require('../routes/packageRoutes'));
const createOnly={clientId:'tenant',userId:'user',membershipId:'member',providerUserId:'provider',displayName:'QS',roleKey:'qs',permissions:['certificate.create']},url='/api/packages/aaaaaaaa-bbbb-4ccc-8ddd-111111111111/certificates';
test('creation API does not grant date override authority to create-only users',async()=>{
 auth=createOnly;const response=await request(app).post(url).send({valuationMonth:'2028-02',contractualValuationDate:'2028-02-28',valuationOverrideReason:'Agreed exception'});assert.equal(response.status,403);assert.match(response.body.message,/editing authority/);assert.equal(connections,0);
});
test('creation API uses the same reason length, month, calendar and server-evidence validation as editing',async()=>{
 auth={...createOnly,permissions:['certificate.create','certificate.edit']};for(const body of [{valuationOverrideReason:'x'.repeat(2001)},{valuationMonth:'2028-13'},{contractualValuationDate:'2028-02-30'},{valuationDateEvidence:{recordedBy:'forged'}}]){const response=await request(app).post(url).send(body);assert.equal(response.status,400,JSON.stringify(response.body));}assert.equal(connections,0);
});
test('edit-only authority does not grant certificate creation',async()=>{auth={...createOnly,permissions:['certificate.edit']};assert.equal((await request(app).post(url).send({valuationMonth:'2028-02'})).status,403);assert.equal(connections,0);});
