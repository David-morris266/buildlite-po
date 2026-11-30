// @vitest-environment jsdom
import React,{act} from 'react';import {createRoot} from 'react-dom/client';import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({packages:vi.fn(),status:vi.fn(()=>({label:'Live',modifier:'live'}))}));
vi.mock('../api',()=>({listPOs:async()=>[]}));
vi.mock('../payments/paymentCertificateAuthority',()=>({isPaymentCertificateServerAuthorityEnabled:()=>true}));
vi.mock('../payments/packageStore',()=>({loadPackagesForDevelopment:mocks.packages}));
vi.mock('../payments/subcontractOrders',()=>({getSubcontractOrderStatus:mocks.status,buildSubcontractOrdersFromPos:()=>[{orderKey:'order',developmentId:'dev',projectLabel:'Synthetic development',supplierLabel:'Synthetic supplier',committedValue:10000,certifiedToDate:0,certificateCount:0,poNumbers:[]}]}));
vi.mock('./POPageHeader',()=>({default:({title})=><h1>{title}</h1>}));
import List from './SubcontractOrdersList';
let host,root;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
beforeEach(()=>{host=document.createElement('div');document.body.append(host);root=createRoot(host);});afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
it('global register uses approved scope evidence rather than total certification as formal consumption',async()=>{
 mocks.packages.mockResolvedValue([{id:'p',orderKey:'order',commercialPosition:{approvedCertification:11000,remainingFormalContract:10000,certificateCount:4},currentContractProvenance:{currentContract:10000}}]);
 await act(async()=>root.render(<List/>));const text=host.querySelector('tbody tr').textContent;expect(text).toContain('11,000.00');expect(text).toContain('10,000.00');expect(text).toContain('Live');expect(text).not.toContain('Matrix Required');expect(mocks.packages).toHaveBeenCalledWith('dev');
});
it('missing governed attribution is disclosed without inventing zero certified or remaining',async()=>{
 mocks.packages.mockResolvedValue([]);await act(async()=>root.render(<List/>));const text=host.querySelector('tbody tr').textContent;expect(text).toContain('Attribution unavailable');expect(text).not.toContain('£0.00');
});
