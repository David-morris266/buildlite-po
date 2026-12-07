/**
 * @vitest-environment jsdom
 */
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MeasuredItemsValuation from './MeasuredItemsValuation';

// Valhalla UAT S0019 (7 Dec 2026): Roads, £150,000, valued by percentage complete.
const roadsId = `${encodeURIComponent('item:roads')}::whole`;
const cell = (extra = {}) => ({
  cellId: roadsId, cellKey: roadsId, plotKey: 'item:roads', stageKey: 'whole', plotLabel: 'Roads', stageLabel: '% complete',
  basis: 'percent', contractValue: 150000, previousCumulativePct: 0, thisCertificatePct: 0, cumulativePct: 0,
  previousValue: 0, thisCertificateValue: 0, certifiedToDateValue: 0, remainingValue: 150000,
  editable: true, errors: [], valid: true, visualState: 'idle', correctionReason: '', ...extra,
});
const items = (extra) => [{ itemId: 'roads', label: 'Roads', basis: 'percent', cells: [cell(extra)] }];

describe('Non-plot works: % or exact £ for a percentage item', () => {
  let container;
  let root;
  let onProgressChange;
  beforeEach(() => {
    onProgressChange = vi.fn(async () => ({ ok: true }));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const input = (label) => container.querySelector(`[aria-label="${label}"]`);
  const type = async (node, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => { setter.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })); });
  };
  const enter = async (node) => act(async () => { node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  const blur = async (node) => act(async () => { node.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
  const render = async (extra) => act(async () => { root.render(<MeasuredItemsValuation items={items(extra)} editable onProgressChange={onProgressChange} />); });

  it('£12,500 saves exact pence; the % field previews 8.33% and is not saved', async () => {
    await render();
    const money = input('Assessment to date (£) for Roads');
    await type(money, '12,500');
    expect(input('Progress to date for Roads').value).toBe('8.33');
    await enter(money);
    expect(onProgressChange).toHaveBeenCalledTimes(1);
    expect(onProgressChange.mock.calls[0][0]).toEqual({ [roadsId]: { plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 1250000 } });
  });

  it('50% saves a percentage and previews £75,000.00', async () => {
    await render();
    const pct = input('Progress to date for Roads');
    await type(pct, '50');
    expect(input('Assessment to date (£) for Roads').value).toBe('75000.00');
    await enter(pct);
    expect(onProgressChange.mock.calls[0][0]).toEqual({ [roadsId]: { plotId: 'item:roads', stageKey: 'whole', thisCertificatePct: 50 } });
  });

  it('moving between fields without an edit never changes an assessed £12,500', async () => {
    await render({ calculationBasis: 'cumulative_assessment_v1', cumulativeAssessmentPence: 1250000, cumulativePct: 8.33, thisCertificatePct: 8.33, thisCertificateValue: 12500, certifiedToDateValue: 12500 });
    expect(input('Assessment to date (£) for Roads').value).toBe('12500.00');
    expect(input('Progress to date for Roads').value).toBe('8.33');
    await blur(input('Progress to date for Roads'));
    await blur(input('Assessment to date (£) for Roads'));
    await type(input('Progress to date for Roads'), '8.33');
    await enter(input('Progress to date for Roads'));
    await type(input('Assessment to date (£) for Roads'), '12500.00');
    await enter(input('Assessment to date (£) for Roads'));
    expect(onProgressChange).not.toHaveBeenCalled();
  });

  it('a £ reduction below the amount previously certified needs a reason, then saves exact pence with it', async () => {
    await render({ previousCumulativePct: 13.33, previousValue: 20000, cumulativePct: 13.33, certifiedToDateValue: 20000 });
    const money = input('Assessment to date (£) for Roads');
    await type(money, '18000');
    await enter(money);
    expect(onProgressChange).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Correction · credit −£2,000.00');
    const reason = container.querySelector('textarea');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    await act(async () => { setter.call(reason, 'Remeasured: kerbs not laid'); reason.dispatchEvent(new Event('input', { bubbles: true })); });
    const apply = [...container.querySelectorAll('button')].find((node) => node.textContent === 'Apply correction');
    await act(async () => { apply.click(); });
    expect(onProgressChange.mock.calls[0][0]).toEqual({ [roadsId]: { plotId: 'item:roads', stageKey: 'whole', cumulativeAssessmentPence: 1800000, correctionReason: 'Remeasured: kerbs not laid' } });
  });
});
