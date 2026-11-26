const base=(import.meta.env.VITE_API_URL||'http://localhost:3001').replace(/\/+$/,'');
async function request(path='',value){const response=await fetch(`${base}/api/notice-outbox${path}`,value===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
  const body=await response.json();if(!response.ok)throw new Error(body.message||'Notice request failed.');return body;}
export const getNoticeOutbox=()=>request();
export const saveNoticePolicy=value=>request('/policy',value);
export const saveNoticeRecipient=(id,value)=>request(`/recipients/${encodeURIComponent(id)}`,value);
export const releaseNotices=(ids,confirmations={})=>request('/release',{ids,confirmations});
