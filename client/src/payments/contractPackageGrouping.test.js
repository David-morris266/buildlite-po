/**
 * @vitest-environment jsdom
 */
// PO-001 Slice 7A: the client groups approved subcontract orders by the package identity the server
// attaches from persisted membership (GET /api/po), never by supplier + cost code for contract
// packages. Legacy orders keep their established key. Production-shaped: PO lines carry the picker
// label form ("5580 — Topsoil"); values are TEST-002 S14 literals.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => new Map());
vi.stubGlobal('localStorage', {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
  clear: () => storage.clear(),
});

import { buildSubcontractOrdersFromPos, getSubcontractOrderKeyFromPo, getContractPackage, isMultiCodeContractOrder, parseSubcontractOrderKey } from './subcontractOrders';

const DEV = 'dev-hg';
const SUP = 'sup-gw';
const KEY = `${DEV}::${SUP}::po:S0042`;
const membership = (overrides = {}) => ({ authority: 'membership', identityBasis: 'contract', packageId: 'pkg-gw', orderKey: KEY, role: 'governing', state: 'active', governingPoNumber: 'S0042', accountState: 'open', accountCostCodeCount: 7, ...overrides });
const po = ({ poNumber, lines, contractPackage, supplierId = SUP }) => ({
  poNumber, type: 'S', supplierId, developmentId: DEV, development: { id: DEV, developmentNumber: 'HG-01', developmentName: 'Hawthorn test' },
  costRef: { developmentId: DEV, costCode: lines[0][0] },
  items: lines.map(([costCode, amount]) => ({ costCode, qty: 1, rate: amount, amount })),
  subtotal: lines.reduce((sum, [, amount]) => sum + amount, 0),
  approval: { status: 'Approved' }, status: 'Approved',
  ...(contractPackage ? { contractPackage } : {}),
});
const governing = po({ poNumber: 'S0042', contractPackage: membership(), lines: [['5510 — Roads', 300000], ['5520 — Sewers', 450000], ['5110 — Foundations', 600000], ['5120 — Oversites', 250000], ['5530 — Plot drainage', 250000], ['5571 — External works', 100000], ['5580 — Topsoil', 50000]] });
const joined = po({ poNumber: 'S0057', contractPackage: membership({ role: 'joined', joinReason: 'Additional groundworks' }), lines: [['5580 — Topsoil', 60000], ['5571 — External works', 15000]] });

describe('PO-001 Slice 7A contractual package grouping', () => {
  beforeEach(() => storage.clear());

  it('S14: the governing and joined orders form one package under the membership key, never split by cost code', () => {
    const orders = buildSubcontractOrdersFromPos([governing, joined]);
    expect(orders).toHaveLength(1);
    const [order] = orders;
    expect(order.orderKey).toBe(KEY);
    expect(order.identityBasis).toBe('contract');
    expect(order.packageId).toBe('pkg-gw');
    expect(order.poNumbers).toEqual(['S0042', 'S0057']);
    expect(order.committedValue).toBe(2075000);
    expect(order.costCode).toBe('5510 — Roads'); // the governing order's display code
    expect(isMultiCodeContractOrder(order)).toBe(true);
  });

  it('the display code comes from the governing order even when a joined order is listed first', () => {
    const [order] = buildSubcontractOrdersFromPos([joined, governing]);
    expect(order.costCode).toBe('5510 — Roads');
    expect(order.poNumbers).toEqual(['S0057', 'S0042']);
  });

  it('separate accounts for the same supplier stay separate; nothing is merged by supplier or code', () => {
    const second = po({ poNumber: 'S0060', contractPackage: membership({ packageId: 'pkg-gw-2', orderKey: `${DEV}::${SUP}::po:S0060`, governingPoNumber: 'S0060', accountCostCodeCount: 1 }), lines: [['5580 — Topsoil', 8000]] });
    const orders = buildSubcontractOrdersFromPos([governing, second]);
    expect(orders.map((order) => order.orderKey).sort()).toEqual([KEY, `${DEV}::${SUP}::po:S0060`].sort());
    const single = orders.find((order) => order.packageId === 'pkg-gw-2');
    expect(isMultiCodeContractOrder(single)).toBe(false);
  });

  it('legacy orders keep the supplier + cost code key unchanged, beside a contract package of the same supplier', () => {
    const legacy = po({ poNumber: 'S0001', lines: [['5590 — Attenuation', 40000]] });
    const orders = buildSubcontractOrdersFromPos([legacy, governing]);
    const legacyOrder = orders.find((order) => order.poNumbers.includes('S0001'));
    expect(legacyOrder.identityBasis).toBe('legacy_cost_code');
    expect(legacyOrder.orderKey).toBe(`${DEV}::${SUP}::5590 — attenuation`); // established normalised legacy key
    expect(legacyOrder.packageId).toBeUndefined();
    expect(getSubcontractOrderKeyFromPo(legacy)).toBe(legacyOrder.orderKey);
  });

  it('a payload copy without the full server identity is not package authority', () => {
    expect(getContractPackage({ contractPackage: { identityBasis: 'contract', orderKey: KEY } })).toBeNull();
    expect(getContractPackage({ contractPackage: { identityBasis: 'legacy_cost_code', orderKey: KEY, packageId: 'x' } })).toBeNull();
    expect(getContractPackage(governing)).toMatchObject({ packageId: 'pkg-gw', orderKey: KEY });
    expect(getSubcontractOrderKeyFromPo(joined)).toBe(KEY);
  });

  it('contract keys parse without a cost code; deep links therefore resolve by identity, not code', () => {
    expect(parseSubcontractOrderKey(KEY)).toEqual({ developmentId: DEV, supplierId: SUP, costCode: null, governingPoNumber: 'S0042', identityBasis: 'contract', legacy: false });
    expect(parseSubcontractOrderKey(`${DEV}::${SUP}::5571 — External works`)).toMatchObject({ costCode: '5571 — External works', legacy: false });
  });
});
