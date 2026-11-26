const test=require('node:test');const assert=require('node:assert/strict');const crypto=require('node:crypto');
const {isolatedTransport,verifyWebhook,resendTransport}=require('../services/noticeEmailTransport');
const dispatch=require('../services/paymentNoticeDispatch');
test('not_required and existing_notice retain instructions without actionable dispatch jobs',async()=>{
  const previous=process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED;process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED='true';
  try{for(const outcome of ['not_required','existing_notice'])await dispatch.enroll({query(){throw Error('No actionable job expected');}},{outcome},null,{});}
  finally{if(previous===undefined)delete process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED;else process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED=previous;}
});
test('documented rejection responses differ from uncertain responses and quote valid company names',async()=>{
  const {providerFailure,companyMailbox}=require('../services/noticeEmailTransport');
  for(const [status,name] of [[400,'validation_error'],[401,'missing_api_key'],[403,'restricted_api_key'],[422,'invalid_attachment'],[429,'rate_limit_exceeded']]){
    const error=providerFailure(status,{name},{get:()=> '7'});assert.equal(error.definitive,true);assert.equal(error.httpStatus,status);assert.equal(error.retryable,status===429);assert.equal(error.retryAfterSeconds,7);
  }
  assert.equal(providerFailure(429,{name:'daily_quota_exceeded'}).retryable,false);
  assert.equal(providerFailure(500,{name:'application_error'}).definitive,false);
  assert.equal(providerFailure(401,{}).definitive,false);
  assert.equal(companyMailbox('Homes, "North" Ltd','notice@company.test'),'"Homes, \\"North\\" Ltd" <notice@company.test>'.replaceAll('\\\\','\\'));
  assert.throws(()=>companyMailbox('Company\r\nBcc: victim','x@test.com'));
});
test('retry cutoff is exclusive at exactly 23 hours and stable keys distinguish authorised envelope revisions',()=>{
  const at=Date.parse('2026-11-26T10:00:00Z');
  assert.equal(dispatch.withinRetryWindow(new Date(at).toISOString(),at+23*3600000-1),true);
  assert.equal(dispatch.withinRetryWindow(new Date(at).toISOString(),at+23*3600000),false);
  assert.equal(dispatch.retryKey({id:'job',envelope_revision:1}),'buildlite-notice/job');
  assert.equal(dispatch.retryKey({id:'job',envelope_revision:2}),'buildlite-notice/job/revision-2');
});
test('dispatch is opt-in; emergency suspension is on by default',()=>{
  const a=process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED,b=process.env.BUILDLITE_NOTICE_DISPATCH_SUSPENDED;
  try{delete process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED;delete process.env.BUILDLITE_NOTICE_DISPATCH_SUSPENDED;assert.equal(dispatch.enabled(),false);assert.equal(dispatch.suspended(),true);}
  finally{if(a===undefined)delete process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED;else process.env.BUILDLITE_NOTICE_DISPATCH_ENABLED=a;if(b===undefined)delete process.env.BUILDLITE_NOTICE_DISPATCH_SUSPENDED;else process.env.BUILDLITE_NOTICE_DISPATCH_SUSPENDED=b;}
});
test('policy uses workflow choices, not role grants; invalid sender/header injection rejected',()=>{
  const p={active:true,mode:'automatic',segregation:true,fromEmail:'notice@company.test',displayName:'Company',replyTo:'qs@company.test',replyToMonitored:true,warningDays:3,escalationEmail:'director@company.test',suspended:false,grants:{qs:['issue']}};
  const saved=dispatch.validatePolicy(p);assert.equal(saved.mode,'automatic');assert.equal(saved.segregation,true);assert.equal(saved.grants,undefined);
  for(const input of [{...p,displayName:'Name\r\nBcc: other@test.com'},{...p,replyToMonitored:false},{...p,fromEmail:'bad'}, {...p,warningDays:-1}])assert.throws(()=>dispatch.validatePolicy(input));
  assert.equal(dispatch.senderVerified('not-configured',p),false);
});
test('London dates classify spring/autumn DST without local-server timezone dependence',()=>{
  assert.equal(dispatch.deadlineState('2026-03-30',1,new Date('2026-03-28T23:30:00Z')),'upcoming');
  assert.equal(dispatch.deadlineState('2026-03-30',1,new Date('2026-03-29T23:30:00Z')),'due_today');
  assert.equal(dispatch.deadlineState('2026-10-25',1,new Date('2026-10-25T23:30:00Z')),'due_today');
  assert.equal(dispatch.deadlineState('2026-10-25',1,new Date('2026-10-26T00:00:00Z')),'overdue');
});
test('isolated transport preserves exact attachment and deduplicates stable key',async()=>{
  const transport=isolatedTransport(),envelope={from:'Company',to:'contract@test.invalid'},pdf=Buffer.from('%PDF frozen');
  const a=await transport.send(envelope,pdf,'notice/id');const b=await transport.send(envelope,pdf,'notice/id');assert.deepEqual(a,b);assert.equal(transport.messages.size,1);assert.deepEqual([...transport.messages.values()][0].binary,pdf);
});
test('Resend adapter freezes payload, attachment and idempotency header without live network',async()=>{
  const prior=process.env.BUILDLITE_NOTICE_RESEND_APPROVED;process.env.BUILDLITE_NOTICE_RESEND_APPROVED='true';let request;
  try{const t=resendTransport({apiKey:'isolated-secret',fetchImpl:async(url,options)=>{request={url,options};return {ok:true,status:200,json:async()=>({id:'provider-id'})};}});
    const binary=Buffer.from('%PDF final');const env={jobId:'job-id',from:'Company <notice@company.test>',to:'contract@subcontract.test',replyTo:'qs@company.test',subject:'Notice',text:'Frozen basis',filename:'notice.pdf'};
    assert.equal((await t.send(env,binary,'stable/key')).id,'provider-id');assert.equal(request.options.headers['Idempotency-Key'],'stable/key');const body=JSON.parse(request.options.body);assert.equal(body.reply_to,env.replyTo);assert.equal(body.attachments[0].content,binary.toString('base64'));assert.equal(body.tags[0].value,'job-id');
  }finally{if(prior===undefined)delete process.env.BUILDLITE_NOTICE_RESEND_APPROVED;else process.env.BUILDLITE_NOTICE_RESEND_APPROVED=prior;}
});
test('webhook requires exact raw bytes, signed id and fresh timestamp; accepts rotating signatures',()=>{
  const secret=crypto.randomBytes(32),now=Date.now(),timestamp=String(Math.floor(now/1000)),raw=Buffer.from('{"type":"email.delivered"}');
  const signature=crypto.createHmac('sha256',secret).update(`event.${timestamp}.`).update(raw).digest('base64');
  const headers={'svix-id':'event','svix-timestamp':timestamp,'svix-signature':`v1,wrong v1,${signature}`};
  assert.equal(verifyWebhook(raw,headers,'whsec_'+secret.toString('base64'),now).event.type,'email.delivered');
  assert.throws(()=>verifyWebhook(Buffer.from('{}'),headers,'whsec_'+secret.toString('base64'),now));
  assert.throws(()=>verifyWebhook(raw,headers,'whsec_'+secret.toString('base64'),now+301000));
});
test('preparation and issue runners share one background capacity slot and release it after failure',async()=>{
  const {runNoticeTask}=require('../services/noticeBackgroundCapacity');let release;
  const pending=runNoticeTask(()=>new Promise(resolve=>{release=resolve;}));
  let overlap=false;assert.equal(await runNoticeTask(async()=>{overlap=true;}),false);assert.equal(overlap,false);release(true);assert.equal(await pending,true);
  await assert.rejects(runNoticeTask(async()=>{throw Error('Renderer failed');}));assert.equal(await runNoticeTask(async()=>true),true);
});
