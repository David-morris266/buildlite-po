// @vitest-environment jsdom
import React,{act} from 'react';import {createRoot} from 'react-dom/client';import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const read=vi.hoisted(()=>vi.fn());vi.mock('../api/paymentNotices',()=>({getPaymentAuthority:read}));
import NoticeDeadlineSummary from './NoticeDeadlineSummary';
let host,root;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
beforeEach(()=>{host=document.createElement('div');document.body.append(host);root=createRoot(host);read.mockReset();});afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
const render=async()=>act(async()=>root.render(<NoticeDeadlineSummary packageId="package" certificate={{id:'certificate',version:2,status:'draft'}}/>));
it('uses server risk classification without a browser-clock deadline calculation',async()=>{
 read.mockResolvedValue({readiness:{paymentNotice:{state:'missing',deadline:{date:'2026-12-12',state:'upcoming',riskState:'approaching'}}}});await render();expect(host.textContent).toContain('12 Dec 2026');expect(host.textContent).toContain('Approaching deadline');
});
it('an internally issued notice is not presented as outstanding overdue or served',async()=>{
 read.mockResolvedValue({readiness:{paymentNotice:{state:'issued',deadline:{date:'2026-10-01',state:'overdue'}}}});await render();expect(host.textContent).toContain('Internally issued; contractual service unverified');expect(host.textContent).not.toContain('Overdue');expect(host.querySelector('.po-cert-deadline--urgent')).toBeNull();
});
it('failed reads disclose unavailable readiness rather than inventing a deadline',async()=>{
 read.mockRejectedValue(new Error('Network failed'));await render();expect(host.textContent).toContain('readiness unavailable');expect(host.textContent).toContain('Unavailable');
});

it('missing contractual valuation date is actionable without substituting a browser date',async()=>{
 read.mockResolvedValue({readiness:{paymentNotice:{state:'missing'}}});const open=vi.fn();await act(async()=>root.render(<NoticeDeadlineSummary packageId="package" certificate={{id:'certificate',status:'draft',paymentTimetable:{reasons:['Required contractual_valuation_date is unavailable.']}}} onOpenTimetable={open}/>));
 expect(host.textContent).toContain('Contractual valuation date required');await act(async()=>host.querySelector('button').click());expect(open).toHaveBeenCalledOnce();
});
