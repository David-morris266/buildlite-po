/** @vitest-environment jsdom */
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ list:vi.fn(),review:vi.fn(),update:vi.fn(),submit:vi.fn(),codes:vi.fn(async()=>[]) }));
vi.mock('../api/variationOrders', () => ({
  approveAndIssueVariationOrder:vi.fn(),listDirectVariationOrderOverlaps:mocks.list,
  reviewDirectVariationOrderOverlaps:mocks.review,submitVariationOrder:mocks.submit,updateVariationOrder:mocks.update,
}));
vi.mock('../admin/companyStore', () => ({ getCompanySettings: () => ({ companyName:'Test Company' }) }));
vi.mock('../admin/costCodeMasterStore', () => ({ listActiveCostCodesForSelect:mocks.codes }));
vi.mock('../commercial/commercialEvents', () => ({ notifyCommercialChanged:vi.fn() }));
vi.mock('./PrelimsCostCodePicker', () => ({ default:({options,value,onChange}) => <select aria-label="Line cost code" value={value} onChange={e=>onChange(e.target.value)}>{options.map(row=><option key={row.id} value={row.code}>{row.code}</option>)}</select> }));
vi.mock('./PODrawerShell', () => ({ default:({children}) => <div>{children}</div> }));
import VariationOrderDrawer from './VariationOrderDrawer';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const vo={id:'vo-1',packageId:'package-1',status:'approved',version:3,sourcePoNumber:'S0001',supplierLabel:'Supplier',developmentName:'Development',description:'Direct instruction',vatTreatment:'inherit',retentionTreatment:'inherit',lines:[{id:'line-1',costCodeId:'code-1',costCode:'5000',description:'Work',netValue:750}],sourceCommercialEvents:[],sourceLineAllocations:[],audit:[],termsOverride:{directInstruction:{schemaVersion:'direct_vo_v1',treatment:'independent'}}};
const button=(host,label)=>[...host.querySelectorAll('button')].find(item=>item.textContent===label);
function inputValue(element,value){Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(element,value);element.dispatchEvent(new Event('input',{bubbles:true}));}

describe('VariationOrderDrawer direct overlap re-review',()=>{
  afterEach(()=>{vi.clearAllMocks();document.body.innerHTML='';});
  it('requires visible current evidence and acknowledgement before saving the re-review',async()=>{
    mocks.list.mockResolvedValue({records:[{type:'commercial_event',id:'ce-2',reference:'CE-0002',status:'submitted'}]});
    mocks.review.mockResolvedValue({...vo,status:'submitted',approvedAt:null,approvedBy:null,version:4,audit:[{id:'approval-1',action:'approve'},{id:'audit-1',action:'overlap_reviewed',priorStatus:'approved',newStatus:'submitted'}]});
    const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
    await act(async()=>root.render(<VariationOrderDrawer open variationOrder={vo} onClose={()=>{}}/>));
    await act(async()=>button(host,'Review current overlaps').click());
    expect(host.textContent).toContain('CE-0002');
    const save=button(host,'Save overlap re-review');expect(save.disabled).toBe(true);
    const reviewLabel=[...host.querySelectorAll('label')].find(label=>label.textContent.includes('Re-review reason'));
    await act(async()=>{inputValue(reviewLabel.querySelector('textarea'), 'Reviewed the new CE as separate instructed work');host.querySelector('input[type="checkbox"]').click();});
    expect(button(host,'Save overlap re-review').disabled).toBe(false);
    await act(async()=>button(host,'Save overlap re-review').click());
    expect(mocks.review).toHaveBeenCalledWith('vo-1',{version:3,reason:'Reviewed the new CE as separate instructed work',reviewedEvidence:[{type:'commercial_event',id:'ce-2'}]});
    expect(host.textContent).toContain('Submitted');
    await act(async()=>root.unmount());
  });
});


describe('direct draft package cost-code recovery',()=>{
 afterEach(()=>{vi.clearAllMocks();document.body.innerHTML='';});
 // Exact hosted shape: package code held as the lowercased picker label, line carries the label, no canonical ID.
 const hosted={...vo,status:'draft',sourcePoNumber:'S0017',packageCostCode:'5571 — external works',description:'Further works to plot 3 drainage runs',lines:[{...vo.lines[0],costCode:'5571 — External Works',costCodeId:null,costCodeSourceEvidence:'5571 — External Works',netValue:1750}],packageCostCodeAuthority:{state:'resolved',costCodeId:'code-5571',code:'5571',description:'External Works'}};
 it('inherits the package code for the hosted label-coded draft without any picker, then saves and submits',async()=>{
  mocks.codes.mockResolvedValue([{id:'code-5571',code:'5571'},{id:'code-4110',code:'4110'}]);
  const saved={...hosted,version:4,lines:[{...hosted.lines[0],costCode:'5571',costCodeId:'code-5571',costCodeDescription:'External Works'}]};
  mocks.update.mockRejectedValueOnce(new Error('Gateway unavailable')).mockResolvedValue(saved);
  mocks.submit.mockResolvedValue({...saved,status:'submitted',version:5});
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<VariationOrderDrawer open variationOrder={hosted}/>));
  expect(host.querySelector('select')).toBeNull();
  expect(host.textContent).toContain('5571 — External Works');expect(host.textContent).toContain('Package cost code');
  expect(host.textContent).not.toContain('Needs Cost Code confirmation');
  expect(button(host,'Submit').disabled).toBe(false);
  await act(async()=>button(host,'Save Draft').click());expect(host.querySelector('[role="alert"]').textContent).toContain('Gateway unavailable');
  await act(async()=>button(host,'Save Draft').click());
  expect(host.querySelector('[role="alert"]')).toBeNull();expect(host.textContent).toContain('Draft saved');expect(host.textContent).toContain('Package cost code confirmed');
  expect(mocks.update.mock.calls.at(-1)[1].lines[0]).toMatchObject({costCode:'5571 — External Works',netValue:1750});
  await act(async()=>button(host,'Submit').click());expect(mocks.submit).toHaveBeenCalledWith('vo-1',4);expect(host.textContent).toContain('Variation Order submitted');
  await act(async()=>root.unmount());
 });
 it('submits an existing unsaved hosted draft in one action; the server confirms the inherited code',async()=>{
  mocks.update.mockResolvedValue({...hosted,version:4});mocks.submit.mockResolvedValue({...hosted,status:'submitted',version:5});
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<VariationOrderDrawer open variationOrder={hosted}/>));
  await act(async()=>button(host,'Submit').click());
  expect(mocks.update).toHaveBeenCalledTimes(1);expect(mocks.update.mock.calls[0][1].lines[0]).toMatchObject({costCode:'5571 — External Works',costCodeId:null});
  expect(mocks.submit).toHaveBeenCalledWith('vo-1',4);expect(host.textContent).toContain('Variation Order submitted');
  await act(async()=>root.unmount());
 });
 it('keeps save and submit feedback when the parent echoes the saved VO back, as production parents do',async()=>{
  const saved={...hosted,version:4,lines:[{...hosted.lines[0],costCode:'5571',costCodeId:'code-5571',costCodeDescription:'External Works'}]};
  mocks.update.mockResolvedValue(saved);mocks.submit.mockResolvedValue({...saved,status:'submitted',version:5});
  function Parent(){const [current,setCurrent]=useState(hosted);return <VariationOrderDrawer open variationOrder={current} onChanged={setCurrent}/>;}
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<Parent/>));
  await act(async()=>button(host,'Save Draft').click());expect(host.textContent).toContain('Draft saved');expect(host.textContent).toContain('Package cost code confirmed');
  await act(async()=>button(host,'Submit').click());expect(host.textContent).toContain('Variation Order submitted');
  await act(async()=>root.unmount());
 });
 it('explains unresolved canonical authority and its route instead of an empty dropdown',async()=>{
  const missing={...hosted,packageCostCodeAuthority:{state:'missing',message:'Package cost code 5571 is not in Company Cost Codes. A Cost Code administrator must add it; this draft is retained and can then be submitted without re-entry.'}};
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<VariationOrderDrawer open variationOrder={missing}/>));
  expect(host.querySelector('select')).toBeNull();expect(host.textContent).not.toContain('No matches');
  expect(host.querySelector('[role="alert"]').textContent).toContain('A Cost Code administrator must add it');
  expect(button(host,'Submit').disabled).toBe(true);expect(button(host,'Save Draft').disabled).toBe(false);
  await act(async()=>root.unmount());
 });
 // Product Owner decision (7 December 2026): a VO line may use any active company cost code.
 it('keeps an existing alternative on its own line and offers every active company cost code',async()=>{
  mocks.codes.mockResolvedValue([{id:'code-5571',code:'5571'},{id:'code-4110',code:'4110'},{id:'code-9999',code:'9999'}]);
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<VariationOrderDrawer open variationOrder={{...vo,status:'draft',packageCostCode:'5571',lines:[{...vo.lines[0],costCode:'4110',costCodeId:'code-4110'}]}}/>));
  expect([...host.querySelector('select').options].map(o=>o.value)).toEqual(['5571','4110','9999']);await act(async()=>root.unmount());
 });
});
