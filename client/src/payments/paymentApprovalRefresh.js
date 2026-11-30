import {getCachedPackageUuidForCertificate,refreshCertificatesForPackage} from './paymentCertificateServerCache';
import {refreshPackageSnapshot} from './packageStore';
import {notifyCommercialChanged} from '../commercial/commercialEvents';
// Called only after a successful decision. Refresh failure never replays or
// downgrades an approval, and failed batch entries do not invalidate other rows.
export async function refreshPaymentApprovalResults(payload,result){
 if(!result?.ok)return result;
 const entries=result.results||[{certificateId:payload.certificateId,ok:true}],pending=[];
 for(const entry of entries.filter(e=>e.ok)){
  const input=(payload.decisions||[]).find(d=>d.certificateId===entry.certificateId)||payload;
  const packageId=input.packageId||getCachedPackageUuidForCertificate(entry.certificateId);if(!packageId)continue;
  const refreshed=await Promise.allSettled([refreshCertificatesForPackage(packageId),refreshPackageSnapshot(packageId)]);
  const pkg=refreshed[1].status==='fulfilled'?refreshed[1].value:null;
  if(refreshed.some(value=>value.status==='rejected'))pending.push(entry.certificateId);
  notifyCommercialChanged({source:'certificate',action:'approved',certificateId:entry.certificateId,packageId,developmentId:pkg?.developmentId||input.developmentId,refreshPending:pending.includes(entry.certificateId)});
 }
 return {...result,...(pending.length?{refreshPending:pending}: {})};
}
