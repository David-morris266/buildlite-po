// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({read:vi.fn(),save:vi.fn(),withdraw:vi.fn(),refresh:vi.fn(),groupSave:vi.fn(),apps:vi.fn(),revise:vi.fn(),permissions:new Set(['variation_account.view','variation_account.create','variation_account.assess','variation_account.forecast_edit'])}));
vi.mock('../auth/BuildLiteAuthProvider',()=>({useBuildLitePermission:p=>mocks.permissions.has(p)}));
vi.mock('../api/paymentCertificates',()=>({listCumulativeVariations:mocks.read,saveCumulativeVariation:mocks.save,withdrawVariationAssessment:mocks.withdraw}));
vi.mock('../api/variationAccounts',()=>({saveVariationGroup:mocks.groupSave}));
vi.mock('../api/paymentApplications',()=>({listPaymentApplications:mocks.apps,revisePaymentApplication:mocks.revise}));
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
// Approved design (10 Dec 2026): one Save records every changed variation.
const saveAll=async()=>act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());
const key=async(el,k,extra={})=>act(async()=>{el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,...extra}));});
const render=async(props={})=>act(async()=>{root.render(<Workspace packageId="package" certificate={{id:'certificate',version:2,status:'draft'}} editable onChanged={changed} {...props}/>);});
beforeEach(()=>{host=document.createElement('div');document.body.append(host);root=createRoot(host);changed=vi.fn();data={rows:Array.from({length:40},(_,i)=>row(i+1)),sources:[],baseToken:'base',application:{id:'app2',version:2},unmatchedClaims:[]};mocks.read.mockReset().mockImplementation(async()=>structuredClone(data));mocks.save.mockReset();mocks.groupSave.mockReset();mocks.apps.mockReset();mocks.revise.mockReset();mocks.permissions.delete('application.record');mocks.refresh.mockReset().mockResolvedValue();});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
it('renders 40 compact cumulative rows, carries prior values, and keeps authority controls behind evidence',async()=>{
 await render();expect(host.querySelectorAll('tbody tr')).toHaveLength(40);expect(input('VA-0003 claim to date').value).toBe('1500');expect(input('VA-0003 QS assessment to date').value).toBe('');expect(host.textContent).toContain('Saved variation assessment this certificate: £0.00');expect(host.textContent).not.toContain('Existing evidence recovery');
});
it('Certificate 4: one Save saves cumulative 8000 once with another changed row, displays provisional 6500 separately, and preserves DOM identity',async()=>{
 await render();const tr=host.querySelector('[data-variation-id="va-3"]');await set(input('VA-0002 claim to date'),'2000');await set(input('VA-0003 claim to date'),'8000');await set(input('VA-0003 QS assessment to date'),'8000');expect(tr.textContent).toContain('£6,500.00');expect(tr.textContent).toContain('Provisional');expect(host.textContent).toContain('Saved variation assessment this certificate: £0.00');
 mocks.save.mockImplementation(async(_p,_c,payload)=>{if(payload.variationAccountItemId==='va-2'){data.rows[1].claimToDate=2000;data.rows[1].token='next-2';return {variationAccountItemId:'va-2'};}const target=data.rows[2];target.claimToDate=8000;target.assessmentToDate=8000;target.token='next';target.assessment={id:'assess',currentAssessment:6500,cumulativeCertified:8000,basis:'Agreed cumulative application assessment'};return {variationAccountItemId:'va-3'};});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());expect(mocks.save).toHaveBeenCalledTimes(2);expect(mocks.save.mock.calls[0][2]).toMatchObject({variationAccountItemId:'va-2',claimToDate:'2000'});expect(mocks.save.mock.calls[1][2]).toMatchObject({claimToDate:'8000',assessmentToDate:'8000',reconcileContractorPosition:true,expectedToken:'token-3'});expect(input('VA-0002 claim to date').value).toBe('2000');expect(host.textContent).toContain('Saved 2 variations.');expect(host.querySelector('[data-variation-id="va-3"]')).toBe(tr);expect(host.textContent).toContain('Saved variation assessment this certificate: £6,500.00');
});
it('validation preserves entered values and uncertain retry uses the exact original durable request',async()=>{
 await render();const tr=host.querySelector('[data-variation-id="va-1"]');await set(input('VA-0001 claim to date'),'8000');await set(input('VA-0001 QS assessment to date'),'8000');mocks.save.mockRejectedValueOnce(new Error('Lost response')).mockRejectedValueOnce(Object.assign(new Error('Stale previous certification'),{status:409}));
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());const first=mocks.save.mock.calls[0][2];expect(tr.textContent).toContain('outcome needs verification');await set(input('VA-0001 claim to date'),'9000');await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());expect(mocks.save.mock.calls[1][2]).toBe(first);expect(input('VA-0001 claim to date').value).toBe('9000');expect(tr.textContent).toContain('Stale previous certification');
});
it('a new row remains in place after canonical identity creation and subsequent refresh',async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');await set(input('New variation description'),'Dayworks');await set(input('New variation claim to date'),'100');await set(input('New variation QS assessment to date'),'100');
 mocks.save.mockImplementation(async()=>{data.rows.push({...row(41),variationAccountItemId:'new-va',reference:'VA-0041',claimToDate:100,assessmentToDate:100,previousCertified:0,assessment:{currentAssessment:100}});return {variationAccountItemId:'new-va'};});await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());expect(host.querySelectorAll('tbody tr')).toHaveLength(41);expect(host.querySelector('tbody tr:last-child')).toBe(tr);expect(tr.textContent).toContain('VA-0041');
});

it('server commit followed by refresh failure recovers a new VA without replay or a second row',async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');await set(input('New variation description'),'Dayworks');await set(input('New variation claim to date'),'100');await set(input('New variation QS assessment to date'),'100');
 mocks.save.mockImplementation(async()=>{data.rows.push({...row(41),variationAccountItemId:'created-before-refresh-failed',reference:'VA-0041',claimToDate:100,assessmentToDate:100,previousCertified:0,assessment:{currentAssessment:100}});mocks.read.mockRejectedValueOnce(new Error('Read unavailable'));return {variationAccountItemId:'created-before-refresh-failed'};});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());expect(tr.textContent).toContain('needs verification');await saveAll();expect(mocks.save).toHaveBeenCalledTimes(1);expect(host.querySelector('.po-variation-savebar').textContent).toContain('1 saved but awaiting verification; entries are kept and nothing will be re-sent. Refresh evidence to confirm; submission is held until then. New variation: saved, awaiting verification (Read unavailable); refresh evidence to confirm.');expect([...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').disabled).toBe(true);
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Refresh evidence').click());expect(host.querySelectorAll('tbody tr')).toHaveLength(41);expect(host.querySelector('tbody tr:last-child')).toBe(tr);expect(tr.textContent).toContain('VA-0041');expect(mocks.save).toHaveBeenCalledTimes(1);
});

it('application revision refresh retains unsaved input instead of restoring obsolete application identity',async()=>{
 await render();await set(input('VA-0003 claim to date'),'8000');data.application={id:'app3',version:3};data.rows[2].token='revision3-token';await render({applicationRefreshKey:1});expect(input('VA-0003 claim to date').value).toBe('8000');mocks.save.mockRejectedValueOnce(Object.assign(new Error('Refresh evidence before saving'),{status:409}));await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());expect(mocks.save.mock.calls[0][2].applicationId).toBe('app3');expect(mocks.save.mock.calls[0][2].expectedToken).toBe('token-3');expect(input('VA-0003 claim to date').value).toBe('8000');
});

it('a saved Certificate 4 claim opens unassessed; changing only that claim sends no QS decision',async()=>{
 data.rows[2].claimToDate=8000;
 await render();expect(input('VA-0003 claim to date').value).toBe('8000');expect(input('VA-0003 QS assessment to date').value).toBe('');
 await set(input('VA-0003 claim to date'),'8500');
 mocks.save.mockImplementation(async()=>{data.rows[2].claimToDate=8500;return {variationAccountItemId:'va-3'};});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());
 expect(mocks.save.mock.calls[0][2].assessmentToDate).toBeUndefined();expect(data.rows[2].assessment).toBeNull();
 expect(input('VA-0003 QS assessment to date').value).toBe('');
});

for(const status of [502,503,504])it(`uncertain ${status} creation recovers the original VA and retains later edits`,async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');
 await set(input('New variation description'),'Identical wording is not identity');await set(input('New variation claim to date'),'100');
 mocks.save.mockImplementationOnce(async()=>{data.rows.push({...row(41),variationAccountItemId:'created-va',reference:'VA-0041',claimToDate:100,previousCertified:0,assessment:null});throw Object.assign(new Error('Gateway response lost'),{status});}).mockResolvedValueOnce({variationAccountItemId:'created-va'});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());const original=mocks.save.mock.calls[0][2];
 await set(input('New variation claim to date'),'200');const field=input('New variation claim to date');field.focus();
 expect(tr.textContent).toContain('Later edits retained');
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());
 expect(mocks.save.mock.calls[1][2]).toBe(original);expect(host.querySelectorAll('tbody tr')).toHaveLength(41);expect(host.querySelector('tbody tr:last-child')).toBe(tr);
 expect(input('VA-0041 claim to date').value).toBe('200');expect(document.activeElement).toBe(field);expect(tr.textContent).toContain('Unsaved changes');
 mocks.save.mockImplementationOnce(async()=>{data.rows[40].claimToDate=200;return {variationAccountItemId:'created-va'};});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());
 const next=mocks.save.mock.calls[2][2];expect(next.requestId).not.toBe(original.requestId);expect(next.variationAccountItemId).toBe('created-va');expect(next.claimToDate).toBe('200');expect(next.assessmentToDate).toBeUndefined();
});

it('a permission rejection on uncertain recovery cannot establish that the original creation failed',async()=>{
 await render();await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Add variation').click());const tr=host.querySelector('tbody tr:last-child');
 await set(input('New variation description'),'Recover original decision');await set(input('New variation claim to date'),'100');
 mocks.save.mockRejectedValueOnce(Object.assign(new Error('Gateway lost response'),{status:502})).mockRejectedValueOnce(Object.assign(new Error('Permission revoked'),{status:403}));
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click());const original=mocks.save.mock.calls[0][2];
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());
 expect(tr.textContent).toContain('outcome needs verification');expect([...tr.querySelectorAll('button')].some(b=>b.textContent==='Retry same save')).toBe(true);
 mocks.save.mockImplementationOnce(async()=>{data.rows.push({...row(41),variationAccountItemId:'recovered-va',reference:'VA-0041',claimToDate:100,previousCertified:0,assessment:null});return {variationAccountItemId:'recovered-va'};});
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Retry same save').click());
 expect(mocks.save.mock.calls[2][2]).toBe(original);expect(host.querySelectorAll('tbody tr')).toHaveLength(41);
});

it('recorded claims are read-only until deliberately amended; reason and original request survive uncertainty',async()=>{
 data.rows[2].claimLineId='claim-3';data.rows[2].claimToDate=8000;data.rows[2].contractorReference='CPH-Q3';
 await render();expect(input('VA-0003 claim to date')).toBeNull();const tr=host.querySelector('[data-variation-id="va-3"]');expect(tr.textContent).toContain('Recorded current application claim');
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Amend claim').click());await set(input('VA-0003 claim to date'),'9000');const save={click:()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').click()};await act(async()=>save.click());expect(mocks.save).not.toHaveBeenCalled();expect(tr.textContent).toContain('record the reason for amending the recorded claim');expect(input('VA-0003 claim to date').value).toBe('9000');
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
// Approved certificate usability design (Product Owner, 10 Dec 2026): multi-code variations are entered
// inline in the one Variations table and saved through the existing governed group save.
const groupSaved=(claims,cumulatives)=>async()=>{const total=claims.reduce((t,v)=>t+v,0);data.rows.filter(r=>r.variationGroup).forEach((r,i)=>{r.variationGroup.allocatedClaim=claims[i];r.variationGroup.currentClaim={sequence:1,contractorClaim:total,onThisCertificate:true};r.variationGroup.version=5;if(cumulatives){r.assessmentToDate=cumulatives[i];r.assessment={id:'a'+i,currentAssessment:cumulatives[i]-r.previousCertified,decision:'assessed',basis:'Agreed cumulative application assessment'};}});return {groupReference:'CV-0001'};};
it('Valhalla S0019 Certificate 2: CV-0001 is presented once with its VO01 reference, formal VO and cost-code lines entered inline; alternative allocation opens in place',async()=>{
 groupPanel.props.length=0;data.rows=[row(9),grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render();
 const head=host.querySelector('[data-variation-group="CV-0001"]');
 expect(head.textContent).toContain('Contractor ref VO01');expect(head.textContent).toContain('One contractor variation across 2 cost codes');expect(head.textContent).toContain('£7,500.00');expect(head.textContent).toContain('No claim recorded');
 const line1=host.querySelector('[data-variation-id="s19-1"]');expect(line1.textContent).toContain('VA-0001 · 3380');expect(line1.textContent).toContain('£2,500.00');
 // Cost-code lines take direct entry; there is no separate per-line claim row or per-row save.
 expect(input('VA-0001 · 3380 claimed to date')).toBeTruthy();expect(input('VA-0002 · 3410 assessed to date')).toBeTruthy();expect(input('VA-0001 claim to date')).toBeNull();
 expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Save row')).toBe(false);expect(input('VA-0009 claim to date')).toBeTruthy();
 let props=groupPanel.props.at(-1);expect(props).toMatchObject({groupsInTable:true,certificate:{id:'certificate'}});expect(props.certificateRows.map(r=>r.variationAccountItemId)).toEqual(['va-9','s19-1','s19-2']);
 // The allocation method selector is discreet and defaults to the contractor breakdown.
 const select=input('CV-0001 allocation method');expect(select.value).toBe('contractor_breakdown');
 await act(async()=>{Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'qs_allocation');select.dispatchEvent(new Event('change',{bubbles:true}));});
 props=groupPanel.props.at(-1);expect(props.openRequest).toMatchObject({groupId:'cv1',basis:'qs_allocation'});
 const entry=host.querySelector('.po-variation-group-entry');expect(entry.hidden).toBe(true);expect(props.formHosts.cv1).toBe(entry.querySelector('div'));
 await act(async()=>props.onActiveGroupChange('cv1'));expect(entry.hidden).toBe(false);expect(input('VA-0001 · 3380 claimed to date')).toBeNull();expect(head.textContent).toContain('Allocation form open below');
 await act(async()=>groupPanel.props.at(-1).onChanged({groupReference:'CV-0001'}));expect(host.textContent).toContain('CV-0001 saved: claim and assessments recorded once for all its cost codes.');
});
it('S0019 inline entry: one Save records CV-0001 once; its claim is the sum of its cost-code lines and each cumulative assessment becomes this certificate movement',async()=>{
 data.rows=[grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render();
 expect([...host.querySelectorAll('button')].find(b=>b.textContent==='Save variations').disabled).toBe(true);expect(host.textContent).toContain('All variation entries are saved.');
 await set(input('VA-0001 · 3380 claimed to date'),'1500');await set(input('VA-0002 · 3410 claimed to date'),'2500');
 const head=host.querySelector('[data-variation-group="CV-0001"]');expect(head.textContent).toContain('£4,000.00');expect(head.textContent).toContain('Sum of cost-code lines · unsaved');
 await set(input('VA-0001 · 3380 assessed to date'),'1500');await set(input('VA-0002 · 3410 assessed to date'),'2500');
 expect(host.querySelector('[data-variation-id="s19-2"]').textContent).toContain('Provisional');expect(host.textContent).toContain('1 variation with unsaved entries. Unsaved entries are not certified.');expect(host.textContent).toContain('Saved variation assessment this certificate: £0.00');
 mocks.groupSave.mockImplementation(groupSaved([1500,2500],[1500,2500]));
 await saveAll();
 expect(mocks.groupSave).toHaveBeenCalledTimes(1);expect(mocks.save).not.toHaveBeenCalled();
 expect(mocks.groupSave.mock.calls[0][0]).toMatchObject({packageId:'package',groupId:'cv1',expectedVersion:4,certificateId:'certificate',claim:{contractorClaim:4000,certificateId:'certificate'},allocation:{basis:'contractor_breakdown',lines:[{ref:'s19-1',value:1500},{ref:'s19-2',value:2500}]},assessments:[{ref:'s19-1',currentAssessment:1500,decision:'assessed',basis:'Agreed cumulative application assessment'},{ref:'s19-2',currentAssessment:2500,decision:'assessed',basis:'Agreed cumulative application assessment'}]});
 expect(host.textContent).toContain('Saved 1 variation.');expect(host.textContent).toContain('Saved variation assessment this certificate: £4,000.00');expect(input('VA-0002 · 3410 assessed to date').value).toBe('2500');expect(head.textContent).toContain('Claim 1 · this application');
 expect(mocks.refresh).toHaveBeenCalledWith('package');expect(changed).toHaveBeenCalled();
});
it('S0019 subsequent certificate: cumulative entry calculates movement from previous certification and asks for a reason only where the assessment differs from the claim',async()=>{
 data.rows=[grouped(2,1,'3380',2500,{previousCertified:1500}),grouped(3,2,'3410',5000,{previousCertified:2500})];data.rows[0].variationGroup.allocatedClaim=1500;data.rows[1].variationGroup.allocatedClaim=2500;
 for(const r of data.rows)r.variationGroup.currentClaim={sequence:1,contractorClaim:4000,onThisCertificate:false};await render();
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0001 · 3380 assessed to date').value).toBe('');
 await set(input('VA-0001 · 3380 claimed to date'),'2500');await set(input('VA-0002 · 3410 claimed to date'),'4000');
 await set(input('VA-0001 · 3380 assessed to date'),'2000');await set(input('VA-0002 · 3410 assessed to date'),'4000');
 const line1=host.querySelector('[data-variation-id="s19-1"]');expect(line1.textContent).toContain('£500.00');expect(input('VA-0001 · 3380 assessment reason')).toBeTruthy();expect(input('VA-0002 · 3410 assessment reason')).toBeNull();
 await saveAll();expect(mocks.groupSave).not.toHaveBeenCalled();expect(host.textContent).toContain('Nothing was saved.');expect(host.textContent).toContain('VA-0001 · 3380: give a reason');expect(input('VA-0001 · 3380 assessed to date').value).toBe('2000');
 await set(input('VA-0001 · 3380 assessment reason'),'Scaffold extension part complete');
 mocks.groupSave.mockImplementation(groupSaved([2500,4000],[2000,4000]));await saveAll();
 expect(mocks.groupSave.mock.calls[0][0]).toMatchObject({claim:{contractorClaim:6500},allocation:{basis:'contractor_breakdown',lines:[{ref:'s19-1',value:2500},{ref:'s19-2',value:4000}]},assessments:[{ref:'s19-1',currentAssessment:500,decision:'assessed',basis:'Scaffold extension part complete'},{ref:'s19-2',currentAssessment:1500,decision:'assessed',basis:'Agreed cumulative application assessment'}]});
 expect(host.textContent).toContain('Saved 1 variation.');
});
it('S0019 inline entry: an assessment-only change sends no claim; a partly entered claim is not sent',async()=>{
 data.rows=[grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];data.rows[0].variationGroup.allocatedClaim=1500;data.rows[1].variationGroup.allocatedClaim=2500;await render();
 await set(input('VA-0001 · 3380 assessed to date'),'1500');mocks.groupSave.mockImplementation(async()=>{data.rows[0].assessmentToDate=1500;data.rows[0].assessment={id:'a0',currentAssessment:1500,decision:'assessed'};return {groupReference:'CV-0001'};});await saveAll();
 const payload=mocks.groupSave.mock.calls[0][0];expect(payload.claim).toBeUndefined();expect(payload.allocation).toBeUndefined();expect(payload.assessments).toEqual([{ref:'s19-1',currentAssessment:1500,decision:'assessed',basis:'Agreed cumulative application assessment'}]);
 await set(input('VA-0002 · 3410 claimed to date'),'');await saveAll();expect(mocks.groupSave).toHaveBeenCalledTimes(1);expect(host.textContent).toContain('Enter claimed to date for every cost code of CV-0001');
});
it('one Save never implies all saved: an unconfirmed group save keeps its entries while another variation saves, then retries the identical request',async()=>{
 data.rows=[row(9),grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render();
 await set(input('VA-0009 claim to date'),'2000');await set(input('VA-0001 · 3380 claimed to date'),'1500');await set(input('VA-0002 · 3410 claimed to date'),'2500');
 expect(host.textContent).toContain('2 variations with unsaved entries.');
 mocks.save.mockImplementation(async()=>{data.rows[0].claimToDate=2000;return {variationAccountItemId:'va-9'};});mocks.groupSave.mockRejectedValueOnce(Object.assign(new Error('Gateway lost'),{status:502}));
 await saveAll();
 const bar=host.querySelector('.po-variation-savebar');expect(bar.textContent).toContain('Saved and verified 1 of 2. 1 not confirmed; Save retries the same request.');expect(bar.className).toContain('po-variation-savebar--failed');expect(bar.textContent).not.toContain('Saved 2');
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0001 · 3380 claimed to date').disabled).toBe(true);expect(host.querySelector('[data-variation-group="CV-0001"]').textContent).toContain('Save not confirmed');
 mocks.groupSave.mockImplementationOnce(groupSaved([1500,2500]));await saveAll();
 expect(mocks.groupSave).toHaveBeenCalledTimes(2);expect(mocks.groupSave.mock.calls[1][0]).toBe(mocks.groupSave.mock.calls[0][0]);expect(mocks.save).toHaveBeenCalledTimes(1);expect(host.textContent).toContain('Saved 1 variation.');expect(input('VA-0001 · 3380 claimed to date').disabled).toBe(false);
});
it('a definite rejection keeps the entries editable and offers Discard only after confirmation',async()=>{
 data.rows=[grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render();
 await set(input('VA-0001 · 3380 claimed to date'),'1500');await set(input('VA-0002 · 3410 claimed to date'),'2500');
 mocks.groupSave.mockRejectedValueOnce(Object.assign(new Error('The variation changed; refresh and re-enter.'),{status:409}));await saveAll();
 expect(host.textContent).toContain('Nothing was saved.');expect(host.textContent).toContain('CV-0001: The variation changed');expect(input('VA-0001 · 3380 claimed to date').disabled).toBe(false);expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Discard changes').click());expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Discard entries').click());expect(input('VA-0001 · 3380 claimed to date').value).toBe('');expect(host.textContent).toContain('Unsaved entries discarded.');
});
it('Excel-style entry: Enter and arrow keys move between editable cells in the same column; Ctrl+S saves',async()=>{
 data.rows=[row(7),grouped(2,1,'3380',2500),grouped(3,2,'3410',5000),row(8)];await render();
 const a=input('VA-0007 claim to date');a.focus();
 await key(a,'Enter');expect(document.activeElement).toBe(input('VA-0001 · 3380 claimed to date'));
 await key(document.activeElement,'ArrowDown');expect(document.activeElement).toBe(input('VA-0002 · 3410 claimed to date'));
 await key(document.activeElement,'Enter');expect(document.activeElement).toBe(input('VA-0008 claim to date'));
 await key(document.activeElement,'Enter',{shiftKey:true});expect(document.activeElement).toBe(input('VA-0002 · 3410 claimed to date'));
 const b=input('VA-0001 · 3380 assessed to date');b.focus();await key(b,'ArrowUp');expect(document.activeElement).toBe(input('VA-0007 QS assessment to date'));
 await set(input('VA-0008 claim to date'),'1600');mocks.save.mockResolvedValue({variationAccountItemId:'va-8'});
 await key(document.activeElement,'s',{ctrlKey:true});expect(mocks.save).toHaveBeenCalledTimes(1);expect(mocks.save.mock.calls[0][2]).toMatchObject({variationAccountItemId:'va-8',claimToDate:'1600'});
});
it('Valhalla S0019 recovery: a separately recorded per-line claim is explained, and Combine into CV-0001 is offered only with application authority',async()=>{
 data.rows=[grouped(2,1,'3380',2500,{claimLineId:'line-1',claimToDate:1500,contractorReference:'VO01',assessment:{id:'a1',currentAssessment:1500},assessmentToDate:1500}),grouped(3,2,'3410',5000)];
 data.rows[0].variationGroup.separateClaimLineId='line-1';await render();
 expect(host.textContent).toContain('VA-0001 (VO01, £1,500.00) is recorded on this application as a separate claim');expect(host.textContent).toContain('Record a revised application in Stage 1');
 expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Combine into CV-0001')).toBe(false);expect(input('VA-0001 · 3380 claimed to date')).toBeNull();
 // Saved allocations and certification are shown per line once combined and recorded.
 data.rows=[grouped(2,1,'3380',2500,{assessment:{id:'a1',currentAssessment:1500},assessmentToDate:1500}),grouped(3,2,'3410',5000,{assessment:{id:'a2',currentAssessment:2500},assessmentToDate:2500})];
 for(const r of data.rows){r.variationGroup.currentClaim={sequence:1,contractorClaim:4000,onThisCertificate:true};}data.rows[0].variationGroup.allocatedClaim=1500;data.rows[1].variationGroup.allocatedClaim=2500;
 await render({applicationRefreshKey:2});
 const head=host.querySelector('[data-variation-group="CV-0001"]');expect(head.textContent).toContain('£4,000.00');expect(head.textContent).toContain('Claim 1 · this application');
 expect(input('VA-0002 · 3410 claimed to date').value).toBe('2500');expect(host.textContent).not.toContain('separate claim');expect(host.textContent).toContain('Saved variation assessment this certificate: £4,000.00');
});
it('approved recovery: Combine into CV-0001 asks for explicit confirmation, revises the application through the governed revision, and keeps the £1,500 as an unsaved line claim',async()=>{
 mocks.permissions.add('application.record');
 data.rows=[grouped(2,1,'3380',2500,{claimLineId:'line-1',claimToDate:1500,contractorReference:'VO01',assessment:{id:'a1',currentAssessment:1500},assessmentToDate:1500}),grouped(3,2,'3410',5000)];data.rows[0].variationGroup.separateClaimLineId='line-1';
 const revised=vi.fn(async()=>{data.application={id:'app3',version:3};data.rows[0].claimLineId=null;data.rows[0].claimToDate=null;data.rows[0].variationGroup.separateClaimLineId=null;});
 await render({onApplicationRevised:revised});
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Combine into CV-0001').click());
 let dialog=document.querySelector('[role="dialog"]');expect(dialog.textContent).toContain('superseded and kept as history, including the separate claim line');expect(dialog.textContent).toContain('Saved assessments on this certificate are retained');expect(mocks.revise).not.toHaveBeenCalled();
 await act(async()=>[...dialog.querySelectorAll('button')].find(b=>b.textContent==='Cancel').click());expect(document.querySelector('[role="dialog"]')).toBeNull();expect(mocks.revise).not.toHaveBeenCalled();
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Combine into CV-0001').click());dialog=document.querySelector('[role="dialog"]');
 mocks.apps.mockResolvedValue([{id:'app1',status:'superseded'},{id:'app2',status:'recorded',applicationReference:'AFP2',receivedAt:'2026-12-01T00:00:00.000Z',cumulativeGrossClaimed:9000}]);mocks.revise.mockResolvedValue({id:'app3'});
 await act(async()=>[...dialog.querySelectorAll('button')].find(b=>b.textContent==='Revise application and combine').click());
 expect(mocks.apps).toHaveBeenCalledWith('package','certificate');
 expect(mocks.revise).toHaveBeenCalledWith('package','app2',expect.objectContaining({applicationReference:'AFP2',receivedAt:'2026-12-01',cumulativeGrossClaimed:9000,certificateId:'certificate',comment:expect.stringContaining('VO01 (VA-0001) into CV-0001')}));
 expect(revised).toHaveBeenCalledTimes(1);expect(document.querySelector('[role="dialog"]')).toBeNull();
 await render({onApplicationRevised:revised,applicationRefreshKey:1});
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0001 · 3380 assessed to date').value).toBe('1500');expect(host.textContent).toContain("Application revised. The separate claim is kept as history and saved assessments are retained. Enter CV-0001's claimed to date on each cost code, then Save.");expect(host.querySelector('[data-variation-id="s19-1"]').className).toContain('po-variation-row--dirty');
 await set(input('VA-0002 · 3410 claimed to date'),'2500');mocks.groupSave.mockImplementation(groupSaved([1500,2500]));await saveAll();
 expect(mocks.groupSave.mock.calls[0][0]).toMatchObject({claim:{contractorClaim:4000},allocation:{basis:'contractor_breakdown',lines:[{ref:'s19-1',value:1500},{ref:'s19-2',value:2500}]}});expect(mocks.groupSave.mock.calls[0][0].assessments).toBeUndefined();
});
it('a Combine that cannot confirm the current application changes nothing and says so',async()=>{
 mocks.permissions.add('application.record');
 data.rows=[grouped(2,1,'3380',2500,{claimLineId:'line-1',claimToDate:1500,contractorReference:'VO01'}),grouped(3,2,'3410',5000)];data.rows[0].variationGroup.separateClaimLineId='line-1';await render();
 mocks.apps.mockResolvedValue([{id:'app-other',status:'recorded'}]);
 await act(async()=>[...host.querySelectorAll('button')].find(b=>b.textContent==='Combine into CV-0001').click());
 await act(async()=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent==='Revise application and combine').click());
 expect(mocks.revise).not.toHaveBeenCalled();expect(document.querySelector('[role="dialog"]').textContent).toContain('The contractor application has changed since this page loaded');
});

// Codex assurance P1 (10 Dec 2026): a confirmed grouped write whose evidence refresh fails stays
// committed and awaiting verification; it is never cleared, re-sent or presented as verified.
const regroup=(r,id,reference)=>({...r,variationGroup:{...r.variationGroup,id,reference,contractorReference:reference==='CV-0002'?'VO02':'VO03'}});
const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent===text);
it('P1: a successful grouped write followed by a failed evidence refresh keeps the entries, holds submission and shows no stale totals; retries verify without replaying the write',async()=>{
 const dirty=vi.fn();data.rows=[grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render({onDirtyChange:dirty});
 await set(input('VA-0001 · 3380 claimed to date'),'1500');await set(input('VA-0002 · 3410 claimed to date'),'2500');
 await set(input('VA-0001 · 3380 assessed to date'),'1500');await set(input('VA-0002 · 3410 assessed to date'),'2500');
 mocks.groupSave.mockImplementation(async(...args)=>{const result=await groupSaved([1500,2500],[1500,2500])(...args);mocks.read.mockRejectedValueOnce(new Error('Read unavailable'));return result;});
 await saveAll();
 expect(mocks.groupSave).toHaveBeenCalledTimes(1);
 // Entered amounts are preserved, locked and identified as saved but awaiting verification.
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0002 · 3410 assessed to date').value).toBe('2500');expect(input('VA-0002 · 3410 assessed to date').disabled).toBe(true);
 expect(host.querySelector('[data-variation-group="CV-0001"]').textContent).toContain('Saved; awaiting verification. The evidence refresh failed (Read unavailable)');
 const bar=()=>host.querySelector('.po-variation-savebar').textContent;
 expect(bar()).toContain('1 saved but awaiting verification; entries are kept and nothing will be re-sent. Refresh evidence to confirm; submission is held until then.');
 expect(bar()).not.toContain('not saved');expect(bar()).not.toContain('Saved and verified');expect(bar()).not.toContain('of 2');
 // Stale totals are not presented as current evidence, and the parent keeps submission held.
 expect(bar()).toContain('Saved variation assessment this certificate: awaiting verification');expect(host.querySelector('tfoot').textContent).toContain('Awaiting verification');
 expect(dirty).toHaveBeenLastCalledWith(true);expect(button('Save variations').disabled).toBe(true);expect(mocks.refresh).not.toHaveBeenCalled();
 // A repeated refresh failure changes nothing and re-sends nothing.
 mocks.read.mockRejectedValueOnce(new Error('Still unavailable'));
 await act(async()=>button('Refresh evidence to verify').click());
 expect(bar()).toContain('Evidence refresh failed again (Still unavailable). 1 saved variation still awaiting verification; nothing has been re-sent and the entries are kept.');
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(dirty).toHaveBeenLastCalledWith(true);expect(mocks.groupSave).toHaveBeenCalledTimes(1);
 // A successful refresh reconciles the saved position and only then clears the verification state.
 await act(async()=>button('Refresh evidence to verify').click());
 expect(mocks.groupSave).toHaveBeenCalledTimes(1);expect(bar()).toContain('Saved 1 variation.');expect(bar()).toContain('Saved variation assessment this certificate: £4,000.00');
 expect(input('VA-0002 · 3410 assessed to date').disabled).toBe(false);expect(input('VA-0002 · 3410 assessed to date').value).toBe('2500');expect(button('Refresh evidence to verify')).toBeUndefined();
 expect(dirty).toHaveBeenLastCalledWith(false);expect(mocks.refresh).toHaveBeenCalledWith('package');expect(changed).toHaveBeenCalled();
});
it('P1: mixed outcomes across groups are counted once each; Discard cannot bypass verification or an unconfirmed outcome',async()=>{
 const dirty=vi.fn();
 data.rows=[grouped(2,1,'3380',2500),grouped(3,2,'3410',5000),regroup(grouped(4,3,'3420',1000),'cv2','CV-0002'),regroup(grouped(5,4,'3430',1000),'cv2','CV-0002'),regroup(grouped(6,5,'3440',1000),'cv3','CV-0003'),regroup(grouped(7,6,'3450',1000),'cv3','CV-0003')];
 await render({onDirtyChange:dirty});
 for(const [ref,v] of [['VA-0001 · 3380','1500'],['VA-0002 · 3410','2500'],['VA-0003 · 3420','100'],['VA-0004 · 3430','200'],['VA-0005 · 3440','300'],['VA-0006 · 3450','400']])await set(input(ref+' claimed to date'),v);
 expect(host.textContent).toContain('3 variations with unsaved entries.');
 mocks.groupSave.mockImplementation(async payload=>{
  if(payload.groupId==='cv1'){data.rows[0].variationGroup.allocatedClaim=1500;data.rows[1].variationGroup.allocatedClaim=2500;mocks.read.mockRejectedValueOnce(new Error('Read unavailable'));return {groupReference:'CV-0001'};}
  if(payload.groupId==='cv2')throw Object.assign(new Error('The variation changed; refresh and re-enter.'),{status:409});
  throw Object.assign(new Error('Gateway lost'),{status:502});});
 await saveAll();
 const bar=()=>host.querySelector('.po-variation-savebar').textContent;
 expect(mocks.groupSave).toHaveBeenCalledTimes(3);
 expect(bar()).toContain('1 saved but awaiting verification');expect(bar()).toContain('1 not saved; those entries are kept and highlighted.');expect(bar()).toContain('1 not confirmed; Save retries the same request.');
 expect(bar()).not.toContain('Saved and verified');expect(bar()).not.toContain('Nothing was saved');expect(bar()).not.toMatch(/Saved \d+ of/);
 expect(host.querySelector('.po-variation-savebar').className).toContain('po-variation-savebar--failed');
 // Discard clears only the refused entries.
 await act(async()=>button('Discard changes').click());await act(async()=>button('Discard entries').click());
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0005 · 3440 claimed to date').value).toBe('300');expect(input('VA-0003 · 3420 claimed to date').value).toBe('');
 expect(dirty).toHaveBeenLastCalledWith(true);
 // Verifying CV-0001 does not touch the unconfirmed CV-0003, which still retries its identical request.
 await act(async()=>button('Refresh evidence to verify').click());
 expect(bar()).toContain('Saved 1 variation.');expect(mocks.groupSave).toHaveBeenCalledTimes(3);expect(input('VA-0005 · 3440 claimed to date').disabled).toBe(true);
 const original=mocks.groupSave.mock.calls[2][0];mocks.groupSave.mockImplementationOnce(async()=>{data.rows[4].variationGroup.allocatedClaim=300;data.rows[5].variationGroup.allocatedClaim=400;return {groupReference:'CV-0003'};});
 await saveAll();
 expect(mocks.groupSave).toHaveBeenCalledTimes(4);expect(mocks.groupSave.mock.calls[3][0]).toBe(original);expect(bar()).toContain('Saved 1 variation.');expect(dirty).toHaveBeenLastCalledWith(false);
});
it('P1: when the refresh succeeds, counts are exact and a confirmed write is cleared only once current evidence shows it',async()=>{
 data.rows=[grouped(2,1,'3380',2500),grouped(3,2,'3410',5000),regroup(grouped(4,3,'3420',1000),'cv2','CV-0002'),regroup(grouped(5,4,'3430',1000),'cv2','CV-0002')];await render();
 for(const [ref,v] of [['VA-0001 · 3380','1500'],['VA-0002 · 3410','2500'],['VA-0003 · 3420','100'],['VA-0004 · 3430','200']])await set(input(ref+' claimed to date'),v);
 // CV-0001 is recorded; CV-0002 reports success but current evidence does not show it.
 mocks.groupSave.mockImplementation(async payload=>{if(payload.groupId==='cv1'){data.rows[0].variationGroup.allocatedClaim=1500;data.rows[1].variationGroup.allocatedClaim=2500;}return {groupReference:payload.groupId};});
 await saveAll();
 const bar=host.querySelector('.po-variation-savebar').textContent;
 expect(bar).toContain('Saved and verified 1 of 2. 1 saved, but current evidence does not yet show it; entries are kept and protected until verified, and nothing will be re-sent.');
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0003 · 3420 claimed to date').value).toBe('100');
 expect(host.querySelector('[data-variation-group="CV-0002"]').textContent).toContain('current evidence does not yet show these entries');
});
it('P1: the single-code path reports a committed write whose refresh failed as awaiting verification and never re-sends it',async()=>{
 const dirty=vi.fn();await render({onDirtyChange:dirty});
 await set(input('VA-0003 claim to date'),'8000');
 mocks.save.mockImplementation(async()=>{data.rows[2].claimToDate=8000;mocks.read.mockRejectedValueOnce(new Error('Read unavailable'));return {variationAccountItemId:'va-3'};});
 await saveAll();
 const bar=host.querySelector('.po-variation-savebar').textContent;
 expect(bar).toContain('1 saved but awaiting verification');expect(bar).toContain('VA-0003: saved, awaiting verification (Read unavailable); refresh evidence to confirm.');expect(bar).not.toContain('not saved');
 expect(bar).toContain('Saved variation assessment this certificate: awaiting verification');expect(dirty).toHaveBeenLastCalledWith(true);expect(input('VA-0003 claim to date').value).toBe('8000');
 await act(async()=>button('Discard changes')?.click());await act(async()=>button('Discard entries')?.click());expect(input('VA-0003 claim to date').value).toBe('8000');
 await act(async()=>[...host.querySelector('[data-variation-id="va-3"]').querySelectorAll('button')].find(b=>b.textContent==='Refresh evidence').click());
 expect(mocks.save).toHaveBeenCalledTimes(1);expect(dirty).toHaveBeenLastCalledWith(false);expect(input('VA-0003 claim to date').value).toBe('8000');
});

// Codex assurance (10 Dec 2026, second pass): a confirmed write keeps committed protection until current
// evidence reconciles, whatever happens meanwhile (refresh failure, mismatch, Discard, later saves).
it('P1b (Codex challenge): a grouped write that current evidence does not show stays protected, visible and non-discardable, and is never replayed',async()=>{
 const dirty=vi.fn();data.rows=[row(9),grouped(2,1,'3380',2500),grouped(3,2,'3410',5000)];await render({onDirtyChange:dirty});
 await set(input('VA-0001 · 3380 claimed to date'),'1500');await set(input('VA-0002 · 3410 claimed to date'),'2500');
 await set(input('VA-0001 · 3380 assessed to date'),'1500');await set(input('VA-0002 · 3410 assessed to date'),'2500');
 // The write succeeds, but refreshed evidence does not reflect it.
 mocks.groupSave.mockResolvedValue({groupReference:'CV-0001'});
 await saveAll();
 const bar=()=>host.querySelector('.po-variation-savebar').textContent;
 expect(bar()).toContain('1 saved, but current evidence does not yet show it; entries are kept and protected until verified, and nothing will be re-sent.');
 expect(host.querySelector('[data-variation-group="CV-0001"]').textContent).toContain('Saved, but current evidence does not yet show these entries');
 expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0002 · 3410 assessed to date').value).toBe('2500');expect(input('VA-0002 · 3410 assessed to date').disabled).toBe(true);
 expect(dirty).toHaveBeenLastCalledWith(true);expect(bar()).toContain('awaiting verification');
 // Nothing to discard for the committed group alone.
 expect(button('Discard changes')).toBeUndefined();
 // With another unsaved change present, Discard removes only that change.
 await set(input('VA-0009 claim to date'),'2000');
 await act(async()=>button('Discard changes').click());await act(async()=>button('Discard entries').click());
 expect(input('VA-0009 claim to date').value).toBe('1500');expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0002 · 3410 assessed to date').value).toBe('2500');expect(dirty).toHaveBeenLastCalledWith(true);
 // A later Save sends the other change only; the committed group write is never replayed.
 await set(input('VA-0009 claim to date'),'2000');mocks.save.mockImplementation(async()=>{data.rows[0].claimToDate=2000;return {variationAccountItemId:'va-9'};});
 await saveAll();expect(mocks.save).toHaveBeenCalledTimes(1);expect(mocks.groupSave).toHaveBeenCalledTimes(1);expect(dirty).toHaveBeenLastCalledWith(true);
 // The allocation selector cannot reopen the group over its committed state.
 expect(input('CV-0001 allocation method').disabled).toBe(true);
 // Evidence still not reflecting the write: still protected.
 await act(async()=>button('Refresh evidence to verify').click());
 expect(mocks.groupSave).toHaveBeenCalledTimes(1);expect(input('VA-0001 · 3380 claimed to date').value).toBe('1500');expect(input('VA-0001 · 3380 claimed to date').disabled).toBe(true);expect(dirty).toHaveBeenLastCalledWith(true);
 // Once current evidence shows the saved allocation and movements, the protection is released.
 await groupSaved([1500,2500],[1500,2500])();
 await act(async()=>button('Refresh evidence to verify').click());
 expect(bar()).toContain('Saved 1 variation.');expect(input('VA-0001 · 3380 claimed to date').disabled).toBe(false);expect(dirty).toHaveBeenLastCalledWith(false);expect(mocks.groupSave).toHaveBeenCalledTimes(1);
});
it('P1b: a single-code write that current evidence does not show stays committed through Discard and repeated refreshes, and is never replayed',async()=>{
 const dirty=vi.fn();await render({onDirtyChange:dirty});
 await set(input('VA-0003 claim to date'),'8000');
 mocks.save.mockResolvedValue({variationAccountItemId:'va-3'}); // succeeds; evidence still shows 1500
 await saveAll();
 const tr=host.querySelector('[data-variation-id="va-3"]'),bar=()=>host.querySelector('.po-variation-savebar').textContent;
 expect(bar()).toContain('1 saved but awaiting verification');expect(bar()).toContain('VA-0003: saved, awaiting verification (current evidence does not yet show the saved values)');
 expect(input('VA-0003 claim to date').value).toBe('8000');expect(dirty).toHaveBeenLastCalledWith(true);
 await act(async()=>button('Discard changes').click());await act(async()=>button('Discard entries').click());
 expect(input('VA-0003 claim to date').value).toBe('8000');expect(dirty).toHaveBeenLastCalledWith(true);
 // Editing and saving again cannot replay or bypass it.
 await set(input('VA-0003 claim to date'),'8100');await saveAll();expect(mocks.save).toHaveBeenCalledTimes(1);expect(dirty).toHaveBeenLastCalledWith(true);
 const refresh=()=>act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Refresh evidence').click());
 await refresh();
 expect(tr.textContent).toContain('Saved, but current evidence does not yet show the saved values');expect(dirty).toHaveBeenLastCalledWith(true);
 await act(async()=>button('Discard changes').click());await act(async()=>button('Discard entries').click());expect(dirty).toHaveBeenLastCalledWith(true);
 data.rows[2].claimToDate=8000;await refresh();
 expect(mocks.save).toHaveBeenCalledTimes(1);expect(tr.textContent).toContain('Saved operation verified');expect(input('VA-0003 claim to date').value).toBe('8000');expect(dirty).toHaveBeenLastCalledWith(false);
});
