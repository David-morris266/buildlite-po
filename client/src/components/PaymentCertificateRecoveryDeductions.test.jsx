/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PO-001 Slice 7B (Product Owner decision D): the QS deliberately includes an approved recovery in a
// Draft certificate through the existing governed commercialLines mechanism. The store and the
// recovery valuation helpers are the existing ones; they are stubbed here only to pin the panel's
// behaviour (the server remains the authority and is exercised in the server suites and browser).
const store = vi.hoisted(() => ({
  addRecoveryLineToCertificate: vi.fn(),
  updateRecoveryLineAmount: vi.fn(),
  removeRecoveryLineFromCertificate: vi.fn(),
}));
vi.mock('../payments/paymentCertificateStore', () => store);

const event = { id: 'ce-r1', eventNumber: 'CE-0009', description: 'Sewer damage contra', value: -3000, costCode: '5520', packageId: 'order-1' };
const lines = vi.hoisted(() => ({ rows: [], eligible: [] }));
vi.mock('../payments/certificateRecoveryLines', () => ({
  buildCertificateRecoveryLineRows: () => lines.rows,
  listEligibleRecoveryEvents: () => lines.eligible,
  formatEligibleRecoveryOptionLabel: (item) => `${item.eventNumber} — ${item.description} — £3,000.00 remaining`,
  buildSelectedRecoveryPreview: () => ({ recoveryValueFormatted: '£3,000.00', previouslyRecoveredFormatted: '£0.00', availableThisCertificateFormatted: '£3,000.00' }),
}));

import PaymentCertificateRecoveryDeductions from './PaymentCertificateRecoveryDeductions';

let host; let root;
const certificate = { id: 'cert-1', status: 'draft', commercialLines: [] };
const order = { orderKey: 'order-1', developmentId: 'dev-1' };
const render = (props = {}) => act(() => { root.render(<PaymentCertificateRecoveryDeductions orderKey="order-1" order={order} certificate={certificate} editable onLinesChanged={props.onLinesChanged || (() => {})} {...props} />); });
const setValue = (element, value) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set;
  setter.call(element, value);
  element.dispatchEvent(new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
};

describe('PaymentCertificateRecoveryDeductions (Draft inclusion)', () => {
  beforeEach(() => {
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
    lines.rows = []; lines.eligible = [event];
    Object.values(store).forEach((fn) => fn.mockReset());
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); });

  it('lists eligible approved recoveries with their cost code, previews the available amount and includes one deliberately', async () => {
    const onLinesChanged = vi.fn();
    store.addRecoveryLineToCertificate.mockResolvedValue({ ok: true });
    render({ onLinesChanged });
    const select = host.querySelector('#po-cert-recovery-select');
    expect([...select.options].map((option) => option.textContent)).toEqual(['Select recovery event…', 'CE-0009 — Sewer damage contra — £3,000.00 remaining — cost code 5520']);
    expect(store.addRecoveryLineToCertificate).not.toHaveBeenCalled();
    act(() => setValue(select, 'ce-r1'));
    expect(host.textContent).toContain('Cost code:5520');
    expect(host.textContent).toContain('Available this certificate:£3,000.00');
    act(() => setValue(host.querySelector('.po-cert-ce-add__amount'), '3000'));
    await act(async () => { [...host.querySelectorAll('button')].find((button) => button.textContent === 'Add deduction').click(); });
    expect(store.addRecoveryLineToCertificate).toHaveBeenCalledWith('order-1', 'cert-1', 'ce-r1', 3000, order);
    expect(onLinesChanged).toHaveBeenCalledTimes(1);
  });

  it('shows a governed refusal and changes nothing', async () => {
    const onLinesChanged = vi.fn();
    store.addRecoveryLineToCertificate.mockResolvedValue({ ok: false, errors: ['Recovery deduction exceeds the remaining recovery of £3,000.00.'] });
    render({ onLinesChanged });
    act(() => setValue(host.querySelector('#po-cert-recovery-select'), 'ce-r1'));
    act(() => setValue(host.querySelector('.po-cert-ce-add__amount'), '3500'));
    await act(async () => { [...host.querySelectorAll('button')].find((button) => button.textContent === 'Add deduction').click(); });
    expect(host.querySelector('[role="alert"]').textContent).toContain('exceeds the remaining recovery');
    expect(onLinesChanged).not.toHaveBeenCalled();
  });

  it('shows included deductions with cost code, previously recovered and remaining; amend and remove while editable; read-only when locked', async () => {
    lines.eligible = [];
    lines.rows = [{ id: 'line-1', eventNumber: 'CE-0009', description: 'Sewer damage contra', liveEvent: event, recoveryValue: 3000, previouslyRecovered: 1000, amountThisCertificate: -2000, amountThisCertificateMagnitude: 2000, remainingRecovery: 0 }];
    store.updateRecoveryLineAmount.mockResolvedValue({ ok: true });
    store.removeRecoveryLineFromCertificate.mockResolvedValue({ ok: true });
    render();
    const cells = [...host.querySelectorAll('tbody td')].map((cell) => cell.textContent);
    expect(cells.slice(0, 4)).toEqual(['CE-0009', 'Sewer damage contra', '5520', '£3,000.00']);
    expect(cells[4]).toBe('£1,000.00');
    expect(cells[6]).toBe('£0.00');
    const amount = host.querySelector('.po-cert-ce-table__amount-input');
    act(() => setValue(amount, '1500'));
    await act(async () => { amount.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(store.updateRecoveryLineAmount).toHaveBeenCalledWith('order-1', 'cert-1', 'line-1', 1500, order);
    await act(async () => { [...host.querySelectorAll('button')].find((button) => button.textContent === 'Remove').click(); });
    expect(store.removeRecoveryLineFromCertificate).toHaveBeenCalledWith('order-1', 'cert-1', 'line-1', order);

    render({ editable: false });
    expect(host.querySelector('.po-cert-ce-table__amount-input')).toBeNull();
    expect([...host.querySelectorAll('button')].some((button) => button.textContent === 'Remove')).toBe(false);
    expect([...host.querySelectorAll('tbody td')].map((cell) => cell.textContent)[5]).toBe('£2,000.00');
  });
});
