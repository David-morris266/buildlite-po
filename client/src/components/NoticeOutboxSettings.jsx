import {useEffect,useMemo,useState} from 'react';
import {saveNoticePolicy,saveNoticeRecipient} from '../api/noticeOutbox';
import {ukDateTime} from './noticeOutboxFormat';

// Server validation (validatePolicy) remains authoritative; these checks only give
// immediate field-level feedback before the same rules are applied on save.
const DEFAULTS={active:false,mode:'batch',segregation:false,fromEmail:'',displayName:'',replyTo:'',replyToMonitored:false,warningDays:3,escalationEmail:'',suspended:true};
const EMAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
export function policyErrors(p){
  const e={};
  if(!p.displayName.trim())e.displayName='Enter the sender name subcontractors will see.';
  else if(p.displayName.length>120||/[<>\r\n]/.test(p.displayName))e.displayName='Use up to 120 characters, without < or >.';
  if(!EMAIL.test(p.fromEmail.trim()))e.fromEmail='Enter a valid email address.';
  if(!EMAIL.test(p.replyTo.trim()))e.replyTo='Enter a valid email address.';
  else if(!p.replyToMonitored)e.replyTo='Confirm that this mailbox is monitored.';
  if(!EMAIL.test(p.escalationEmail.trim()))e.escalationEmail='Enter a valid email address.';
  if(!Number.isInteger(Number(p.warningDays))||p.warningDays===''||Number(p.warningDays)<0||Number(p.warningDays)>30)e.warningDays='Enter whole days from 0 to 30.';
  return e;
}
const blankRecipient={packageId:'',email:'',verificationBasis:'',enabled:true};

function Field({label,error,hint,children}){return <label className="notice-settings__field"><span>{label}</span>{children}{error?<small className="notice-settings__error" role="alert">{error}</small>:hint?<small>{hint}</small>:null}</label>;}
function Ready({ok,label,detail}){return <li className={ok?'is-ready':'is-held'}><span className={`po-status-badge po-status-badge--${ok?'success':'warning'}`}>{ok?'Ready':'Not ready'}</span><strong>{label}</strong><small>{detail}</small></li>;}

export default function NoticeOutboxSettings({data,onSaved}){
  const saved=data?.policy?.settings||DEFAULTS;
  const [policy,setPolicy]=useState(saved),[touched,setTouched]=useState(false),[state,setState]=useState({busy:false,message:'',error:''});
  const [recipient,setRecipient]=useState(blankRecipient),[recipientState,setRecipientState]=useState({busy:false,message:'',error:''});
  useEffect(()=>{setPolicy(data?.policy?.settings||DEFAULTS);setTouched(false);},[data?.policy?.id]);
  const errors=touched?policyErrors(policy):{};
  const dirty=useMemo(()=>JSON.stringify(policy)!==JSON.stringify(saved),[policy,saved]);
  const set=(field,value)=>setPolicy(current=>({...current,[field]:value}));
  const packages=data?.packages||[];
  const recipients=(data?.recipients||[]).map(r=>({...r,pkg:packages.find(p=>p.id===r.package_id)}));
  async function savePolicy(event){event.preventDefault();setTouched(true);if(Object.keys(policyErrors(policy)).length){setState({busy:false,message:'',error:'Correct the highlighted fields before saving.'});return;}
    setState({busy:true,message:'',error:''});
    try{await saveNoticePolicy({...policy,warningDays:Number(policy.warningDays)});await onSaved?.();setState({busy:false,message:`Notice settings saved ${ukDateTime(new Date().toISOString())}. Notices already approved keep the settings frozen at approval and may need review.`,error:''});}
    catch(e){setState({busy:false,message:'',error:`${e.message} Your entries have been kept.`});}}
  async function saveRecipient(event){event.preventDefault();setRecipientState({busy:true,message:'',error:''});
    try{await saveNoticeRecipient(recipient.packageId,recipient);setRecipient(blankRecipient);await onSaved?.();setRecipientState({busy:false,message:'Contractual recipient recorded. Earlier recipient evidence is retained.',error:''});}
    catch(e){setRecipientState({busy:false,message:'',error:`${e.message} Your entries have been kept.`});}}

  return <div className="notice-settings">
    <section className="notice-settings__card" aria-labelledby="notice-readiness-title"><h3 id="notice-readiness-title">Email readiness</h3>
      <p>Notices are emailed only when every item below is ready. Items marked as operations controls are managed by BuildLite operations and cannot be changed here.</p>
      <ul className="notice-settings__readiness">
        <Ready ok={!!data?.enabled} label="Notice dispatch (operations control)" detail={data?.enabled?'Switched on for this environment.':'Switched off for this environment.'}/>
        <Ready ok={!!data&&!data.suspended} label="Platform suspension (operations control)" detail={data?.suspended?'All notice email is suspended.':'Not suspended.'}/>
        <Ready ok={!!data?.senderVerified} label="Sending address verified (operations control)" detail={data?.senderVerified?`${saved.fromEmail} is verified.`:'Operations must verify the company From address with the email provider. There is no fallback sender.'}/>
        <Ready ok={!!saved.active} label="Company notice settings active" detail={saved.active?'Active.':'Inactive: notices will not be released.'}/>
        <Ready ok={!saved.suspended} label="Company email suspension" detail={saved.suspended?'Suspended by the company.':'Not suspended.'}/>
      </ul>
      {data?.policy?<p className="notice-settings__meta">Current settings saved {ukDateTime(data.policy.created_at)}{data.policy.actor?.displayName?` by ${data.policy.actor.displayName}`:''}.</p>:<p className="notice-settings__meta">No company notice settings have been saved yet.</p>}
    </section>

    <form className="notice-settings__card" onSubmit={savePolicy} noValidate aria-labelledby="notice-company-title">
      <h3 id="notice-company-title">Company notice settings</h3>
      <fieldset><legend>Sender and replies</legend><div className="notice-settings__grid">
        <Field label="Sender name" error={errors.displayName} hint="Shown to subcontractors as the email sender."><input value={policy.displayName} onChange={e=>set('displayName',e.target.value)}/></Field>
        <Field label="From address" error={errors.fromEmail} hint="Must be verified by operations before emails can be sent."><input type="email" value={policy.fromEmail} onChange={e=>set('fromEmail',e.target.value)}/></Field>
        <Field label="Reply-to address" error={errors.replyTo}><input type="email" value={policy.replyTo} onChange={e=>set('replyTo',e.target.value)}/></Field>
        <label className="notice-settings__check"><input type="checkbox" checked={policy.replyToMonitored} onChange={e=>set('replyToMonitored',e.target.checked)}/>The reply-to mailbox is monitored</label>
      </div></fieldset>
      <fieldset><legend>Release and deadlines</legend><div className="notice-settings__grid">
        <Field label="Release method"><select value={policy.mode} onChange={e=>set('mode',e.target.value)}><option value="batch">Release from the Outbox by an authorised user</option><option value="automatic">Release automatically after Payment Approval</option></select></Field>
        <Field label="Deadline warning (days)" error={errors.warningDays}><input className="notice-settings__days" type="number" min="0" max="30" step="1" value={policy.warningDays} onChange={e=>set('warningDays',e.target.value===''?'':Number(e.target.value))}/></Field>
        <Field label="Deadline escalation address" error={errors.escalationEmail}><input type="email" value={policy.escalationEmail} onChange={e=>set('escalationEmail',e.target.value)}/></Field>
        <label className="notice-settings__check"><input type="checkbox" checked={policy.segregation} onChange={e=>set('segregation',e.target.checked)}/>A different user must release notices from the approver</label>
        <label className="notice-settings__check"><input type="checkbox" checked={policy.active} onChange={e=>set('active',e.target.checked)}/>Company notice settings active</label>
      </div></fieldset>
      <details className="notice-settings__advanced"><summary>Advanced operational controls</summary>
        <label className="notice-settings__check"><input type="checkbox" checked={policy.suspended} onChange={e=>set('suspended',e.target.checked)}/>Suspend all notice emails for this company</label>
        <p>Emergency stop. While suspended, prepared notices are held and nothing is emailed. Lifting the company suspension does not lift operations controls.</p></details>
      <div className="notice-settings__save"><button className="po-btn-primary" disabled={state.busy||!dirty}>{state.busy?'Saving…':'Save notice settings'}</button>
        {dirty&&!state.busy?<span className="notice-settings__dirty">Unsaved changes</span>:null}
        {state.message?<span role="status" className="notice-settings__ok">{state.message}</span>:null}
        {state.error?<span role="alert" className="notice-settings__error">{state.error}</span>:null}</div>
    </form>

    <section className="notice-settings__card" aria-labelledby="notice-recipient-title"><h3 id="notice-recipient-title">Contractual notice recipients</h3>
      <p>Only an email address confirmed for contractual notices may receive Payment Notices. A general supplier contact is not enough.</p>
      {recipients.length?<table className="notice-settings__recipients"><thead><tr><th>Subcontract</th><th>Recipient</th><th>Status</th><th>Recorded</th></tr></thead><tbody>{recipients.map(r=><tr key={r.id}><td>{r.pkg?`${r.pkg.development_name} · ${r.pkg.supplier_label||r.pkg.order_key}`:r.package_id}</td><td>{r.email}</td><td><span className={`po-status-badge po-status-badge--${r.enabled?'success':'muted'}`}>{r.enabled?'Verified':'Withdrawn'}</span></td><td>{ukDateTime(r.created_at)}</td></tr>)}</tbody></table>:<p className="notice-settings__meta">No contractual recipients recorded yet.</p>}
      <form onSubmit={saveRecipient} className="notice-settings__grid notice-settings__recipient-form">
        <Field label="Subcontract"><select required value={recipient.packageId} onChange={e=>setRecipient({...recipient,packageId:e.target.value})}><option value="">Choose subcontract</option>{packages.map(p=><option key={p.id} value={p.id}>{p.development_name} · {p.supplier_label||p.order_key}</option>)}</select></Field>
        <Field label="Contractual email"><input required type="email" value={recipient.email} onChange={e=>setRecipient({...recipient,email:e.target.value})}/></Field>
        <Field label="Evidence of contractual agreement" hint="For example the subcontract clause or signed notice form."><textarea required rows="3" value={recipient.verificationBasis} onChange={e=>setRecipient({...recipient,verificationBasis:e.target.value})}/></Field>
        <label className="notice-settings__check"><input type="checkbox" checked={recipient.enabled} onChange={e=>setRecipient({...recipient,enabled:e.target.checked})}/>Confirmed for contractual email notices</label>
        <div className="notice-settings__save"><button className="po-list-btn-secondary" disabled={recipientState.busy}>{recipientState.busy?'Recording…':'Record recipient'}</button>
          {recipientState.message?<span role="status" className="notice-settings__ok">{recipientState.message}</span>:null}{recipientState.error?<span role="alert" className="notice-settings__error">{recipientState.error}</span>:null}</div>
      </form>
    </section>
  </div>;
}
