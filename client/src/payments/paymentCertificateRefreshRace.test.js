import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({list:vi.fn()}));
vi.mock('../api/paymentCertificates',()=>({listCertificatesForPackage:mocks.list,PaymentCertificateApiError:class extends Error{}}));
vi.mock('./packageStore',()=>({listCachedPackagesForDevelopment:()=>[]}));
beforeEach(()=>{vi.resetModules();mocks.list.mockReset();});
it('a delayed pre-approval load cannot replace the newer approved certificate',async()=>{
 const cache=await import('./paymentCertificateServerCache');let resolveOld;
 mocks.list.mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve;})).mockResolvedValueOnce([{id:'cert',status:'locked',version:4,certificateNumber:1}]);
 const old=cache.ensureCertificatesReadyForPackage('pkg');await cache.refreshCertificatesForPackage('pkg');
 resolveOld([{id:'cert',status:'submitted',version:3,certificateNumber:1}]);await old;
 expect(cache.getCachedCertificate('pkg','cert').status).toBe('locked');expect(cache.getCertificateLoadState('pkg')).toBe('loaded');
});
it('a stale failure cannot hide a successful newer refresh',async()=>{
 const cache=await import('./paymentCertificateServerCache');let rejectOld;
 mocks.list.mockImplementationOnce(()=>new Promise((resolve,reject)=>{rejectOld=reject;})).mockResolvedValueOnce([{id:'cert',status:'locked',version:4}]);
 const old=cache.ensureCertificatesReadyForPackage('pkg');await cache.refreshCertificatesForPackage('pkg');rejectOld(new Error('Old load failed'));await old;
 expect(cache.getCertificateLoadState('pkg')).toBe('loaded');expect(cache.getCachedCertificate('pkg','cert').status).toBe('locked');
});
