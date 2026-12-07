import { describe, expect, it } from 'vitest';
import { buildItemCellModel, itemCellsForMatrix, itemProgressPatch } from './measuredValuationClient';
import { calculateAssessmentCellValues, parsePoundsToPence, validateAssessmentPence } from './paymentCertificateCalculations';
import { applyPositionalProgressPatch } from './paymentCertificateProgressAdapter';

// Valhalla UAT S0019 (7 Dec 2026): Roads, £150,000, valued by percentage complete.
const matrix = {
  layout: 'plot-stage', valuationModel: 2, stages: ['Slab'], stageIds: ['st-slab'], stageCostCodes: ['5110'],
  plots: [{ id: 'P1', label: '1', values: [1000] }],
  items: [{ id: 'roads', label: 'Roads', basis: 'percent', costCode: '4210', value: 150000 }],
};
const roadsId = `${encodeURIComponent('item:roads')}::whole`;
const roads = () => itemCellsForMatrix(matrix).find((cell) => cell.plotKey === 'item:roads');
const draft = (number, entry) => ({ certificateNumber: number, status: 'draft', progress: { [roadsId]: { plotId: 'item:roads', stageKey: 'whole', ...entry } } });
// Production-shaped Locked certificate: frozen cells and totals agreeing with the locked gross.
function lock(number, model) {
  const gross = model.thisCertificateValue;
  return {
    certificateNumber: number, status: 'locked', grossValue: gross, matrixGross: gross, progress: {},
    valuationSnapshot: { roundingVersion: 'cumulative_entitlement_v1', totals: { matrixGrossThisCertificate: gross, grossWorksThisCertificate: gross },
      cells: [{ ...model, plotId: model.plotKey }] },
  };
}

describe('S0019 exact monetary assessment (client mirror of the server)', () => {
  it('reads typed pounds as exact integer pence, never through a float percentage', () => {
    expect(parsePoundsToPence('12,500')).toBe(1250000);
    expect(parsePoundsToPence('£12500.5')).toBe(1250050);
    expect(parsePoundsToPence('0.07')).toBe(7);
    expect(parsePoundsToPence('12.345')).toBeNull();
    expect(parsePoundsToPence('abc')).toBeNull();
    expect(validateAssessmentPence(15000001, 150000)[0]).toMatch(/Cannot exceed the approved value of £150,000\.00/);
    expect(validateAssessmentPence(1250000, 150000)).toEqual([]);
  });

  it('£12,500 → £20,000 → £18,000 (governed) → 50%: exact values and movements; % is indicative', () => {
    const c1 = buildItemCellModel({ certificate: draft(1, { cumulativeAssessmentPence: 1250000 }), priorCertificates: [], cell: roads() });
    expect([c1.calculationBasis, c1.thisCertificateValue, c1.certifiedToDateValue, c1.cumulativePct, c1.valid]).toEqual(['cumulative_assessment_v1', 12500, 12500, 8.33, true]);
    const l1 = lock(1, c1);

    const c2 = buildItemCellModel({ certificate: draft(2, { cumulativeAssessmentPence: 2000000 }), priorCertificates: [l1], cell: roads() });
    expect([c2.previousValue, c2.thisCertificateValue, c2.certifiedToDateValue]).toEqual([12500, 7500, 20000]);
    const l2 = lock(2, c2);

    const c3 = buildItemCellModel({ certificate: draft(3, { cumulativeAssessmentPence: 1800000, correctionReason: 'Remeasured' }), priorCertificates: [l1, l2], cell: roads() });
    expect([c3.thisCertificateValue, c3.certifiedToDateValue, c3.correctionReason]).toEqual([-2000, 18000, 'Remeasured']);
    const l3 = lock(3, c3);

    // A percentage entry on an assessed identity: 12% → 50% sets £75,000 cumulative.
    const c4 = buildItemCellModel({ certificate: draft(4, { thisCertificatePct: 38 }), priorCertificates: [l1, l2, l3], cell: roads() });
    expect([c4.calculationBasis, c4.thisCertificateValue, c4.certifiedToDateValue, c4.cumulativePct]).toEqual(['cumulative_assessment_v1', 57000, 75000, 50]);

    // No entry: the assessed position carries forward exactly, certifying nothing.
    const idle = buildItemCellModel({ certificate: { certificateNumber: 4, status: 'draft', progress: {} }, priorCertificates: [l1, l2, l3], cell: roads() });
    expect([idle.thisCertificateValue, idle.certifiedToDateValue]).toEqual([0, 18000]);
  });

  it('a percentage-only history (8.33% → £12,495) stays valid; a later £12,500 certifies £5', () => {
    const legacy = buildItemCellModel({ certificate: draft(1, { thisCertificatePct: 8.33 }), priorCertificates: [], cell: roads() });
    expect([legacy.calculationBasis, legacy.thisCertificateValue]).toEqual([undefined, 12495]);
    const c2 = buildItemCellModel({ certificate: draft(2, { cumulativeAssessmentPence: 1250000 }), priorCertificates: [lock(1, legacy)], cell: roads() });
    expect([c2.previousValue, c2.thisCertificateValue, c2.certifiedToDateValue, c2.valid]).toEqual([12495, 5, 12500, true]);
  });

  it('a tampered frozen assessment is not trusted; over-assessment is refused', () => {
    const c1 = buildItemCellModel({ certificate: draft(1, { cumulativeAssessmentPence: 1250000 }), priorCertificates: [], cell: roads() });
    const tampered = lock(1, { ...c1, cumulativeAssessmentPence: 1300000 });
    const next = buildItemCellModel({ certificate: draft(2, { cumulativeAssessmentPence: 2000000 }), priorCertificates: [tampered], cell: roads() });
    expect([next.valid, next.priorEvidenceIssue.status]).toEqual([false, 'contradictory']);
    const over = buildItemCellModel({ certificate: draft(1, { cumulativeAssessmentPence: 15000001 }), priorCertificates: [], cell: roads() });
    expect(over.valid).toBe(false);
  });

  it('the progress patch carries exact pence only, and the values match the server formula', () => {
    expect(itemProgressPatch({ cellId: roadsId, plotKey: 'item:roads', stageKey: 'whole' }, { assessmentPence: 1250000 }))
      .toEqual({ [roadsId]: { plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 1250000 } });
    expect(calculateAssessmentCellValues({ cumulativeAssessmentPence: 1250000, previousValuePence: 0, contractValue: 150000 }).thisCertificateValue).toBe(12500);
  });

  it('the saved progress keeps the exact assessment when it and other cells are patched (browser save path)', () => {
    const roadsCell = { cellId: roadsId, plotKey: 'item:roads', stageKey: 'whole' };
    const first = applyPositionalProgressPatch({}, itemProgressPatch(roadsCell, { assessmentPence: 1250000 }), matrix);
    expect(first.progress[roadsId]).toEqual({ plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 1250000 });
    const plotId = Object.keys(applyPositionalProgressPatch({}, { '0::0': { thisCertificatePct: 100 } }, matrix).progress)[0];
    const second = applyPositionalProgressPatch(first.progress, { '0::0': { thisCertificatePct: 100 } }, matrix);
    expect(second.progress[roadsId]).toEqual({ plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 1250000 });
    expect(second.progress[plotId].thisCertificatePct).toBe(100);
    const reduced = applyPositionalProgressPatch(second.progress, itemProgressPatch(roadsCell, { assessmentPence: 0, correctionReason: 'Removed' }), matrix);
    expect(reduced.progress[roadsId]).toEqual({ plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 0, correctionReason: 'Removed' });
    const toPct = applyPositionalProgressPatch(first.progress, itemProgressPatch(roadsCell, { pct: 50 }), matrix);
    expect(toPct.progress[roadsId]).toEqual({ plotId: 'item:roads', stageKey: 'whole', thisCertificatePct: 50 });
  });
});
