/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ list: vi.fn(), eligible: vi.fn(), allocate: vi.fn(), reverse: vi.fn(), revise: vi.fn(), refresh: vi.fn(), permissions: new Set() }));
vi.mock('../auth/BuildLiteAuthProvider', () => ({ useBuildLitePermission: permission => mocks.permissions.has(permission) }));
vi.mock('../api/variationAccounts', () => ({ getVariationAccountEvidence: async()=>({contractorPositionHistory:[]}), listVariationAccount: mocks.list, listEligibleVariationAuthority: mocks.eligible, allocateVariationAuthority: mocks.allocate, reverseVariationAuthority: mocks.reverse, reviseVariationForecast: mocks.revise }));
vi.mock('../payments/paymentCertificateServerCache', () => ({ refreshCertificatesForPackage: mocks.refresh }));
import PackageVariationAccount from './PackageVariationAccount';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function inputValue(element, value) {
  Object.getOwnPropertyDescriptor(element.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype, 'value').set.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
}

async function render(items, sources = []) {
  mocks.list.mockResolvedValue(items); mocks.eligible.mockResolvedValue(sources); mocks.refresh.mockResolvedValue([]);
  const host = document.createElement('div'); document.body.appendChild(host); const root = createRoot(host);
  await act(async () => root.render(<PackageVariationAccount packageId="pkg" />));
  await act(async () => Promise.resolve());
  if(mocks.permissions.has('variation_account.authority_allocate'))await act(async()=>{for(const details of host.querySelectorAll('details')){details.open=true;details.dispatchEvent(new Event('toggle'));}});
  return { host, root };
}

describe('PackageVariationAccount', () => {
  afterEach(() => { vi.clearAllMocks(); mocks.permissions.clear(); document.body.innerHTML = ''; });
  it('shows forecast, CE/VO authority, remaining exposure and explicit overlap choice', async () => {
    mocks.permissions.add('variation_account.authority_allocate');
    const { host, root } = await render([{ id: 'va1', reference: 'VA-0001', description: 'Drainage changes', qsForecast: 17000, authority: { allocatedCeAuthority: 8000, allocatedVoAuthority: 12000, effectiveRecognisedAuthority: 12000, remainingForecastExposure: 5000, allocations: [{ id: 'a1', sourceType: 'commercial_event', sourceReference: 'CE-1', allocatedAmount: 8000, effectiveAmount: 0, allocationKind: 'authority' }] } }], [{ sourceType: 'variation_order_line', sourceId: 'line1', reference: 'PO/VO-1', availableAmount: 12000 }]);
    expect(host.textContent).toContain('VA-0001'); expect(host.textContent).toContain('£17,000.00'); expect(host.textContent).toContain('£12,000.00'); expect(host.textContent).toContain('£5,000.00'); expect(host.textContent).toContain('Additional authority'); expect(host.textContent).toContain('Replaces existing authority');
    expect(host.querySelector('table').textContent).toContain('Contractor stated value');
    expect(host.textContent).not.toContain('never infers overlap');
    await act(async () => root.unmount());
  });
  it('seeds an exact predecessor amount and prevents wheel increments on money inputs', async () => {
    mocks.permissions.add('variation_account.authority_allocate');
    const { host, root } = await render([{ id: 'va1', reference: 'VA-0001', description: 'Drainage', qsForecast: 17000, authority: { allocations: [{ id: 'ce-allocation', sourceType: 'commercial_event', sourceReference: 'CE-0010', allocatedAmount: 8000, effectiveAmount: 8000, allocationKind: 'authority' }] } }], [{ sourceType: 'variation_order_line', sourceId: 'vo-line', reference: 'S0028/VO-0001', availableAmount: 12000 }]);
    const selects = host.querySelectorAll('select');
    await act(async () => { selects[1].value = 'replaces'; selects[1].dispatchEvent(new Event('change', { bubbles: true })); });
    const predecessor = host.querySelectorAll('select')[2];
    await act(async () => { predecessor.value = 'ce-allocation'; predecessor.dispatchEvent(new Event('change', { bubbles: true })); });
    const amount = Array.from(host.querySelectorAll('input[type="number"]')).at(-1);
    expect(amount.value).toBe('8000.00');
    amount.focus();
    await act(async () => amount.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 100 })));
    expect(document.activeElement).not.toBe(amount); expect(amount.value).toBe('8000.00');
    await act(async () => root.unmount());
  });
  it('surfaces a forecast-below-authority exception', async () => {
    const { host, root } = await render([{ id: 'va2', reference: 'VA-0002', description: 'Exposure', qsForecast: 7000, authority: { effectiveRecognisedAuthority: 8000, remainingForecastExposure: 0, forecastBelowAuthority: true, exception: 'QS Forecast is below effective recognised authority by £1000.00.', allocations: [] } }]);
    expect(host.querySelector('[role="alert"]').textContent).toContain('below effective recognised authority');
    await act(async () => root.unmount());
  });

  it('shows fully instructed authority without manufacturing a QS forecast', async () => {
    const { host, root } = await render([{ id: 'va3', reference: 'VA-0003', description: 'Fully instructed scope', qsForecast: null, forecastStatus: 'pending', exposureClassification: 'fully_instructed', authority: { effectiveRecognisedAuthority: 750, remainingForecastExposure: null, allocations: [] } }]);
    await act(async()=>{const details=host.querySelector('details');details.open=true;details.dispatchEvent(new Event('toggle'));});
    expect(host.textContent).toContain('Fully instructed — no additional forecast');
    expect(host.textContent).toContain('Remaining forecast exposure£0.00');
    expect(host.textContent).not.toContain('Forecast required');
    await act(async () => root.unmount());
  });

  it('refreshes the package certificate cache before publishing an authority allocation change', async () => {
    mocks.permissions.add('variation_account.authority_allocate');
    const before = { id: 'va1', reference: 'VA-0001', description: 'Roof variation', qsForecast: 7000, status: 'active', authority: { effectiveRecognisedAuthority: 0, remainingForecastExposure: 7000, allocations: [] } };
    const after = { ...before, authority: { allocatedCeAuthority: 7000, effectiveRecognisedAuthority: 7000, remainingForecastExposure: 0, allocations: [{ id: 'ce-a1', sourceType: 'commercial_event', sourceReference: 'CE-HG009', allocatedAmount: 7000, effectiveAmount: 7000, allocationKind: 'authority' }] } };
    let cachedCertificate = { sourceAuthority: { unapprovedCertifiedGross: 4000 } };
    const stage = document.createElement('div');
    const onChanged = () => { stage.textContent = cachedCertificate.sourceAuthority.unapprovedCertifiedGross ? 'Unapproved variation assessment £4,000' : 'Approved CE £7,000 — no unapproved warning'; };
    window.addEventListener('buildlite:commercial-changed', onChanged);
    mocks.allocate.mockResolvedValue({ ok: true });
    mocks.list.mockResolvedValueOnce([before]).mockResolvedValueOnce([after]);
    mocks.eligible.mockResolvedValue([{ sourceType: 'commercial_event', sourceId: 'ce9', reference: 'CE-HG009', availableAmount: 8000 }]);
    const { host, root } = await render([before], [{ sourceType: 'commercial_event', sourceId: 'ce9', reference: 'CE-HG009', availableAmount: 8000 }]);
    mocks.refresh.mockImplementation(async packageId => {
      expect(packageId).toBe('pkg');
      cachedCertificate = { sourceAuthority: { unapprovedCertifiedGross: 0 } };
      return [cachedCertificate];
    });
    const selects = host.querySelectorAll('select');
    const inputs = Array.from(host.querySelectorAll('input,textarea'));
    await act(async () => {
      selects[0].value = 'commercial_event|ce9'; selects[0].dispatchEvent(new Event('change', { bubbles: true }));
      inputValue(inputs[0], '7000'); inputValue(inputs.at(-1), 'Allocate approved authority');
    });
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Link authority').click());
    expect(mocks.allocate).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(stage.textContent).toBe('Approved CE £7,000 — no unapproved warning');
    expect(host.textContent).toContain('CE-HG009');
    expect(host.textContent).toContain('£7,000.00');
    window.removeEventListener('buildlite:commercial-changed', onChanged);
    await act(async () => root.unmount());
  });

  it('surfaces certificate refresh failure without publishing a successful authority change', async () => {
    mocks.permissions.add('variation_account.authority_allocate');
    const changed = vi.fn(); window.addEventListener('buildlite:commercial-changed', changed);
    const item = { id: 'va1', reference: 'VA-0001', description: 'Roof variation', qsForecast: 7000, status: 'active', authority: { allocations: [] } };
    const { host, root } = await render([item], [{ sourceType: 'commercial_event', sourceId: 'ce9', reference: 'CE-HG009', availableAmount: 8000 }]);
    mocks.allocate.mockResolvedValue({ ok: true }); mocks.refresh.mockRejectedValue(new Error('Certificate refresh failed'));
    const selects = host.querySelectorAll('select'), inputs = Array.from(host.querySelectorAll('input,textarea'));
    await act(async () => { selects[0].value = 'commercial_event|ce9'; selects[0].dispatchEvent(new Event('change', { bubbles: true })); inputValue(inputs[0], '7000'); inputValue(inputs.at(-1), 'Allocate approved authority'); });
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Link authority').click());
    expect(mocks.allocate).toHaveBeenCalledTimes(1);
    expect(mocks.list).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]').textContent).toContain('Certificate refresh failed');
    window.removeEventListener('buildlite:commercial-changed', changed);
    await act(async () => root.unmount());
  });

  it('does not refresh or duplicate a failed authority allocation', async () => {
    mocks.permissions.add('variation_account.authority_allocate');
    const item = { id: 'va1', reference: 'VA-0001', description: 'Roof variation', qsForecast: 7000, status: 'active', authority: { allocations: [] } };
    const { host, root } = await render([item], [{ sourceType: 'commercial_event', sourceId: 'ce9', reference: 'CE-HG009', availableAmount: 8000 }]);
    mocks.allocate.mockRejectedValue(new Error('Allocation rejected'));
    const selects = host.querySelectorAll('select'), inputs = Array.from(host.querySelectorAll('input,textarea'));
    await act(async () => { selects[0].value = 'commercial_event|ce9'; selects[0].dispatchEvent(new Event('change', { bubbles: true })); inputValue(inputs[0], '7000'); inputValue(inputs.at(-1), 'Allocate approved authority'); });
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Link authority').click());
    expect(mocks.allocate).toHaveBeenCalledTimes(1); expect(mocks.refresh).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]').textContent).toContain('Allocation rejected');
    await act(async () => root.unmount());
  });

  it('refreshes dependent certificates once after an authority reversal', async () => {
    mocks.permissions.add('variation_account.authority_allocate');
    vi.spyOn(window, 'prompt').mockReturnValue('Authority withdrawn');
    const item = { id: 'va1', reference: 'VA-0001', description: 'Roof variation', qsForecast: 7000, status: 'active', authority: { allocations: [{ id: 'a1', sourceType: 'commercial_event', sourceReference: 'CE-HG009', allocatedAmount: 7000, effectiveAmount: 7000, allocationKind: 'authority' }] } };
    const { host, root } = await render([item]); mocks.reverse.mockResolvedValue({ ok: true });
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Reverse').click());
    expect(mocks.reverse).toHaveBeenCalledWith('va1', 'a1', 'Authority withdrawn');
    expect(mocks.reverse).toHaveBeenCalledTimes(1); expect(mocks.refresh).toHaveBeenCalledTimes(1);
    window.prompt.mockRestore();
    await act(async () => root.unmount());
  });

  it('shows forecast revision only for authorised active items', async () => {
    mocks.permissions.add('variation_account.forecast_edit');
    const active = { id: 'va-active', reference: 'VA-0001', description: 'Active', qsForecast: 17000, status: 'active', version: 4, authority: {} };
    const resolved = { ...active, id: 'va-resolved', reference: 'VA-0002', status: 'resolved' };
    const withdrawn = { ...active, id: 'va-withdrawn', reference: 'VA-0003', status: 'withdrawn' };
    const { host, root } = await render([active, resolved, withdrawn]);
    expect(Array.from(host.querySelectorAll('button')).filter(button => button.textContent === 'Revise Forecast')).toHaveLength(1);
    await act(async () => root.unmount());

    mocks.permissions.clear();
    const denied = await render([active]);
    expect(denied.host.textContent).not.toContain('Revise Forecast');
    await act(async () => denied.root.unmount());
  });

  it('submits the revised forecast, version and mandatory reason, then reloads authoritative state', async () => {
    const commercialChanged = vi.fn();
    window.addEventListener('buildlite:commercial-changed', commercialChanged);
    mocks.permissions.add('variation_account.forecast_edit');
    const item = { id: 'va1', reference: 'VA-0001', description: 'Drainage', qsForecast: 17000, status: 'active', version: 4, authority: {} };
    const { host, root } = await render([item]);
    await act(async () => host.querySelector('button').click());
    const amount = host.querySelector('input[type="number"]');
    const reason = host.querySelector('input[aria-label$="forecast revision reason"]');
    expect(amount.value).toBe('17000');
    expect(Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Save revised forecast').disabled).toBe(true);
    await act(async () => {
      inputValue(amount, '18000');
      inputValue(reason, 'Updated risk assessment');
    });
    mocks.revise.mockResolvedValue({ ...item, qsForecast: 18000, version: 5 });
    mocks.list.mockResolvedValue([{ ...item, qsForecast: 18000, version: 5 }]);
    const save = Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Save revised forecast');
    await act(async () => save.click());
    expect(mocks.revise).toHaveBeenCalledWith('va1', { version: 4, qsForecast: 18000, reason: 'Updated risk assessment' });
    expect(mocks.list).toHaveBeenCalledTimes(2);
    expect(commercialChanged).toHaveBeenCalledTimes(1);
    expect(commercialChanged.mock.calls[0][0].detail).toMatchObject({ source: 'variation_account_forecast', variationAccountItemId: 'va1' });
    expect(host.textContent).toContain('£18,000.00');
    expect(host.querySelector('input[aria-label$="forecast revision reason"]')).toBeNull();
    window.removeEventListener('buildlite:commercial-changed', commercialChanged);
    await act(async () => root.unmount());
  });

  it('accepts a signed forecast value', async () => {
    mocks.permissions.add('variation_account.forecast_edit');
    const item = { id: 'va1', reference: 'VA-0001', description: 'Credit', qsForecast: 100, status: 'active', version: 2, authority: {} };
    const { host, root } = await render([item]);
    await act(async () => host.querySelector('button').click());
    await act(async () => {
      inputValue(host.querySelector('input[type="number"]'), '-125.25');
      inputValue(host.querySelector('input[aria-label$="forecast revision reason"]'), 'Credit reassessment');
    });
    mocks.revise.mockResolvedValue({ ...item, qsForecast: -125.25, version: 3 });
    mocks.list.mockResolvedValue([{ ...item, qsForecast: -125.25, version: 3 }]);
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Save revised forecast').click());
    expect(mocks.revise).toHaveBeenCalledWith('va1', { version: 2, qsForecast: -125.25, reason: 'Credit reassessment' });
    await act(async () => root.unmount());
  });

  it('keeps the editor open and shows an optimistic-version conflict', async () => {
    mocks.permissions.add('variation_account.forecast_edit');
    const item = { id: 'va1', reference: 'VA-0001', description: 'Drainage', qsForecast: 17000, status: 'active', version: 4, authority: {} };
    const { host, root } = await render([item]);
    await act(async () => host.querySelector('button').click());
    const amount = host.querySelector('input[type="number"]');
    const reason = host.querySelector('input[aria-label$="forecast revision reason"]');
    await act(async () => {
      inputValue(amount, '18000');
      inputValue(reason, 'Reassessed');
    });
    mocks.revise.mockRejectedValue(new Error('Variation Account item changed elsewhere. Refresh and retry.'));
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Save revised forecast').click());
    expect(host.querySelector('[role="alert"]').textContent).toContain('changed elsewhere');
    expect(host.querySelector('input[aria-label$="forecast revision reason"]')).not.toBeNull();
    expect(mocks.list).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});
