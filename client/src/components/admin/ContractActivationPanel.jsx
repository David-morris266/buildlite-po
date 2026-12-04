import { useEffect, useState } from 'react';
import { getContractActivationDetail, setContractActivation } from '../../api/packages';
import { AdminButton } from './adminUi';

/**
 * PO-001 Slice 7B: governed activation of contractual subcontract accounts.
 *
 * Shown in Company settings. The server restricts the change to company settings managers,
 * records the authenticated actor and a mandatory reason, and keeps an append-only history.
 * Suspension stops new contractual accounts and joins only: existing accounts, certificates,
 * variations and CVR keep working, and orders submitted for a contractual account stay pending
 * (they never fall back to legacy approval).
 */
const formatWhen = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
};

export default function ContractActivationPanel() {
  const [state, setState] = useState({ loading: true, enabled: false, canManage: false, history: [], error: '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    getContractActivationDetail()
      .then((result) => { if (active) setState({ loading: false, ...result, error: '' }); })
      .catch((error) => { if (active) setState((prev) => ({ ...prev, loading: false, error: error.message || 'Contractual subcontract account activation could not be loaded.' })); });
    return () => { active = false; };
  }, []);

  async function change(enabled) {
    setMessage('');
    if (!reason.trim()) { setMessage('Give a reason before changing contractual subcontract accounts.'); return; }
    setBusy(true);
    try {
      const result = await setContractActivation({ enabled, reason: reason.trim() });
      setState((prev) => ({ ...prev, ...result, error: '' }));
      setReason('');
      setMessage(enabled ? 'Contractual subcontract accounts are enabled.' : 'Contractual subcontract accounts are suspended.');
    } catch (error) {
      setMessage(error.message || 'The change was not recorded.');
    } finally {
      setBusy(false);
    }
  }

  if (state.loading) return <p className="admin-panel__lead">Loading…</p>;
  return (
    <div className="admin-contract-activation">
      <p className="admin-panel__lead">
        Status: <strong>{state.enabled ? 'Enabled' : 'Suspended (off)'}</strong>
      </p>
      <p>
        When enabled, each new subcontract order forms its own subcontract account, and a QS may deliberately add a later order
        to an existing account. Suspending stops new accounts and joins only. Existing accounts, their certificates,
        variations and CVR continue unchanged, and orders already sent for approval as a contractual account stay pending.
      </p>
      {state.error ? <div role="alert" className="po-list-feedback po-list-feedback--error">{state.error}</div> : null}
      {state.canManage ? (
        <div className="admin-form__grid">
          <label className="dev-form__field admin-form__field--wide">
            <span className="dev-form__label">Reason (recorded with your name)</span>
            <input className="input" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Approved for the Valhalla UAT" />
          </label>
          <div className="admin-branding__actions">
            {state.enabled
              ? <AdminButton type="button" onClick={() => change(false)} disabled={busy}>{busy ? 'Saving…' : 'Suspend contractual accounts'}</AdminButton>
              : <AdminButton type="button" variant="primary" onClick={() => change(true)} disabled={busy}>{busy ? 'Saving…' : 'Enable contractual accounts'}</AdminButton>}
          </div>
        </div>
      ) : (
        <p role="note">Only a company settings manager can enable or suspend contractual subcontract accounts.</p>
      )}
      {message ? <div role="status" className="po-list-feedback">{message}</div> : null}
      {state.canManage ? (
        <table className="po-table admin-contract-activation__history" aria-label="Activation history">
          <thead><tr><th>When</th><th>Change</th><th>By</th><th>Reason</th></tr></thead>
          <tbody>
            {state.history.length
              ? state.history.map((entry) => (
                <tr key={entry.eventId}>
                  <td>{formatWhen(entry.recordedAt)}</td>
                  <td>{entry.enabled ? 'Enabled' : 'Suspended'}</td>
                  <td>{entry.actor}</td>
                  <td>{entry.reason}</td>
                </tr>
              ))
              : <tr><td colSpan={4}>No changes recorded. Contractual accounts have never been enabled.</td></tr>}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
