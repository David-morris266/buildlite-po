import { useEffect, useRef, useState } from 'react';
import { listApplicationVariations, recordApplicationVariationLine } from '../api/paymentApplications';

/**
 * PO-001 Slice 7B: record a contractor application variation line inside the Draft certificate.
 *
 * The line is contractor evidence only (the existing application-line service, migration 034):
 * recording it assesses nothing, certifies nothing and creates no Variation Account item. The QS
 * then resolves it through the existing routes, without leaving the certificate:
 *   - to one cost code: "Existing claim recovery" (new or existing variation, single-code), or
 *   - across several cost codes: "Group across cost codes" (multi-code variation group, 079).
 * Each line's resolution state is shown here: awaiting reconciliation, matched or grouped.
 *
 * Save safety (Codex P1 correction). Each submission is one operation with a stable request ID and
 * an immutable payload, bound to its package, certificate and application. The server records it
 * once: an exact retry with the same request ID replays the original line, a different payload
 * under that ID is refused, and a contractor reference already on this application is refused
 * (authoritatively, under the package lock). A network error or a 5xx gateway/server status is an
 * uncertain outcome: the operation is kept (in session storage, for same-tab recovery) and the QS
 * can resend it exactly. A 4xx is a definite refusal: the operation ends and the entry stays
 * editable; the next submission is a new operation. A late response for an operation that is no
 * longer current, or for another scope, never clears or overwrites the current one: ownership is
 * the accepted Slice 6 operation/attempt model (PackageVariationGroups), checked at each mutation.
 */
const gbp = (value) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(Number(value) || 0);
const pence = (value) => Math.round(Number(value) * 100);
const blank = { contractorReference: '', description: '', cumulativeClaim: '', previousClaim: '0' };
// Matches the server's reference key: surrounding whitespace and case ignored; inner whitespace significant.
const norm = (value) => String(value ?? '').trim().toLowerCase();
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const newRequestId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));
export const uncertainOutcome = (error) => !error?.status || error.status >= 500;

// An unresolved operation is kept per package and application. Storage is changed only while it
// still holds the same request ID, so a late result cannot clear or replace another operation.
const pendingKey = (packageId, applicationId) => `buildlite.applicationVariationLine.pending.${packageId}.${applicationId}`;
export function readPendingLine(packageId, applicationId) {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(pendingKey(packageId, applicationId)) || 'null');
    return value?.packageId === packageId && value.applicationId === applicationId && value.requestId && value.payload ? value : null;
  } catch { return null; }
}
function storePending(operation) {
  const current = readPendingLine(operation.packageId, operation.applicationId);
  if (current && current.requestId !== operation.requestId) return false;
  try { window.sessionStorage.setItem(pendingKey(operation.packageId, operation.applicationId), JSON.stringify(operation)); } catch { /* storage unavailable: recovery lasts while the page is open */ }
  return true;
}
function clearPendingIfOwned(operation) {
  const current = readPendingLine(operation.packageId, operation.applicationId);
  if (!current || current.requestId !== operation.requestId) return;
  try { window.sessionStorage.removeItem(pendingKey(operation.packageId, operation.applicationId)); } catch { /* storage unavailable */ }
}
let attemptSequence = 0;

export function applicationLineStatus(line) {
  if (line?.groupedVariation?.groupReference) return `Grouped into ${line.groupedVariation.groupReference} (claim ${line.groupedVariation.claimSequence ?? '?'})`;
  if (line?.reconciliationState === 'grouped') return 'Grouped into a multi-code variation';
  if (line?.matchedVariation?.reference) return `Matched to ${line.matchedVariation.reference}`;
  if (line?.variationAccountItemId) return 'Matched to a variation';
  return 'Awaiting reconciliation';
}

export default function ApplicationVariationLineEntry({ packageId, certificate, application, resolutionKey = '', onRecorded }) {
  const [lines, setLines] = useState([]);
  const [form, setForm] = useState(blank);
  const [invalid, setInvalid] = useState({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [message, setMessage] = useState({ text: '', error: false });
  const scope = `${packageId}:${certificate?.id}:${application?.id}:${application?.revisionNumber ?? ''}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  // Operation and attempt ownership (the accepted Slice 6 model, PackageVariationGroups): the
  // screen is owned by one durable operation (request ID) at a time, and by its latest attempt.
  // Every asynchronous effect on operation-owned state checks ownership at the point of mutation.
  const ownerRef = useRef(null);
  const latestAttempt = useRef(null);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  const load = async () => {
    if (!application?.id) return [];
    const requested = scope;
    const next = await listApplicationVariations(packageId, application.id);
    if (scopeRef.current === requested) setLines(next);
    return next;
  };

  useEffect(() => {
    // Same-tab recovery: an operation left unresolved for this application (and certificate) is
    // restored with the values it sent; it is never shown under another certificate or application.
    const stored = application?.id ? readPendingLine(packageId, application.id) : null;
    const recoverable = stored && stored.certificateId === (certificate?.id ?? null) ? stored : null;
    ownerRef.current = recoverable ? { requestId: recoverable.requestId, scope } : null;
    latestAttempt.current = null; busyRef.current = false; setBusy(false);
    setPending(recoverable);
    setForm(recoverable ? recoverable.form : blank); setInvalid({});
    setMessage(recoverable
      ? { text: `A submission for ${recoverable.payload.contractorReference || 'this variation'} has not been confirmed. Retry the same submission to confirm it; it cannot record a second line.`, error: true }
      : { text: '', error: false });
    load().catch((error) => setMessage({ text: error.message, error: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  // Reconciliation happens in sibling panels (grouping or Existing claim recovery). When the certificate's
  // reconciliation evidence changes, refresh each line's resolution without clearing a part-typed entry.
  const resolutionSeen = useRef(resolutionKey);
  useEffect(() => {
    if (resolutionSeen.current === resolutionKey) return;
    resolutionSeen.current = resolutionKey;
    load().catch(() => { /* the lines keep their last known state; the next load reports */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolutionKey]);

  const set = (key) => (event) => {
    const { value, validity } = event.target;
    setInvalid((current) => ({ ...current, [key]: Boolean(validity?.badInput) }));
    setForm((current) => ({ ...current, [key]: value }));
  };

  const cumulative = form.cumulativeClaim === '' ? null : Number(form.cumulativeClaim);
  const previous = form.previousClaim === '' ? 0 : Number(form.previousClaim);
  const thisClaim = cumulative == null || !Number.isFinite(cumulative) || !Number.isFinite(previous)
    ? null : (pence(cumulative) - pence(previous)) / 100;

  async function record() {
    if (busyRef.current) return;
    if (pending) { await submit(pending); return; }
    setMessage({ text: '', error: false });
    const description = form.description.trim();
    const reference = form.contractorReference.trim();
    if (invalid.cumulativeClaim || invalid.previousClaim) { setMessage({ text: 'Enter amounts as numbers. Nothing has been recorded.', error: true }); return; }
    if (!description) { setMessage({ text: 'Enter the contractor\'s description of the variation. Nothing has been recorded.', error: true }); return; }
    if (cumulative == null || !Number.isFinite(cumulative)) { setMessage({ text: 'Enter the cumulative amount claimed to date. Nothing has been recorded.', error: true }); return; }
    if (!Number.isFinite(previous)) { setMessage({ text: 'Enter the amount previously claimed, or 0. Nothing has been recorded.', error: true }); return; }
    // A quick check against the lines on screen; the server enforces the same rule authoritatively.
    const duplicate = reference && lines.find((line) => norm(line.contractorReference) === norm(reference));
    if (duplicate) {
      setMessage({ text: `${reference} is already recorded on this application (${lowerFirst(applicationLineStatus(duplicate))}). A revised claim belongs on the next application. Nothing has been recorded.`, error: true });
      return;
    }
    // The operation is captured exactly as sent and never edited: a changed entry is a new operation.
    const requestId = newRequestId();
    const operation = Object.freeze({
      packageId, certificateId: certificate?.id ?? null, applicationId: application.id, scope, requestId, attempts: 0,
      form: { ...form },
      payload: Object.freeze({ requestId, contractorReference: reference || null, description, contractorValue: cumulative, previousClaim: previous, currentClaim: thisClaim, cumulativeClaim: cumulative }),
    });
    if (!storePending(operation)) {
      setMessage({ text: 'Another submission on this application has not been confirmed. Reload the certificate to recover it before recording again.', error: true });
      return;
    }
    await submit(operation);
  }

  // Every path follows one rule (Slice 6): stored recovery changes only while it still holds this
  // request ID, and on-screen state (form, pending, busy, message) changes only while this operation
  // still owns the screen. Any attempt's success or exact replay settles its own operation if that
  // operation still owns the screen; an uncertain outcome or a refusal is acted on only when it
  // answers the latest attempt. A response for a completed or superseded operation changes nothing
  // but a scoped refresh of the authoritative lines.
  async function submit(operation) {
    const attempt = ++attemptSequence;
    ownerRef.current = { requestId: operation.requestId, scope: operation.scope };
    latestAttempt.current = attempt;
    busyRef.current = true; setBusy(true);
    setPending(operation);
    setMessage({ text: operation.attempts ? 'Confirming the original submission…' : '', error: false });
    const owns = () => aliveRef.current && scopeRef.current === operation.scope && ownerRef.current?.requestId === operation.requestId;
    const latest = () => owns() && latestAttempt.current === attempt;
    const settle = () => { ownerRef.current = null; latestAttempt.current = null; busyRef.current = false; setBusy(false); setPending(null); };
    const refresh = async () => { if (aliveRef.current && scopeRef.current === operation.scope) { try { await load(); } catch { /* the lines keep their last known state */ } } };
    let saved = null; let failure = null;
    try { saved = await recordApplicationVariationLine(operation.packageId, operation.applicationId, operation.payload); }
    catch (cause) { failure = cause || new Error('The line was not recorded.'); }

    if (!failure) {
      // Recorded or replayed: authoritative for this operation, whichever attempt carried it.
      clearPendingIfOwned(operation);
      if (!owns()) { await refresh(); return; }
      settle();
      setForm(blank);
      const reference = operation.payload.contractorReference || 'The variation';
      setMessage({ text: saved?.replayed ? `${reference} was already recorded by the original submission; nothing was recorded twice.` : `${reference} is recorded as contractor evidence and awaits reconciliation below.`, error: false });
      await refresh();
      await onRecorded?.();
      return;
    }
    if (uncertainOutcome(failure)) {
      // Unknown outcome: the original operation (same payload, same request ID) stays recoverable.
      const stored = readPendingLine(operation.packageId, operation.applicationId);
      const next = Object.freeze({ ...operation, attempts: Math.max(stored?.requestId === operation.requestId ? stored.attempts ?? 0 : 0, operation.attempts) + 1 });
      if (stored?.requestId === operation.requestId) storePending(next);
      if (!latest()) return;
      latestAttempt.current = null; busyRef.current = false; setBusy(false);
      setPending(next);
      setMessage({ text: `The outcome is not known${failure.status ? ` (server status ${failure.status})` : ''}: ${failure.message}. The submission is kept unchanged. Retry the same submission to confirm it; it cannot record a second line.`, error: true });
      await refresh();
      return;
    }
    // A definite refusal ends the operation only when it answers the latest attempt. An older
    // attempt's refusal is not evidence about a newer attempt that may yet commit.
    if (!latest()) return;
    clearPendingIfOwned(operation);
    settle();
    setForm(operation.form);
    setMessage({ text: failure.message || 'The line was not recorded.', error: true });
    await refresh();
  }

  // Leave an unconfirmed submission without resending it (for example once the refreshed list shows it).
  function discard() {
    if (!pending || busyRef.current) return;
    clearPendingIfOwned(pending);
    ownerRef.current = null; latestAttempt.current = null;
    setForm(pending.form);
    setPending(null);
    setMessage({ text: 'The unconfirmed submission was set aside. Check the lines below before recording it again; a new submission is a new operation.', error: false });
  }

  if (!application?.id) return null;
  const locked = busy || Boolean(pending);
  return (
    <section className="po-application-variation-entry" aria-label="Contractor application variations">
      <h4>Contractor application variations</h4>
      <p>
        Record each variation the contractor has claimed on this application. Recording a claim does not assess or certify
        it. Then reconcile it below, either to one cost code (Existing claim recovery: a new or existing variation) or
        across several cost codes (Group across cost codes).
      </p>
      <div className="po-application-variation-entry__form">
        <label><span>Contractor reference</span>
          <input className="input" value={form.contractorReference} onChange={set('contractorReference')} placeholder="e.g. CV27" disabled={locked} />
        </label>
        <label className="po-application-variation-entry__wide"><span>Description</span>
          <input className="input" value={form.description} onChange={set('description')} disabled={locked} />
        </label>
        <label><span>Cumulative claimed to date (£)</span>
          <input className="input" type="number" step="0.01" value={form.cumulativeClaim} onChange={set('cumulativeClaim')} disabled={locked} />
        </label>
        <label><span>Previously claimed (£)</span>
          <input className="input" type="number" step="0.01" value={form.previousClaim} onChange={set('previousClaim')} disabled={locked} />
        </label>
        <div className="po-application-variation-entry__derived">
          <span>This claim</span>
          <strong>{thisClaim == null ? '—' : gbp(thisClaim)}</strong>
        </div>
        <button type="button" className="po-list-btn-secondary" onClick={record} disabled={busy}>
          {busy ? 'Recording…' : pending ? 'Retry the same submission' : 'Record application variation'}
        </button>
        {pending && !busy ? <button type="button" className="po-list-btn-secondary" onClick={discard}>Set aside</button> : null}
      </div>
      {message.text ? <p role={message.error ? 'alert' : 'status'} className={`po-list-feedback${message.error ? ' po-list-feedback--error' : ''}`}>{message.text}</p> : null}
      {lines.length ? (
        <div className="po-table-scroll">
          <table className="po-table" aria-label="Application variation lines">
            <thead><tr><th>Ref</th><th>Description</th><th>Cumulative claim</th><th>This claim</th><th>Resolution</th></tr></thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>{line.contractorReference || '—'}</td>
                  <td>{line.description}</td>
                  <td className="po-money">{gbp(line.cumulativeClaim)}</td>
                  <td className="po-money">{gbp(line.currentClaim)}</td>
                  <td>{applicationLineStatus(line)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>No contractor variation lines recorded on this application.</p>}
    </section>
  );
}
