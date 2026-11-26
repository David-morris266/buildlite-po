import {useEffect,useRef,useState} from 'react';
import {useBuildLitePermission} from '../auth/BuildLiteAuthProvider';
import {getNoticeOutbox,releaseNotices,saveNoticePolicy,saveNoticeRecipient} from '../api/noticeOutbox';
import {commercialDocumentPdfUrl} from '../api/commercialDocuments';
import {createPaymentNotice} from '../api/paymentNotices';
import {authenticatedBlob} from '../auth/authenticatedFetch';
import './notice-outbox.css';

const statuses={awaiting_preparation:'Preparing',awaiting_release:'Awaiting release',pending:'Pending',issuing:'Issuing',ready:'Issued · unsent',sending:'Submitting',accepted:'Provider accepted',uncertain:'Submission uncertain',exception:'Action required',failed:'Failed / bounced',issue_failed:'Issue rendering failed',rejected:'Provider rejected',manual_recovered:'Manual recovery'};
const eventLabels={'email.sent':'Provider processed email','email.delivered':'Recipient server accepted (not contractual service)','email.bounced':'Email bounced','email.failed':'Email failed','email.complained':'Recipient complaint','email.delivery_delayed':'Delivery delayed'};
const defaults={active:false,mode:'batch',segregation:false,fromEmail:'',displayName:'',replyTo:'',replyToMonitored:false,warningDays:3,escalationEmail:'',suspended:true};
const money=value=>value==null?'—':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(value));
export default function NoticeOutbox(){
  const canConfigure=useBuildLitePermission('company_settings.manage');
  const [data,setData]=useState(null),[error,setError]=useState(''),[feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState([]),[history,setHistory]=useState(false);
  const [policy,setPolicy]=useState(defaults),[recipient,setRecipient]=useState({packageId:'',email:'',verificationBasis:'',enabled:true});
  const [confirmations,setConfirmations]=useState({});
  const canPrepare=useBuildLitePermission('payment_notice.prepare');
  const generation=useRef(0);
  async function load(){const current=++generation.current;try{const result=await getNoticeOutbox();if(current!==generation.current)return;setData(result);setPolicy(result.policy?.settings||defaults);setError('');}catch(e){if(current===generation.current)setError(e.message);}}
  useEffect(()=>{load();return()=>{generation.current++;};},[]);
  async function action(fn,message){setBusy(true);setFeedback('');setError('');try{await fn();setFeedback(message);setSelected([]);await load();}catch(e){setError(`${e.message} Refresh to verify the outcome before repeating the action.`);}finally{setBusy(false);}}
  async function preview(id){try{await authenticatedBlob(commercialDocumentPdfUrl(id));}catch(e){setError(e.message);}}
  const items=(data?.items||[]).filter(r=>history?['accepted','failed'].includes(r.status):!['accepted'].includes(r.status));
  return <section className="notice-outbox"><h2>Notice Outbox</h2>
    <p>Contractual notices are separate from Accounts payment. Internal issue and email acceptance do not prove contractual service.</p>
    {error&&<p role="alert">{error}</p>}{feedback&&<p role="status">{feedback}</p>}
    {data&&(!data.enabled||data.suspended)&&<p role="status">Automatic issue / email dispatch is disabled or suspended. No emails will be sent by this runner.</p>}
    <div className="notice-outbox-toolbar"><button onClick={()=>{setHistory(!history);setSelected([]);}}>{history?'Exceptions and pending':'Sent history'}</button><button disabled={busy} onClick={load}>Refresh</button>
      <button disabled={busy||!data?.enabled||!selected.length} onClick={()=>action(async()=>{const result=await releaseNotices(selected,confirmations);const failed=result.results.filter(r=>!r.ok);if(failed.length)throw new Error(failed.map(r=>r.message).join(' '));},'Selected notices released for preparation and dispatch; each certificate was processed separately.')}>Release selected</button></div>
    <div className="notice-outbox-table"><table><thead><tr><th>Select</th><th>Development / subcontractor</th><th>Notice</th><th>Sum</th><th>Deadline</th><th>Status</th><th>Document</th></tr></thead>
      <tbody>{items.map(r=><tr key={r.id} className={!['accepted'].includes(r.status)&&['overdue','due_today','approaching'].includes(r.deadlineState)?'notice-outbox-urgent':''}>
        <td><input type="checkbox" aria-label={`Select certificate ${r.certificate_number}`} disabled={!r.releasable||busy} checked={selected.includes(r.id)} onChange={e=>setSelected(e.target.checked?[...selected,r.id]:selected.filter(id=>id!==r.id))}/></td>
        <td>{r.development_name}<br/>{r.package_description}</td><td>Payment Notice<br/>Certificate {r.certificate_number}</td><td className="notice-outbox-money">{money(r.notified_sum)}</td>
        <td>{r.deadline||'Unavailable'}<br/>{r.deadlineState==='overdue'?'Deadline passed':r.deadlineState==='approaching'?'Due soon':r.deadlineState==='due_today'?'Due today':''}</td>
        <td><span>{r.status==='failed'&&r.submission_state==='rejected'?'Rejected ? not sent':r.status==='accepted'&&r.events?.some(e=>e.kind==='email.delivered')?'Recipient server accepted':statuses[r.status]||r.status}</span><details><summary>Evidence / action</summary><p>{r.reason}</p><p>{r.serviceStatus}</p><p>{r.recoveryAction}</p><p>Approved recipient: {r.approvedRecipient?.email||'Not recorded'}. Current verified recipient: {r.currentRecipient?.enabled?r.currentRecipient.email:'Unavailable'}.</p>{r.releasable&&r.currentRecipient?.enabled&&r.currentRecipient.id!==r.approvedRecipient?.id?<label><input type="checkbox" aria-label={`Confirm recipient for certificate ${r.certificate_number}`} checked={confirmations[r.id]?.recipientId===r.currentRecipient.id} onChange={e=>setConfirmations({...confirmations,[r.id]:{...confirmations[r.id],recipientId:e.target.checked?r.currentRecipient.id:null,email:e.target.checked?r.currentRecipient.email:null}})}/>Authorise this newly verified contractual recipient</label>:null}{r.releasable?<label>Recipient change / recovery reason<textarea aria-label={`Release reason for certificate ${r.certificate_number}`} value={confirmations[r.id]?.reason||''} onChange={e=>setConfirmations({...confirmations,[r.id]:{...confirmations[r.id],reason:e.target.value}})}/></label>:null}{r.manualRecoveryAvailable&&canPrepare?<button disabled={busy} onClick={()=>action(()=>createPaymentNotice(r.package_id,r.certificate_id,{reference:`REC-${r.id}`,basisOfCalculation:'Manual recovery after automated processing failure'}),'Manual notice draft created; continue through the existing certificate Notices workflow.')}>Create manual notice draft</button>:null}<a href={`/?${new URLSearchParams({view:'certificates',development:r.development_id||'',package:r.order_key||'',certificate:r.certificate_id})}`}>Open certificate notice workflow</a><p>Owner: {r.authority?.actor?.displayName||r.owner_membership_id}. Escalation: {data?.policy?.settings.escalationEmail||'Company configuration required'}.</p>
          {(r.events||[]).map((e,index)=><p key={index}>{eventLabels[e.kind]||e.kind.replaceAll('_',' ')} · {new Date(e.at).toLocaleString('en-GB')}</p>)}</details></td>
        <td>{r.document_id?<button onClick={()=>preview(r.document_id)}>View PDF</button>:'Not issued'}</td></tr>)}</tbody></table></div>
    {data&&!items.length&&<p>No notices in this view. Historical approvals are not automatically enrolled.</p>}
    {canConfigure&&<details><summary>Company notice settings and contractual recipients</summary>
      <form onSubmit={e=>{e.preventDefault();action(()=>saveNoticePolicy(policy),'Company policy version saved. Existing frozen instructions require review if policy changes.');}} className="notice-outbox-form">
        <h3>Company dispatch policy</h3><label>Dispatch mode<select value={policy.mode} onChange={e=>setPolicy({...policy,mode:e.target.value})}><option value="batch">Authorised Outbox release</option><option value="automatic">Automatic following Payment Approval</option></select></label>
        {['displayName','fromEmail','replyTo','escalationEmail'].map((field,index)=><label key={field}>{['Company sender name','Company From address','Monitored reply-to address','Deadline escalation address'][index]}<input required type={field==='displayName'?'text':'email'} value={policy[field]} onChange={e=>setPolicy({...policy,[field]:e.target.value})}/></label>)}
        <label>Deadline warning days<input type="number" min="0" max="30" value={policy.warningDays} onChange={e=>setPolicy({...policy,warningDays:Number(e.target.value)})}/></label>
        {[['active','Policy active'],['segregation','Require a different user to release notices'],['replyToMonitored','Reply-to mailbox is monitored'],['suspended','Emergency company dispatch suspension']].map(([field,label])=><label key={field}><input type="checkbox" checked={policy[field]} onChange={e=>setPolicy({...policy,[field]:e.target.checked})}/>{label}</label>)}
        <p>{data?.senderVerified?'Company From identity verified by operations.':'Sending identity requires provider/domain verification by operations; there is no fallback sender.'}</p><button disabled={busy}>Save company policy</button>
      </form>
      <form onSubmit={e=>{e.preventDefault();action(()=>saveNoticeRecipient(recipient.packageId,recipient),'Contractual recipient evidence recorded.');}} className="notice-outbox-form"><h3>Contractual notice recipient</h3>
        <label>Subcontract<select required value={recipient.packageId} onChange={e=>setRecipient({...recipient,packageId:e.target.value})}><option value="">Choose subcontract</option>{data?.packages?.map(p=><option key={p.id} value={p.id}>{p.development_name} · {p.supplier_label||p.order_key}</option>)}</select></label>
        <label>Contractual email<input required type="email" value={recipient.email} onChange={e=>setRecipient({...recipient,email:e.target.value})}/></label>
        <label>Verification basis / contractual source<textarea required value={recipient.verificationBasis} onChange={e=>setRecipient({...recipient,verificationBasis:e.target.value})}/></label>
        <label><input type="checkbox" checked={recipient.enabled} onChange={e=>setRecipient({...recipient,enabled:e.target.checked})}/>Verified for contractual email notices</label><button disabled={busy}>Record recipient evidence</button>
        <p>Recording a generic supplier contact does not establish contractual email service permission. Existing recipient evidence is retained.</p>
      </form></details>}
  </section>;
}
