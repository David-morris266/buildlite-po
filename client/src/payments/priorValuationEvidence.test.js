import { describe, expect, it } from 'vitest';
import { EVIDENCE, basisChangeNotice, priorCertifiedEvidence } from './priorValuationEvidence';
import { applyPriorEvidence } from './measuredValuationClient';
import { calculateCertificateCellValues, roundMoney } from './paymentCertificateCalculations';

// PO-001 Slice 4 (Codex P1-1 / P1-2): client parity with server priorCertifiedEvidence.
// Locked certificates are production-shaped: record gross, frozen totals, rounding version.
const V2 = 'cumulative_entitlement_v1';
function locked(number, cells, { roundingVersion = V2, gross = null } = {}) {
  const total = gross ?? roundMoney(cells.reduce((sum, cell) => sum + cell.thisCertificateValue, 0));
  return {
    certificateNumber: number, status: 'locked', grossValue: total, matrixGross: total, retention: 0, progress: {},
    valuationSnapshot: { ...(roundingVersion ? { roundingVersion } : {}), totals: { matrixGrossThisCertificate: total, grossWorksThisCertificate: total }, cells },
  };
}
const pctCell = (plotId, contractValue, thisCertificatePct, thisCertificateValue, extra = {}) =>
  ({ plotId, plotKey: plotId, stageKey: 'Gates', contractValue, thisCertificatePct, thisCertificateValue, ...extra });
const percentRaw = (previousCumulativePct, thisCertificatePct, contractValue) =>
  calculateCertificateCellValues({ previousCumulativePct, thisCertificatePct, contractValue });

describe('PO-001 Slice 4 changed valuation basis (P1-1, client)', () => {
  // £1,000.01 × 50% = £500.005 → £500.01 actually certified on certificate 1.
  const history = [locked(1, [pctCell('P1', 1000.01, 50, 500.01)])];

  it('Codex reproduction: revised to £1,200 at 100% moves £699.99 and discloses £99.99', () => {
    const result = applyPriorEvidence(percentRaw(50, 50, 1200), {
      priorCertificates: history, plotKey: 'P1', stageKey: 'Gates', contractValue: 1200, moved: true,
    });
    // £1,200.00 − £500.01 = £699.99; 50% × £1,200 − £500.01 = £99.99 basis adjustment.
    expect([result.values.certifiedToDateValue, result.previousCertifiedValue, result.values.thisCertificateValue]).toEqual([1200, 500.01, 699.99]);
    expect(result.valuationBasisChange).toEqual({
      basis: 'contract_value', previousBasisValue: 1000.01, previousBasisCertificateNumber: 1, currentBasisValue: 1200,
      actualPreviousCertifiedValue: 500.01, previousEntitlementAtCurrentBasis: 600, basisAdjustment: 99.99, includedThisCertificate: true,
    });
    expect(result.evidenceErrors).toEqual([]);
    expect(basisChangeNotice(result.valuationBasisChange)).toBe(
      'Valuation basis revised from £1000.01 to £1200.00 after £500.01 was certified. This movement includes £99.99 for previously certified progress.');
  });

  it('an unmoved revised identity is disclosed but moves nothing', () => {
    const result = applyPriorEvidence(percentRaw(50, 0, 1200), {
      priorCertificates: history, plotKey: 'P1', stageKey: 'Gates', contractValue: 1200, moved: false,
    });
    expect(result.values.thisCertificateValue).toBe(0);
    expect(result.valuationBasisChange.includedThisCertificate).toBe(false);
    expect(basisChangeNotice(result.valuationBasisChange)).toMatch(/£99\.99 for previously certified progress will be included when this work next moves/);
  });

  it('quantity × rate: 10 m certified at £40, rate revised to £45, +20 m moves £950.00', () => {
    const history2 = [locked(1, [{ plotId: 'item:pond', stageKey: 'whole', basis: 'quantity', rate: 40, thisCertificateQuantity: 10, thisCertificatePct: 5, thisCertificateValue: 400 }])];
    // 30 m × £45 = £1,350.00 less £400.00 actually certified = £950.00; 10 × 45 − 400 = £50.00 adjustment.
    const raw = { previousValue: 450, thisCertificateValue: 900, certifiedToDateValue: 1350 };
    const result = applyPriorEvidence(raw, { priorCertificates: history2, plotKey: 'item:pond', stageKey: 'whole', quantity: true, rate: 45, moved: true });
    expect(result.values.thisCertificateValue).toBe(950);
    expect([result.valuationBasisChange.basis, result.valuationBasisChange.basisAdjustment, result.valuationBasisChange.previousBasisValue]).toEqual(['rate', 50, 40]);
  });

  it('missing frozen evidence for recorded progress blocks movement instead of substituting', () => {
    const noCell = { ...locked(1, [pctCell('P2', 1000, 0, 0)]), progress: { 'P1::Gates': { plotId: 'P1', stageKey: 'Gates', thisCertificatePct: 50 } } };
    const result = applyPriorEvidence(percentRaw(50, 10, 1000), { priorCertificates: [noCell], plotKey: 'P1', stageKey: 'Gates', contractValue: 1000, moved: true });
    expect(result.priorEvidenceIssue.status).toBe(EVIDENCE.unavailable);
    expect(result.previousCertifiedValue).toBeNull();
    expect(result.evidenceErrors[0]).toMatch(/^BuildLite cannot establish the amount actually certified for this work/);
  });
});

describe('PO-001 Slice 4 prior evidence corroboration (P1-2, client)', () => {
  it('Codex reproduction: £900 cell under a £500 frozen gross is contradictory, no −£300', () => {
    const forged = locked(1, [pctCell('P1', 1000, 50, 900)], { gross: 500 });
    const result = applyPriorEvidence(percentRaw(50, 10, 1000), { priorCertificates: [forged], plotKey: 'P1', stageKey: 'Gates', contractValue: 1000, moved: true });
    expect(result.priorEvidenceIssue.status).toBe(EVIDENCE.contradictory);
    expect(result.evidenceErrors[0]).toMatch(/do not reconcile to its frozen ordered-work gross of £500\.00/);
    // Internally consistent £900 forgery: 50% of £1,000.00 is £500.00.
    const consistent = locked(1, [pctCell('P1', 1000, 50, 900)]);
    expect(priorCertifiedEvidence([consistent], 'P1', 'Gates', { contractValue: 1000 }).reason).toMatch(/£900\.00 .* \(£500\.00 expected\)/);
  });

  it('identical duplicates count once; conflicting or unnumbered duplicates are contradictory', () => {
    const one = () => locked(1, [pctCell('P1', 1000, 50, 500)]);
    expect(priorCertifiedEvidence([one(), one()], 'P1', 'Gates', { contractValue: 1000 }).previousCertifiedValue).toBe(500);
    const altered = one();
    altered.valuationSnapshot.cells[0].correctionReason = 'altered';
    expect(priorCertifiedEvidence([one(), altered], 'P1', 'Gates', { contractValue: 1000 }).reason).toBe('Locked certificate 1 has conflicting duplicate records');
    expect(priorCertifiedEvidence([{ ...one(), certificateNumber: null }], 'P1', 'Gates', { contractValue: 1000 }).status).toBe(EVIDENCE.contradictory);
  });

  it('idle cells on a contradictory certificate stay usable; valued cells are contained', () => {
    const tainted = locked(1, [pctCell('P1', 1000, 50, 900), pctCell('P2', 1000, 0, 0)], { gross: 500 });
    expect(priorCertifiedEvidence([tainted], 'P2', 'Gates', { contractValue: 1000 })).toMatchObject({ status: EVIDENCE.trusted, previousCertifiedValue: 0 });
    expect(priorCertifiedEvidence([tainted], 'P1', 'Gates', { contractValue: 1000 }).status).toBe(EVIDENCE.contradictory);
  });

  it('legitimate legacy (v1) rounding is trusted and recovered: 504.59, −252.29, +252.30 → −£252.30', () => {
    const v1 = [[100, 504.59], [-50, -252.29], [50, 252.30]].map(([move, amount], index) =>
      locked(index + 1, [pctCell('P1', 504.59, move, amount, move < 0 ? { correctionReason: 'Correction' } : {})], { roundingVersion: null }));
    const evidence = priorCertifiedEvidence(v1, 'P1', 'Gates', { contractValue: 504.59 });
    expect([evidence.status, evidence.previousCertifiedValue, evidence.basisChangedFrom]).toEqual([EVIDENCE.trusted, 504.6, null]);
    const result = applyPriorEvidence(percentRaw(100, -50, 504.59), { priorCertificates: v1, plotKey: 'P1', stageKey: 'Gates', contractValue: 504.59, moved: true });
    // Entitlement 50% × £504.59 = £252.30 less £504.60 actually certified = −£252.30.
    expect([result.values.thisCertificateValue, result.valuationBasisChange]).toEqual([-252.3, null]);
  });
});
