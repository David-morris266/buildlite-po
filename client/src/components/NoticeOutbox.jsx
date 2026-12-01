import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {useBuildLitePermission} from '../auth/BuildLiteAuthProvider';
import {getNoticeOutbox,releaseNotices} from '../api/noticeOutbox';
import {commercialDocumentPdfUrl} from '../api/commercialDocuments';
import {createPaymentNotice} from '../api/paymentNotices';
import NoticeOutboxSettings from './NoticeOutboxSettings';
import {ukDate,ukDateTime} from './noticeOutboxFormat';
import './notice-outbox.css';

// Display vocabulary only. Server statuses, authority and evidence are unchanged.
const STATES={
  awaiting_preparation:{label:'Preparing',group:'progress',tone:'info',next:'BuildLite is preparing the notice document.'},
  awaiting_release:{label:'Prepared',group:'release',tone:'pending',next:'Prepared and waiting for an authorised user to release it.'},
  pending:{label:'Queued',group:'progress',tone:'info',next:'Released and queued for issue.'},
  issuing:{label:'Issuing',group:'progress',tone:'info',next:'The final notice is being issued.'},
  ready:{label:'Issued internally',group:'progress',tone:'info',next:'Issued within BuildLite and waiting to be emailed.'},
  sending:{label:'Sending',group:'progress',tone:'info',next:'Being submitted to the email provider.'},
  accepted:{label:'Provider accepted',group:'sent',tone:'success',next:'The email provider accepted the email. This is not contractual completion or proof of service.'},
  delivered:{label:'Delivered to mailbox',group:'sent',tone:'success',next:"The recipient's mail server accepted the email. This is not contractual completion or proof of service."},
  uncertain:{label:'Submission uncertain',group:'action',tone:'danger',next:'The submission outcome is unknown. Check provider evidence before taking any action.'},
  exception:{label:'Action required',group:'action',tone:'warning',next:'Automatic processing stopped and needs review.'},
  failed:{label:'Failed or bounced',group:'action',tone:'danger',next:'The email failed or bounced.'},
  rejected:{label:'Rejected · not sent',group:'action',tone:'danger',next:'The email provider rejected the email; it was not sent.'},
  issue_failed:{label:'Issue failed',group:'action',tone:'danger',next:'The final notice could not be rendered.'},
  // Migration 073 sets manual_recovered when a manual draft is created: nothing is issued or served yet.
  manual_recovered:{label:'Manual completion required',group:'action',tone:'warning',next:'A manual notice draft was created. Complete and issue it in the certificate Notices workflow; the automated route has stopped for this notice.'},
};
const GROUPS=[['open','All open'],['action','Action required'],['release','Prepared'],['progress','In progress'],['sent','Dispatch history'],['all','All']];
const URGENT=['overdue','due_today'];
const EVENTS={'email.sent':'Provider processed email','email.delivered':"Recipient's mail server accepted",'email.bounced':'Email bounced','email.failed':'Email failed','email.complained':'Recipient complaint','email.delivery_delayed':'Delivery delayed'};
const SERVICE_NOTE='Provider acceptance or mailbox delivery is not proof of contractual service.';
const money=value=>value==null?'—':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(Number(value));

export function noticeState(row){
  if(row.status==='failed'&&row.submission_state==='rejected')return {key:'rejected',...STATES.rejected};
  if(row.status==='accepted'&&row.events?.some(e=>e.kind==='email.delivered'))return {key:'delivered',...STATES.delivered};
  return {key:row.status,...(STATES[row.status]||{label:String(row.status||'Unknown').replaceAll('_',' '),group:'progress',tone:'neutral',next:''})};
}

// Explains why the row cannot be selected for release; null when it can. Company suspension is
// checked here because the server rejects release under it (authorityProblem); platform
// suspension still permits release into the held queue, so it does not block selection.
export function releaseBlocker(row,data,canIssue){
  if(row.releasable&&data?.policy?.settings?.suspended)return 'Company notice email is suspended. Lift the company suspension in Notice and email settings before releasing.';
  if(row.releasable)return null;
  const state=noticeState(row);
  if(row.status==='manual_recovered')return 'A manual notice draft exists. Complete it in the certificate Notices workflow.';
  if(state.group==='sent')return 'Already in dispatch history; issued documents and evidence are retained.';
  if(row.status==='uncertain'||row.provider_id)return 'Submission outcome must be verified first; BuildLite never resends automatically.';
  if(row.outcome&&row.outcome!=='prepare')return 'Commercial escalation is required before this notice can be released.';
  if(['awaiting_preparation','pending','issuing','ready','sending'].includes(row.status))return 'Already released and in progress.';
  if(!canIssue)return 'Releasing notices requires Payment Notice and document issue permissions.';
  if(!data?.enabled)return 'Notice dispatch is switched off by operations.';
  return 'Not available for release in its current state.';
}

export default function NoticeOutbox(){
  const canConfigure=useBuildLitePermission('company_settings.manage');
  const canPrepare=useBuildLitePermission('payment_notice.prepare');
  const canIssue=useBuildLitePermission('payment_notice.issue');
  const [data,setData]=useState(null),[error,setError]=useState(''),[feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false);
  const [selected,setSelected]=useState([]),[confirmations,setConfirmations]=useState({}),[expanded,setExpanded]=useState(null);
  const [view,setView]=useState('register'),[group,setGroup]=useState('open'),[development,setDevelopment]=useState(''),[search,setSearch]=useState('');
  const [preview,setPreview]=useState(null);
  const generation=useRef(0);
  async function load(){const current=++generation.current;try{const result=await getNoticeOutbox();if(current!==generation.current)return;setData(result);setError('');}catch(e){if(current===generation.current)setError(e.message);}}
  useEffect(()=>{load();return()=>{generation.current++;};},[]);
  useEffect(()=>()=>{if(preview?.url)URL.revokeObjectURL(preview.url);},[preview?.url]);
  async function action(fn,message){setBusy(true);setFeedback('');setError('');try{await fn();setFeedback(message);setSelected([]);await load();}catch(e){setError(`${e.message} Refresh to verify the outcome before repeating the action.`);}finally{setBusy(false);}}
  async function showPreview(row){
    if(previewing(row)){setPreview(null);return;}
    setPreview({id:row.document_id,loading:true});
    try{const response=await fetch(commercialDocumentPdfUrl(row.document_id));if(!response.ok)throw new Error(response.status===403?'You do not have permission to view this document.':'Document could not be loaded.');
      const url=URL.createObjectURL(await response.blob());setPreview({id:row.document_id,url,name:`Certificate ${row.certificate_number} notice.pdf`});}
    catch(e){setPreview({id:row.document_id,error:e.message});}
  }
  const previewing=row=>Boolean(preview&&row.document_id&&preview.id===row.document_id);
  const items=data?.items||[];
  // Three distinct holds: dispatch switched off (release refused), company suspension (release
  // refused by authority checks) and platform suspension (release accepted into a held queue).
  const dispatchOff=!!data&&!data.enabled,companySuspended=!!data?.policy?.settings?.suspended,platformSuspended=!!data?.suspended;
  const emailHeld=dispatchOff||companySuspended||platformSuspended;
  const counts=useMemo(()=>{const c={open:0,action:0,release:0,progress:0,sent:0,all:items.length};for(const row of items){const g=noticeState(row).group;c[g]++;if(g!=='sent')c.open++;}return c;},[items]);
  const developments=useMemo(()=>[...new Set(items.map(r=>r.development_name).filter(Boolean))].sort(),[items]);
  // Server order (exceptions first, then deadline) is kept; overdue and due-today open notices are lifted to the top.
  const visible=items.filter(row=>{const g=noticeState(row).group;if(group==='open'?g==='sent':group!=='all'&&g!==group)return false;if(development&&row.development_name!==development)return false;
    const term=search.trim().toLowerCase();return !term||[row.development_name,row.package_description,`certificate ${row.certificate_number}`].some(v=>String(v||'').toLowerCase().includes(term));})
    .map((row,index)=>({row,index,urgent:noticeState(row).group!=='sent'&&URGENT.includes(row.deadlineState)})).sort((a,b)=>(b.urgent-a.urgent)||(a.index-b.index)).map(x=>x.row);
  const eligible=new Set(visible.filter(row=>!releaseBlocker(row,data,canIssue)).map(row=>row.id));
  const visibleKey=[...eligible].join('|');
  // Selection can only ever contain visible, currently eligible notices.
  useEffect(()=>{setSelected(current=>{const next=current.filter(id=>eligible.has(id));return next.length===current.length?current:next;});},[visibleKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const toSubmit=selected.filter(id=>eligible.has(id));
  const changeFilter=(setter,value)=>{setter(value);setSelected([]);};
  const toggle=id=>setSelected(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
  const setConfirmation=(id,patch)=>setConfirmations(current=>({...current,[id]:{...current[id],...patch}}));
  async function release(){
    const ids=[...toSubmit];if(!ids.length)return;
    setBusy(true);setFeedback('');setError('');
    try{
      const result=await releaseNotices(ids,Object.fromEntries(Object.entries(confirmations).filter(([id])=>ids.includes(id))));
      const succeeded=new Set(result.results.filter(r=>r.ok).map(r=>r.id)),failed=result.results.filter(r=>!r.ok);
      setSelected(current=>current.filter(id=>!succeeded.has(id)));
      // Refresh first: a successful load clears errors, and the outcome must survive it.
      await load();
      if(succeeded.size)setFeedback(`${succeeded.size===1?'1 notice':`${succeeded.size} notices`} released${platformSuspended?' into the held queue; nothing will be emailed while platform dispatch is suspended':''}. Each certificate was processed separately.`);
      if(failed.length)setError(`${failed.length===1?'1 notice was':`${failed.length} notices were`} not released: ${failed.map(r=>r.message).join(' ')} Failed notices stay selected only while they remain visible and eligible.`);
    }catch(e){setError(`${e.message} Refresh to verify the outcome before repeating the action.`);}
    finally{setBusy(false);}
  }

  return <section className="notice-outbox">
    <header className="notice-outbox__header">
      <div><h2>Notice Outbox</h2><p>Payment Notices prepared after Payment Approval. Contractual notices are separate from Accounts payment.</p></div>
      {canConfigure?<nav className="notice-outbox__tabs" aria-label="Notice Outbox views"><button type="button" aria-pressed={view==='register'} onClick={()=>setView('register')}>Notices</button><button type="button" aria-pressed={view==='settings'} onClick={()=>setView('settings')}>Notice and email settings</button></nav>:null}
    </header>
    {error?<p className="po-list-feedback po-list-feedback--error" role="alert">{error}</p>:null}
    {feedback?<p className="po-list-feedback po-list-feedback--success" role="status">{feedback}</p>:null}
    {view==='settings'&&canConfigure?<NoticeOutboxSettings data={data} onSaved={load}/>:<>
      {emailHeld?<div className="notice-outbox__banner" role="status"><strong>No notice emails are being sent.</strong>
        {dispatchOff?<span> Notice dispatch is switched off by operations, so notices cannot be released.</span>:companySuspended?<span> Company notice email is suspended, so release is unavailable until the suspension is lifted in Notice and email settings. Prepared notices are kept.</span>:<span> Email dispatch is suspended by operations. You can still release prepared notices: they are authorised into a held queue and will not be issued or emailed until dispatch resumes.</span>}</div>:null}
      <div className="notice-outbox__filters">
        <div className="notice-outbox__groups" role="group" aria-label="Notice status filter">{GROUPS.map(([key,label])=><button key={key} type="button" aria-pressed={group===key} className={key==='action'&&counts.action?'notice-outbox__group--alert':''} onClick={()=>changeFilter(setGroup,key)}>{label} <span>{counts[key]}</span></button>)}</div>
        <label><span>Development</span><select value={development} onChange={e=>changeFilter(setDevelopment,e.target.value)}><option value="">All developments</option>{developments.map(name=><option key={name}>{name}</option>)}</select></label>
        <label><span>Search</span><input type="search" placeholder="Subcontractor or certificate" value={search} onChange={e=>changeFilter(setSearch,e.target.value)}/></label>
        <div className="notice-outbox__actions"><button type="button" className="po-list-btn-secondary" disabled={busy} onClick={load}>Refresh</button>
          <button type="button" className="po-btn-primary" disabled={busy||dispatchOff||!toSubmit.length} title={dispatchOff?'Notice dispatch is switched off by operations.':!toSubmit.length?'Tick prepared notices to release them.':undefined} onClick={release}>Release selected{toSubmit.length?` (${toSubmit.length})`:''}</button></div>
      </div>
      <div className="notice-outbox-table"><table><thead><tr><th aria-label="Select"></th><th>Development and subcontractor</th><th>Certificate</th><th className="notice-outbox-money">Notified sum</th><th>Notice deadline</th><th>Status</th><th aria-label="Actions"></th></tr></thead>
        <tbody>{visible.map(row=>{const state=noticeState(row),blocker=releaseBlocker(row,data,canIssue),open=expanded===row.id,held=emailHeld&&state.group==='progress'?'Held · email suspended':companySuspended&&row.releasable?'Release unavailable · company suspension':null;
          return <Fragment key={row.id}><tr className={[!['sent'].includes(state.group)&&['overdue','due_today','approaching'].includes(row.deadlineState)?'notice-outbox-urgent':'',open?'notice-outbox-row--open':''].join(' ')}>
            <td><input type="checkbox" aria-label={`Select certificate ${row.certificate_number}`} title={blocker||'Select for release'} disabled={!!blocker||busy} checked={selected.includes(row.id)} onChange={()=>toggle(row.id)}/></td>
            <td className="notice-outbox__party"><strong title={row.development_name}>{row.development_name}</strong><span title={row.package_description}>{row.package_description}</span></td>
            <td>Certificate {row.certificate_number}<span className="notice-outbox__sub">Payment Notice</span></td>
            <td className="notice-outbox-money">{money(row.notified_sum)}</td>
            <td>{ukDate(row.deadline)||'Unavailable'}{row.deadlineState==='overdue'?<span className="notice-outbox__due notice-outbox__due--late">Deadline passed</span>:row.deadlineState==='due_today'?<span className="notice-outbox__due notice-outbox__due--late">Due today</span>:row.deadlineState==='approaching'?<span className="notice-outbox__due">Due soon</span>:null}</td>
            <td><span className={`po-status-badge po-status-badge--${state.tone}`}>{state.label}</span>{held?<span className="notice-outbox__sub">{held}</span>:null}</td>
            <td className="notice-outbox__row-actions">{row.document_id?<button type="button" className="po-cert-workspace__link" onClick={()=>{setExpanded(row.id);showPreview(row);}}>View PDF</button>:null}<button type="button" className="po-cert-workspace__link" aria-expanded={open} onClick={()=>setExpanded(open?null:row.id)}>{open?'Close':'Details'}</button></td>
          </tr>{open?<tr className="notice-outbox-detail"><td colSpan="7"><div className="notice-outbox-detail__grid">
            <section><h3>Status</h3><p><strong>{state.label}.</strong> {state.key==='manual_recovered'?state.next:(row.reason||state.next)}</p>{row.recoveryAction&&state.group!=='sent'?<p><strong>Next step:</strong> {row.recoveryAction}</p>:null}<p className="notice-outbox__service">{row.serviceStatus||'Contractual service unverified'}. {SERVICE_NOTE}</p>
              {(row.events||[]).length?<ol className="notice-outbox__timeline" aria-label="Delivery history">{row.events.map((e,index)=><li key={index}><span>{ukDateTime(e.at)}</span>{EVENTS[e.kind]||e.kind.replaceAll('_',' ').replaceAll('.',' ')}</li>)}</ol>:null}</section>
            <section><h3>Recipient and authority</h3><dl className="notice-outbox__facts"><div><dt>Approved recipient</dt><dd>{row.approvedRecipient?.email||'Not recorded'}</dd></div><div><dt>Current verified recipient</dt><dd>{row.currentRecipient?.enabled?row.currentRecipient.email:'Unavailable'}</dd></div><div><dt>Approved by</dt><dd>{row.authority?.actor?.displayName||row.owner_membership_id||'Not recorded'}</dd></div><div><dt>Deadline escalation</dt><dd>{data?.policy?.settings?.escalationEmail||'Company settings required'}</dd></div></dl></section>
            <section><h3>Actions</h3>
              {row.status==='manual_recovered'?<p><a className="po-btn-primary notice-outbox__complete" href={`/?${new URLSearchParams({view:'certificates',development:row.development_id||'',package:row.order_key||'',certificate:row.certificate_id})}`}>Complete in certificate Notices</a></p>:null}
              {!blocker?<>{row.currentRecipient?.enabled&&row.currentRecipient.id!==row.approvedRecipient?.id?<label className="notice-outbox__check"><input type="checkbox" aria-label={`Confirm recipient for certificate ${row.certificate_number}`} checked={confirmations[row.id]?.recipientId===row.currentRecipient.id} onChange={e=>setConfirmation(row.id,{recipientId:e.target.checked?row.currentRecipient.id:null,email:e.target.checked?row.currentRecipient.email:null})}/>Authorise the newly verified contractual recipient</label>:null}
                <label className="notice-outbox__field">Recipient change or recovery reason<textarea rows="3" aria-label={`Release reason for certificate ${row.certificate_number}`} value={confirmations[row.id]?.reason||''} onChange={e=>setConfirmation(row.id,{reason:e.target.value})}/></label>
                <p className="notice-outbox__sub">Tick this notice in the register and use Release selected.</p></>:<p className="notice-outbox__unavailable">Release unavailable: {blocker}</p>}
              {row.manualRecoveryAvailable?canPrepare?<button type="button" className="po-list-btn-secondary" disabled={busy} onClick={()=>action(()=>createPaymentNotice(row.package_id,row.certificate_id,{reference:`REC-${row.id}`,basisOfCalculation:'Manual recovery after automated processing failure'}),'Manual notice draft created; continue in the certificate Notices workflow.')}>Create manual notice draft</button>:<p className="notice-outbox__unavailable">Manual recovery requires Payment Notice preparation permission.</p>:null}
              <a className="po-cert-workspace__link" href={`/?${new URLSearchParams({view:'certificates',development:row.development_id||'',package:row.order_key||'',certificate:row.certificate_id})}`}>Open certificate notices</a>
              {row.document_id?<button type="button" className="po-cert-workspace__link" onClick={()=>showPreview(row)}>{previewing(row)?'Hide PDF preview':'Preview PDF'}</button>:<p className="notice-outbox__sub">No issued document yet.</p>}</section>
            {previewing(row)?<section className="notice-outbox__preview" aria-label="Notice PDF preview">{preview.loading?<p role="status">Loading document…</p>:preview.error?<p role="alert">{preview.error}</p>:<><div className="notice-outbox__preview-bar"><span>Issued document (read-only)</span><a href={preview.url} target="_blank" rel="noopener noreferrer">Open in new tab</a><a href={preview.url} download={preview.name}>Download</a></div><iframe title={`Certificate ${row.certificate_number} notice PDF`} src={preview.url}/></>}</section>:null}
          </div></td></tr>:null}</Fragment>;})}</tbody></table></div>
      {data&&!visible.length?<p className="notice-outbox__empty">{items.length?'No notices match these filters.':'No notices yet. Notices appear here after Payment Approval; historical approvals are not enrolled automatically.'}</p>:null}
      {!data&&!error?<p role="status">Loading notices…</p>:null}
    </>}
  </section>;
}
