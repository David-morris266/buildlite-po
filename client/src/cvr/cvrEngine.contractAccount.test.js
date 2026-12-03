import { beforeEach, describe, expect, it, vi } from 'vitest';

// PO-001 Slice 7A: the local legacy CVR fallback cannot attribute a multi-code contractual account
// (the server close engine does, from frozen order lines). Every code the account names is
// therefore unavailable, never placed on the package display code and never shown as zero.
// Single-code orders keep their established figures.

const mockOrders = vi.hoisted(() => []);
vi.mock('../payments/paymentCertificateStore.js', () => ({
  isApprovedCommercialCertificate: () => true,
  listCertificates: () => [],
  resolveCertificatesForPackage: () => ({ ready: true, certificates: [], loadState: 'local', error: null }),
}));
vi.mock('../payments/subcontractOrders.js', async (importOriginal) => ({ ...(await importOriginal()), buildSubcontractOrdersFromPos: () => mockOrders }));

import { buildCommitmentsByCostCode, buildCertifiedByCostCode } from './cvrEngine.js';

const contractAccount = {
  orderKey: 'dev-1::sup-gw::po:S0042', developmentId: 'dev-1', supplierId: 'sup-gw', costCode: '5510 — Roads', identityBasis: 'contract',
  packageId: 'pkg-gw', contractCostCodeCount: 3, committedValue: 2075000,
  pos: [{ items: [{ costCode: '5510 — Roads' }, { costCode: '5580 — Topsoil' }] }, { items: [{ costCode: '5571 — External works' }] }],
};
const legacy = { orderKey: 'dev-1::sup-x::5571', developmentId: 'dev-1', supplierId: 'sup-x', costCode: '5571', identityBasis: 'legacy_cost_code', committedValue: 4000, currentContractProvenance: null, pos: [{ items: [{ costCode: '5571' }] }] };
const other = { orderKey: 'dev-1::sup-y::5590', developmentId: 'dev-1', supplierId: 'sup-y', costCode: '5590', identityBasis: 'legacy_cost_code', committedValue: 8000, pos: [{ items: [{ costCode: '5590' }] }] };

describe('cvrEngine local fallback with a multi-code contractual account', () => {
  beforeEach(() => { mockOrders.length = 0; });

  it('marks every code of the account unavailable for commitments, including a code shared with a legacy order', () => {
    mockOrders.push(contractAccount, legacy, other);
    const result = buildCommitmentsByCostCode('dev-1', []);
    expect([...result.unavailable].sort()).toEqual(['5510', '5571', '5580']);
    expect(result.totals.has('5510')).toBe(false);
    expect(result.totals.has('5571')).toBe(false); // never a partial figure that omits the account
    expect(result.totals.get('5590')).toBe(8000);
  });

  it('marks every code of the account unavailable for certified value', () => {
    mockOrders.push(contractAccount, other);
    const result = buildCertifiedByCostCode('dev-1', []);
    for (const key of ['5510', '5571', '5580']) {
      expect(result.hasPackage.has(key)).toBe(true);
      expect(result.unavailable.has(key)).toBe(true);
    }
    expect(result.unavailable.has('5590')).toBe(false);
  });

  it('a single-code contractual account keeps the established single-code behaviour', () => {
    mockOrders.push({ ...contractAccount, contractCostCodeCount: 1, pos: [{ items: [{ costCode: '5510 — Roads' }] }] });
    const result = buildCommitmentsByCostCode('dev-1', []);
    expect(result.unavailable.has('5510')).toBe(false);
  });
});
