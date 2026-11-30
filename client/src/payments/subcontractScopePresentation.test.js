import {expect,it,vi} from 'vitest';
vi.mock('./orderMatrixStore',()=>({resolveOrderMatrixForPackage:()=>({ready:true,present:false}),loadOrderMatrix:()=>null}));
import {getSubcontractOrderStatus} from './subcontractOrders';
it('additional certification never completes or over-certifies the untouched formal contract',()=>{
 expect(getSubcontractOrderStatus({commercialPosition:{ready:true,currentFormalContract:10000,formalScopeCertification:0,approvedCertification:11000,remainingFormalContract:10000}}).label).toBe('Live');
 expect(getSubcontractOrderStatus({commercialPosition:{ready:true,formalScopeCertification:10000,approvedCertification:11000,remainingFormalContract:0}}).label).toBe('Formal scope certified');
});
it('unknown attribution is disclosed and never described as completed or zero',()=>{
 expect(getSubcontractOrderStatus({commercialPosition:{ready:false,approvedCertification:11000,remainingFormalContract:null}}).label).toBe('Attribution review');
  expect(getSubcontractOrderStatus({currentContractProvenance:{currentContract:10000},certifiedGrossToDate:11000}).label).toBe('Attribution unavailable');
});
