import { describe, expect, it } from 'vitest';
import {
  buildItemCellModel,
  calculateQuantityValues,
  cellVisualState,
  groupItemRows,
  itemCellsForMatrix,
  itemProgressPatch,
  validateQuantityToDate,
} from './measuredValuationClient';
import { indexMatrixForCertificates } from './paymentCertificateCellIdentity';
import { applyPositionalProgressPatch, buildValuationGridFromSnapshot } from './paymentCertificateProgressAdapter';
import { getCellVisualState } from './paymentCertificateProgress';

// PO-001 Slice 4 fencing fixture (single code 5545): plots P1–P2 × (posts £500, gates
// £504.59) plus pond fencing 200 m × £40, acoustic fencing by %, temporary by stages.
const fencing = {
  layout: 'plot-stage',
  valuationModel: 2,
  stages: ['Posts', 'Gates'],
  stageIds: ['st-posts', 'st-gates'],
  stageCostCodes: [],
  plots: [
    { id: 'p1', label: 'P1', values: [500, 504.59] },
    { id: 'p2', label: 'P2', values: [500, 504.59] },
  ],
  items: [
    { id: 'pond', label: 'Pond fencing', basis: 'quantity', unit: 'm', quantity: 200, rate: 40, value: 8000 },
    { id: 'acoustic', label: 'Acoustic fencing', basis: 'percent', value: 6000 },
    { id: 'temporary', label: 'Temporary fencing', basis: 'stages', stages: [
      { id: 'tf-erect', label: 'Erect', value: 1000 },
      { id: 'tf-dismantle', label: 'Dismantle', value: 500 },
    ] },
  ],
};

const pondId = `${encodeURIComponent('item:pond')}::whole`;
const acousticId = `${encodeURIComponent('item:acoustic')}::whole`;

// Production-shaped Locked certificate (Codex P1-2): frozen cells, frozen totals agreeing
// with the locked record gross, and the rounding version, as the server freezes at lock.
function lockModels(number, models, roundingVersion = 'cumulative_entitlement_v1') {
  const gross = Math.round(models.reduce((sum, model) => sum + Math.round(model.thisCertificateValue * 100), 0)) / 100;
  return {
    certificateNumber: number, status: 'locked', grossValue: gross, matrixGross: gross, progress: {},
    valuationSnapshot: { ...(roundingVersion ? { roundingVersion } : {}), totals: { matrixGrossThisCertificate: gross, grossWorksThisCertificate: gross },
      cells: models.map((model) => ({ ...model, plotId: model.plotKey })) },
  };
}

describe('PO-001 Slice 4 client mixed valuation', () => {
  it('indexes plot stages by stable stage id and appends item cells', () => {
    const indexed = indexMatrixForCertificates(fencing);
    expect(indexed.ok).toBe(true);
    expect(indexed.cells.filter((cell) => cell.rowKind !== 'item').map((cell) => cell.stageKey)).toEqual(['st-posts', 'st-gates', 'st-posts', 'st-gates']);
    const items = indexed.cells.filter((cell) => cell.rowKind === 'item');
    expect(items.map((cell) => [cell.plotKey, cell.stageKey, cell.basis, cell.contractValue])).toEqual([
      ['item:pond', 'whole', 'quantity', 8000],
      ['item:acoustic', 'whole', 'percent', 6000],
      ['item:temporary', 'tf-erect', 'item_stage', 1000],
      ['item:temporary', 'tf-dismantle', 'item_stage', 500],
    ]);
    expect(groupItemRows(items).map((row) => [row.itemId, row.basis, row.cells.length])).toEqual([
      ['pond', 'quantity', 1], ['acoustic', 'percent', 1], ['temporary', 'stages', 2],
    ]);
  });

  it('accepts an items-only mixed matrix and leaves legacy matrices keyed by stage label', () => {
    expect(indexMatrixForCertificates({ ...fencing, plots: [], stages: [], stageIds: [] }).ok).toBe(true);
    const legacy = indexMatrixForCertificates({ layout: 'plot-stage', stages: ['Posts'], plots: [{ id: 'p1', label: 'P1', values: [500] }] });
    expect(legacy.cells.map((cell) => cell.cellId)).toEqual(['p1::Posts']);
    expect(itemCellsForMatrix({ ...fencing, valuationModel: 1 })).toEqual([]);
  });

  it('patches quantity and % item progress by stable id and keeps existing entries', () => {
    const first = applyPositionalProgressPatch({}, { ...itemProgressPatch({ cellId: pondId, plotKey: 'item:pond', stageKey: 'whole' }, { quantity: 120 }), '0::1': { thisCertificatePct: 100 } }, fencing);
    expect(first.ok).toBe(true);
    expect(first.progress[pondId]).toEqual({ plotId: 'item:pond', stageKey: 'whole', thisCertificateQuantity: 120 });
    expect(first.progress['p1::st-gates']).toEqual({ plotId: 'p1', stageKey: 'st-gates', thisCertificatePct: 100 });

    const second = applyPositionalProgressPatch(first.progress, itemProgressPatch({ cellId: acousticId, plotKey: 'item:acoustic', stageKey: 'whole' }, { pct: 25 }), fencing);
    expect(second.progress[pondId].thisCertificateQuantity).toBe(120);
    expect(second.progress[acousticId].thisCertificatePct).toBe(25);

    const correction = applyPositionalProgressPatch(second.progress, itemProgressPatch({ cellId: pondId, plotKey: 'item:pond', stageKey: 'whole' }, { quantity: -10, correctionReason: 'Remeasured: 110 m installed' }), fencing);
    expect(correction.progress[pondId]).toEqual({ plotId: 'item:pond', stageKey: 'whole', thisCertificateQuantity: -10, correctionReason: 'Remeasured: 110 m installed' });

    const cleared = applyPositionalProgressPatch(correction.progress, { [pondId]: { thisCertificateQuantity: 0 } }, fencing);
    expect(cleared.progress[pondId]).toBeUndefined();
    expect(applyPositionalProgressPatch({}, { 'item%3Aghost::whole': { thisCertificatePct: 5 } }, fencing).ok).toBe(false);
  });

  it('values the mandatory fencing quantities 120 → 110 → 150 m at £40', () => {
    const cell = itemCellsForMatrix(fencing)[0];
    const prior = (number, quantity, extra = {}) => ({ certificateNumber: number, progress: { [pondId]: { plotId: 'item:pond', stageKey: 'whole', thisCertificateQuantity: quantity, ...extra } } });
    const c1 = buildItemCellModel({ certificate: prior(1, 120), priorCertificates: [], cell });
    expect([c1.thisCertificateValue, c1.certifiedToDateValue]).toEqual([4800, 4800]);
    const locked1 = lockModels(1, [c1]);
    const c2 = buildItemCellModel({ certificate: { ...prior(2, -10, { correctionReason: 'Remeasured' }), status: 'draft' }, priorCertificates: [locked1], cell });
    // 110 m × £40 = £4,400.00 less £4,800.00 actually certified = −£400.00.
    expect([c2.previousQuantity, c2.thisCertificateQuantity, c2.thisCertificateValue, c2.certifiedToDateValue, c2.correctionReason, c2.valid]).toEqual([120, -10, -400, 4400, 'Remeasured', true]);
    const c3 = buildItemCellModel({ certificate: prior(3, 40), priorCertificates: [locked1, lockModels(2, [c2])], cell });
    // 150 m × £40 = £6,000.00 less £4,400.00 actually certified = £1,600.00.
    expect([c3.previousQuantity, c3.thisCertificateValue, c3.certifiedToDateValue, c3.valid]).toEqual([110, 1600, 6000, true]);
    // A history recording progress without frozen certified values cannot be relied upon.
    const progressOnly = buildItemCellModel({ certificate: prior(2, 10), priorCertificates: [prior(1, 120)], cell });
    expect([progressOnly.valid, progressOnly.priorEvidenceIssue.status]).toEqual([false, 'unavailable']);
    const c150 = buildItemCellModel({ certificate: prior(1, 150), priorCertificates: [], cell });
    const over = buildItemCellModel({ certificate: prior(4, 51), priorCertificates: [lockModels(1, [c150])], cell });
    expect(over.valid).toBe(false);
    expect(over.errors[0]).toMatch(/Variation Account/);
  });

  it('reads frozen snapshot quantities before live progress for previous position', () => {
    const cell = itemCellsForMatrix(fencing)[0];
    const locked = { certificateNumber: 1, progress: {}, valuationSnapshot: { cells: [{ plotId: 'item:pond', stageKey: 'whole', thisCertificateQuantity: 120 }] } };
    expect(buildItemCellModel({ certificate: { progress: {} }, priorCertificates: [locked], cell }).previousQuantity).toBe(120);
  });

  it('bounds cumulative quantity at zero and the contract quantity', () => {
    expect(validateQuantityToDate(120, -0.5, 200, 'm').valid).toBe(false);
    expect(validateQuantityToDate(120, 200.5, 200, 'm').errors[0]).toMatch(/contract quantity of 200 m/);
    expect(validateQuantityToDate(120, 0, 200, 'm')).toMatchObject({ valid: true, movement: -120, isCorrection: true });
    expect(calculateQuantityValues({ previousQuantity: 0, thisCertificateQuantity: 1, rate: 0.125, contractValue: 0.25 }).thisCertificateValue).toBe(0.13);
  });

  it('distinguishes previous, current, correction, complete and uncertified (usability A/D)', () => {
    expect(cellVisualState({ thisCertificatePct: 0, previousCumulativePct: 0 })).toBe('idle');
    expect(cellVisualState({ thisCertificatePct: 0, previousCumulativePct: 40 })).toBe('previous');
    expect(cellVisualState({ thisCertificatePct: 0, previousCumulativePct: 100 })).toBe('complete');
    expect(cellVisualState({ thisCertificatePct: 20, previousCumulativePct: 40 })).toBe('current');
    expect(cellVisualState({ thisCertificatePct: 60, previousCumulativePct: 40 })).toBe('current');
    expect(cellVisualState({ thisCertificatePct: -50, previousCumulativePct: 100 })).toBe('correction');
    expect(cellVisualState({ thisCertificatePct: 0, previousCumulativePct: 150, complete: false })).toBe('previous');
    // Cumulative 60% is never "complete", whatever the movement.
    expect(getCellVisualState({ cumulativePct: 60, thisCertificatePct: 0 })).toBe('previous');
    expect(getCellVisualState({ cumulativePct: 60, thisCertificatePct: 0, hasError: true })).toBe('error');
  });

  it('separates frozen item cells from plot rows in the snapshot grid', () => {
    const grid = buildValuationGridFromSnapshot({ valuationSnapshot: { cells: [
      { plotId: 'p1', plotLabel: 'P1', stageKey: 'st-gates', stageLabel: 'Gates', contractValue: 504.59, previousCumulativePct: 100, thisCertificatePct: -50, cumulativePct: 50, thisCertificateValue: -252.29, correctionReason: 'Gate removed' },
      { plotId: 'item:pond', plotLabel: 'Pond fencing', rowKind: 'item', basis: 'quantity', itemId: 'pond', stageKey: 'whole', stageLabel: 'Measured (m)', unit: 'm', contractValue: 8000, contractQuantity: 200, previousQuantity: 120, thisCertificateQuantity: -10, cumulativeQuantity: 110, thisCertificateValue: -400, certifiedToDateValue: 4400 },
    ] } });
    expect(grid.rows.map((row) => row.plotLabel)).toEqual(['P1']);
    expect(grid.stages).toEqual(['Gates']);
    expect(grid.rows[0].cells[0].visualState).toBe('correction');
    expect(grid.items).toHaveLength(1);
    expect(grid.items[0].cells[0]).toMatchObject({ basis: 'quantity', thisCertificateQuantity: -10, visualState: 'correction', editable: false });
    expect(grid.cells.reduce((sum, cell) => sum + cell.thisCertificateValue, 0)).toBeCloseTo(-652.29, 2);
  });
});

describe('PO-001 Slice 4 Excel re-import of a mixed matrix', () => {
  it('keeps stage ids and codes by label, gives new stages new ids, and keeps items', async () => {
    const { carryMixedExtension, itemContractValue } = await import('./measuredValuationClient');
    const existing = { ...fencing, stageCostCodes: ['5545', ''] };
    const carried = carryMixedExtension(existing, ['Gates', 'Posts', 'Paint']);
    expect(carried.stageIds.slice(0, 2)).toEqual(['st-gates', 'st-posts']);
    expect(carried.stageIds[2]).toMatch(/^st-/);
    expect(carried.stageIds[2]).not.toBe('st-posts');
    expect(carried.stageCostCodes).toEqual(['', '5545', '']);
    expect(carried.items).toBe(existing.items);
    expect(carryMixedExtension({ ...fencing, valuationModel: undefined }, ['Posts'])).toEqual({});
    expect(fencing.items.map(itemContractValue)).toEqual([8000, 6000, 1500]);
  });
});

// PO-001 Slice 4 rounding (cumulative_entitlement_v1): the client mirrors the server so the
// draft totals shown to the QS equal the values the server freezes at lock.
describe('cumulative-entitlement rounding (client mirror)', () => {
  const matrix = {
    layout: 'plot-stage', valuationModel: 2, stages: [], stageIds: [], plots: [],
    items: [
      { id: 'gates', label: 'Gates', basis: 'percent', value: 504.59 },
      { id: 'pond', label: 'Pond', basis: 'quantity', unit: 'm', quantity: 20, rate: 0.25 },
    ],
  };
  const [gates, pond] = itemCellsForMatrix(matrix);
  const entry = (cell, field, value) => ({ [cell.cellId]: { plotId: cell.plotKey, stageKey: cell.stageKey, [field]: value, ...(value < 0 ? { correctionReason: 'Correction' } : {}) } });

  function run(cell, field, moves, history = []) {
    const prior = [...history];
    const values = [];
    for (const move of moves) {
      const model = buildItemCellModel({ certificate: { certificateNumber: prior.length + 1, status: 'draft', progress: entry(cell, field, move) }, priorCertificates: prior, cell });
      expect(model.errors).toEqual([]);
      values.push(model.thisCertificateValue);
      prior.push(lockModels(prior.length + 1, [model]));
    }
    return values;
  }

  it('£504.59 correct and recertify cycles total exactly £504.59', () => {
    expect(run(gates, 'thisCertificatePct', [100, -50, 50, -50, 50])).toEqual([504.59, -252.29, 252.29, -252.29, 252.29]);
  });

  it('reads cell_movement_v1 history as frozen and recovers the drift on the next movement', () => {
    // Pre-077 history (no rounding version): each movement rounded on its own.
    const v1 = [504.59, -252.29, 252.3].map((value, index) => lockModels(index + 1, [{
      plotKey: gates.plotKey, stageKey: gates.stageKey, contractValue: 504.59, thisCertificatePct: [100, -50, 50][index], thisCertificateValue: value,
      ...(value < 0 ? { correctionReason: 'Correction' } : {}),
    }], null));
    expect(run(gates, 'thisCertificatePct', [-50, 50], v1)).toEqual([-252.3, 252.29]);
  });

  it('measured quantity 10.5 m → 10 m → 10.5 m at £0.25 has no drift', () => {
    expect(run(pond, 'thisCertificateQuantity', [10.5, -0.5, 0.5])).toEqual([2.63, -0.13, 0.13]);
  });
});

// S0019 hosted UAT (7 Dec 2026): workbook stage codes and remaining order scope.
import { importMixedExtension, itemContractValue as itemContractValueOf, itemFromOrderScope, remainingOrderScope } from './measuredValuationClient';

describe('S0019 import attribution and remaining order scope', () => {
  const stages = ['Plot Build G Works', 'Drives'];
  const payload = { stages, stageCostCodes: ['5110', '5515'] };
  const codes = [
    { costCodeKey: '2420', costCodeSnapshot: '2420 — Sewers Adoption (s104)', description: 'Sewers', orderValue: 125000 },
    { costCodeKey: '3342', costCodeSnapshot: '3342 — Services', description: 'Services', orderValue: 50000 },
    { costCodeKey: '4210', costCodeSnapshot: '4210 — Roads to Basecourse', description: 'Roads', orderValue: 150000 },
    { costCodeKey: '5110', costCodeSnapshot: '5110 — Plot Build Groundworks', description: 'Foundations', orderValue: 358000 },
    { costCodeKey: '5515', costCodeSnapshot: '5515 — Drives', description: 'Drives', orderValue: 175000 },
  ];
  const plots = [{ id: 'plot-0-1', label: '1', values: [4773.33, 2333.33] }];

  it('a first contractual import starts the mixed extension with the workbook stage codes', () => {
    const extension = importMixedExtension(null, payload, { contractual: true });
    expect(extension.valuationModel).toBe(2);
    expect(extension.stageIds).toHaveLength(2);
    expect(extension.stageCostCodes).toEqual(['5110', '5515']);
    expect(extension.items).toEqual([]);
  });

  it('legacy packages, workbooks without codes and existing legacy matrices are unchanged', () => {
    expect(importMixedExtension(null, payload, { contractual: false })).toEqual({});
    expect(importMixedExtension(null, { stages }, { contractual: true })).toEqual({});
    expect(importMixedExtension({ layout: 'plot-stage', stages, plots }, payload, { contractual: true })).toEqual({});
  });

  it('a re-import keeps deliberate stage codes and items, filling only blank stages', () => {
    const existing = { valuationModel: 2, stages, stageIds: ['st-a', 'st-b'], stageCostCodes: ['', '5110'], items: [{ id: 'sewers' }] };
    const extension = importMixedExtension(existing, payload, { contractual: true });
    expect(extension.stageIds).toEqual(['st-a', 'st-b']);
    expect(extension.stageCostCodes).toEqual(['5110', '5110']);
    expect(extension.items).toEqual([{ id: 'sewers' }]);
  });

  it('identifies the order lines no plot stage or item values: 2420, 3342 and 4210 (£325,000)', () => {
    const remaining = remainingOrderScope({ codes, plots, stageCostCodes: ['5110', '5515'], items: [] });
    expect(remaining.map((entry) => [entry.costCodeKey, entry.description, entry.orderValue])).toEqual([
      ['2420', 'Sewers', 125000], ['3342', 'Services', 50000], ['4210', 'Roads', 150000],
    ]);
  });

  it('adopted scope is never offered again, so repeating the action cannot allocate a code twice', () => {
    const first = remainingOrderScope({ codes, plots, stageCostCodes: ['5110', '5515'], items: [] });
    const items = first.map((entry) => itemFromOrderScope(entry));
    expect(items.map((item) => [item.label, item.basis, item.costCode, item.value])).toEqual([
      ['Sewers', 'percent', '2420', 125000], ['Services', 'percent', '3342', 50000], ['Roads', 'percent', '4210', 150000],
    ]);
    expect(remainingOrderScope({ codes, plots, stageCostCodes: ['5110', '5515'], items })).toEqual([]);
    // A stage with no code covers nothing, so its order line stays visible (reconciliation still blocks it).
    expect(remainingOrderScope({ codes, plots, stageCostCodes: ['5110', ''], items }).map((entry) => entry.costCodeKey)).toEqual(['5515']);
  });

  it('measured and staged adoption reconcile to the approved value', () => {
    const scope = { costCodeKey: '4210', costCodeSnapshot: '4210', description: 'Roads', orderValue: 150000 };
    const quantity = itemFromOrderScope(scope, 'quantity');
    expect([quantity.basis, quantity.quantity, quantity.unit, quantity.rate, itemContractValueOf(quantity)]).toEqual(['quantity', 1, 'item', 150000, 150000]);
    const staged = itemFromOrderScope(scope, 'stages');
    expect([staged.basis, staged.costCode, staged.stages.length, itemContractValueOf(staged)]).toEqual(['stages', '4210', 1, 150000]);
  });

  it('a single-code order is covered by any plot value or item', () => {
    const single = [codes[3]];
    expect(remainingOrderScope({ codes: single, plots, stageCostCodes: [], items: [] })).toEqual([]);
    expect(remainingOrderScope({ codes: single, plots: [], stageCostCodes: [], items: [] }).map((entry) => entry.costCodeKey)).toEqual(['5110']);
  });
});
