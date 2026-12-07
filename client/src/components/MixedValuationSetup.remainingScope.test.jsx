/**
 * @vitest-environment jsdom
 */
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// S0019 hosted UAT (7 Dec 2026): remaining approved order scope is adopted from the order lines.
const mocks = vi.hoisted(() => ({ persisted: [], reconciliation: null }));

vi.mock('../api/orderMatrices', () => ({
  getMatrixReconciliation: vi.fn(async () => mocks.reconciliation),
  acceptMatrixVariance: vi.fn(),
}));
vi.mock('../payments/orderMatrixServerMutations', () => ({
  resolvePackageUuidFromOrder: () => 'pkg-s0019',
  persistOrderMatrix: vi.fn(async (_order, body) => { mocks.persisted.push(body); return { ok: true }; }),
}));

import MixedValuationSetup from './MixedValuationSetup';

const code = (costCodeKey, description, orderValue, matrixValue) => ({
  costCodeId: `id-${costCodeKey}`, costCodeKey, costCodeSnapshot: costCodeKey, description, orderValue, matrixValue,
  variance: matrixValue - orderValue, status: matrixValue === orderValue ? 'reconciled' : 'variance', acceptance: null,
});

const matrix = {
  version: 1,
  layout: 'plot-stage',
  valuationModel: 2,
  stages: ['Plot Build G Works', 'Drives'],
  stageIds: ['st-a', 'st-b'],
  stageCostCodes: ['5110', '5515'],
  items: [],
  plots: Array.from({ length: 75 }, (_, i) => ({
    id: `plot-${i}-${i + 1}`, label: String(i + 1), values: i === 74 ? [4773.58, 2333.58] : [4773.33, 2333.33],
  })),
};

describe('MixedValuationSetup remaining order scope (S0019)', () => {
  let container;
  let root;

  beforeEach(() => {
    mocks.persisted = [];
    mocks.reconciliation = {
      matrixVersion: 1,
      orderLineFingerprint: 'f',
      codes: [code('2420', 'Sewers', 125000, 0), code('3342', 'Services', 50000, 0), code('4210', 'Roads', 150000, 0),
        code('5110', 'Foundations', 358000, 358000), code('5515', 'Drives', 175000, 175000)],
      unattributed: [],
      totals: { matrixValue: 533000, orderValue: 858000, variance: -325000 },
      ready: false,
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const text = () => container.textContent;
  const button = (pattern) => [...container.querySelectorAll('button')].find((node) => pattern.test(node.textContent));

  it('offers the three unvalued order lines and adopts them all by % complete without re-keying, once', async () => {
    await act(async () => { root.render(<MixedValuationSetup order={{ orderKey: 'S0019' }} matrix={matrix} />); });

    const basis = container.querySelector('[aria-label="Valuation basis"]').textContent;
    expect(basis).toContain('Plot matrix£533,000.00');
    expect(basis).toContain('Non-plot works£0.00');
    expect(basis).toContain('Approved order£858,000.00');
    expect(container.querySelector('[data-testid="po-mixed-stage-codes"]').textContent)
      .toBe('Plot stage cost codes: Plot Build G Works → 5110 · Drives → 5515');

    const remaining = container.querySelector('[aria-label="Approved order scope not yet valued"]');
    expect([...remaining.querySelectorAll('tbody tr')].map((row) => row.querySelector('th').textContent)).toEqual(['Sewers', 'Services', 'Roads']);
    expect(remaining.querySelectorAll('select')).toHaveLength(3);

    await act(async () => { button(/Add all 3 as % complete \(£325,000\.00\)/).click(); });
    expect(container.querySelector('[aria-label="Approved order scope not yet valued"]')).toBeNull();
    expect(text()).toContain('Non-plot works total £325,000.00');

    await act(async () => { button(/^Save$/).click(); });
    expect(mocks.persisted).toHaveLength(1);
    const saved = mocks.persisted[0];
    expect(saved.stageCostCodes).toEqual(['5110', '5515']);
    expect(saved.stageIds).toEqual(['st-a', 'st-b']);
    expect(saved.plots).toHaveLength(75);
    expect(saved.items.map((item) => [item.label, item.basis, item.costCode, item.value])).toEqual([
      ['Sewers', 'percent', '2420', 125000], ['Services', 'percent', '3342', 50000], ['Roads', 'percent', '4210', 150000],
    ]);
  });

  it('a single line can be adopted by another method; existing deliberate items are kept and never duplicated', async () => {
    const withItem = { ...matrix, items: [{ id: 'sewers-existing', label: 'Sewer runs', basis: 'quantity', costCode: '2420', unit: 'm', quantity: 500, rate: 250, value: 125000 }] };
    await act(async () => { root.render(<MixedValuationSetup order={{ orderKey: 'S0019' }} matrix={withItem} />); });

    const remaining = container.querySelector('[aria-label="Approved order scope not yet valued"]');
    expect([...remaining.querySelectorAll('tbody tr')].map((row) => row.querySelector('th').textContent)).toEqual(['Services', 'Roads']);

    const roadsMethod = container.querySelector('[aria-label="Valuation method for Roads"]');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(roadsMethod, 'stages');
      roadsMethod.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const roadsRow = [...remaining.querySelectorAll('tbody tr')].find((row) => row.textContent.includes('Roads'));
    await act(async () => { roadsRow.querySelector('button').click(); });

    const rows = [...container.querySelectorAll('[aria-label="Approved order scope not yet valued"] tbody tr')];
    expect(rows.map((row) => row.querySelector('th').textContent)).toEqual(['Services']);
    expect(button(/Add all/)).toBeUndefined();

    await act(async () => { button(/^Save$/).click(); });
    expect(mocks.persisted[0].items.map((item) => [item.id === 'sewers-existing' ? 'existing' : 'new', item.basis, item.costCode])).toEqual([
      ['existing', 'quantity', '2420'], ['new', 'stages', '4210'],
    ]);
    expect(mocks.persisted[0].items[1].stages.map((stage) => [stage.label, stage.value])).toEqual([['Roads', 150000]]);
  });
});
