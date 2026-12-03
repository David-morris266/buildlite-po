import React, { useEffect, useState } from 'react';
import { getContractActivation, listPackagesForDevelopment } from '../api/packages';

/**
 * PO-001 Slice 7A — the QS's deliberate choice, on a subcontract order, between establishing a new
 * contractual subcontract account (the default) and joining an existing open account of the same
 * supplier on the same development. Joining is never inferred. The server records the request at
 * submission and decides it inside the approval transaction (same supplier and development, open
 * account, identical bound terms revision); what this control shows is guidance, not authority.
 * While contractual packages are not activated the control is not shown and the established order
 * route is unchanged.
 */

export const NEW_ACCOUNT = Object.freeze({ mode: 'new', joinPackageId: '', reason: '' });

export function contractJoinRequest(choice) {
  if (!choice || choice.mode !== 'join') return null;
  return { joinPackageId: String(choice.joinPackageId || ''), reason: String(choice.reason || '').trim() };
}

export function contractJoinProblem(choice) {
  if (!choice || choice.mode !== 'join') return '';
  if (!choice.joinPackageId) return 'Choose the subcontract account this order should join, or establish a new account.';
  if (!String(choice.reason || '').trim()) return 'Give the reason this order joins the existing subcontract account.';
  return '';
}

const money = value => Number(value || 0).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });

function termsLabel(pkg) {
  const version = pkg?.governingTerms?.version;
  if (!version) return 'terms revision not recorded';
  return `${version.familyName || 'Terms'} — revision ${version.revisionNumber}`;
}

function accountLabel(pkg) {
  const codes = (pkg.contractAccount?.costCodes || []).map(code => code.costCode).join(', ');
  return `${pkg.governingPoNumber || pkg.poNumbers?.[0] || 'Subcontract'}${codes ? ` · ${codes}` : ''}`;
}

export default function ContractPackageJoinChoice({ developmentId, supplierId, value = NEW_ACCOUNT, onChange, disabled = false }) {
  const [state, setState] = useState({ loading: false, enabled: false, candidates: [], error: '' });

  useEffect(() => {
    let alive = true;
    if (!developmentId || !supplierId) { setState({ loading: false, enabled: false, candidates: [], error: '' }); return undefined; }
    setState(current => ({ ...current, loading: true, error: '' }));
    (async () => {
      try {
        const activation = await getContractActivation();
        if (!activation.enabled) { if (alive) setState({ loading: false, enabled: false, candidates: [], error: '' }); return; }
        const packages = await listPackagesForDevelopment(developmentId);
        const candidates = packages.filter(pkg => pkg.identityBasis === 'contract'
          && String(pkg.supplierId) === String(supplierId) && (pkg.contractAccountState || 'open') === 'open');
        if (alive) setState({ loading: false, enabled: true, candidates, error: '' });
      } catch (error) {
        if (alive) setState({ loading: false, enabled: false, candidates: [], error: error?.message || 'Subcontract accounts could not be loaded.' });
      }
    })();
    return () => { alive = false; };
  }, [developmentId, supplierId]);

  // A join choice that no longer names an eligible account falls back to a new account.
  useEffect(() => {
    if (value?.mode === 'join' && value.joinPackageId && !state.loading && state.enabled
      && !state.candidates.some(pkg => pkg.id === value.joinPackageId)) onChange?.({ ...NEW_ACCOUNT });
  }, [state, value, onChange]);

  if (state.error) return <p className="po-contract-join__note" role="status">Subcontract accounts could not be loaded: {state.error} The order will establish a new subcontract account unless you choose otherwise after reloading.</p>;
  if (!state.enabled) return null;
  const selected = state.candidates.find(pkg => pkg.id === value?.joinPackageId) || null;
  const set = patch => onChange?.({ ...NEW_ACCOUNT, ...value, ...patch });

  return <fieldset className="po-contract-join" aria-label="Subcontract account" disabled={disabled}>
    <legend>Subcontract account</legend>
    {!state.candidates.length ? <p className="po-contract-join__note">This order will establish a new subcontract account, governed by this order. Its lines may span several cost codes.</p> : <>
      <label className="po-contract-join__option"><input type="radio" name="po-contract-join" checked={value?.mode !== 'join'} onChange={() => onChange?.({ ...NEW_ACCOUNT })} /> Establish a new subcontract account (this order governs it)</label>
      <label className="po-contract-join__option"><input type="radio" name="po-contract-join" checked={value?.mode === 'join'} onChange={() => set({ mode: 'join' })} /> Add this order to an existing subcontract account</label>
      {value?.mode === 'join' ? <div className="po-contract-join__detail">
        <label>Existing account<select aria-label="Subcontract account to join" value={value.joinPackageId || ''} onChange={event => set({ joinPackageId: event.target.value })}>
          <option value="">Choose an account</option>
          {state.candidates.map(pkg => <option key={pkg.id} value={pkg.id}>{accountLabel(pkg)} · {money(pkg.contractAccount?.orderedValue ?? pkg.committedValue)}</option>)}
        </select></label>
        <label>Reason for joining<textarea aria-label="Reason for joining the subcontract account" value={value.reason || ''} onChange={event => set({ reason: event.target.value })} /></label>
        {selected ? <p className="po-contract-join__note">The account is governed by {selected.governingPoNumber} on {termsLabel(selected)}. The join is decided at approval: this order must be bound to that identical terms revision and the account must still be open, otherwise approval is refused and the order stays pending.</p> : null}
      </div> : null}
    </>}
  </fieldset>;
}
