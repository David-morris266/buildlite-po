// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({read:vi.fn(),save:vi.fn(),withdraw:vi.fn(),refresh:vi.fn(),groupSave:vi.fn(),apps:vi.fn(),revise:vi.fn(),codes:vi.fn(),permissions:new Set(['variation_account.view','variation_account.create','variation_account.assess','variation_account.forecast_edit'])}));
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
// Approved two-section variation account (Product Owner, 11 Dec 2026). Commercial acceptance fixture: the
// owner's Excel variation account for Brookfield Drainage (Certificate 2).
let host,root,data,changed;
const vo=(ref,value,extra={})=>({section:'issued_vo',voValue:value,authority:{effectiveVoAuthority:value,allocations:[{sourceType:'variation_order_line',effectiveAmount:value,sourceReference:'VO/'+ref}]},...extra});
const app=(extra={})=>({section:'application',voValue:null,authority:{},...extra});
const base=(i,extra)=>({variationAccountItemId:'va-'+i,reference:`VA-000${i}`,token:'token-'+i,previousClaim:0,claimLineId:null,assessment:null,assessmentToDate:null,forecastStatus:'assessed',...extra});
const brookfield=()=>[
 base(1,{contractorReference:'SI1',description:'Site instruction to lay additional slabs 5m2',costCode:'5310',contractorPosition:300,claimToDate:300,qsForecast:300,valuationBasis:'Measured and agreed',previousCertified:0,...app()}),
 base(2,{contractorReference:'V001',description:'Extra drain manhole per plot as agreed',costCode:'5210',contractorPosition:12500,claimToDate:12500,qsForecast:null,forecastStatus:'pending',previousCertified:3000,...vo('V001',12500)}),
 base(3,{contractorReference:'SI2',description:'Labourer to clear mess 2 days',costCode:'3390',contractorPosition:600,claimToDate:600,qsForecast:300,valuationBasis:'Only one day to be paid - No formal instruction given',previousCertified:0,...app()}),
 base(4,{contractorReference:'V002',description:'Extra depth to plot 7',costCode:'5210',contractorPosition:7500,claimToDate:7500,qsForecast:null,forecastStatus:'pending',previousCertified:0,...vo('V002',7500)}),
];
const certified={'va-1':300,'va-2':2500,'va-3':300,'va-4':7500};
const withCertificate=rows=>rows.map(r=>({...r,claimLineId:'line-'+r.variationAccountItemId,assessment:{id:'a-'+r.variationAccountItemId,currentAssessment:certified[r.variationAccountItemId],decision:'assessed',basis:r.section==='issued_vo'?'Certified against the issued VO':'Certified against the assessed value'},assessmentToDate:r.previousCertified+certified[r.variationAccountItemId],assessmentAuthority:{unapprovedAmount:r.section==='issued_vo'?0:certified[r.variationAccountItemId]}}));
const input=name=>host.querySelector(`[aria-label="${name}"]`);
const set=async(el,value)=>{await act(async()=>{Object.getOwnPropertyDescriptor(el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));});};
const saveAll=async()=>act(async()=>host.querySelector('[aria-label="Save variations"]').click());
const key=async(el,k,extra={})=>act(async()=>{el.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,...extra}));});
const render=async(props={})=>act(async()=>{root.render(<Workspace packageId="package" certificate={{id:'certificate',version:2,status:'draft'}} editable onChanged={changed} {...props}/>);});
const button=text=>[...host.querySelectorAll('button')].find(b=>b.textContent===text||b.getAttribute('aria-label')===text);
const choose=async(el,value)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('change',{bubbles:true}));});
const sectionRows=title=>{const sec=[...host.querySelectorAll('tr.bl-va-sec')].find(tr=>tr.textContent.startsWith(title));return [...sec.parentElement.querySelectorAll('tr[data-variation-id]')].map(tr=>tr.dataset.variationId);};
const cells=tr=>[...tr.querySelectorAll('td')].map(td=>td.textContent.trim());
const codesFor=(...list)=>({contract:true,multiCode:true,codes:list.map(([id,code,description])=>({costCodeId:id,code,label:`${code} — ${description}`,active:true,orderLine:true})),developmentCodes:[]});
beforeEach(()=>{host=document.createElement('div');document.body.append(host);root=createRoot(host);changed=vi.fn();data={rows:brookfield(),sources:[],baseToken:'base',application:{id:'app2',version:2},unmatchedClaims:[]};mocks.read.mockReset().mockImplementation(async()=>structuredClone(data));mocks.save.mockReset();mocks.groupSave.mockReset();mocks.apps.mockReset();mocks.revise.mockReset();mocks.permissions.delete('application.record');mocks.refresh.mockReset().mockResolvedValue();mocks.codes.mockReset().mockResolvedValue({contract:false,codes:[]});});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
vi.mock('../api/packages',()=>({getAccountCostCodes:mocks.codes}));

it('Brookfield (owner Excel): one account, issued VOs above application variations, the prototype columns and the Excel totals',async()=>{
 data.rows=withCertificate(brookfield());await render();
 expect([...host.querySelectorAll('thead th')].map(th=>th.firstChild.textContent)).toEqual(['Ref','Description','Cost code','Contractor claim','Value','Previously certified','This certificate','Remaining balance','Outstanding claim balance','Comments']);
 expect(sectionRows('Issued Variation Orders')).toEqual(['va-2','va-4']);expect(sectionRows('Application variations')).toEqual(['va-1','va-3']);
 const v2=host.querySelector('[data-variation-id="va-2"]');expect(v2.textContent).toContain('VA-0002 · V001');expect(v2.textContent).toContain('Contractor ref V001');expect(input('VA-0002 QS assessed value')).toBeNull();
 expect(input('VA-0002 this certificate').value).toBe('2500');expect(input('VA-0002 comments').placeholder).toBe('As issued variation order V001');
 expect(input('VA-0003 comments').value).toBe('Only one day to be paid - No formal instruction given');
 // Excel: claim 20,900; assessed 20,600; previous 3,000; this certificate 10,600; balance 7,000; outstanding claim 7,300.
 expect(cells(host.querySelector('tfoot tr'))).toEqual(['Variation account total','£20,900.00','£20,600.00','£3,000.00','£10,600.00','£7,000.00','£7,300.00','']);
 expect(cells([...host.querySelectorAll('tr.bl-va-stot')][0]).slice(1,7)).toEqual(['£20,000.00','£20,000.00','£3,000.00','£10,000.00','£7,000.00','£7,000.00']);
});
it('payment approval uses the server-calculated uncovered amount, never a client no-VO calculation',async()=>{
 const rows=withCertificate(brookfield());rows[2].assessmentAuthority.unapprovedAmount=0;rows[2].certificatePaymentAuthority=0;data.rows=rows;const position=vi.fn();await render({onSavedPosition:position});
 expect(host.querySelector('.bl-va-approval').textContent).toContain('£300.00 of the saved variation certification is not covered by an issued VO or approved CE');
 expect(position).toHaveBeenLastCalledWith({savedVariationGross:10600,unapprovedAmount:300});
 expect(host.querySelector('[data-variation-id="va-1"]').textContent).toContain('£300.00 for payment approval');expect(host.querySelector('[data-variation-id="va-3"]').textContent).not.toContain('for payment approval');
 data.rows.forEach(r=>{r.assessmentAuthority.unapprovedAmount=0;});await render({onSavedPosition:position,applicationRefreshKey:1});
 expect(host.querySelector('.bl-va-approval').textContent).toContain('Every saved variation payment on this certificate is covered by formal authority');
});
it('an application variation cannot be released until its value is assessed; assessing opens direct entry',async()=>{
 data.rows.push(base(5,{contractorReference:'SI3',description:'Extra kerb',costCode:'5310',contractorPosition:900,claimToDate:900,qsForecast:null,forecastStatus:'pending',previousCertified:0,...app()}));await render();
 const tr=host.querySelector('[data-variation-id="va-5"]');expect(tr.textContent).toContain('Assessment pending');expect(tr.textContent).toContain('Assess the value before releasing payment');expect(input('VA-0005 this certificate')).toBeNull();
 await set(input('VA-0005 QS assessed value'),'900');expect(input('VA-0005 this certificate')).toBeTruthy();expect(input('VA-0005 comments').placeholder).toBe('Agreed as claimed');
});
it('the assessed value and this certificate save together in one request; a routine partial release needs no comment',async()=>{
 data.rows.push(base(5,{contractorReference:'SI3',description:'Extra kerb',costCode:'5310',contractorPosition:900,claimToDate:900,qsForecast:null,forecastStatus:'pending',previousCertified:0,...app()}));await render();
 await set(input('VA-0005 QS assessed value'),'900');await set(input('VA-0005 this certificate'),'400');
 mocks.save.mockImplementation(async()=>{Object.assign(data.rows[4],{qsForecast:900,forecastStatus:'assessed',valuationBasis:'Agreed as claimed',assessment:{id:'a5',currentAssessment:400},token:'t5b'});return {variationAccountItemId:'va-5'};});
 await saveAll();expect(mocks.save).toHaveBeenCalledTimes(1);
 const sent=mocks.save.mock.calls[0][2];expect(sent).toMatchObject({variationAccountItemId:'va-5',claimToDate:'900',qsAssessedValue:'900',thisCertificate:'400'});
 expect(sent.basis).toBeUndefined();expect(sent.valuationBasis).toBeUndefined();expect(sent.assessmentToDate).toBeUndefined();expect(sent.decision).toBeUndefined();
 expect(host.textContent).toContain('Saved 1 variation.');expect(input('VA-0005 comments').value).toBe('');expect(input('VA-0005 comments').placeholder).toBe('Agreed as claimed');
});
it('a value that differs from the claim needs a comment, kept on screen until given; it is sent as the valuation reason',async()=>{
 data.rows.push(base(5,{contractorReference:'SI2b',description:'Labourer',costCode:'3390',contractorPosition:600,claimToDate:600,qsForecast:null,forecastStatus:'pending',previousCertified:0,...app()}));await render();
 await set(input('VA-0005 QS assessed value'),'300');await set(input('VA-0005 this certificate'),'300');
 expect(host.querySelector('[data-variation-id="va-5"]').textContent).toContain('Comment needed · value differs from claim');
 await saveAll();expect(mocks.save).not.toHaveBeenCalled();expect(host.textContent).toContain('add a comment (value differs from claim)');expect(input('VA-0005 QS assessed value').value).toBe('300');
 await set(input('VA-0005 comments'),'Only one day to be paid - No formal instruction given');mocks.save.mockResolvedValue({variationAccountItemId:'va-5'});await saveAll();
 expect(mocks.save.mock.calls[0][2]).toMatchObject({qsAssessedValue:'300',valuationBasis:'Only one day to be paid - No formal instruction given',thisCertificate:'300',basis:'Only one day to be paid - No formal instruction given'});
 // A nil value rejects the claim and also needs a comment.
 await set(input('VA-0005 QS assessed value'),'0');expect(host.querySelector('[data-variation-id="va-5"]').textContent).toContain('Comment needed · claim rejected');
});
it('issued VOs certify progress directly: Balance, Nil and the B/N keys; above the VO value or a negative release needs a comment',async()=>{
 await render();const cell=input('VA-0002 this certificate');
 await key(cell,'b');expect(input('VA-0002 this certificate').value).toBe('9500');
 await key(input('VA-0002 this certificate'),'n');expect(input('VA-0002 this certificate').value).toBe('0');
 await act(async()=>[...host.querySelector('[data-variation-id="va-2"]').querySelectorAll('button')].find(b=>b.textContent==='Balance').click());expect(input('VA-0002 this certificate').value).toBe('9500');
 await set(input('VA-0002 this certificate'),'10000');expect(host.querySelector('[data-variation-id="va-2"]').textContent).toContain('Comment needed · above the VO value');
 await set(input('VA-0002 this certificate'),'-500');expect(host.querySelector('[data-variation-id="va-2"]').textContent).toContain('Comment needed · negative adjustment');
 await set(input('VA-0002 this certificate'),'2500');expect(host.querySelector('[data-variation-id="va-2"]').textContent).not.toContain('Comment needed');
 mocks.save.mockImplementation(async()=>{data.rows[1].assessment={id:'a2',currentAssessment:2500};return {variationAccountItemId:'va-2'};});await saveAll();
 expect(mocks.save.mock.calls[0][2]).toMatchObject({variationAccountItemId:'va-2',claimToDate:'12500',thisCertificate:'2500'});expect(mocks.save.mock.calls[0][2].qsAssessedValue).toBeUndefined();expect(mocks.save.mock.calls[0][2].contractorValue).toBeUndefined();
 // C assesses an application variation at the contractor's claim.
 await set(input('VA-0003 contractor claim'),'650');await key(input('VA-0003 QS assessed value'),'c');expect(input('VA-0003 QS assessed value').value).toBe('650');
});
it('the application to date is separate from the contractor overall claim and defaults to it',async()=>{
 await render();const tr=host.querySelector('[data-variation-id="va-3"]');expect(tr.textContent).toContain('Applied to date = claim');
 await act(async()=>[...tr.querySelectorAll('button')].find(b=>b.textContent==='Change').click());await set(input('VA-0003 applied to date'),'450');
 mocks.save.mockImplementation(async()=>{data.rows[2].claimToDate=450;return {variationAccountItemId:'va-3'};});await saveAll();
 const sent=mocks.save.mock.calls[0][2];expect(sent.claimToDate).toBe('450');expect(sent.contractorValue).toBeUndefined();expect(sent.thisCertificate).toBeUndefined();
 expect(input('VA-0003 applied to date').value).toBe('450');expect(input('VA-0003 contractor claim').value).toBe('600');
});
it('formalisation: a variation later instructed by a VO sits under Issued Variation Orders with its history, once',async()=>{
 const rows=withCertificate(brookfield());Object.assign(rows[2],vo('V003',300),{formalisedFromApplication:true,qsForecast:300});data.rows=rows;await render();
 expect(sectionRows('Issued Variation Orders')).toEqual(['va-2','va-3','va-4']);expect(sectionRows('Application variations')).toEqual(['va-1']);
 const tr=host.querySelector('[data-variation-id="va-3"]');expect(tr.textContent).toContain('VA-0003 · V003');expect(tr.textContent).toContain('Formalised from application');expect(input('VA-0003 QS assessed value')).toBeNull();
 expect(host.querySelectorAll('[data-variation-id="va-3"]')).toHaveLength(1);
 // Facts flow once: the contractor's £600 overall claim is kept beside the £300 VO, not replaced by it.
 const cells=[...tr.querySelectorAll('td')].map(td=>td.textContent);expect(cells[3]).toContain('£600.00');expect(cells[3]).toContain('Applied to date = claim');expect(cells[4]).toContain('£300.00');
});
it('an unconfirmed save retries the identical durable request; a confirmed write whose refresh fails is never replayed',async()=>{
 await render();await set(input('VA-0002 this certificate'),'2500');mocks.save.mockRejectedValueOnce(Object.assign(new Error('Bad gateway'),{status:502}));await saveAll();
 const first=mocks.save.mock.calls[0][2];expect(host.querySelector('[data-variation-id="va-2"]').textContent).toContain('outcome needs verification');
 mocks.save.mockImplementationOnce(async()=>{data.rows[1].assessment={id:'a2',currentAssessment:2500};mocks.read.mockRejectedValueOnce(new Error('Read unavailable'));return {variationAccountItemId:'va-2'};});
 await saveAll();expect(mocks.save.mock.calls[1][2]).toEqual(first);
 expect(host.querySelector('.po-variation-savebar').textContent).toContain('awaiting verification');
 await saveAll();expect(mocks.save).toHaveBeenCalledTimes(2);
 await act(async()=>[...host.querySelector('[data-variation-id="va-2"]').querySelectorAll('button')].find(b=>b.textContent==='Refresh evidence').click());
 expect(host.querySelector('[data-variation-id="va-2"]').textContent).toContain('Saved operation verified');expect(mocks.save).toHaveBeenCalledTimes(2);
});
it('a write that current evidence does not show stays protected and is never re-sent',async()=>{
 await render();await set(input('VA-0002 this certificate'),'2500');mocks.save.mockResolvedValue({variationAccountItemId:'va-2'});await saveAll();
 expect(host.querySelector('[data-variation-id="va-2"]').textContent).toContain('Save outcome needs verification');
 await act(async()=>[...host.querySelector('[data-variation-id="va-2"]').querySelectorAll('button')].find(b=>b.textContent==='Refresh evidence').click());
 expect(host.querySelector('[data-variation-id="va-2"]').textContent).toContain('does not yet show the saved values');await saveAll();expect(mocks.save).toHaveBeenCalledTimes(1);
});
it('a new application variation is added in place with its claim, assessed value and release, and saved once',async()=>{
 await render();await act(async()=>button('+ Add application variation').click());
 expect(sectionRows('Application variations')).toEqual(['va-1','va-3']);expect(host.querySelector('[data-added-key]')).toBeTruthy();
 await set(input('New variation description'),'Dayworks');await set(input('New variation contractor claim'),'100');await set(input('New variation QS assessed value'),'100');await set(input('New variation this certificate'),'100');
 mocks.save.mockImplementation(async()=>{data.rows.push(base(9,{description:'Dayworks',contractorPosition:100,claimToDate:100,qsForecast:100,previousCertified:0,assessment:{id:'a9',currentAssessment:100},...app()}));return {variationAccountItemId:'va-9'};});
 await saveAll();expect(mocks.save).toHaveBeenCalledTimes(1);
 expect(mocks.save.mock.calls[0][2]).toMatchObject({applicationId:'app2',expectedToken:'base',description:'Dayworks',claimToDate:'100',contractorValue:'100',qsAssessedValue:'100',thisCertificate:'100'});expect(mocks.save.mock.calls[0][2].variationAccountItemId).toBeUndefined();
 expect(host.querySelector('[data-added-key]')).toBeNull();expect(sectionRows('Application variations')).toEqual(['va-1','va-3','va-9']);
});
it('a new variation may use any active company cost code: package codes first, then the other company codes (PO, 14 Dec 2026)',async()=>{
 mocks.codes.mockResolvedValue({...codesFor(['c1','5210','Below-ground drainage']),variationCodes:[{costCodeId:'c1',code:'5210',label:'5210 — Below-ground drainage',description:'Below-ground drainage',active:true,orderLine:true},{costCodeId:'c2',code:'5310',label:'5310 — External works',description:'External works',active:true,orderLine:true},{costCodeId:'c8',code:'5810',label:'5810 — Traffic management',description:'Traffic management',active:true,orderLine:false}]});
 await render();await act(async()=>button('+ Add application variation').click());
 const select=host.querySelector('select[aria-label="New variation cost code"]');
 expect([...select.querySelectorAll('optgroup')].map(g=>[g.label,[...g.querySelectorAll('option')].map(o=>o.textContent)])).toEqual([['On this order',['5210 · Below-ground drainage','5310 · External works']],['Other company cost codes',['5810 · Traffic management']]]);
 await set(input('New variation description'),'Traffic management');await act(async()=>{select.value='c8';select.dispatchEvent(new Event('change',{bubbles:true}));});
 await set(input('New variation contractor claim'),'450');await set(input('New variation QS assessed value'),'450');await set(input('New variation this certificate'),'450');
 mocks.save.mockResolvedValue({variationAccountItemId:'va-9'});await saveAll();
 expect(mocks.save.mock.calls[0][2]).toMatchObject({costCodeId:'c8',qsAssessedValue:'450',thisCertificate:'450'});
});
it('a new multi-code application variation records claim, values and releases in one governed group request',async()=>{
 mocks.codes.mockResolvedValue(codesFor(['c1','5210','Below-ground drainage'],['c2','5230','Manholes and chambers']));await render();
 await act(async()=>button('+ Add application variation').click());await set(input('New variation description'),'Plot 9 chamber');
 await choose(input('New variation cost code'),'c1');await act(async()=>button('+ Add cost code').click());
 await set(input('New variation line 1 contractor claim'),'1000');await set(input('New variation line 1 QS assessed value'),'1000');await set(input('New variation line 1 this certificate'),'500');
 await choose(input('New variation line 2 cost code'),'c2');await set(input('New variation line 2 contractor claim'),'2000');
 // Line 2 has no assessed value yet: its release is blocked, not offered.
 expect(input('New variation line 2 this certificate')).toBeNull();expect(host.querySelector('[data-added-key]').closest('tbody').textContent).toContain('Assess the value before releasing payment');
 mocks.groupSave.mockResolvedValue({groupId:'g9',lines:[]});await saveAll();
 const p=mocks.groupSave.mock.calls[0][0];expect(p.claim.contractorClaim).toBe(3000);expect(p.valuations).toEqual([expect.objectContaining({contractorValue:1000,qsAssessedValue:1000}),expect.objectContaining({contractorValue:2000,qsAssessedValue:undefined})]);
 expect(p.assessments).toEqual([expect.objectContaining({currentAssessment:500})]);expect(p.certificateId).toBe('certificate');
});
const grouped=(line,code,voValue,extra={})=>base(line+10,{variationAccountItemId:'s19-'+line,reference:`VA-00${line+10}`,description:'Prelims additions: '+code,costCode:code,contractorPosition:null,previousCertified:0,claimToDate:null,qsForecast:null,forecastStatus:'pending',...(voValue?vo('VO01',voValue):app()),
 variationGroup:{id:'cv1',reference:'CV-0001',contractorReference:'VO01',description:'Prelims additions',version:4,line,costCode:code,currentClaim:null,allocatedClaim:null,separateClaimLineId:null},...extra});
it('Valhalla S0019: a multi-code issued VO sits under Issued Variation Orders; each line certifies directly in one group request',async()=>{
 data.rows=[...brookfield(),grouped(1,'3380',2500),grouped(2,'3410',5000)];await render();
 expect(sectionRows('Issued Variation Orders')).toEqual(['va-2','va-4','s19-1','s19-2']);
 const head=host.querySelector('[data-variation-group="CV-0001"]');expect(head.textContent).toContain('Contractor ref VO01');
 await set(input('VA-0011 · 3380 this certificate'),'2500');await set(input('VA-0012 · 3410 this certificate'),'1000');
 mocks.groupSave.mockImplementation(async()=>{data.rows[4].assessment={currentAssessment:2500};data.rows[5].assessment={currentAssessment:1000};return {groupReference:'CV-0001'};});
 await saveAll();const p=mocks.groupSave.mock.calls[0][0];expect(p).toMatchObject({groupId:'cv1',expectedVersion:4,certificateId:'certificate'});expect(p.claim).toBeUndefined();expect(p.valuations).toBeUndefined();
 expect(p.assessments).toEqual([{ref:'s19-1',currentAssessment:2500,basis:undefined},{ref:'s19-2',currentAssessment:1000,basis:undefined}]);expect(host.textContent).toContain('Saved 1 variation.');
});
it('a multi-code application variation records each line value with the group claim',async()=>{
 data.rows=[grouped(1,'3380',0),grouped(2,'3410',0)];await render();
 expect(sectionRows('Application variations')).toEqual(['s19-1','s19-2']);
 await set(input('VA-0011 · 3380 contractor claim'),'1500');await set(input('VA-0012 · 3410 contractor claim'),'2500');
 await set(input('VA-0011 · 3380 QS assessed value'),'1500');await set(input('VA-0012 · 3410 QS assessed value'),'2000');await set(input('VA-0012 · 3410 this certificate'),'1000');
 await saveAll();expect(mocks.groupSave).not.toHaveBeenCalled();expect(host.textContent).toContain('add a comment (value differs from claim)');
 await set(input('VA-0012 · 3410 comments'),'Scaffold part complete');mocks.groupSave.mockResolvedValue({groupReference:'CV-0001'});await saveAll();
 const p=mocks.groupSave.mock.calls[0][0];expect(p.claim.contractorClaim).toBe(4000);expect(p.allocation.lines).toEqual([{ref:'s19-1',value:1500},{ref:'s19-2',value:2500}]);
 expect(p.valuations).toEqual([{ref:'s19-1',contractorValue:1500,qsAssessedValue:1500,basis:undefined},{ref:'s19-2',contractorValue:2500,qsAssessedValue:2000,basis:'Scaffold part complete'}]);
 expect(p.assessments).toEqual([{ref:'s19-2',currentAssessment:1000,basis:'Scaffold part complete'}]);
});
it('a multi-code application variation shows the server-classified uncovered total across all its lines',async()=>{
 const line=(n,code,amount)=>grouped(n,code,0,{contractorPosition:2000,qsForecast:2000,forecastStatus:'assessed',claimLineId:'cl-'+n,assessment:{id:'a-'+n,currentAssessment:amount,decision:'assessed',basis:'Certified against the assessed value'},assessmentAuthority:{unapprovedAmount:amount},certificatePaymentAuthority:0});
 data.rows=[line(1,'5510',1500),line(2,'5530',1500)];await render();
 const head=host.querySelector('[data-variation-group="CV-0001"]');expect(head.textContent).toContain('£3,000.00 for payment approval');expect(head.textContent).not.toContain('£1,500.00 for payment approval');
});
it('issued VOs not yet on the account appear under Issued Variation Orders and save through their formal source',async()=>{
 data.sources=[{id:'src-1',reference:'VO V005',description:'Additional gully',sourceType:'variation_order_line',currentAuthority:800,previousCertified:0,token:'src-token',sourceReference:'VO/V005'}];await render();
 const added=host.querySelector('[data-added-key="source:src-1"]');expect(added.closest('tbody').querySelector('tr.bl-va-sec').textContent).toContain('Issued Variation Orders');
 await set(input('VO V005 this certificate'),'800');mocks.save.mockResolvedValue({variationAccountItemId:'va-20'});await saveAll();
 expect(mocks.save.mock.calls[0][2]).toMatchObject({sourceCandidateId:'src-1',expectedToken:'src-token',claimToDate:'800',thisCertificate:'800'});expect(mocks.save.mock.calls[0][2].qsAssessedValue).toBeUndefined();
});
it('Excel-style movement: Enter and arrows move within a column; Ctrl+S saves',async()=>{
 await render();const first=input('VA-0002 this certificate');first.focus();await key(first,'Enter');expect(document.activeElement).toBe(input('VA-0004 this certificate'));
 await key(document.activeElement,'ArrowDown');expect(document.activeElement).toBe(input('VA-0001 this certificate'));await key(document.activeElement,'Enter',{shiftKey:true});expect(document.activeElement).toBe(input('VA-0004 this certificate'));
 await set(input('VA-0004 this certificate'),'7500');mocks.save.mockResolvedValue({variationAccountItemId:'va-4'});await key(input('VA-0004 this certificate'),'s',{ctrlKey:true});expect(mocks.save).toHaveBeenCalledTimes(1);
});
it('a submitted certificate shows the account read-only with readable comments',async()=>{
 data.rows=withCertificate(brookfield());await render({editable:false,certificate:{id:'certificate',version:2,status:'locked'}});
 expect(host.querySelectorAll('input,textarea')).toHaveLength(0);expect(host.querySelector('[data-variation-id="va-3"] .bl-va-comment-text').textContent).toBe('Only one day to be paid - No formal instruction given');
 expect(host.querySelector('[data-variation-id="va-2"] .bl-va-comment-text').textContent).toBe('As issued variation order V001');
});
