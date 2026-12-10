import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { listVariationGroups, proposeVariationProRata, saveVariationGroup } from '../api/variationAccounts';
import { useOptionalUnsavedChanges } from '../navigation/UnsavedChangesContext';

// PO-001 Slice 6: one contractor variation entered once and allocated across its cost codes.
// Each line is a permanent Variation Account item on its own canonical code; the group is a
// presentation of its lines and adds no exposure, authority or certification of its own.

const money = value => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2 }).format(Number(value) || 0);
const toPence = value => Math.round(Number(value) * 100);
const newRequestId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));
const BASIS_LABEL = {
  contractor_breakdown: 'Contractor breakdown', qs_allocation: 'QS allocation',
  pro_rata_accepted: 'Pro-rata proposal accepted', pro_rata_amended: 'Pro-rata proposal amended',
};
// Codex final P2: an unresolved save is kept per package in session storage (exact payload,
// request ID and the form it came from), so a reload or a navigation that could not be prevented
// can still recover it. Storage may be unavailable; recovery then lasts while the page is open.
const pendingKey = packageId => `buildlite.variationGroups.pendingSave.${packageId}`;
function readStoredPending(packageId) {
  try { const value = JSON.parse(window.sessionStorage.getItem(pendingKey(packageId)) || 'null'); return value?.packageId === packageId && value.payload && value.requestId ? value : null; } catch { return null; }
}
// Codex ownership invariant: an asynchronous operation may only modify or clear recovery state it
// still owns. Stored recovery is owned by its durable request ID: it is created only when nothing
// else is stored for the package, updated only while it still holds the same request ID, and
// removed only when the stored request ID matches the operation being resolved. A late result can
// therefore never clear, overwrite or recreate another (or an already resolved) operation.
function storeNewPending(operation) {
  const current = readStoredPending(operation.packageId);
  if (current && current.requestId !== operation.requestId) return false;
  try { window.sessionStorage.setItem(pendingKey(operation.packageId), JSON.stringify(operation)); } catch { /* storage unavailable */ }
  return true;
}
function updateStoredPendingIfOwned(operation, next) {
  const current = readStoredPending(operation.packageId);
  if (!current || current.requestId !== operation.requestId) return null;
  try { window.sessionStorage.setItem(pendingKey(operation.packageId), JSON.stringify(next)); } catch { /* storage unavailable */ }
  return next;
}
function clearStoredPendingIfOwned(operation) {
  const current = readStoredPending(operation.packageId);
  if (!current || current.requestId !== operation.requestId) return;
  try { window.sessionStorage.removeItem(pendingKey(operation.packageId)); } catch { /* storage unavailable */ }
}
let attemptSequence = 0;
let lineSequence = 0;
const blankLine = () => ({ key: `l${++lineSequence}`, costCodeId: '', qsForecast: '' });

// Valhalla UAT (S0019 Certificate 2): in the certificate's Variations table each line's saved
// assessment on this certificate is shown in its entry; only entries the QS changes are sent.
function savedAssessmentEntries(group, certificateRows) {
  if (!group || !certificateRows) return {};
  return Object.fromEntries((group.lines || []).map(line => [line.id, certificateRows.get(line.id)?.assessment]).filter(([, saved]) => saved)
    .map(([ref, saved]) => [ref, { value: String(saved.currentAssessment), decision: Number(saved.currentAssessment) === 0 && ['rejected', 'no_current_draw'].includes(saved.decision) ? saved.decision : '' }]));
}
function blankForm(group = null, applicationLine = null, certificateRows = null) {
  const saved = savedAssessmentEntries(group, certificateRows);
  return {
    formId: newRequestId(), groupId: group?.id || null, version: group?.version ?? null, requestId: newRequestId(),
    description: !group && applicationLine ? applicationLine.description || '' : '',
    contractorReference: !group && applicationLine ? applicationLine.contractorReference || '' : '', reason: '',
    newLines: group ? [] : [blankLine(), blankLine()],
    // PO-001 Slice 7A (migration 079): the contractor's application line this claim resolves. The
    // claim is the line's cumulative claim, recorded once; the line is then resolved against the group.
    applicationLineId: applicationLine?.id || '',
    claim: applicationLine ? String(applicationLine.claimToDate) : '', basis: 'contractor_breakdown', allocation: {}, allocationReason: '',
    proposal: null, proposalDecision: null,
    // PO-001 Slice 7A (certificate mode): per-line assessment on the Draft certificate. A blank line
    // is not assessed; a claim never manufactures an assessment.
    assessments: saved, savedAssessments: saved, assessmentBasis: '',
  };
}

// A line's certificate assessment entry: blank (not assessed), a signed current movement, or an
// explicit zero with its decision (rejected = cumulative nil; no draw this certificate).
function assessmentEntry(entry) {
  // A number input reports an unparseable entry as '' with validity.badInput: never read as blank.
  if (entry?.badInput) return { invalid: true };
  if (!entry || entry.value === '' || entry.value == null) return null;
  const value = Number(entry.value);
  if (!Number.isFinite(value)) return { invalid: true };
  if (value === 0 && !['rejected', 'no_current_draw'].includes(entry.decision)) return { invalid: true, needsDecision: true };
  return { currentAssessment: value, decision: value === 0 ? entry.decision : 'assessed' };
}

export default function PackageVariationGroups({ packageId, canCreate = false, refreshToken = 0, onChanged = null, onGroupingInfo = null, certificate = null, applicationLines = [], groupedApplicationLines = [], dismissToken = 0, onRaiseVariationOrder = null,
  // Valhalla UAT (S0019 Certificate 2): the certificate's Variations table presents each group and
  // hosts its claim and assessment entry (formHosts: group id -> element; openRequest opens a group).
  groupsInTable = false, formHosts = null, openRequest = null, certificateRows = null, onActiveGroupChange = null }) {
  // PO-001 Slice 7A: in a Draft payment certificate the same governed group save records the
  // contractor's claim from this certificate's application and, optionally, the QS assessment of
  // each allocation line on this certificate, in one transaction under one durable request ID.
  const certificateMode = Boolean(certificate?.id) && certificate.status === 'draft';
  const [state, setState] = useState({ loading: true, error: '', groupingAvailable: false, costCodes: [], groups: [] });
  const [expanded, setExpanded] = useState(new Set());
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [localRefresh, setLocalRefresh] = useState(0);
  // Codex P2b: a save whose outcome is unknown (no response, a gateway or server error). The exact
  // payload and request ID sent are kept and retried unchanged until the outcome is known; later
  // edits stay in the form and are saved afterwards as a new operation.
  const [pending, setPending] = useState(null);
  const formRef = useRef(null);
  formRef.current = form;
  const packageRef = useRef(packageId);
  packageRef.current = packageId;
  const navigation = useOptionalUnsavedChanges();
  // Valhalla UAT (S0019): the form's content as opened. Entries that differ from it are unsaved and
  // are never discarded silently: switching variation is blocked and Cancel becomes an explicit
  // discard. Opening any form clears an earlier, now obsolete, success message.
  const originRef = useRef(null);
  const content = value => (value ? JSON.stringify({ ...value, formId: null, requestId: null, version: null, proposal: null, proposalDecision: null }) : null);
  const dirty = Boolean(form) && content(form) !== originRef.current;
  const openForm = next => { originRef.current = content(next); setFormError(''); setFeedback(''); setForm(next); };
  const switchBlocked = Boolean(pending) || busy || dirty;
  const switchTitle = pending ? 'Recover the unconfirmed save first' : dirty ? 'Save or discard the open variation entries first' : undefined;
  // On-screen ownership: the operation (package + durable request ID + originating form) that owns
  // the recovery, busy state and form on screen, and the latest attempt sent for it. Responses for
  // anything else, or for an older attempt, change no on-screen state.
  const ownerRef = useRef(null);
  const latestAttemptRef = useRef(null);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  // A recovery belongs to its package: on (re)mount or a package change, any stored unresolved
  // save for that package is restored with its original form; nothing from another package is kept.
  useEffect(() => {
    const stored = packageId ? readStoredPending(packageId) : null;
    // A restored recovery owns the screen again; no attempt for it is in flight from this view.
    ownerRef.current = stored ? { packageId, requestId: stored.requestId, formId: stored.formId } : null;
    latestAttemptRef.current = null;
    setPending(stored);
    setForm(stored ? JSON.parse(JSON.stringify(stored.form)) : null);
    setFormError(''); setFeedback(''); setBusy(false);
  }, [packageId]);

  // An unresolved commercial operation is never silently discarded by navigation: it registers
  // with the application's unsaved-change protection and the browser's leave/reload warning.
  useEffect(() => {
    if (!pending) return undefined; // unsaved entries are registered separately below
    const before = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', before);
    const unregister = navigation?.registerUnsavedChanges({
      title: 'Variation save not yet confirmed',
      message: 'The last multi-code variation save did not return a result and may already have been recorded. Stay and retry the original save to confirm it. If you leave, it is kept on this device and offered again when you return to this package.',
    });
    return () => { window.removeEventListener('beforeunload', before); unregister?.(); };
  }, [pending, navigation]);

  useEffect(() => {
    let active = true;
    if (!packageId) return undefined;
    setState(current => ({ ...current, loading: true, error: '' }));
    listVariationGroups(packageId).then(result => {
      if (!active) return;
      setState({ loading: false, error: '', ...result });
      onGroupingInfo?.({ groupingAvailable: result.groupingAvailable, costCodes: result.costCodes });
    }).catch(cause => { if (active) setState(current => ({ ...current, loading: false, error: cause.message || 'Multi-code variations could not be loaded.' })); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packageId, refreshToken, localRefresh]);

  const group = form?.groupId ? state.groups.find(item => item.id === form.groupId) : null;
  const rowsById = useMemo(() => (certificateRows ? new Map(certificateRows.map(row => [row.variationAccountItemId, row])) : null), [certificateRows]);
  const handledOpen = useRef(openRequest?.nonce ?? null);
  useEffect(() => {
    if (!openRequest || handledOpen.current === openRequest.nonce) return;
    const target = state.groups.find(item => item.id === openRequest.groupId);
    if (!target) return; // retried once the groups have loaded
    handledOpen.current = openRequest.nonce;
    if (form?.groupId === target.id) return;
    if (pending || busy || dirty) { setFeedback('Save or discard the open variation entries first.'); return; }
    // Approved design (10 Dec 2026): the Variations table enters a contractor breakdown inline; the
    // alternative allocation methods open here, preselected (QS allocation or pro-rata proposal).
    const next = blankForm(target, null, rowsById);
    openForm(['qs_allocation', 'pro_rata'].includes(openRequest.basis) ? { ...next, basis: openRequest.basis } : next);
  }, [openRequest, state.groups]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onActiveGroupChange?.(form?.groupId || null); }, [form?.groupId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty || pending) return undefined;
    return navigation?.registerUnsavedChanges({ title: 'Unsaved variation entries', message: 'The multi-code variation form has entries that have not been saved.' });
  }, [dirty, pending, navigation]);
  // Another Variation Account action was opened: a clean form closes and old messages clear; a form
  // with unsaved entries stays open, and the QS is told so.
  const dismissed = useRef(dismissToken);
  useEffect(() => {
    if (dismissed.current === dismissToken) return;
    dismissed.current = dismissToken;
    if (formRef.current && content(formRef.current) !== originRef.current) {
      setFeedback('Unsaved variation entries are kept below. Save or discard them.');
      return;
    }
    setFeedback(''); setFormError('');
    if (!pending && !busy) setForm(null);
  }, [dismissToken]); // eslint-disable-line react-hooks/exhaustive-deps
  const codeLabel = useMemo(() => new Map(state.costCodes.map(code => [String(code.costCodeId), `${code.costCode}${code.description ? ` — ${code.description}` : ''}`])), [state.costCodes]);
  // Allocation lines: the group's existing lines, then any new lines in entry order.
  const allocationLines = useMemo(() => {
    if (!form) return [];
    const existing = (group?.lines || []).filter(line => line.status !== 'withdrawn').map(line => ({ ref: line.id, label: `${line.reference} · ${codeLabel.get(String(line.costCodeId)) || line.costCode}`, forecast: line.forecastStatus === 'pending' ? null : line.qsForecast, position: line.contractorValue ?? null }));
    const added = form.newLines.map((line, index) => ({ ref: `new:${line.key}`, label: `New line ${existing.length + index + 1} · ${codeLabel.get(String(line.costCodeId)) || 'Select cost code'}`, forecast: line.qsForecast === '' ? null : Number(line.qsForecast), position: null }));
    return [...existing, ...added];
  }, [form, group, codeLabel]);

  // PO-001 Slice 7B: a single-code account is never offered grouping across cost codes; any
  // existing groups stay visible as history.
  const offerGrouping = state.groupingAvailable && state.multiCodeAccount !== false;
  if (!offerGrouping && !state.groups.length && !state.loading && !state.error) return null;

  const claimEntered = form && form.claim !== '';
  const allocatedPence = form ? allocationLines.reduce((sum, line) => sum + (form.allocation[line.ref] === '' || form.allocation[line.ref] == null ? 0 : toPence(form.allocation[line.ref])), 0) : 0;
  const differencePence = claimEntered ? toPence(form.claim) - allocatedPence : 0;
  const allocationEntered = form && allocationLines.some(line => form.allocation[line.ref] !== undefined && form.allocation[line.ref] !== '');
  const proRata = form?.basis === 'pro_rata';
  // Codex P2a: an allocation is one complete current position — every line needs a deliberate
  // value (0 where the claim no longer includes it); a blank is never sent as a silent zero.
  const unfilled = form ? allocationLines.filter(line => form.allocation[line.ref] === undefined || form.allocation[line.ref] === '') : [];
  const amended = proRata && form.proposalDecision === 'amended';
  const allocationReady = !claimEntered || !allocationEntered && !proRata ? true
    : unfilled.length === 0 && differencePence === 0 && (!proRata || form.proposalDecision === 'accepted' || (amended && form.allocationReason.trim()))
      && (form.basis !== 'qs_allocation' || form.allocationReason.trim());
  const linesReady = form && form.newLines.every(line => line.costCodeId);
  const newGroupReady = form && (form.groupId || (form.description.trim() && form.reason.trim() && form.newLines.length));
  const somethingToSave = form && (form.newLines.length || claimEntered);
  const sameEntry = (a, b) => (a?.value ?? '') === (b?.value ?? '') && (a?.decision || '') === (b?.decision || '') && !a?.badInput;
  const assessed = certificateMode && form ? allocationLines.filter(line => !sameEntry(form.assessments?.[line.ref], form.savedAssessments?.[line.ref])).map(line => ({ line, entry: assessmentEntry(form.assessments?.[line.ref]) })).filter(item => item.entry) : [];
  const assessmentInvalid = assessed.find(item => item.entry.invalid) || null;
  const assessmentReady = !assessed.length || (!assessmentInvalid && Boolean(form.assessmentBasis?.trim()));
  const canSave = form && !busy && !pending && linesReady && newGroupReady && (somethingToSave || assessed.length) && allocationReady && assessmentReady;

  const update = patch => setForm(current => ({ ...current, ...patch }));
  const chooseApplicationLine = id => {
    const line = applicationLines.find(entry => entry.id === id) || null;
    setForm(current => ({
      ...current, applicationLineId: line?.id || '', claim: line ? String(line.claimToDate) : '', proposal: null, proposalDecision: null,
      ...(!current.groupId && line && !current.description.trim() ? { description: line.description || '' } : {}),
      ...(!current.groupId && line && !current.contractorReference.trim() ? { contractorReference: line.contractorReference || '' } : {}),
    }));
  };
  const selectedApplicationLine = form?.applicationLineId ? applicationLines.find(entry => entry.id === form.applicationLineId) || null : null;
  const updateLine = (key, patch) => setForm(current => ({ ...current, newLines: current.newLines.map(line => line.key === key ? { ...line, ...patch } : line), proposal: null, proposalDecision: null }));
  const setAllocation = (ref, value) => setForm(current => ({ ...current, allocation: { ...current.allocation, [ref]: value }, proposalDecision: current.basis === 'pro_rata' && current.proposal ? 'amended' : current.proposalDecision }));

  async function requestProposal() {
    setFormError('');
    try {
      const proposal = await proposeVariationProRata({
        packageId, ...(form.groupId ? { groupId: form.groupId } : {}), contractorClaim: Number(form.claim),
        newLines: form.newLines.map(line => ({ key: line.key, qsForecast: line.qsForecast === '' ? null : Number(line.qsForecast) })),
      });
      if (!proposal?.available) {
        update({ proposal: null, proposalDecision: null });
        setFormError(`No pro-rata proposal: ${proposal?.reason || 'the QS forecast basis is not available.'} Allocate the claim manually instead.`);
        return;
      }
      // Shown for review only: nothing is applied until the QS accepts or amends it.
      update({ proposal, proposalDecision: null, allocation: Object.fromEntries(proposal.allocations.map(entry => [entry.ref, String(entry.allocated)])) });
    } catch (cause) { setFormError(cause.message || 'The pro-rata proposal could not be prepared.'); }
  }

  async function save(event) {
    event.preventDefault();
    if (pending || busy) return;
    const basis = proRata ? (form.proposalDecision === 'accepted' ? 'pro_rata_accepted' : 'pro_rata_amended') : form.basis;
    const payload = {
      requestId: form.requestId, packageId,
      ...(form.groupId ? { groupId: form.groupId, expectedVersion: form.version }
        : { description: form.description.trim(), contractorReference: form.contractorReference.trim() || null, reason: form.reason.trim() }),
      ...(form.newLines.length ? { reason: form.reason.trim() || group?.description || 'Additional cost code',
        lines: form.newLines.map(line => ({ key: line.key, costCodeId: line.costCodeId, ...(line.qsForecast === '' ? {} : { qsForecast: Number(line.qsForecast) }) })) } : {}),
      ...(claimEntered ? { claim: { contractorClaim: Number(form.claim), ...(form.contractorReference.trim() && form.groupId ? { contractorReference: form.contractorReference.trim() } : {}), ...(certificateMode ? { certificateId: certificate.id } : {}), ...(certificateMode && form.applicationLineId ? { applicationVariationLineId: form.applicationLineId } : {}) } } : {}),
      ...(assessed.length ? { certificateId: certificate.id, assessments: assessed.map(({ line, entry }) => ({ ref: line.ref, currentAssessment: entry.currentAssessment, decision: entry.decision, basis: form.assessmentBasis.trim() })) } : {}),
      ...(claimEntered && (allocationEntered || proRata) ? { allocation: {
        basis, lines: allocationLines.map(line => ({ ref: line.ref, value: Number(form.allocation[line.ref]) })),
        ...(proRata ? { proposalFingerprint: form.proposal?.fingerprint } : {}),
        ...(form.allocationReason.trim() ? { reason: form.allocationReason.trim() } : {}),
      } } : {}),
    };
    // The operation is captured exactly as sent, bound to its package and originating form, and
    // kept in session storage until its outcome is known (a reload mid-request stays recoverable).
    const operation = { packageId, formId: form.formId, requestId: payload.requestId, payload: JSON.parse(JSON.stringify(payload)), form: JSON.parse(JSON.stringify(form)), attempts: 0 };
    if (!storeNewPending(operation)) {
      setFormError('Another variation save on this package has not been confirmed. Reload the package to recover it before saving again.');
      return;
    }
    await submit(operation);
  }

  const uncertain = cause => !cause?.status || cause.status >= 500 || cause.code === 'request-in-flight';

  // Every path below follows one rule: stored recovery changes only through the request-ID-guarded
  // helpers, and on-screen state (busy, pending, feedback, errors, form, navigation protection,
  // which follows `pending`) changes only while this operation still owns the screen. A definite
  // outcome of any attempt resolves its operation; an uncertain outcome of an older attempt does
  // not unlock or overwrite a newer attempt of the same operation.
  async function submit(operation) {
    const attempt = ++attemptSequence;
    ownerRef.current = { packageId: operation.packageId, requestId: operation.requestId, formId: operation.formId };
    latestAttemptRef.current = attempt;
    setBusy(true); setFormError('');
    setFeedback(operation.attempts ? 'Confirming the original save' : 'Saving variation');
    const owns = () => aliveRef.current && packageRef.current === operation.packageId && ownerRef.current?.requestId === operation.requestId;
    const latest = () => owns() && latestAttemptRef.current === attempt;
    let saved = null, failure = null;
    try { saved = await saveVariationGroup(operation.payload); } catch (cause) { failure = cause || new Error('The variation could not be saved.'); }

    if (failure && uncertain(failure)) {
      // Unknown outcome: the original operation (same payload, same request ID) stays recoverable.
      // Storage is updated only while it still holds this operation; nothing resolved is recreated.
      const stored = readStoredPending(operation.packageId);
      const next = updateStoredPendingIfOwned(operation, { ...(stored || operation), attempts: Math.max(stored?.attempts ?? 0, operation.attempts) + 1 });
      if (!latest()) return;
      setFeedback(''); setBusy(false); latestAttemptRef.current = null;
      setPending(next || { ...operation, attempts: operation.attempts + 1 });
      return;
    }
    // Operation identity (request ID + payload) is distinct from the attempts carrying it.
    if (!failure) {
      // Recorded or replayed: authoritative for the whole operation, whichever attempt carried it
      // (a newer identical attempt can only replay it). Storage is cleared only if it still holds
      // this operation.
      clearStoredPendingIfOwned(operation);
      if (!owns()) return;
      ownerRef.current = null; latestAttemptRef.current = null;
      setBusy(false); setPending(null);
      recorded(operation, saved);
      return;
    }
    // A definite refusal ends the operation only when it answers the attempt still current. An
    // older attempt's refusal is not evidence about a newer attempt that may yet commit, nor about
    // one whose outcome was uncertain: it changes nothing (storage, pending, busy, request ID,
    // switching, navigation protection, form), and the operation stays recoverable by retry.
    if (!latest()) return;
    clearStoredPendingIfOwned(operation);
    ownerRef.current = null; latestAttemptRef.current = null;
    setBusy(false); setPending(null);
    // The original was not recorded. Ordinary editing resumes; the entry stays on screen and the
    // next save is a new operation.
    setFeedback('');
    setFormError(failure.message);
    setForm(current => current && current.formId === operation.formId ? { ...current, requestId: newRequestId() } : current);
  }

  // The original operation is now known to be recorded (first time or as a replay). If the QS has
  // not changed anything since, the form closes. Otherwise the later edits are kept as a new
  // operation on the saved group: lines the original created are now existing lines, and the
  // amendment carries a new request ID and the group's current version.
  function recorded(operation, saved) {
    const version = saved.group?.version ?? saved.groupVersion ?? null;
    const createdRefs = new Map((saved.lines || []).filter(line => String(line.ref).startsWith('new:')).map(line => [line.ref, line.variationAccountItemId]));
    const sentKeys = new Set((operation.payload.lines || []).map(line => line.key));
    // Only the originating form can be carried forward; any other form is never attached to the
    // recovered group (switching is blocked while recovery is pending, so this is a backstop).
    const current = formRef.current && formRef.current.formId === operation.formId ? formRef.current : null;
    const kept = Boolean(current) && JSON.stringify(current) !== JSON.stringify(operation.form);
    // A claim and allocation left exactly as originally sent are already recorded: they are not
    // carried into the new operation (which would record the same claim again).
    const claimUnchanged = kept && current.claim === operation.form.claim && current.basis === operation.form.basis
      && JSON.stringify(current.allocation) === JSON.stringify(operation.form.allocation) && current.allocationReason === operation.form.allocationReason;
    if (current || !formRef.current) setForm(kept ? {
      ...current, groupId: saved.groupId, version, requestId: newRequestId(),
      newLines: current.newLines.filter(line => !sentKeys.has(line.key)),
      allocation: claimUnchanged ? {} : Object.fromEntries(Object.entries(current.allocation).map(([ref, value]) => [createdRefs.get(ref) || ref, value])),
      ...(claimUnchanged ? { claim: '', allocationReason: '' } : {}),
      // Assessments left exactly as sent are recorded; edited ones are kept on the saved lines.
      ...(JSON.stringify(current.assessments || {}) === JSON.stringify(operation.form.assessments || {}) && current.assessmentBasis === operation.form.assessmentBasis
        ? { assessments: {}, assessmentBasis: '' }
        : { assessments: Object.fromEntries(Object.entries(current.assessments || {}).map(([ref, value]) => [createdRefs.get(ref) || ref, value])) }),
      proposal: null, proposalDecision: null,
    } : null);
    setFeedback(`${saved.groupReference} saved${saved.replayed ? ' (already recorded)' : ''}${kept ? '. Your later edits are kept below as a new change; review them and save.' : ''}`);
    setExpanded(current => new Set(current).add(saved.groupId));
    setLocalRefresh(value => value + 1);
    onChanged?.(saved);
  }

  function raiseVariationOrder(group) {
    const lines = (group.lines || []).filter(line => line.status !== 'withdrawn').map(line => {
      const code = state.costCodes.find(entry => String(entry.costCodeId) === String(line.costCodeId));
      return { variationAccountItemId: line.id, reference: line.reference, costCodeId: line.costCodeId, costCode: line.costCode,
        costCodeLabel: codeLabel.get(String(line.costCodeId)) || line.costCode,
        description: `${group.description}${code?.description ? `: ${code.description}` : ''}`,
        amount: line.forecastStatus === 'pending' || line.qsForecast == null ? null : line.qsForecast };
    });
    onRaiseVariationOrder({ groupId: group.id, groupReference: group.reference, description: group.description, reference: group.contractorReference || '',
      reason: `Formal instruction of ${group.reference}${group.contractorReference ? ` (${group.contractorReference})` : ''}`, lines });
  }

  const toggle = id => setExpanded(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  const formView = form ? <form className="po-cert-application__form po-commercial-form po-variation-groups__form" onSubmit={save} aria-label={group ? `${groupsInTable ? 'Claim and assessment' : 'Record claim or add cost code'} ${group.reference}` : 'New multi-code variation'}>
      <h4>{group ? (groupsInTable ? `${group.reference}${group.contractorReference ? ` · ${group.contractorReference}` : ''} · contractor claim and QS assessment` : `${group.reference} · record claim or add cost code`) : 'New multi-code variation'}</h4>
      {formError ? <div role="alert" className="po-list-feedback po-list-feedback--error">{formError}</div> : null}
      {!group ? <>
        <label><span>Description</span><textarea rows="3" className="input" aria-label="Variation description" value={form.description} onChange={e => update({ description: e.target.value })} /></label>
        <label><span>Contractor variation reference (optional)</span><input className="input" aria-label="Contractor variation reference" value={form.contractorReference} onChange={e => update({ contractorReference: e.target.value })} /></label>
        <label><span>Reason / assessment basis</span><textarea rows="2" className="input" aria-label="Variation reason" value={form.reason} onChange={e => update({ reason: e.target.value })} /></label>
      </> : null}
      <fieldset><legend>{group ? 'Add cost codes (optional)' : 'Cost codes affected'}</legend>
        {form.newLines.map((line, index) => <div key={line.key} className="po-commercial-editor">
          <label><span>Cost code {(group?.lines.length || 0) + index + 1}</span><select className="input" aria-label={`Line ${(group?.lines.length || 0) + index + 1} cost code`} value={line.costCodeId} onChange={e => updateLine(line.key, { costCodeId: e.target.value })}>
            <option value="">Select cost code</option>
            <optgroup label="On this order">{state.costCodes.filter(code => code.onPackageOrder).map(code => <option key={code.costCodeId} value={code.costCodeId}>{codeLabel.get(String(code.costCodeId))}</option>)}</optgroup>
            <optgroup label="Other cost codes established in this development">{state.costCodes.filter(code => !code.onPackageOrder).map(code => <option key={code.costCodeId} value={code.costCodeId}>{codeLabel.get(String(code.costCodeId))}</option>)}</optgroup>
          </select></label>
          <label><span>QS forecast (blank = pending)</span><input className="input" type="number" step="0.01" aria-label={`Line ${(group?.lines.length || 0) + index + 1} QS forecast`} value={line.qsForecast} onChange={e => updateLine(line.key, { qsForecast: e.target.value })} /></label>
          <button type="button" className="po-cert-workspace__link" onClick={() => setForm(current => ({ ...current, newLines: current.newLines.filter(entry => entry.key !== line.key), proposal: null, proposalDecision: null }))}>Remove</button>
        </div>)}
        <button type="button" className="po-cert-workspace__link" onClick={() => setForm(current => ({ ...current, newLines: [...current.newLines, blankLine()], proposal: null, proposalDecision: null }))}>Add cost code</button>
        {group && form.newLines.length ? <label><span>Reason for adding the cost code</span><textarea rows="2" className="input" aria-label="Reason for adding cost code" value={form.reason} onChange={e => update({ reason: e.target.value })} /></label> : null}
      </fieldset>
      <fieldset><legend>Contractor claim (optional)</legend>
        {certificateMode && (applicationLines.length || selectedApplicationLine) ? <label><span>From the contractor's application</span><select className="input" aria-label="Application variation line" value={form.applicationLineId || ''} onChange={e => chooseApplicationLine(e.target.value)}>
          <option value="">Not from an application line</option>
          {applicationLines.map(line => <option key={line.id} value={line.id}>{`${line.contractorReference ? `${line.contractorReference} · ` : ''}${line.description} · ${money(line.claimToDate)}`}</option>)}
        </select></label> : null}
        <label><span>Contractor claim for this variation</span><input className="input" type="number" step="0.01" aria-label="Contractor claim" value={form.claim} readOnly={Boolean(selectedApplicationLine)} onChange={e => update({ claim: e.target.value, proposal: null, proposalDecision: null })} /></label>
        {selectedApplicationLine ? <p role="note">The claim is the application line's cumulative claim, recorded once. Saving resolves the line into this variation; it is then not offered for separate reconciliation.</p> : null}
        {group ? <label><span>Contractor reference for this claim (optional)</span><input className="input" aria-label="Claim contractor reference" value={form.contractorReference} onChange={e => update({ contractorReference: e.target.value })} /></label> : null}
        {claimEntered ? <>
          <label><span>Allocate the claim by</span><select className="input" aria-label="Allocation basis" value={form.basis} onChange={e => update({ basis: e.target.value, proposal: null, proposalDecision: null })}>
            <option value="contractor_breakdown">Contractor breakdown</option><option value="qs_allocation">QS allocation</option><option value="pro_rata">Pro-rata to QS forecast (proposal)</option>
          </select></label>
          {proRata ? <p><button type="button" className="po-list-btn-secondary" onClick={requestProposal}>Show pro-rata proposal</button> The proposal uses the current QS forecasts as weights and is applied only when you accept or amend it.</p> : null}
          <table className="po-data-table po-variation-groups__allocation" aria-label="Claim allocation">
            <thead><tr><th>Line</th><th>QS forecast</th><th>Current contractor position</th>{form.proposal ? <th>Weight</th> : null}<th>Allocated claim (£)</th></tr></thead>
            <tbody>{allocationLines.map(line => {
              const proposed = form.proposal?.allocations.find(entry => entry.ref === line.ref);
              return <tr key={line.ref}><td>{line.label}</td><td className="po-money">{line.forecast == null ? 'Pending' : money(line.forecast)}</td><td className="po-money">{line.position == null ? '—' : money(line.position)}</td>
                {form.proposal ? <td className="po-money">{proposed ? `${(proposed.weight * 100).toFixed(2)}%` : '—'}</td> : null}
                <td><input className="input" type="number" step="0.01" aria-label={`Allocated claim ${line.label}`} value={form.allocation[line.ref] ?? ''} onChange={e => setAllocation(line.ref, e.target.value)} disabled={proRata && !form.proposal} /></td></tr>;
            })}</tbody>
            <tfoot><tr><td colSpan={form.proposal ? 4 : 3}>Unallocated</td><td className="po-money" role="status" aria-label="Unallocated claim">{money(differencePence / 100)}</td></tr></tfoot>
          </table>
          {proRata && form.proposal && form.proposalDecision !== 'amended' ? <label className="po-variation-groups__accept"><input type="checkbox" aria-label="Accept pro-rata proposal" checked={form.proposalDecision === 'accepted'} onChange={e => update({ proposalDecision: e.target.checked ? 'accepted' : null })} /> Accept the proposal as shown</label> : null}
          {(amended || form.basis === 'qs_allocation') ? <label><span>{amended ? 'Reason for amending the proposal' : 'Reason for the QS allocation'}</span><textarea rows="2" className="input" aria-label="Allocation reason" value={form.allocationReason} onChange={e => update({ allocationReason: e.target.value })} /></label> : null}
          {allocationEntered && unfilled.length ? <p role="note" aria-label="Allocation incomplete">Enter an allocation for every line, including 0 where this claim no longer includes it: {unfilled.map(line => line.label).join(', ')}. The line and its history are kept.</p> : null}
          {!allocationEntered && !proRata ? <p>Claim only: the claim is recorded without allocation or assessment.</p> : null}
        </> : null}
      </fieldset>
      {certificateMode ? <fieldset className="po-variation-groups__assessment"><legend>QS assessment on certificate {certificate.certificateNumber ?? ''}</legend>
        <p>Assess each line on its own cost code. Leave a line blank to record the claim without assessing it. Previous certification on existing lines is kept; enter this certificate's signed movement. A contractor claim, allocation or variation total confers no Payment Authority: positive certification without authority follows the certificate approval route.</p>
        <table className="po-data-table" aria-label="Certificate assessment by line">
          <thead><tr><th>Line</th>{rowsById ? <><th>Formal VO</th><th>Previously certified</th></> : null}<th>This certificate (£)</th>{rowsById ? <th>Cumulative assessment</th> : null}<th>Zero means</th></tr></thead>
          <tbody>{allocationLines.map(line => { const entry = form.assessments?.[line.ref] || { value: '', decision: '' }; const zero = entry.value !== '' && Number(entry.value) === 0;
              // onInput as well as onChange: React suppresses onChange when a number input's value stays '' (a half-typed "5e", or clearing it), so badInput must be read on every input event.
              const setAssessment = e => update({ assessments: { ...form.assessments, [line.ref]: { ...entry, value: e.target.value, badInput: Boolean(e.target.validity?.badInput) } } });
            const evidence = rowsById?.get(line.ref) || null;
            const previous = evidence ? Number(evidence.previousCertified || 0) : 0;
            const cumulative = entry.value === '' || entry.badInput || !Number.isFinite(Number(entry.value)) ? null : (toPence(previous) + toPence(entry.value)) / 100;
            return <tr key={line.ref}><td>{line.label}{form.savedAssessments?.[line.ref] ? <small>Saved on this certificate: {money(form.savedAssessments[line.ref].value)}</small> : null}</td>
              {rowsById ? <><td className="po-money">{money(evidence?.authority?.effectiveVoAuthority || 0)}</td><td className="po-money">{money(previous)}</td></> : null}
              <td><input className="input" type="number" step="0.01" aria-label={`Assessment ${line.label}`} value={entry.value} onChange={setAssessment} onInput={setAssessment} /></td>
              {rowsById ? <td className="po-money" aria-label={`Cumulative assessment ${line.label}`}>{cumulative == null ? '—' : money(cumulative)}</td> : null}
              <td>{zero ? <select className="input" aria-label={`Zero assessment decision ${line.label}`} value={entry.decision || ''} onChange={e => update({ assessments: { ...form.assessments, [line.ref]: { ...entry, decision: e.target.value } } })}><option value="">Choose</option><option value="no_current_draw">No draw this certificate</option><option value="rejected">Rejected (cumulative nil)</option></select> : '—'}</td></tr>; })}</tbody>
        </table>
        {assessed.length ? <label><span>QS assessment basis</span><textarea rows="2" className="input" aria-label="QS assessment basis" value={form.assessmentBasis || ''} onChange={e => update({ assessmentBasis: e.target.value })} /></label> : null}
        {assessmentInvalid ? <p role="note" aria-label="Assessment incomplete">{assessmentInvalid.entry.needsDecision ? `Say whether the zero on ${assessmentInvalid.line.label} is a rejection or no draw this certificate.` : `Enter a valid signed amount for ${assessmentInvalid.line.label}.`}</p> : null}
      </fieldset> : null}
      <div className="po-commercial-editor__actions"><button type="submit" disabled={!canSave}>{busy ? 'Saving variation' : 'Save variation'}</button><button type="button" className="po-cert-workspace__link" disabled={busy || Boolean(pending)} title={dirty ? 'Discards the unsaved entries in this form' : undefined} onClick={() => { if (pending) return; setForm(null); setFormError(''); setFeedback(''); }}>Cancel</button></div>
    </form> : null;

  return <section className="po-variation-groups" aria-label="Multi-code variations">
    <header className="po-variation-groups__header">
      <div><h3>{certificateMode ? (groupsInTable ? 'New multi-code contractor variation' : 'Multi-code contractor variations on this certificate') : 'Multi-code variations'}</h3><p>{groupsInTable ? 'Record a contractor variation that spans several cost codes. Existing multi-code variations are claimed and assessed in the Variations table above.' : 'One contractor variation, allocated across the cost codes it affects. Each line is a Variation Account line on its own code; the variation total adds nothing on its own.'}</p></div>
      {canCreate && offerGrouping ? <button type="button" className="po-list-btn-secondary" disabled={switchBlocked} title={switchTitle} onClick={() => { if (switchBlocked) return; openForm(blankForm()); }}>New multi-code variation</button> : null}
    </header>
    {state.error ? <div role="alert" className="po-list-feedback po-list-feedback--error">{state.error}</div> : null}
    {feedback ? <p role="status">{feedback}</p> : null}
    {pending ? <div role="alert" className="po-list-feedback po-list-feedback--error po-variation-groups__recovery">
      <p>The last save{pending.payload.groupId ? ` of ${state.groups.find(item => item.id === pending.payload.groupId)?.reference || 'this variation'}` : ''} did not return a result, so it may already have been recorded. Confirm it by retrying the original save: it is sent exactly as submitted and cannot be recorded twice.{pending.attempts > 1 ? ` (${pending.attempts} attempts so far.)` : ''}</p>
      <p>Until it is confirmed, the form stays on this variation: another variation cannot be opened or started, and the form cannot be cancelled.</p>
      {form ? <p>Any edits you have made since are kept in the form and can be saved after the original is confirmed.</p> : null}
      <button type="button" className="po-list-btn-secondary" disabled={busy} onClick={() => submit(pending)}>Retry original save</button>
    </div> : null}
    {certificateMode && ((offerGrouping && applicationLines.length) || groupedApplicationLines.length) ? <div className="po-variation-groups__application" aria-label="Contractor application variation lines">
      {offerGrouping && applicationLines.length ? <><p><strong>Application lines awaiting reconciliation.</strong> A claim that spans several cost codes is resolved once into a multi-code variation; it is then not available for separate reconciliation.</p>
        <ul>{applicationLines.map(line => <li key={line.id}><span>{line.contractorReference ? `${line.contractorReference} · ` : ''}{line.description} · {money(line.claimToDate)}</span>
          {canCreate && offerGrouping ? <button type="button" className="po-cert-workspace__link" aria-label={`Group across cost codes ${line.contractorReference || line.description}`} disabled={switchBlocked} title={switchTitle} onClick={() => { if (switchBlocked) return; openForm(blankForm(null, line)); }}>Group across cost codes</button> : null}</li>)}</ul></> : null}
      {groupedApplicationLines.length ? <ul aria-label="Application lines resolved into multi-code variations">{groupedApplicationLines.map(line => <li key={line.id}>{line.contractorReference ? `${line.contractorReference} · ` : ''}{line.description} · {money(line.claimToDate)}: resolved into <strong>{line.groupReference}</strong> (claim {line.claimSequence})</li>)}</ul> : null}
    </div> : null}
    {state.groups.length && !groupsInTable ? <div className="po-table-wrap"><table className="po-data-table po-variation-account__table po-variation-groups__table">
      <thead><tr><th>Variation</th><th>Cost codes</th><th>QS forecast</th><th>Contractor claim</th><th>Claim allocated</th><th>Certified to date</th><th>Lines</th></tr></thead>
      <tbody>{state.groups.map(item => <Fragment key={item.id}>
        <tr data-variation-group={item.reference}>
          <td><strong>{item.reference}</strong>{item.contractorReference ? <small>Contractor ref {item.contractorReference}</small> : null}<span className="po-variation-account__description">{item.description}</span></td>
          <td>{item.lines.map(line => line.costCode).join(', ')}</td>
          <td className="po-money">{item.totals.qsForecast == null ? <>{money(item.totals.qsForecastKnown)}<small>{item.totals.pendingForecastLines} line(s) pending forecast</small></> : money(item.totals.qsForecast)}</td>
          <td className="po-money">{item.totals.contractorClaim == null ? 'No claim recorded' : money(item.totals.contractorClaim)}</td>
          <td className="po-money">{item.totals.claimAllocated == null ? (item.totals.contractorClaim == null ? '—' : 'Not allocated') : money(item.totals.claimAllocated)}</td>
          <td className="po-money">{money(item.totals.cumulativeCertified)}</td>
          <td><button type="button" className="po-cert-workspace__link" aria-expanded={expanded.has(item.id)} aria-label={`${expanded.has(item.id) ? 'Hide' : 'Show'} lines ${item.reference}`} onClick={() => toggle(item.id)}>{item.totals.lineCount} line{item.totals.lineCount === 1 ? '' : 's'}</button>
            {canCreate ? <button type="button" className="po-cert-workspace__link" aria-label={`Record claim or add cost code ${item.reference}`} disabled={switchBlocked} title={switchTitle} onClick={() => { if (switchBlocked) return; openForm(blankForm(item, null, rowsById)); }}>Claim / add code</button> : null}
            {onRaiseVariationOrder && !certificateMode ? <button type="button" className="po-cert-workspace__link" aria-label={`Raise Variation Order ${item.reference}`} disabled={Boolean(pending) || busy} onClick={() => raiseVariationOrder(item)}>Raise VO</button> : null}</td>
        </tr>
        {expanded.has(item.id) ? <tr className="po-variation-account__evidence"><td colSpan="7">
          <table className="po-data-table po-variation-groups__lines" aria-label={`${item.reference} lines`}>
            <thead><tr><th>Line</th><th>Cost code</th><th>QS forecast</th><th>Claim allocated</th><th>Certified to date</th></tr></thead>
            <tbody>{item.lines.map(line => {
              const allocated = item.currentClaim?.currentAllocation?.lines.find(entry => entry.variationAccountItemId === line.id);
              return <tr key={line.id}><td>{line.groupLine} · {line.reference}</td><td>{codeLabel.get(String(line.costCodeId)) || line.costCode}</td>
                <td className="po-money">{line.forecastStatus === 'pending' ? 'Pending forecast' : money(line.qsForecast)}</td>
                <td className="po-money">{allocated ? money(allocated.allocated) : '—'}</td>
                <td className="po-money">{money(line.cumulativeLockedCertification ?? 0)}</td></tr>;
            })}</tbody>
          </table>
          {item.positions?.allocationPending && item.positions.basisClaimSequence ? <p role="note">Contractor positions are from claim {item.positions.basisClaimSequence}, which claim {item.positions.supersededByClaimSequence} has superseded. Allocate claim {item.positions.supersededByClaimSequence} to every line to make it the current position.</p> : null}
          {item.currentClaim?.currentAllocation ? <p>Claim {item.currentClaim.sequence} allocation revision {item.currentClaim.currentAllocation.revision}: {BASIS_LABEL[item.currentClaim.currentAllocation.basis]}{item.currentClaim.currentAllocation.reason ? ` — ${item.currentClaim.currentAllocation.reason}` : ''}{item.currentClaim.currentAllocation.provenance?.weights ? ` · proposal weights frozen when recorded: ${item.currentClaim.currentAllocation.provenance.weights.map(weight => `line ${weight.line} ${money(weight.forecastPence / 100)}`).join(', ')}` : ''}</p> : null}
          <p>Assessments are entered on the payment certificate, line by line, against each line's own cost code.</p>
        </td></tr> : null}
      </Fragment>)}</tbody>
    </table></div> : (!state.loading && state.groupingAvailable && !groupsInTable ? <p className="po-list-feedback">No multi-code variations recorded.</p> : null)}

    {form && !(groupsInTable && form.groupId) ? formView : null}
    {form && groupsInTable && form.groupId && formHosts?.[form.groupId] ? createPortal(formView, formHosts[form.groupId]) : null}
  </section>;
}
