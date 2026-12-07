// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toCostCodeSelectShape } from '../admin/costCodeMasterStore';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Production-shaped (hosted UAT 7 Dec 2026): a client chart imported through onboarding keeps its
// wording in `description`; trade and element are empty, as on the Valhalla Homes chart.
const master = [
  { id: 'cc-4101', code: '4101', description: 'Enabling Works', active: true },
  { id: 'cc-4110', code: '4110', description: 'Demolition', active: true },
  { id: 'cc-5470', code: '5470', description: 'Plot Drainage', active: true },
  { id: 'cc-5571', code: '5571', description: 'External Works', trade: 'Groundworks', active: true },
];

vi.mock('../admin/costCodeMasterStore', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, listActiveCostCodesForSelect: vi.fn(async () => master.map(actual.toCostCodeSelectShape)) };
});
vi.mock('../admin/masterDataEvents', () => ({ subscribeMasterDataChanged: () => () => {} }));

const { default: CostCodeSelect } = await import('./CostCodeSelect');

let container;
let root;
const render = async (props) => {
  await act(async () => root.render(<CostCodeSelect showLabel={false} inputLabel="Cost code for line 1" {...props} />));
  await act(async () => { await Promise.resolve(); });
};
const input = () => container.querySelector('input');
const type = async (text) => {
  await act(async () => input().focus());
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input(), text);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const options = () => [...container.querySelectorAll('[role="option"]')];
const pick = async (option) => act(async () => option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('CostCodeSelect — production-shaped description-only chart', () => {
  it('shows the code with its description and finds it by descriptive words and by partial number', async () => {
    const onChange = vi.fn();
    await render({ onChange });
    await type('enabling');
    expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('4101 — Enabling Works')]);
    await type('41');
    expect(options().map((o) => o.querySelector('div').textContent)).toEqual(['4101 — Enabling Works', '4110 — Demolition']);
    await type('groundworks');
    expect(options().map((o) => o.querySelector('div').textContent)).toEqual(['5571 — Groundworks — External Works']);
    await pick(options()[0]);
    expect(onChange).toHaveBeenLastCalledWith('5571 — Groundworks — External Works', expect.objectContaining({ code: '5571' }));
    expect(input().value).toBe('5571 — Groundworks — External Works');
  });

  it('PO decision 7 Dec: every active company code is offered and selectable (4-series included); codes already on the order are listed first', async () => {
    const onChange = vi.fn();
    await render({ onChange, priorityCodes: ['5571 — Groundworks — External Works'] });
    await act(async () => input().focus());
    expect(options().map((o) => o.querySelector('div').textContent)).toEqual([
      '5571 — Groundworks — External Works', '4101 — Enabling Works', '4110 — Demolition', '5470 — Plot Drainage',
    ]);
    expect(container.querySelector('[aria-disabled]')).toBeNull();
    await type('4');
    await pick(options().find((o) => o.textContent.includes('4101')));
    expect(onChange).toHaveBeenLastCalledWith('4101 — Enabling Works', expect.objectContaining({ code: '4101' }));
  });

  it('typing over a chosen code keeps every typed character (the first keystroke is not lost)', async () => {
    let current = '5571 — Groundworks — External Works';
    const Host = () => {
      const [value, setValue] = React.useState(current);
      return <CostCodeSelect showLabel={false} value={value} onChange={(label) => { current = label; setValue(label); }} />;
    };
    await act(async () => root.render(<Host />));
    await act(async () => { await Promise.resolve(); });
    expect(input().value).toBe('5571 — Groundworks — External Works');
    await type('4');
    expect(input().value).toBe('4');
    expect(current).toBe('');
    await type('41');
    expect(input().value).toBe('41');
    expect(options().map((o) => o.querySelector('div').textContent)).toEqual(['4101 — Enabling Works', '4110 — Demolition']);
  });

});
