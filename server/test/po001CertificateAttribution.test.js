// PO-001 Slice 5: multi-cost-code certificate attribution (dormant).
//
// One contractual subcontract package keeps one cumulative certificate whose gross
// certification and signed recoveries are attributed to canonical cost codes as separate,
// independently reconciled schedules, frozen at lock and adopted by the CVR. Every expected
// figure is a hand-calculated literal from test/fixtures/test002ExpectedResults.js; nothing
// is derived from production code. Database-backed tests drive the real API with
// production-shaped fixtures: bare Cost Code Master codes, PO lines in the picker label form
// ("5510 — Roads") and terms bound through the real binding.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  SCENARIOS, ORDER_BY_CODE, FENCING, TEST002_CLIENT_ID, TEST002_COST_CODE_MASTER, costCodeUuid,
  CERTIFICATE_SCHEDULE_EXAMPLE: SIX, CORRECTIONS_BY_CODE, JOINED_ORDER,
} = require('./fixtures/test002ExpectedResults');
const schedules = require('../services/certificateCostCodeSchedule');

const expectedFor = (id) => SCENARIOS.find((item) => item.id === id).expected;
const pence = (pounds) => Math.round(pounds * 100);
const LABELS = { 5510: 'Roads', 5520: 'Sewers', 5110: 'Foundations', 5120: 'Oversites', 5530: 'Plot drainage', 5571: 'External works', 5580: 'Topsoil', 5545: 'Plot fencing' };
const label = (code) => `${code} — ${LABELS[code]}`;
// Per-code pounds from a schedule part's lines (field = currentPence / previousPence / cumulativePence).
const linesBy = (part, field = 'currentPence') => Object.fromEntries(part.lines.filter((line) => line[field] !== 0).map((line) => [line.costCodeKey, line[field] / 100]));
const mapToPounds = (map) => Object.fromEntries([...map].filter(([, value]) => value !== 0).map(([key, value]) => [key, value / 100]));

// ------------------------------------------------------------------ pure engine

const PACKAGE_ID = '00000000-0000-4000-8000-0000000000p5';
const cellFact = (code, value, id = `cell-${code}-${value}`) => ({ cellId: id, plotKey: id, stageKey: 'whole', thisCertificateValue: value, costCodeId: costCodeUuid(code), costCodeKey: code, costCodeSnapshot: label(code) });
const codes = (...list) => new Map(list.map((code) => [code, { costCodeId: costCodeUuid(code), costCodeKey: code, costCodeSnapshot: label(code) }]));
// A Commercial Event as the API returns it: the server-owned selection record is top level.
const selectedEvent = (id, code, overrides = {}) => ({
  id, eventNumber: id.toUpperCase(), version: 3, costCode: label(code),
  costCodeSelection: { provenance: schedules.CE_CODE_PROVENANCE.explicit, costCodeId: costCodeUuid(code), costCodeKey: code, selectedBy: 'qs', selectedAt: '2026-12-02T10:00:00.000Z' },
  ...overrides,
});
const recoveryLine = (event, amount) => ({ id: `line-${event.id}`, commercialEventId: event.id, lineType: 'recoveryDeduction', amountThisCertificate: amount });
const voLine = (id, amount) => ({ id: `line-${id}`, sourceType: 'variationOrder', variationOrderId: 'vo-1', variationOrderLineId: id, sourceReference: 'VO-001', lineType: 'valueInclusion', amountThisCertificate: amount });

/**
 * Builds a certificate's schedule and the complete Locked certificate document consumers
 * verify, frozen exactly as lock freezes it: the valuation cells, the certificate's own
 * commercial lines, the frozen totals, the schedule and the independent source evidence.
 */
function certify({ cells = [], commercialLines = [], events = [], variationOrders = [], packageCodes, recovery = 0, prior = [], master = TEST002_COST_CODE_MASTER, certificateNumber = 1 }) {
  const eventsById = new Map(events.map((event) => [event.id, event]));
  const variationOrdersById = new Map(variationOrders.map((vo) => [vo.id, vo]));
  const matrixGross = cells.reduce((sum, cell) => sum + pence(cell.thisCertificateValue), 0) / 100;
  const commercialGross = commercialLines.filter((line) => line.lineType !== 'recoveryDeduction').reduce((sum, line) => sum + pence(line.amountThisCertificate), 0) / 100;
  const gross = Math.round((matrixGross + commercialGross) * 100) / 100;
  const totals = { matrixGrossThisCertificate: matrixGross, commercialEventGrossThisCertificate: commercialGross, grossWorksThisCertificate: gross, recoveryDeductionSigned: recovery };
  const facts = schedules.certificateAttributionFacts({ cells, commercialLines, eventsById, variationOrdersById, packageCodes });
  const attribution = schedules.buildCertificateCostCodeSchedule({
    clientId: TEST002_CLIENT_ID, packageId: PACKAGE_ID, costCodeMaster: master, certificateNumber, totals, facts, priorCertificates: prior,
  });
  const sourceEvidence = schedules.certificateSourceEvidence({ clientId: TEST002_CLIENT_ID, packageId: PACKAGE_ID, commercialLines, eventsById, variationOrdersById, packageCodes });
  const document = {
    id: `cert-${certificateNumber}`, packageId: PACKAGE_ID, certificateNumber, status: 'locked', grossValue: gross, recoverySigned: recovery, commercialLines,
    valuationSnapshot: { cells, totals, costCodeAttribution: attribution, attributionSourceEvidence: sourceEvidence },
  };
  return { schedule: attribution, document };
}
const verify = (document, options) => schedules.verifyFrozenCertificateSchedule(document, { clientId: TEST002_CLIENT_ID, ...options });

// A sophisticated alteration: change the schedule's facts, then recompute every line, total
// and combined position from them so the schedule is internally consistent and balanced.
function alter(document, mutateFacts) {
  const next = JSON.parse(JSON.stringify(document));
  const attribution = next.valuationSnapshot.costCodeAttribution;
  mutateFacts(attribution.facts, attribution);
  for (const kind of ['gross', 'recovery']) {
    const part = attribution[kind];
    const byKey = new Map();
    for (const fact of attribution.facts.filter((item) => item.schedule === kind)) {
      const line = byKey.get(fact.costCodeKey) || { costCodeKey: fact.costCodeKey, costCodeId: fact.costCodeId, costCode: fact.costCode, currentPence: 0, components: {} };
      line.currentPence += fact.pence;
      line.components[fact.component] = (line.components[fact.component] || 0) + fact.pence;
      byKey.set(fact.costCodeKey, line);
    }
    const previous = new Map(part.lines.map((line) => [line.costCodeKey, line.previousPence]));
    part.lines = [...byKey.values()].map((line) => {
      const prev = attribution.history.complete ? (previous.get(line.costCodeKey) ?? 0) : null;
      return { ...line, previousPence: prev, cumulativePence: prev == null ? null : prev + line.currentPence };
    });
    part.attributedPence = part.lines.reduce((sum, line) => sum + line.currentPence, 0);
  }
  const combined = new Map();
  for (const line of [...attribution.gross.lines, ...attribution.recovery.lines]) {
    const entry = combined.get(line.costCodeKey) || { costCodeKey: line.costCodeKey, costCodeId: line.costCodeId, costCode: line.costCode, previousPence: 0, currentPence: 0 };
    entry.currentPence += line.currentPence;
    entry.previousPence += line.previousPence || 0;
    combined.set(line.costCodeKey, entry);
  }
  attribution.combined.lines = [...combined.values()].map((line) => ({ ...line, cumulativePence: line.previousPence + line.currentPence }));
  return next;
}
const reassign = (fact, code) => Object.assign(fact, { costCodeKey: code, costCodeId: costCodeUuid(code), costCode: label(code) });

test('S17 gross and recovery attribute as separate schedules, each reconciled and corroborated; combined only for the CVR', () => {
  const expected = expectedFor('S17');
  const event = selectedEvent('ce-r1', '5520');
  const { schedule, document } = certify({
    cells: [cellFact('5510', expected.grossByCode[5510]), cellFact('5520', expected.grossByCode[5520])],
    commercialLines: [recoveryLine(event, expected.recovery)], events: [event], packageCodes: codes('5510', '5520'), recovery: expected.recovery,
  });
  assert.deepEqual(schedules.attributionBlockers(schedule), []);
  assert.deepEqual(linesBy(schedule.gross), expected.grossByCode);
  assert.deepEqual(linesBy(schedule.recovery), expected.recoveryByCode);
  assert.deepEqual(linesBy(schedule.combined), expected.combinedByCode);
  assert.equal(schedule.combined.currentTotalPence / 100, expected.combinedTotal);
  assert.equal(schedule.gross.currentTotalPence / 100, expected.gross, 'the recovery never inflates gross');
  const verified = verify(document);
  assert.equal(verified.ok, true, verified.reason);
  assert.deepEqual(mapToPounds(verified.combined), expected.combinedByCode);
  assert.deepEqual(document.valuationSnapshot.attributionSourceEvidence.commercialSources.map((item) => [item.source, item.id, item.costCodeId, item.costCodeKey]),
    [['commercialEvent', 'ce-r1', costCodeUuid('5520'), '5520']]);
});

test('S21 rounded cells reconcile to 50,000.01 with no penny adjustment', () => {
  const expected = expectedFor('S21');
  const { schedule, document } = certify({ cells: expected.cellValues.map((value, index) => cellFact('5510', value, `cell-${index}`)), packageCodes: codes('5510', '5520') });
  assert.deepEqual(linesBy(schedule.gross), expected.byCode);
  assert.deepEqual([schedule.gross.currentTotalPence, schedule.gross.attributedPence, schedule.gross.differencePence], [pence(expected.gross), pence(expected.gross), 0]);
  assert.equal(schedule.facts.length, 3, 'three source facts; no synthetic adjustment fact');
  assert.equal(verify(document).ok, true);
});

test('Six-code example: previous, current and cumulative by code reconcile and verify against the earlier certificate', () => {
  const allCodes = codes(...Object.keys(SIX.codes));
  const c1 = certify({ cells: Object.entries(SIX.previous).map(([code, value]) => cellFact(code, value, `c1-${code}`)), packageCodes: allCodes });
  const c2 = certify({ cells: Object.entries(SIX.current).map(([code, value]) => cellFact(code, value, `c2-${code}`)), packageCodes: allCodes, prior: [c1.document], certificateNumber: 2 });
  assert.equal(c2.schedule.history.complete, true);
  assert.deepEqual(linesBy(c2.schedule.gross, 'previousPence'), SIX.previous);
  assert.deepEqual(linesBy(c2.schedule.gross, 'currentPence'), SIX.current);
  assert.deepEqual(linesBy(c2.schedule.gross, 'cumulativePence'), SIX.cumulative);
  const verified = verify(c2.document, { priorCertificates: [c1.document] });
  assert.deepEqual([verified.ok, verified.historyVerified], [true, true], verified.reason);
  const presented = schedules.presentCertificateCostCodeSchedule(c2.document, { priorCertificates: [c1.document], clientId: TEST002_CLIENT_ID });
  assert.deepEqual(presented.gross.totals, { previous: SIX.previousTotal, current: SIX.currentTotal, cumulative: SIX.cumulativeTotal });
  assert.deepEqual(Object.fromEntries(presented.gross.rows.map((row) => [row.costCodeKey, [row.previous, row.current, row.cumulative]])),
    Object.fromEntries(Object.keys(SIX.codes).map((code) => [code, [SIX.previous[code], SIX.current[code], SIX.cumulative[code]]])));
  // Without the earlier certificates the history cannot be verified, so it is not presented.
  const unverifiedHistory = schedules.presentCertificateCostCodeSchedule(c2.document);
  assert.deepEqual([unverifiedHistory.historyComplete, unverifiedHistory.gross.totals.previous, unverifiedHistory.gross.totals.current], [false, null, SIX.currentTotal]);
  assert.match(unverifiedHistory.historyMessage, /could not be verified/);
});

test('Multiple methods and sources in one code: ordered work and an Issued VO line combine on 5510, with basis', () => {
  // 5510: measured £90,000 + percentage £20,000 + Issued VO line £5,000 = £115,000; 5520 £70,000.
  const vo = { id: 'vo-1', version: 2, lines: [{ id: 'vo-line-1', costCodeId: costCodeUuid('5510'), costCode: label('5510') }] };
  const cells = [cellFact('5510', 90000, 'roads-base'), cellFact('5510', 20000, 'roads-wearing'), cellFact('5520', 70000)];
  const withoutAuthority = certify({ cells, commercialLines: [voLine('vo-line-1', 5000)], packageCodes: codes('5510', '5520') });
  assert.equal(withoutAuthority.schedule.gross.reconciled, false, 'without Issued VO authority the VO line is not attributed');
  const { schedule, document } = certify({ cells, commercialLines: [voLine('vo-line-1', 5000)], variationOrders: [vo], packageCodes: codes('5510', '5520') });
  assert.deepEqual(linesBy(schedule.gross), { 5510: 115000, 5520: 70000 });
  assert.deepEqual(schedule.gross.lines.find((line) => line.costCodeKey === '5510').components, { orderedWork: pence(110000), variationOrders: pence(5000) });
  assert.equal(verify(document).ok, true);
  assert.match(schedules.presentCertificateCostCodeSchedule(document).gross.rows.find((row) => row.costCodeKey === '5510').basis, /Ordered works £110000.00; Variation Orders £5000.00/);
});

test('Signed corrections and zero-net certificates with offsetting movements verify; unattributed offsets are refused', () => {
  const corrections = certify({ cells: [cellFact('5510', -2500, 'roads-base'), cellFact('5110', -5000, 'plot-10'), cellFact('5520', 70000, 'sewers-foul')], packageCodes: codes('5510', '5520', '5110') });
  assert.deepEqual(linesBy(corrections.schedule.gross), CORRECTIONS_BY_CODE.c2.byCode);
  assert.equal(verify(corrections.document).ok, true);
  const zeroNet = certify({ cells: [cellFact('5510', 5000), cellFact('5520', -5000)], packageCodes: codes('5510', '5520') });
  assert.deepEqual(linesBy(zeroNet.schedule.gross), { 5510: 5000, 5520: -5000 });
  assert.equal(verify(zeroNet.document).ok, true);
  const offset = certify({ cells: [cellFact('5510', 5000), { ...cellFact('5520', -5000), costCodeId: null, costCodeSnapshot: null, costCodeKey: null }], packageCodes: codes('5510', '5520') });
  assert.equal(offset.schedule.gross.reconciled, false);
  assert.equal(schedules.attributionBlockers(offset.schedule).length, 1);
});

test('Recovery attribution: only the server-owned explicit selection is governed on a multi-code package', () => {
  const packageCodes = codes('5510', '5520');
  const legacy = { id: 'ce-l', eventNumber: 'CE-L', costCode: label('5510') };
  const defaulted = selectedEvent('ce-d', '5510', { costCodeSelection: { provenance: schedules.CE_CODE_PROVENANCE.packageDefault, costCodeId: null, costCodeKey: null } });
  const nestedForgery = { ...legacy, id: 'ce-n', payload: { costCodeProvenance: 'explicit', costCodeSelection: { provenance: 'explicit', costCodeId: costCodeUuid('5510'), costCodeKey: '5510' } } };
  const topLevelProvenanceOnly = { ...legacy, id: 'ce-t', costCodeProvenance: 'explicit' };
  const mismatched = selectedEvent('ce-m', '5520', { costCode: label('5510') });
  for (const event of [legacy, defaulted, nestedForgery, topLevelProvenanceOnly, mismatched]) {
    assert.equal(schedules.governedEventCode(event, packageCodes), null, event.id);
    const { schedule } = certify({ cells: [cellFact('5510', 1000)], commercialLines: [recoveryLine(event, -300)], events: [event], packageCodes, recovery: -300 });
    assert.equal(schedule.recovery.reconciled, false, event.id);
    assert.equal(schedule.recovery.lines.length, 0, 'nothing is allocated to the display code');
    assert.match(schedules.attributionBlockers(schedule)[0], /no confirmed cost code selection/);
  }
  assert.deepEqual(schedules.governedEventCode(selectedEvent('ce-ok', '5520'), packageCodes), { costCodeId: costCodeUuid('5520'), costCode: label('5520') });
  // Single-code compatibility: the package's only code is the governed default.
  assert.deepEqual(schedules.governedEventCode(legacy, codes('5510')), { costCodeId: costCodeUuid('5510'), costCode: label('5510') });
});

test('Missing, unknown, cross-tenant attribution is contained; inactive historical codes verify from frozen evidence alone', () => {
  const packageCodes = codes('5510', '5520');
  const foreign = [...TEST002_COST_CODE_MASTER, { id: 'foreign-5510', client_id: 'other-tenant', code: '5510', is_active: true }];
  const { schedule } = certify({
    master: foreign, packageCodes,
    cells: [
      { ...cellFact('5510', 1000), costCodeId: null, costCodeSnapshot: null, costCodeKey: null },
      { ...cellFact('5510', 1000, 'unknown'), costCodeId: '00000000-0000-4000-8000-000000009999' },
      { ...cellFact('5510', 1000, 'foreign'), costCodeId: 'foreign-5510' },
      cellFact('5520', 1000),
    ],
  });
  assert.deepEqual(schedule.gross.issues.map((issue) => issue.state).sort(), ['cross_tenant', 'missing', 'unknown_identity']);
  assert.deepEqual(linesBy(schedule.gross), { 5520: 1000 }, 'only the attributable £1,000 is allocated');
  assert.equal(schedules.attributionBlockers(schedule).length, 3);
  // Frozen with 5520 inactive; verification uses no live Cost Code Master at all.
  const inactive = TEST002_COST_CODE_MASTER.map((row) => (row.code === '5520' ? { ...row, is_active: false } : row));
  const frozen = certify({ master: inactive, cells: [cellFact('5510', 100), cellFact('5520', 200)], packageCodes });
  assert.equal(verify(frozen.document).ok, true);
});

// ------------------------------------------------------------------ Codex P1-2 challenges

test('P1-2 A: a swapped but balanced allocation (5510 £40,000 / 5520 £60,000) contradicts the frozen cells and is refused', () => {
  const { document } = certify({ cells: [cellFact('5510', 60000, 'roads'), cellFact('5520', 40000, 'sewers')], packageCodes: codes('5510', '5520') });
  assert.equal(verify(document).ok, true);
  // Schedule and its embedded facts altered together; the total stays £100,000.
  const swapped = alter(document, (facts) => {
    facts.find((fact) => fact.id === 'roads').pence = pence(40000);
    facts.find((fact) => fact.id === 'sewers').pence = pence(60000);
  });
  assert.deepEqual(linesBy(swapped.valuationSnapshot.costCodeAttribution.gross), { 5510: 40000, 5520: 60000 });
  const verified = verify(swapped);
  assert.equal(verified.ok, false);
  assert.match(verified.reason, /contradicts its frozen cell amount/);
  // Same challenge by reassigning codes rather than amounts.
  const reassigned = alter(document, (facts) => { reassign(facts.find((fact) => fact.id === 'roads'), '5520'); reassign(facts.find((fact) => fact.id === 'sewers'), '5510'); });
  assert.match(verify(reassigned).reason, /contradicts its frozen canonical cost code/);
  // Offsetting incorrect allocation: move £10,000 of 5510 onto a duplicate 5520 fact.
  const offsetting = alter(document, (facts) => {
    facts.find((fact) => fact.id === 'roads').pence -= pence(10000);
    facts.push({ ...facts.find((fact) => fact.id === 'sewers'), id: 'invented', pence: pence(10000) });
  });
  assert.equal(verify(offsetting).ok, false);
});

test('P1-2: incorrect canonical identity, incorrect reporting code and duplicate source identities are refused', () => {
  const { document } = certify({ cells: [cellFact('5510', 60000, 'roads'), cellFact('5520', 40000, 'sewers')], packageCodes: codes('5510', '5520') });
  const wrongId = alter(document, (facts) => { facts.find((fact) => fact.id === 'roads').costCodeId = costCodeUuid('5520'); });
  assert.match(verify(wrongId).reason, /canonical cost code/);
  const wrongReporting = alter(document, (facts) => { facts.find((fact) => fact.id === 'roads').costCode = '5510 — Wrong label'; });
  assert.match(verify(wrongReporting).reason, /reporting code/);
  const wrongReportingKey = alter(document, (facts) => { facts.find((fact) => fact.id === 'roads').costCode = label('5520'); });
  assert.match(verify(wrongReportingKey).reason, /reporting code/);
  // Duplicate source: the same cell contributes twice; amounts rebalanced so totals still match.
  const duplicate = alter(document, (facts) => {
    const roads = facts.find((fact) => fact.id === 'roads');
    roads.pence = pence(30000);
    facts.push({ ...roads });
  });
  assert.equal(duplicate.valuationSnapshot.costCodeAttribution.gross.lines.reduce((sum, line) => sum + line.currentPence, 0), pence(100000));
  assert.match(verify(duplicate).reason, /appears more than once/);
});

test('P1-2: gross and recovery schedules that balance but misattribute or misclassify their sources are refused', () => {
  const expected = expectedFor('S17');
  const event = selectedEvent('ce-r1', '5520');
  const { document } = certify({
    cells: [cellFact('5510', 60000, 'roads'), cellFact('5520', 40000, 'sewers')], commercialLines: [recoveryLine(event, expected.recovery)],
    events: [event], packageCodes: codes('5510', '5520'), recovery: expected.recovery,
  });
  assert.equal(verify(document).ok, true);
  const recoveryMoved = alter(document, (facts) => reassign(facts.find((fact) => fact.id === 'ce-r1'), '5510'));
  assert.match(verify(recoveryMoved).reason, /contradicts its frozen source cost code/);
  // Recovery moved to 5510 and £3,000 of gross moved from 5510 to 5520: every code's combined
  // position and both totals still balance.
  const balanced = alter(document, (facts) => {
    reassign(facts.find((fact) => fact.id === 'ce-r1'), '5510');
    facts.find((fact) => fact.id === 'roads').pence += pence(3000);
    facts.find((fact) => fact.id === 'sewers').pence -= pence(3000);
  });
  assert.equal(verify(balanced).ok, false);
  // Classification: the frozen recovery line presented as gross (and a gross line as recovery).
  const misclassified = alter(document, (facts) => { facts.find((fact) => fact.id === 'ce-r1').schedule = 'gross'; });
  assert.equal(verify(misclassified).ok, false);
  // Evidence from another package or tenant is out of scope.
  const otherPackage = JSON.parse(JSON.stringify(document)); otherPackage.packageId = 'another-package';
  assert.match(verify(otherPackage).reason, /another package/);
  assert.match(schedules.verifyFrozenCertificateSchedule(document, { clientId: 'another-tenant' }).reason, /another tenant/);
  // A schedule with no independent source evidence is not corroborated.
  const noEvidence = JSON.parse(JSON.stringify(document)); delete noEvidence.valuationSnapshot.attributionSourceEvidence;
  assert.match(verify(noEvidence).reason, /no frozen attribution source evidence/);
});

test('P1-2: incorrect previous and cumulative figures, and invented history, are refused', () => {
  const packageCodes = codes('5510', '5520');
  const c1 = certify({ cells: [cellFact('5510', 60000, 'c1-roads'), cellFact('5520', 40000, 'c1-sewers')], packageCodes });
  const c2 = certify({ cells: [cellFact('5510', 10000, 'c2-roads'), cellFact('5520', 5000, 'c2-sewers')], packageCodes, prior: [c1.document], certificateNumber: 2 });
  assert.equal(verify(c2.document, { priorCertificates: [c1.document] }).ok, true);
  const line = (doc, code) => doc.valuationSnapshot.costCodeAttribution.gross.lines.find((item) => item.costCodeKey === code);
  // Previous swapped between codes; cumulative recomputed; totals unchanged.
  const swappedPrevious = JSON.parse(JSON.stringify(c2.document));
  Object.assign(line(swappedPrevious, '5510'), { previousPence: pence(40000), cumulativePence: pence(50000) });
  Object.assign(line(swappedPrevious, '5520'), { previousPence: pence(60000), cumulativePence: pence(65000) });
  assert.match(verify(swappedPrevious, { priorCertificates: [c1.document] }).reason, /previous position contradicts the verified earlier certificates/);
  // Cumulative that is not previous plus current.
  const wrongCumulative = JSON.parse(JSON.stringify(c2.document));
  line(wrongCumulative, '5510').cumulativePence += 100;
  assert.match(verify(wrongCumulative).reason, /cumulative is not previous plus current/);
  // History unavailable must stay unavailable, not zero.
  const noHistory = certify({ cells: [cellFact('5510', 100, 'n')], packageCodes, prior: [{ status: 'locked', certificateNumber: 1, valuationSnapshot: {} }], certificateNumber: 2 });
  assert.equal(noHistory.schedule.history.complete, false);
  assert.equal(verify(noHistory.document).ok, true);
  const invented = JSON.parse(JSON.stringify(noHistory.document));
  invented.valuationSnapshot.costCodeAttribution.gross.lines[0].previousPence = 0;
  invented.valuationSnapshot.costCodeAttribution.gross.lines[0].cumulativePence = pence(100);
  assert.match(verify(invented).reason, /presents history it does not have/);
  // Claiming complete history over an earlier certificate without a verified schedule.
  const claimed = JSON.parse(JSON.stringify(c2.document));
  assert.match(verify(claimed, { priorCertificates: [{ status: 'locked', certificateNumber: 1, valuationSnapshot: {} }] }).reason, /claims complete history/);
});

test('P1-2 reporting identity: rows must carry the canonical identity and frozen code of their verified facts', () => {
  const packageCodes = codes('5510', '5520');
  const event = selectedEvent('ce-r1', '5520');
  const c1 = certify({
    cells: [cellFact('5510', 60000, 'c1-roads'), cellFact('5520', 40000, 'c1-sewers')], commercialLines: [recoveryLine(event, -3000)],
    events: [event], packageCodes, recovery: -3000,
  });
  assert.equal(verify(c1.document).ok, true);
  const rowOf = (doc, kind, code) => doc.valuationSnapshot.costCodeAttribution[kind].lines.find((line) => line.costCodeKey === code);
  const tampered = (doc, kind, code, change) => { const next = JSON.parse(JSON.stringify(doc)); Object.assign(rowOf(next, kind, code), change); return next; };
  const contradicts = /reporting row for cost code \d+ contradicts the canonical identity or frozen reporting code/;
  // Codex's challenge: cells and facts stay 5510 £60,000 / 5520 £40,000; only the 5510 row's
  // display code and canonical ID are changed to 5520. Amounts and keys still reconcile.
  const codex = tampered(c1.document, 'gross', '5510', { costCode: label('5520'), costCodeId: costCodeUuid('5520') });
  assert.deepEqual(linesBy(codex.valuationSnapshot.costCodeAttribution.gross), { 5510: 60000, 5520: 40000 });
  assert.match(verify(codex).reason, contradicts);
  const presented = schedules.presentCertificateCostCodeSchedule(codex, { clientId: TEST002_CLIENT_ID });
  assert.deepEqual([presented.available, presented.gross], [false, undefined]);
  // Correct amount and key; wrong canonical ID only, wrong reporting code only (another code's
  // label, or a same-key label never frozen), or both; in gross, recovery and combined rows.
  for (const kind of ['gross', 'recovery', 'combined']) {
    const code = kind === 'recovery' ? '5520' : '5510';
    const other = code === '5510' ? '5520' : '5510';
    for (const change of [{ costCodeId: costCodeUuid(other) }, { costCode: label(other) }, { costCode: code + ' — Live renamed label' }, { costCodeId: costCodeUuid(other), costCode: label(other) }, { costCodeId: null }]) {
      const result = verify(tampered(c1.document, kind, code, change));
      assert.equal(result.ok, false, kind + ' ' + JSON.stringify(change));
      assert.match(result.reason, contradicts);
    }
  }

  // Certificate 2 moves only 5510, from a cell frozen after a label revision: 5520 is a row with
  // historical movement and no current movement; its identity comes from certificate 1's facts.
  const revised = { ...cellFact('5510', 20000, 'c2-roads'), costCodeSnapshot: '5510 — Roads (rev B)' };
  const c2 = certify({ cells: [revised], packageCodes, prior: [c1.document], certificateNumber: 2 });
  const priors = { priorCertificates: [c1.document] };
  assert.deepEqual(rowOf(c2.document, 'gross', '5520'), { costCodeKey: '5520', costCodeId: costCodeUuid('5520'), costCode: label('5520'), previousPence: pence(40000), currentPence: 0, cumulativePence: pence(40000), components: {} });
  const ok = verify(c2.document, priors);
  assert.deepEqual([ok.ok, ok.historyVerified], [true, true], ok.reason);
  const shown = schedules.presentCertificateCostCodeSchedule(c2.document, { ...priors, clientId: TEST002_CLIENT_ID });
  assert.deepEqual(shown.gross.rows.map((row) => [row.costCode, row.previous, row.current, row.cumulative]),
    [['5510 — Roads (rev B)', 60000, 20000, 80000], [label('5520'), 40000, 0, 40000]]);
  assert.deepEqual(shown.recovery.rows.map((row) => [row.costCode, row.previous, row.current, row.cumulative]), [[label('5520'), -3000, 0, -3000]]);
  // Historical-only rows (gross, recovery, combined) whose identity contradicts the earlier facts.
  for (const kind of ['gross', 'recovery', 'combined']) {
    for (const change of [{ costCodeId: costCodeUuid('5510') }, { costCode: label('5510') }, { costCode: '5520 — Sewers (renamed live)' }]) {
      const result = verify(tampered(c2.document, kind, '5520', change), priors);
      assert.equal(result.ok, false, kind + ' ' + JSON.stringify(change));
      assert.match(result.reason, contradicts);
    }
  }
  // Without the earlier certificates a historical-only row cannot be corroborated: it is
  // withheld rather than presented, and history stays unavailable.
  const withheld = schedules.presentCertificateCostCodeSchedule(tampered(c2.document, 'gross', '5520', { costCode: label('5510') }), { clientId: TEST002_CLIENT_ID });
  assert.equal(withheld.available, true);
  assert.deepEqual(withheld.gross.rows.map((row) => [row.costCodeKey, row.costCode, row.previous, row.current]), [['5510', '5510 — Roads (rev B)', null, 20000]]);
  assert.equal(withheld.recovery, null);
  // A reporting row for a code with no corroborating fact is refused when history is verified.
  const orphan = JSON.parse(JSON.stringify(c2.document));
  orphan.valuationSnapshot.costCodeAttribution.combined.lines.push({ costCodeKey: '5571', costCodeId: costCodeUuid('5571'), costCode: label('5571'), previousPence: 0, currentPence: 0, cumulativePence: 0 });
  assert.match(verify(orphan, priors).reason, /5571 has no corroborated frozen source/);
});

test('Rejected evidence is never presented as a reconciled breakdown (PDF presentation)', () => {
  const { document } = certify({ cells: [cellFact('5510', 60000, 'roads'), cellFact('5520', 40000, 'sewers')], packageCodes: codes('5510', '5520') });
  const swapped = alter(document, (facts) => {
    facts.find((fact) => fact.id === 'roads').pence = pence(40000);
    facts.find((fact) => fact.id === 'sewers').pence = pence(60000);
  });
  const presented = schedules.presentCertificateCostCodeSchedule(swapped, { clientId: TEST002_CLIENT_ID });
  assert.deepEqual([presented.available, presented.show, presented.gross], [false, true, undefined]);
  assert.match(presented.message, /No allocation has been inferred/);
  const Handlebars = require('../hbs-helpers');
  const template = Handlebars.compile(fs.readFileSync(path.join(__dirname, '..', 'templates', 'commercial-documents', 'certificate-valuation-schedule.hbs'), 'utf8'));
  const html = template({ valuation: { costCodeSchedule: presented } });
  assert.match(html, /Cost-code breakdown unavailable/);
  assert.doesNotMatch(html, /£40,000\.00|£60,000\.00/);
});

test('Single-code parity: a one-code schedule is frozen but presents no breakdown clutter', () => {
  const { document } = certify({ cells: [cellFact('5510', 400)], packageCodes: codes('5510') });
  assert.deepEqual(schedules.presentCertificateCostCodeSchedule(document), { available: true, show: false });
  assert.equal(schedules.presentCertificateCostCodeSchedule({ valuationSnapshot: {} }), null, 'legacy certificate: no schedule, unchanged');
});

test('PDF template renders the gross and recovery schedules separately, with dashes for unavailable history', () => {
  const Handlebars = require('../hbs-helpers');
  const template = Handlebars.compile(fs.readFileSync(path.join(__dirname, '..', 'templates', 'commercial-documents', 'certificate-valuation-schedule.hbs'), 'utf8'));
  const event = selectedEvent('ce-r1', '5520');
  const packageCodes = codes('5510', '5520');
  const { document } = certify({ cells: [cellFact('5510', 60000), cellFact('5520', 40000)], commercialLines: [recoveryLine(event, -3000)], events: [event], packageCodes, recovery: -3000 });
  const html = template({ valuation: { costCodeSchedule: schedules.presentCertificateCostCodeSchedule(document, { priorCertificates: [] }) } });
  assert.match(html, /Gross certified by cost code/);
  assert.match(html, /5510 — Roads/);
  assert.match(html, /£60,000\.00/);
  assert.match(html, /Recovery \/ contra deductions by cost code \(outside gross\)/);
  assert.match(html, /-£3,000\.00/);
  assert.match(html, /not allocated by cost code/);
  const incomplete = certify({ cells: [cellFact('5510', 60000), cellFact('5520', 40000)], packageCodes, prior: [{ status: 'locked', certificateNumber: 1, valuationSnapshot: {} }], certificateNumber: 2 });
  const htmlIncomplete = template({ valuation: { costCodeSchedule: schedules.presentCertificateCostCodeSchedule(incomplete.document) } });
  assert.match(htmlIncomplete, /&mdash;/);
  assert.match(htmlIncomplete, /current amounts are complete/);
  const single = certify({ cells: [cellFact('5510', 400)], packageCodes: codes('5510') });
  assert.doesNotMatch(template({ valuation: { costCodeSchedule: schedules.presentCertificateCostCodeSchedule(single.document) } }), /by cost code/);
});

// ------------------------------------------------------------------ database-backed

const request = require('supertest');
const createApp = require('../app');
const { pool, isDbConfigured } = require('../db');
const { prepareIntegrationTestDatabase } = require('./integrationTestSetup');
const { establishOrderCodes, establishCodes, removeEstablishment } = require('./helpers/developmentCodeEstablishment');
const identity = require('../services/contractPackageIdentity');
const { buildCellId } = require('../services/paymentCertificateCellIdentity');
const { buildCertifiedByCostCode, buildCommitmentsByCostCode, buildCvrCloseCandidate } = require('../services/cvrCloseEngine');
const { loadPurchaseOrders: loadPurchaseOrdersForCvr } = require('../services/cvrCloseSources');
// The same query and mapper the CVR close source loader uses for certificates.
const { rowToDocument: certificateRowToDocument } = require('../services/paymentCertificateMapper');
const { buildPaymentCertificateRenderPayload } = require('../services/paymentCertificateDocumentPayload');

const CONTRACT_TABLES = ['package_order_lines', 'package_contract_memberships', 'package_purchase_orders', 'purchase_order_package_intents', 'packages', 'package_contract_activation_events', 'package_matrix_variance_acceptances'];
const pct = (plotId, stageKey, thisCertificatePct, correctionReason) => ({
  [buildCellId(plotId, stageKey)]: { plotId, stageKey, thisCertificatePct, ...(correctionReason ? { correctionReason } : {}) },
});
const qty = (itemId, thisCertificateQuantity, correctionReason) => ({
  [buildCellId(`item:${itemId}`, 'whole')]: { plotId: `item:${itemId}`, stageKey: 'whole', thisCertificateQuantity, ...(correctionReason ? { correctionReason } : {}) },
});
const itemPct = (itemId, thisCertificatePct, correctionReason) => pct(`item:${itemId}`, 'whole', thisCertificatePct, correctionReason);
const merge = (...entries) => Object.assign({}, ...entries);

if (!isDbConfigured()) {
  test('PO-001 Slice 5 certificate attribution database tests skipped — TEST_DATABASE_URL not configured', () => assert.ok(true));
} else {
  const app = createApp();
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  let clientId;
  let sequence = 0;
  const created = { pos: [], suppliers: [], developments: [], costCodes: [], families: [], packages: [] };
  const nextPo = () => `C5${run}-${++sequence}`;

  async function withTransaction(work) {
    const db = await pool.connect();
    try { await db.query('BEGIN'); const result = await work(db); await db.query('COMMIT'); return result; }
    catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  const setActivation = (enabled) => withTransaction((db) => identity.recordActivation(db, clientId, { enabled, actor: 'po001-s5-test', reason: enabled ? 'Slice 5 test activation' : 'Slice 5 test deactivation' }));

  async function createDevelopment() {
    const id = `dev-c5-${run}-${++sequence}`;
    const res = await request(app).post('/api/developments').send({ id, jobNumber: `C5-${run}-${sequence}`, developmentName: 'Certificate Attribution Dev', status: 'live' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    created.developments.push(res.body.id);
    return res.body;
  }
  async function createSupplier() {
    const id = `sup-c5-${run}-${++sequence}`;
    await pool.query('INSERT INTO suppliers (id, name, payload, client_id) VALUES ($1, $2, $3, $4)',
      [id, 'Attribution Contractor Ltd', { id, name: 'Attribution Contractor Ltd', approvedSupplier: true, approvalStatus: 'approved' }, clientId]);
    created.suppliers.push(id);
    return id;
  }
  async function ensureCostCodes() {
    for (const code of Object.keys(LABELS)) {
      const existing = await pool.query('SELECT id FROM cost_codes WHERE client_id = $1 AND lower(code) = lower($2)', [clientId, code]);
      if (existing.rowCount) continue;
      const { rows } = await pool.query('INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, $2, $3, true) RETURNING id', [clientId, code, LABELS[code]]);
      created.costCodes.push(rows[0].id);
    }
  }
  async function bindDefaultTerms(developmentId) {
    const family = (await pool.query('INSERT INTO subcontract_terms_families (client_id, name, description) VALUES ($1, $2, $3) RETURNING id',
      [clientId, `C5 Terms ${run}-${++sequence}`, 'Slice 5 test terms'])).rows[0];
    created.families.push(family.id);
    const revision = (await pool.query(
      `INSERT INTO subcontract_terms_versions (client_id, family_id, revision_number, version_label, status, rules_schema_version, payment_rules, published_at)
       VALUES ($1, $2, 1, 'Rev 1', 'published', 1, '{}'::jsonb, NOW()) RETURNING id`, [clientId, family.id])).rows[0].id;
    await pool.query('INSERT INTO development_subcontract_terms_defaults (client_id, development_id, terms_version_id) VALUES ($1, $2, $3)', [clientId, developmentId, revision]);
  }
  function draftPo({ development, supplierId, lines }) {
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.amount * 100, 0)) / 100;
    return {
      poNumber: nextPo(), type: 'S', supplierId, supplierSnapshot: { id: supplierId, name: 'Attribution Contractor Ltd' },
      developmentId: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName,
      development: { id: development.id, developmentNumber: development.jobNumber, developmentName: development.developmentName },
      costRef: { developmentId: development.id, costCode: lines[0].costCode },
      items: lines.map((line) => ({ description: line.description ?? 'Works', uom: 'item', qty: 1, rate: line.amount, amount: line.amount, costCode: line.costCode })),
      subtotal, totals: { net: subtotal, vat: 0, gross: subtotal }, vatRateDefault: 0, retentionRateDefault: 0.05,
      approval: { status: 'Draft', history: [] }, status: 'Draft', archived: false,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
  }
  async function approvePo(po, submission = {}) {
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    // PO-001 Slice 7A: production-shaped fixture; split codes are onboarded before submission.
    await establishOrderCodes(pool, clientId, po);
    created.pos.push(po.poNumber);
    const submitted = await request(app).post(`/api/po/${po.poNumber}/request-approval`).send(submission);
    assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
    const approved = await request(app).post(`/api/po/${po.poNumber}/approve`).send({ status: 'Approved', note: 'Slice 5 test' });
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return approved.body;
  }
  // A contractual subcontract package created through PO approval (VAT 0%, retention 5%).
  async function contractPackage(lines) {
    await setActivation(true);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    await bindDefaultTerms(development.id);
    const po = draftPo({ development, supplierId, lines });
    const approved = await approvePo(po);
    const { packageId, orderKey } = approved.contractPackage;
    created.packages.push(packageId);
    return { development, supplierId, po, packageId, orderKey };
  }
  // A legacy single-code package (activation off), materialised from an approved PO.
  async function legacyPackage(amount) {
    await setActivation(false);
    const development = await createDevelopment();
    const supplierId = await createSupplier();
    const po = { ...draftPo({ development, supplierId, lines: [{ costCode: '5545', amount, description: 'Fencing' }] }), approval: { status: 'Approved', history: [] }, status: 'Approved' };
    await pool.query('INSERT INTO purchase_orders (po_number, payload, client_id) VALUES ($1, $2, $3)', [po.poNumber, po, clientId]);
    created.pos.push(po.poNumber);
    const materialised = await request(app).post('/api/packages/materialise').send({ developmentId: development.id });
    assert.equal(materialised.status, 200);
    const pkg = materialised.body.packages.find((item) => item.supplierId === supplierId);
    created.packages.push(pkg.id);
    assert.equal(pkg.identityBasis, 'legacy_cost_code');
    return { development, packageId: pkg.id };
  }

  const putMatrix = (packageId, body, version) => request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', valuationModel: 2, ...body, ...(version ? { version } : {}) });
  async function saveMatrix(packageId, body, version) {
    const res = await putMatrix(packageId, body, version);
    assert.ok([200, 201].includes(res.status), JSON.stringify(res.body));
    return res.body;
  }
  const base = (packageId, id = '') => `/api/packages/${packageId}/certificates${id ? `/${id}` : ''}`;
  async function create(packageId) {
    const res = await request(app).post(base(packageId)).send({ actor: 'slice-5' });
    assert.equal(res.status, 201, res.body?.message);
    return res.body;
  }
  const patch = (packageId, cert, body) => request(app).patch(base(packageId, cert.id)).send({ actor: 'slice-5', version: cert.version, ...body });
  const submit = (packageId, cert) => request(app).post(`${base(packageId, cert.id)}/submit`).send({ actor: 'slice-5', version: cert.version });
  const approve = (packageId, cert) => request(app).post(`${base(packageId, cert.id)}/approve`).send({ actor: 'slice-5', version: cert.version });
  async function certify(packageId, progress, extra = {}) {
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, { progress, ...extra });
    assert.equal(saved.status, 200, saved.body?.message);
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    const locked = await approve(packageId, submitted.body);
    assert.equal(locked.status, 200, locked.body?.message);
    assert.equal(locked.body.status, 'locked');
    return locked.body;
  }
  const getCert = async (packageId, id) => (await request(app).get(base(packageId, id))).body;
  const rowOf = async (id) => (await pool.query('SELECT payload, gross_value, recovery_signed, net_value, retention, version, status FROM package_payment_certificates WHERE id = $1', [id])).rows[0];
  const frozenSchedule = async (id) => (await rowOf(id)).payload.valuationSnapshot.costCodeAttribution;
  const loadCertificatesForCvr = async (client, developmentId) => (await pool.query('SELECT * FROM package_payment_certificates WHERE client_id = $1 AND development_id = $2 ORDER BY order_key ASC, certificate_number ASC', [client, developmentId])).rows.map((row) => certificateRowToDocument(row, []));
  const cvrCertified = async (developmentId) => {
    const certified = buildCertifiedByCostCode(developmentId, await loadPurchaseOrdersForCvr(clientId, developmentId), await loadCertificatesForCvr(clientId, developmentId));
    return { ...certified, byCode: Object.fromEntries([...certified.totals].filter(([, value]) => value !== 0)) };
  };
  async function closeCandidate(developmentId, inputs = []) {
    const pos = await loadPurchaseOrdersForCvr(clientId, developmentId);
    const certificates = await loadCertificatesForCvr(clientId, developmentId);
    const ok = (value) => ({ loaded: true, ready: true, value });
    return buildCvrCloseCandidate({
      clientId, developmentId, periodId: 'p-slice5',
      loadSources: async () => ({ ok: true, sources: {
        development: ok({ id: developmentId }), period: ok({ id: 'p-slice5', periodKey: '2026-12', status: 'draft', version: 1 }),
        inputs: ok(inputs), purchaseOrders: ok(pos), commercialEvents: ok([]), variationOrders: ok([]), certificates: ok(certificates), ledger: ok([]),
      } }),
    });
  }
  async function renderPayload(packageId, certificateId) {
    const result = await buildPaymentCertificateRenderPayload(pool, { id: clientId }, packageId, certificateId);
    assert.equal(result.ok, true, result.message);
    return result.renderPayload;
  }
  async function approvedEvent(development, orderKey, overrides) {
    const res = await request(app).post('/api/commercial-events').send({
      developmentId: development.id, packageId: orderKey, eventType: 'contraCharge', category: 'design', responsibility: 'subcontractor',
      description: 'Recovery', value: -3000, financialTreatment: 'recoverableDeduction', ...overrides,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal((await request(app).post(`/api/commercial-events/${res.body.id}/submit`).send({})).status, 200);
    const approved = await request(app).post(`/api/commercial-events/${res.body.id}/approve`).send({});
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return approved.body;
  }
  const recoveryLine = (event, amount) => ({ commercialEventId: event.id, lineType: 'recoveryDeduction', amountThisCertificate: amount, sourceEventNumber: event.eventNumber, sourceEventType: event.eventType, description: event.description });
  // PO-001 Slice 7B (Product Owner decision B): an unattributed multi-code recovery can no longer be
  // submitted. The certification-stage safeguard is retained for one approved before that gate,
  // simulated exactly as approval records it (status and recovery status only).
  async function approvedBeforeGate(event) {
    const refused = await request(app).post(`/api/commercial-events/${event.id}/submit`).send({});
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'commercial-event-cost-code-required');
    await pool.query("UPDATE commercial_events SET status='approved', recovery_status='outstanding' WHERE id=$1", [event.id]);
    return (await request(app).get(`/api/commercial-events/${event.id}`)).body;
  }

  async function resetState() {
    const packages = created.packages;
    if (packages.length) {
      await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots DISABLE TRIGGER USER');
      try { await pool.query('DELETE FROM package_payment_certificate_deadline_snapshots WHERE package_id = ANY($1::uuid[])', [packages]); }
      finally { await pool.query('ALTER TABLE package_payment_certificate_deadline_snapshots ENABLE TRIGGER USER'); }
      await pool.query('DELETE FROM subcontract_payment_application_audit WHERE application_id IN (SELECT id FROM subcontract_payment_applications WHERE package_id = ANY($1::uuid[]))', [packages]);
      await pool.query('DELETE FROM subcontract_payment_applications WHERE package_id = ANY($1::uuid[])', [packages]);
      await pool.query('DELETE FROM package_payment_certificate_audit WHERE certificate_id IN (SELECT id FROM package_payment_certificates WHERE package_id = ANY($1::uuid[]))', [packages]).catch(() => {});
      await pool.query('DELETE FROM package_payment_certificates WHERE package_id = ANY($1::uuid[])', [packages]);
    }
    await pool.query('DELETE FROM commercial_event_audit WHERE commercial_event_id IN (SELECT id FROM commercial_events WHERE client_id = $1 AND development_id = ANY($2::text[]))', [clientId, created.developments]);
    await pool.query('DELETE FROM commercial_events WHERE client_id = $1 AND development_id = ANY($2::text[])', [clientId, created.developments]);
    for (const table of CONTRACT_TABLES) await pool.query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    try {
      await pool.query('DELETE FROM package_matrix_variance_acceptances WHERE client_id = $1', [clientId]);
      if (packages.length) await pool.query('DELETE FROM package_order_matrices WHERE package_id = ANY($1::uuid[])', [packages]);
      await pool.query('DELETE FROM package_order_lines WHERE client_id = $1', [clientId]);
      await pool.query('DELETE FROM package_contract_memberships WHERE client_id = $1', [clientId]);
      await pool.query('DELETE FROM package_purchase_orders WHERE client_id = $1 AND po_number LIKE $2', [clientId, `C5${run}-%`]);
      await pool.query('DELETE FROM purchase_order_package_intents WHERE client_id = $1', [clientId]);
      await pool.query(`DELETE FROM packages WHERE client_id = $1 AND (identity_basis = 'contract' OR supplier_id LIKE $2)`, [clientId, `sup-c5-${run}-%`]);
      await pool.query('DELETE FROM package_contract_activation_events WHERE client_id = $1', [clientId]);
    } finally {
      for (const table of CONTRACT_TABLES) await pool.query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
    }
    await pool.query('UPDATE cost_codes SET is_active = true, description = CASE code WHEN $2 THEN $3 ELSE description END WHERE client_id = $1 AND code = ANY($4::text[])', [clientId, '5520', LABELS[5520], Object.keys(LABELS)]);
    created.packages = [];
  }

  let otherTenantId;
  test.before(async () => {
    await prepareIntegrationTestDatabase(pool);
    assert.equal((await pool.query('SELECT current_database() AS db')).rows[0].db, 'buildlite_test');
    clientId = (await pool.query('SELECT id FROM clients WHERE is_active = true LIMIT 1')).rows[0].id;
    // Another tenant owning cost code 5599, which this tenant does not have (cross-tenant selection).
    otherTenantId = (await pool.query('INSERT INTO clients (code, name, is_active) VALUES ($1, $2, false) RETURNING id', [`C5-OTHER-${run}`, 'Other tenant (Slice 5 test)'])).rows[0].id;
    await pool.query("INSERT INTO cost_codes (client_id, code, description, is_active) VALUES ($1, '5599', 'Other tenant code', true)", [otherTenantId]);
    assert.equal((await pool.query("SELECT COUNT(*)::int n FROM cost_codes WHERE client_id = $1 AND code = '5599'", [clientId])).rows[0].n, 0);
    await resetState();
    await ensureCostCodes();
  });
  test.afterEach(resetState);
  test.after(async () => {
    await resetState();
    await pool.query('ALTER TABLE purchase_order_terms_bindings DISABLE TRIGGER USER');
    try { await pool.query('DELETE FROM purchase_order_terms_bindings WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]); }
    finally { await pool.query('ALTER TABLE purchase_order_terms_bindings ENABLE TRIGGER USER'); }
    await pool.query('DELETE FROM purchase_order_terms_overrides WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]);
    await pool.query('DELETE FROM purchase_orders WHERE client_id = $1 AND po_number = ANY($2::text[])', [clientId, created.pos]);
    await pool.query('DELETE FROM development_subcontract_terms_defaults WHERE client_id = $1 AND development_id = ANY($2::text[])', [clientId, created.developments]);
    await pool.query('DELETE FROM subcontract_terms_audit WHERE client_id = $1 AND (family_id = ANY($2::uuid[]) OR po_number = ANY($3::text[]))', [clientId, created.families, created.pos]);
    await pool.query('DELETE FROM subcontract_terms_versions WHERE client_id = $1 AND family_id = ANY($2::uuid[])', [clientId, created.families]);
    await pool.query('DELETE FROM subcontract_terms_families WHERE client_id = $1 AND id = ANY($2::uuid[])', [clientId, created.families]);
    await pool.query('DELETE FROM cost_codes WHERE id = ANY($1::uuid[])', [created.costCodes]);
    await pool.query('DELETE FROM suppliers WHERE id = ANY($1::text[])', [created.suppliers]);
    await removeEstablishment(pool, clientId, created.developments);
    await pool.query('DELETE FROM developments WHERE id = ANY($1::text[])', [created.developments]);
    await pool.query('DELETE FROM cost_codes WHERE client_id = $1', [otherTenantId]);
    await pool.query('DELETE FROM clients WHERE id = $1', [otherTenantId]);
    await pool.end();
  });

  // ------------------------------------------------------------------ fixtures

  // One % item per code at the stated order value per code (one plot carries no value).
  function percentMatrix(orderByCode, extraItems = []) {
    const items = Object.entries(orderByCode).map(([code, value]) => ({ id: `item-${code}`, label: LABELS[code], basis: 'percent', value, costCode: code }));
    const all = [...items, ...extraItems];
    return { committedValue: all.reduce((sum, item) => sum + item.value, 0), stages: [], stageIds: [], plots: [], items: all };
  }
  async function percentPackage(orderByCode) {
    const fixture = await contractPackage(Object.entries(orderByCode).map(([code, amount]) => ({ costCode: label(code), amount, description: LABELS[code] })));
    fixture.matrix = await saveMatrix(fixture.packageId, percentMatrix(orderByCode));
    return fixture;
  }
  // The S12 groundworks matrix (see po001MixedValuation.test.js): seven codes, £2,000,000.
  function groundworksMatrix() {
    return {
      committedValue: 2000000,
      stages: ['Foundations', 'Oversites'], stageIds: ['st-found', 'st-over'], stageCostCodes: ['5110', '5120'],
      plots: Array.from({ length: 100 }, (_, index) => ({ id: `plot-${index + 1}`, label: `Plot ${index + 1}`, values: [5000, 4000] })),
      items: [
        { id: 'roads-base', label: 'Roads base course', basis: 'quantity', unit: 'm²', quantity: 5000, rate: 50, costCode: '5510' },
        { id: 'roads-wearing', label: 'Roads wearing course', basis: 'percent', value: 200000, costCode: '5510' },
        { id: 'sewers-foul', label: 'Sewers foul', basis: 'percent', value: 200000, costCode: '5520' },
        { id: 'sewers-storm', label: 'Sewers storm', basis: 'percent', value: 150000, costCode: '5520' },
        { id: 'drainage', label: 'Plot drainage', basis: 'stages', costCode: '5530', stages: [{ id: 'dr-1', label: 'First fix', value: 75000 }, { id: 'dr-2', label: 'Second fix', value: 75000 }] },
        { id: 'external', label: 'External works', basis: 'percent', value: 100000, costCode: '5571' },
        { id: 'topsoil', label: 'Topsoil', basis: 'quantity', unit: 'm³', quantity: 2500, rate: 20, costCode: '5580' },
      ],
    };
  }
  async function groundworks() {
    const fixture = await contractPackage(Object.entries(ORDER_BY_CODE).map(([code, amount]) => ({ costCode: label(code), amount, description: LABELS[code] })));
    fixture.matrix = await saveMatrix(fixture.packageId, groundworksMatrix());
    return fixture;
  }
  const foundationsPlots = (from, to, value = 100) => merge(...Array.from({ length: to - from + 1 }, (_, i) => pct(`plot-${from + i}`, 'st-found', value)));

  // ------------------------------------------------------------------ scenarios

  test('Six-code example: one cumulative certificate frozen per code at lock; CVR adopts the combined position', async () => {
    const { packageId, development } = await percentPackage(Object.fromEntries(Object.keys(SIX.codes).map((code) => [code, SIX.orderPerCode])));
    const c1 = await certify(packageId, merge(...Object.entries(SIX.previousPct).map(([code, value]) => itemPct(`item-${code}`, value))));
    assert.equal(c1.grossValue, SIX.previousTotal);
    const c2 = await certify(packageId, merge(...Object.entries(SIX.currentPct).map(([code, value]) => itemPct(`item-${code}`, value))));
    assert.deepEqual([c2.grossValue, c2.retention, c2.netValue], [SIX.currentTotal, SIX.retention, SIX.netBeforeVat]);

    // Frozen atomically with the lock, in the certificate's valuation snapshot.
    const frozen = await frozenSchedule(c2.id);
    assert.equal(frozen.version, schedules.CERTIFICATE_ATTRIBUTION_VERSION);
    assert.equal(frozen.history.complete, true);
    assert.deepEqual(linesBy(frozen.gross, 'previousPence'), SIX.previous);
    assert.deepEqual(linesBy(frozen.gross, 'currentPence'), SIX.current);
    assert.deepEqual(linesBy(frozen.gross, 'cumulativePence'), SIX.cumulative);
    assert.deepEqual([frozen.gross.previousTotalPence, frozen.gross.currentTotalPence, frozen.gross.cumulativeTotalPence].map((value) => value / 100), [SIX.previousTotal, SIX.currentTotal, SIX.cumulativeTotal]);
    assert.ok(frozen.facts.every((fact) => fact.costCodeId && fact.costCodeKey && fact.id), 'source identity, canonical identity and reporting key are distinct and present');
    // One certificate per lock; never per-code certificates.
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM package_payment_certificates WHERE package_id = $1', [packageId])).rows[0].n), 2);

    // API (panel) and PDF payload read the frozen schedule.
    const read = await getCert(packageId, c2.id);
    assert.deepEqual(read.costCodeAttribution, frozen);
    const payload = await renderPayload(packageId, c2.id);
    assert.equal(payload.valuation.costCodeSchedule.show, true);
    assert.deepEqual(payload.valuation.costCodeSchedule.gross.totals, { previous: SIX.previousTotal, current: SIX.currentTotal, cumulative: SIX.cumulativeTotal });
    assert.deepEqual(payload.financials.retention, SIX.retention, 'retention stays package-level');

    // CVR: each code receives only its attributable cumulative certification; close is ready.
    const certified = await cvrCertified(development.id);
    assert.deepEqual(certified.incomplete, []);
    assert.deepEqual(certified.byCode, SIX.cumulative);
    const candidate = await closeCandidate(development.id);
    assert.equal(candidate.ready, true, JSON.stringify(candidate.blockers || []));
    const rows = Object.fromEntries(candidate.snapshot.rows.map((row) => [row.costCodeKey, row]));
    for (const [code, value] of Object.entries(SIX.cumulative)) assert.equal(rows[code].certified, value);
    // Evidence drill-down: one item per certificate per code, totalling that code only.
    for (const [code, value] of Object.entries(SIX.cumulative)) {
      const evidence = rows[code].displayMetadata.commercialEvidence.certified;
      assert.equal(evidence.total, value, `evidence ${code}`);
      assert.equal(evidence.count, 2);
      assert.equal(evidence.reconciliation, 'reconciled');
    }
  });

  test('S17 through the API: governed recovery code; display-code fallback recovery is refused; separate schedules', async () => {
    const expected = expectedFor('S17');
    const { packageId, development, orderKey } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const uncoded = await request(app).post('/api/commercial-events').send({ developmentId: development.id, packageId: orderKey, eventType: 'contraCharge', category: 'design', responsibility: 'subcontractor', description: 'Uncoded contra', value: -3000, financialTreatment: 'recoverableDeduction' });
    assert.equal(uncoded.status, 201, JSON.stringify(uncoded.body));
    const fallback = await approvedBeforeGate(uncoded.body);
    const governed = await approvedEvent(development, orderKey, { description: 'Sewer damage contra', costCode: label('5520') });
    assert.equal(fallback.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.packageDefault);
    assert.equal(governed.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.explicit);

    const progress = merge(itemPct('item-5510', 60), itemPct('item-5520', 40));
    const draft = await create(packageId);
    const withFallback = await patch(packageId, draft, { progress, commercialLines: [recoveryLine(fallback, expected.recovery)] });
    assert.equal(withFallback.status, 200, withFallback.body?.message);
    assert.equal(withFallback.body.costCodeAttribution.recovery.reconciled, false, 'live preview shows the unattributed recovery');
    const refused = await submit(packageId, withFallback.body);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.reason, 'certificate-attribution-incomplete');
    assert.match(refused.body.message, /no confirmed cost code selection/);

    const saved = await patch(packageId, withFallback.body, { progress, commercialLines: [recoveryLine(governed, expected.recovery)] });
    assert.equal(saved.status, 200, saved.body?.message);
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    const locked = (await approve(packageId, submitted.body)).body;
    assert.deepEqual([locked.grossValue, locked.recoverySigned, locked.retention, locked.netValue], [expected.gross, expected.recovery, expected.retention, expected.netBeforeVat]);
    const frozen = await frozenSchedule(locked.id);
    assert.deepEqual(linesBy(frozen.gross), expected.grossByCode);
    assert.deepEqual(linesBy(frozen.recovery), expected.recoveryByCode);
    assert.deepEqual(linesBy(frozen.combined), expected.combinedByCode);
    assert.deepEqual((await cvrCertified(development.id)).byCode, expected.combinedByCode);
    const payload = await renderPayload(packageId, locked.id);
    assert.deepEqual(payload.valuation.costCodeSchedule.recovery.rows.map((row) => [row.costCodeKey, row.current]), [['5520', expected.recovery]]);
  });

  test('S9 locked history unchanged after cost-code label, activity and matrix label changes', async () => {
    const expected = expectedFor('S9');
    const { packageId, development } = await groundworks();
    const c1 = await certify(packageId, merge(qty('roads-base', 1800), itemPct('sewers-foul', 35), foundationsPlots(1, 10)));
    const frozen = await frozenSchedule(c1.id);
    assert.deepEqual(linesBy(frozen.gross), expected.certificate1GrossByCode);
    const payloadBefore = await renderPayload(packageId, c1.id);
    const before = await rowOf(c1.id);

    await pool.query('UPDATE cost_codes SET description = $3, is_active = false WHERE client_id = $1 AND code = $2', [clientId, '5520', 'Sewers (renamed)']);
    const current = (await request(app).get(`/api/packages/${packageId}/matrix`)).body;
    const renamed = groundworksMatrix();
    renamed.items = renamed.items.map((item) => ({ ...item, label: `${item.label} (rev B)` }));
    await saveMatrix(packageId, renamed, current.version);

    assert.deepEqual(await rowOf(c1.id), before, 'locked row unchanged');
    assert.deepEqual((await getCert(packageId, c1.id)).costCodeAttribution, frozen);
    assert.deepEqual((await renderPayload(packageId, c1.id)).valuation.costCodeSchedule, payloadBefore.valuation.costCodeSchedule);
    // The now-inactive historical code is still adopted from frozen evidence.
    const certified = await cvrCertified(development.id);
    assert.deepEqual(certified.incomplete, []);
    assert.deepEqual(certified.byCode, expected.certificate1GrossByCode);
  });

  test('Corrections reduce the correct codes; CVR close and subsequent movement by code', async () => {
    const { packageId, development } = await groundworks();
    const budgets = Object.entries(ORDER_BY_CODE).map(([code, amount]) => ({ costCodeKey: code, costCodeLabel: label(code), originalBudget: amount, currentBudget: amount, commercialAdjustment: code === '5510' ? 1500 : 0, adjustmentReason: code === '5510' ? 'QS judgement' : '' }));
    const beforeCertification = await closeCandidate(development.id, budgets);
    assert.equal(beforeCertification.ready, true, JSON.stringify(beforeCertification.blockers || []));

    const c1 = await certify(packageId, merge(qty('roads-base', 1800), foundationsPlots(1, 10)));
    assert.equal(c1.grossValue, CORRECTIONS_BY_CODE.c1.gross);
    assert.deepEqual(linesBy((await frozenSchedule(c1.id)).gross), CORRECTIONS_BY_CODE.c1.byCode);
    assert.deepEqual((await cvrCertified(development.id)).byCode, CORRECTIONS_BY_CODE.c1.byCode);

    const c2 = await certify(packageId, merge(qty('roads-base', -50, 'Remeasured: 1,750 m² laid'), pct('plot-10', 'st-found', -100, 'Plot 10 foundations not complete'), itemPct('sewers-foul', 35)));
    assert.equal(c2.grossValue, CORRECTIONS_BY_CODE.c2.gross);
    const frozen2 = await frozenSchedule(c2.id);
    assert.deepEqual(linesBy(frozen2.gross), CORRECTIONS_BY_CODE.c2.byCode);
    assert.deepEqual(linesBy(frozen2.gross, 'cumulativePence'), CORRECTIONS_BY_CODE.cumulative);
    assert.equal(frozen2.gross.cumulativeTotalPence / 100, CORRECTIONS_BY_CODE.cumulativeTotal);
    const after = await closeCandidate(development.id, budgets);
    assert.equal(after.ready, true, JSON.stringify(after.blockers || []));
    const rowsBefore = Object.fromEntries(beforeCertification.snapshot.rows.map((row) => [row.costCodeKey, row]));
    for (const row of after.snapshot.rows) {
      assert.equal(row.certified, CORRECTIONS_BY_CODE.cumulative[row.costCodeKey] ?? 0, `certified ${row.costCodeKey}`);
      // Budget, uncommitted, forecasts, QS adjustment and cost to complete are unchanged by certification.
      const prior = rowsBefore[row.costCodeKey];
      for (const field of ['originalBudget', 'currentBudget', 'committed', 'uncommittedForecast', 'systemForecast', 'commercialAdjustment', 'finalForecast', 'costToComplete']) {
        assert.equal(row[field], prior[field], `${row.costCodeKey} ${field}`);
      }
    }
  });

  test('Joined order: one package, one certificate; each code certified once across governing and joined orders', async () => {
    const { packageId, development, supplierId, po: governing } = await contractPackage(Object.entries(JOINED_ORDER.governing).map(([code, amount]) => ({ costCode: label(code), amount })));
    const joined = draftPo({ development, supplierId, lines: Object.entries(JOINED_ORDER.joined).map(([code, amount]) => ({ costCode: label(code), amount })) });
    const res = await approvePo(joined, { contractPackage: { joinPackageId: packageId, reason: 'Additional sewers under the same subcontract' } });
    assert.equal(res.contractPackage.role, 'joined');
    assert.ok(governing.poNumber);
    await saveMatrix(packageId, percentMatrix(JOINED_ORDER.governing, [{ id: 'item-5520-joined', label: 'Sewers (joined order)', basis: 'percent', value: JOINED_ORDER.joined[5520], costCode: '5520' }]));
    const c1 = await certify(packageId, merge(itemPct('item-5510', 50), itemPct('item-5520', 50), itemPct('item-5520-joined', 100)));
    assert.deepEqual([c1.grossValue, c1.retention, c1.netValue], [JOINED_ORDER.gross, JOINED_ORDER.retention, JOINED_ORDER.net]);
    assert.deepEqual(linesBy((await frozenSchedule(c1.id)).gross), JOINED_ORDER.byCode);
    const certified = await cvrCertified(development.id);
    assert.deepEqual(certified.incomplete, []);
    assert.deepEqual(certified.byCode, JOINED_ORDER.byCode);
    const commitments = buildCommitmentsByCostCode(development.id, await loadPurchaseOrdersForCvr(clientId, development.id), [], []);
    assert.deepEqual(Object.fromEntries(commitments.totals), JOINED_ORDER.commitment);
  });

  test('Fencing (single code): 120 m → 110 m → 150 m attributed to 5545 throughout, no breakdown clutter, no extra authority', async () => {
    const { packageId, development } = await contractPackage([{ costCode: label('5545'), amount: FENCING.orderValue, description: 'Plot fencing package' }]);
    await saveMatrix(packageId, {
      committedValue: FENCING.orderValue, stages: ['Posts', 'Gates'], stageIds: ['st-posts', 'st-gates'],
      plots: ['P1', 'P2', 'P3', 'P4'].map((id) => ({ id, label: `Plot ${id.slice(1)}`, values: [500, 504.59] })),
      items: [
        { id: 'pond', label: 'Pond fencing', basis: 'quantity', unit: 'm', quantity: FENCING.pondContractQuantity, rate: FENCING.rate },
        { id: 'acoustic', label: 'Acoustic fencing', basis: 'percent', value: 6000 },
        { id: 'temporary', label: 'Temporary fencing', basis: 'stages', stages: [{ id: 'tf-erect', label: 'Erect', value: 1000 }, { id: 'tf-dismantle', label: 'Dismantle', value: 500 }] },
      ],
    });
    const [e1, e2, e3] = FENCING.certificates;
    const c1 = await certify(packageId, merge(qty('pond', 120), pct('P1', 'st-gates', 100), itemPct('acoustic', 25)));
    const c2 = await certify(packageId, qty('pond', -10, 'Pond fencing overmeasured: 110 m installed'));
    const c3 = await certify(packageId, qty('pond', 40));
    assert.deepEqual([c1, c2, c3].map((cert) => cert.grossValue), [e1.gross, e2.gross, e3.gross]);
    const frozen = await Promise.all([c1, c2, c3].map((cert) => frozenSchedule(cert.id)));
    assert.deepEqual(frozen.map((item) => linesBy(item.gross)), [{ 5545: e1.gross }, { 5545: e2.gross }, { 5545: e3.gross }]);
    assert.deepEqual(linesBy(frozen[2].gross, 'cumulativePence'), { 5545: pence(e1.gross + e2.gross + e3.gross) / 100 });
    assert.equal((await renderPayload(packageId, c3.id)).valuation.costCodeSchedule.show, false, 'single-code certificate: no per-code clutter');
    assert.deepEqual((await cvrCertified(development.id)).byCode, { 5545: pence(e1.gross + e2.gross + e3.gross) / 100 });
    assert.equal(Number((await pool.query('SELECT COUNT(*) n FROM payment_authority_decisions WHERE certificate_id = ANY($1::uuid[])', [[c1.id, c2.id, c3.id]])).rows[0].n), 0);
  });

  test('Stale, concurrent and replayed approval freeze the schedule exactly once', async () => {
    const { packageId } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const draft = await create(packageId);
    const saved = (await patch(packageId, draft, { progress: merge(itemPct('item-5510', 10), itemPct('item-5520', 20)) })).body;
    const submitted = (await submit(packageId, saved)).body;
    const stale = await approve(packageId, { ...submitted, version: submitted.version - 1 });
    assert.equal(stale.status, 409);
    const results = await Promise.all([approve(packageId, submitted), approve(packageId, submitted)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    const frozen = await frozenSchedule(submitted.id);
    assert.deepEqual(linesBy(frozen.gross), { 5510: 10000, 5520: 20000 });
    const replay = await approve(packageId, submitted);
    assert.notEqual(replay.status, 200);
    assert.deepEqual(await frozenSchedule(submitted.id), frozen, 'replay does not rewrite locked evidence');
  });

  test('Legacy single-code packages are unchanged: no schedule is frozen and the CVR keeps the single-code path', async () => {
    const { packageId, development } = await legacyPackage(1000);
    await request(app).put(`/api/packages/${packageId}/matrix`).send({ layout: 'plot-stage', stages: ['Posts'], plots: [{ id: 'P1', label: 'P1', values: [1000] }] });
    const c1 = await certify(packageId, pct('P1', 'Posts', 40));
    assert.equal(c1.grossValue, 400);
    assert.equal((await rowOf(c1.id)).payload.valuationSnapshot.costCodeAttribution, undefined);
    assert.equal((await getCert(packageId, c1.id)).costCodeAttribution, null);
    assert.equal((await renderPayload(packageId, c1.id)).valuation.costCodeSchedule, undefined);
    assert.deepEqual((await cvrCertified(development.id)).byCode, { 5545: 400 });
  });
  // ------------------------------------------------------------------ Codex P1-1: provenance

  async function draftEvent(development, orderKey, overrides = {}) {
    const res = await request(app).post('/api/commercial-events').send({
      developmentId: development.id, packageId: orderKey, eventType: 'contraCharge', category: 'design', responsibility: 'subcontractor',
      description: 'Recovery', value: -3000, financialTreatment: 'recoverableDeduction', ...overrides,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body;
  }
  const putEvent = (event, body) => request(app).put(`/api/commercial-events/${event.id}`).send({ version: event.version, ...body });
  async function approveEvent(event) {
    assert.equal((await request(app).post(`/api/commercial-events/${event.id}/submit`).send({})).status, 200);
    const approved = await request(app).post(`/api/commercial-events/${event.id}/approve`).send({});
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    return approved.body;
  }
  const storedPayload = async (id) => (await pool.query('SELECT payload FROM commercial_events WHERE id = $1', [id])).rows[0].payload;
  // Any provenance-like key at any depth of the stored payload, other than the server record.
  function forgedKeys(value, pathSoFar = '') {
    if (!value || typeof value !== 'object') return [];
    return Object.entries(value).flatMap(([key, item]) => {
      const here = `${pathSoFar}.${key}`;
      const own = ['costCodeProvenance', 'selectCostCode'].includes(key) || (key === 'costCodeSelection' && pathSoFar !== '') ? [here] : [];
      return [...own, ...forgedKeys(item, here)];
    });
  }
  // A legacy Commercial Event: recorded before server-owned provenance existed.
  async function makeLegacy(event) {
    await pool.query("UPDATE commercial_events SET payload = payload - 'costCodeSelection' WHERE id = $1", [event.id]);
    return (await request(app).get(`/api/commercial-events/${event.id}`)).body;
  }
  async function certificateWithRecovery(packageId, event) {
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, { progress: merge(itemPct('item-5510', 60), itemPct('item-5520', 40)), commercialLines: [recoveryLine(event, -3000)] });
    assert.equal(saved.status, 200, saved.body?.message);
    return saved.body;
  }

  test('P1-1 Codex reproduction: nested payload provenance on a legacy recovery is stripped; submission stays blocked', async () => {
    const { packageId, development, orderKey } = await percentPackage({ 5510: 100000, 5520: 100000 });
    let event = await makeLegacy(await draftEvent(development, orderKey));
    assert.equal(event.costCodeSelection, undefined, 'legacy event has no provenance');
    // Codex's exact reproduction, then deeper nesting, merge paths and top-level forgeries.
    for (const body of [
      { payload: { costCodeProvenance: 'explicit' } },
      { costCodeProvenance: 'explicit' },
      { costCodeSelection: { provenance: 'explicit', costCodeId: (await pool.query("SELECT id FROM cost_codes WHERE client_id = $1 AND code = '5510'", [clientId])).rows[0].id, costCodeKey: '5510' } },
      { payload: { costCodeSelection: { provenance: 'explicit' }, nested: { costCodeProvenance: 'explicit', deeper: [{ costCodeSelection: { provenance: 'explicit' } }] } } },
      { notes: { costCodeProvenance: 'explicit' }, description: 'Edited recovery' },
    ]) {
      const res = await putEvent(event, body);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      event = res.body;
      assert.equal(event.costCodeSelection, undefined, `still unconfirmed after ${JSON.stringify(body)}`);
      assert.deepEqual(forgedKeys(await storedPayload(event.id)), [], 'no client provenance stored at any depth');
    }
    const approved = await approvedBeforeGate(event);
    const saved = await certificateWithRecovery(packageId, approved);
    assert.equal(saved.costCodeAttribution.recovery.reconciled, false);
    const refused = await submit(packageId, saved);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.reason, 'certificate-attribution-incomplete');
    assert.match(refused.body.message, /no confirmed cost code selection/);
  });

  test('P1-1 create: forged provenance is stripped; a defaulted code is packageDefault, an inherited display code is not a selection', async () => {
    const { development, orderKey } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const forged = await draftEvent(development, orderKey, { costCodeProvenance: 'explicit', costCodeSelection: { provenance: 'explicit' }, payload: { costCodeProvenance: 'explicit' } });
    assert.equal(forged.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.packageDefault);
    assert.deepEqual(forgedKeys(await storedPayload(forged.id)), []);
    // The client form resends the package's own code: inherited, not a deliberate selection.
    const inherited = await draftEvent(development, orderKey, { costCode: label('5510') });
    assert.equal(inherited.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.packageDefault);
  });

  test('P1-1 unrelated edits preserve provenance; only a deliberate, valid selection establishes it', async () => {
    const { packageId, development, orderKey } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const ids = Object.fromEntries((await pool.query("SELECT code, id FROM cost_codes WHERE client_id = $1 AND code IN ('5510', '5520')", [clientId])).rows.map((row) => [row.code, row.id]));
    let event = await draftEvent(development, orderKey);
    // Unrelated edit resending every field, as the client does: provenance unchanged.
    let res = await putEvent(event, { description: 'Revised description', costCode: event.costCode, value: -3000 });
    assert.equal(res.status, 200);
    assert.equal(res.body.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.packageDefault);
    event = res.body;
    // Invalid and cross-tenant selections are refused and change nothing.
    for (const code of ['9999', '5599']) {
      const bad = await putEvent(event, { selectCostCode: code });
      assert.equal(bad.status, 400, code);
      assert.match(bad.body.message, /not an active cost code in this company/);
    }
    assert.equal((await request(app).get(`/api/commercial-events/${event.id}`)).body.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.packageDefault);
    // An unvalidated changed code is recorded as unverified, never explicit.
    res = await putEvent(event, { costCode: '7777 — Not a company code' });
    assert.equal(res.body.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.unverified);
    event = res.body;
    // Deliberate selection of the package's own first code (indistinguishable by code alone).
    res = await putEvent(event, { selectCostCode: label('5510') });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual([res.body.costCodeSelection.provenance, res.body.costCodeSelection.costCodeId, res.body.costCodeSelection.costCodeKey, res.body.costCode], ['explicit', ids[5510], '5510', label('5510')]);
    event = res.body;
    // A later unrelated edit keeps the explicit selection.
    res = await putEvent(event, { description: 'Explicit, then edited', costCode: event.costCode });
    assert.deepEqual([res.body.costCodeSelection.provenance, res.body.costCodeSelection.costCodeId], ['explicit', ids[5510]]);
    // Choosing a different valid code is itself a deliberate selection.
    res = await putEvent(res.body, { costCode: label('5520') });
    assert.deepEqual([res.body.costCodeSelection.provenance, res.body.costCodeSelection.costCodeId], ['explicit', ids[5520]]);
    const approved = await approveEvent(res.body);
    const saved = await certificateWithRecovery(packageId, approved);
    assert.equal(saved.costCodeAttribution.recovery.reconciled, true);
    const submitted = await submit(packageId, saved);
    assert.equal(submitted.status, 200, submitted.body?.message);
    const locked = await approve(packageId, submitted.body);
    assert.equal(locked.status, 200, locked.body?.message);
    const frozen = await frozenSchedule(locked.body.id);
    assert.deepEqual(linesBy(frozen.recovery), { 5520: -3000 });
    assert.equal(frozen.facts.find((fact) => fact.source === 'commercialEvent').costCodeId, ids[5520]);
  });

  test('P1-1 linked recovery: a valid code is explicit, an invalid one is refused, none is the package default', async () => {
    const { development, orderKey } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const originPo = await approvePo(draftPo({ development, supplierId: await createSupplier(), lines: [{ costCode: label('5510'), amount: 50000, description: LABELS['5510'] }] }));
    created.packages.push(originPo.contractPackage.packageId);
    const originKey = originPo.contractPackage.orderKey;
    const origin = () => draftEvent(development, originKey, { eventType: 'variation', category: 'design', responsibility: 'employer', value: 5000, financialTreatment: 'contractAmendment', description: 'Damage', potentialContraCharge: true }).then(approveEvent);
    const link = (event, body) => request(app).post(`/api/commercial-events/${event.id}/create-linked-recovery`).send({ recoveryPackageId: orderKey, ...body });
    const first = await origin();
    const invalid = await link(first, { costCode: '9999' });
    assert.equal(invalid.status, 400);
    assert.match(invalid.body.message, /not an active cost code in this company/);
    const crossTenant = await link(first, { costCode: '5599' });
    assert.equal(crossTenant.status, 400);
    const forged = await link(first, { costCodeProvenance: 'explicit', payload: { costCodeProvenance: 'explicit' } });
    assert.equal(forged.status, 201, JSON.stringify(forged.body));
    assert.equal(forged.body.recovery.costCodeSelection.provenance, schedules.CE_CODE_PROVENANCE.packageDefault);
    assert.deepEqual(forgedKeys(await storedPayload(forged.body.recovery.id)), []);
    const valid = await link(await origin(), { costCode: label('5520') });
    assert.equal(valid.status, 201, JSON.stringify(valid.body));
    assert.deepEqual([valid.body.recovery.costCodeSelection.provenance, valid.body.recovery.costCodeSelection.costCodeKey, valid.body.recovery.costCode], ['explicit', '5520', label('5520')]);
  });

  test('P1-1 approval cannot bypass the gate: provenance lost after submission is refused at lock', async () => {
    const { packageId, development, orderKey } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const event = await approveEvent(await draftEvent(development, orderKey, { selectCostCode: '5520' }));
    assert.equal(event.costCodeSelection.provenance, 'explicit');
    const saved = await certificateWithRecovery(packageId, event);
    const submitted = await submit(packageId, saved);
    assert.equal(submitted.status, 200, submitted.body?.message);
    await pool.query("UPDATE commercial_events SET payload = (payload - 'costCodeSelection') || jsonb_build_object('nested', jsonb_build_object('costCodeProvenance', 'explicit')) WHERE id = $1", [event.id]);
    const refused = await approve(packageId, submitted.body);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.reason, 'certificate-attribution-incomplete');
    assert.equal((await rowOf(submitted.body.id)).status, 'submitted', 'nothing locked or frozen');
  });

  test('P1-1 single-code compatibility: a legacy recovery on a single-code package uses the sole order code', async () => {
    const { packageId, development, orderKey } = await percentPackage({ 5510: 100000 });
    const legacy = await approveEvent(await makeLegacy(await draftEvent(development, orderKey)));
    const draft = await create(packageId);
    const saved = await patch(packageId, draft, { progress: itemPct('item-5510', 10), commercialLines: [recoveryLine(legacy, -3000)] });
    assert.equal(saved.status, 200, saved.body?.message);
    const submitted = await submit(packageId, saved.body);
    assert.equal(submitted.status, 200, submitted.body?.message);
    const locked = await approve(packageId, submitted.body);
    assert.equal(locked.status, 200, locked.body?.message);
    assert.deepEqual(linesBy((await frozenSchedule(locked.body.id)).recovery), { 5510: -3000 });
  });

  // ------------------------------------------------------------------ Codex P1-2: corroboration

  test('P1-2 a locked schedule altered to balance but contradict its frozen cells is blocked from CVR, API and PDF', async () => {
    const expected = expectedFor('S17');
    const { packageId, development } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const c1 = await certify(packageId, merge(itemPct('item-5510', 60), itemPct('item-5520', 40)));
    assert.deepEqual((await cvrCertified(development.id)).byCode, expected.grossByCode);
    const verifiedRead = await getCert(packageId, c1.id);
    assert.deepEqual(verifiedRead.costCodeAttributionVerification, { ok: true, historyVerified: true });

    // Swap 5510 £60,000 / 5520 £40,000 in the schedule AND its facts, consistently; total £100,000.
    const payload = (await rowOf(c1.id)).payload;
    const attribution = payload.valuationSnapshot.costCodeAttribution;
    for (const fact of attribution.facts) fact.pence = fact.costCodeKey === '5510' ? pence(40000) : pence(60000);
    for (const part of [attribution.gross, attribution.combined]) {
      for (const line of part.lines) {
        line.currentPence = line.costCodeKey === '5510' ? pence(40000) : pence(60000);
        if (line.previousPence != null) line.cumulativePence = line.previousPence + line.currentPence;
      }
    }
    await pool.query('ALTER TABLE package_payment_certificates DISABLE TRIGGER USER');
    try { await pool.query('UPDATE package_payment_certificates SET payload = $2 WHERE id = $1', [c1.id, payload]); }
    finally { await pool.query('ALTER TABLE package_payment_certificates ENABLE TRIGGER USER'); }

    const certified = await cvrCertified(development.id);
    assert.deepEqual(certified.incomplete.map((item) => item.reason), ['contract-certificate-attribution-not-reconciled']);
    assert.match(certified.incomplete[0].message, /contradicts its frozen cell amount/);
    assert.equal(certified.totals.get('5510'), undefined, 'nothing from the contradicted certificate is adopted');
    const candidate = await closeCandidate(development.id);
    assert.equal(candidate.ready, false);
    const read = await getCert(packageId, c1.id);
    assert.equal(read.costCodeAttributionVerification.ok, false);
    assert.match(read.costCodeAttributionVerification.reason, /contradicts its frozen cell amount/);
    const pdf = (await renderPayload(packageId, c1.id)).valuation.costCodeSchedule;
    assert.deepEqual([pdf.available, pdf.show, pdf.gross], [false, true, undefined]);
    assert.match(pdf.message, /No allocation has been inferred/);
  });


  test('P1-2 reporting identity: a row relabelled against its verified facts is unavailable in API, PDF and CVR; renamed history stays valid', async () => {
    const { packageId, development } = await percentPackage({ 5510: 100000, 5520: 100000 });
    const codeId = async (code) => (await pool.query('SELECT id FROM cost_codes WHERE client_id = $1 AND code = $2', [clientId, code])).rows[0].id;
    const c1 = await certify(packageId, merge(itemPct('item-5510', 60), itemPct('item-5520', 40)));
    // Live renaming and deactivation after lock; certificate 2 moves only 5510.
    await pool.query('UPDATE cost_codes SET description = $3, is_active = false WHERE client_id = $1 AND code = $2', [clientId, '5520', 'Sewers (renamed)']);
    try {
      const c2 = await certify(packageId, itemPct('item-5510', 20));
      // The historical-only 5520 row keeps the reporting identity frozen on certificate 1's facts.
      const frozen1 = (await frozenSchedule(c1.id)).facts.find((fact) => fact.costCodeKey === '5520');
      const frozen5510 = (await frozenSchedule(c2.id)).facts.find((fact) => fact.costCodeKey === '5510');
      const historical = (await frozenSchedule(c2.id)).gross.lines.find((line) => line.costCodeKey === '5520');
      assert.deepEqual([historical.costCode, historical.costCodeId, historical.previousPence, historical.currentPence, historical.cumulativePence], [frozen1.costCode, await codeId('5520'), pence(40000), 0, pence(40000)]);
      for (const cert of [c1, c2]) assert.deepEqual((await getCert(packageId, cert.id)).costCodeAttributionVerification, { ok: true, historyVerified: true });
      const pdfValid = (await renderPayload(packageId, c2.id)).valuation.costCodeSchedule;
      assert.deepEqual(pdfValid.gross.rows.map((row) => [row.costCode, row.previous, row.current, row.cumulative]), [[frozen5510.costCode, 60000, 20000, 80000], [frozen1.costCode, 40000, 0, 40000]]);
      assert.deepEqual((await cvrCertified(development.id)).byCode, { 5510: 80000, 5520: 40000 });

      const writePayload = async (id, payload) => {
        await pool.query('ALTER TABLE package_payment_certificates DISABLE TRIGGER USER');
        try { await pool.query('UPDATE package_payment_certificates SET payload = $2 WHERE id = $1', [id, payload]); }
        finally { await pool.query('ALTER TABLE package_payment_certificates ENABLE TRIGGER USER'); }
      };
      const challenges = [
        // Codex's exact challenge: only the 5510 reporting row's display code and canonical ID become 5520.
        { cert: c1, kind: 'gross', code: '5510', change: { costCode: label('5520'), costCodeId: await codeId('5520') } },
        { cert: c1, kind: 'gross', code: '5510', change: { costCodeId: await codeId('5520') } },
        { cert: c1, kind: 'gross', code: '5510', change: { costCode: label('5520') } },
        { cert: c1, kind: 'combined', code: '5520', change: { costCode: label('5510'), costCodeId: await codeId('5510') } },
        // Rows with historical movement but no current movement.
        { cert: c2, kind: 'gross', code: '5520', change: { costCode: '5520 — Sewers (renamed)' } },
        { cert: c2, kind: 'combined', code: '5520', change: { costCodeId: await codeId('5510') } },
      ];
      for (const { cert, kind, code, change } of challenges) {
        const original = (await rowOf(cert.id)).payload;
        const payload = JSON.parse(JSON.stringify(original));
        Object.assign(payload.valuationSnapshot.costCodeAttribution[kind].lines.find((line) => line.costCodeKey === code), change);
        await writePayload(cert.id, payload);
        try {
          const name = (cert === c1 ? 'certificate 1 ' : 'certificate 2 ') + kind + ' ' + code + ' ' + JSON.stringify(change);
          const read = await getCert(packageId, cert.id);
          assert.equal(read.costCodeAttributionVerification.ok, false, name);
          assert.match(read.costCodeAttributionVerification.reason, /contradicts the canonical identity or frozen reporting code/, name);
          const pdf = (await renderPayload(packageId, cert.id)).valuation.costCodeSchedule;
          assert.deepEqual([pdf.available, pdf.show, pdf.gross], [false, true, undefined], name);
          const certified = await cvrCertified(development.id);
          assert.ok(certified.incomplete.some((item) => item.reason === 'contract-certificate-attribution-not-reconciled'), name);
          assert.equal((await closeCandidate(development.id)).ready, false, name);
        } finally {
          await writePayload(cert.id, original);
        }
      }
      assert.deepEqual((await cvrCertified(development.id)).incomplete, [], 'restored evidence verifies again');
    } finally {
      await pool.query('UPDATE cost_codes SET description = $3, is_active = true WHERE client_id = $1 AND code = $2', [clientId, '5520', LABELS[5520]]);
    }
  });
}
