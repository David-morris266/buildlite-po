// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const api=vi.hoisted(()=>({saveNoticePolicy:vi.fn(),saveNoticeRecipient:vi.fn()}));
vi.mock('../api/noticeOutbox',()=>api);
import NoticeOutboxSettings,{policyErrors} from './NoticeOutboxSettings';
let root,host;
const settings={active:true,mode:'batch',segregation:false,fromEmail:'notices@valhalla.example',displayName:'Valhalla Homes',replyTo:'qs@valhalla.example',replyToMonitored:true,warningDays:3,escalationEmail:'cd@valhalla.example',suspended:true};
const data={enabled:false,suspended:true,senderVerified:false,policy:{id:'p1',created_at:'2026-12-01T10:00:00Z',actor:{displayName:'Commercial Director'},settings},packages:[{id:'pkg',development_name:'Welford Road',supplier_label:'Notice Test Contractor Ltd'}],recipients:[{id:'r1',package_id:'pkg',email:'notices@contractor.example',enabled:true,created_at:'2026-11-28T09:00:00Z'}]};
const field=label=>[...host.querySelectorAll('label')].find(l=>l.textContent.startsWith(label)).querySelector('input,select,textarea');
const type=async(el,value)=>act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));});
const button=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.startsWith(label));
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);api.saveNoticePolicy.mockResolvedValue({ok:true});api.saveNoticeRecipient.mockResolvedValue({ok:true});});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.clearAllMocks();});

it('separates operations readiness from routine company settings and keeps suspension in advanced controls',async()=>{
 await act(async()=>root.render(<NoticeOutboxSettings data={data}/>));
 const readiness=host.querySelector('.notice-settings__readiness').textContent;expect(readiness).toContain('Notice dispatch (operations control)');expect(readiness).toContain('Switched off');expect(readiness).toContain('There is no fallback sender');expect(readiness).toContain('Suspended by the company');
 expect(host.querySelector('.notice-settings__advanced').open).toBe(false);expect(host.querySelector('.notice-settings__advanced').textContent).toContain('Suspend all notice emails');
 expect(host.textContent).toContain('notices@contractor.example');expect(host.textContent).toContain('Verified');
 expect(button('Save notice settings').disabled).toBe(true);
});
it('validates fields inline, keeps entries on failure and confirms a successful save',async()=>{
 const onSaved=vi.fn();await act(async()=>root.render(<NoticeOutboxSettings data={data} onSaved={onSaved}/>));
 await type(field('Reply-to address'),'not-an-email');expect(host.textContent).toContain('Unsaved changes');
 await act(async()=>button('Save notice settings').click());expect(api.saveNoticePolicy).not.toHaveBeenCalled();expect(host.textContent).toContain('Enter a valid email address');expect(host.textContent).toContain('Correct the highlighted fields');
 await type(field('Reply-to address'),'replies@valhalla.example');api.saveNoticePolicy.mockRejectedValueOnce(new Error('Server unavailable.'));
 await act(async()=>button('Save notice settings').click());expect(host.textContent).toContain('Your entries have been kept');expect(field('Reply-to address').value).toBe('replies@valhalla.example');
 await act(async()=>button('Save notice settings').click());expect(api.saveNoticePolicy).toHaveBeenLastCalledWith({...settings,replyTo:'replies@valhalla.example'});expect(onSaved).toHaveBeenCalled();expect(host.querySelector('.notice-settings__ok').textContent).toContain('Notice settings saved');
});
it('mirrors the server policy rules, including the monitored reply-to and warning-day range',()=>{
 expect(policyErrors(settings)).toEqual({});
 expect(Object.keys(policyErrors({...settings,replyToMonitored:false,warningDays:31,displayName:'<x>'}))).toEqual(['displayName','replyTo','warningDays']);
});
