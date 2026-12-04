/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ add: vi.fn(), list: vi.fn() }));
vi.mock('../api/paymentApplications', () => ({ recordApplicationVariationLine: mocks.add, listApplicationVariations: mocks.list }));
import ApplicationVariationLineEntry, { applicationLineStatus } from './ApplicationVariationLineEntry';

let container; let root;
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
const inputs = () => [...container.querySelectorAll('input')];
const type = (input, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const record = () => act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Record application variation').click());
const props = { packageId: 'pkg-1', certificate: { id: 'cert-1' }, application: { id: 'app-1', revisionNumber: 1 } };

describe('PO-001 Slice 7B application variation entry in the Draft certificate', () => {
  beforeEach(() => {
    container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
    window.sessionStorage.clear();
    mocks.add.mockReset(); mocks.list.mockReset().mockResolvedValue([]);
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); });

  it('reports each line as awaiting, matched or grouped', () => {
    expect(applicationLineStatus({})).toBe('Awaiting reconciliation');
    expect(applicationLineStatus({ matchedVariation: { reference: 'VA-0003' } })).toBe('Matched to VA-0003');
    expect(applicationLineStatus({ reconciliationState: 'grouped', groupedVariation: { groupReference: 'CV-0001', claimSequence: 2 } })).toBe('Grouped into CV-0001 (claim 2)');
  });

  it('records reference, description and cumulative claim with the derived current claim, once', async () => {
    let resolve;
    mocks.add.mockImplementation(() => new Promise((r) => { resolve = r; }));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} onRecorded={vi.fn()} />)); await settle();
    const [ref, description, cumulative, previous] = inputs();
    await type(ref, 'CV27'); await type(description, 'Road and drainage diversion'); await type(cumulative, '18500'); await type(previous, '0');
    expect(container.textContent).toContain('£18,500.00');
    await record();
    const saving = container.querySelector('button');
    expect(saving.textContent).toBe('Recording…');
    expect(saving.disabled).toBe(true);
    await act(async () => saving.click()); // a second click while saving records nothing more
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenCalledWith('pkg-1', 'app-1', { requestId: expect.stringMatching(/^[0-9a-f-]{36}$/), contractorReference: 'CV27', description: 'Road and drainage diversion', contractorValue: 18500, previousClaim: 0, currentClaim: 18500, cumulativeClaim: 18500 });
    mocks.list.mockResolvedValue([{ id: 'l1', contractorReference: 'CV27', description: 'Road and drainage diversion', cumulativeClaim: 18500, currentClaim: 18500 }]);
    await act(async () => resolve({ line: { id: 'l1' }, replayed: false })); await settle();
    expect(container.textContent).toContain('awaits reconciliation');
    expect(container.textContent).toContain('Awaiting reconciliation');
  });

  it('refuses a missing description, a duplicate reference and records nothing', async () => {
    mocks.list.mockResolvedValue([{ id: 'l1', contractorReference: 'CV27', description: 'x', cumulativeClaim: 1, currentClaim: 1, reconciliationState: 'grouped', groupedVariation: { groupReference: 'CV-0001', claimSequence: 1 } }]);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    const [ref, description, cumulative] = inputs();
    await type(cumulative, '100');
    await record(); await settle();
    expect(container.textContent).toContain('Enter the contractor\'s description');
    await type(ref, 'cv27'); await type(description, 'Again');
    await record(); await settle();
    expect(container.textContent).toContain('already recorded on this application (grouped into CV-0001 (claim 1))');
    expect(mocks.add).not.toHaveBeenCalled();
  });

  const fill = async (ref, description, amount) => { const [r, d, c] = inputs(); if (ref != null) await type(r, ref); await type(d, description); await type(c, amount); };
  const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent === label);

  it('never retries an uncertain response automatically; keeps the exact operation for a same-ID retry', async () => {
    mocks.add.mockRejectedValueOnce(new Error('Failed to fetch'));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill(null, 'Kerb repair', '800');
    await record(); await settle();
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('The outcome is not known');
    expect(inputs().every((input) => input.disabled)).toBe(true); // the payload cannot be edited under the same ID
    const first = mocks.add.mock.calls[0][2];
    mocks.add.mockResolvedValueOnce({ line: { id: 'l1' }, replayed: true });
    await act(async () => button('Retry the same submission').click()); await settle();
    expect(mocks.add).toHaveBeenCalledTimes(2);
    expect(mocks.add.mock.calls[1][2]).toEqual(first); // same request ID, same payload
    expect(container.textContent).toContain('already recorded by the original submission');
    expect(window.sessionStorage.length).toBe(0);
    expect(button('Record application variation')).toBeTruthy();
  });

  it.each([502, 503, 504, 500])('treats a %s gateway/server status as uncertain, not a refusal', async (status) => {
    mocks.add.mockRejectedValueOnce(Object.assign(new Error('Bad gateway'), { status }));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record(); await settle();
    expect(container.textContent).toContain(`server status ${status}`);
    expect(button('Retry the same submission')).toBeTruthy();
    const stored = JSON.parse(window.sessionStorage.getItem('buildlite.applicationVariationLine.pending.pkg-1.app-1'));
    expect(stored.requestId).toBe(mocks.add.mock.calls[0][2].requestId);
    expect(stored.payload).toEqual(mocks.add.mock.calls[0][2]);
    expect(mocks.list.mock.calls.length).toBeGreaterThanOrEqual(2); // the authoritative lines are refreshed
  });

  it('ends the operation on a definite refusal; the next submission is a new request ID', async () => {
    mocks.add.mockRejectedValueOnce(Object.assign(new Error('CV27 is already recorded on this application (grouped).'), { status: 409, code: 'application-line-reference-duplicate' }));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record(); await settle();
    expect(container.textContent).toContain('already recorded on this application');
    expect(button('Retry the same submission')).toBeUndefined();
    expect(inputs()[0].disabled).toBe(false);
    expect(inputs()[0].value).toBe('CV27'); // the entry is kept for correction
    expect(window.sessionStorage.length).toBe(0);
    await type(inputs()[0], 'CV28');
    mocks.add.mockResolvedValueOnce({ line: { id: 'l2' }, replayed: false });
    await record(); await settle();
    expect(mocks.add.mock.calls[1][2].requestId).not.toBe(mocks.add.mock.calls[0][2].requestId);
    expect(mocks.add.mock.calls[1][2].contractorReference).toBe('CV28');
  });

  it('treats a 400 validation refusal as definite', async () => {
    mocks.add.mockRejectedValueOnce(Object.assign(new Error('Enter the description.'), { status: 400 }));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV29', 'x', '10');
    await record(); await settle();
    expect(container.textContent).toContain('Enter the description.');
    expect(button('Record application variation')).toBeTruthy();
  });

  it('recovers an unconfirmed operation after a remount (same tab), only for its own application and certificate', async () => {
    mocks.add.mockRejectedValueOnce(new Error('Failed to fetch'));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record(); await settle();
    const sent = mocks.add.mock.calls[0][2];
    act(() => root.unmount()); root = createRoot(container);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} certificate={{ id: 'cert-2' }} />)); await settle();
    expect(button('Retry the same submission')).toBeUndefined(); // not shown under another certificate
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} application={{ id: 'app-2', revisionNumber: 1 }} />)); await settle();
    expect(button('Retry the same submission')).toBeUndefined(); // nor another application
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    expect(inputs()[0].value).toBe('CV27');
    expect(container.textContent).toContain('has not been confirmed');
    mocks.add.mockResolvedValueOnce({ line: { id: 'l1' }, replayed: true });
    await act(async () => button('Retry the same submission').click()); await settle();
    expect(mocks.add.mock.calls[1][2]).toEqual(sent);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('ignores a late response after the application scope changes, and never clears a newer operation', async () => {
    let resolveFirst;
    mocks.add.mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record();
    const first = mocks.add.mock.calls[0][2];
    // the certificate moves to another application; a new operation starts there
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} application={{ id: 'app-2', revisionNumber: 1 }} />)); await settle();
    mocks.add.mockRejectedValueOnce(new Error('Failed to fetch'));
    await fill('CV30', 'Other', '50');
    await record(); await settle();
    expect(container.textContent).toContain('The outcome is not known');
    await act(async () => resolveFirst({ line: { id: 'l1' }, replayed: false })); await settle();
    expect(container.textContent).not.toContain('CV27 is recorded');
    expect(button('Retry the same submission')).toBeTruthy(); // the newer operation is untouched
    expect(JSON.parse(window.sessionStorage.getItem('buildlite.applicationVariationLine.pending.pkg-1.app-2')).payload.contractorReference).toBe('CV30');
    expect(window.sessionStorage.getItem('buildlite.applicationVariationLine.pending.pkg-1.app-1')).toBeNull(); // the first was resolved
    expect(first.requestId).not.toBe(mocks.add.mock.calls[1][2].requestId);
  });

  it('locks a same-ID retry while in flight; its replay resolves the operation', async () => {
    mocks.add.mockRejectedValueOnce(new Error('Failed to fetch'));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record(); await settle();
    let resolveRetry;
    mocks.add.mockImplementationOnce(() => new Promise((r) => { resolveRetry = r; }));
    await act(async () => button('Retry the same submission').click());
    expect(button('Recording…').disabled).toBe(true);
    await act(async () => resolveRetry({ line: { id: 'l1' }, replayed: true })); await settle();
    expect(mocks.add).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('already recorded by the original submission');
  });

  // ---- Codex ownership STOP (Slice 7B): operation and attempt ownership, as in PackageVariationGroups (Slice 6)
  const stored = (app = 'app-1') => JSON.parse(window.sessionStorage.getItem(`buildlite.applicationVariationLine.pending.pkg-1.${app}`) || 'null');
  const deferred = () => { let resolve; let reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
  // Codex's sequence: A pending; scope away and back; A recovered by an identical retry; B started.
  async function operationBInFlight() {
    const aOriginal = deferred(); const aRetry = deferred(); const b = deferred();
    mocks.add.mockImplementationOnce(() => aOriginal.promise).mockImplementationOnce(() => aRetry.promise).mockImplementationOnce(() => b.promise);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record();
    const a = mocks.add.mock.calls[0][2];
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} application={{ id: 'app-2', revisionNumber: 1 }} />)); await settle();
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    expect(button('Retry the same submission')).toBeTruthy();
    await act(async () => button('Retry the same submission').click());
    expect(mocks.add.mock.calls[1][2]).toEqual(a);
    await act(async () => aRetry.resolve({ line: { id: 'l1' }, replayed: true })); await settle();
    expect(container.textContent).toContain('already recorded by the original submission');
    await fill('CV28', 'Gully relocation', '800');
    await record();
    const bPayload = mocks.add.mock.calls[2][2];
    expect(bPayload.requestId).not.toBe(a.requestId);
    return { aOriginal, b, a, bPayload };
  }
  const expectBIntact = (bPayload) => {
    expect(inputs().map((input) => input.value).slice(0, 3)).toEqual(['CV28', 'Gully relocation', '800']);
    expect(stored()).toMatchObject({ requestId: bPayload.requestId, payload: bPayload });
    expect(button('Recording…')?.disabled).toBe(true);
    expect(container.textContent).not.toContain('CV27 is recorded');
    expect(container.textContent).not.toContain('already recorded by the original submission');
  };

  it('Codex reproduction: A\'s delayed original success after B begins leaves B\'s fields, payload, ID and busy state alone', async () => {
    const { aOriginal, b, bPayload } = await operationBInFlight();
    await act(async () => aOriginal.resolve({ line: { id: 'l1' }, replayed: false })); await settle();
    expectBIntact(bPayload);
    // B's own outcome still settles B.
    await act(async () => b.resolve({ line: { id: 'l2' }, replayed: false })); await settle();
    expect(container.textContent).toContain('CV28 is recorded');
    expect(stored()).toBeNull();
    expect(inputs()[0].value).toBe('');
  });

  it.each([
    ['uncertain', () => new Error('Failed to fetch')],
    ['definite refusal', () => Object.assign(new Error('CV27 is already recorded on this application.'), { status: 409, code: 'application-line-reference-duplicate' })],
  ])('A\'s delayed original %s after B begins changes nothing of B', async (_, failure) => {
    const { aOriginal, b, bPayload } = await operationBInFlight();
    await act(async () => aOriginal.reject(failure())); await settle();
    expectBIntact(bPayload);
    expect(container.textContent).not.toContain('already recorded on this application');
    expect(container.textContent).not.toContain('The outcome is not known');
    await act(async () => b.reject(new Error('Failed to fetch'))); await settle();
    expect(button('Retry the same submission')).toBeTruthy();
    expect(stored().requestId).toBe(bPayload.requestId); // B, not A, is recoverable
  });

  it('an older attempt\'s refusal does not end a newer retry of the same operation; the retry settles it', async () => {
    const first = deferred(); const retry = deferred();
    mocks.add.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => retry.promise);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record();
    const a = mocks.add.mock.calls[0][2];
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} application={{ id: 'app-2', revisionNumber: 1 }} />)); await settle();
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await act(async () => button('Retry the same submission').click());
    await act(async () => first.reject(Object.assign(new Error('Refused.'), { status: 409 }))); await settle();
    expect(button('Recording…')?.disabled).toBe(true);
    expect(stored().requestId).toBe(a.requestId);
    expect(container.textContent).not.toContain('Refused.');
    expect(inputs()[0].disabled).toBe(true);
    await act(async () => retry.resolve({ line: { id: 'l1' }, replayed: true })); await settle();
    expect(container.textContent).toContain('already recorded by the original submission');
    expect(stored()).toBeNull();
  });

  it('after a scope change and return, the owned operation\'s original success settles it', async () => {
    const first = deferred();
    mocks.add.mockImplementationOnce(() => first.promise);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record();
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} application={{ id: 'app-2', revisionNumber: 1 }} />)); await settle();
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    expect(button('Retry the same submission')).toBeTruthy();
    await act(async () => first.resolve({ line: { id: 'l1' }, replayed: false })); await settle();
    expect(container.textContent).toContain('CV27 is recorded');
    expect(stored()).toBeNull();
    expect(button('Record application variation')).toBeTruthy();
  });

  it('compares references as agreed: surrounding whitespace and case ignored, inner whitespace significant', async () => {
    mocks.list.mockResolvedValue([{ id: 'l1', contractorReference: 'CV 27', description: 'x', cumulativeClaim: 1, currentClaim: 1 }]);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill(' cv 27 ', 'Same reference', '100');
    await record(); await settle();
    expect(container.textContent).toContain('already recorded on this application');
    expect(mocks.add).not.toHaveBeenCalled();
    for (const reference of ['CV27', 'CV  27']) {
      mocks.add.mockResolvedValueOnce({ line: { id: reference }, replayed: false });
      await fill(reference, 'Distinct reference', '100');
      await record(); await settle();
      expect(mocks.add.mock.calls.at(-1)[2].contractorReference).toBe(reference);
    }
    expect(mocks.add).toHaveBeenCalledTimes(2);
  });

  it('can set aside an unconfirmed submission; recording again is a new operation', async () => {
    mocks.add.mockRejectedValueOnce(new Error('Failed to fetch'));
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} />)); await settle();
    await fill('CV27', 'Road and drainage diversion', '18500');
    await record(); await settle();
    await act(async () => button('Set aside').click()); await settle();
    expect(window.sessionStorage.length).toBe(0);
    expect(inputs()[0].disabled).toBe(false);
    mocks.add.mockResolvedValueOnce({ line: { id: 'l1' }, replayed: false });
    await record(); await settle();
    expect(mocks.add.mock.calls[1][2].requestId).not.toBe(mocks.add.mock.calls[0][2].requestId);
  });

  it('refreshes a line resolution when it is grouped elsewhere, keeping a part-typed entry', async () => {
    mocks.list.mockResolvedValue([{ id: 'l1', contractorReference: 'CV27', description: 'Road and drainage diversion', cumulativeClaim: 18500, currentClaim: 18500 }]);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} resolutionKey="a" />)); await settle();
    expect(container.textContent).toContain('Awaiting reconciliation');
    await type(inputs()[0], 'CV28');
    mocks.list.mockResolvedValue([{ id: 'l1', contractorReference: 'CV27', description: 'Road and drainage diversion', cumulativeClaim: 18500, currentClaim: 18500, reconciliationState: 'grouped', groupedVariation: { groupReference: 'CV-0001', claimSequence: 1 } }]);
    await act(async () => root.render(<ApplicationVariationLineEntry {...props} resolutionKey="b" />)); await settle();
    expect(container.textContent).toContain('Grouped into CV-0001 (claim 1)');
    expect(inputs()[0].value).toBe('CV28');
    expect(mocks.list).toHaveBeenCalledTimes(2);
  });
});
