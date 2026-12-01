// Subcontractor-facing Payment Notice email wording. Pure and deterministic: the
// composed subject/text/filename are frozen in the dispatch envelope at issue, so
// previously issued envelopes are never re-worded.
const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

function ukDate(value) {
  const text = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${text}T00:00:00Z`));
}

function clean(value) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

// Attachment names must be portable across mail clients and Windows/macOS file systems.
function attachmentName(parts) {
  const name = parts.map(clean).filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s{2,}/g, ' ').trim().slice(0, 150).trim();
  return `${name || 'Payment Notice'}.pdf`;
}

function composeNoticeEmail({ payload, reference, notifiedSum, basis, sender, certificateNumber: knownCertificateNumber = null }) {
  const presentation = payload?.presentation || {};
  const notice = payload?.notice || {};
  const timetable = notice.timetable || {};
  const payer = clean(presentation.payer?.name);
  const payee = clean(presentation.payee?.name);
  const contact = clean(presentation.payee?.contactName);
  const development = clean(presentation.development?.name);
  const po = clean(presentation.package?.poReference);
  const scope = clean(presentation.package?.description);
  const certificateNumber = knownCertificateNumber ?? payload?.certificate?.document?.certificateNumber ?? null;
  const certificate = certificateNumber == null ? '' : `Certificate ${certificateNumber}`;
  const ref = clean(reference);
  const sum = Number(notifiedSum);

  const subject = [`${payer ? `${payer} ` : ''}Payment Notice ${ref}`, development, certificate].filter(Boolean).join(' - ');
  const lines = [
    `Dear ${contact || payee || 'Sir or Madam'},`,
    '',
    `Please find attached Payment Notice ${ref}.`,
    '',
    ...[
      development && `Development: ${development}`,
      (po || scope) && `Subcontract order: ${[po, scope].filter(Boolean).join(' - ')}`,
      certificate && `${certificate}${ukDate(timetable.contractualValuationDate) ? ` (valuation date ${ukDate(timetable.contractualValuationDate)})` : ''}`,
      Number.isFinite(sum) && `Notified sum: ${gbp.format(sum)}`,
      clean(basis) && `Basis of calculation: ${clean(basis)}`,
      ukDate(timetable.finalDateForPayment) && `Final date for payment: ${ukDate(timetable.finalDateForPayment)}`,
    ].filter(Boolean),
    '',
    'The attached notice sets out the sum considered due and the basis on which it has been calculated.',
    '',
    `If you have any questions, please reply to this email or contact ${clean(sender?.replyTo)}.`,
    '',
    'Kind regards,',
    '',
    clean(sender?.displayName) || payer,
    ...(payer && clean(sender?.displayName) !== payer ? [`For and on behalf of ${payer}`] : []),
  ];
  return {
    subject: clean(subject).slice(0, 250),
    text: lines.join('\n'),
    filename: attachmentName([`Payment Notice ${ref}`, development, certificate]),
  };
}

module.exports = { composeNoticeEmail, attachmentName, ukDate };
