/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommercialEventDrawer from './CommercialEventDrawer';

// PO-001 Slice 7B: deliberate recovery cost-code selection on a multi-code contractual account.
vi.mock('../auth/BuildLiteAuthProvider', () => ({
  useBuildLitePrincipal: () => ({ roleKey: 'qs', permissions: ['commercial.read', 'ce.create', 'ce.edit', 'ce.submit'] }),
}));

const storeSpy = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock('../commercialEvents/commercialEventStore', async (importOriginal) => ({ ...(await importOriginal()), updateCommercialEventDraft: (...args) => storeSpy.update(...args) }));

const packageUuid = '6068ee46-e3c2-4a10-9da4-1aabd27ed0e0';
const contractOrder = { developmentId: 'dev-1', orderKey: 'dev-1::sup-1::po:S0001', identityBasis: 'contract', packageId: packageUuid, packageUuid, supplierId: 'sup-1', costCode: '5510 — Roads', poNumbers: ['S0001'] };
const codes = [
  { costCodeId: 'c1', code: '5510', label: '5510 — Roads', active: true, orderLine: true },
  { costCodeId: 'c2', code: '5520', label: '5520 — Sewers', active: true, orderLine: true },
];
let host; let root; let fetchMock;
const respond = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const recovery = { id: 'ce-r1', eventNumber: 'CE-0009', status: 'draft', version: 3, eventType: 'contraCharge', category: 'design', responsibility: 'subcontractor', financialTreatment: 'recoverableDeduction', relationshipType: 'recovery', description: 'Sewer damage contra', value: -3000, dateRaised: '2026-12-03', raisedBy: 'QS', packageId: contractOrder.orderKey, packageUuid, costCode: '', costCodeSelection: { provenance: 'packageDefault' }, auditHistory: [] };
const render = (props) => act(async () => { root.render(<CommercialEventDrawer open order={contractOrder} onClose={() => {}} onSaved={() => {}} onEdit={() => {}} {...props} />); for (let i = 0; i < 5; i += 1) await Promise.resolve(); });
const picker = () => [...host.querySelectorAll('label')].find((label) => label.textContent.includes('Recovery cost code (this subcontract account)'))?.querySelector('select');

describe('Commercial Event drawer recovery cost code (multi-code account)', () => {
  beforeEach(() => {
    fetchMock = vi.fn(async (url) => (String(url).includes('/account-cost-codes') ? respond({ contract: true, multiCode: true, codes }) : respond({ items: [] })));
    vi.stubGlobal('fetch', fetchMock);
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

  it('offers only the account codes, with no code assumed, and explains the selection', async () => {
    await render({ mode: 'edit', event: recovery });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes(`/api/packages/${packageUuid}/account-cost-codes`))).toBe(true);
    const select = picker();
    expect(select).toBeTruthy();
    expect(select.value).toBe('');
    expect([...select.options].map((option) => option.textContent)).toEqual(['Select the cost code this recovery belongs to…', '5510 — Roads', '5520 — Sewers']);
    expect(host.textContent).toContain('No code is assumed: the Draft can be saved, but it cannot be submitted for approval until its cost code is selected.');
  });

  it('shows the unconfirmed state for a recovery viewed after submission', async () => {
    await render({ mode: 'view', event: { ...recovery, status: 'approved' } });
    expect(host.textContent).toContain('Recovery cost codeNot confirmed');
    expect(host.textContent).toContain('No cost code was selected before submission');
    act(() => root.unmount()); root = createRoot(host);
    await render({ mode: 'view', event: { ...recovery, status: 'approved', costCode: '5520', costCodeSelection: { provenance: 'explicit', costCodeKey: '5520' } } });
    expect(host.textContent).toContain('Recovery cost code5520 — Sewers');
  });

  it('pre-fills only a confirmed selection, and a single-code account shows no picker', async () => {
    await render({ mode: 'edit', event: { ...recovery, costCode: '5520', costCodeSelection: { provenance: 'explicit', costCodeKey: '5520' } } });
    expect(picker().value).toBe('5520');
    act(() => root.unmount()); root = createRoot(host);
    fetchMock.mockImplementation(async (url) => (String(url).includes('/account-cost-codes') ? respond({ contract: true, multiCode: false, codes: codes.slice(0, 1) }) : respond({ items: [] })));
    await render({ mode: 'edit', event: recovery });
    expect(picker()).toBeUndefined();
  });

  // Product Owner decisions B and C: no submission without a governed code on a multi-code account.
  const submitButton = () => [...host.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Submit');
  it('disables Submit for an unattributed Draft and enables it once a code is confirmed', async () => {
    await render({ mode: 'view', event: recovery });
    expect(submitButton()).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
    expect(host.querySelector('#ce-submit-needs-code')?.textContent).toContain("Select this event's cost code before submitting");
    act(() => root.unmount()); root = createRoot(host);
    await render({ mode: 'view', event: { ...recovery, costCode: '5520', costCodeSelection: { provenance: 'explicit', costCodeKey: '5520' } } });
    expect(submitButton().disabled).toBe(false);
    expect(host.querySelector('#ce-submit-needs-code')).toBeNull();
  });

  it('offers a non-recovery event the development codes, not the narrower account list', async () => {
    const developmentCodes = [...codes, { costCodeId: 'c9', code: '5590', label: '5590 — Fencing', active: true }];
    fetchMock.mockImplementation(async (url) => (String(url).includes('/account-cost-codes') ? respond({ contract: true, multiCode: true, codes, developmentCodes }) : respond({ items: [] })));
    const change = { ...recovery, relationshipType: null, id: 'ce-v1', eventType: 'variation', responsibility: 'employer', financialTreatment: 'contractAmendment', description: 'Instructed change', value: 4000 };
    await render({ mode: 'edit', event: change });
    const select = [...host.querySelectorAll('label')].find((label) => label.textContent.includes('Cost code (company cost codes)'))?.querySelector('select');
    expect(select).toBeTruthy();
    expect(select.value).toBe('');
    expect([...select.options].map((option) => option.textContent)).toEqual(['Select the cost code this event belongs to…', '5510 — Roads', '5520 — Sewers', '5590 — Fencing']);
  });

  it('offers a non-recovery event every active company cost code where the server provides them (PO, 14 Dec 2026)', async () => {
    const variationCodes = [...codes.map((code) => ({ ...code, orderLine: true })), { costCodeId: 'c7', code: '5810', label: '5810 — Traffic management', active: true, orderLine: false }];
    fetchMock.mockImplementation(async (url) => (String(url).includes('/account-cost-codes') ? respond({ contract: true, multiCode: true, codes, developmentCodes: codes, variationCodes }) : respond({ items: [] })));
    const change = { ...recovery, relationshipType: null, id: 'ce-v2', eventType: 'variation', responsibility: 'employer', financialTreatment: 'contractAmendment', description: 'Instructed change', value: 4000 };
    await render({ mode: 'edit', event: change });
    const select = [...host.querySelectorAll('label')].find((label) => label.textContent.includes('Cost code (company cost codes)'))?.querySelector('select');
    expect([...select.options].map((option) => option.textContent)).toContain('5810 — Traffic management');
    act(() => root.unmount()); root = createRoot(host);
    await render({ mode: 'edit', event: recovery });
    const recoverySelect = [...host.querySelectorAll('label')].find((label) => label.textContent.includes('Recovery cost code'))?.querySelector('select');
    expect([...recoverySelect.options].map((option) => option.textContent)).not.toContain('5810 — Traffic management');
  });

  it('lets a Draft recovery be edited to select its code, but not a submitted one', async () => {
    const editDraft = () => [...host.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Edit draft');
    await render({ mode: 'view', event: recovery });
    expect(editDraft()).toBeTruthy();
    act(() => root.unmount()); root = createRoot(host);
    await render({ mode: 'view', event: { ...recovery, status: 'submitted' } });
    expect(editDraft()).toBeUndefined();
  });

  it('edits a Draft recovery as a magnitude and sends the signed value with the selected code', async () => {
    storeSpy.update.mockResolvedValue({ ok: true, event: { ...recovery, costCode: '5520', costCodeSelection: { provenance: 'explicit', costCodeKey: '5520' } } });
    await render({ mode: 'edit', event: recovery });
    const amount = [...host.querySelectorAll('input[type=number]')][0];
    expect(amount.value).toBe('3000');
    await act(async () => { const set = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set; set.call(picker(), '5520'); picker().dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => { [...host.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Update draft').click(); });
    expect(storeSpy.update).toHaveBeenCalledTimes(1);
    const [, id, payload] = storeSpy.update.mock.calls[0];
    expect(id).toBe('ce-r1');
    expect([payload.value, payload.costCode, payload.selectCostCode]).toEqual([-3000, '5520', '5520']);
  });

  it('keeps single-code submission unchanged', async () => {
    fetchMock.mockImplementation(async (url) => (String(url).includes('/account-cost-codes') ? respond({ contract: true, multiCode: false, codes: codes.slice(0, 1) }) : respond({ items: [] })));
    await render({ mode: 'view', event: { ...recovery, costCode: '5510' } });
    expect(submitButton().disabled).toBe(false);
  });
});
