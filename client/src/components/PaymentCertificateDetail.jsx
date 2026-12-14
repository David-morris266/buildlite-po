import NoticeDeadlineSummary from './NoticeDeadlineSummary';
import PackageFormalPosition from './PackageFormalPosition';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ApplicationPageHeader from './layout/ApplicationPageHeader';
import PaymentCertificateValuationGrid from './PaymentCertificateValuationGrid';
import PaymentCertificateZeroOrderedWorks from './PaymentCertificateZeroOrderedWorks';
import PaymentCertificateCommercialEvents from './PaymentCertificateCommercialEvents';
import PaymentCertificateRecoveryDeductions from './PaymentCertificateRecoveryDeductions';
import PaymentCertificateVariationOrders from './PaymentCertificateVariationOrders';
import PaymentCertificateApplication from './PaymentCertificateApplication';
import PaymentCertificateTerms from './PaymentCertificateTerms';
import PaymentCertificateTimetable from './PaymentCertificateTimetable';
import PaymentCertificateNotices from './PaymentCertificateNotices';
import PaymentCertificateDocuments from './PaymentCertificateDocuments';
import PaymentCertificateSourceAuthority from './PaymentCertificateSourceAuthority';
import PaymentCertificateVariationAssessments from './PaymentCertificateVariationAssessments';
import PaymentCertificateVariationsWorkspace from './PaymentCertificateVariationsWorkspace';
import PaymentCertificateReconcile from './PaymentCertificateReconcile';
import PaymentCertificateSubmissionReview from './PaymentCertificateSubmissionReview';
import PaymentCertificateApprovalReview from './PaymentCertificateApprovalReview';
import PaymentCertificateLockedRecord from './PaymentCertificateLockedRecord';
import CertificateCostCodeBreakdown from './CertificateCostCodeBreakdown';
import { buildCertificateDetailNavigation } from '../navigation/navigationBuilders';
import {
  getCertificate,
  getCertificateStatusMeta,
  isCertificateEditable,
  isCertificateSubmitted,
  rejectCertificate,
  submitCertificate,
  updateCertificateProgress,
} from '../payments/paymentCertificateStore';
import {
  buildCertificateAuditItems,
} from '../payments/paymentCertificateApproval';
import { formatMoneyLabel, summarizeCertificateProgress } from '../payments/paymentCertificateProgress';
import { APPLICATION_BASES } from '../payments/paymentApplicationComparison';
import {
  getPackageDevelopmentName,
  getPackageDisplayName,
} from '../payments/paymentCertificate';

function StatusBadge({ status }) {
  return (
    <span className={`po-status-badge po-status-badge--${status.modifier}`}>
      {status.label}
    </span>
  );
}

function CertificateDialog({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onCancel,
  onConfirm,
  confirmClassName,
  confirmDisabled = false,
}) {
  const titleId = 'payment-certificate-dialog-title';
  return createPortal(
    <div className="po-cert-delete-backdrop" role="presentation">
      <div
        className="po-cert-delete modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h3 id={titleId}>{title}</h3>
        {children}
        <div className="po-cert-delete__actions modal-actions">
          <button type="button" className="po-list-btn-secondary" onClick={onCancel}>
            {cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            className={confirmClassName || 'po-btn-primary'}
            onClick={onConfirm}
            disabled={confirmDisabled}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function CertificateAuditHistory({ items }) {
  if (!items.length) return null;

  return (
    <details className="po-cert-detail__audit">
      <summary>Audit History</summary>
      <ul className="po-cert-detail__audit-list">
        {items.map((entry) => (
          <li key={entry.id}>
            <strong>{entry.label}</strong>
            <span>{entry.actor}</span>
            <span>
              {entry.dateLabel}
              {entry.timeLabel ? ` · ${entry.timeLabel}` : ''}
            </span>
            {entry.comment ? <p>{entry.comment}</p> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

// Approved certificate usability design (Product Owner, 10 Dec 2026): one compact commercial strip
// that stays in view with the stage navigation. Figures are the saved position only; unsaved
// variation entries are reported, never added.
function useStickyHeaderScrollPadding(headerRef, active) {
  useEffect(() => {
    if (!active || !headerRef.current) return undefined;
    let root = headerRef.current.parentElement;
    while (root && !['auto', 'scroll'].includes(getComputedStyle(root).overflowY)) root = root.parentElement;
    const scroller = root || document.documentElement, prior = scroller.style.scrollPaddingTop;
    // The application brand bar is itself sticky in the same scroller: sit directly below it.
    const place = () => {
      const header = headerRef.current; if (!header) return;
      const offset = scroller.querySelector('.brandbar')?.getBoundingClientRect().height || 0;
      header.style.top = `${offset}px`;
      scroller.style.scrollPaddingTop = `${offset + header.getBoundingClientRect().height + 8}px`;
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(headerRef.current);
    // A focused entry never sits underneath the sticky header.
    const focus = event => {
      const header = headerRef.current;
      if (!header || header.contains(event.target) || !header.parentElement?.contains(event.target)) return;
      if (event.target.getBoundingClientRect().top < header.getBoundingClientRect().bottom) event.target.scrollIntoView?.({ block: 'center' });
    };
    document.addEventListener('focusin', focus);
    return () => { observer?.disconnect(); scroller.style.scrollPaddingTop = prior; document.removeEventListener('focusin', focus); };
  }, [headerRef, active]);
}

function CertificateCommercialPosition({ totals, applicationComparison, locked, savedVariations, dirty, certificate }) {

  const assessedGross = totals?.grossWorksThisCertificate ?? totals?.grossThisCertificate;
  const netOnly = applicationComparison?.applicationBasis === APPLICATION_BASES.netOnly;
  const applicationValue = netOnly
    ? applicationComparison.applicationNetRequested
    : applicationComparison?.applicationCurrentGross ?? null;
  const difference = applicationComparison?.comparable
    ? applicationComparison.difference
    : null;
  const differenceLabel = difference == null
    ? null
    : difference < 0
      ? `−${formatMoneyLabel(Math.abs(difference))}`
      : formatMoneyLabel(difference);
  const primary = [
    { label: 'Application', value: formatMoneyLabel(applicationValue), qualifier: netOnly ? 'Net only' : null },
    { label: 'Assessment', value: formatMoneyLabel(assessedGross) },
    { label: 'Difference', value: differenceLabel || formatMoneyLabel(null), qualifier: netOnly ? 'Gross comparison unavailable' : null },
    { label: 'Retention', value: formatMoneyLabel(totals?.retention) },
    { label: 'Net', value: formatMoneyLabel(totals?.netPayment) },
  ];
  const state = dirty ? 'Unsaved or unverified variation entries are not included; these totals may not reflect them.' : totals ? (locked ? 'Locked approved certification.' : 'Saved assessment; certification follows approval.') : 'Assessment incomplete; known saved evidence is shown separately.';

  return (
    <section className="po-cert-position po-cert-position--compact" aria-label="Commercial position">
      <dl className="po-cert-position__primary">
        {primary.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}{item.qualifier?<small className="po-cert-position__qualifier">{item.qualifier}</small>:null}</dd></div>)}
      </dl>
      <details className="po-cert-position__more">
        <summary><span className={dirty ? 'po-cert-position__state po-cert-position__state--dirty' : 'po-cert-position__state'}>{state}</span> <span className="po-cert-position__more-label">Breakdown</span></summary>
        <div className="po-cert-position__breakdown"><span>Ordered works: {totals?formatMoneyLabel(totals.matrixGrossThisCertificate):'Incomplete'}</span><span>Saved variations: {formatMoneyLabel(totals?.commercialEventGrossThisCertificate??savedVariations?.savedVariationGross)}</span><span>Retention: {formatMoneyLabel(totals?.retention)}</span><span>Recoveries: {formatMoneyLabel(totals?.recoveryDeductionSigned)}</span></div>
        {totals?<p className="po-cert-position__state">Previously approved: {formatMoneyLabel(totals.previousCertified)} · Saved current assessment: {formatMoneyLabel(totals.grossWorksThisCertificate)} · {locked?'Approved cumulative certification:':'Following approval:'} {formatMoneyLabel(totals.certifiedToDate)}</p>:null}
      </details>
      {Number(certificate?.sourceAuthority?.unapprovedCertifiedGross||savedVariations?.unapprovedAmount)?<p className="po-cert-position__authority">{formatMoneyLabel(certificate?.sourceAuthority?.unapprovedCertifiedGross??savedVariations?.unapprovedAmount)} requires commercial approval. Payment Authority is separate from an issued VO.</p>:null}
    </section>
  );
}

// Certificate summary statement (approved blank-sheet design, 11 Dec 2026): the saved certificate totals
// read as one statement beneath the variations and recoveries. Recoveries appear only where recorded.
function CertificateSummary({ totals, locked, savedVariations, dirty }) {
  const state = dirty ? 'Unsaved or unverified variation entries are not included in these totals.' : totals ? (locked ? 'Locked approved certification.' : 'Saved assessment; certification follows approval.') : 'Assessment incomplete.';
  return (
    <section className="po-cert-summary" aria-label="Certificate summary">
      <h3>Certificate summary</h3>
      <p className={dirty ? 'po-cert-position__state po-cert-position__state--dirty' : 'po-cert-position__state'}>{state}</p>
      <dl>
        <div><dt>Ordered works this certificate</dt><dd>{totals ? formatMoneyLabel(totals.matrixGrossThisCertificate) : 'Incomplete'}</dd></div>
        <div><dt>Variations this certificate</dt><dd>{formatMoneyLabel(totals?.commercialEventGrossThisCertificate ?? savedVariations?.savedVariationGross)}</dd></div>
        <div className="po-cert-summary__total"><dt>Gross this certificate</dt><dd>{formatMoneyLabel(totals?.grossWorksThisCertificate)}</dd></div>
        <div><dt>Less retention</dt><dd>{formatMoneyLabel(totals?.retention)}</dd></div>
        {Number(totals?.recoveryDeductionSigned) ? <div><dt>Recoveries</dt><dd>{formatMoneyLabel(totals.recoveryDeductionSigned)}</dd></div> : null}
        <div className="po-cert-summary__net"><dt>Net payment this certificate</dt><dd>{formatMoneyLabel(totals?.netPayment)}</dd></div>
      </dl>
      {totals ? <p className="po-cert-position__state">Previously approved {formatMoneyLabel(totals.previousCertified)} · {locked ? 'Approved cumulative certification' : 'Cumulative following approval'} {formatMoneyLabel(totals.certifiedToDate)}</p> : null}
    </section>
  );
}

const DRAFT_STAGES = [
  { id: 'application', label: 'Application' },
  { id: 'ordered-works', label: 'Ordered Works' },
  { id: 'variations', label: 'Variations' },
  { id: 'reconcile', label: 'Reconcile' },
  { id: 'release', label: 'Submit' },
];

// eslint-disable-next-line react-refresh/only-export-components
export function resolveCertificatePackageId(certificate, pkg, order) {
  return (
    certificate?.packageUuid ||
    certificate?.packageId ||
    pkg?.id ||
    order?.packageUuid ||
    order?.packageId ||
    null
  );
}

export default function PaymentCertificateDetail({
  certificateId,
  order,
  pkg,
  developmentName = null,
  onBack,
  onBackToCertificateRegister = null,
  onProgressChanged,
  onDeleteRequest,
}) {
  const [refreshToken, setRefreshToken] = useState(0);
  const [applicationRefreshKey, setApplicationRefreshKey] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [rejectComment, setRejectComment] = useState('');
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const [workflowFeedback, setWorkflowFeedback] = useState(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [applicationComparison, setApplicationComparison] = useState(null);
  const [activeStage, setActiveStage] = useState('application');
  const [variationDirty,setVariationDirty]=useState(false);
  const [savedVariations,setSavedVariations]=useState(null);
  const [applicationRemountKey,setApplicationRemountKey]=useState(0);
  const headerRef=useRef(null);

  const summary = useMemo(() => {
    void refreshToken;
    return summarizeCertificateProgress(order.orderKey, certificateId, order);
  }, [order, certificateId, refreshToken, pkg?.matrixLoadState, pkg?.matrixReady]);

  const certificate = summary?.certificate || getCertificate(order.orderKey, certificateId, order);
  const authoritativePackageId = resolveCertificatePackageId(certificate, pkg, order);
  const certificatesPending = pkg?.certificatesReady === false;
  const status = getCertificateStatusMeta(certificate?.status);
  const matrixReady = summary?.matrixReady !== false;
  const editable = isCertificateEditable(certificate) && matrixReady && !certificatesPending;
  const submitted = isCertificateSubmitted(certificate) && !certificatesPending;
  const auditItems = buildCertificateAuditItems(certificate);
  const locked = String(certificate?.status || '').toLowerCase() === 'locked';
  useStickyHeaderScrollPadding(headerRef, editable);
  const lockedApplicationComparison = certificate?.lockedApplicationSnapshot?.comparison;
  const submittedApplicationComparison = certificate?.submissionApplicationSnapshot?.comparison;

  useEffect(() => {
    const frozen = locked
      ? lockedApplicationComparison
      : String(certificate?.status || '').toLowerCase() === 'submitted'
        ? submittedApplicationComparison
        : null;
    setApplicationComparison(frozen || null);
  }, [certificate?.id, certificate?.version, certificate?.status, locked, lockedApplicationComparison, submittedApplicationComparison]);

  const handleApplicationComparisonChanged = useCallback((comparison) => {
    setApplicationComparison(comparison || null);
  }, []);

  if (certificatesPending) {
    return (
      <div className="po-cert-detail" role="status">
        <p>Loading certificate data…</p>
      </div>
    );
  }

  if (!certificate) return null;

  function refresh() {
    setRefreshToken((value) => value + 1);
    onProgressChanged?.();
  }

  function handleApplicationChanged() {
    setApplicationRefreshKey(value => value + 1);
    refresh();
  }

  // Approved design (10 Dec 2026): Combine into a grouped variation records the revised application
  // from Variations; Stage 1 then reloads the new active application.
  function handleApplicationRevised() {
    setApplicationRemountKey(value => value + 1);
    handleApplicationChanged();
  }

  function handleProgressChange(patch) {
    return Promise.resolve(
      updateCertificateProgress(order.orderKey, certificateId, patch, order, {
        matrix: summary?.matrix,
      })
    )
      .then((result) => {
        if (!result?.ok) {
          setWorkflowFeedback({
            type: 'error',
            message: result?.errors?.[0] || 'Could not save certificate progress.',
          });
        } else {
          setDraftSavedAt(new Date().toISOString());
          setWorkflowFeedback(null);
        }
        refresh();
        return result;
      })
      .catch((error) => {
        const message = error?.message || 'Could not save certificate progress.';
        setWorkflowFeedback({
          type: 'error',
          message,
        });
        refresh();
        return { ok: false, errors: [message] };
      });
  }

  async function handleSubmitConfirm() {
    if (lifecycleBusy || variationDirty || !summary?.totals) return;
    setLifecycleBusy(true);
    try {
      const result = await Promise.resolve(
        submitCertificate(order.orderKey, certificateId, order)
      );
      if (!result.ok) {
        setWorkflowFeedback({
          type: 'error',
          message: result.errors?.[0] || 'Could not submit certificate.',
        });
        return;
      }

      setWorkflowFeedback(null);
      setDialog(null);
      refresh();
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleRejectConfirm() {
    if (lifecycleBusy) return;
    setLifecycleBusy(true);
    try {
      const result = await Promise.resolve(
        rejectCertificate(order.orderKey, certificateId, rejectComment, order)
      );
      if (!result.ok) {
        setWorkflowFeedback({
          type: 'error',
          message: result.errors?.[0] || 'Could not return certificate to Draft.',
        });
        return;
      }
      setRejectComment('');
      setWorkflowFeedback(null);
      setDialog(null);
      refresh();
    } finally {
      setLifecycleBusy(false);
    }
  }

  return (
    <div className="po-cert-detail">
      <ApplicationPageHeader
        breadcrumbs={buildCertificateDetailNavigation({
          certificateNumber: certificate.certificateNumber,
          packageTitle: getPackageDisplayName(order),
          onBackToRegister: onBackToCertificateRegister,
          onBackToPackage: onBack,
        }).breadcrumbs}
        title={`Certificate No. ${certificate.certificateNumber}`}
        lead={`${developmentName || getPackageDevelopmentName(order)} · ${getPackageDisplayName(order)} · ${order.supplierLabel || 'Supplier not recorded'}`}
        onBack={onBack}
        backLabel="Back to Certificates"
        actions={<StatusBadge status={status} />}
      />

      {draftSavedAt && editable ? (
        <p className="po-cert-detail__draft-saved po-cert-detail__draft-saved--standalone">
          Draft saved {new Date(draftSavedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
        </p>
      ) : null}

      <NoticeDeadlineSummary packageId={authoritativePackageId} certificate={certificate} onOpenTimetable={!locked?()=>setActiveStage('application'):undefined}/>
      {editable ? <div ref={headerRef} className="po-cert-header"><CertificateCommercialPosition
        totals={summary?.totals}
        applicationComparison={applicationComparison}
        locked={locked} savedVariations={savedVariations} dirty={variationDirty} certificate={certificate}
      />
        <nav className="po-cert-stages" aria-label="Certificate assessment stages">
          {DRAFT_STAGES.map((stage, index) => (
            <button
              key={stage.id}
              type="button"
              className={`po-cert-stages__tab${activeStage === stage.id ? ' po-cert-stages__tab--active' : ''}`}
              aria-current={activeStage === stage.id ? 'step' : undefined}
              onClick={() => setActiveStage(stage.id)}
            >
              <span>{index + 1}</span>{stage.label}
            </button>
          ))}
        </nav>
      </div> : null}

      {editable&&activeStage!=='reconcile'?<PackageFormalPosition position={order.commercialPosition}/>:null}

      {!editable && !locked && !['reconcile', 'release'].includes(activeStage) && Number(certificate?.sourceAuthority?.unapprovedCertifiedGross || 0) !== 0 ? (
        <div className="po-list-feedback po-list-feedback--warning po-cert-detail__authority-alert" role="status">
          {formatMoneyLabel(certificate.sourceAuthority.unapprovedCertifiedGross)} of this assessment has no prior commercial authority. Review before submitting.
        </div>
      ) : null}

      {workflowFeedback?.type === 'error' && !dialog ? (
        <div className="po-list-feedback po-list-feedback--error" role="alert">
          {workflowFeedback.message}
        </div>
      ) : null}

      <div className="po-cert-detail__actions">
        {editable ? (
          <>

            {!certificate.hasSubmissionHistory ? (
              <button
                type="button"
                className="po-cert-workspace__link po-cert-workspace__link--danger"
                onClick={() => onDeleteRequest?.(certificate)}
              >
                Delete Draft
              </button>
            ) : null}
          </>
        ) : null}

      </div>

      {editable ? <div hidden={activeStage !== 'application'}>
        <PaymentCertificateApplication
          key={applicationRemountKey}
          packageId={authoritativePackageId}
          certificate={certificate}
          assessmentGross={summary?.totals?.grossWorksThisCertificate ?? certificate.grossValue}
          editable={editable}
          onChanged={handleApplicationChanged}
          onComparisonChanged={handleApplicationComparisonChanged}
        />
        <PaymentCertificateTimetable certificate={certificate} orderKey={order.orderKey} order={order} onChanged={refresh}/>
      </div> : null}

      {editable ? (
        <section className="po-module-card po-cert-detail__matrix" hidden={editable && activeStage !== 'ordered-works'}>
          <h3 className="po-matrix-section__title">Valuation Matrix</h3>
          {!summary?.matrix || certificate.variationOnlyConfirmation ? <PaymentCertificateZeroOrderedWorks key={certificate.id} order={order} certificate={certificate} matrixReady={summary?.matrixReady === true} matrix={summary?.matrix} onChanged={refresh}/> : <>
          <p className="po-cert-detail__matrix-lead">
            Click to select · double-click to open Stage Details · once open, click any cell to update the panel.
          </p>
          <PaymentCertificateValuationGrid
            orderKey={order.orderKey}
            certificate={certificate}
            matrix={summary?.matrix}
            valuationGrid={summary?.fromValuationSnapshot ? summary.grid : null}
            developmentId={order.developmentId}
            editable={editable && summary?.matrixReady !== false}
            auditItems={auditItems}
            matrixReady={summary?.matrixReady !== false}
            matrixLoadState={summary?.matrixLoadState || 'loaded'}
            matrixError={summary?.matrixError || null}
            onProgressChange={handleProgressChange}
          />
          </>}
        </section>
      ) : null}

      {editable ? (
        <div hidden={activeStage !== 'variations'}>
          <PaymentCertificateVariationsWorkspace
            packageId={authoritativePackageId}
            certificate={certificate}
            editable={editable}
            applicationRefreshKey={applicationRefreshKey}
            onDirtyChange={setVariationDirty}
            onSavedPosition={setSavedVariations}
            onApplicationRevised={handleApplicationRevised}
            onChanged={refresh}
          />
          {/* PO-001 Slice 7B (Product Owner decision D): approved recoveries are deliberately
              included in the Draft through the existing governed commercialLines mechanism. */}
          <PaymentCertificateRecoveryDeductions orderKey={order.orderKey} order={order} certificate={certificate} editable={editable} onLinesChanged={refresh} />
          <CertificateSummary totals={summary?.totals} locked={locked} savedVariations={savedVariations} dirty={variationDirty} />
        </div>
      ) : null}

      {editable && activeStage === 'reconcile' ? (
        <PaymentCertificateReconcile
          certificate={certificate}
          totals={summary?.totals}
          applicationComparison={applicationComparison}
          valuationUnavailableReason={summary?.valuationUnavailableReason}
          commercialPosition={order.commercialPosition}
          onEditStage={setActiveStage}
        />
      ) : null}

      {editable && activeStage === 'release' ? (
        <>
          {variationDirty?<p role="alert">Save or discard unsaved variation changes, and verify saved entries, before submitting. <button type="button" onClick={()=>setActiveStage('variations')}>Return to variations</button></p>:null}
          <PaymentCertificateSubmissionReview
            certificate={certificate}
            totals={summary?.totals}
            applicationComparison={applicationComparison}
            onEditStage={setActiveStage}
            onSubmit={() => {
              setWorkflowFeedback(null);
              setDialog('submit');
            }}
            busy={lifecycleBusy||variationDirty}
          />
        </>
      ) : null}

      {submitted ? (
        <PaymentCertificateApprovalReview
          certificate={certificate}
          totals={summary?.totals}
          applicationComparison={applicationComparison}
          auditItems={auditItems}
          commercialPosition={order.commercialPosition}
          onReturnToDraft={() => {
            setWorkflowFeedback(null);
            setDialog('reject');
          }}
          busy={lifecycleBusy}
          valuationDetail={(
            <section className="po-cert-approval__valuation">
              <h3>Ordered Works valuation detail</h3>
              <p>Read-only submitted valuation evidence. Approval will recalculate and revalidate these values before Lock.</p>
              <PaymentCertificateValuationGrid
                orderKey={order.orderKey}
                certificate={certificate}
                matrix={summary?.matrix}
                valuationGrid={summary?.fromValuationSnapshot ? summary.grid : null}
                developmentId={order.developmentId}
                editable={false}
                auditItems={auditItems}
                matrixReady={summary?.matrixReady !== false}
                matrixLoadState={summary?.matrixLoadState || 'loaded'}
                matrixError={summary?.matrixError || null}
                onProgressChange={handleProgressChange}
              />
            </section>
          )}
        />
      ) : null}

      {!locked && ((editable && ['reconcile', 'release'].includes(activeStage)) || submitted) ? (
        <CertificateCostCodeBreakdown schedule={certificate?.costCodeAttribution} totals={summary?.totals} />
      ) : null}

      {/* Approved design (10 Dec 2026): detailed notice governance belongs to Submit; the deadline
          itself stays visible above throughout the Draft. */}
      {!locked && (!editable || activeStage === 'release') ? <PaymentCertificateNotices certificate={certificate} packageId={authoritativePackageId} refreshKey={refreshToken} /> : null}

      {locked ? (
        <PaymentCertificateLockedRecord
          certificate={certificate}
          packageId={authoritativePackageId}
          commercialPosition={order.commercialPosition}
          totals={summary?.totals}
          applicationComparison={applicationComparison}
          supportingDetail={(
            <div className="po-cert-locked__supporting-grid">
              <PaymentCertificateApplication
                packageId={authoritativePackageId}
                certificate={certificate}
                assessmentGross={summary?.totals?.grossWorksThisCertificate ?? certificate.grossValue}
                editable={false}
                onChanged={refresh}
                onComparisonChanged={handleApplicationComparisonChanged}
              />
              <PaymentCertificateVariationAssessments packageId={authoritativePackageId} certificate={certificate} editable={false} onChanged={refresh} />
              <PaymentCertificateCommercialEvents orderKey={order.orderKey} order={order} certificate={certificate} editable={false} onLinesChanged={refresh}>
                <PaymentCertificateVariationOrders packageId={authoritativePackageId} orderKey={order.orderKey} order={order} certificate={certificate} editable={false} onLinesChanged={refresh} />
              </PaymentCertificateCommercialEvents>
              <PaymentCertificateRecoveryDeductions orderKey={order.orderKey} order={order} certificate={certificate} editable={false} onLinesChanged={refresh} />
              <PaymentCertificateSourceAuthority certificate={certificate} />
              <PaymentCertificateTerms certificate={certificate} governingTerms={pkg?.governingTerms} />
              <PaymentCertificateTimetable certificate={certificate} orderKey={order.orderKey} order={order} onChanged={refresh} />
              <section className="po-module-card po-cert-detail__matrix">
                <h3 className="po-matrix-section__title">Frozen Valuation Detail</h3>
                <p className="po-cert-detail__matrix-lead">Read-only valuation evidence preserved at Lock.</p>
                <PaymentCertificateValuationGrid orderKey={order.orderKey} certificate={certificate} matrix={summary?.matrix} valuationGrid={summary?.fromValuationSnapshot ? summary.grid : null} developmentId={order.developmentId} editable={false} auditItems={auditItems} matrixReady={summary?.matrixReady !== false} matrixLoadState={summary?.matrixLoadState || 'loaded'} matrixError={summary?.matrixError || null} onProgressChange={handleProgressChange} />
              </section>
              <section className="po-module-card po-cert-detail__supporting-evidence">
                <h3 className="po-matrix-section__title">Audit &amp; supporting evidence</h3>
                <CertificateAuditHistory items={auditItems} />
              </section>
            </div>
          )}
          noticeAndDocuments={(
            <>
              <PaymentCertificateNotices certificate={certificate} packageId={authoritativePackageId} refreshKey={refreshToken} />
              <PaymentCertificateDocuments certificate={certificate} packageId={authoritativePackageId} />
            </>
          )}
        />
      ) : null}

      {dialog === 'submit' ? (
        <CertificateDialog
          title="Submit Payment Certificate for Approval?"
          confirmLabel="Submit for Approval"
          onCancel={() => {
            setWorkflowFeedback(null);
            setDialog(null);
          }}
          onConfirm={handleSubmitConfirm}
          confirmDisabled={lifecycleBusy}
        >
          {workflowFeedback?.type === 'error' ? (
            <div className="po-list-feedback po-list-feedback--error" role="alert">
              {workflowFeedback.message}
            </div>
          ) : null}
          <p>
            Submit the current certificate for approval. It will become read-only until
            approved or returned to Draft. Final financial and source-authority evidence
            is frozen when the certificate is approved and locked.
          </p>
        </CertificateDialog>
      ) : null}

      {dialog === 'reject' ? (
        <CertificateDialog
          title={`Return Certificate No. ${certificate.certificateNumber} to Draft?`}
          confirmLabel="Return to Draft"
          confirmClassName="po-cert-delete__confirm"
          onCancel={() => {
            setRejectComment('');
            setWorkflowFeedback(null);
            setDialog(null);
          }}
          onConfirm={handleRejectConfirm}
          confirmDisabled={lifecycleBusy || !rejectComment.trim()}
        >
          {workflowFeedback?.type === 'error' ? (
            <div className="po-list-feedback po-list-feedback--error" role="alert">
              {workflowFeedback.message}
            </div>
          ) : null}
          <p>The certificate will return to draft status and editing will be re-enabled.</p>
          <label className="po-cert-detail__reject-label" htmlFor="po-cert-reject-comment">
            Return-to-Draft reason
          </label>
          <textarea
            id="po-cert-reject-comment"
            className="input po-cert-detail__reject-comment"
            rows={3}
            value={rejectComment}
            onChange={(event) => setRejectComment(event.target.value)}
            placeholder="Explain why this certificate is being returned to draft."
          />
        </CertificateDialog>
      ) : null}
    </div>
  );
}
