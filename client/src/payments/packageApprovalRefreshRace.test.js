import {beforeEach,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({list:vi.fn(),get:vi.fn()}));
vi.mock('../api/packages',()=>({listPackagesForDevelopment:mocks.list,getPackageById:mocks.get,getPackageByOrderKey:vi.fn(),materialisePackages:vi.fn(),PackageApiError:class extends Error{}}));
beforeEach(()=>{vi.resetModules();mocks.list.mockReset();mocks.get.mockReset();});
it('an older development response cannot restore pre-approval package attribution',async()=>{
 const store=await import('./packageStore');let resolveOld;
 mocks.list.mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve;}));
 mocks.get.mockResolvedValue({id:'p',developmentId:'dev',commercialPosition:{approvedCertification:11000}});
 const old=store.loadPackagesForDevelopment('dev');await store.refreshPackageSnapshot('p');
 resolveOld([{id:'p',developmentId:'dev',commercialPosition:{approvedCertification:4500}},{id:'unrelated',developmentId:'dev',marker:'unchanged'}]);await old;
 expect(store.getCachedPackageById('dev','p').commercialPosition.approvedCertification).toBe(11000);expect(store.getCachedPackageById('dev','unrelated').marker).toBe('unchanged');
});
