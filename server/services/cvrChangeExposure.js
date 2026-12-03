const { effectiveExpectedLiability, normalizeTreatment } = require('./commercialEventExpectedLiability');
const { normaliseCostCodeKey, roundMoney } = require('./cvrCloseFormulas');

const pence = value => Math.round((Number(value) || 0) * 100);
const money = value => Math.round(value) / 100;

function directionalEnvelope(values) {
  const material = values.map(pence).filter(Boolean);
  if (!material.length) return { ok: true, value: 0 };
  const signs = new Set(material.map(Math.sign));
  if (signs.size > 1) return { ok: false, value: null };
  return { ok: true, value: money(material[0] > 0 ? Math.max(...material) : Math.min(...material)) };
}

function exposureIdentity(item) {
  const ceId = item?.commercialEvent?.id || item?.va?.sourceCommercialEventId;
  if (ceId) return `ce:${ceId}`;
  const vaId = item?.va?.variationAccountItemId || item?.va?.id;
  return vaId ? `va:${vaId}` : null;
}

function incrementalBeyondAbsorbed(current, absorbed) {
  const currentPence = pence(current);
  const absorbedPence = pence(absorbed);
  if (!absorbedPence || Math.sign(currentPence) !== Math.sign(absorbedPence)) return money(currentPence);
  const difference = currentPence - absorbedPence;
  if (absorbedPence > 0) return money(Math.max(0, difference));
  return money(Math.min(0, difference));
}

// PO-001 Slice 6 correction (Codex P1): the canonical identity of a linked pair. An explicit
// server-owned CE selection and a governed VA id are compared by id; otherwise by normalised key
// (label variants of one code are one code).
function explicitCeCodeId(ce) {
  const selection = ce?.costCodeSelection ?? ce?.payload?.costCodeSelection;
  return selection?.provenance === 'explicit' && selection.costCodeId ? String(selection.costCodeId) : null;
}
function linkedAttributionConflict(ce, va) {
  const ceKey = normaliseCostCodeKey(ce?.costCode), vaKey = normaliseCostCodeKey(va?.costCode);
  if (!ceKey) return false;
  const ceId = explicitCeCodeId(ce), vaId = va?.costCodeId ? String(va.costCodeId) : null;
  return ceId && vaId ? ceId !== vaId : ceKey !== vaKey;
}

function buildChangeExposureByCostCode(events = [], variationItems = [], absorbedItems = []) {
  const submitted = new Map((events || []).filter(event => event.status === 'submitted')
    .map(event => [String(event.id), event]));
  const consumed = new Set();
  const totals = new Map();
  const evidence = new Map();
  const blockers = [];
  const add = (key, amount, item) => {
    totals.set(key, money(pence(totals.get(key)) + pence(amount)));
    evidence.set(key, [...(evidence.get(key) || []), item]);
  };

  for (const va of variationItems || []) {
    const key = normaliseCostCodeKey(va.costCode);
    if (!key || (va.vaExposureUplift??va.knownMinimumUplift) == null) continue;
    const ceId = va.sourceCommercialEventId ? String(va.sourceCommercialEventId) : null;
    const ce = ceId ? submitted.get(ceId) : null;
    if (!ce) {
      add(key, (va.vaExposureUplift??va.knownMinimumUplift), { linked: false, va, resultingExposure: roundMoney((va.vaExposureUplift??va.knownMinimumUplift)) ?? 0 });
      continue;
    }
    if (linkedAttributionConflict(ce, va)) {
      // Contradictory persisted linkage (recorded before this control, or written outside the
      // governed routes) is contained, never adopted: the event's exposure stays on its own code,
      // the contradictory variation contributes nothing, and CVR adoption is blocked until a QS
      // resolves the link. Exposure is never moved to make totals reconcile.
      blockers.push({ source: 'changeExposure', reason: 'linked_exposure_cost_code_conflict', commercialEventId: ceId, variationAccountItemId: va.variationAccountItemId || va.id || null, commercialEventCostCode: normaliseCostCodeKey(ce.costCode), variationCostCode: key });
      evidence.set(key, [...(evidence.get(key) || []), { linked: true, conflict: 'linked_exposure_cost_code_conflict', commercialEvent: ce, va, resultingExposure: 0 }]);
      if (!totals.has(key)) totals.set(key, 0);
      continue;
    }
    consumed.add(ceId);
    const treatment = normalizeTreatment(ce.expectedTreatment);
    const expected = effectiveExpectedLiability(ce);
    const held = treatment === 'hold' || treatment === 'exclude';
    const envelope = held ? { ok: true, value: 0 } : directionalEnvelope([expected, (va.vaExposureUplift??va.knownMinimumUplift)]);
    if (!envelope.ok) {
      blockers.push({ source: 'changeExposure', reason: 'linked_exposure_opposing_signs', commercialEventId: ceId, variationAccountItemId: va.variationAccountItemId || va.id || null });
      continue;
    }
    add(key, envelope.value, { linked: true, commercialEvent: ce, va, expectedLiability: expected, expectedTreatment: treatment, resultingExposure: envelope.value, suppressedByTreatment: held });
  }

  for (const [ceId, ce] of submitted) {
    if (consumed.has(ceId)) continue;
    const key = normaliseCostCodeKey(ce.costCode);
    if (!key) continue;
    const expected = effectiveExpectedLiability(ce);
    add(key, expected, { linked: false, commercialEvent: ce, expectedLiability: expected, expectedTreatment: normalizeTreatment(ce.expectedTreatment), resultingExposure: expected });
  }
  const absorbed = new Map((absorbedItems || []).map((item) => [item.identity, money(Number(item.amountPence || 0))]));
  if (absorbed.size) {
    totals.clear();
    for (const [key, items] of evidence) {
      const adjusted = items.map((item) => {
        const identity = exposureIdentity(item);
        const absorbedAmount = identity ? absorbed.get(identity) : null;
        return absorbedAmount == null ? item : {
          ...item,
          absorbedAtSiteStart: absorbedAmount,
          incrementalExposure: incrementalBeyondAbsorbed(item.resultingExposure, absorbedAmount),
        };
      });
      evidence.set(key, adjusted);
      totals.set(key, money(adjusted.reduce((sum, item) => sum + pence(item.incrementalExposure ?? item.resultingExposure), 0)));
    }
  }
  return { totals, evidence, blockers };
}

module.exports = { directionalEnvelope, exposureIdentity, incrementalBeyondAbsorbed, buildChangeExposureByCostCode, linkedAttributionConflict };
