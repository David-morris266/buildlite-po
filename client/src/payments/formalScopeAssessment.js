// Read-only disclosure from the existing saved server valuation and authority evidence.
const known=v=>v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v));
const p=v=>Math.round(Number(v)*100);
export function formalScopeAssessment(position,certificate,totals){
 const unavailable={ready:false,current:null,prospective:null,excess:null};
 if(!totals)return unavailable;
 const evidence=certificate?.sourceAuthority?.evidence;
 if(!evidence||!known(totals.matrixGrossThisCertificate)||!known(totals.grossWorksThisCertificate))return unavailable;
 const fields=['approvedCeLines','issuedVoLines','invalidCommercialLines','paymentDiscoveredItems','variationAssessments'];
 if(fields.some(key=>!Array.isArray(evidence[key])))return unavailable;
 let gross=p(totals.matrixGrossThisCertificate),formal=gross;
 for(const key of ['approvedCeLines','issuedVoLines','invalidCommercialLines','paymentDiscoveredItems'])for(const row of evidence[key]){
  const amount=key==='paymentDiscoveredItems'?row.signedAmount:row.amount;if(!known(amount))return unavailable;
  gross+=p(amount);if(key==='approvedCeLines'||key==='issuedVoLines')formal+=p(amount);
 }
 for(const row of evidence.variationAssessments){
  if(!known(row.signedAmount)||!Array.isArray(row.authorityClassification?.supportingSources)||row.authorityClassification.creditConflict)return unavailable;
  gross+=p(row.signedAmount);
  let supported=0;for(const support of row.authorityClassification.supportingSources){if(!known(support.appliedAmount))return unavailable;supported+=p(support.appliedAmount);}
  if(supported&&(Math.sign(supported)!==Math.sign(p(row.signedAmount))||Math.abs(supported)>Math.abs(p(row.signedAmount))))return unavailable;
  formal+=supported;
 }
 if(gross!==p(totals.grossWorksThisCertificate))return unavailable;
 if(!position?.ready||!known(position.formalScopeCertification)||!known(position.currentFormalContract))return {...unavailable,current:formal/100};
 const prospective=p(position.formalScopeCertification)+formal;
 return {ready:true,current:formal/100,prospective:prospective/100,excess:Math.max(0,prospective-p(position.currentFormalContract))/100};
}
