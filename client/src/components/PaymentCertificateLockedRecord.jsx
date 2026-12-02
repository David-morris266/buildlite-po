import {useEffect,useState} from 'react';
import {listCumulativeVariations} from '../api/paymentCertificates';
import PackageFormalPosition from './PackageFormalPosition';
import CertificateCostCodeBreakdown from './CertificateCostCodeBreakdown';
import { formatMoneyLabel } from '../payments/paymentCertificateProgress';
import {
  buildReconcileFacts,
  dateLabel,
  deductionMoney,
  MoneyRows,
  signedMoney,
} from './PaymentCertificateReconcile';
import { VariationAuthorityItems,approvalCoverage } from './PaymentCertificateApprovalReview';

function dateTimeLabel(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/London',
  }).format(date);
}

export default function PaymentCertificateLockedRecord({
  certificate,
  packageId,
  commercialPosition,
  totals,
  applicationComparison,
  supportingDetail,
  noticeAndDocuments,
}) {
  const [approvalRows,setApprovalRows]=useState(null);
  const [authorityError,setAuthorityError]=useState('');
  useEffect(()=>{let active=true;setApprovalRows(null);setAuthorityError('');if(packageId&&certificate?.id)listCumulativeVariations(packageId,certificate.id).then(value=>{if(active)setApprovalRows(value.rows);}).catch(e=>{if(active)setAuthorityError(e.status===403?'You do not have permission to view authority evidence.':e.status===401?'Sign in again to verify authority evidence.':'Authority evidence could not be loaded. Refresh before relying on the current position.');});return()=>{active=false;};},[packageId,certificate?.id,certificate?.version]);
  const sourceAuthority = certificate?.sourceAuthority || {};
  const facts = buildReconcileFacts({ totals, sourceAuthority, applicationComparison });
  const authorityEvidence = sourceAuthority?.evidence?.variationAssessments || [];
  const unapproved = sourceAuthority.unapprovedCertifiedGross==null?null:Number(sourceAuthority.unapprovedCertifiedGross);
  const coverages=authorityEvidence.map(item=>approvalCoverage(item,approvalRows));
  const coverageKnown=unapproved===0||unapproved!=null&&approvalRows&&coverages.every(c=>c.known)&&Math.round(authorityEvidence.reduce((sum,item)=>sum+Number(item.unapprovedAmount||0),0)*100)===Math.round(unapproved*100);
  const currentKnown=unapproved!=null&&Math.round(authorityEvidence.reduce((sum,item)=>sum+Number(item.unapprovedAmount||0),0)*100)===Math.round(unapproved*100)&&Boolean(approvalRows)&&coverages.every(c=>c.currentOutstanding!=null)&&authorityEvidence.length===coverages.length;
  const currentShortfall=currentKnown?coverages.reduce((sum,c)=>sum+Math.abs(c.currentOutstanding),0):null;
  const timetable = certificate?.paymentTimetable;
  const dates = timetable?.readiness === 'ready' ? timetable.dates : null;
  const application = certificate?.lockedApplicationSnapshot?.application;
  const approvedAt = dateTimeLabel(certificate?.approvedAt);

  return (
    <section className="po-cert-locked" aria-labelledby="payment-certificate-locked-title">
      <header className="po-cert-locked__header">
        <div>
          <p className="po-cert-detail__eyebrow">Approved &amp; Locked</p>
          <h2 id="payment-certificate-locked-title">Immutable commercial record</h2>
          <p>Approved commercial record. Certificate values are permanently locked.</p>
          {certificate?.approvedBy || approvedAt ? (
            <p>{certificate.approvedBy ? `Approved and locked by ${certificate.approvedBy}` : 'Approved and locked'}{approvedAt ? ` · ${approvedAt}` : ''}</p>
          ) : null}
        </div>
      </header>

      <div className="po-cert-submit__position po-cert-locked__position">
        <div><span>Contractor Application</span><strong>{formatMoneyLabel(facts.applicationGross)}</strong></div>
        <div><span>Certified Assessment</span><strong>{formatMoneyLabel(totals?.grossWorksThisCertificate)}</strong></div>
        <div><span>Difference</span><strong>{signedMoney(facts.difference)}</strong></div>
        <div className="po-cert-submit__net"><span>{Number(totals?.netPayment)<0?'Net credit':'Net Payment'}</span><strong>{formatMoneyLabel(totals?.netPayment)}</strong></div>
      </div>

      <div className="po-cert-reconcile__sections po-cert-locked__sections">
        <section>
          <h3>Frozen assessment breakdown</h3>
          <MoneyRows rows={[
            { label: 'Ordered Works', value: formatMoneyLabel(facts.orderedWorks) },
            { label: 'Variation assessments', value: signedMoney(facts.variationAssessments) },
            ...(facts.otherAssessedItems !== 0 ? [{ label: 'Other assessed commercial items', value: signedMoney(facts.otherAssessedItems) }] : []),
            { label: 'Gross assessment', value: formatMoneyLabel(totals?.grossWorksThisCertificate), emphasis: true },
          ]} />
        </section>

        <section>
          <h3>Frozen payment calculation</h3>
          <MoneyRows rows={[
            { label: `${Number(totals?.retention)<0?'Retention credit adjustment':'Retention'}${totals?.retentionRate != null ? ` (${Number(totals.retentionRate) * 100}%)` : ''}`, value: deductionMoney(totals?.retention) },
            { label: 'Recoveries', value: signedMoney(totals?.recoveryDeductionSigned) },
            { label: `VAT${totals?.vatRate != null ? ` (${Number(totals.vatRate) * 100}%)` : ''}`, value: formatMoneyLabel(totals?.vat) },
            { label: Number(totals?.netPayment)<0?'Net credit':'Net Payment', value: formatMoneyLabel(totals?.netPayment), emphasis: true },
          ]} />
        </section>

        <section>
          <h3>Commercial authority evidence</h3>
          <VariationAuthorityItems items={authorityEvidence} approvalRows={approvalRows} lockedEvidence />
          <MoneyRows rows={[
            { label: 'Supported by prior commercial authority', value: formatMoneyLabel(facts.supportedAssessment) },
            { label: 'Without prior authority at lock (historical)', value: formatMoneyLabel(unapproved) },
            ...(approvalRows?[{label:'Exceptional Payment Authority at original approval',value:coverageKnown?formatMoneyLabel(coverages.reduce((sum,c)=>sum+Number(c.granted||0),0)):'Evidence unavailable'}]:[]),
            {label:'Outstanding at original approval',value:coverageKnown?formatMoneyLabel(coverages.reduce((sum,c)=>sum+c.outstanding,0)):'Evidence unavailable'},
          ]} />
          {authorityError?<p role="alert" className="po-list-feedback po-list-feedback--warning">{authorityError}</p>:null}
          {currentShortfall!=null&&currentShortfall>0?<p role="alert" className="po-list-feedback po-list-feedback--warning po-cert-reconcile__warning">Current variation authority shortfall: {formatMoneyLabel(currentShortfall)}. Review the affected variation authority and subsequent changes; original approval evidence is unchanged.</p>:currentShortfall==null?<p role="status" className="po-list-feedback po-list-feedback--warning">Current authority position unavailable; no zero shortfall or approval has been inferred.</p>:null}
          {unapproved==null?<p>Frozen prior-authority evidence unavailable; no historical authority has been inferred.</p>:unapproved !== 0 ? <p>Prior authority is frozen at lock. Subsequent approval and reversal evidence is shown separately; later credit retirements are recorded in the authority history. {approvalRows?'See each variation for recorded approval coverage.':'Subsequent approval evidence unavailable; refresh to verify. No authority has been inferred from locked status.'}</p> : <p className="po-cert-submit__ok">This locked assessment contains no unsupported gross at lock.</p>}
        </section>

        <section>
          <h3>Frozen certificate position</h3>
          <MoneyRows rows={[
            { label: 'Formal contract at this certificate', value: totals?.currentContractValue==null?'Not captured':formatMoneyLabel(totals.currentContractValue) },
            { label: 'Previous certified', value: formatMoneyLabel(totals?.previousCertified) },
            { label: 'This certificate', value: formatMoneyLabel(totals?.grossWorksThisCertificate) },
            { label: 'Certified to date', value: formatMoneyLabel(totals?.certifiedToDate), emphasis: true },
          ]} />
        </section>
      </div>

      <CertificateCostCodeBreakdown schedule={certificate?.costCodeAttribution} verification={certificate?.costCodeAttributionVerification} totals={totals} locked />
      {Number(totals?.netPayment)<0?<p>Credit certification adjustment; this does not by itself confirm cash recovery or final entitlement.</p>:null}
      <section aria-label="Current live package position"><h3>Current live package position</h3><p>Current package context, separate from this immutable certificate. Historical package forecasts are not reconstructed from current records.</p>{commercialPosition?<PackageFormalPosition position={commercialPosition}/>:<p>Live package position unavailable.</p>}</section>
      <section className="po-cert-locked__exceptions" aria-label="Locked payment timetable and terms status">
        <h3>Payment timetable &amp; terms</h3>
        {dates ? (
          <dl>
            <div><dt>Due date</dt><dd>{dateLabel(dates.dueDate)}</dd></div>
            <div><dt>Payment Notice deadline</dt><dd>{dateLabel(dates.paymentNoticeDeadline)}</dd></div>
            <div><dt>Final date for payment</dt><dd>{dateLabel(dates.finalDateForPayment)}</dd></div>
            <div><dt>Pay Less deadline</dt><dd>{dateLabel(dates.payLessNoticeDeadline)}</dd></div>
          </dl>
        ) : <p className="po-list-feedback po-list-feedback--warning">{timetable?.reasons?.[0] || 'Frozen governing payment-rule authority was unavailable or requires review.'}</p>}
      </section>

      <details className="po-cert-locked__supporting">
        <summary>View supporting detail</summary>
        <div className="po-cert-locked__application">
          <h3>Frozen application evidence</h3>
          <MoneyRows rows={[
            { label: 'Reference', value: application?.applicationReference || 'Not captured' },
            { label: 'Received', value: dateLabel(application?.receivedAt) || 'Not captured' },
            { label: 'Application value', value: formatMoneyLabel(facts.applicationGross) },
          ]} />
        </div>
        {supportingDetail}
      </details>

      <section className="po-cert-locked__post-lock" aria-label="Notice and documents">
        <header><p className="po-cert-detail__eyebrow">Post-Lock workflow</p><h2>Notice &amp; documents</h2><p>Certificate evidence above is permanently locked. These downstream notice and document actions do not change the approved record.</p></header>
        {noticeAndDocuments}
      </section>
    </section>
  );
}
