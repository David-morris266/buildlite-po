import {formalScopeAssessment} from '../payments/formalScopeAssessment';
import {formatMoneyLabel as money} from '../payments/paymentCertificateProgress';
export default function CertificateFormalScopeAssessment({position,certificate,totals}){
 if(!position)return null;const result=formalScopeAssessment(position,certificate,totals);
 return <section className="po-formal-assessment" aria-label="Prospective formal-scope certification"><h4>Formal-scope certification</h4><dl className="po-formal-position__rows">
 <div><dt>Approved formal-scope consumption</dt><dd>{money(position.formalScopeCertification)}</dd></div><div><dt>Saved current formal-scope assessment</dt><dd>{money(result.current)}</dd></div><div><dt>Following approval: formal scope</dt><dd>{money(result.prospective)}</dd></div></dl>
 {!result.ready?<p role="status">Prospective formal attribution unavailable. Review saved authority evidence; no zero consumption has been assumed.</p>:result.excess>0?<p className="po-cert-reconcile__warning" role="status">Prospective formal-scope over-certification: {money(result.excess)} above the formal contract following approval. Additional variation certification is excluded from this comparison.</p>:null}</section>;
}
