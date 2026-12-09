// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({read:vi.fn(),save:vi.fn(),withdraw:vi.fn(),refresh:vi.fn(),permissions:new Set(['variation_account.view','variation_account.create','variation_account.assess','variation_account.forecast_edit'])}));
vi.mock('../auth/BuildLiteAuthProvider',()=>({useBuildLitePermission:p=>mocks.permissions.has(p)}));
vi.mock('../api/paymentCertificates',()=>({listCumulativeVariations:mocks.read,saveCumulativeVariation:mocks.save,withdrawVariationAssessment:mocks.withdraw}));
vi.mock('../payments/paymentCertificateServerCache',()=>({refreshCertificatesForPackage:mocks.refresh}));
vi.mock('./LegacyCertificateVariationEvidence',()=>({LegacyVariationEvidence:()=> <p>Existing evidence recovery</p>}));
// PO-001 Slice 7A: the multi-code variation panel is mounted inside the Draft certificate (its own suite covers its behaviour).
const groupPanel=vi.hoisted(()=>({props:[]}));
vi.mock('./PackageVariationGroups',()=>({default:props=>{groupPanel.props.push(props);return <p>Multi-code variation panel for certificate {props.certificate?.id}</p>;}}));
import Workspace from './CumulativeCertificateVariations';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let host,root,data,changed;
const row=i=>({variationAccountItemId:'va-'+i,reference:`VA-${String(i).padStart(4,'0')}`,description:'Additional circulation pipework '+i,contractorPosition:1500,previousCertified:1500,previousClaim:1500,claimToDate:1500,assessmentToDate:1500,assessment:null,forecastStatus:'assessed',qsForecast:8000,token:'token-'+i,authority:{effectivePaymentAuthority:1500}});
const input=(name)=>host.querySelector(`[aria-label="${name}"]`);
const set=async(el,value)=>{await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));});};
const render=async(props={})=>act(async()=>{root.render(<Workspace packageId="package" certificate={{id:'certificate',version:2,status:'draft'}} editable onChanged={changed} {...props}/>);});
beforeEach(()=>{host=document.createElement('div');document.body.append(host);root=createRoot(host);changed=vi.fn();data={rows:Array.from({length:40},(_,i)=>row(i+1)),sources:[],baseToken:'base',application:{id:'app2',version:2},unmatchedClaims:[]};mocks.read.mockReset().mockImplementation(async()=>structuredClone(data));mocks.save.mockReset();mocks.refresh.mockReset().mockResolvedValue();});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
it('renders 40 compact cumulative rows, carries prior values, and keeps authority controls behind evidence',async()=>{
 await render();expect(host.querySelectorAll('tbody tr')).toHaveLength(40);expect(input('VA-0003 claim to date').value).toBe('1500');expect(input('VA-0003 QS assessment to date').value).toBe('');expect(host.textContent).toContain('Saved variation assessment this certificate: £0.00');expect(host.textContent).not.toContain('Existing evidence recovery');
});
it('Certificate 4 saves cumulative 8000 once, displays provisional 6500 separately, and preserves another dirty row and DOM identity',async()=>{
 await render();const tr=host.querySelector('[data-variation-id="va-3"]');await set(input('VA-0002 claim to date'),'2000');await set(input('VA-0003 claim to date'),'8000');await set(input('VA-0003 QS assessment to date'),'8000');expect(tr.textContent).toContain('£6,500.00');expect(tr.textContent).toContain('Provisional');expect(host.textContent).toContain('Saved variation assessment this certificate: £0.00');
 mocks.save.mockImplementation(async payload=>payload);mocks.save.mockImplementation(async(_p,_c,payload)=>{const target=data.rows[2];target.claimToDate=8000;target.assessmentToDate=8000;target.token='next';target.assessment={id:'assess',currentAssessment:6500,cumulativeCertified:8000,basis:'Agreed cumulative application assessment'};return {variationAccountItemId:'va-3'};});
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());expect(mocks.save).toHaveBeenCalledTimes(1);expect(mocks.save.mock.calls[0][2]).toMatchObject({claimToDate:'8000',assessmentToDate:'8000',reconcileContractorPosition:true,expectedToken:'token-3'});expect(input('VA-0002 claim to date').value).toBe('2000');expect(host.querySelector('[data-variation-id="va-3"]')).toBe(tr);expect(host.textContent).toContain('Saved variation assessment this certificate: £6,500.00');
});
it('validation preserves entered values and uncertain retry uses the exact original durable request',async()=>{
 await render();const tr=host.querySelector('[data-variation-id="va-1"]');await set(input('VA-0001 claim to date'),'8000');await set(input('VA-0001 QS assessment to date'),'8000');mocks.save.mockRejectedValueOnce(new Error('Lost response')).mockRejectedValueOnce(Object.assign(new Error('Stale previous certification'),{status:409}));
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());const first=mocks.save.mock.calls[0][2];expect(tr.textContent).toContain('outcome needs verification');await set(input('VA-0001 claim to date'),'9000');await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());expect(mocks.save.mock.calls[1][2]).toBe(first);expect(input('VA-0001 claim to date').value).toBe('9000');expect(tr.textContent).toContain('Stale previous certification');
});
it('a new row remains in place after canonical identity creation and subsequent refresh',async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');await set(input('New variation description'),'Dayworks');await set(input('New variation claim to date'),'100');await set(input('New variation QS assessment to date'),'100');
 mocks.save.mockImplementation(async()=>{data.rows.push({...row(41),variationAccountItemId:'new-va',reference:'VA-0041',claimToDate:100,assessmentToDate:100,previousCertified:0,assessment:{currentAssessment:100}});return {variationAccountItemId:'new-va'};});await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());expect(host.querySelectorAll('tbody tr')).toHaveLength(41);expect(host.querySelector('tbody tr:last-child')).toBe(tr);expect(tr.textContent).toContain('VA-0041');
});

it('server commit followed by refresh failure recovers a new VA without replay or a second row',async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');await set(input('New variation description'),'Dayworks');await set(input('New variation claim to date'),'100');await set(input('New variation QS assessment to date'),'100');
 mocks.save.mockImplementation(async()=>{data.rows.push({...row(41),variationAccountItemId:'created-before-refresh-failed',reference:'VA-0041',claimToDate:100,assessmentToDate:100,previousCertified:0,assessment:{currentAssessment:100}});mocks.read.mockRejectedValueOnce(new Error('Read unavailable'));return {variationAccountItemId:'created-before-refresh-failed'};});
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());expect(tr.textContent).toContain('needs verification');expect([...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').disabled).toBe(true);
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Refresh evidence').click());expect(host.querySelectorAll('tbody tr')).toHaveLength(41);expect(host.querySelector('tbody tr:last-child')).toBe(tr);expect(tr.textContent).toContain('VA-0041');expect(mocks.save).toHaveBeenCalledTimes(1);
});

it('application revision refresh retains unsaved input instead of restoring obsolete application identity',async()=>{
 await render();await set(input('VA-0003 claim to date'),'8000');data.application={id:'app3',version:3};data.rows[2].token='revision3-token';await render({applicationRefreshKey:1});expect(input('VA-0003 claim to date').value).toBe('8000');mocks.save.mockRejectedValueOnce(Object.assign(new Error('Refresh evidence before saving'),{status:409}));const tr=host.querySelector('[data-variation-id="va-3"]');await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());expect(mocks.save.mock.calls[0][2].applicationId).toBe('app3');expect(mocks.save.mock.calls[0][2].expectedToken).toBe('token-3');expect(input('VA-0003 claim to date').value).toBe('8000');
});

it('a saved Certificate 4 claim opens unassessed; changing only that claim sends no QS decision',async()=>{
 data.rows[2].claimToDate=8000;
 await render();expect(input('VA-0003 claim to date').value).toBe('8000');expect(input('VA-0003 QS assessment to date').value).toBe('');
 await set(input('VA-0003 claim to date'),'8500');
 mocks.save.mockImplementation(async()=>{data.rows[2].claimToDate=8500;return {variationAccountItemId:'va-3'};});
 await act(async()=>[...host.querySelector('[data-variation-id="va-3"]').querySelectorAll('button')].find(b=>b.textContent==='Save row').click());
 expect(mocks.save.mock.calls[0][2].assessmentToDate).toBeUndefined();expect(data.rows[2].assessment).toBeNull();
 expect(input('VA-0003 QS assessment to date').value).toBe('');
});

for(const status of [502,503,504])it(`uncertain ${status} creation recovers the original VA and retains later edits`,async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');
 await set(input('New variation description'),'Identical wording is not identity');await set(input('New variation claim to date'),'100');
 mocks.save.mockImplementationOnce(async()=>{data.rows.push({...row(41),variationAccountItemId:'created-va',reference:'VA-0041',claimToDate:100,previousCertified:0,assessment:null});throw Object.assign(new Error('Gateway response lost'),{status});}).mockResolvedValueOnce({variationAccountItemId:'created-va'});
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());const original=mocks.save.mock.calls[0][2];
 await set(input('New variation claim to date'),'200');const field=input('New variation claim to date');field.focus();
 expect(tr.textContent).toContain('Later edits retained');
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());
 expect(mocks.save.mock.calls[1][2]).toBe(original);expect(host.querySelectorAll('tbody tr')).toHaveLength(41);expect(host.querySelector('tbody tr:last-child')).toBe(tr);
 expect(input('VA-0041 claim to date').value).toBe('200');expect(document.activeElement).toBe(field);expect(tr.textContent).toContain('Unsaved changes');
 mocks.save.mockImplementationOnce(async()=>{data.rows[40].claimToDate=200;return {variationAccountItemId:'created-va'};});
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());
 const next=mocks.save.mock.calls[2][2];expect(next.requestId).not.toBe(original.requestId);expect(next.variationAccountItemId).toBe('created-va');expect(next.claimToDate).toBe('200');expect(next.assessmentToDate).toBeUndefined();
});

it('a permission rejection on uncertain recovery cannot establish that the original creation failed',async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');
 await set(input('New variation description'),'Recover original decision');await set(input('New variation claim to date'),'100');
 mocks.save.mockRejectedValueOnce(Object.assign(new Error('Gateway lost response'),{status:502})).mockRejectedValueOnce(Object.assign(new Error('Permission revoked'),{status:403}));
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row').click());const original=mocks.save.mock.calls[0][2];
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());
 expect(tr.textContent).toContain('outcome needs verification');expect([...tr.querySelectorAll('button')].some(b=>b.textContent==='Retry same save')).toBe(true);
 mocks.save.mockImplementationOnce(async()=>{data.rows.push({...row(41),variationAccountItemId:'recovered-va',reference:'VA-0041',claimToDate:100,previousCertified:0,assessment:null});return {variationAccountItemId:'recovered-va'};});
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());
 expect(mocks.save.mock.calls[2][2]).toBe(original);expect(host.querySelectorAll('tbody tr')).toHaveLength(41);
});

it('recorded claims are read-only until deliberately amended; reason and original request survive uncertainty',async()=>{
 data.rows[2].claimLineId='claim-3';data.rows[2].claimToDate=8000;data.rows[2].contractorReference='CPH-Q3';
 await render();expect(input('VA-0003 claim to date')).toBeNull();const tr=host.querySelector('[data-variation-id="va-3"]');expect(tr.textContent).toContain('Recorded current application claim');
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Amend claim').click());await set(input('VA-0003 claim to date'),'9000');const save=[...tr.querySelectorAll('button')].find(b=>b.textContent==='Save row');expect(save.disabled).toBe(true);
 await set(input('VA-0003 claim amendment reason'),'Revised monthly application received');mocks.save.mockRejectedValueOnce(Object.assign(new Error('Gateway lost'),{status:504}));await act(async()=>save.click());
 const request=mocks.save.mock.calls[0][2];expect(request.claimAmendmentReason).toBe('Revised monthly application received');expect(request.assessmentToDate).toBeUndefined();
 mocks.save.mockRejectedValueOnce(new Error('Still unavailable'));await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());expect(mocks.save.mock.calls[1][2]).toBe(request);expect(input('VA-0003 claim to date').value).toBe('9000');
});
it('a subsequent-period carry-forward remains easy to enter and is not labelled newly recorded',async()=>{
 await render();expect(input('VA-0003 claim to date').value).toBe('1500');expect(host.querySelector('[data-variation-id="va-3"]').textContent).toContain('Carried forward; not recorded');
});

it('locked authority never substitutes a later reversal into the original approval position',async()=>{data.rows[2].assessmentAuthority={unapprovedAmount:6500};data.rows[2].certificatePaymentAuthority=0;data.rows[2].approvalHistory={originalApprovalKnown:true,grantedAtOriginalApproval:6500,outstandingAtOriginalApproval:0,currentVariationOutstanding:6500};await render({certificate:{id:'certificate',status:'locked',version:2},editable:false});const tr=host.querySelector('[data-variation-id="va-3"]');expect(tr.textContent).toContain('Original approval covered');expect(tr.textContent).toContain('current authority shortfall');expect(tr.textContent).not.toContain('requires approval');});

it('Slice 7A: a Draft certificate mounts the multi-code variation panel with this certificate; refresh after its save reloads rows, certificate and parent',async()=>{
 groupPanel.props.length=0;await render();
 expect(host.textContent).toContain('Multi-code variation panel for certificate certificate');
 const props=groupPanel.props.at(-1);expect(props.packageId).toBe('package');expect(props.certificate).toMatchObject({id:'certificate',status:'draft'});
 const reads=mocks.read.mock.calls.length;await act(async()=>props.onChanged());
 expect(mocks.read.mock.calls.length).toBe(reads+1);expect(mocks.refresh).toHaveBeenCalledWith('package');expect(changed).toHaveBeenCalled();
});
it('Slice 7A: a submitted or read-only certificate does not mount the multi-code entry panel',async()=>{
 groupPanel.props.length=0;await render({certificate:{id:'certificate',version:3,status:'submitted'}});expect(groupPanel.props).toHaveLength(0);
 await render({editable:false});expect(groupPanel.props).toHaveLength(0);
});
// Valhalla UAT (S0019 Certificate 2, 9 Dec 2026): a variation group is one contractor variation in the
// Variations table; its lines are never separate editable claim rows, and its entry is hosted here.
const grouped=(i,line,code,vo,extra={})=>({...row(i),variationAccountItemId:'s19-'+line,reference:`VA-000${line}`,description:'Prelims additions: '+code,previousCertified:0,previousClaim:null,claimToDate:null,claimLineId:null,assessmentToDate:null,assessment:null,authority:{effectiveVoAuthority:vo},
 variationGroup:{id:'cv1',reference:'CV-0001',contractorReference:'VO01',description:'Prelims additions',version:4,line,costCode:code,currentClaim:null,allocatedClaim:null,separateClaimLineId:null},...extra});
it('Valhalla S0019 Certificate 2: CV-0001 is presented once in the Variations table with its VO01 reference, formal VO and cost-code lines; its entry opens in place',async()=>{
 groupPanel.props.length=0;data.rows=[row(9),grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render();
 const head=host.querySelector('[data-variation-group="CV-0001"]');
 expect(head.textContent).toContain('Contractor ref VO01');expect(head.textContent).toContain('One contractor variation across 2 cost codes');expect(head.textContent).toContain('£7,500.00');expect(head.textContent).toContain('No claim recorded');
 // The grouped lines show their own code, formal VO and certification but offer no per-line claim entry.
 const line1=host.querySelector('[data-variation-id="s19-1"]');expect(line1.textContent).toContain('VA-0001 · 3380');expect(line1.textContent).toContain('£2,500.00');
 expect(input('VA-0001 claim to date')).toBeNull();expect(input('VA-0002 QS assessment to date')).toBeNull();expect([...line1.querySelectorAll('button')].some(b=>b.textContent==='Save row')).toBe(false);
 // The ordinary single-code row keeps its existing entry.
 expect(input('VA-0009 claim to date')).toBeTruthy();expect([...host.querySelector('[data-variation-id="va-9"]').querySelectorAll('button')].some(b=>b.textContent==='Save row')).toBe(true);
 let props=groupPanel.props.at(-1);expect(props).toMatchObject({groupsInTable:true,certificate:{id:'certificate'}});expect(props.certificateRows.map(r=>r.variationAccountItemId)).toEqual(['va-9','s19-1','s19-2']);
 await act(async()=>[...head.querySelectorAll('button')].find(b=>b.textContent==='Claim and assess').click());
 props=groupPanel.props.at(-1);expect(props.openRequest.groupId).toBe('cv1');
 const entry=host.querySelector('.po-variation-group-entry');expect(entry.hidden).toBe(true);expect(props.formHosts.cv1).toBe(entry.querySelector('div'));
 await act(async()=>props.onActiveGroupChange('cv1'));expect(entry.hidden).toBe(false);expect(head.textContent).toContain('Entry open below');
 await act(async()=>groupPanel.props.at(-1).onChanged({groupReference:'CV-0001'}));expect(host.textContent).toContain('CV-0001 saved: claim and assessments recorded once for all its cost codes.');
});
it('Valhalla S0019 Certificate 2: a separately recorded per-line claim is explained with the governed revised-application route; saved allocations and certification are shown per line',async()=>{
 data.rows=[grouped(2,1,'3380',2500,{claimLineId:'line-1',claimToDate:1500,contractorReference:'VO01',assessment:{id:'a1',currentAssessment:1500},assessmentToDate:1500}),grouped(3,2,'3410',5000)];
 data.rows[0].variationGroup.separateClaimLineId='line-1';await render();
 expect(host.textContent).toContain('VA-0001 (VO01, £1,500.00) has a separate claim recorded on this application');expect(host.textContent).toContain('record a revised application in Stage 1');
 data.rows=[grouped(2,1,'3380',2500,{assessment:{id:'a1',currentAssessment:1500},assessmentToDate:1500}),grouped(3,2,'3410',5000,{assessment:{id:'a2',currentAssessment:2500},assessmentToDate:2500})];
 for(const r of data.rows){r.variationGroup.currentClaim={sequence:1,contractorClaim:4000,onThisCertificate:true};}data.rows[0].variationGroup.allocatedClaim=1500;data.rows[1].variationGroup.allocatedClaim=2500;
 await render({applicationRefreshKey:2});
 const head=host.querySelector('[data-variation-group="CV-0001"]');expect(head.textContent).toContain('£4,000.00');expect(head.textContent).toContain('Claim 1 · this application');
 const line2=host.querySelector('[data-variation-id="s19-2"]');expect(line2.textContent).toContain('Allocated from CV-0001 claim 1');expect(line2.textContent).toContain('£2,500.00');
 expect(host.textContent).not.toContain('separate claim recorded');expect(host.textContent).toContain('Saved variation assessment this certificate: £4,000.00');
});
