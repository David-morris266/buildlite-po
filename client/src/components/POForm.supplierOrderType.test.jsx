// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const poFormCss = readFileSync(path.resolve(process.cwd(), 'src/components/POForm.css'), 'utf8');

const mocks = vi.hoisted(() => ({
  savePO: vi.fn(),
  requestApproval: vi.fn(),
  supplier: null,
  activation: { enabled: false },
  packages: [],
  developmentCodes: vi.fn(async () => [
    { costCodeId: 'cc-5590', code: '5590', label: '5590 — Attenuation', sources: ['cvr_membership'] },
    { costCodeId: 'cc-5571', code: '5571', label: '5571 — Groundworks — Drainage', sources: ['development_budget'] },
    { costCodeId: 'cc-1100', code: '1100', label: '1100 — Prelims', sources: ['development_order'] },
  ]),
}));

// PO-001 Slice 7A: contractual account choice (activation off by default, as in hosted operation).
vi.mock('../api/packages', () => ({
  getContractActivation: vi.fn(async () => mocks.activation),
  listPackagesForDevelopment: vi.fn(async () => mocks.packages),
  getDevelopmentEstablishedCostCodes: (...args) => mocks.developmentCodes(...args),
}));

vi.mock('../api', () => ({
  savePO: mocks.savePO,
  updatePO: vi.fn(),
  requestApproval: mocks.requestApproval,
  getActiveBrand: vi.fn().mockResolvedValue(null),
  listSuppliers: vi.fn(async () => mocks.supplier ? [mocks.supplier] : []),
}));

vi.mock('../developments/developmentStore', () => ({
  ensureDevelopmentsReady: vi.fn().mockResolvedValue(undefined),
  listDevelopments: () => [{ id: 'dev-consultant-test', jobNumber: 'DEV-TEST', developmentName: 'Consultant Test Development' }],
}));

vi.mock('./DevelopmentSelect', () => ({
  default: ({ onChange }) => <button type="button" onClick={() => onChange('dev-consultant-test')}>Choose development</button>,
  DevelopmentSelectEmptyState: () => null,
}));

vi.mock('./DevelopmentSummaryCard', () => ({ default: () => <div>Development selected</div> }));

vi.mock('./CostCodeSelect', () => ({
  // Header picker (showLabel default) chooses 1100; a per-line picker chooses a label-form code.
  default: ({ onChange, showLabel = true, options = null, priorityCodes = null, inputLabel = '', ...rest }) => (showLabel
    ? <button type="button" onClick={() => onChange('1100')}>Choose Cost Code</button>
    : <button type="button" aria-label={inputLabel} data-options={JSON.stringify(options)} data-gating={JSON.stringify(Object.keys(rest).filter((key) => key !== 'value' && key !== 'onChange'))} data-priority={JSON.stringify(priorityCodes)} onClick={() => onChange('5571 — Groundworks — Drainage')}>Choose line code</button>),
}));

vi.mock('./SupplierSelect', async () => {
  const { getSuggestedOrderTypeForSupplier } = await import('../suppliers/supplierTypes');
  return {
    default: ({ onChange, onSelectFull, onSuggestedOrderType }) => (
      <button
        type="button"
        onClick={() => {
          const supplier = mocks.supplier;
          onChange({ id: supplier.id, name: supplier.name });
          onSelectFull(supplier);
          onSuggestedOrderType(getSuggestedOrderTypeForSupplier(supplier));
        }}
      >Choose supplier</button>
    ),
  };
});

vi.mock('../commercial/commercialEvents', () => ({ notifyCommercialChanged: vi.fn() }));
vi.mock('../developments/poDevelopmentRefStore', () => ({ savePoDevelopmentRef: vi.fn() }));
vi.mock('../admin/masterDataEvents', () => ({ subscribeMasterDataChanged: () => () => {} }));
vi.mock('../navigation/navigationBuilders', () => ({
  buildProcurementCreateNavigation: () => ({ breadcrumbs: [], contextLabel: '' }),
  buildProcurementEditNavigation: () => ({ breadcrumbs: [], contextLabel: '' }),
}));
vi.mock('./POSaveJourneyPanel', () => ({ default: () => null }));
vi.mock('./POPageHeader', () => ({ default: () => null }));

import POForm from './POForm';

const setValue = (element, value) => {
  const prototype = element instanceof HTMLSelectElement
    ? HTMLSelectElement.prototype
    : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('input', { bubbles: true }));
};

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('PO supplier classification and order type', () => {
  let container;
  let root;

  beforeEach(async () => {
    mocks.savePO.mockReset().mockResolvedValue({ poNumber: 'M-TEST-1' });
    mocks.requestApproval.mockReset().mockResolvedValue({ poNumber: 'M-TEST-1' });
    mocks.activation = { enabled: false };
    mocks.packages = [];
    mocks.supplier = {
      id: 'supplier-consultant',
      name: 'Test Architects Ltd',
      supplierType: 'consultant',
      approvedSupplier: true,
      approvalStatus: 'approved',
    };
    window.scrollTo = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<POForm />));
    await settle();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  function button(label) {
    return [...container.querySelectorAll('button')].find((item) => item.textContent.includes(label));
  }

  async function completeRequiredFields(orderType = 'M', expectedSuggestion = 'S') {
    await act(async () => button('Choose supplier').click());
    const orderTypeSelect = [...container.querySelectorAll('select')]
      .find((select) => [...select.options].some((option) => option.textContent === 'Materials'));
    expect(orderTypeSelect.value).toBe(expectedSuggestion);
    await act(async () => setValue(orderTypeSelect, orderType));
    await act(async () => button('Choose development').click());
    await act(async () => button('Choose Cost Code').click());
    const description = container.querySelector('input[placeholder="e.g. C30 concrete"]');
    await act(async () => setValue(description, 'Professional services'));
    return orderTypeSelect;
  }

  it('suggests Subcontract for a consultant but permits a Materials draft', async () => {
    const orderTypeSelect = await completeRequiredFields('M');
    expect([...orderTypeSelect.options].map((option) => option.value)).toEqual(['M', 'S', 'P']);
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    expect(mocks.savePO).toHaveBeenCalledWith(expect.objectContaining({ type: 'M', supplierId: 'supplier-consultant' }));
  });

  it('allows an approved consultant Materials order to enter approval', async () => {
    await completeRequiredFields('M');
    await act(async () => {
      button('Save & Send for Approval').click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mocks.savePO).toHaveBeenCalledWith(expect.objectContaining({ type: 'M' }));
    expect(mocks.requestApproval).toHaveBeenCalledWith('M-TEST-1', expect.any(Object));
  });

  it('keeps pending consultant supplier approval as the send gate', async () => {
    mocks.supplier = { ...mocks.supplier, approvedSupplier: false, approvalStatus: 'pending' };
    await completeRequiredFields('M');
    await act(async () => {
      button('Save & Send for Approval').click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mocks.savePO).toHaveBeenCalledWith(expect.objectContaining({ type: 'M' }));
    expect(mocks.requestApproval).not.toHaveBeenCalled();
  });

  it.each(['S', 'P'])('permits a consultant to deliberately select %s', async (orderType) => {
    await completeRequiredFields(orderType);
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    expect(mocks.savePO).toHaveBeenCalledWith(expect.objectContaining({ type: orderType }));
  });

  it('does not force another supplier classification to its suggested order type', async () => {
    mocks.supplier = {
      ...mocks.supplier,
      id: 'supplier-utility',
      supplierType: 'utility',
    };
    await completeRequiredFields('P', 'M');
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    expect(mocks.savePO).toHaveBeenCalledWith(expect.objectContaining({ type: 'P' }));
  });

  it('uses a dedicated accessible green action style for Save & Send', () => {
    const send = button('Save & Send for Approval');
    expect(send.classList.contains('po-form-action--send')).toBe(true);
    expect(send.classList.contains('secondary')).toBe(false);
    expect(poFormCss).toContain('.po-form-container .po-form-action--send:hover:not(:disabled)');
    expect(poFormCss).toContain('.po-form-container .po-form-action--send:focus-visible');
    expect(poFormCss).toContain('.po-form-container .po-form-action--send:active:not(:disabled)');
    expect(poFormCss).toContain('.po-form-container .po-form-action--send:disabled');
  });
  // ---------------------------------------------------------------- PO-001 Slice 7A account choice
  const account = (overrides = {}) => ({
    id: 'pkg-gw', identityBasis: 'contract', supplierId: 'supplier-consultant', contractAccountState: 'open', governingPoNumber: 'S0042',
    contractAccount: { orderedValue: 2000000, costCodes: [{ costCode: '5510' }, { costCode: '5580' }] },
    governingTerms: { version: { familyName: 'Groundworks terms', revisionNumber: 3 } }, ...overrides,
  });
  const choose = (label) => [...container.querySelectorAll('label')].find((item) => item.textContent.includes(label)).querySelector('input');
  async function sendSubcontract() {
    await act(async () => {
      button('Save & Send for Approval').click();
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it('Slice 7A: with contractual packages not activated, a subcontract order shows no account choice and sends no join', async () => {
    await completeRequiredFields('S');
    await settle();
    expect(container.querySelector('[aria-label="Subcontract account"]')).toBeNull();
    await sendSubcontract();
    expect(mocks.requestApproval).toHaveBeenCalledTimes(1);
    expect(mocks.requestApproval.mock.calls[0][1].contractPackage).toBeUndefined();
  });

  it('Slice 7A: a new subcontract account is the default; joining is a deliberate choice of account and reason sent to the server for decision at approval', async () => {
    mocks.activation = { enabled: true };
    mocks.packages = [account(), account({ id: 'pkg-other-supplier', supplierId: 'someone-else' }), account({ id: 'pkg-closed', contractAccountState: 'closed' })];
    await completeRequiredFields('S');
    await settle();
    const fieldset = container.querySelector('[aria-label="Subcontract account"]');
    expect(fieldset).not.toBeNull();
    expect(choose('Establish a new subcontract account').checked).toBe(true);
    await act(async () => choose('Add this order to an existing subcontract account').click());
    const select = container.querySelector('[aria-label="Subcontract account to join"]');
    expect([...select.options].map((option) => option.value)).toEqual(['', 'pkg-gw']);
    expect(select.options[1].textContent).toContain('S0042 · 5510, 5580');

    // Incomplete join: nothing is sent.
    await sendSubcontract();
    expect(mocks.requestApproval).not.toHaveBeenCalled();

    await act(async () => setValue(select, 'pkg-gw'));
    expect(container.textContent).toContain('governed by S0042 on Groundworks terms — revision 3');
    const reason = container.querySelector('[aria-label="Reason for joining the subcontract account"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(reason, 'Additional groundworks under the same subcontract');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await sendSubcontract();
    expect(mocks.requestApproval).toHaveBeenCalledTimes(1);
    expect(mocks.requestApproval.mock.calls[0][1].contractPackage).toEqual({ joinPackageId: 'pkg-gw', reason: 'Additional groundworks under the same subcontract' });
  });

  it('Slice 7A: an order stays single-code by default — every line carries the header code', async () => {
    await completeRequiredFields('S');
    expect(container.querySelector('.po-line-code')).toBeNull();
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    expect(mocks.savePO.mock.calls[0][0].items.map((item) => item.costCode)).toEqual(['1100']);
  });

  // PO closeout 7 Dec: Multiple cost codes are offered only on a contractual subcontract order, so
  // these tests remount the form with contractual accounts active (read once on mount).
  async function contractual() {
    mocks.activation = { enabled: true };
    act(() => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<POForm />));
    await settle();
  }
  const radio = (label) => [...container.querySelectorAll('.po-allocation-mode label')].find((node) => node.textContent.trim() === label).querySelector('input');
  const amounts = (idx, qty, rate) => {
    const row = container.querySelectorAll('.po-lines-table tbody tr')[idx];
    const inputs = row.querySelectorAll('input[inputmode="decimal"]');
    setValue(inputs[0], qty);
    setValue(inputs[1], rate);
  };

  it('UAT 7 Dec: Order Details offers an explicit Single / Multiple cost code choice; single shows the header picker only', async () => {
    await contractual();
    await completeRequiredFields('S');
    const group = container.querySelector('[aria-label="Cost code allocation"]');
    expect(group.textContent).toContain('Single cost code');
    expect(group.textContent).toContain('Multiple cost codes');
    expect(radio('Single cost code').checked).toBe(true);
    expect(button('Choose Cost Code')).toBeTruthy();
    expect(container.querySelector('.po-line-code')).toBeNull();
    // The old inconspicuous toolbar toggle has gone.
    expect([...container.querySelectorAll('button')].some((node) => /Split across cost codes/.test(node.textContent))).toBe(false);

    await act(async () => radio('Multiple cost codes').click());
    expect(radio('Multiple cost codes').checked).toBe(true);
    expect(button('Choose Cost Code')).toBeUndefined();
    expect(container.querySelectorAll('.po-line-code')).toHaveLength(1);
    expect(container.querySelector('[data-testid="po-split-hint"]').textContent).toContain('Each line has its own cost code');
  });

  it('UAT 7 Dec: switching to Multiple keeps descriptions, quantities and rates and puts every line on the order code; each line can then take its own code', async () => {
    await contractual();
    await completeRequiredFields('S');
    await act(async () => amounts(0, '1', '60000'));
    await act(async () => button('+ Add Line').click());
    await act(async () => setValue(container.querySelectorAll('input[placeholder="e.g. C30 concrete"]')[1], 'Drainage runs'));
    await act(async () => amounts(1, '1', '15000'));
    await act(async () => radio('Multiple cost codes').click());
    await settle();
    expect(container.querySelectorAll('.po-line-code')).toHaveLength(2);
    expect(container.querySelectorAll('input[placeholder="e.g. C30 concrete"]')[1].value).toBe('Drainage runs');
    let subtotals = container.querySelector('[aria-label="Subtotals by cost code"]');
    expect(subtotals.textContent).toContain('1100£75,000.00');
    await act(async () => container.querySelector('[data-testid="po-line-cost-code-1"] button').click());
    subtotals = container.querySelector('[aria-label="Subtotals by cost code"]');
    expect(subtotals.textContent).toContain('1100£60,000.00');
    expect(subtotals.textContent).toContain('5571 — Groundworks — Drainage£15,000.00');
    expect(subtotals.textContent).toContain('Total£75,000.00');

    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    const body = mocks.savePO.mock.calls[0][0];
    expect(body.costRef.costCode).toBe('1100');
    expect(body.items.map((item) => [item.description, item.costCode, item.amount])).toEqual([
      [expect.any(String), '1100', 60000],
      ['Drainage runs', '5571 — Groundworks — Drainage', 15000],
    ]);
    expect(body.amount).toBe(75000);
  });

  it('PO decision 7 Dec: line pickers offer the whole company master (no development budget, CVR or order prerequisite)', async () => {
    await contractual();
    mocks.developmentCodes.mockClear();
    await completeRequiredFields('S');
    await act(async () => radio('Multiple cost codes').click());
    await settle();
    expect(mocks.developmentCodes).not.toHaveBeenCalled();
    const picker = container.querySelector('[data-testid="po-line-cost-code-0"] button');
    expect(JSON.parse(picker.getAttribute('data-options'))).toBeNull();
    expect(JSON.parse(picker.getAttribute('data-gating'))).toEqual([]);
    expect(picker.getAttribute('aria-label')).toBe('Cost code for line 1');
    expect(JSON.parse(picker.getAttribute('data-priority'))).toEqual(['1100']);
    expect(container.querySelector('[data-testid="po-split-hint"]').textContent).not.toMatch(/CVR|onboarding|established/);
  });

  it('UAT 7 Dec: a new line in Multiple mode must be given a cost code before saving', async () => {
    await contractual();
    await completeRequiredFields('S');
    await act(async () => radio('Multiple cost codes').click());
    await act(async () => button('+ Add Line').click());
    await act(async () => setValue(container.querySelectorAll('input[placeholder="e.g. C30 concrete"]')[1], 'Extra item'));
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    expect(mocks.savePO).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Choose a cost code for every line.');
  });

  it('UAT 7 Dec: Multiple → Single is refused while lines use different codes (no value moves silently), and keeps the one code when they agree', async () => {
    await contractual();
    await completeRequiredFields('S');
    await act(async () => amounts(0, '1', '100'));
    await act(async () => button('+ Add Line').click());
    await act(async () => setValue(container.querySelectorAll('input[placeholder="e.g. C30 concrete"]')[1], 'Second'));
    await act(async () => amounts(1, '1', '50'));
    await act(async () => radio('Multiple cost codes').click());
    await act(async () => container.querySelector('[data-testid="po-line-cost-code-1"] button').click());
    await act(async () => radio('Single cost code').click());
    expect(radio('Multiple cost codes').checked).toBe(true);
    expect(container.querySelector('[role="alert"]').textContent).toContain('more than one cost code');

    await act(async () => container.querySelector('[data-testid="po-line-cost-code-0"] button').click());
    await act(async () => radio('Single cost code').click());
    expect(radio('Single cost code').checked).toBe(true);
    expect(container.querySelector('.po-line-code')).toBeNull();
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    const body = mocks.savePO.mock.calls[0][0];
    expect(body.costRef.costCode).toBe('5571 — Groundworks — Drainage');
    expect(body.items.map((item) => [item.costCode, item.amount])).toEqual([['5571 — Groundworks — Drainage', 100], ['5571 — Groundworks — Drainage', 50]]);
  });

  it('UAT 7 Dec: when no line keeps the carried order code, the first line\'s code becomes the order code', async () => {
    await contractual();
    await completeRequiredFields('S');
    await act(async () => radio('Multiple cost codes').click());
    await act(async () => container.querySelector('[data-testid="po-line-cost-code-0"] button').click());
    await act(async () => {
      button('Save Draft').click();
      await Promise.resolve();
    });
    const body = mocks.savePO.mock.calls[0][0];
    expect(body.costRef.costCode).toBe('5571 — Groundworks — Drainage');
    expect(body.items.map((item) => item.costCode)).toEqual(['5571 — Groundworks — Drainage']);
  });

  it('Slice 7A: a materials order never offers or sends a subcontract account choice', async () => {
    mocks.activation = { enabled: true };
    mocks.packages = [account()];
    await completeRequiredFields('M');
    await settle();
    expect(container.querySelector('[aria-label="Subcontract account"]')).toBeNull();
    await sendSubcontract();
    expect(mocks.requestApproval.mock.calls[0][1].contractPackage).toBeUndefined();
  });

  it('PO closeout 7 Dec: Multiple cost codes are not offered for materials, plant, or subcontract orders while contractual accounts are off', async () => {
    await completeRequiredFields('S');
    expect(container.querySelector('[aria-label="Cost code allocation"]')).toBeNull();
    expect(button('Choose Cost Code')).toBeTruthy();
    // S0019 UAT: the absent choice is explained, with where activation is managed.
    expect(container.querySelector('[data-testid="po-multiple-activation-note"]').textContent)
      .toMatch(/Multiple cost codes are available on subcontract orders when contractual subcontract accounts are\s+active \(Administration → Company → Subcontract Accounts\)/);
    for (const orderType of ['M', 'P']) {
      await contractual();
      const select = await completeRequiredFields(orderType);
      expect(select.value).toBe(orderType);
      expect(container.querySelector('[aria-label="Cost code allocation"]')).toBeNull();
      expect(container.querySelector('.po-line-code')).toBeNull();
      expect(container.querySelector('[data-testid="po-multiple-activation-note"]')).toBeNull();
    }
    await contractual();
    await completeRequiredFields('S');
    expect(radio('Multiple cost codes').disabled).toBe(false);
    expect(container.querySelector('[data-testid="po-multiple-activation-note"]')).toBeNull();
  });

  it('PO closeout 7 Dec: an order already split on an unsupported type is never collapsed silently; it must be made single before saving', async () => {
    await contractual();
    const select = await completeRequiredFields('S');
    await act(async () => amounts(0, '1', '60000'));
    await act(async () => button('+ Add Line').click());
    await act(async () => setValue(container.querySelectorAll('input[placeholder="e.g. C30 concrete"]')[1], 'Drainage runs'));
    await act(async () => amounts(1, '1', '15000'));
    await act(async () => radio('Multiple cost codes').click());
    await act(async () => container.querySelector('[data-testid="po-line-cost-code-1"] button').click());
    await act(async () => setValue(select, 'M'));
    // The split stays visible, with its codes, and the user is told why it cannot be saved.
    expect(radio('Multiple cost codes').checked).toBe(true);
    expect(radio('Multiple cost codes').disabled).toBe(true);
    expect(container.querySelector('[data-testid="po-multiple-unsupported"]').textContent).toContain('only on contractual subcontract orders');
    expect(container.querySelector('[aria-label="Subtotals by cost code"]').textContent).toContain('5571 — Groundworks — Drainage£15,000.00');
    await act(async () => { button('Save Draft').click(); await Promise.resolve(); });
    expect(mocks.savePO).not.toHaveBeenCalled();
    // Single is refused while the lines differ, so no value moves between codes without a deliberate edit.
    await act(async () => radio('Single cost code').click());
    expect(radio('Multiple cost codes').checked).toBe(true);
    expect(container.textContent).toContain('These lines use more than one cost code');
  });
});
