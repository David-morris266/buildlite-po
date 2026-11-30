import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({certs:vi.fn(),pkg:vi.fn(),notify:vi.fn(),cached:vi.fn()}));
vi.mock('./paymentCertificateServerCache',()=>({refreshCertificatesForPackage:mocks.certs,getCachedPackageUuidForCertificate:mocks.cached}));
vi.mock('./packageStore',()=>({refreshPackageSnapshot:mocks.pkg}));
vi.mock('../commercial/commercialEvents',()=>({notifyCommercialChanged:mocks.notify}));
import {refreshPaymentApprovalResults} from './paymentApprovalRefresh';
beforeEach(()=>{vi.clearAllMocks();mocks.certs.mockResolvedValue([]);mocks.pkg.mockResolvedValue({developmentId:'dev'});mocks.cached.mockReturnValue('cached');});
it('individual approval refreshes only its package and emits an approved event',async()=>{
 const payload={packageId:'pkg',certificateId:'cert'},result={ok:true,decisionId:'decision'};
 expect(await refreshPaymentApprovalResults(payload,result)).toEqual(result);
 expect(mocks.certs).toHaveBeenCalledWith('pkg');expect(mocks.pkg).toHaveBeenCalledWith('pkg');expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({action:'approved',packageId:'pkg',certificateId:'cert'}));
});
it('batch partial success refreshes successful entries and never failed or unrelated dirty packages',async()=>{
 await refreshPaymentApprovalResults({decisions:[{certificateId:'a',packageId:'p1'},{certificateId:'b',packageId:'p2'}]},{ok:true,results:[{certificateId:'a',ok:true},{certificateId:'b',ok:false}]});
 expect(mocks.certs.mock.calls).toEqual([['p1']]);expect(mocks.pkg.mock.calls).toEqual([['p1']]);expect(mocks.notify).toHaveBeenCalledTimes(1);
});
it('a failed GET preserves the successful approval and exposes refresh pending without replay',async()=>{
 mocks.certs.mockRejectedValue(new Error('Network unavailable'));const result=await refreshPaymentApprovalResults({packageId:'p',certificateId:'c'},{ok:true});
 expect(result).toEqual({ok:true,refreshPending:['c']});expect(mocks.certs).toHaveBeenCalledTimes(1);expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({refreshPending:true}));
});
it('rejected decisions cause no refresh or commercial event',async()=>{await refreshPaymentApprovalResults({},{ok:false});expect(mocks.certs).not.toHaveBeenCalled();expect(mocks.notify).not.toHaveBeenCalled();});
