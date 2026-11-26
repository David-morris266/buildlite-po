// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const api=vi.hoisted(()=>({getNoticeOutbox:vi.fn(),releaseNotices:vi.fn(),saveNoticePolicy:vi.fn(),saveNoticeRecipient:vi.fn()}));
vi.mock('../api/noticeOutbox',()=>api);
let permissions=[];
vi.mock('../auth/BuildLiteAuthProvider',()=>({useBuildLitePermission:key=>permissions.includes(key)}));
import NoticeOutbox from './NoticeOutbox';
let root,host;
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);permissions=[];
 api.getNoticeOutbox.mockResolvedValue({enabled:true,suspended:false,items:[{id:'job',status:'awaiting_release',releasable:true,certificate_number:1,development_name:'Welford Road',package_description:'Central Plumbing',notified_sum:5890,deadline:'2026-11-30',deadlineState:'approaching',serviceStatus:'Contractual service unverified',reason:'Verified company recipient required',authority:{actor:{displayName:'Commercial Director'}},events:[]}],packages:[],recipients:[]});
 api.releaseNotices.mockResolvedValue({results:[{id:'job',ok:true}]});});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.clearAllMocks();});
it('keeps the worklist concise, with evidence inline and no assumption that issue proves service',async()=>{
 await act(async()=>root.render(<NoticeOutbox/>));const row=host.querySelector('tbody tr');expect(row.children).toHaveLength(7);expect(row.textContent).toContain('£5,890.00');expect(row.querySelector('details').textContent).toContain('Contractual service unverified');expect(row.querySelector('details').textContent).toContain('Verified company recipient required');expect(row.textContent).toContain('Due soon');expect(row.querySelector('td:nth-child(4)').className).toContain('notice-outbox-money');
});
it('releases selected notices once, then refreshes without repeating the write',async()=>{
 await act(async()=>root.render(<NoticeOutbox/>));await act(async()=>host.querySelector('tbody input').click());const release=[...host.querySelectorAll('button')].find(b=>b.textContent==='Release selected');expect(release.disabled).toBe(false);await act(async()=>release.click());expect(api.releaseNotices).toHaveBeenCalledExactlyOnceWith(['job'],{});expect(host.textContent).toContain('each certificate was processed separately');
});
it('leaves permission decisions server-authoritative and hides settings without company permission',async()=>{
 await act(async()=>root.render(<NoticeOutbox/>));expect(host.textContent).not.toContain('Company dispatch policy');permissions=['company_settings.manage'];await act(async()=>root.render(<NoticeOutbox/>));expect(host.textContent).toContain('Company dispatch policy');expect(host.textContent).toContain('no fallback sender');
});
it('uncertain response asks for verification and never automatically retries release',async()=>{
 api.releaseNotices.mockRejectedValue(new Error('Response lost'));await act(async()=>root.render(<NoticeOutbox/>));await act(async()=>host.querySelector('tbody input').click());await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Release selected').click());expect(host.querySelector('[role="alert"]').textContent).toContain('verify the outcome');expect(api.releaseNotices).toHaveBeenCalledTimes(1);
});
it('shows old and newly verified recipients and sends deliberate confirmation plus reason',async()=>{
 const original=await api.getNoticeOutbox();api.getNoticeOutbox.mockResolvedValue({...original,items:[{...original.items[0],approvedRecipient:{id:'old',email:'old@subcontract.test'},currentRecipient:{id:'new',email:'new@subcontract.test',enabled:true}}]});
 await act(async()=>root.render(<NoticeOutbox/>));expect(host.textContent).toContain('old@subcontract.test');expect(host.textContent).toContain('new@subcontract.test');
 await act(async()=>host.querySelector('input[aria-label="Confirm recipient for certificate 1"]').click());const reason=host.querySelector('textarea[aria-label="Release reason for certificate 1"]');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(reason,'Reviewed signed change');reason.dispatchEvent(new Event('input',{bubbles:true}));});
 await act(async()=>host.querySelector('tbody input').click());await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Release selected').click());
 expect(api.releaseNotices).toHaveBeenCalledWith(['job'],{job:{recipientId:'new',email:'new@subcontract.test',reason:'Reviewed signed change'}});
});
