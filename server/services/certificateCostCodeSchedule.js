// PO-001 Slice 5: frozen per-cost-code certificate schedules (design addendum §10 B1).
//
// One contractual subcontract package keeps ONE cumulative payment certificate. Its gross
// certification and its signed recovery deductions are attributed to canonical cost codes
// as two separate schedules, each reconciled exactly (integer pence) to the certificate's
// own authoritative total. The CVR's combined certified position is derived per code from
// the two. Retention, VAT and net payment stay package-level and are never allocated.
//
// Every attributed amount is a source-level fact with its identities kept distinct:
//   source identity      - the permanent financial identity (cell id, CE id, VO line id, ...);
//   costCodeId           - the canonical tenant Cost Code Master record identity;
//   costCodeKey/costCode - the reporting key and the frozen code snapshot (label).
// Codes come only from governed source evidence: frozen order-line codes on cells, Issued
// VO line authority, and Commercial Events whose code was recorded deliberately. A package
// display code is never authoritative attribution on a multi-code package: such facts are
// reported as attribution issues and contained, never guessed or redistributed.
//
// The schedule is frozen into the certificate's valuation snapshot at lock (existing
// immutable lock evidence; no schema change). Consumers verify it from its own frozen facts
// before adopting any value (verifyFrozenCertificateSchedule).
const {
  ATTRIBUTION_STATES, buildMasterIndex, resolveFactIdentity, toPence,
} = require('./costCodeAttribution');
const { normaliseCostCodeKey, reconstructGrossWorks, reconstructRecoverySigned } = require('./cvrCloseFormulas');

const CERTIFICATE_ATTRIBUTION_VERSION = 'certificate_attribution_v1';
const SCHEDULES = Object.freeze({ gross: 'gross', recovery: 'recovery' });
const COMPONENTS = Object.freeze({
  orderedWork: 'orderedWork',
  variationAccount: 'variationAccount',
  commercialEvents: 'commercialEvents',
  variationOrders: 'variationOrders',
  paymentDiscovered: 'paymentDiscovered',
  recoveries: 'recoveries',
});
const UNESTABLISHED = 'unestablished';
// Provenance of a Commercial Event's cost code, recorded server-side (commercialEventRepository).
// Only `explicit` (a deliberate selection validated against the tenant Cost Code Master) is
// governed; `unverified` records a code that did not resolve to an active tenant cost code.
const CE_CODE_PROVENANCE = Object.freeze({ explicit: 'explicit', packageDefault: 'packageDefault', unverified: 'unverified' });

const text = (value) => String(value ?? '').trim();
const isRecoveryLine = (line) => line?.lineType === 'recoveryDeduction';
const isValueLine = (line) => !line?.lineType || line.lineType === 'valueInclusion';

// The single order code of a single-code contractual package: there the package code IS the
// governed code of every fact, exactly as legacy packages behave.
function soleCode(packageCodes) {
  const codes = packageCodes instanceof Map ? [...packageCodes.values()] : [];
  return codes.length === 1 ? { costCodeId: codes[0].costCodeId || null, costCode: codes[0].costCodeSnapshot || codes[0].costCodeKey } : null;
}

// A Commercial Event's code is governed only by the server-owned selection record
// (`costCodeSelection`, top level of the stored payload; Codex P1-1). It must be an explicit
// selection carrying the canonical tenant cost-code identity and still match the event's
// recorded code. Nothing else is trusted: not nested payload fields, not a code that merely
// differs from the display code, not legacy events without a record. On a single-code
// package the package code is the governed default, exactly as legacy packages behave.
function governedEventCode(event, packageCodes) {
  const sole = soleCode(packageCodes);
  if (sole) return sole;
  const selection = event?.costCodeSelection;
  const code = text(event?.costCode ?? event?.cost_code);
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) return null;
  if (selection.provenance !== CE_CODE_PROVENANCE.explicit || !text(selection.costCodeId) || !text(selection.costCodeKey)) return null;
  if (!code || normaliseCostCodeKey(code) !== normaliseCostCodeKey(selection.costCodeKey)) return null;
  return { costCodeId: text(selection.costCodeId), costCode: code };
}

const unestablished = (reason) => ({ unestablished: true, reason });

// Source-level facts for one certificate. Zero-value facts carry no money and are omitted,
// so unattributed but unmoved work never blocks (Slice 4: only affected items block).
function certificateAttributionFacts({
  cells = [], commercialLines = [], eventsById = new Map(), variationOrdersById = new Map(),
  variationAssessments = [], paymentDiscoveredItems = [], packageCodes = new Map(),
} = {}) {
  const facts = [];
  const sole = soleCode(packageCodes);
  const vaById = new Map(variationAssessments.map((item) => [`variation-assessment:${item.id}`, item]));
  const pdById = new Map(paymentDiscoveredItems.map((item) => [`payment-discovered:${item.id}`, item]));
  for (const cell of cells) {
    const pence = toPence(cell.thisCertificateValue ?? 0);
    if (!pence) continue;
    facts.push({
      schedule: SCHEDULES.gross, component: COMPONENTS.orderedWork, source: 'cell',
      id: cell.cellId || null, reference: [cell.plotLabel || cell.plotKey, cell.stageLabel || cell.stageKey].filter(Boolean).join(' / '),
      pence, costCodeId: cell.costCodeId ?? null, costCode: cell.costCodeSnapshot || cell.costCodeKey || null,
    });
  }
  for (const line of commercialLines) {
    const pence = toPence(line.amountThisCertificate ?? 0);
    if (!pence || (!isValueLine(line) && !isRecoveryLine(line))) continue;
    const base = { pence, id: line.id || null };
    if (line.sourceType === 'variationOrder') {
      const authority = variationOrdersById.get(line.variationOrderId)?.lines?.find((item) => item.id === line.variationOrderLineId) || null;
      facts.push({
        ...base, schedule: SCHEDULES.gross, component: COMPONENTS.variationOrders, source: 'variationOrderLine',
        id: line.variationOrderLineId || base.id, reference: line.sourceReference || '',
        ...(authority ? { costCodeId: authority.costCodeId ?? null, costCode: authority.costCode || null }
          : unestablished(`Variation Order line ${line.sourceReference || line.variationOrderLineId} has no Issued authority to attribute.`)),
      });
      continue;
    }
    if (vaById.has(line.id)) {
      const item = vaById.get(line.id);
      facts.push({
        ...base, schedule: SCHEDULES.gross, component: COMPONENTS.variationAccount, source: 'variationAccountItem',
        id: item.variationAccountItemId, reference: item.variationReference || '',
        // PO-001 Slice 6: a governed allocation line (or governed single item) carries its own
        // canonical code; an ungoverned item is attributable only on a single-code package.
        ...(item.itemCostCodeId && item.itemCostCode ? { costCodeId: item.itemCostCodeId, costCode: item.itemCostCode }
          : sole ? { costCodeId: sole.costCodeId, costCode: sole.costCode }
          : unestablished(`Variation Account item ${item.variationReference || item.variationAccountItemId} has no governed cost code on this multi-code package. Record it on its cost code (Variation Account: add cost code) before locking.`)),
      });
      continue;
    }
    if (pdById.has(line.id)) {
      const item = pdById.get(line.id);
      facts.push({
        ...base, schedule: SCHEDULES.gross, component: COMPONENTS.paymentDiscovered, source: 'paymentDiscoveredItem',
        id: item.id, reference: item.description || '',
        ...(item.costCodeId && item.costCode ? { costCodeId: item.costCodeId, costCode: item.costCode }
          : sole ? { costCodeId: sole.costCodeId, costCode: sole.costCode }
          : unestablished(`Payment-discovered item "${item.description || item.id}" has no governed cost code on this multi-code package. Withdraw it and record it again with its cost code.`)),
      });
      continue;
    }
    const event = eventsById.get(line.commercialEventId) || null;
    const recovery = isRecoveryLine(line);
    const reference = event?.eventNumber || line.sourceEventNumber || line.commercialEventId || '';
    const governed = event ? governedEventCode(event, packageCodes) : null;
    facts.push({
      ...base,
      schedule: recovery ? SCHEDULES.recovery : SCHEDULES.gross,
      component: recovery ? COMPONENTS.recoveries : COMPONENTS.commercialEvents,
      source: 'commercialEvent', id: line.commercialEventId || base.id, reference,
      ...(governed || unestablished(event
        ? `Commercial Event ${reference} has no confirmed cost code selection on this multi-code package. Select the cost code this ${recovery ? 'recovery' : 'event'} belongs to.`
        : `Commercial Event ${reference} was not found.`)),
    });
  }
  return facts;
}

const emptyLine = ({ costCodeKey, costCodeId, costCode }) => ({ costCodeKey, costCodeId: costCodeId || null, costCode, previousPence: 0, currentPence: 0, components: {} });
const byCode = (a, b) => a.costCodeKey.localeCompare(b.costCodeKey, 'en', { numeric: true });

// Previous per-code positions from the prior certificates' frozen schedules. History is
// complete only when every prior Locked certificate carries a verified frozen schedule.
function previousPositions(priorCertificates = []) {
  const previous = { gross: new Map(), recovery: new Map(), labels: new Map() };
  const reasons = [];
  for (const prior of priorCertificates) {
    if (prior?.status && prior.status !== 'locked') continue;
    const verified = verifyFrozenCertificateSchedule(prior);
    if (!verified.ok) { reasons.push(`Certificate ${prior?.certificateNumber ?? '?'}: ${verified.reason}`); continue; }
    for (const kind of ['gross', 'recovery']) {
      for (const [key, pence] of verified[kind]) previous[kind].set(key, (previous[kind].get(key) || 0) + pence);
    }
    for (const [key, label] of verified.labels) if (!previous.labels.has(key)) previous.labels.set(key, label);
  }
  return { ...previous, complete: reasons.length === 0, reason: reasons.length ? reasons.join('; ') : null };
}

function finalise(kind, facts, index, authoritativePence, previous) {
  const byKey = new Map();
  const issues = [];
  const resolvedFacts = [];
  for (const fact of facts) {
    const issue = (state, reason) => issues.push({ source: fact.source, id: fact.id, reference: fact.reference, component: fact.component, state, reason, amount: fact.pence / 100 });
    if (fact.unestablished) { issue(UNESTABLISHED, fact.reason); continue; }
    const resolution = resolveFactIdentity(fact, index, { frozen: true });
    if (resolution.state !== ATTRIBUTION_STATES.resolved) { issue(resolution.state, resolution.reason); continue; }
    const line = byKey.get(resolution.costCodeKey) || emptyLine(resolution);
    line.currentPence += fact.pence;
    line.components[fact.component] = (line.components[fact.component] || 0) + fact.pence;
    byKey.set(resolution.costCodeKey, line);
    resolvedFacts.push({
      schedule: kind, component: fact.component, source: fact.source, id: fact.id, reference: fact.reference,
      costCodeKey: resolution.costCodeKey, costCodeId: resolution.costCodeId || null, costCode: resolution.costCode, pence: fact.pence,
    });
  }
  for (const [key, pence] of previous[kind]) {
    if (!byKey.has(key)) byKey.set(key, emptyLine({ costCodeKey: key, ...(previous.labels.get(key) || { costCode: key }) }));
    byKey.get(key).previousPence = pence;
  }
  const complete = previous.complete;
  const lines = [...byKey.values()].sort(byCode).map((line) => ({
    ...line,
    previousPence: complete ? line.previousPence : null,
    cumulativePence: complete ? line.previousPence + line.currentPence : null,
  }));
  const attributedPence = resolvedFacts.reduce((sum, fact) => sum + fact.pence, 0);
  const previousTotal = [...previous[kind].values()].reduce((sum, pence) => sum + pence, 0);
  return {
    schedule: {
      currentTotalPence: authoritativePence,
      previousTotalPence: complete ? previousTotal : null,
      cumulativeTotalPence: complete ? previousTotal + authoritativePence : null,
      attributedPence,
      differencePence: authoritativePence - attributedPence,
      issues,
      attributionComplete: issues.length === 0,
      reconciled: issues.length === 0 && attributedPence === authoritativePence,
      lines,
    },
    resolvedFacts,
  };
}

function combine(gross, recovery, complete) {
  const byKey = new Map();
  for (const line of [...gross.lines, ...recovery.lines]) {
    const entry = byKey.get(line.costCodeKey) || { costCodeKey: line.costCodeKey, costCodeId: line.costCodeId, costCode: line.costCode, previousPence: 0, currentPence: 0 };
    entry.previousPence += line.previousPence || 0;
    entry.currentPence += line.currentPence;
    byKey.set(line.costCodeKey, entry);
  }
  return {
    currentTotalPence: gross.currentTotalPence + recovery.currentTotalPence,
    previousTotalPence: complete ? gross.previousTotalPence + recovery.previousTotalPence : null,
    cumulativeTotalPence: complete ? gross.cumulativeTotalPence + recovery.cumulativeTotalPence : null,
    reconciled: gross.reconciled && recovery.reconciled,
    lines: [...byKey.values()].sort(byCode).map((line) => ({
      ...line,
      previousPence: complete ? line.previousPence : null,
      cumulativePence: complete ? line.previousPence + line.currentPence : null,
    })),
  };
}

/**
 * Builds the per-code gross and recovery schedules for one certificate against its
 * authoritative totals (from the existing certificate calculation; never recomputed here).
 */
function buildCertificateCostCodeSchedule({ clientId, packageId = null, costCodeMaster, certificateNumber = null, totals, facts = [], priorCertificates = [] } = {}) {
  const index = buildMasterIndex(costCodeMaster, clientId);
  const previous = previousPositions(priorCertificates);
  const gross = finalise('gross', facts.filter((fact) => fact.schedule === SCHEDULES.gross), index, toPence(totals?.grossWorksThisCertificate ?? 0), previous);
  const recovery = finalise('recovery', facts.filter((fact) => fact.schedule === SCHEDULES.recovery), index, toPence(totals?.recoveryDeductionSigned ?? 0), previous);
  return {
    version: CERTIFICATE_ATTRIBUTION_VERSION,
    certificateNumber,
    scope: { clientId: clientId || null, packageId: packageId || null },
    gross: gross.schedule,
    recovery: recovery.schedule,
    combined: combine(gross.schedule, recovery.schedule, previous.complete),
    history: { complete: previous.complete, reason: previous.reason },
    facts: [...gross.resolvedFacts, ...recovery.resolvedFacts],
  };
}

// Gate used at submission and lock of a contractual package: unreliable attribution of this
// certificate's own facts is refused with an actionable explanation, so unestablished or
// contradictory evidence is never frozen. Incomplete prior history does not block: it is
// frozen as incomplete and contained by its consumers.
function attributionBlockers(schedule) {
  const messages = [];
  for (const [kind, label] of [['gross', 'gross certification'], ['recovery', 'recovery deductions']]) {
    const part = schedule?.[kind];
    if (!part) { messages.push(`The ${label} cost-code schedule is unavailable.`); continue; }
    for (const issue of part.issues || []) messages.push(`${issue.reference ? `${issue.reference}: ` : ''}${issue.reason} (£${Number(issue.amount).toFixed(2)})`);
    if (!part.issues?.length && part.differencePence !== 0) messages.push(`The ${label} cost-code schedule does not reconcile to the certificate total (${part.differencePence} pence unattributed).`);
  }
  return messages;
}

// key -> Map(pair -> { costCodeId, costCode }) of the canonical identity and frozen reporting
// code carried by each fact, in fact order.
const identityPair = (costCodeId, costCode) => `${text(costCodeId)}|${text(costCode)}`;
function identitiesOf(facts) {
  const identities = new Map();
  for (const fact of facts) {
    const pairs = identities.get(fact.costCodeKey) || new Map();
    const pair = identityPair(fact.costCodeId, fact.costCode);
    if (!pairs.has(pair)) pairs.set(pair, { costCodeId: fact.costCodeId || null, costCode: fact.costCode });
    identities.set(fact.costCodeKey, pairs);
  }
  return identities;
}

const sumBy = (facts, kind) => {
  const map = new Map();
  for (const fact of facts) if (fact.schedule === kind) map.set(fact.costCodeKey, (map.get(fact.costCodeKey) || 0) + fact.pence);
  return map;
};

// Internal consistency of a frozen schedule: version, reconciliation to the certificate's
// frozen gross, recovery and ordered-work totals, per-code lines equal to their facts,
// combined equal to gross plus recovery, and no issues. Necessary but not sufficient: the
// facts must also be corroborated with independent frozen evidence (corroborateFacts).
function verifyScheduleInternals(certificate) {
  const schedule = certificate?.valuationSnapshot?.costCodeAttribution;
  if (!schedule) return { ok: false, reason: 'no frozen cost-code schedule' };
  if (schedule.version !== CERTIFICATE_ATTRIBUTION_VERSION) return { ok: false, reason: `unsupported cost-code schedule version ${schedule.version}` };
  const facts = Array.isArray(schedule.facts) ? schedule.facts : null;
  if (!facts || facts.some((fact) => !Number.isInteger(fact?.pence) || !text(fact?.costCodeKey) || !Object.values(SCHEDULES).includes(fact?.schedule))) {
    return { ok: false, reason: 'frozen cost-code facts are malformed' };
  }
  const grossTotal = reconstructGrossWorks(certificate);
  if (grossTotal == null) return { ok: false, reason: 'certificate gross is unresolved' };
  const authoritative = { gross: toPence(grossTotal), recovery: toPence(reconstructRecoverySigned(certificate) ?? 0) };
  const result = { ok: true, labels: new Map() };
  for (const kind of ['gross', 'recovery']) {
    const part = schedule[kind];
    if (!part || part.reconciled !== true || (part.issues || []).length) return { ok: false, reason: `the ${kind} cost-code schedule is not reconciled` };
    const byKey = sumBy(facts, kind);
    const total = [...byKey.values()].reduce((sum, pence) => sum + pence, 0);
    if (total !== authoritative[kind] || part.currentTotalPence !== authoritative[kind]) {
      return { ok: false, reason: `the ${kind} cost-code schedule does not reconcile to the certificate's frozen ${kind} total` };
    }
    const lineKeys = new Set();
    for (const line of part.lines || []) {
      if (lineKeys.has(line.costCodeKey)) return { ok: false, reason: `cost code ${line.costCodeKey} appears more than once in the ${kind} schedule` };
      lineKeys.add(line.costCodeKey);
      if ((byKey.get(line.costCodeKey) || 0) !== line.currentPence) return { ok: false, reason: `cost code ${line.costCodeKey} does not reconcile to its frozen facts` };
    }
    for (const key of byKey.keys()) if (!lineKeys.has(key)) return { ok: false, reason: `cost code ${key} is missing from the frozen schedule` };
    result[kind] = byKey;
  }
  // Reporting identities come from the frozen facts, never from the persisted rows (which are
  // checked against them in verifyReportingIdentities).
  result.identities = identitiesOf(facts);
  for (const [key, pairs] of result.identities) result.labels.set(key, [...pairs.values()][0]);
  const ordered = facts.filter((fact) => fact.component === COMPONENTS.orderedWork).reduce((sum, fact) => sum + fact.pence, 0);
  const matrixGross = certificate?.valuationSnapshot?.totals?.matrixGrossThisCertificate;
  if (matrixGross != null && ordered !== toPence(matrixGross)) return { ok: false, reason: 'ordered-work facts do not reconcile to the frozen matrix gross' };
  result.combined = new Map(result.gross);
  for (const [key, pence] of result.recovery) result.combined.set(key, (result.combined.get(key) || 0) + pence);
  for (const line of schedule.combined?.lines || []) {
    if ((result.combined.get(line.costCodeKey) || 0) !== line.currentPence) return { ok: false, reason: `combined position for ${line.costCode || line.costCodeKey} does not equal gross plus recovery` };
  }
  return result;
}

// v2 (PO-001 Slice 6) adds item-level evidence for Variation Account assessments and
// payment-discovered items; v1 evidence frozen by earlier certificates remains verifiable.
const SOURCE_EVIDENCE_VERSION = 'certificate_attribution_sources_v2';
const SOURCE_EVIDENCE_VERSIONS = new Set(['certificate_attribution_sources_v1', SOURCE_EVIDENCE_VERSION]);
const sameText = (a, b) => text(a) === text(b);
const reject = (reason) => ({ ok: false, reason });

/**
 * Source evidence frozen at lock beside the schedule (Codex P1-2), captured directly from the
 * governing source records rather than from the schedule's facts: the package's frozen order
 * codes, and for every Commercial Event / Issued VO line on the certificate the canonical code
 * its source carried (the CE's server-owned selection record or the Issued VO line authority)
 * with the source version. Ordered work needs none: its attribution is already frozen
 * independently on the valuation cells.
 */
function certificateSourceEvidence({ clientId, packageId, commercialLines = [], eventsById = new Map(), variationOrdersById = new Map(), packageCodes = new Map(), variationAssessments = [], paymentDiscoveredItems = [] } = {}) {
  const orderCodes = (packageCodes instanceof Map ? [...packageCodes.values()] : [])
    .map((code) => ({ costCodeId: code.costCodeId || null, costCodeKey: normaliseCostCodeKey(code.costCodeKey || code.costCodeSnapshot), costCode: code.costCodeSnapshot || code.costCodeKey }));
  const commercialSources = [];
  for (const line of commercialLines) {
    if (line.sourceType === 'variationOrder') {
      const vo = variationOrdersById.get(line.variationOrderId);
      const authority = vo?.lines?.find((item) => item.id === line.variationOrderLineId) || null;
      if (authority) commercialSources.push({ source: 'variationOrderLine', id: line.variationOrderLineId, basis: 'issuedVariationOrderLine', costCodeId: authority.costCodeId || null, costCodeKey: normaliseCostCodeKey(authority.costCode), costCode: authority.costCode || null, sourceVersion: vo.version ?? null });
      continue;
    }
    if (!line.commercialEventId) continue;
    const event = eventsById.get(line.commercialEventId);
    const selection = event?.costCodeSelection;
    if (event && selection && typeof selection === 'object' && selection.provenance === CE_CODE_PROVENANCE.explicit) {
      commercialSources.push({ source: 'commercialEvent', id: line.commercialEventId, basis: 'costCodeSelection', costCodeId: selection.costCodeId || null, costCodeKey: normaliseCostCodeKey(selection.costCodeKey), costCode: text(event.costCode) || null, sourceVersion: event.version ?? null });
    }
  }
  // Item-level evidence from the governing records themselves: the Variation Account item's own
  // immutable canonical code (migration 078) and the payment-discovered item's code fixed at
  // creation, with the signed amount included on this certificate.
  const itemSources = [];
  for (const item of variationAssessments) {
    const pence = toPence(item.currentAssessment ?? 0);
    if (!pence || !item.itemCostCodeId) continue;
    itemSources.push({ source: 'variationAccountItem', id: item.variationAccountItemId, assessmentId: item.id, basis: 'governedVariationAccountItem', costCodeId: item.itemCostCodeId, costCodeKey: normaliseCostCodeKey(item.itemCostCode), costCode: item.itemCostCode, variationGroupId: item.variationGroupId || null, pence });
  }
  for (const item of paymentDiscoveredItems) {
    const pence = toPence(item.signedAmount ?? 0);
    if (!pence || !item.costCodeId) continue;
    itemSources.push({ source: 'paymentDiscoveredItem', id: item.id, basis: 'governedPaymentDiscoveredItem', costCodeId: item.costCodeId, costCodeKey: normaliseCostCodeKey(item.costCode), costCode: item.costCode, pence });
  }
  return { version: SOURCE_EVIDENCE_VERSION, clientId: clientId || null, packageId: packageId || null, orderCodes, commercialSources, itemSources };
}

const factKey = (fact) => `${fact.schedule}|${fact.source}|${fact.id}`;
const ORDER_SOLE_COMPONENTS = new Set([COMPONENTS.variationAccount, COMPONENTS.paymentDiscovered]);

// Corroborates every frozen fact with the certificate's independently frozen evidence.
function corroborateFacts(certificate, schedule, facts, { clientId = null } = {}) {
  const snapshot = certificate?.valuationSnapshot || {};
  const evidence = snapshot.attributionSourceEvidence;
  if (!evidence || !SOURCE_EVIDENCE_VERSIONS.has(evidence.version)) return reject('no frozen attribution source evidence corroborates the schedule');
  // Tenant and contractual package scope.
  if (certificate?.packageId && !sameText(evidence.packageId, certificate.packageId)) return reject('frozen attribution evidence belongs to another package');
  if (clientId && !sameText(evidence.clientId, clientId)) return reject('frozen attribution evidence belongs to another tenant');
  if (!schedule.scope || !sameText(schedule.scope.packageId, evidence.packageId) || !sameText(schedule.scope.clientId, evidence.clientId)) return reject('cost-code schedule scope contradicts its frozen evidence');

  // Source uniqueness: one fact per financial source identity; reporting code consistent.
  const seen = new Set();
  for (const fact of facts) {
    if (!text(fact.id) || !text(fact.source)) return reject('a frozen cost-code fact has no stable source identity');
    if (seen.has(factKey(fact))) return reject(`financial source ${fact.source} ${fact.id} appears more than once`);
    seen.add(factKey(fact));
    if (normaliseCostCodeKey(fact.costCode) !== fact.costCodeKey) return reject(`frozen reporting code ${fact.costCode} contradicts cost code ${fact.costCodeKey}`);
  }

  // Ordered work: exactly the non-zero frozen valuation cells, each with its own frozen
  // amount, canonical identity and reporting code.
  const cells = new Map();
  for (const cell of Array.isArray(snapshot.cells) ? snapshot.cells : []) {
    if (!toPence(cell?.thisCertificateValue ?? 0)) continue;
    if (!text(cell.cellId) || cells.has(cell.cellId)) return reject('frozen valuation cells have missing or duplicate identities');
    cells.set(cell.cellId, cell);
  }
  const ordered = facts.filter((fact) => fact.component === COMPONENTS.orderedWork);
  if (ordered.length !== cells.size) return reject('ordered-work facts do not correspond one-to-one with the frozen valuation cells');
  for (const fact of ordered) {
    const cell = cells.get(fact.id);
    if (!cell || fact.source !== 'cell' || fact.schedule !== SCHEDULES.gross) return reject(`ordered-work fact ${fact.id} has no frozen valuation cell`);
    if (fact.pence !== toPence(cell.thisCertificateValue)) return reject(`ordered-work fact ${fact.id} contradicts its frozen cell amount`);
    if (!text(cell.costCodeId) || !sameText(fact.costCodeId, cell.costCodeId)) return reject(`ordered-work fact ${fact.id} contradicts its frozen canonical cost code`);
    const cellCode = cell.costCodeSnapshot || cell.costCodeKey;
    if (fact.costCodeKey !== normaliseCostCodeKey(cellCode) || !sameText(fact.costCode, cellCode)) return reject(`ordered-work fact ${fact.id} contradicts its frozen reporting code`);
  }

  // Commercial Events and Issued VO lines: the frozen certificate line (identity, signed
  // amount, gross or recovery) and the frozen source evidence (canonical code).
  const lines = new Map();
  for (const line of Array.isArray(certificate?.commercialLines) ? certificate.commercialLines : []) {
    if (!toPence(line?.amountThisCertificate ?? 0)) continue;
    const isVo = line.sourceType === 'variationOrder';
    if (!isVo && !line.commercialEventId) continue;
    if (!isValueLine(line) && !isRecoveryLine(line)) continue;
    const key = isVo ? `variationOrderLine|${line.variationOrderLineId}` : `commercialEvent|${line.commercialEventId}`;
    if (lines.has(key)) return reject(`certificate line source ${key} appears more than once`);
    lines.set(key, line);
  }
  const sources = new Map();
  for (const item of Array.isArray(evidence.commercialSources) ? evidence.commercialSources : []) {
    const key = `${item.source}|${item.id}`;
    if (sources.has(key)) return reject(`frozen source evidence ${key} appears more than once`);
    sources.set(key, item);
  }
  const sole = Array.isArray(evidence.orderCodes) && evidence.orderCodes.length === 1 ? evidence.orderCodes[0] : null;
  const commercial = facts.filter((fact) => fact.source === 'commercialEvent' || fact.source === 'variationOrderLine');
  if (commercial.length !== lines.size) return reject('commercial facts do not correspond one-to-one with the frozen certificate lines');
  for (const fact of commercial) {
    const key = `${fact.source}|${fact.id}`;
    const line = lines.get(key);
    if (!line) return reject(`${fact.source} ${fact.id} is not a frozen certificate line`);
    if (fact.pence !== toPence(line.amountThisCertificate)) return reject(`${fact.source} ${fact.id} contradicts its frozen certificate amount`);
    const expectedSchedule = isRecoveryLine(line) ? SCHEDULES.recovery : SCHEDULES.gross;
    if (fact.schedule !== expectedSchedule) return reject(`${fact.source} ${fact.id} is classified as ${fact.schedule}; its frozen line is ${expectedSchedule}`);
    const source = sources.get(key);
    if (source) {
      if (!sameText(fact.costCodeId, source.costCodeId) || fact.costCodeKey !== source.costCodeKey || !sameText(fact.costCode, source.costCode)) return reject(`${fact.source} ${fact.id} contradicts its frozen source cost code`);
      continue;
    }
    // Without source evidence only a single-code package's sole order code is governed.
    if (!sole || !sameText(fact.costCodeId, sole.costCodeId) || fact.costCodeKey !== sole.costCodeKey) return reject(`${fact.source} ${fact.id} has no frozen source evidence for its cost code`);
  }

  // Variation Account and payment-discovered items: each fact is corroborated by its own frozen
  // item-level source evidence (governed code and amount, PO-001 Slice 6); without item evidence
  // only a single-code package's sole order code is governed. Their amounts are the frozen
  // commercial gross not on lines.
  const soleItems = facts.filter((fact) => ORDER_SOLE_COMPONENTS.has(fact.component));
  const itemSources = new Map();
  for (const item of Array.isArray(evidence.itemSources) ? evidence.itemSources : []) {
    const key = `${item.source}|${item.id}`;
    if (itemSources.has(key)) return reject(`frozen item evidence ${key} appears more than once`);
    itemSources.set(key, item);
  }
  const factItemKeys = new Set(soleItems.map((fact) => `${fact.source}|${fact.id}`));
  for (const key of itemSources.keys()) if (!factItemKeys.has(key)) return reject(`frozen item evidence ${key} has no corresponding cost-code fact`);
  for (const fact of soleItems) {
    if (fact.schedule !== SCHEDULES.gross) return reject(`${fact.source} ${fact.id} must be gross`);
    const source = itemSources.get(`${fact.source}|${fact.id}`);
    if (source) {
      if (fact.pence !== source.pence) return reject(`${fact.source} ${fact.id} contradicts its frozen item amount`);
      if (!sameText(fact.costCodeId, source.costCodeId) || fact.costCodeKey !== source.costCodeKey || !sameText(fact.costCode, source.costCode)) return reject(`${fact.source} ${fact.id} contradicts its frozen governed cost code`);
      continue;
    }
    if (!sole) return reject('Variation Account or payment-discovered facts on a multi-code package have no governed source');
    if (!sameText(fact.costCodeId, sole.costCodeId) || fact.costCodeKey !== sole.costCodeKey) return reject('Variation Account or payment-discovered facts contradict the frozen order code');
  }
  const commercialGross = snapshot.totals?.commercialEventGrossThisCertificate;
  if (commercialGross != null) {
    const lineGross = commercial.filter((fact) => fact.schedule === SCHEDULES.gross).reduce((sum, fact) => sum + fact.pence, 0);
    const itemGross = soleItems.reduce((sum, fact) => sum + fact.pence, 0);
    if (lineGross + itemGross !== toPence(commercialGross)) return reject('commercial facts do not reconcile to the frozen commercial gross');
  }
  if (facts.length !== ordered.length + commercial.length + soleItems.length) return reject('a frozen cost-code fact has an unsupported source');
  // One canonical identity per reporting key.
  const idByKey = new Map();
  for (const fact of facts) {
    if (idByKey.has(fact.costCodeKey) && !sameText(idByKey.get(fact.costCodeKey), fact.costCodeId)) return reject(`cost code ${fact.costCodeKey} carries contradictory canonical identities`);
    idByKey.set(fact.costCodeKey, fact.costCodeId);
  }
  return { ok: true };
}

// Every reporting row (gross, recovery and combined) must carry the canonical identity and frozen
// reporting code of corroborated frozen facts for its key: this certificate's own facts, or the
// verified facts of earlier Locked certificates for rows carrying only historical movement. A row
// with no current movement whose history is not verified cannot be corroborated; it carries no
// presentable amount and is withheld (`unverifiedKeys`). Live cost-code labels are never consulted.
function verifyReportingIdentities(schedule, current, prior) {
  const verifiedKeys = new Set();
  const unverifiedKeys = new Set();
  for (const kind of ['gross', 'recovery', 'combined']) {
    for (const line of schedule[kind]?.lines || []) {
      const key = line.costCodeKey;
      const allowed = new Map([...(current.get(key) || new Map()), ...((prior && prior.get(key)) || new Map())]);
      if (!allowed.size) {
        if (prior || Number(line.currentPence) !== 0) return reject(`the ${kind} reporting row for cost code ${key} has no corroborated frozen source`);
        unverifiedKeys.add(key);
        continue;
      }
      if (!allowed.has(identityPair(line.costCodeId, line.costCode))) {
        return reject(`the ${kind} reporting row for cost code ${key} contradicts the canonical identity or frozen reporting code of its verified source facts`);
      }
      verifiedKeys.add(key);
    }
  }
  for (const key of verifiedKeys) unverifiedKeys.delete(key);
  return { ok: true, unverifiedKeys };
}

// Previous / current / cumulative arithmetic of one schedule part, and its previous position
// against verified earlier locked evidence when that evidence is supplied.
function verifyHistory(kind, part, complete, priorByKey) {
  let previousTotal = 0;
  for (const line of part.lines || []) {
    if (!complete) {
      if (line.previousPence != null || line.cumulativePence != null) return reject(`the ${kind} schedule presents history it does not have`);
      continue;
    }
    if (!Number.isInteger(line.previousPence) || line.cumulativePence !== line.previousPence + line.currentPence) return reject(`cost code ${line.costCode || line.costCodeKey} cumulative is not previous plus current`);
    previousTotal += line.previousPence;
    if (priorByKey && (priorByKey.get(line.costCodeKey) || 0) !== line.previousPence) return reject(`cost code ${line.costCode || line.costCodeKey} previous position contradicts the verified earlier certificates`);
  }
  if (!complete) {
    if (part.previousTotalPence != null || part.cumulativeTotalPence != null) return reject(`the ${kind} schedule presents history it does not have`);
    return { ok: true };
  }
  if (part.previousTotalPence !== previousTotal || part.cumulativeTotalPence !== previousTotal + part.currentTotalPence) return reject(`the ${kind} schedule totals do not reconcile previous plus current`);
  if (priorByKey) {
    for (const [key, pence] of priorByKey) if (pence !== 0 && !(part.lines || []).some((line) => line.costCodeKey === key)) return reject(`cost code ${key} certified previously is missing from the ${kind} schedule`);
  }
  return { ok: true };
}

/**
 * Verifies a Locked certificate's frozen schedule before any value is adopted or presented
 * (Codex P1-2): the schedule's internal reconciliation; every fact corroborated with
 * independently frozen evidence (valuation cells for ordered work, the certificate's frozen
 * commercial lines for CE / VO amounts and gross-or-recovery class, the frozen source evidence
 * for their canonical codes), unique source identities in tenant and package scope; and the
 * previous / current / cumulative arithmetic. With `priorCertificates`, the previous position
 * must equal the verified current positions of the earlier Locked certificates. Returns
 * per-code current pence maps, or the reason the schedule cannot be relied upon.
 */
function verifyFrozenCertificateSchedule(certificate, { priorCertificates = null, clientId = null } = {}) {
  const result = verifyScheduleInternals(certificate);
  if (!result.ok) return result;
  const schedule = certificate.valuationSnapshot.costCodeAttribution;
  const corroborated = corroborateFacts(certificate, schedule, schedule.facts, { clientId });
  if (!corroborated.ok) return corroborated;
  // Unavailable history must be stated as unavailable, never zero or an invented allocation.
  const complete = schedule.history?.complete === true;
  let priors = null;
  if (complete && Array.isArray(priorCertificates)) {
    priors = { gross: new Map(), recovery: new Map(), identities: new Map() };
    for (const prior of priorCertificates) {
      if (prior?.status && prior.status !== 'locked') continue;
      const verified = verifyFrozenCertificateSchedule(prior, { clientId });
      if (!verified.ok) return reject(`the schedule claims complete history but certificate ${prior?.certificateNumber ?? '?'} has no verified cost-code schedule`);
      for (const kind of ['gross', 'recovery']) for (const [key, pence] of verified[kind]) priors[kind].set(key, (priors[kind].get(key) || 0) + pence);
      for (const [key, pairs] of verified.identities) priors.identities.set(key, new Map([...(priors.identities.get(key) || new Map()), ...pairs]));
    }
  }
  for (const kind of ['gross', 'recovery']) {
    const checked = verifyHistory(kind, schedule[kind], complete, priors?.[kind] || null);
    if (!checked.ok) return checked;
  }
  const identities = verifyReportingIdentities(schedule, result.identities, priors?.identities || null);
  if (!identities.ok) return identities;
  result.unverifiedKeys = identities.unverifiedKeys;
  result.historyVerified = priors != null;
  return result;
}

const COMPONENT_LABELS = Object.freeze({
  orderedWork: 'Ordered works',
  variationAccount: 'Variation assessments',
  commercialEvents: 'Commercial events',
  variationOrders: 'Variation Orders',
  paymentDiscovered: 'Payment-discovered items',
  recoveries: 'Recoveries',
});
const pounds = (pence) => (pence == null ? null : pence / 100);
const presentLine = (history) => (line) => ({
  costCode: line.costCode || line.costCodeKey,
  costCodeKey: line.costCodeKey,
  previous: history ? pounds(line.previousPence) : null,
  current: pounds(line.currentPence),
  cumulative: history ? pounds(line.cumulativePence) : null,
  basis: Object.entries(line.components || {}).filter(([, pence]) => pence !== 0)
    .map(([component, pence]) => `${COMPONENT_LABELS[component] || component} ${pence < 0 ? '−' : ''}£${(Math.abs(pence) / 100).toFixed(2)}`).join('; '),
});

/**
 * Locked-document presentation of the frozen schedule (PDF appendix). Shown only when the
 * certificate spans more than one cost code, so a single-code subcontract gains no clutter.
 * Uses frozen evidence only, after verification; an unverifiable schedule is stated as
 * unavailable and no allocation is inferred.
 */
function presentCertificateCostCodeSchedule(certificate, { priorCertificates = null, clientId = null } = {}) {
  const schedule = certificate?.valuationSnapshot?.costCodeAttribution;
  if (!schedule) return null;
  const verified = verifyFrozenCertificateSchedule(certificate, { priorCertificates, clientId });
  if (!verified.ok) {
    return { available: false, show: true, message: `Cost-code breakdown unavailable: ${verified.reason}. No allocation has been inferred.` };
  }
  const presentable = (lines) => lines.filter((line) => !verified.unverifiedKeys.has(line.costCodeKey));
  const codes = new Set([...verified.gross.keys(), ...verified.recovery.keys(), ...schedule.gross.lines.map((line) => line.costCodeKey)]);
  if (codes.size < 2) return { available: true, show: false };
  const hasRecovery = presentable(schedule.recovery.lines).some((line) => line.currentPence !== 0 || (line.previousPence || 0) !== 0);
  // History is presented only when verified against the earlier Locked certificates.
  const history = verified.historyVerified === true;
  const historyMessage = schedule.history?.complete !== true
    ? 'Previous and cumulative positions by cost code are unavailable because earlier certificates carry no verified cost-code schedule; current amounts are complete.'
    : history ? null : 'Previous and cumulative positions by cost code could not be verified against the earlier certificates; current amounts are complete.';
  const totalsOf = (part) => ({ previous: history ? pounds(part.previousTotalPence) : null, current: pounds(part.currentTotalPence), cumulative: history ? pounds(part.cumulativeTotalPence) : null });
  return {
    available: true,
    show: true,
    historyComplete: history,
    historyMessage,
    gross: { rows: presentable(schedule.gross.lines).map(presentLine(history)), totals: totalsOf(schedule.gross) },
    recovery: hasRecovery ? { rows: presentable(schedule.recovery.lines).map(presentLine(history)), totals: totalsOf(schedule.recovery) } : null,
  };
}

module.exports = {
  CERTIFICATE_ATTRIBUTION_VERSION,
  presentCertificateCostCodeSchedule,
  CE_CODE_PROVENANCE,
  SOURCE_EVIDENCE_VERSION,
  certificateSourceEvidence,
  COMPONENTS,
  SCHEDULES,
  UNESTABLISHED,
  attributionBlockers,
  buildCertificateCostCodeSchedule,
  certificateAttributionFacts,
  governedEventCode,
  verifyFrozenCertificateSchedule,
};
