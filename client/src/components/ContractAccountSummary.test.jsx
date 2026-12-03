// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const api = vi.hoisted(() => ({ activation: { enabled: true }, packages: [], fail: null }));
vi.mock('../api/packages', () => ({
  getContractActivation: vi.fn(async () => { if (api.fail) throw api.fail; return api.activation; }),
  listPackagesForDevelopment: vi.fn(async () => api.packages),
}));

import ContractAccountSummary from './ContractAccountSummary';
import ContractPackageJoinChoice, { NEW_ACCOUNT, contractJoinProblem, contractJoinRequest } from './ContractPackageJoinChoice';

// TEST-002 S14 account as the server reads it from membership and frozen order lines.
const s14 = {
  governingPoNumber: 'S0042', accountState: 'open', orderedValue: 2075000,
  orders: [
    { poNumber: 'S0042', role: 'governing', state: 'active', orderNetValue: 2000000, lines: [{ costCode: '5580', netValue: 50000 }] },
    { poNumber: 'S0057', role: 'joined', state: 'active', orderNetValue: 75000, joinReason: 'Additional groundworks', lines: [{ costCode: '5580', netValue: 60000 }, { costCode: '5571', netValue: 15000 }] },
  ],
  costCodes: [
    { costCodeId: 'a', costCode: '5571', description: 'External works', active: true, orderedValue: 115000, orders: ['S0042', 'S0057'] },
    { costCodeId: 'b', costCode: '5580', description: 'Topsoil', active: true, orderedValue: 110000, orders: ['S0042', 'S0057'] },
    { costCodeId: 'c', costCode: '5120', description: 'Oversites', active: false, orderedValue: 250000, orders: ['S0042'] },
  ],
};

describe('PO-001 Slice 7A account summary and join choice', () => {
  let host; let root;
  beforeEach(() => { api.activation = { enabled: true }; api.packages = []; api.fail = null; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
  const render = async (node) => { await act(async () => root.render(node)); await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };

  it('shows one account: codes with descriptions and ordered value, orders with roles and join reason', async () => {
    await render(<ContractAccountSummary account={s14} />);
    expect(host.textContent).toContain('One subcontract account governed by S0042, spanning 3 cost codes across 2 orders');
    const rows = [...host.querySelectorAll('[aria-label="Ordered value by cost code"] tbody tr')].map(tr => [...tr.cells].map(td => td.textContent));
    expect(rows).toEqual([
      ['5571 — External works', 'S0042, S0057', '£115,000'],
      ['5580 — Topsoil', 'S0042, S0057', '£110,000'],
      ['5120 — Oversites (inactive record; historical)', 'S0042', '£250,000'],
    ]);
    expect(host.querySelector('[aria-label="Ordered value by cost code"] tfoot').textContent).toContain('£2,075,000');
    const orders = host.querySelector('[aria-label="Orders in this subcontract account"]').textContent;
    expect(orders).toContain('Governing order');
    expect(orders).toContain('Joined: Additional groundworks');
  });

  it('a single-order single-code account is one line; a legacy package shows nothing', async () => {
    await render(<ContractAccountSummary account={{ governingPoNumber: 'S0070', orderedValue: 10000, orders: [{ poNumber: 'S0070', role: 'governing', state: 'active' }], costCodes: [{ costCode: '5590', description: 'Attenuation', orderedValue: 10000 }] }} />);
    expect(host.textContent).toBe('Subcontract accountGoverned by S0070 · 5590 — Attenuation · £10,000 ordered');
    await render(<ContractAccountSummary account={undefined} />);
    expect(host.textContent).toBe('');
  });

  it('join request helpers: new account sends nothing; a join needs an account and a reason', () => {
    expect(contractJoinRequest(NEW_ACCOUNT)).toBeNull();
    expect(contractJoinProblem({ mode: 'join', joinPackageId: '', reason: 'x' })).toContain('Choose the subcontract account');
    expect(contractJoinProblem({ mode: 'join', joinPackageId: 'pkg', reason: '  ' })).toContain('Give the reason');
    expect(contractJoinRequest({ mode: 'join', joinPackageId: 'pkg', reason: ' Extra ' })).toEqual({ joinPackageId: 'pkg', reason: 'Extra' });
  });

  it('the join choice is hidden while not activated, and a vanished account falls back to a new account', async () => {
    api.activation = { enabled: false };
    const onChange = vi.fn();
    await render(<ContractPackageJoinChoice developmentId="dev-1" supplierId="sup-1" value={NEW_ACCOUNT} onChange={onChange} />);
    expect(host.textContent).toBe('');
    api.activation = { enabled: true };
    api.packages = [];
    await render(<ContractPackageJoinChoice developmentId="dev-1" supplierId="sup-2" value={{ mode: 'join', joinPackageId: 'pkg-gone', reason: 'r' }} onChange={onChange} />);
    expect(onChange).toHaveBeenCalledWith({ ...NEW_ACCOUNT });
    expect(host.textContent).toContain('This order will establish a new subcontract account');
  });

  it('a failed account read is disclosed, never hidden', async () => {
    api.fail = new Error('Network unavailable.');
    await render(<ContractPackageJoinChoice developmentId="dev-1" supplierId="sup-1" value={NEW_ACCOUNT} onChange={vi.fn()} />);
    expect(host.textContent).toContain('Subcontract accounts could not be loaded: Network unavailable.');
  });
});
