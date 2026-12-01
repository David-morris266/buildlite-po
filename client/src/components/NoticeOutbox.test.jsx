// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const api=vi.hoisted(()=>({getNoticeOutbox:vi.fn(),releaseNotices:vi.fn(),saveNoticePolicy:vi.fn(),saveNoticeRecipient:vi.fn()}));
vi.mock('../api/noticeOutbox',()=>api);
vi.mock('../api/paymentNotices',()=>({createPaymentNotice:vi.fn()}));
let permissions=[];
vi.mock('../auth/BuildLiteAuthProvider',()=>({useBuildLitePermission:key=>permissions.includes(key)}));
import NoticeOutbox from './NoticeOutbox';
let root,host;
const base={id:'job',status:'awaiting_release',outcome:'prepare',releasable:true,certificate_number:1,development_name:'Welford Road',package_description:'Central Plumbing',notified_sum:5890,deadline:'2026-11-30',deadlineState:'approaching',serviceStatus:'Contractual service unverified',reason:'Verified company recipient required',authority:{actor:{displayName:'Commercial Director'}},events:[]};
const outbox=(items=[base],extra={})=>({enabled:true,suspended:false,items,packages:[],recipients:[],policy:{id:'p1',created_at:'2026-12-01T10:00:00Z',settings:{active:true,mode:'batch',segregation:false,fromEmail:'notices@valhalla.example',displayName:'Valhalla Homes',replyTo:'qs@valhalla.example',replyToMonitored:true,warningDays:3,escalationEmail:'cd@valhalla.example',suspended:false}},...extra});
const button=label=>[...host.querySelectorAll('button')].find(b=>b.textContent.startsWith(label));
const rows=()=>[...host.querySelectorAll('tbody > tr:not(.notice-outbox-detail)')];
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);permissions=[];
 api.getNoticeOutbox.mockResolvedValue(outbox());api.releaseNotices.mockResolvedValue({results:[{id:'job',ok:true}]});});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.clearAllMocks();});

it('keeps the register compact with UK dates, money, status and evidence one click away without implying service',async()=>{
 await act(async()=>root.render(<NoticeOutbox/>));const row=rows()[0];expect(row.children).toHaveLength(7);expect(row.textContent).toContain('£5,890.00');expect(row.textContent).toContain('30 Nov 2026');expect(row.textContent).toContain('Due soon');expect(row.textContent).toContain('Prepared');
 expect(row.querySelector('td:nth-child(4)').className).toContain('notice-outbox-money');
 await act(async()=>button('Details').click());const detail=host.querySelector('.notice-outbox-detail');expect(detail.textContent).toContain('Contractual service unverified');expect(detail.textContent).toContain('not proof of contractual service');expect(detail.textContent).toContain('Verified company recipient required');
});
it('releases selected notices once, then refreshes without repeating the write',async()=>{
 await act(async()=>root.render(<NoticeOutbox/>));await act(async()=>rows()[0].querySelector('input').click());const release=button('Release selected');expect(release.disabled).toBe(false);await act(async()=>release.click());expect(api.releaseNotices).toHaveBeenCalledExactlyOnceWith(['job'],{});expect(host.textContent).toContain('Each certificate was processed separately');
});
it('uncertain response asks for verification and never automatically retries release',async()=>{
 api.releaseNotices.mockRejectedValue(new Error('Response lost'));await act(async()=>root.render(<NoticeOutbox/>));await act(async()=>rows()[0].querySelector('input').click());await act(async()=>button('Release selected').click());expect(host.querySelector('[role="alert"]').textContent).toContain('verify the outcome');expect(api.releaseNotices).toHaveBeenCalledTimes(1);
});
it('shows approved and newly verified recipients and sends deliberate confirmation plus reason',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox([{...base,approvedRecipient:{id:'old',email:'old@subcontract.test'},currentRecipient:{id:'new',email:'new@subcontract.test',enabled:true}}]));
 await act(async()=>root.render(<NoticeOutbox/>));await act(async()=>button('Details').click());expect(host.textContent).toContain('old@subcontract.test');expect(host.textContent).toContain('new@subcontract.test');
 await act(async()=>host.querySelector('input[aria-label="Confirm recipient for certificate 1"]').click());const reason=host.querySelector('textarea[aria-label="Release reason for certificate 1"]');expect(reason.rows).toBe(3);
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(reason,'Reviewed signed change');reason.dispatchEvent(new Event('input',{bubbles:true}));});
 await act(async()=>rows()[0].querySelector('input').click());await act(async()=>button('Release selected').click());
 expect(api.releaseNotices).toHaveBeenCalledWith(['job'],{job:{recipientId:'new',email:'new@subcontract.test',reason:'Reviewed signed change'}});
});
it('distinguishes delivered, provider accepted, rejected, uncertain and suspended states and filters by status and development',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox([
  {...base,id:'a',status:'accepted',releasable:false,certificate_number:2,events:[{kind:'email.delivered',at:'2026-12-01T09:30:00Z'}]},
  {...base,id:'b',status:'accepted',releasable:false,certificate_number:3,development_name:'Hawthorn Gardens'},
  {...base,id:'c',status:'failed',submission_state:'rejected',releasable:true,certificate_number:4},
  {...base,id:'d',status:'uncertain',releasable:false,provider_id:null,certificate_number:5},
  {...base,id:'e',status:'ready',releasable:false,certificate_number:6},
 ],{suspended:true}));
 await act(async()=>root.render(<NoticeOutbox/>));
 expect(host.textContent).toContain('You can still release prepared notices');
 expect(rows().map(r=>r.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Rejected · not sent'),expect.stringContaining('Submission uncertain'),expect.stringContaining('Held · email suspended')]));
 expect(rows()).toHaveLength(3);
 await act(async()=>button('Dispatch history').click());expect(rows().map(r=>r.querySelector('td:nth-child(6)').textContent)).toEqual(['Delivered to mailbox','Provider accepted']);
 await act(async()=>[...host.querySelectorAll('button')].find(b=>/^All \d/.test(b.textContent)).click());const select=host.querySelector('select');await act(async()=>{select.value='Hawthorn Gardens';select.dispatchEvent(new Event('change',{bubbles:true}));});expect(rows()).toHaveLength(1);
 await act(async()=>button('Details').click());expect(host.querySelector('.notice-outbox-detail').textContent).toContain('Release unavailable: Already in dispatch history');
});
it('explains why release and recovery are unavailable instead of offering dead controls',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox([{...base,status:'uncertain',releasable:false,manualRecoveryAvailable:true}]));
 await act(async()=>root.render(<NoticeOutbox/>));const box=rows()[0].querySelector('input');expect(box.disabled).toBe(true);expect(box.title).toContain('never resends automatically');
 await act(async()=>button('Details').click());const detail=host.querySelector('.notice-outbox-detail').textContent;expect(detail).toContain('Release unavailable');expect(detail).toContain('Manual recovery requires Payment Notice preparation permission');expect(button('Create manual notice draft')).toBeUndefined();
});
it('offers settings only with company permission and keeps the no-fallback-sender safeguard visible',async()=>{
 await act(async()=>root.render(<NoticeOutbox/>));expect(button('Notice and email settings')).toBeUndefined();
 permissions=['company_settings.manage'];await act(async()=>root.render(<NoticeOutbox/>));await act(async()=>button('Notice and email settings').click());
 expect(host.textContent).toContain('Company notice settings');expect(host.textContent).toContain('no fallback sender');expect(host.textContent).toContain('Notice dispatch (operations control)');
});

const two=()=>[{...base,id:'w1',certificate_number:11,development_name:'Welford Road',package_description:'Groundworks Ltd'},{...base,id:'h1',certificate_number:21,development_name:'Hawthorn Gardens',package_description:'Roofing Ltd'}];
const releaseLabel=()=>button('Release selected').textContent;
const choose=async(selector,value)=>{const el=host.querySelector(selector);await act(async()=>{Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));});};
it('P1: development, search and status filters clear selections so hidden notices can never be released',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox(two()));await act(async()=>root.render(<NoticeOutbox/>));
 for(const r of rows())await act(async()=>r.querySelector('input').click());expect(releaseLabel()).toBe('Release selected (2)');
 await choose('select','Hawthorn Gardens');expect(rows()).toHaveLength(1);expect(releaseLabel()).toBe('Release selected');expect(button('Release selected').disabled).toBe(true);
 await act(async()=>rows()[0].querySelector('input').click());expect(releaseLabel()).toBe('Release selected (1)');
 await choose('input[type=search]','roof');expect(releaseLabel()).toBe('Release selected');
 await act(async()=>rows()[0].querySelector('input').click());await act(async()=>button('Prepared').click());expect(releaseLabel()).toBe('Release selected');
 await act(async()=>rows()[0].querySelector('input').click());await act(async()=>button('Release selected').click());expect(api.releaseNotices).toHaveBeenCalledExactlyOnceWith(['h1'],{});
});
it('P1: refresh reconciles selections against visible, still-eligible notices',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox(two()));await act(async()=>root.render(<NoticeOutbox/>));
 for(const r of rows())await act(async()=>r.querySelector('input').click());expect(releaseLabel()).toBe('Release selected (2)');
 api.getNoticeOutbox.mockResolvedValue(outbox([{...two()[0],status:'pending',releasable:false},two()[1]]));
 await act(async()=>button('Refresh').click());expect(releaseLabel()).toBe('Release selected (1)');
 await act(async()=>button('Release selected').click());expect(api.releaseNotices).toHaveBeenCalledExactlyOnceWith(['h1'],{});
});
it('P1: partial success removes released notices and keeps only visible eligible failures selected',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox(two()));api.releaseNotices.mockResolvedValue({results:[{id:'w1',ok:true},{id:'h1',ok:false,message:'Verified contractual recipient is missing or withdrawn.'}]});
 await act(async()=>root.render(<NoticeOutbox/>));for(const r of rows())await act(async()=>r.querySelector('input').click());
 api.getNoticeOutbox.mockResolvedValue(outbox([{...two()[0],status:'pending',releasable:false},two()[1]]));
 await act(async()=>button('Release selected').click());
 expect(api.releaseNotices).toHaveBeenCalledExactlyOnceWith(['w1','h1'],{});expect(host.textContent).toContain('1 notice released');
 expect(host.querySelector('[role="alert"]').textContent).toContain('1 notice was not released');expect(releaseLabel()).toBe('Release selected (1)');
 expect(rows().find(r=>r.textContent.includes('Certificate 21')).querySelector('input').checked).toBe(true);
});
it('P2: manual recovery stays open as an action requiring completion in the manual workflow',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox([{...base,id:'m',status:'manual_recovered',releasable:false,recoveryAction:'Continue the existing certificate Notices workflow for the manual draft'},{...base,id:'s',status:'accepted',releasable:false,certificate_number:9}]));
 await act(async()=>root.render(<NoticeOutbox/>));expect(rows()).toHaveLength(1);expect(rows()[0].textContent).toContain('Manual completion required');
 await act(async()=>button('Action required').click());expect(rows()).toHaveLength(1);
 await act(async()=>button('Details').click());const detail=host.querySelector('.notice-outbox-detail');expect(detail.textContent).toContain('Complete and issue it in the certificate Notices workflow');expect(detail.textContent).toContain('Next step:');expect(detail.querySelector('a.notice-outbox__complete').textContent).toBe('Complete in certificate Notices');
 await act(async()=>button('Dispatch history').click());expect(rows().map(r=>r.textContent)).toEqual([expect.stringContaining('Provider accepted')]);
 expect(host.textContent).not.toContain('Sent and closed');
});
it('company suspension makes release unavailable, while platform suspension still authorises into a held queue',async()=>{
 const company=outbox([base]);company.policy.settings.suspended=true;api.getNoticeOutbox.mockResolvedValue(company);
 await act(async()=>root.render(<NoticeOutbox/>));const box=rows()[0].querySelector('input');expect(box.disabled).toBe(true);expect(box.title).toContain('Company notice email is suspended');
 expect(host.textContent).toContain('release is unavailable until the suspension is lifted');expect(rows()[0].textContent).toContain('Release unavailable · company suspension');
 await act(async()=>root.unmount());root=createRoot(host);api.getNoticeOutbox.mockResolvedValue(outbox([base],{suspended:true}));
 await act(async()=>root.render(<NoticeOutbox/>));expect(host.textContent).toContain('authorised into a held queue');
 await act(async()=>rows()[0].querySelector('input').click());await act(async()=>button('Release selected').click());expect(api.releaseNotices).toHaveBeenCalledTimes(1);expect(host.textContent).toContain('released into the held queue');
 await act(async()=>root.unmount());root=createRoot(host);api.getNoticeOutbox.mockResolvedValue(outbox([base],{enabled:false}));
 await act(async()=>root.render(<NoticeOutbox/>));expect(host.textContent).toContain('switched off by operations, so notices cannot be released');expect(button('Release selected').disabled).toBe(true);
});
it('overdue and due-today open notices are lifted above other notices while server order is otherwise kept',async()=>{
 api.getNoticeOutbox.mockResolvedValue(outbox([{...base,id:'x',status:'exception',releasable:false,certificate_number:1,deadlineState:'upcoming'},{...base,id:'y',certificate_number:2,deadlineState:'upcoming'},{...base,id:'z',certificate_number:3,deadlineState:'due_today'},{...base,id:'q',status:'exception',releasable:false,certificate_number:4,deadlineState:'overdue'}]));
 await act(async()=>root.render(<NoticeOutbox/>));expect(rows().map(r=>r.querySelector('td:nth-child(3)').textContent.replace('Payment Notice',''))).toEqual(['Certificate 3','Certificate 4','Certificate 1','Certificate 2']);
});
