/** @vitest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import CertificateCostCodeBreakdown, { presentCostCodeBreakdown } from './CertificateCostCodeBreakdown';

// S17 (independent literals): gross £100,000 (5510 £60,000; 5520 £40,000); recovery −£3,000 on 5520.
const line = (costCodeKey, currentPence, previousPence, components) => ({
  costCodeKey, costCodeId: `id-${costCodeKey}`, costCode: `${costCodeKey} — ${costCodeKey === '5510' ? 'Roads' : 'Sewers'}`,
  previousPence, currentPence, cumulativePence: previousPence == null ? null : previousPence + currentPence, components,
});
const s17 = {
  version: 'certificate_attribution_v1',
  history: { complete: true, reason: null },
  gross: { currentTotalPence: 10000000, previousTotalPence: 5000000, cumulativeTotalPence: 15000000, attributedPence: 10000000, differencePence: 0, issues: [], reconciled: true,
    lines: [line('5510', 6000000, 3000000, { orderedWork: 6000000 }), line('5520', 4000000, 2000000, { orderedWork: 4000000 })] },
  recovery: { currentTotalPence: -300000, previousTotalPence: 0, cumulativeTotalPence: -300000, attributedPence: -300000, differencePence: 0, issues: [], reconciled: true,
    lines: [line('5520', -300000, 0, { recoveries: -300000 })] },
  combined: { lines: [] },
};
const totals = { grossWorksThisCertificate: 100000, recoveryDeductionSigned: -3000, retention: 5000, netPayment: 92000 };
const verified = { ok: true, historyVerified: true };

describe('CertificateCostCodeBreakdown', () => {
  let host;
  let root;
  beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); host.remove(); });
  const render = (props) => act(() => root.render(<CertificateCostCodeBreakdown {...props} />));

  it('shows gross and recovery by code as separate tables, with net and retention package-level', () => {
    render({ schedule: s17, totals, locked: true, verification: verified });
    const text = host.textContent;
    expect(text).toContain('Frozen cost code breakdown');
    expect(text).toContain('Retention, VAT and net payment are package-level');
    const [gross, recovery] = host.querySelectorAll('table');
    expect(gross.querySelector('caption').textContent).toBe('Gross certification');
    expect(gross.textContent).toContain('5510 — Roads');
    expect(gross.textContent).toContain('£60,000.00');
    expect(gross.textContent).toContain('£90,000.00');
    expect(gross.querySelector('tfoot').textContent).toContain('£100,000.00');
    expect(gross.querySelector('tfoot').textContent).toContain('£150,000.00');
    expect(recovery.querySelector('caption').textContent).toContain('outside gross');
    expect(recovery.textContent).toContain('5520 — Sewers');
    expect(text).not.toMatch(/net payment by cost code/i);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('renders nothing for a reconciled single-code certificate or a legacy certificate', () => {
    const single = { ...s17, gross: { ...s17.gross, currentTotalPence: 6000000, attributedPence: 6000000, lines: [s17.gross.lines[0]] }, recovery: { ...s17.recovery, currentTotalPence: 0, attributedPence: 0, lines: [] } };
    expect(presentCostCodeBreakdown(single, { grossWorksThisCertificate: 60000, recoveryDeductionSigned: 0 })).toBeNull();
    expect(presentCostCodeBreakdown(null, totals)).toBeNull();
    render({ schedule: null, totals });
    expect(host.textContent).toBe('');
  });

  it('states unattributed sources in the live preview and never infers an allocation', () => {
    const issue = { source: 'commercialEvent', id: 'ce-1', reference: 'CE-0004', state: 'unestablished', reason: "Commercial Event CE-0004 carries only this package's display code.", amount: -3000 };
    const preview = { ...s17, recovery: { ...s17.recovery, attributedPence: 0, differencePence: -300000, issues: [issue], reconciled: false, lines: [] } };
    render({ schedule: preview, totals });
    const alert = host.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('no allocation has been inferred');
    expect(alert.textContent).toContain('Submission and approval are blocked');
    expect(alert.textContent).toContain('CE-0004');
    expect(host.querySelectorAll('table')).toHaveLength(1);
  });

  it('flags a schedule that does not reconcile to the certificate totals', () => {
    render({ schedule: s17, totals: { ...totals, grossWorksThisCertificate: 100000.01 }, locked: true, verification: verified });
    expect(host.textContent).toContain('does not reconcile to the certificate totals');
  });

  it('shows dashes when earlier certificates carry no verified schedule', () => {
    render({ schedule: { ...s17, history: { complete: false, reason: 'Certificate 1: no frozen cost-code schedule' } }, totals, locked: true, verification: verified });
    expect(host.textContent).toContain('Previous and to-date positions by cost code are unavailable');
    expect(host.querySelector('tbody tr').textContent).toContain('—');
  });

  it('shows previous and to-date as unavailable when the server could not verify history', () => {
    render({ schedule: s17, totals, locked: true, verification: { ok: true, historyVerified: false } });
    expect(host.textContent).toContain('Previous and to-date positions by cost code are unavailable');
    expect(host.querySelector('tfoot').textContent).not.toContain('£150,000.00');
    expect(host.querySelector('tfoot').textContent).toContain('£100,000.00');
  });

  it('shows a row with only historical movement only when that history was verified by the server', () => {
    const historyOnly = { ...s17, gross: { ...s17.gross, lines: [...s17.gross.lines, line('5530', 0, 500000, {})], previousTotalPence: 5500000, cumulativeTotalPence: 15500000 } };
    const verifiedView = presentCostCodeBreakdown(historyOnly, totals, { locked: true, verification: verified });
    expect(verifiedView.gross.rows.map((row) => row.key)).toEqual(['5510', '5520', '5530']);
    const unverifiedView = presentCostCodeBreakdown(historyOnly, totals, { locked: true, verification: { ok: true, historyVerified: false } });
    expect(unverifiedView.gross.rows.map((row) => row.key)).toEqual(['5510', '5520']);
  });

  it('never presents a locked schedule that failed or lacks verification against frozen evidence (P1-2)', () => {
    render({ schedule: s17, totals, locked: true, verification: { ok: false, reason: 'gross fact for 5510 does not match frozen cell evidence' } });
    const alert = host.querySelector('[role="alert"]');
    expect(alert.textContent).toContain('Cost-code breakdown unavailable: gross fact for 5510 does not match frozen cell evidence');
    expect(alert.textContent).toContain('No allocation has been inferred');
    expect(host.querySelectorAll('table')).toHaveLength(0);
    expect(host.textContent).not.toContain('£60,000.00');
    act(() => root.render(<CertificateCostCodeBreakdown schedule={s17} totals={totals} locked />));
    expect(host.textContent).toContain('verification against frozen source evidence is unavailable');
    expect(host.querySelectorAll('table')).toHaveLength(0);
  });
});
