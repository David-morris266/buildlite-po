// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// PO-001 Slice 6 QS grouping panel. Literals are the TEST-002 S11 / S27 / S28 values.
const mocks = vi.hoisted(() => ({ list: vi.fn(), propose: vi.fn(), save: vi.fn() }));
vi.mock('../api/variationAccounts', () => ({
  listVariationGroups: (...args) => mocks.list(...args),
  proposeVariationProRata: (...args) => mocks.propose(...args),
  saveVariationGroup: (...args) => mocks.save(...args),
}));

import PackageVariationGroups from './PackageVariationGroups';
import { UnsavedChangesContext as ProtectionContext } from '../navigation/UnsavedChangesContext';

const codes = [
  { costCodeId: 'cc-5510', costCode: '5510', description: 'Roads', onPackageOrder: true },
  { costCodeId: 'cc-5530', costCode: '5530', description: 'Plot drainage', onPackageOrder: true },
  { costCodeId: 'cc-5520', costCode: '5520', description: 'Sewers', onPackageOrder: true },
  { costCodeId: 'cc-5590', costCode: '5590', description: 'Attenuation', onPackageOrder: false },
];
const cv27 = {
  id: 'grp-1', reference: 'CV-0027', contractorReference: 'CV27', description: 'Road and drainage diversion', version: 3, status: 'active',
  lines: [
    { id: 'va-31', reference: 'VA-0031', groupLine: 1, costCode: '5510', status: 'active', forecastStatus: 'assessed', qsForecast: 6500, contractorValue: 6500, cumulativeLockedCertification: 0 },
    { id: 'va-32', reference: 'VA-0032', groupLine: 2, costCode: '5530', status: 'active', forecastStatus: 'assessed', qsForecast: 12000, contractorValue: 12000, cumulativeLockedCertification: 7000 },
  ],
  currentClaim: { id: 'claim-1', sequence: 1, contractorClaim: 18500, currentAllocation: { revision: 1, basis: 'contractor_breakdown', reason: null, provenance: {}, lines: [{ variationAccountItemId: 'va-31', allocated: 6500 }, { variationAccountItemId: 'va-32', allocated: 12000 }] } },
  totals: { lineCount: 2, qsForecast: 18500, qsForecastKnown: 18500, pendingForecastLines: 0, contractorClaim: 18500, claimAllocated: 18500, cumulativeCertified: 7000 },
};

describe('multi-code variation grouping panel', () => {
  let host; let root;
  beforeEach(() => {
    mocks.list.mockReset(); mocks.propose.mockReset(); mocks.save.mockReset();
    window.sessionStorage.clear();
    mocks.list.mockResolvedValue({ groupingAvailable: true, costCodes: codes, groups: [cv27] });
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

  const render = async (props = {}) => {
    await act(async () => root.render(<PackageVariationGroups packageId="pkg-1" canCreate {...props} />));
    await act(async () => Promise.resolve());
  };
  const el = label => host.querySelector(`[aria-label="${label}"]`);
  const button = text => [...host.querySelectorAll('button')].find(item => item.textContent === text);
  const click = async target => act(async () => { target.click(); });
  const setValue = async (label, value) => {
    const input = el(label);
    const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : input.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
    await act(async () => {
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
      input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  };
  async function newVariation() {
    await click(button('New multi-code variation'));
    await setValue('Variation description', 'Contractor variation 27: road and drainage diversion');
    await setValue('Contractor variation reference', 'CV27');
    await setValue('Variation reason', 'QS assessment of contractor variation 27');
    await setValue('Line 1 cost code', 'cc-5510');
    await setValue('Line 1 QS forecast', '6500');
    await setValue('Line 2 cost code', 'cc-5530');
    await setValue('Line 2 QS forecast', '12000');
  }

  it('is not shown on a legacy single-code package', async () => {
    mocks.list.mockResolvedValue({ groupingAvailable: false, costCodes: [], groups: [] });
    await render();
    expect(host.textContent).toBe('');
  });

  it('PO-001 Slice 7B: a single-code contractual account is not offered grouping across cost codes; existing groups stay visible', async () => {
    const pendingLine = { id: 'line-1', contractorReference: 'CV40', description: 'Fence extension', claimToDate: 1200 };
    const certificate = { id: 'cert-1', status: 'draft', version: 1 };
    mocks.list.mockResolvedValue({ groupingAvailable: true, multiCodeAccount: false, costCodes: codes, groups: [] });
    await render({ certificate, applicationLines: [pendingLine] });
    expect(host.textContent).toBe('');
    mocks.list.mockResolvedValue({ groupingAvailable: true, multiCodeAccount: false, costCodes: codes, groups: [cv27] });
    await act(async () => root.unmount()); root = createRoot(host);
    await render({ certificate, applicationLines: [pendingLine] });
    expect(host.querySelector('[data-variation-group="CV-0027"]')).toBeTruthy();
    expect(button('New multi-code variation')).toBeUndefined();
    expect(el('Group across cost codes CV40')).toBeNull();
    expect(host.textContent).not.toContain('Application lines awaiting reconciliation');
    mocks.list.mockResolvedValue({ groupingAvailable: true, multiCodeAccount: true, costCodes: codes, groups: [cv27] });
    await act(async () => root.unmount()); root = createRoot(host);
    await render({ certificate, applicationLines: [pendingLine] });
    expect(button('New multi-code variation')).toBeTruthy();
    expect(el('Group across cost codes CV40')).toBeTruthy();
  });

  it('shows one variation with claim, allocation and certification together, expanding to its lines', async () => {
    const info = vi.fn();
    await render({ onGroupingInfo: info });
    expect(info).toHaveBeenCalledWith({ groupingAvailable: true, costCodes: codes });
    const row = host.querySelector('[data-variation-group="CV-0027"]');
    expect(row.textContent).toContain('5510, 5530');
    expect(row.textContent).toContain('£18,500.00');
    expect(row.textContent).toContain('£7,000.00');
    await click(el('Show lines CV-0027'));
    const lines = [...el('CV-0027 lines').querySelectorAll(':scope > tbody > tr')].map(tr => [...tr.cells].map(td => td.textContent));
    expect(lines).toEqual([
      ['1 · VA-0031', '5510', '£6,500.00', '£6,500.00', '£0.00'],
      ['2 · VA-0032', '5530', '£12,000.00', '£12,000.00', '£7,000.00'],
    ]);
  });

  it('S11: enters the variation once and saves a reconciled contractor breakdown on each line’s own code', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-2', groupReference: 'CV-0028', created: true });
    await render();
    await newVariation();
    await setValue('Contractor claim', '18500');
    await setValue('Allocated claim New line 1 · 5510 — Roads', '6500');
    await setValue('Allocated claim New line 2 · 5530 — Plot drainage', '11999.99');
    expect(el('Unallocated claim').textContent).toBe('£0.01');
    expect(button('Save variation').disabled).toBe(true);
    await setValue('Allocated claim New line 2 · 5530 — Plot drainage', '12000');
    expect(el('Unallocated claim').textContent).toBe('£0.00');
    expect(button('Save variation').disabled).toBe(false);
    await click(button('Save variation'));
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(payload).toMatchObject({ packageId: 'pkg-1', description: 'Contractor variation 27: road and drainage diversion', contractorReference: 'CV27', claim: { contractorClaim: 18500 } });
    expect(payload.lines.map(line => [line.costCodeId, line.qsForecast])).toEqual([['cc-5510', 6500], ['cc-5530', 12000]]);
    expect(payload.allocation.basis).toBe('contractor_breakdown');
    expect(payload.allocation.lines.map(line => line.value)).toEqual([6500, 12000]);
    expect(payload.allocation.lines.map(line => line.ref)).toEqual(payload.lines.map(line => `new:${line.key}`));
    expect(host.textContent).toContain('CV-0028 saved');
  });

  it('S28: a claim-only save sends the claim without allocation or assessment, and pending forecasts stay pending', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-2', groupReference: 'CV-0031', created: true });
    await render();
    await click(button('New multi-code variation'));
    await setValue('Variation description', 'Contractor variation 31');
    await setValue('Variation reason', 'Forecast pending review');
    await setValue('Line 1 cost code', 'cc-5510');
    await setValue('Line 2 cost code', 'cc-5530');
    await setValue('Contractor claim', '18500');
    expect(host.textContent).toContain('Claim only: the claim is recorded without allocation or assessment.');
    await click(button('Save variation'));
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.claim).toEqual({ contractorClaim: 18500 });
    expect(payload.allocation).toBeUndefined();
    expect(payload.assessments).toBeUndefined();
    expect(payload.lines.every(line => !('qsForecast' in line))).toBe(true);
  });

  it('S27: shows the pro-rata proposal with its weights and saves only after deliberate acceptance', async () => {
    mocks.propose.mockResolvedValue({ available: true, method: 'largest_remainder_pence_v1', fingerprint: 'fp-1', allocations: [
      { ref: 'x', allocated: 3333.34, weight: 1 / 3 }, { ref: 'y', allocated: 3333.33, weight: 1 / 3 }, { ref: 'z', allocated: 3333.33, weight: 1 / 3 }] });
    mocks.save.mockResolvedValue({ groupId: 'grp-3', groupReference: 'CV-0029', created: true });
    await render();
    await click(button('New multi-code variation'));
    await setValue('Variation description', 'Three-code variation');
    await setValue('Variation reason', 'QS forecasts');
    await click(button('Add cost code'));
    for (const [n, code] of [[1, 'cc-5510'], [2, 'cc-5520'], [3, 'cc-5530']]) { await setValue(`Line ${n} cost code`, code); await setValue(`Line ${n} QS forecast`, '1'); }
    // Re-key the mocked proposal to the form's own line references.
    const keys = [...host.querySelectorAll('[aria-label^="Allocated claim New line"]')];
    expect(keys).toHaveLength(0);
    await setValue('Contractor claim', '10000');
    await setValue('Allocation basis', 'pro_rata');
    const refs = [...host.querySelectorAll('[aria-label^="Allocated claim New line"]')].map((input, index) => index);
    expect(refs).toEqual([0, 1, 2]);
    mocks.propose.mockImplementation(async body => ({ available: true, method: 'largest_remainder_pence_v1', fingerprint: 'fp-1',
      allocations: body.newLines.map((line, index) => ({ ref: `new:${line.key}`, allocated: [3333.34, 3333.33, 3333.33][index], weight: 1 / 3 })) }));
    await click(button('Show pro-rata proposal'));
    expect(mocks.propose.mock.calls[0][0]).toMatchObject({ packageId: 'pkg-1', contractorClaim: 10000 });
    const values = [...host.querySelectorAll('[aria-label^="Allocated claim New line"]')].map(input => input.value);
    expect(values).toEqual(['3333.34', '3333.33', '3333.33']);
    expect(el('Claim allocation').textContent).toContain('33.33%');
    expect(button('Save variation').disabled).toBe(true);
    await click(el('Accept pro-rata proposal'));
    expect(button('Save variation').disabled).toBe(false);
    await click(button('Save variation'));
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.allocation).toMatchObject({ basis: 'pro_rata_accepted', proposalFingerprint: 'fp-1' });
    expect(payload.allocation.lines.map(line => line.value)).toEqual([3333.34, 3333.33, 3333.33]);
  });

  it('S27: amending the proposal requires a reason and is recorded as amended', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-1', groupReference: 'CV-0027', created: false });
    mocks.propose.mockResolvedValue({ available: true, fingerprint: 'fp-2', allocations: [{ ref: 'va-31', allocated: 6500, weight: 6500 / 18500 }, { ref: 'va-32', allocated: 12000, weight: 12000 / 18500 }] });
    await render();
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '18500');
    await setValue('Allocation basis', 'pro_rata');
    await click(button('Show pro-rata proposal'));
    expect(mocks.propose.mock.calls[0][0]).toMatchObject({ groupId: 'grp-1', contractorClaim: 18500 });
    await setValue('Allocated claim VA-0031 · 5510', '7000');
    await setValue('Allocated claim VA-0032 · 5530', '11500');
    expect(el('Accept pro-rata proposal')).toBeNull();
    expect(button('Save variation').disabled).toBe(true);
    await setValue('Allocation reason', 'Road share agreed higher');
    expect(button('Save variation').disabled).toBe(false);
    await click(button('Save variation'));
    const payload = mocks.save.mock.calls[0][0];
    expect(payload).toMatchObject({ groupId: 'grp-1', expectedVersion: 3, claim: { contractorClaim: 18500 } });
    expect(payload.allocation).toMatchObject({ basis: 'pro_rata_amended', reason: 'Road share agreed higher', proposalFingerprint: 'fp-2', lines: [{ ref: 'va-31', value: 7000 }, { ref: 'va-32', value: 11500 }] });
  });

  it('offers no proposal on an unknown or zero forecast basis and directs the QS to allocate manually', async () => {
    mocks.propose.mockResolvedValue({ available: false, reason: 'Line 2 has no assessed QS forecast.' });
    await render();
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '18500');
    await setValue('Allocation basis', 'pro_rata');
    await click(button('Show pro-rata proposal'));
    expect(host.querySelector('[role="alert"]').textContent).toBe('No pro-rata proposal: Line 2 has no assessed QS forecast. Allocate the claim manually instead.');
    expect(button('Save variation').disabled).toBe(true);
  });

  it('keeps the same request identity when a save outcome is uncertain, so a retry cannot record twice', async () => {
    mocks.save.mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }));
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', created: true, replayed: true });
    await render();
    await newVariation();
    await click(button('Save variation'));
    expect(host.querySelector('.po-variation-groups__recovery').textContent).toContain('may already have been recorded. Confirm it by retrying the original save');
    expect(el('Variation description').value).toBe('Contractor variation 27: road and drainage diversion');
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[1][0]).toEqual(mocks.save.mock.calls[0][0]);
    expect(host.textContent).toContain('CV-0028 saved (already recorded)');
    expect(el('Variation description')).toBeNull();
  });

  it('Codex P2b: an uncertain creation is retried with the original payload and request ID; later edits are kept and saved as a new operation', async () => {
    const cv28 = { id: 'grp-2', reference: 'CV-0028', contractorReference: 'CV27', description: 'Contractor variation 27: road and drainage diversion', version: 1, status: 'active',
      lines: [
        { id: 'va-41', reference: 'VA-0041', groupLine: 1, costCode: '5510', status: 'active', forecastStatus: 'assessed', qsForecast: 6500, contractorValue: 6500, cumulativeLockedCertification: 0 },
        { id: 'va-42', reference: 'VA-0042', groupLine: 2, costCode: '5530', status: 'active', forecastStatus: 'assessed', qsForecast: 12000, contractorValue: 12000, cumulativeLockedCertification: 0 },
      ], claims: [], currentClaim: null, positions: null,
      totals: { lineCount: 2, qsForecast: 18500, qsForecastKnown: 18500, pendingForecastLines: 0, contractorClaim: 18500, claimAllocated: 18500, cumulativeCertified: 0 } };
    mocks.save.mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }));
    await render();
    await newVariation();
    await setValue('Contractor claim', '18500');
    await setValue('Allocated claim New line 1 · 5510 — Roads', '6500');
    await setValue('Allocated claim New line 2 · 5530 — Plot drainage', '12000');
    await click(button('Save variation'));
    const original = mocks.save.mock.calls[0][0];
    expect(host.querySelector('.po-variation-groups__recovery').textContent).toContain('may already have been recorded');
    expect(button('Save variation').disabled).toBe(true);

    // The QS keeps working: a third cost code is added to the form.
    await click(button('Add cost code'));
    await setValue('Line 3 cost code', 'cc-5520');
    await setValue('Line 3 QS forecast', '3000');
    expect(button('Save variation').disabled).toBe(true);

    // Recovery: the original is committed and the replayed result comes back.
    mocks.list.mockResolvedValue({ groupingAvailable: true, costCodes: codes, groups: [cv27, cv28] });
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', groupVersion: 1, created: true, replayed: true,
      lines: [{ ref: `new:${original.lines[0].key}`, variationAccountItemId: 'va-41' }, { ref: `new:${original.lines[1].key}`, variationAccountItemId: 'va-42' }], group: cv28 });
    await click(button('Retry original save'));
    await act(async () => Promise.resolve());
    expect(mocks.save.mock.calls[1][0]).toEqual(original);
    expect(host.querySelector('.po-variation-groups__recovery')).toBeNull();
    expect(host.textContent).toContain('CV-0028 saved (already recorded). Your later edits are kept below as a new change');
    // The edit survives on the saved group; the original lines, claim and allocation are not resent.
    expect(el('Line 3 cost code').value).toBe('cc-5520');
    expect(el('Line 3 QS forecast').value).toBe('3000');
    expect(el('Contractor claim').value).toBe('');
    await setValue('Reason for adding cost code', 'Sewer connection added');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', groupVersion: 2, created: false, lines: [], group: { ...cv28, version: 2 } });
    await click(button('Save variation'));
    expect(host.textContent).toContain('CV-0028 saved');
    const next = mocks.save.mock.calls[2][0];
    expect(next.requestId).not.toBe(original.requestId);
    expect(next).toMatchObject({ groupId: 'grp-2', expectedVersion: 1, reason: 'Sewer connection added' });
    expect(next.lines.map(line => [line.costCodeId, line.qsForecast])).toEqual([['cc-5520', 3000]]);
    expect(next.claim).toBeUndefined();
    expect(next.description).toBeUndefined();
  });

  it('Codex P2b: repeated uncertain amendments retry the same operation; a stale revision afterwards is a definite refusal with edits kept', async () => {
    const network = Object.assign(new TypeError('Failed to fetch'));
    mocks.save.mockRejectedValueOnce(network).mockRejectedValueOnce(Object.assign(new Error('Bad gateway'), { status: 502 }));
    await render();
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '5000');
    await setValue('Allocated claim VA-0031 · 5510', '5000');
    await setValue('Allocated claim VA-0032 · 5530', '0');
    await click(button('Save variation'));
    const original = mocks.save.mock.calls[0][0];
    expect(original).toMatchObject({ groupId: 'grp-1', expectedVersion: 3 });
    // The QS edits the claim while the outcome is unknown.
    await setValue('Contractor claim', '5500');
    await click(button('Retry original save'));
    expect(host.querySelector('.po-variation-groups__recovery').textContent).toContain('2 attempts so far');
    const settled = { ...cv27, version: 4 };
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-1', groupReference: 'CV-0027', groupVersion: 4, created: false, lines: [], group: settled });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls.map(call => call[0])).toEqual([original, original, original]);
    expect(host.textContent).toContain('CV-0027 saved. Your later edits are kept below as a new change');
    expect(el('Contractor claim').value).toBe('5500');
    // The kept edit is a new operation at the group's current revision. Another user moved it on,
    // so it is refused as stale: a definite outcome, not a recovery; the entry stays on screen.
    await setValue('Allocated claim VA-0031 · 5510', '5500');
    mocks.save.mockRejectedValueOnce(Object.assign(new Error('This variation changed elsewhere. Refresh it; your entries have been kept on screen.'), { status: 409, code: 'stale-group' }));
    await click(button('Save variation'));
    const revision = mocks.save.mock.calls[3][0];
    expect(revision.requestId).not.toBe(original.requestId);
    expect(revision).toMatchObject({ groupId: 'grp-1', expectedVersion: 4, claim: { contractorClaim: 5500 } });
    expect(host.querySelector('.po-variation-groups__recovery')).toBeNull();
    expect(host.querySelector('[role="alert"]').textContent).toContain('changed elsewhere');
    expect(el('Contractor claim').value).toBe('5500');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-1', groupReference: 'CV-0027', groupVersion: 5, created: false });
    await click(button('Save variation'));
    expect(mocks.save.mock.calls[4][0].requestId).not.toBe(revision.requestId);
  });

  it('Codex P2a: a revised claim shows every existing line with its current position and needs an explicit value (0 allowed) on each', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-1', groupReference: 'CV-0027', created: false });
    await render();
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '5000');
    const rows = [...el('Claim allocation').querySelectorAll('tbody tr')].map(tr => [...tr.cells].slice(0, 3).map(td => td.textContent));
    expect(rows).toEqual([['VA-0031 · 5510', '£6,500.00', '£6,500.00'], ['VA-0032 · 5530', '£12,000.00', '£12,000.00']]);
    expect(el('Allocated claim VA-0031 · 5510').value).toBe('');
    await setValue('Allocated claim VA-0031 · 5510', '5000');
    expect(el('Unallocated claim').textContent).toBe('£0.00');
    expect(button('Save variation').disabled).toBe(true);
    expect(el('Allocation incomplete').textContent).toContain('including 0 where this claim no longer includes it: VA-0032 · 5530');
    await setValue('Allocated claim VA-0032 · 5530', '0');
    expect(el('Allocation incomplete')).toBeNull();
    expect(button('Save variation').disabled).toBe(false);
    await click(button('Save variation'));
    expect(mocks.save.mock.calls).toHaveLength(1);
    expect(mocks.save.mock.calls[0][0].allocation.lines).toEqual([{ ref: 'va-31', value: 5000 }, { ref: 'va-32', value: 0 }]);
  });

  it('PO decision C: lines on a known canonical code show its description alongside the canonical code', async () => {
    mocks.list.mockResolvedValue({ groupingAvailable: true, costCodes: codes, groups: [{ ...cv27, lines: cv27.lines.map((line, index) => ({ ...line, costCodeId: ['cc-5510', 'cc-5530'][index] })) }] });
    await render();
    await click(el('Show lines CV-0027'));
    expect([...el('CV-0027 lines').querySelectorAll(':scope > tbody > tr')].map(tr => tr.cells[1].textContent)).toEqual(['5510 — Roads', '5530 — Plot drainage']);
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '100');
    expect(el('Allocated claim VA-0031 · 5510 — Roads')).not.toBeNull();
  });

  it('Codex P2a: positions from a superseded claim are labelled as such', async () => {
    mocks.list.mockResolvedValue({ groupingAvailable: true, costCodes: codes, groups: [{ ...cv27,
      currentClaim: { id: 'claim-2', sequence: 2, contractorClaim: 5000, currentAllocation: null },
      totals: { ...cv27.totals, contractorClaim: 5000, claimAllocated: null },
      positions: { basisClaimSequence: 1, current: false, allocationPending: true, supersededByClaimSequence: 2, reconciled: false } }] });
    await render();
    await click(el('Show lines CV-0027'));
    expect(host.textContent).toContain('Contractor positions are from claim 1, which claim 2 has superseded. Allocate claim 2 to every line to make it the current position.');
    expect(host.querySelector('[data-variation-group="CV-0027"]').textContent).toContain('Not allocated');
  });

  it('Valhalla UAT S0019: typed claim entries are never silently discarded by switching forms or opening another Variation Account action', async () => {
    await render();
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '7500');
    // Switching to another variation form is blocked while entries are unsaved.
    expect(button('New multi-code variation').disabled).toBe(true);
    expect(button('New multi-code variation').title).toBe('Save or discard the open variation entries first');
    await click(button('New multi-code variation'));
    expect(el('Contractor claim').value).toBe('7500');
    // Opening another Variation Account action (for example Create Variation Order) keeps them and says so.
    await render({ dismissToken: 1 });
    expect(el('Contractor claim').value).toBe('7500');
    expect(host.querySelector('[role="status"]').textContent).toContain('Unsaved variation entries are kept below');
    // Cancel is the explicit discard.
    expect(button('Cancel').title).toBe('Discards the unsaved entries in this form');
    await click(button('Cancel'));
    expect(el('Contractor claim')).toBeNull();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(button('New multi-code variation').disabled).toBe(false);
  });

  it('Valhalla UAT S0019: an untouched form closes when another action opens, and an obsolete success message is cleared when a form is reopened', async () => {
    await render();
    await newVariation();
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', created: true });
    await click(button('Save variation'));
    expect(host.textContent).toContain('CV-0028 saved');
    await click(el('Record claim or add cost code CV-0027'));
    expect(host.textContent).not.toContain('CV-0028 saved');
    expect(el('Contractor claim')).not.toBeNull();
    await render({ dismissToken: 1 });
    expect(el('Contractor claim')).toBeNull();
    expect(host.querySelector('[role="status"]')).toBeNull();
  });

  it('Valhalla UAT S0019: Raise VO pre-populates one formal VO line per Variation Account line, on its own code, at the QS forecast', async () => {
    const onRaiseVariationOrder = vi.fn();
    await render({ onRaiseVariationOrder });
    await click(el('Raise Variation Order CV-0027'));
    expect(onRaiseVariationOrder).toHaveBeenCalledWith({
      groupId: 'grp-1', groupReference: 'CV-0027', description: 'Road and drainage diversion', reference: 'CV27', reason: 'Formal instruction of CV-0027 (CV27)',
      lines: [
        expect.objectContaining({ variationAccountItemId: 'va-31', reference: 'VA-0031', costCode: '5510', amount: 6500 }),
        expect.objectContaining({ variationAccountItemId: 'va-32', reference: 'VA-0032', costCode: '5530', amount: 12000 }),
      ],
    });
    // Not offered on a payment certificate, where the formal VO is not raised.
    await render({ onRaiseVariationOrder, certificate: { id: 'cert-1', status: 'draft' } });
    expect(el('Raise Variation Order CV-0027')).toBeNull();
  });

  it('shows a governed-onboarding refusal from the server without losing the entry', async () => {
    mocks.save.mockRejectedValue(Object.assign(new Error('Cost code 5590 is not yet part of this development. Add it to the development\'s CVR cost codes (governed onboarding).'), { status: 409, code: 'cost-code-onboarding-required' }));
    await render();
    await newVariation();
    await setValue('Line 2 cost code', 'cc-5590');
    await click(button('Save variation'));
    expect(host.querySelector('[role="alert"]').textContent).toContain('not yet part of this development');
    expect(el('Line 2 cost code').value).toBe('cc-5590');
  });

  // ------------------------------------------------------------------ Codex final P2: form switching during recovery
  const recovery = () => host.querySelector('.po-variation-groups__recovery');
  const timeout504 = () => Object.assign(new Error('Gateway timeout'), { status: 504 });
  const storedPending = (packageId = 'pkg-1') => JSON.parse(window.sessionStorage.getItem(`buildlite.variationGroups.pendingSave.${packageId}`) || 'null');

  it('Codex challenge: while A is unresolved, B cannot be started or opened; recovery never absorbs another form; the next save targets A correctly', async () => {
    mocks.save.mockRejectedValueOnce(timeout504());
    await render();
    await newVariation();
    await click(button('Save variation'));
    const original = mocks.save.mock.calls[0][0];
    expect(recovery().textContent).toContain('another variation cannot be opened or started, and the form cannot be cancelled');
    // Step 3 of the challenge: "New multi-code variation" (and every other form switch) is blocked.
    expect(button('New multi-code variation').disabled).toBe(true);
    expect(el('Record claim or add cost code CV-0027').disabled).toBe(true);
    expect(button('Cancel').disabled).toBe(true);
    await click(button('New multi-code variation'));
    await click(el('Record claim or add cost code CV-0027'));
    await click(button('Cancel'));
    expect(el('Variation description').value).toBe('Contractor variation 27: road and drainage diversion');
    // Edits to A itself stay possible and are kept apart from the pending payload.
    await click(button('Add cost code'));
    await setValue('Line 3 cost code', 'cc-5520');
    await setValue('Line 3 QS forecast', '3000');
    expect(storedPending().payload).toEqual(original);
    mocks.list.mockResolvedValue({ groupingAvailable: true, costCodes: codes, groups: [cv27, { ...cv27, id: 'grp-2', reference: 'CV-0028', version: 1, lines: [] }] });
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', groupVersion: 1, created: true, replayed: true,
      lines: original.lines.map((line, index) => ({ ref: `new:${line.key}`, variationAccountItemId: `va-4${index}` })), group: { id: 'grp-2', version: 1 } });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[1][0]).toEqual(original);
    expect(recovery()).toBeNull();
    // Valhalla UAT S0019: the kept entries are unsaved, so starting another variation stays blocked until they are saved or discarded.
    expect(button('New multi-code variation').disabled).toBe(true);
    await setValue('Reason for adding cost code', 'Sewer connection added');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', created: false });
    await click(button('Save variation'));
    const next = mocks.save.mock.calls[2][0];
    expect(next.requestId).not.toBe(original.requestId);
    expect(next).toMatchObject({ groupId: 'grp-2', expectedVersion: 1 });
    expect(next.lines.map(line => line.costCodeId)).toEqual(['cc-5520']);
    // Only now can B be started, and it is a creation of its own (no groupId, no revision).
    await click(button('New multi-code variation'));
    await setValue('Variation description', 'Variation B: fencing');
    await setValue('Variation reason', 'B reason');
    await setValue('Line 1 cost code', 'cc-5510');
    await setValue('Line 2 cost code', 'cc-5530');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-3', groupReference: 'CV-0029', created: true });
    await click(button('Save variation'));
    const b = mocks.save.mock.calls[3][0];
    expect(b.groupId).toBeUndefined();
    expect(b.expectedVersion).toBeUndefined();
    expect(b.description).toBe('Variation B: fencing');
  });

  it('An unresolved save registers navigation protection and a leave warning, cleared when the outcome is known (success or definite refusal)', async () => {
    const unregister = vi.fn();
    const registerUnsavedChanges = vi.fn(() => unregister);
    const { UnsavedChangesContext } = await import('../navigation/UnsavedChangesContext');
    const renderGuarded = async () => {
      await act(async () => root.render(<UnsavedChangesContext.Provider value={{ registerUnsavedChanges, requestNavigation: vi.fn(), isNavigationBlocked: vi.fn() }}><PackageVariationGroups packageId="pkg-1" canCreate /></UnsavedChangesContext.Provider>));
      await act(async () => Promise.resolve());
    };
    const leaveBlocked = () => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; };
    mocks.save.mockRejectedValueOnce(timeout504()).mockRejectedValueOnce(timeout504());
    await renderGuarded();
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Contractor claim', '5000');
    await setValue('Allocated claim VA-0031 · 5510', '5000');
    await setValue('Allocated claim VA-0032 · 5530', '0');
    const pendingCalls = () => registerUnsavedChanges.mock.calls.filter(call => call[0].title === 'Variation save not yet confirmed');
    // Unsaved entries are protected as ordinary unsaved changes; save protection only starts on save.
    expect(registerUnsavedChanges.mock.calls.map(call => call[0].title)).toEqual(['Unsaved variation entries']);
    expect(pendingCalls()).toHaveLength(0);
    await click(button('Save variation'));
    expect(pendingCalls()).toHaveLength(1);
    expect(leaveBlocked()).toBe(true);
    // Repeated uncertainty stays protected and recoverable.
    await click(button('Retry original save'));
    expect(recovery().textContent).toContain('2 attempts so far');
    expect(leaveBlocked()).toBe(true);
    // A definite refusal ends the recovery: protection is cleared and ordinary editing resumes.
    mocks.save.mockRejectedValueOnce(Object.assign(new Error('This variation changed elsewhere. Refresh it; your entries have been kept on screen.'), { status: 409, code: 'stale-group' }));
    await click(button('Retry original save'));
    expect(recovery()).toBeNull();
    expect(unregister).toHaveBeenCalled();
    expect(leaveBlocked()).toBe(false);
    expect(storedPending()).toBeNull();
    expect(host.querySelector('[role="alert"]').textContent).toContain('changed elsewhere');
    expect(el('Contractor claim').value).toBe('5000');
    expect(button('Cancel').disabled).toBe(false);
    // Valhalla UAT S0019: the kept entries are unsaved, so starting another variation stays blocked until they are saved or discarded.
    expect(button('New multi-code variation').disabled).toBe(true);
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-1', groupReference: 'CV-0027', created: false });
    await click(button('Save variation'));
    expect(mocks.save.mock.calls[3][0].requestId).not.toBe(mocks.save.mock.calls[0][0].requestId);
  });

  it('A reload or unpreventable navigation keeps the unresolved save: it is restored with its form and recovered with the original payload and ID', async () => {
    mocks.save.mockRejectedValueOnce(timeout504());
    await render();
    await newVariation();
    await click(button('Save variation'));
    const original = mocks.save.mock.calls[0][0];
    // The page is left and reopened (component unmounted and mounted again).
    await act(async () => root.unmount());
    root = createRoot(host);
    await render();
    expect(recovery().textContent).toContain('may already have been recorded');
    expect(el('Variation description').value).toBe('Contractor variation 27: road and drainage diversion');
    expect(button('New multi-code variation').disabled).toBe(true);
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', created: true, replayed: true, lines: [], group: { version: 1 } });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[1][0]).toEqual(original);
    expect(host.textContent).toContain('CV-0028 saved (already recorded)');
    expect(el('Variation description')).toBeNull();
    expect(storedPending()).toBeNull();
  });

  it('A response arriving after the package changed cannot mutate the form now on screen', async () => {
    let settle;
    mocks.save.mockImplementationOnce(() => new Promise((resolve, reject) => { settle = { resolve, reject }; }));
    await render();
    await newVariation();
    await act(async () => { button('Save variation').click(); });
    const original = mocks.save.mock.calls[0][0];
    expect(storedPending().requestId).toBe(original.requestId);
    // The QS moves to another package while the request is in flight, and starts a variation there.
    await render({ packageId: 'pkg-2' });
    await click(button('New multi-code variation'));
    await setValue('Variation description', 'Package 2 variation');
    await act(async () => { settle.reject(timeout504()); });
    await act(async () => Promise.resolve());
    expect(recovery()).toBeNull();
    expect(el('Variation description').value).toBe('Package 2 variation');
    expect(button('Save variation').disabled).toBe(true); // package 2's own form is untouched (incomplete entry)
    expect(storedPending('pkg-1')).toMatchObject({ requestId: original.requestId, attempts: 1 });
    // Back on package 1, the unresolved save is offered for recovery with its own form.
    await render({ packageId: 'pkg-1' });
    expect(recovery()).not.toBeNull();
    expect(el('Variation description').value).toBe('Contractor variation 27: road and drainage diversion');
  });

  it('An ordinary successful save is one request, leaves no pending recovery and registers no protection', async () => {
    const registerUnsavedChanges = vi.fn(() => vi.fn());
    const { UnsavedChangesContext } = await import('../navigation/UnsavedChangesContext');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', created: true });
    await act(async () => root.render(<UnsavedChangesContext.Provider value={{ registerUnsavedChanges, requestNavigation: vi.fn(), isNavigationBlocked: vi.fn() }}><PackageVariationGroups packageId="pkg-1" canCreate /></UnsavedChangesContext.Provider>));
    await act(async () => Promise.resolve());
    await newVariation();
    await click(button('Save variation'));
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('CV-0028 saved');
    expect(recovery()).toBeNull();
    expect(storedPending()).toBeNull();
    expect(registerUnsavedChanges.mock.calls.filter(call => call[0].title === 'Variation save not yet confirmed')).toHaveLength(0);
  });


  // ------------------------------------------------------------------ Codex: asynchronous operation ownership
  // Deterministic: every server response is a deferred promise settled explicitly by the test.
  const deferred = () => { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej; }); return { promise, resolve, reject }; };
  const sendSave = async () => act(async () => { button('Save variation').click(); });
  const savingButton = () => [...host.querySelectorAll('button[type="submit"]')][0];
  const settle = async (work) => { await act(async () => { work(); }); await act(async () => Promise.resolve()); };
  const recordedA = { groupId: 'grp-2', groupReference: 'CV-0028', created: true, lines: [], group: { version: 1 } };
  async function enterB(description = 'Variation B: fencing') {
    await click(button('New multi-code variation'));
    await setValue('Variation description', description);
    await setValue('Variation reason', 'B reason');
    await setValue('Line 1 cost code', 'cc-5520');
    await setValue('Line 2 cost code', 'cc-5510');
  }
  // Codex's sequence up to B in flight: A sent and left pending; away and back; A recovered by an
  // identical retry; B sent and left pending. Returns A's first attempt and B's.
  async function aRecoveredThenBInFlight() {
    const a1 = deferred(); const b1 = deferred();
    mocks.save.mockImplementationOnce(() => a1.promise);
    await render();
    await newVariation();
    await sendSave();
    const a = mocks.save.mock.calls[0][0];
    await render({ packageId: 'pkg-2' });
    await render({ packageId: 'pkg-1' });
    mocks.save.mockResolvedValueOnce({ ...recordedA, replayed: true });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[1][0]).toEqual(a);
    expect(storedPending()).toBeNull();
    await enterB();
    mocks.save.mockImplementationOnce(() => b1.promise);
    await sendSave();
    const b = mocks.save.mock.calls[2][0];
    return { a1, b1, a, b };
  }
  const expectBStillOwned = (b) => {
    expect(storedPending()).toMatchObject({ packageId: 'pkg-1', requestId: b.requestId, attempts: 0 });
    expect(storedPending().payload).toEqual(b);
    expect(savingButton().textContent).toBe('Saving variation');
    expect(savingButton().disabled).toBe(true);
    expect(recovery()).toBeNull();
    expect(el('Variation description').value).toBe('Variation B: fencing');
  };

  it('Codex challenge: A\'s delayed original success cannot clear, unlock or rebase B; reload keeps B recoverable with its own request ID and payload', async () => {
    const { a1, b1, a, b } = await aRecoveredThenBInFlight();
    expect(b.requestId).not.toBe(a.requestId);
    expect(b.groupId).toBeUndefined();
    expectBStillOwned(b);
    await settle(() => a1.resolve(recordedA));
    expectBStillOwned(b);
    expect(mocks.save).toHaveBeenCalledTimes(3);
    // Still protected against duplicate submission while B is in flight (the submit control is disabled; a forced form submit is also ignored).
    await act(async () => { savingButton().click(); host.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    expect(mocks.save).toHaveBeenCalledTimes(3);
    // Reload during B: B's evidence survives and is recovered with its original ID and payload.
    await act(async () => root.unmount());
    root = createRoot(host);
    await render();
    expect(recovery()).not.toBeNull();
    expect(el('Variation description').value).toBe('Variation B: fencing');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-3', groupReference: 'CV-0029', created: true, replayed: true, lines: [], group: { version: 1 } });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[3][0]).toEqual(b);
    expect(storedPending()).toBeNull();
    expect(host.textContent).toContain('CV-0029 saved (already recorded)');
    // B's own first attempt finally answers (a duplicate late response): nothing is recreated or reopened.
    await settle(() => b1.reject(timeout504()));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(el('Variation description')).toBeNull();
  });

  for (const [label, outcome] of [
    ['a delayed definite refusal', () => Object.assign(new Error('This variation changed elsewhere.'), { status: 409, code: 'stale-group' })],
    ['a delayed uncertain response', () => timeout504()],
    ['a delayed exception', () => new TypeError('Failed to fetch')],
    ['a delayed empty rejection', () => undefined],
  ]) {
    it(`Ownership: ${label} from A leaves B's recovery, busy state and form untouched`, async () => {
      const { a1, b } = await aRecoveredThenBInFlight();
      await settle(() => a1.reject(outcome()));
      expectBStillOwned(b);
      expect(host.querySelector('[role="alert"]')).toBeNull();
    });
  }

  it('Ownership: multiple attempts of A in reverse order — a newer success resolves A; older late answers neither recreate recovery nor unlock anything', async () => {
    const a1 = deferred(); const a2 = deferred(); const a3 = deferred();
    mocks.save.mockImplementationOnce(() => a1.promise);
    await render();
    await newVariation();
    await sendSave();
    const a = mocks.save.mock.calls[0][0];
    await render({ packageId: 'pkg-2' });
    await render({ packageId: 'pkg-1' });
    mocks.save.mockImplementationOnce(() => a2.promise);
    await click(button('Retry original save'));
    // An older attempt's uncertain answer does not unlock the newer attempt in flight.
    await settle(() => a1.reject(timeout504()));
    expect(savingButton().textContent).toBe('Saving variation');
    expect(storedPending()).toMatchObject({ requestId: a.requestId, attempts: 1 });
    // The newer attempt is uncertain too: recovery offered (attempt count kept), retried again.
    await settle(() => a2.reject(timeout504()));
    expect(recovery().textContent).toContain('2 attempts so far');
    mocks.save.mockImplementationOnce(() => a3.promise);
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls.map(call => call[0])).toEqual([a, a, a]);
    await settle(() => a3.resolve({ ...recordedA, replayed: true }));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(el('Variation description')).toBeNull();
    // Duplicate late answers for the resolved operation change nothing.
    await settle(() => a1.resolve(recordedA));
    await settle(() => a2.reject(timeout504()));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(button('New multi-code variation').disabled).toBe(false);
  });

  it('Ownership: A answering while the QS works on another package changes only A\'s own stored recovery', async () => {
    const a1 = deferred(); const c1 = deferred();
    mocks.save.mockImplementationOnce(() => a1.promise);
    await render();
    await newVariation();
    await sendSave();
    const a = mocks.save.mock.calls[0][0];
    await render({ packageId: 'pkg-2' });
    await enterB('Package 2 variation C');
    mocks.save.mockImplementationOnce(() => c1.promise);
    await sendSave();
    const c = mocks.save.mock.calls[1][0];
    expect(storedPending('pkg-2').requestId).toBe(c.requestId);
    await settle(() => a1.resolve(recordedA));
    expect(storedPending('pkg-1')).toBeNull();
    expect(storedPending('pkg-2')).toMatchObject({ requestId: c.requestId });
    expect(savingButton().textContent).toBe('Saving variation');
    expect(el('Variation description').value).toBe('Package 2 variation C');
    await render({ packageId: 'pkg-1' });
    expect(recovery()).toBeNull();
    expect(a.requestId).not.toBe(c.requestId);
  });


  it('Ownership: creation followed by amendment — A\'s late creation answer cannot rebase or clear the amendment in flight; back-and-forth navigation keeps the amendment recoverable', async () => {
    const a1 = deferred(); const b1 = deferred();
    mocks.save.mockImplementationOnce(() => a1.promise);
    await render();
    await newVariation();
    await sendSave();
    const a = mocks.save.mock.calls[0][0];
    await render({ packageId: 'pkg-2' });
    await render({ packageId: 'pkg-1' });
    // Later edit to A while its outcome is unknown: kept as the next change after recovery.
    await click(button('Add cost code'));
    await setValue('Line 3 cost code', 'cc-5520');
    await setValue('Line 3 QS forecast', '3000');
    mocks.list.mockResolvedValue({ groupingAvailable: true, costCodes: codes, groups: [cv27, { ...cv27, id: 'grp-2', reference: 'CV-0028', version: 1, lines: [] }] });
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-2', groupReference: 'CV-0028', groupVersion: 1, created: true, replayed: true,
      lines: a.lines.map((line, index) => ({ ref: `new:${line.key}`, variationAccountItemId: `va-4${index}` })), group: { id: 'grp-2', version: 1 } });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[1][0]).toEqual(a);
    // The kept later edit becomes the amendment (B) of the created variation, sent and left in flight.
    expect(host.textContent).toContain('CV-0028 saved (already recorded)');
    await setValue('Reason for adding cost code', 'Sewer connection added');
    mocks.save.mockImplementationOnce(() => b1.promise);
    await sendSave();
    const b = mocks.save.mock.calls[2][0];
    expect(b).toMatchObject({ groupId: 'grp-2', expectedVersion: 1 });
    expect(b.lines.map(line => line.costCodeId)).toEqual(['cc-5520']);
    expect(b.requestId).not.toBe(a.requestId);
    // Away and back while B is unresolved: B's evidence is restored, not lost.
    await render({ packageId: 'pkg-2' });
    await render({ packageId: 'pkg-1' });
    expect(storedPending()).toMatchObject({ requestId: b.requestId });
    expect(storedPending().payload).toEqual(b);
    expect(recovery()).not.toBeNull();
    // A's original creation answer arrives late: nothing of B changes, and no form is rebased.
    await settle(() => a1.resolve({ groupId: 'grp-2', groupReference: 'CV-0028', groupVersion: 1, created: true, lines: [], group: { id: 'grp-2', version: 1 } }));
    expect(storedPending()).toMatchObject({ requestId: b.requestId });
    expect(storedPending().payload).toEqual(b);
    expect(recovery()).not.toBeNull();
    expect(host.textContent).not.toContain('CV-0028 saved. Your later edits');
    // B's own original attempt then answers: it still owns the restored recovery, so it resolves B.
    await settle(() => b1.resolve({ groupId: 'grp-2', groupReference: 'CV-0028', groupVersion: 2, created: false, lines: [], group: { id: 'grp-2', version: 2 } }));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(mocks.save).toHaveBeenCalledTimes(3);
  });

  it('Ownership: ordinary saves stay one request each with a fresh ID, no stored recovery, and no interference between consecutive saves', async () => {
    const s1 = deferred(); const s2 = deferred();
    await render();
    await newVariation();
    mocks.save.mockImplementationOnce(() => s1.promise);
    await sendSave();
    expect(storedPending().requestId).toBe(mocks.save.mock.calls[0][0].requestId);
    await settle(() => s1.resolve({ groupId: 'grp-2', groupReference: 'CV-0028', created: true, lines: [], group: { version: 1 } }));
    expect(storedPending()).toBeNull();
    expect(el('Variation description')).toBeNull();
    await enterB();
    mocks.save.mockImplementationOnce(() => s2.promise);
    await sendSave();
    const second = mocks.save.mock.calls[1][0];
    expect(second.requestId).not.toBe(mocks.save.mock.calls[0][0].requestId);
    expect(second.groupId).toBeUndefined();
    await settle(() => s2.resolve({ groupId: 'grp-3', groupReference: 'CV-0029', created: true, lines: [], group: { version: 1 } }));
    expect(storedPending()).toBeNull();
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('CV-0029');
  });


  // ------------------------------------------------------------------ Codex: attempt ownership
  // Durable operation identity (request ID + payload) is distinct from the individual attempts
  // that carry it. Only the attempt still current may end the operation with a refusal.
  const stale409 = () => Object.assign(new Error('This variation changed elsewhere.'), { status: 409, code: 'stale-group' });
  const registrations = [];
  async function renderProtected(props = {}) {
    await act(async () => root.render(
      <ProtectionContext.Provider value={{ requestNavigation: vi.fn(), isNavigationBlocked: vi.fn(), registerUnsavedChanges: blocker => { const entry = { blocker, active: true }; registrations.push(entry); return () => { entry.active = false; }; } }}>
        <PackageVariationGroups packageId="pkg-1" canCreate {...props} />
      </ProtectionContext.Provider>));
    await act(async () => Promise.resolve());
  }
  // Save-operation protection (separate from the ordinary unsaved-entries protection of an open form).
  const protectedNow = () => registrations.some(entry => entry.active && entry.blocker.title === 'Variation save not yet confirmed');
  // Codex's sequence: A sent and left pending; away and back; A retried identically and that newer
  // attempt left pending. Returns both attempts' deferreds and A's payload.
  async function aRetriedWhileOriginalPending() {
    registrations.length = 0;
    const a1 = deferred(); const a2 = deferred();
    mocks.save.mockImplementationOnce(() => a1.promise);
    await renderProtected();
    await newVariation();
    await sendSave();
    const a = mocks.save.mock.calls[0][0];
    await renderProtected({ packageId: 'pkg-2' });
    await renderProtected({ packageId: 'pkg-1' });
    mocks.save.mockImplementationOnce(() => a2.promise);
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls[1][0]).toEqual(a);
    return { a1, a2, a };
  }
  const expectAStillUnsettled = (a) => {
    expect(storedPending()).toMatchObject({ packageId: 'pkg-1', requestId: a.requestId });
    expect(storedPending().payload).toEqual(a);
    expect(recovery()).not.toBeNull();
    expect(button('Retry original save').disabled).toBe(true);
    expect(button('New multi-code variation').disabled).toBe(true);
    expect(el('Record claim or add cost code CV-0027').disabled).toBe(true);
    expect(button('Cancel').disabled).toBe(true);
    expect(host.querySelector('[role="alert"]:not(.po-variation-groups__recovery)')).toBeNull();
    expect(protectedNow()).toBe(true);
  };

  it('Codex challenge: the original attempt\'s delayed 409 cannot end the operation while the newer identical retry is in flight; the retry then completes as one operation', async () => {
    const { a1, a2, a } = await aRetriedWhileOriginalPending();
    expectAStillUnsettled(a);
    await settle(() => a1.reject(stale409()));
    expectAStillUnsettled(a);
    // No fresh submission is possible while the newer attempt is unsettled.
    await act(async () => { host.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await click(button('Retry original save'));
    expect(mocks.save).toHaveBeenCalledTimes(2);
    // The form keeps the original request identity (no rotation by the stale refusal).
    // The newer retry completes: one commercial operation, recognised once.
    await settle(() => a2.resolve({ ...recordedA, replayed: true }));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(protectedNow()).toBe(false);
    expect(host.textContent).toContain('CV-0028 saved (already recorded)');
    expect(host.textContent).not.toContain('changed elsewhere');
    expect(mocks.save.mock.calls.map(call => call[0].requestId)).toEqual([a.requestId, a.requestId]);
    expect(el('Variation description')).toBeNull();
    // A later deliberate variation is a new operation with a new ID.
    await enterB();
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-3', groupReference: 'CV-0029', created: true, lines: [], group: { version: 1 } });
    await sendSave();
    expect(mocks.save.mock.calls[2][0].requestId).not.toBe(a.requestId);
  });


  for (const [label, outcome] of [
    ['an uncertain 504', () => timeout504()],
    ['an exception', () => new TypeError('Failed to fetch')],
    ['an empty rejection', () => undefined],
  ]) {
    it(`Attempt ownership: the original attempt's delayed ${label} leaves the newer retry, its storage and protection untouched`, async () => {
      const { a1, a2, a } = await aRetriedWhileOriginalPending();
      await settle(() => a1.reject(outcome()));
      expectAStillUnsettled(a);
      expect(host.querySelector('button[type="submit"]').textContent).toBe('Saving variation');
      await settle(() => a2.resolve({ ...recordedA, replayed: true }));
      expect(storedPending()).toBeNull();
      expect(protectedNow()).toBe(false);
      expect(mocks.save).toHaveBeenCalledTimes(2);
    });
  }

  it('Attempt ownership: the original attempt\'s delayed success is authoritative for the operation; the newer attempt\'s later replay and refusal change nothing', async () => {
    const { a1, a2, a } = await aRetriedWhileOriginalPending();
    await settle(() => a1.resolve(recordedA));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(protectedNow()).toBe(false);
    expect(host.textContent).toContain('CV-0028 saved');
    expect(el('Variation description')).toBeNull();
    // A new variation is started; the retry's late answer of the resolved operation cannot touch it.
    await enterB();
    await settle(() => a2.reject(stale409()));
    expect(storedPending()).toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(el('Variation description').value).toBe('Variation B: fencing');
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-3', groupReference: 'CV-0029', created: true, lines: [], group: { version: 1 } });
    await sendSave();
    const b = mocks.save.mock.calls[2][0];
    expect(b.requestId).not.toBe(a.requestId);
    expect(b.groupId).toBeUndefined();
    expect(mocks.save.mock.calls.slice(0, 2).map(call => call[0])).toEqual([a, a]);
  });

  it('Attempt ownership: a definite refusal from the current attempt ends the operation: storage cleared, protection removed, entry kept, next save a new ID', async () => {
    const { a1, a2, a } = await aRetriedWhileOriginalPending();
    await settle(() => a2.reject(stale409()));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(protectedNow()).toBe(false);
    expect(host.querySelector('[role="alert"]').textContent).toContain('changed elsewhere');
    expect(el('Variation description').value).toBe('Contractor variation 27: road and drainage diversion');
    // Valhalla UAT S0019: the kept entries are unsaved, so starting another variation stays blocked until they are saved or discarded.
    expect(button('New multi-code variation').disabled).toBe(true);
    // The superseded original attempt answering late (uncertain) recreates nothing.
    await settle(() => a1.reject(timeout504()));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    mocks.save.mockResolvedValueOnce({ ...recordedA });
    await sendSave();
    const next = mocks.save.mock.calls[2][0];
    expect(next.requestId).not.toBe(a.requestId);
    expect({ ...next, requestId: a.requestId }).toEqual(a);
  });

  it('Attempt ownership: reverse order — the newer retry succeeds first, then the original attempt\'s 409 arrives and changes nothing', async () => {
    const { a1, a2 } = await aRetriedWhileOriginalPending();
    await settle(() => a2.resolve({ ...recordedA, replayed: true }));
    expect(storedPending()).toBeNull();
    await settle(() => a1.reject(stale409()));
    expect(storedPending()).toBeNull();
    expect(recovery()).toBeNull();
    expect(protectedNow()).toBe(false);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).toContain('CV-0028 saved (already recorded)');
    expect(el('Variation description')).toBeNull();
    expect(mocks.save).toHaveBeenCalledTimes(2);
  });

  it('Attempt ownership: a stale 409 after the newer attempt was uncertain does not strand the operation; it stays recoverable and a further identical retry completes it', async () => {
    const { a1, a2, a } = await aRetriedWhileOriginalPending();
    await settle(() => a2.reject(timeout504()));
    expect(recovery()).not.toBeNull();
    expect(storedPending()).toMatchObject({ requestId: a.requestId, attempts: 1 });
    expect(button('Retry original save').disabled).toBe(false);
    await settle(() => a1.reject(stale409()));
    expect(storedPending()).toMatchObject({ requestId: a.requestId });
    expect(storedPending().payload).toEqual(a);
    expect(recovery()).not.toBeNull();
    expect(protectedNow()).toBe(true);
    expect(button('Retry original save').disabled).toBe(false);
    mocks.save.mockResolvedValueOnce({ ...recordedA, replayed: true });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls.map(call => call[0])).toEqual([a, a, a]);
    expect(storedPending()).toBeNull();
    expect(protectedNow()).toBe(false);
  });

  it('Attempt ownership: a reload while the newer retry is unsettled keeps the operation; recovery afterwards uses the original ID and payload', async () => {
    const { a1, a2, a } = await aRetriedWhileOriginalPending();
    await settle(() => a1.reject(stale409()));
    await act(async () => root.unmount());
    root = createRoot(host);
    await renderProtected();
    expect(storedPending()).toMatchObject({ requestId: a.requestId });
    expect(storedPending().payload).toEqual(a);
    expect(recovery()).not.toBeNull();
    expect(protectedNow()).toBe(true);
    // The pre-reload attempt's late refusal is not the current attempt: nothing changes.
    await settle(() => a2.reject(stale409()));
    expect(storedPending()).toMatchObject({ requestId: a.requestId });
    mocks.save.mockResolvedValueOnce({ ...recordedA, replayed: true });
    await click(button('Retry original save'));
    expect(mocks.save.mock.calls.map(call => call[0])).toEqual([a, a, a]);
    expect(storedPending()).toBeNull();
    expect(host.textContent).toContain('CV-0028 saved (already recorded)');
  });

  // ---------------------------------------------------------------- PO-001 Slice 7A: certificate mode
  const draftCertificate = { id: 'cert-7', certificateNumber: 7, status: 'draft' };

  it('Slice 7A: outside a Draft certificate there is no assessment entry', async () => {
    await render({ certificate: { id: 'cert-6', certificateNumber: 6, status: 'locked' } });
    await newVariation();
    expect(el('Certificate assessment by line')).toBeNull();
    expect(host.textContent).not.toContain('QS assessment on certificate');
  });

  it('Slice 7A S11: inside the Draft certificate the variation is entered once — claim £18,500 from this application, QS assessment £15,500 on each line’s own code', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-2', groupReference: 'CV-0028', created: true });
    await render({ certificate: draftCertificate });
    expect(host.textContent).toContain('Multi-code contractor variations on this certificate');
    await newVariation();
    await setValue('Contractor claim', '18500');
    await setValue('Allocated claim New line 1 · 5510 — Roads', '6500');
    await setValue('Allocated claim New line 2 · 5530 — Plot drainage', '12000');
    expect(host.textContent).toContain('QS assessment on certificate 7');
    await setValue('Assessment New line 1 · 5510 — Roads', '6500');
    await setValue('Assessment New line 2 · 5530 — Plot drainage', '9000');
    expect(button('Save variation').disabled).toBe(true); // an assessment needs its basis
    await setValue('QS assessment basis', 'Drainage diversion measured at 75% of the claimed length');
    expect(button('Save variation').disabled).toBe(false);
    await click(button('Save variation'));
    expect(mocks.save).toHaveBeenCalledTimes(1);
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.claim).toEqual({ contractorClaim: 18500, certificateId: 'cert-7' });
    expect(payload.certificateId).toBe('cert-7');
    expect(payload.allocation.lines.map(line => line.value)).toEqual([6500, 12000]);
    const refs = payload.lines.map(line => `new:${line.key}`);
    expect(payload.assessments).toEqual([
      { ref: refs[0], currentAssessment: 6500, decision: 'assessed', basis: 'Drainage diversion measured at 75% of the claimed length' },
      { ref: refs[1], currentAssessment: 9000, decision: 'assessed', basis: 'Drainage diversion measured at 75% of the claimed length' },
    ]);
    expect(payload.assessments.reduce((sum, item) => sum + Math.round(item.currentAssessment * 100), 0)).toBe(1550000);
    expect(host.textContent).toContain('CV-0028 saved');
  });

  it('Slice 7A S28: on a Draft certificate a claim-only save carries the certificate but no allocation and no assessment', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-2', groupReference: 'CV-0031', created: true });
    await render({ certificate: draftCertificate });
    await click(button('New multi-code variation'));
    await setValue('Variation description', 'Contractor variation 31');
    await setValue('Variation reason', 'Forecast pending review');
    await setValue('Line 1 cost code', 'cc-5510');
    await setValue('Line 2 cost code', 'cc-5530');
    await setValue('Contractor claim', '18500');
    await click(button('Save variation'));
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.claim).toEqual({ contractorClaim: 18500, certificateId: 'cert-7' });
    expect(payload.allocation).toBeUndefined();
    expect(payload.assessments).toBeUndefined();
    expect(payload.certificateId).toBeUndefined();
  });

  it('Slice 7A: a zero assessment needs an explicit rejection or no-draw decision; an unparseable amount blocks the save', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-2', groupReference: 'CV-0028', created: true });
    await render({ certificate: draftCertificate });
    await newVariation();
    await setValue('Assessment New line 1 · 5510 — Roads', '0');
    await setValue('QS assessment basis', 'Not instructed');
    expect(el('Assessment incomplete').textContent).toContain('rejection or no draw');
    expect(button('Save variation').disabled).toBe(true);
    await setValue('Zero assessment decision New line 1 · 5510 — Roads', 'rejected');
    expect(el('Assessment incomplete')).toBeNull();
    expect(button('Save variation').disabled).toBe(false);
    // A browser number input reports a half-typed amount ("5e") as '' with validity.badInput.
    await setValue('Assessment New line 2 · 5530 — Plot drainage', '5');
    Object.defineProperty(el('Assessment New line 2 · 5530 — Plot drainage'), 'validity', { configurable: true, get: () => ({ badInput: true }) });
    await setValue('Assessment New line 2 · 5530 — Plot drainage', '');
    expect(el('Assessment incomplete').textContent).toContain('Enter a valid signed amount for New line 2');
    expect(button('Save variation').disabled).toBe(true);
    await click(button('Save variation'));
    expect(mocks.save).toHaveBeenCalledTimes(0);
    delete el('Assessment New line 2 · 5530 — Plot drainage').validity;
    await setValue('Assessment New line 2 · 5530 — Plot drainage', '');
    await click(button('Save variation'));
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.assessments).toHaveLength(1);
    expect(payload.assessments[0]).toMatchObject({ currentAssessment: 0, decision: 'rejected', basis: 'Not instructed' });
  });

  it('Slice 7A: an existing variation is assessed on the certificate without a new claim; an uncertain outcome retries the original operation', async () => {
    mocks.save.mockRejectedValueOnce(Object.assign(new Error('Gateway timeout'), { status: 504 }));
    mocks.save.mockResolvedValueOnce({ groupId: 'grp-1', groupReference: 'CV-0027', created: false, replayed: true });
    await render({ certificate: draftCertificate });
    await click(el('Record claim or add cost code CV-0027'));
    await setValue('Assessment VA-0031 · 5510', '6500');
    await setValue('QS assessment basis', 'Roads complete');
    expect(button('Save variation').disabled).toBe(false);
    await click(button('Save variation'));
    const first = mocks.save.mock.calls[0][0];
    expect(first.claim).toBeUndefined();
    expect(first.allocation).toBeUndefined();
    expect(first.certificateId).toBe('cert-7');
    expect(first.assessments).toEqual([{ ref: 'va-31', currentAssessment: 6500, decision: 'assessed', basis: 'Roads complete' }]);
    expect(host.querySelector('.po-variation-groups__recovery').textContent).toContain('may already have been recorded');
    await click(button('Retry original save'));
    expect(mocks.save).toHaveBeenCalledTimes(2);
    expect(mocks.save.mock.calls[1][0]).toEqual(first);
    expect(host.textContent).toContain('CV-0027 saved (already recorded)');
  });

  // PO-001 Slice 7A linkage correction (migration 079): the application line is resolved once.
  const cv27Line = { id: 'line-27', description: 'Road and drainage diversion', contractorReference: 'CV27', claimToDate: 18500 };
  it('Slice 7A linkage: an application line is grouped once — the claim is its cumulative claim and the save carries the line', async () => {
    mocks.save.mockResolvedValue({ groupId: 'grp-2', groupReference: 'CV-0028', created: true });
    await render({ certificate: draftCertificate, applicationLines: [cv27Line] });
    expect(host.textContent).toContain('Application lines awaiting reconciliation');
    await click(el('Group across cost codes CV27'));
    expect(el('Variation description').value).toBe('Road and drainage diversion');
    expect(el('Contractor variation reference').value).toBe('CV27');
    expect(el('Application variation line').value).toBe('line-27');
    expect(el('Contractor claim').value).toBe('18500');
    expect(el('Contractor claim').readOnly).toBe(true);
    await setValue('Variation reason', 'QS assessment of contractor variation 27');
    await setValue('Line 1 cost code', 'cc-5510');
    await setValue('Line 1 QS forecast', '6500');
    await setValue('Line 2 cost code', 'cc-5530');
    await setValue('Line 2 QS forecast', '12000');
    await setValue('Allocated claim New line 1 · 5510 — Roads', '6500');
    await setValue('Allocated claim New line 2 · 5530 — Plot drainage', '12000');
    await setValue('Assessment New line 1 · 5510 — Roads', '6500');
    await setValue('Assessment New line 2 · 5530 — Plot drainage', '9000');
    await setValue('QS assessment basis', 'Drainage diversion measured at 75%');
    await click(button('Save variation'));
    expect(mocks.save).toHaveBeenCalledTimes(1);
    const payload = mocks.save.mock.calls[0][0];
    expect(payload.claim).toEqual({ contractorClaim: 18500, certificateId: 'cert-7', applicationVariationLineId: 'line-27' });
    expect(payload.description).toBe('Road and drainage diversion');
    expect(payload.contractorReference).toBe('CV27');
    expect(payload.allocation.lines.map(line => line.value)).toEqual([6500, 12000]);
    expect(payload.assessments.map(item => item.currentAssessment)).toEqual([6500, 9000]);
  });

  it('Slice 7A linkage: the application line can be chosen or cleared inside the form; grouped lines are shown against their variation and are not offered', async () => {
    await render({ certificate: draftCertificate, applicationLines: [cv27Line], groupedApplicationLines: [{ id: 'line-26', description: 'Kerb realignment', contractorReference: 'CV26', claimToDate: 4000, groupReference: 'CV-0026', claimSequence: 1 }] });
    expect(el('Application lines resolved into multi-code variations').textContent).toContain('resolved into CV-0026 (claim 1)');
    expect(el('Group across cost codes CV26')).toBeNull();
    await newVariation();
    const options = [...el('Application variation line').options].map(option => option.value);
    expect(options).toEqual(['', 'line-27']);
    await setValue('Application variation line', 'line-27');
    expect(el('Contractor claim').value).toBe('18500');
    expect(el('Variation description').value).toBe('Contractor variation 27: road and drainage diversion'); // typed entry kept
    await setValue('Application variation line', '');
    expect(el('Contractor claim').value).toBe('');
    expect(el('Contractor claim').readOnly).toBe(false);
  });

  it('Slice 7A linkage: outside a Draft certificate no application line is offered', async () => {
    await render({ applicationLines: [cv27Line] });
    expect(host.textContent).not.toContain('Application lines awaiting reconciliation');
    await newVariation();
    expect(el('Application variation line')).toBeNull();
  });

  // ------------------------------------------------ Valhalla UAT S0019 Certificate 2 (9 Dec 2026)
  const s19 = {
    id: 's19', reference: 'CV-0001', contractorReference: 'VO01', description: 'Prelims additions', version: 4, status: 'active',
    lines: [
      { id: 'va-1', reference: 'VA-0001', groupLine: 1, costCode: '3380', costCodeId: 'cc-3380', status: 'active', forecastStatus: 'assessed', qsForecast: 2500, contractorValue: null, cumulativeLockedCertification: 0 },
      { id: 'va-2', reference: 'VA-0002', groupLine: 2, costCode: '3410', costCodeId: 'cc-3410', status: 'active', forecastStatus: 'assessed', qsForecast: 5000, contractorValue: null, cumulativeLockedCertification: 0 },
    ],
    currentClaim: null, totals: { lineCount: 2, qsForecast: 7500, qsForecastKnown: 7500, pendingForecastLines: 0, contractorClaim: null, claimAllocated: null, cumulativeCertified: 0 },
  };
  const s19Codes = [{ costCodeId: 'cc-3380', costCode: '3380', description: 'Road Cleaning', onPackageOrder: false }, { costCodeId: 'cc-3410', costCode: '3410', description: 'Skips', onPackageOrder: false }];
  const s19Rows = [
    { variationAccountItemId: 'va-1', previousCertified: 0, authority: { effectiveVoAuthority: 2500 }, assessment: { id: 'a-1', currentAssessment: 1500, decision: 'assessed' } },
    { variationAccountItemId: 'va-2', previousCertified: 0, authority: { effectiveVoAuthority: 5000 }, assessment: null },
  ];

  // Approved certificate usability design (10 Dec 2026): the table's discreet allocation selector opens
  // this form with the chosen alternative method; the contractor breakdown default is entered inline.
  it('opens the in-table group form with an alternative allocation method preselected', async () => {
    mocks.list.mockResolvedValue({ groupingAvailable: true, multiCodeAccount: true, costCodes: s19Codes, groups: [s19] });
    const tableHost = document.createElement('div'); document.body.appendChild(tableHost);
    const props = { certificate: { id: 'cert-2', certificateNumber: 2, status: 'draft' }, groupsInTable: true, formHosts: { s19: tableHost }, certificateRows: s19Rows, onActiveGroupChange: vi.fn(), onChanged: vi.fn() };
    await render(props);
    await render({ ...props, openRequest: { groupId: 's19', basis: 'qs_allocation', nonce: 'open-qs' } });
    await act(async () => { const claim = tableHost.querySelector('[aria-label="Contractor claim"]'); Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(claim, '4000'); claim.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(tableHost.querySelector('[aria-label="Allocation basis"]').value).toBe('qs_allocation');
    expect(mocks.save).not.toHaveBeenCalled();
    tableHost.remove();
  });

  it('Valhalla S0019 Certificate 2: the group entry opens in the Variations table host — one VO01 claim £4,000 allocated 1,500 / 2,500; the saved £1,500 is shown and only the new £2,500 is sent', async () => {
    mocks.list.mockResolvedValue({ groupingAvailable: true, multiCodeAccount: true, costCodes: s19Codes, groups: [s19] });
    mocks.save.mockResolvedValue({ groupId: 's19', groupReference: 'CV-0001', groupVersion: 5, created: false });
    const tableHost = document.createElement('div'); document.body.appendChild(tableHost);
    const active = vi.fn(); const changed = vi.fn();
    const props = { certificate: { id: 'cert-2', certificateNumber: 2, status: 'draft' }, groupsInTable: true, formHosts: { s19: tableHost }, certificateRows: s19Rows, onActiveGroupChange: active, onChanged: changed };
    await render(props);
    expect(tableHost.querySelector('form')).toBeNull();
    // The table's 'Claim and assess CV-0001' action.
    await render({ ...props, openRequest: { groupId: 's19', nonce: 'open-1' } });
    // One editable workflow: the group is not listed again below, and its entry renders in the table host.
    expect(button('Claim / add code')).toBeUndefined();
    expect(host.querySelector('form')).toBeNull();
    const form = tableHost.querySelector('form');
    expect(form?.getAttribute('aria-label')).toBe('Claim and assessment CV-0001');
    expect(form.textContent).toContain('CV-0001 · VO01 · contractor claim and QS assessment');
    expect(active).toHaveBeenLastCalledWith('s19');
    const inTable = label => tableHost.querySelector(`[aria-label="${label}"]`);
    const type = async (label, value) => act(async () => { const input = inTable(label); Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, input.tagName === 'TEXTAREA' ? 'value' : 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
    const typeText = async (label, value) => act(async () => { const input = inTable(label); Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
    // Per line: formal VO authority, previous certification, this certificate and cumulative assessment.
    const table = inTable('Certificate assessment by line');
    expect([...table.querySelectorAll('th')].map(th => th.textContent)).toEqual(['Line', 'Formal VO', 'Previously certified', 'This certificate (£)', 'Cumulative assessment', 'Zero means']);
    expect(table.textContent).toContain('£2,500.00'); expect(table.textContent).toContain('£5,000.00');
    expect(inTable('Assessment VA-0001 · 3380 — Road Cleaning').value).toBe('1500');
    expect(table.textContent).toContain('Saved on this certificate: £1,500.00');
    await type('Contractor claim', '4000');
    await type('Allocated claim VA-0001 · 3380 — Road Cleaning', '1500');
    await type('Allocated claim VA-0002 · 3410 — Skips', '2500');
    await type('Assessment VA-0002 · 3410 — Skips', '2500');
    expect(inTable('Cumulative assessment VA-0002 · 3410 — Skips').textContent).toBe('£2,500.00');
    await typeText('QS assessment basis', 'Skips hired to date');
    const save = [...tableHost.querySelectorAll('button')].find(item => item.textContent === 'Save variation');
    expect(save.disabled).toBe(false);
    await act(async () => { save.click(); });
    expect(mocks.save).toHaveBeenCalledTimes(1);
    const payload = mocks.save.mock.calls[0][0];
    expect(payload).toMatchObject({ groupId: 's19', expectedVersion: 4, claim: { contractorClaim: 4000, certificateId: 'cert-2' }, certificateId: 'cert-2' });
    expect(payload.allocation).toEqual({ basis: 'contractor_breakdown', lines: [{ ref: 'va-1', value: 1500 }, { ref: 'va-2', value: 2500 }] });
    expect(payload.assessments).toEqual([{ ref: 'va-2', currentAssessment: 2500, decision: 'assessed', basis: 'Skips hired to date' }]);
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ groupReference: 'CV-0001' }));
    expect(tableHost.querySelector('form')).toBeNull();
    expect(active).toHaveBeenLastCalledWith(null);
    tableHost.remove();
  });

});
