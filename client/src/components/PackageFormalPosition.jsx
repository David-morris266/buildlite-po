import {formatMoneyLabel as money} from '../payments/paymentCertificateProgress';
export default function PackageFormalPosition({position,expanded=false}){
 if(!position)return null;
 const body=<><dl className="po-formal-position__rows">{[
  ['Original formal contract',position.originalContract],['Approved CE commitment',position.approvedCeCommitment],['Formal VOs',position.formalVoCommitment],['Current formal contract',position.currentFormalContract],
  ['Approved cumulative certification',position.approvedCertification],['Certified against formal scope',position.formalScopeCertification],['Additional variation certification',position.additionalVariationCertification],['Remaining formal contract',position.remainingFormalContract],
  ['Package forecast liability',position.packageForecastLiability],['Remaining forecast liability to certify',position.remainingForecastLiability],
 ].filter(([label,value])=>label!=='Approved CE commitment'||value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}</dl>
 <p className="po-formal-position__note">Approved package position. Forecast liability is before CVR period absorption and adjustments; accounting CTC remains EFC less ledger costs and accruals.</p>{position.forecastIssues?.length?<p role="status">Forecast evidence: {position.forecastIssues.join(' ')}</p>:null}{position.issues?.length?<p role="status">Exact formal balance unavailable: {position.issues.join(' ')}</p>:null}</>;
 return expanded?<section className="po-module-card po-formal-position"><h3>Formal scope and remaining liability</h3>{body}</section>:<details className="po-module-card po-formal-position"><summary>Formal scope and remaining liability</summary>{body}</details>;
}
