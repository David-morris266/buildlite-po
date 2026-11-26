// One background notice task (including Chromium rendering) per API instance,
// shared by preparation and final issue. Skip this tick rather than claiming a
// database lease while waiting for local capacity.
let busy=false;
async function runNoticeTask(task){if(busy)return false;busy=true;try{return await task();}finally{busy=false;}}
module.exports={runNoticeTask};
