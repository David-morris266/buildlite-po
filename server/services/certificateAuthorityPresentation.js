// Read-only presentation of stored authority history. Never changes certification or authority.
const {toPence:p,fromPence:m}=require('./variationAccountAuthorityRepository');
const { sameCostCodeIdentity } = require('./costCodeIdentity');
function phase(row,certificate){
 if(row.combined_approval===true)return 'original';
 if(row.authority_run_id)return 'subsequent';
 const granted=Date.parse(row.decision_approved_at),locked=Date.parse(certificate.approved_at);
 return Number.isFinite(granted)&&Number.isFinite(locked)&&granted>locked?'subsequent':'unknown';
}
function remaining(value,support){const v=p(value),s=p(support);return m(Math.sign(v)*Math.max(0,Math.abs(v)-(Math.sign(s)===Math.sign(v)?Math.abs(s):0)));}
function buildCertificateAuthorityPresentation({certificate,assessment,projection,allocations=[],decisions=[],currentPosition,costCode}){
 const grants=allocations.filter(a=>a.allocation_kind==='authority'&&a.source_type==='payment_authority'&&a.pa_assessment_id===assessment.id);
 const support=decisions.filter(d=>d.assessment_id===assessment.id);
 const original=grants.filter(g=>phase(g,certificate)==='original'),later=grants.filter(g=>phase(g,certificate)==='subsequent');
 const unknown=grants.some(g=>phase(g,certificate)==='unknown')||support.some(d=>p(d.signed_existing_support)&&phase(d,certificate)==='unknown');
 const sum=rows=>m(rows.reduce((n,a)=>n+p(a.signed_allocated_amount),0));
 const originalSupport=m(support.filter(d=>phase(d,certificate)==='original').reduce((n,d)=>n+p(d.signed_existing_support),0));
 const frozen=assessment.sourceAuthoritySnapshot?.unapprovedAmount;
 const relevant=new Set(grants.map(g=>g.id));
 const changes=allocations.filter(a=>relevant.has(a.reverses_allocation_id));
 const codeConflict=costCode!=null&&allocations.some(a=>['commercial_event','variation_order_line'].includes(a.source_type)&&projection.allocations?.some(p=>p.id===a.id&&p.effectiveAmount!==0)&&!sameCostCodeIdentity(a.source_cost_code,costCode));
 const reversedWithUnattributedFormal=changes.some(a=>a.allocation_kind==='reversal'&&p(a.signed_allocated_amount)!==0)&&Math.abs(p(currentPosition?.previousCertified))>Math.abs(p(projection.effectivePaymentAuthority))&&(p(projection.effectiveCeAuthority)+p(projection.effectiveVoAuthority)!==0);
 const currentKnown=!codeConflict&&!reversedWithUnattributedFormal&&currentPosition&&!currentPosition.conflict&&currentPosition.previousCertified!=null&&projection.effectiveRecognisedAuthority!=null&&!projection.mixedSignAuthority;
 return {version:'certificate_authority_history_v1',originalApprovalKnown:!unknown&&frozen!=null,
  grantedAtOriginalApproval:unknown?null:sum(original),grantedSubsequently:unknown?null:sum(later),originalFormalSupport:unknown?null:originalSupport,subsequentFormalSupport:unknown?null:m(support.filter(d=>phase(d,certificate)==='subsequent').reduce((n,d)=>n+p(d.signed_existing_support),0)),
  outstandingAtOriginalApproval:unknown||frozen==null?null:remaining(frozen,m(p(sum(original))+p(originalSupport))),
  subsequentReversals:sum(changes.filter(a=>a.allocation_kind==='reversal')),creditRetirements:sum(changes.filter(a=>a.allocation_kind==='credit_retirement')),
  substitutions:projection.substitutions,
  currentEffectiveAuthority:currentKnown?projection.effectiveRecognisedAuthority:null,currentEffectiveExceptionalAuthority:currentKnown?projection.effectivePaymentAuthority:null,
  currentLockedCertification:currentKnown?currentPosition.previousCertified:null,
  currentVariationOutstanding:currentKnown?remaining(currentPosition.previousCertified,projection.effectiveRecognisedAuthority):null,
  currentUnavailableReason:currentKnown?null:currentPosition?.conflict||(reversedWithUnattributedFormal?'Payment Authority reversal and formal authority require expenditure-attribution review; an aggregate balance does not establish replacement.':null)||(codeConflict?'Current authority and VA cost-code attribution require reconciliation.':null)||'Current variation authority or certification evidence is incomplete.',
  grants:grants.map(g=>({allocationId:g.id,decisionId:g.decision_id,amount:Number(g.signed_allocated_amount),approvedAt:g.decision_approved_at,phase:phase(g,certificate)}))};
}
module.exports={buildCertificateAuthorityPresentation};
