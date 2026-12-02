import { formatMoneyLabel } from '../payments/paymentCertificateProgress';

// PO-001 Slice 5: per-cost-code explanation of the single cumulative certificate.
// Locked certificates show the schedule frozen at lock; draft and submitted certificates
// show the server's live preview. Retention, VAT and net stay package-level.

const COMPONENT_LABELS = {
  orderedWork: 'Ordered works',
  variationAccount: 'Variation account',
  commercialEvents: 'Commercial Events',
  variationOrders: 'Variation Orders',
  paymentDiscovered: 'Payment-discovered',
  recoveries: 'Recoveries',
};

const pounds = (pence) => (pence == null ? null : Number(pence) / 100);
const toPence = (value) => Math.round(Number(value) * 100);

function basisLabel(components) {
  return Object.entries(components || {})
    .filter(([, pence]) => Number(pence) !== 0)
    .map(([key, pence]) => `${COMPONENT_LABELS[key] || key} ${formatMoneyLabel(pounds(pence))}`)
    .join('; ');
}

function codeCount(schedule) {
  const keys = new Set();
  for (const line of schedule?.gross?.lines || []) keys.add(line.costCodeKey);
  for (const line of schedule?.recovery?.lines || []) keys.add(line.costCodeKey);
  for (const issue of [...(schedule?.gross?.issues || []), ...(schedule?.recovery?.issues || [])]) keys.add(`issue:${issue.source}:${issue.id}`);
  return keys.size;
}

/**
 * Pure presentation decision, exported for tests. Returns null when nothing should render
 * (no schedule, or a reconciled single-code certificate).
 */
export function presentCostCodeBreakdown(schedule, totals, { locked = false, verification = null } = {}) {
  if (!schedule || typeof schedule !== 'object' || !schedule.gross || !schedule.recovery) return null;
  // A Locked schedule is presented only after the server verified it against independent
  // frozen evidence (Codex P1-2); rejected or unverified evidence is never shown as reconciled.
  if (locked && verification?.ok !== true) {
    return { locked, unavailable: verification?.reason || 'its verification against frozen source evidence is unavailable' };
  }
  const issues = [...(schedule.gross.issues || []), ...(schedule.recovery.issues || [])];
  const grossMatches = totals?.grossWorksThisCertificate == null
    || toPence(totals.grossWorksThisCertificate) === Number(schedule.gross.currentTotalPence);
  const recoveryMatches = totals?.recoveryDeductionSigned == null
    || toPence(totals.recoveryDeductionSigned) === Number(schedule.recovery.currentTotalPence);
  const reconciled = schedule.gross.reconciled === true && schedule.recovery.reconciled === true
    && issues.length === 0 && grossMatches && recoveryMatches;
  if (reconciled && codeCount(schedule) < 2) return null;
  const historyComplete = schedule.history?.complete === true && (!locked || verification?.historyVerified === true);
  const rows = (lines) => (lines || [])
    // A row with only historical movement is shown only when that history is verified; its
    // identity is corroborated by the earlier certificates' frozen facts (Codex P1-2).
    .filter((line) => Number(line.currentPence) !== 0 || (historyComplete && Number(line.previousPence || 0) !== 0))
    .map((line) => ({
      key: line.costCodeKey,
      costCode: line.costCode || line.costCodeKey,
      basis: basisLabel(line.components),
      previous: historyComplete ? pounds(line.previousPence) : null,
      current: pounds(line.currentPence),
      cumulative: historyComplete ? pounds(line.cumulativePence) : null,
    }));
  const recoveryRows = rows(schedule.recovery.lines);
  return {
    locked,
    reconciled,
    historyComplete,
    issues: issues.map((issue) => `${issue.reference || issue.id || 'Source'}: ${issue.reason || issue.state} (${formatMoneyLabel(issue.amount)})`),
    mismatch: !grossMatches || !recoveryMatches,
    gross: {
      rows: rows(schedule.gross.lines),
      previous: historyComplete ? pounds(schedule.gross.previousTotalPence) : null,
      current: pounds(schedule.gross.currentTotalPence),
      cumulative: historyComplete ? pounds(schedule.gross.cumulativeTotalPence) : null,
    },
    recovery: recoveryRows.length ? {
      rows: recoveryRows,
      previous: historyComplete ? pounds(schedule.recovery.previousTotalPence) : null,
      current: pounds(schedule.recovery.currentTotalPence),
      cumulative: historyComplete ? pounds(schedule.recovery.cumulativeTotalPence) : null,
    } : null,
  };
}

const money = (value) => (value == null ? '—' : formatMoneyLabel(value));

function CodeTable({ caption, rows, totalLabel, total }) {
  return (
    <table className="po-cert-costcodes__table">
      <caption>{caption}</caption>
      <thead><tr><th scope="col">Cost code</th><th scope="col">Basis this certificate</th><th scope="col">Previous</th><th scope="col">This certificate</th><th scope="col">To date</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}><th scope="row">{row.costCode}</th><td>{row.basis}</td><td>{money(row.previous)}</td><td>{money(row.current)}</td><td>{money(row.cumulative)}</td></tr>
        ))}
      </tbody>
      <tfoot><tr><th scope="row" colSpan={2}>{totalLabel}</th><td>{money(total.previous)}</td><td>{money(total.current)}</td><td>{money(total.cumulative)}</td></tr></tfoot>
    </table>
  );
}

export default function CertificateCostCodeBreakdown({ schedule, totals, locked = false, verification = null }) {
  const view = presentCostCodeBreakdown(schedule, totals, { locked, verification });
  if (!view) return null;
  if (view.unavailable) {
    return (
      <section className="po-cert-costcodes" aria-label="Cost code breakdown">
        <h3>Frozen cost code breakdown</h3>
        <p role="alert" className="po-list-feedback po-list-feedback--warning">Cost-code breakdown unavailable: {view.unavailable}. No allocation has been inferred.</p>
      </section>
    );
  }
  return (
    <section className="po-cert-costcodes" aria-label="Cost code breakdown">
      <h3>{locked ? 'Frozen cost code breakdown' : 'Cost code breakdown'}</h3>
      <p>Explains this single certificate by cost code. Retention, VAT and net payment are package-level and are not allocated by cost code.</p>
      {view.issues.length ? (
        <div role="alert" className="po-list-feedback po-list-feedback--warning">
          <p>Cost-code attribution is incomplete; no allocation has been inferred.{locked ? '' : ' Submission and approval are blocked until each source records its cost code.'}</p>
          <ul>{view.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
        </div>
      ) : null}
      {view.mismatch ? <p role="alert" className="po-list-feedback po-list-feedback--warning">The cost-code schedule does not reconcile to the certificate totals; it is not relied upon.</p> : null}
      {!view.historyComplete ? <p>Previous and to-date positions by cost code are unavailable because earlier certificates carry no verified cost-code schedule. Current amounts are complete.</p> : null}
      <CodeTable caption="Gross certification" rows={view.gross.rows} totalLabel="Total gross" total={view.gross} />
      {view.recovery ? (
        <CodeTable caption="Recovery / contra deductions (outside gross)" rows={view.recovery.rows} totalLabel="Total recoveries" total={view.recovery} />
      ) : null}
    </section>
  );
}
