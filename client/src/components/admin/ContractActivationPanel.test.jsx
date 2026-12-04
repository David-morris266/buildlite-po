/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ detail: vi.fn(), set: vi.fn() }));
vi.mock('../../api/packages', () => ({ getContractActivationDetail: mocks.detail, setContractActivation: mocks.set }));
import ContractActivationPanel from './ContractActivationPanel';

let container; let root;
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const button = (text) => [...container.querySelectorAll('button')].find((item) => item.textContent === text);
const type = (input, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});

describe('PO-001 Slice 7B contractual account activation panel', () => {
  beforeEach(() => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    mocks.detail.mockReset(); mocks.set.mockReset();
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); });

  it('shows a non-manager the state only, with no control', async () => {
    mocks.detail.mockResolvedValue({ enabled: false });
    await act(async () => root.render(<ContractActivationPanel />)); await settle();
    expect(container.textContent).toContain('Suspended (off)');
    expect(container.textContent).toContain('Only a company settings manager');
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('table')).toBeNull();
  });

  it('requires a reason, records the change and shows the attributable history', async () => {
    mocks.detail.mockResolvedValue({ enabled: false, canManage: true, history: [] });
    mocks.set.mockResolvedValue({ enabled: true, canManage: true, eventId: 7, history: [{ eventId: 7, enabled: true, actor: 'Admin (user u1, role admin)', reason: 'Approved for UAT', recordedAt: '2026-12-03T10:00:00Z' }] });
    await act(async () => root.render(<ContractActivationPanel />)); await settle();
    expect(container.textContent).toContain('Contractual accounts have never been enabled');
    await act(async () => button('Enable contractual accounts').click()); await settle();
    expect(mocks.set).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Give a reason');
    await type(container.querySelector('input'), '  Approved for UAT ');
    await act(async () => button('Enable contractual accounts').click()); await settle();
    expect(mocks.set).toHaveBeenCalledWith({ enabled: true, reason: 'Approved for UAT' });
    expect(container.textContent).toContain('Status: Enabled');
    expect(container.textContent).toContain('Admin (user u1, role admin)');
    expect(button('Suspend contractual accounts')).toBeTruthy();
  });

  it('keeps the state when the server refuses the change', async () => {
    mocks.detail.mockResolvedValue({ enabled: true, canManage: true, history: [] });
    mocks.set.mockRejectedValue(new Error('Contractual subcontract accounts are already suspended. Nothing has been recorded.'));
    await act(async () => root.render(<ContractActivationPanel />)); await settle();
    await type(container.querySelector('input'), 'Review');
    await act(async () => button('Suspend contractual accounts').click()); await settle();
    expect(container.textContent).toContain('Nothing has been recorded');
    expect(container.textContent).toContain('Status: Enabled');
  });
});
