// @vitest-environment jsdom
import React,{act} from 'react';import {createRoot} from 'react-dom/client';import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../auth/BuildLiteAuthProvider',()=>({useBuildLitePermission:()=>true}));
import Reconcile from './PaymentCertificateReconcile';import Approval from './PaymentCertificateApprovalReview';
let host,root;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
beforeEach(()=>{host=document.createElement('div');document.body.append(host);root=createRoot(host);});afterEach(async()=>{await act(async()=>root.unmount());host.remove();});
const evidence={approvedCeLines:[],issuedVoLines:[],invalidCommercialLines:[],paymentDiscoveredItems:[],variationAssessments:[]};
const position={ready:true,currentFormalContract:10000,formalScopeCertification:9000};
it.each([Reconcile,Approval])('discloses approved, saved and prospective formal consumption in both review paths',async View=>{
 await act(async()=>root.render(<View certificate={{status:'submitted',sourceAuthority:{evidence}}} commercialPosition={position} totals={{matrixGrossThisCertificate:2000,grossWorksThisCertificate:2000}}/>));
 const scope=host.querySelector('[aria-label="Prospective formal-scope certification"]');expect(scope.textContent).toContain('£9,000.00');expect(scope.textContent).toContain('£2,000.00');expect(scope.textContent).toContain('£11,000.00');expect(scope.textContent).toContain('Prospective formal-scope over-certification: £1,000.00');
});
it('unavailable evidence does not manufacture a prospective zero or change approval controls',async()=>{
 await act(async()=>root.render(<Reconcile certificate={{sourceAuthority:{}}} commercialPosition={position} totals={{matrixGrossThisCertificate:0,grossWorksThisCertificate:6500}}/>));
 expect(host.textContent).toContain('Prospective formal attribution unavailable');expect(host.textContent).not.toContain('Prospective formal-scope over-certification:');
});
