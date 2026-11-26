const dispatch=require('./paymentNoticeDispatch');
const {query}=require('../db');
async function startDispatchRunner({processOne=dispatch.processOne,intervalMs=5000}={}){
  if(!dispatch.enabled())return {stop:async()=>{}};
  if(!require('./paymentNoticePreparation').enabled())throw new Error('Notice dispatch requires explicitly enabled notice preparation.');
  const row=(await query("SELECT to_regclass('payment_notice_dispatch_jobs') jobs")).rows[0];
  if(!row.jobs)throw new Error('Notice dispatch requires migration 073; disable the flag.');
  let stopped=false,current,timer;const controller=new AbortController();
  async function tick(){if(stopped)return;try{await require('./noticeBackgroundCapacity').runNoticeTask(()=>processOne({signal:controller.signal}));}catch{console.error('Notice dispatch runner paused this attempt; durable work remains in Outbox.');}
    if(!stopped){timer=setTimeout(()=>{current=tick();},intervalMs);timer.unref();}}
  current=tick();return {async stop(){stopped=true;clearTimeout(timer);controller.abort();await current;}};
}
module.exports={startDispatchRunner};
