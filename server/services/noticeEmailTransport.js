const crypto = require('node:crypto');

// Quoted display-name supports commas, quotes and backslashes without allowing
// extra mailboxes or header injection. Freeze this exact value in the envelope.
function companyMailbox(name,address){
  if(/[\r\n]/.test(name)||/[\r\n<>]/.test(address))throw new Error('Invalid company sending identity.');
  return `${JSON.stringify(name)} <${address}>`;
}
function providerFailure(status,body,headers){
  const name=body?.name;
  const known={400:['validation_error','invalid_idempotency_key'],401:['missing_api_key','restricted_api_key','validation_error'],403:['invalid_permission','restricted_api_key','suspended_api_key','validation_error'],422:['invalid_attachment','invalid_parameter','missing_required_field','missing_required_parameter']};
  const rate=status===429&&['rate_limit_exceeded','daily_quota_exceeded','monthly_quota_exceeded'].includes(name);
  const definitive=known[status]?.includes(name)||rate;
  let delay=Number(headers?.get?.('retry-after'));
  if(!Number.isFinite(delay)||delay<=0)delay=30;
  return Object.assign(new Error(definitive?`Provider rejected email (${status}, ${name}); no acceptance confirmed for this attempt.`:`Email submission outcome requires verification (HTTP ${status}).`),{
    definitive:!!definitive,httpStatus:status,providerCode:typeof name==='string'?name:null,
    retryable:rate&&name==='rate_limit_exceeded',retryAfterSeconds:Math.max(1,Math.min(delay,86400))
  });
}

// No transport is selected implicitly. In production all credentials are operator-owned.
function resendTransport({apiKey=process.env.RESEND_API_KEY,fetchImpl=fetch}={}) {
  return {
    assertConfigured(){if(process.env.BUILDLITE_NOTICE_RESEND_APPROVED!=='true'||!apiKey)throw new Error('Email provider is not approved/configured.');},
    async send(envelope, binary, key) {
      if(process.env.BUILDLITE_NOTICE_RESEND_APPROVED!=='true' || !apiKey) throw new Error('Email provider is not approved/configured.');
      const response=await fetchImpl('https://api.resend.com/emails',{
        method:'POST',signal:AbortSignal.timeout(15000),
        headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','User-Agent':'BuildLite-Notices/1.0','Idempotency-Key':key},
        body:JSON.stringify({from:envelope.from,to:[envelope.to],reply_to:envelope.replyTo,subject:envelope.subject,
          text:envelope.text,tags:[{name:'buildlite_notice_job',value:envelope.jobId},{name:'buildlite_notice_revision',value:String(envelope.envelopeRevision||1)}],attachments:[{filename:envelope.filename,content:binary.toString('base64')}]})
      });
      // Never expose provider bodies: they may contain email addresses or secrets.
      const body=await response.json().catch(()=>({}));
      if(!response.ok || !body.id) throw providerFailure(response.status,body,response.headers);
      return {id:body.id};
    }
  };
}
function isolatedTransport() {
  const messages=new Map();
  return {messages,async send(envelope,binary,key){
    if(!messages.has(key))messages.set(key,{envelope:structuredClone(envelope),binary:Buffer.from(binary),id:`isolated-${crypto.randomUUID()}`});
    return {id:messages.get(key).id};
  }};
}
function verifyWebhook(raw,headers,secret,now=Date.now()) {
  const id=headers['svix-id'],timestamp=headers['svix-timestamp'];
  if(!secret || !id || !/^\d+$/.test(timestamp||'') || Math.abs(now/1000-Number(timestamp))>300)throw new Error('Invalid webhook authentication.');
  const key=Buffer.from(secret.replace(/^whsec_/,''),'base64');
  const expected=crypto.createHmac('sha256',key).update(`${id}.${timestamp}.`).update(raw).digest();
  const valid=String(headers['svix-signature']||'').split(' ').some(part=>{
    const [version,value]=part.split(',');if(version!=='v1'||!value)return false;
    const supplied=Buffer.from(value,'base64');return supplied.length===expected.length&&crypto.timingSafeEqual(supplied,expected);
  });
  if(!valid)throw new Error('Invalid webhook authentication.');
  return {id,event:JSON.parse(raw.toString('utf8'))};
}
module.exports={resendTransport,isolatedTransport,verifyWebhook,companyMailbox,providerFailure};
