/** @vitest-environment jsdom */
import { act } from 'react';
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
 it('offers only permitted codes, clears a failed-save error after correction, saves canonical identity and submits',async()=>{
  mocks.codes.mockResolvedValue([{id:'code-5571',code:'5571'},{id:'code-4110',code:'4110'}]);
  const draft={...vo,status:'draft',sourcePoNumber:'S0017',packageCostCode:'5571',description:'Further works to plot 3 drainage runs',lines:[{...vo.lines[0],costCode:'5571',costCodeId:'code-5571',netValue:1750}]};
  mocks.update.mockRejectedValueOnce(new Error('Use the package cost code for this Variation Order.')).mockResolvedValue({...draft,version:4});
  mocks.submit.mockResolvedValue({...draft,status:'submitted',version:5});
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<VariationOrderDrawer open variationOrder={draft}/>));
  expect([...host.querySelector('select').options].map(o=>o.value)).toEqual(['5571']);
  await act(async()=>button(host,'Save Draft').click());expect(host.querySelector('[role="alert"]').textContent).toContain('Use the package cost code');
  await act(async()=>{host.querySelector('select').dispatchEvent(new Event('change',{bubbles:true}));});
  expect(host.querySelector('[role="alert"]')).toBeNull();
  await act(async()=>button(host,'Save Draft').click());
  expect(host.textContent).toContain('Draft saved');expect(host.textContent).toContain('Cost Code confirmed');
  expect(mocks.update.mock.calls.at(-1)[1].lines[0]).toMatchObject({costCodeId:'code-5571',costCode:'5571',netValue:1750});
  await act(async()=>button(host,'Submit').click());expect(mocks.submit).toHaveBeenCalledWith('vo-1',4);expect(host.textContent).toContain('Variation Order submitted');
  await act(async()=>root.unmount());
 });
 it('retains an existing historical alternative on its own line without offering new alternatives',async()=>{
  mocks.codes.mockResolvedValue([{id:'code-5571',code:'5571'},{id:'code-4110',code:'4110'},{id:'code-9999',code:'9999'}]);
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
  await act(async()=>root.render(<VariationOrderDrawer open variationOrder={{...vo,status:'draft',packageCostCode:'5571',lines:[{...vo.lines[0],costCode:'4110',costCodeId:'code-4110'}]}}/>));
  expect([...host.querySelector('select').options].map(o=>o.value)).toEqual(['5571','4110']);await act(async()=>root.unmount());
 });
});
