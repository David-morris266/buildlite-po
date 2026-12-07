/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ create: vi.fn(), list: vi.fn(), overlaps: vi.fn(), allowed: true }));
vi.mock('../auth/BuildLiteAuthProvider', () => ({ useBuildLitePermission: () => mocks.allowed }));
vi.mock('../api/variationOrders', () => ({ createDirectVariationOrder: mocks.create, listDirectVariationOrderOverlaps: mocks.overlaps }));
vi.mock('../api/variationAccounts', () => ({ listVariationAccount: mocks.list }));
vi.mock('./VariationOrderDrawer', () => ({ default: ({ open, variationOrder }) => open ? <div data-testid="drawer">{variationOrder.description}</div> : null }));
vi.mock('../admin/costCodeMasterStore', () => ({ listActiveCostCodesForSelect: async () => [{ id: 'code-1', code: '5105', description: 'Package work' }, { id: 'code-2', code: '5571', description: 'External works' }, { id: 'code-3', code: '3380', description: 'Road Cleaning' }] }));
import DirectVariationOrderPanel from './DirectVariationOrderPanel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setValue(element, value) {
  const prototype = element.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

const order = { developmentId: 'dev-1', poNumber: 'S0004', supplierId: 'supplier-1', costCode: '5105' };
async function render(props = {}) {
  mocks.list.mockResolvedValue([
    { id: 'va-1', reference: 'VA-0001', costCodeId: 'code-3', costCode: '3380', description: 'Road cleaning' },
    { id: 'va-2', reference: 'VA-0002', costCodeId: 'code-4', costCode: '3410', description: 'Skips' },
  ]);
  mocks.overlaps.mockResolvedValue({ records: [{ type: 'variation_account', id: 'va-1', reference: 'VA-0001', description: 'Previously certified work', status: 'active' }] });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(<DirectVariationOrderPanel packageId="pkg-1" order={order} {...props} />));
  await act(async () => Promise.resolve());
  await act(async () => Promise.resolve());
  const el = (label) => host.querySelector(`[aria-label="${label}"]`);
  const button = (text) => [...host.querySelectorAll('button')].find((item) => item.textContent === text);
  const set = async (label, value) => act(async () => setValue(el(label), value));
  return { host, root, el, button, set };
}

describe('DirectVariationOrderPanel', () => {
  afterEach(() => { vi.clearAllMocks(); mocks.allowed = true; document.body.innerHTML = ''; });

  it('requires and submits an explicit independent-work declaration on the package code', async () => {
    mocks.create.mockResolvedValue({ id: 'vo-1', description: 'Extra scaffold lift' });
    const { host, root, button, set } = await render();
    await act(async () => button('Create Variation Order').click());
    await set('Variation Order description', 'Extra scaffold lift');
    await set('Line 1 signed net value', '750');
    expect(button('Create Draft VO').disabled).toBe(true);
    await set('Variation Order reason', 'Separate client instruction');
    expect(button('Create Draft VO').disabled).toBe(false);
    await act(async () => button('Create Draft VO').click());
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      packageId: 'pkg-1', sourcePoNumber: 'S0004',
      lines: [{ costCode: '5105', description: 'Extra scaffold lift', netValue: 750 }],
      directInstruction: { treatment: 'independent', reason: 'Separate client instruction', variationAccountItemId: null, reviewedEvidence: [{ type: 'variation_account', id: 'va-1' }] },
    }));
    expect(host.querySelector('[data-testid="drawer"]').textContent).toBe('Extra scaffold lift');
    await act(async () => root.unmount());
  });

  it('PO decision 7 Dec 2026: one direct VO may carry several lines on any active company cost code', async () => {
    mocks.create.mockResolvedValue({ id: 'vo-2', description: 'Site additions' });
    const { root, el, button, set } = await render();
    await act(async () => button('Create Variation Order').click());
    expect([...el('Line 1 cost code').options].map((option) => option.textContent)).toEqual(['5105 (package cost code)', '5105 — Package work', '5571 — External works', '3380 — Road Cleaning']);
    await set('Variation Order description', 'Site additions');
    await set('Variation Order reason', 'Client instruction');
    await set('Line 1 signed net value', '1200');
    await act(async () => button('Add line').click());
    await set('Line 2 cost code', 'code-3');
    await set('Line 2 description', 'Road cleaning');
    await set('Line 2 signed net value', '300');
    expect(el('Variation Order lines').textContent).toContain('£1,500.00');
    await act(async () => button('Create Draft VO').click());
    expect(mocks.create.mock.calls[0][0].lines).toEqual([
      { costCode: '5105', description: 'Site additions', netValue: 1200 },
      { costCodeId: 'code-3', costCode: '3380', description: 'Road cleaning', netValue: 300 },
    ]);
    await act(async () => root.unmount());
  });

  it('links each line to its own Variation Account item when the direct VO reconciles existing evidence', async () => {
    mocks.create.mockResolvedValue({ id: 'vo-3', description: 'Formal instruction after assessment' });
    const { host, root, el, button, set } = await render();
    await act(async () => button('Create Variation Order').click());
    await set('Variation Order description', 'Formal instruction after assessment');
    await set('Variation Order reason', 'Replaces assessed VA authority');
    await set('Existing evidence treatment', 'link_variation_account');
    await set('Line 1 signed net value', '500');
    expect(button('Create Draft VO').disabled).toBe(true);
    await set('Line 1 Variation Account item', 'va-1');
    expect(host.textContent).toContain('Cost code 3380 (from the Variation Account line)');
    expect(button('Create Draft VO').disabled).toBe(false);
    await act(async () => button('Create Draft VO').click());
    expect(mocks.create.mock.calls[0][0].lines).toEqual([{ costCodeId: 'code-3', costCode: '3380', description: 'Formal instruction after assessment', netValue: 500 }]);
    expect(mocks.create.mock.calls[0][0].directInstruction).toMatchObject({ treatment: 'link_variation_account', lineLinks: [{ lineIndex: 0, variationAccountItemId: 'va-1' }] });
    expect(el('Variation Order lines')).toBeNull();
    await act(async () => root.unmount());
  });

  it('Raise VO: opens in one step pre-filled from the multi-code variation, values editable, one linked line per VA line', async () => {
    mocks.create.mockResolvedValue({ id: 'vo-4', description: 'Prelims additions' });
    const onClose = vi.fn();
    const prefill = {
      groupId: 'grp-1', groupReference: 'CV-0001', description: 'Prelims additions', reference: 'VO01', reason: 'Formal instruction of CV-0001 (VO01)',
      lines: [
        { variationAccountItemId: 'va-1', reference: 'VA-0001', costCodeId: 'code-3', costCode: '3380', costCodeLabel: '3380 — Road Cleaning', description: 'Prelims additions: Road Cleaning', amount: 2500 },
        { variationAccountItemId: 'va-2', reference: 'VA-0002', costCodeId: 'code-4', costCode: '3410', costCodeLabel: '3410 — Skips', description: 'Prelims additions: Skips', amount: 5000 },
      ],
    };
    const { host, root, el, button, set } = await render({ initialOpen: true, prefill, onClose });
    expect(host.textContent).toContain('Raise Variation Order · CV-0001');
    expect(el('Variation Order reference').value).toBe('VO01');
    expect(el('Existing evidence treatment')).toBeNull();
    expect(button('Add line')).toBeUndefined();
    expect(el('Line 1 signed net value').value).toBe('2500');
    expect(el('Line 2 signed net value').value).toBe('5000');
    expect(el('Variation Order lines').textContent).toContain('VA-0002 · 3410 — Skips');
    expect(el('Variation Order lines').textContent).toContain('£7,500.00');
    await set('Line 2 signed net value', '4800');
    await act(async () => button('Create Draft VO').click());
    const body = mocks.create.mock.calls[0][0];
    expect(body.reference).toBe('VO01');
    expect(body.lines).toEqual([
      { costCodeId: 'code-3', costCode: '3380', description: 'Prelims additions: Road Cleaning', netValue: 2500 },
      { costCodeId: 'code-4', costCode: '3410', description: 'Prelims additions: Skips', netValue: 4800 },
    ]);
    expect(body.directInstruction).toEqual({ treatment: 'link_variation_account', reason: 'Formal instruction of CV-0001 (VO01)',
      lineLinks: [{ lineIndex: 0, variationAccountItemId: 'va-1' }, { lineIndex: 1, variationAccountItemId: 'va-2' }],
      reviewedEvidence: [{ type: 'variation_account', id: 'va-1' }] });
    expect(host.querySelector('[data-testid="drawer"]').textContent).toBe('Prelims additions');
    await act(async () => root.unmount());
  });

  it('registers unsaved entries with navigation protection and keeps the form when creation is refused', async () => {
    mocks.create.mockRejectedValue(new Error('VO line 1 cannot reconcile VA-0001, which is attributed to cost code 3380.'));
    const registerUnsavedChanges = vi.fn(() => vi.fn());
    const { UnsavedChangesContext } = await import('../navigation/UnsavedChangesContext');
    mocks.list.mockResolvedValue([]);
    mocks.overlaps.mockResolvedValue({ records: [] });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => root.render(<UnsavedChangesContext.Provider value={{ registerUnsavedChanges, requestNavigation: vi.fn(), isNavigationBlocked: vi.fn() }}><DirectVariationOrderPanel packageId="pkg-1" order={order} initialOpen /></UnsavedChangesContext.Provider>));
    await act(async () => Promise.resolve());
    expect(registerUnsavedChanges).not.toHaveBeenCalled();
    await act(async () => setValue(host.querySelector('[aria-label="Variation Order description"]'), 'Extra'));
    await act(async () => setValue(host.querySelector('[aria-label="Line 1 signed net value"]'), '100'));
    expect(registerUnsavedChanges).toHaveBeenCalledWith(expect.objectContaining({ title: 'Unsaved Variation Order' }));
    await act(async () => [...host.querySelectorAll('button')].find((item) => item.textContent === 'Create Draft VO').click());
    expect(host.querySelector('[role="alert"]').textContent).toContain('cannot reconcile VA-0001');
    expect(host.querySelector('[aria-label="Variation Order description"]').value).toBe('Extra');
    await act(async () => root.unmount());
  });

  it('is hidden without the vo.create permission', async () => {
    mocks.allowed = false;
    const { host, root } = await render();
    expect(host.textContent).toBe('');
    await act(async () => root.unmount());
  });
});
