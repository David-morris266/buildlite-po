import {expect,it} from 'vitest';import {formalScopeAssessment as calculate} from './formalScopeAssessment';
const position={ready:true,currentFormalContract:10000,formalScopeCertification:9000};
const evidence=extra=>({approvedCeLines:[],issuedVoLines:[],invalidCommercialLines:[],paymentDiscoveredItems:[],variationAssessments:[],...extra});
const cert=e=>({sourceAuthority:{evidence:e}});
it('prospective formal excess includes saved ordered works, not all variations',()=>{const r=calculate(position,cert(evidence()),{matrixGrossThisCertificate:2000,grossWorksThisCertificate:2000});expect(r).toEqual({ready:true,current:2000,prospective:11000,excess:1000});});
it('Certificate 4 additional variation expenditure does not consume formal scope',()=>{
 const r=calculate({...position,formalScopeCertification:0},cert(evidence({variationAssessments:[{signedAmount:6500,authorityClassification:{supportingSources:[]}}]})),{matrixGrossThisCertificate:0,grossWorksThisCertificate:6500});expect(r.current).toBe(0);expect(r.prospective).toBe(0);expect(r.excess).toBe(0);
});
it('mixed formal support and signed release retain their attributable amounts',()=>{
 const r=calculate(position,cert(evidence({issuedVoLines:[{amount:500}],variationAssessments:[{signedAmount:3000,authorityClassification:{supportingSources:[{appliedAmount:1000}]}},{signedAmount:-500,authorityClassification:{supportingSources:[{appliedAmount:-500}]}}]})),{matrixGrossThisCertificate:0,grossWorksThisCertificate:3000});expect(r.current).toBe(1000);expect(r.prospective).toBe(10000);expect(r.excess).toBe(0);
});
it('missing classifications and mismatched saved gross remain unknown',()=>{
 expect(calculate(position,cert(evidence({variationAssessments:[{signedAmount:1000}]})),{matrixGrossThisCertificate:0,grossWorksThisCertificate:1000}).ready).toBe(false);
 expect(calculate(position,cert(evidence()),{matrixGrossThisCertificate:500,grossWorksThisCertificate:1000}).current).toBeNull();
});
it('retains known saved current scope when historical approved attribution is unavailable',()=>{
 const result=calculate({ready:false,formalScopeCertification:null},cert(evidence()),{matrixGrossThisCertificate:1000,grossWorksThisCertificate:1000});expect(result.current).toBe(1000);expect(result.prospective).toBeNull();expect(result.excess).toBeNull();
});
