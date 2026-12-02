import { basisChangeNotice, evidenceMessage } from '../payments/priorValuationEvidence';

// PO-001 Slice 4 (Codex P1-1/P1-2): a revised valuation basis and uncorroborated locked
// history are explained to the QS, never absorbed into an unexplained movement.
export default function PriorEvidenceNotices({ cell }) {
  if (!cell?.valuationBasisChange && !cell?.priorEvidenceIssue) return null;
  return (
    <ul className="po-cert-grid__detail-notices" aria-label="Certification history notices">
      {cell.valuationBasisChange ? <li>{basisChangeNotice(cell.valuationBasisChange)}</li> : null}
      {cell.priorEvidenceIssue ? (
        <li className="po-cert-grid__detail-notice--blocking">{evidenceMessage(cell.priorEvidenceIssue)}</li>
      ) : null}
    </ul>
  );
}
