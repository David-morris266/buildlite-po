'use strict';

// PO-001 Slice 6: multi-cost-code variation grouping (design addendum §2, §6, §8, §11).
//
// One contractor variation (one contractor reference and description, shown once as CV-0001) is
// a presentation and grouping identity over ordinary Variation Account items, one per canonical
// cost code ("allocation lines"). The group carries no money and no authority: every financial
// fact stays on its line (forecast, contractor position, claim allocation, assessment, CE/VO/PA
// authority, formalisation and retirement), so the group total is never additional exposure.
//
// A group save is one atomic transaction with one durable request identity: create or amend the
// group, add lines, record a contractor claim, allocate it, and optionally assess lines on a
// Draft certificate. Any failure rolls the whole save back; an uncertain response is replayed
// from the stored receipt exactly once, and a different payload under the same identity is
// refused. Writers take the package fence (variationCertificationIntegrity.lockPackage) and the
// group version, so concurrent and stale saves are rejected rather than merged.

const { pool, query } = require('../db');
const { assertServicePermission } = require('../auth/authorization');
const { PERMISSIONS } = require('../auth/permissions');
const { hashCanonicalJson } = require('./canonicalJsonIntegrity');
const { normaliseCostCodeKey } = require('./cvrCloseFormulas');
const { resolveCanonicalCostCode } = require('./costCodeIdentity');
const governance = require('./variationCostCodeGovernance');
const proRata = require('./variationProRata');

const text = (value) => String(value ?? '').trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ANY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const failure = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });
const actor = (auth) => [auth.userId, auth.membershipId, auth.providerUserId, auth.displayName];
const runWith = (db) => (db?.query ? db.query.bind(db) : query);
const ALLOCATION_BASES = new Set(['contractor_breakdown', 'qs_allocation', 'pro_rata_accepted', 'pro_rata_amended']);

function requireActor(auth, permission) {
  assertServicePermission(auth, permission);
  if (!auth?.userId || !auth?.membershipId || !auth?.providerUserId) throw failure(401, 'Authenticated BuildLite identity is required.');
}

function signedPence(value, label) {
  if (value == null || String(value).trim() === '') throw failure(400, `${label} must be a deliberate signed amount.`);
  const pence = proRata.toPence(value);
  if (pence == null) throw failure(400, `${label} must be a valid signed amount.`);
  return pence;
}
const money = (pence) => proRata.fromPence(pence);

async function allocateGroupReference(db, clientId, packageId) {
  const { rows } = await db.query(
    `INSERT INTO package_variation_group_sequences(client_id,package_id,next_number) VALUES($1,$2,2)
     ON CONFLICT(client_id,package_id) DO UPDATE SET next_number=package_variation_group_sequences.next_number+1
     RETURNING next_number-1 allocated`, [clientId, packageId]);
  return `CV-${String(rows[0].allocated).padStart(4, '0')}`;
}

async function allocateItemReference(db, clientId, packageId) {
  const { rows } = await db.query(
    `INSERT INTO package_variation_account_sequences(client_id,package_id,next_number) VALUES($1,$2,2)
     ON CONFLICT(client_id,package_id) DO UPDATE SET next_number=package_variation_account_sequences.next_number+1
     RETURNING next_number-1 allocated`, [clientId, packageId]);
  return `VA-${String(rows[0].allocated).padStart(4, '0')}`;
}

// ------------------------------------------------------------------------------- reading

function mapGroup(row) {
  return row && {
    id: row.id, clientId: row.client_id, developmentId: row.development_id, packageId: row.package_id,
    reference: row.group_reference, contractorReference: row.contractor_reference, description: row.description,
    status: row.status, version: Number(row.version), createdAt: row.created_at, updatedAt: row.updated_at,
    createdBy: { userId: row.created_by_user_id, membershipId: row.created_by_membership_id, displayName: row.created_by_display_name },
  };
}

async function loadClaims(run, clientId, groupIds) {
  if (!groupIds.length) return { claims: [], sets: [], allocations: [] };
  const claims = (await run(`SELECT * FROM package_variation_group_claims WHERE client_id=$1 AND variation_group_id=ANY($2::uuid[]) ORDER BY variation_group_id,claim_sequence`, [clientId, groupIds])).rows;
  const claimIds = claims.map((claim) => claim.id);
  const sets = claimIds.length ? (await run(`SELECT * FROM package_variation_group_claim_allocation_sets WHERE client_id=$1 AND claim_id=ANY($2::uuid[]) ORDER BY claim_id,revision`, [clientId, claimIds])).rows : [];
  const setIds = sets.map((set) => set.id);
  const allocations = setIds.length ? (await run(`SELECT * FROM package_variation_group_claim_allocations WHERE client_id=$1 AND allocation_set_id=ANY($2::uuid[])`, [clientId, setIds])).rows : [];
  // PO-001 Slice 7A (migration 079): the application variation line each claim resolves.
  const applicationLines = claimIds.length ? (await run(`SELECT l.id,l.application_id,l.variation_group_claim_id,l.contractor_reference,l.contractor_description,l.cumulative_claim,a.application_reference,a.certificate_id
    FROM subcontract_payment_application_variation_lines l JOIN subcontract_payment_applications a ON a.client_id=l.client_id AND a.id=l.application_id
    WHERE l.client_id=$1 AND l.variation_group_claim_id=ANY($2::uuid[])`, [clientId, claimIds])).rows : [];
  return { claims, sets, allocations, applicationLines };
}

function presentGroup(group, lines, evidence) {
  const ordered = lines.filter((line) => line.variationGroupId === group.id).sort((a, b) => a.groupLine - b.groupLine);
  const lineById = new Map(ordered.map((line) => [line.id, line]));
  const claims = evidence.claims.filter((claim) => claim.variation_group_id === group.id).map((claim) => {
    const sets = evidence.sets.filter((set) => set.claim_id === claim.id).map((set) => ({
      id: set.id, revision: Number(set.revision), basis: set.basis, provenance: set.provenance || {}, reason: set.reason || null,
      recordedAt: set.created_at, recordedBy: set.actor_display_name,
      lines: evidence.allocations.filter((entry) => entry.allocation_set_id === set.id)
        .map((entry) => ({ variationAccountItemId: entry.variation_account_item_id, reference: lineById.get(entry.variation_account_item_id)?.reference || null, line: lineById.get(entry.variation_account_item_id)?.groupLine ?? null, allocated: Number(entry.allocated_value) }))
        .sort((a, b) => (a.line ?? 0) - (b.line ?? 0)),
    }));
    return {
      id: claim.id, sequence: Number(claim.claim_sequence), contractorClaim: Number(claim.contractor_claim),
      contractorReference: claim.contractor_reference || null, sourceType: claim.source_type, sourceCertificateId: claim.source_certificate_id || null,
      applicationLine: (() => { const row = (evidence.applicationLines || []).find((entry) => entry.variation_group_claim_id === claim.id); return row ? { id: row.id, applicationId: row.application_id, applicationReference: row.application_reference || null, certificateId: row.certificate_id, contractorReference: row.contractor_reference || null, description: row.contractor_description, cumulativeClaim: Number(row.cumulative_claim) } : null; })(),
      recordedAt: claim.created_at, recordedBy: claim.actor_display_name, allocationSets: sets,
      currentAllocation: sets.length ? sets[sets.length - 1] : null,
    };
  });
  const currentClaim = claims.length ? claims[claims.length - 1] : null;
  // Codex P2a: which claim the lines' current contractor positions come from. When the current
  // claim is not yet allocated (a claim-only revision), the positions still shown are those of an
  // earlier claim and are presented as superseded, never as the current claim's breakdown.
  const positionsClaim = [...claims].reverse().find((claim) => claim.currentAllocation) || null;
  const sumPence = (values) => values.reduce((sum, value) => sum + (value == null ? 0 : proRata.toPence(value)), 0);
  const assessed = ordered.filter((line) => line.forecastStatus !== 'pending' && line.qsForecast != null);
  return {
    ...group,
    lines: ordered,
    claims,
    currentClaim,
    // Presentation totals only. Every amount is the sum of the lines' own facts; the group adds
    // no exposure, authority or certification of its own.
    positions: {
      basisClaimSequence: positionsClaim ? positionsClaim.sequence : null,
      basisAllocationSetId: positionsClaim ? positionsClaim.currentAllocation.id : null,
      current: Boolean(currentClaim && positionsClaim && positionsClaim.id === currentClaim.id),
      allocationPending: Boolean(currentClaim && !currentClaim.currentAllocation),
      supersededByClaimSequence: currentClaim && positionsClaim && positionsClaim.id !== currentClaim.id ? currentClaim.sequence : null,
      reconciled: Boolean(currentClaim?.currentAllocation) && ordered.filter((line) => line.status !== 'withdrawn').every((line) => {
        const entry = currentClaim.currentAllocation.lines.find((allocated) => allocated.variationAccountItemId === line.id);
        return entry != null && line.contractorValue != null && proRata.toPence(entry.allocated) === proRata.toPence(line.contractorValue);
      }) && sumPence(currentClaim.currentAllocation.lines.map((line) => line.allocated)) === proRata.toPence(currentClaim.contractorClaim),
    },
    totals: {
      lineCount: ordered.length,
      qsForecast: assessed.length === ordered.length ? money(sumPence(assessed.map((line) => line.qsForecast))) : null,
      qsForecastKnown: money(sumPence(assessed.map((line) => line.qsForecast))),
      pendingForecastLines: ordered.length - assessed.length,
      contractorClaim: currentClaim ? currentClaim.contractorClaim : null,
      claimAllocated: currentClaim?.currentAllocation ? money(sumPence(currentClaim.currentAllocation.lines.map((line) => line.allocated))) : null,
      contractorPositions: ordered.some((line) => line.contractorValue != null) ? money(sumPence(ordered.map((line) => line.contractorValue))) : null,
      cumulativeCertified: money(sumPence(ordered.map((line) => line.cumulativeLockedCertification ?? 0))),
    },
  };
}

async function listGroups(clientId, packageId, auth, db = null) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
  if (!ANY_UUID.test(text(packageId))) return { ok: false, status: 400, message: 'A valid package is required.' };
  const run = runWith(db);
  const pkg = (await run('SELECT id,development_id,cost_code,identity_basis FROM packages WHERE client_id=$1 AND id=$2', [clientId, packageId])).rows[0];
  if (!pkg) return fail(404, 'Package not found.');
  const groups = (await run('SELECT * FROM package_variation_groups WHERE client_id=$1 AND package_id=$2 ORDER BY created_at,id', [clientId, packageId])).rows.map(mapGroup);
  const items = await require('./variationAccountRepository').listItems(clientId, { packageId }, auth, db);
  const evidence = await loadClaims(run, clientId, groups.map((group) => group.id));
  const costCodes = await governance.availableCodes(db || { query }, clientId, pkg);
  return {
    ok: true, status: 200,
    groupingAvailable: pkg.identity_basis === 'contract',
    // PO-001 Slice 7B: grouping across cost codes is offered only on a multi-code account.
    multiCodeAccount: (await require('./contractAccountCostCodes').accountCostCodes(db || { query }, clientId, pkg.id)).multiCode,
    costCodes,
    groups: groups.map((group) => presentGroup(group, items, evidence)),
  };
}

async function getGroup(clientId, groupId, auth, db = null) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
  if (!ANY_UUID.test(text(groupId))) return null;
  const run = runWith(db);
  const row = (await run('SELECT * FROM package_variation_groups WHERE client_id=$1 AND id=$2', [clientId, groupId])).rows[0];
  if (!row) return null;
  const items = await require('./variationAccountRepository').listItems(clientId, { packageId: row.package_id }, auth, db);
  return presentGroup(mapGroup(row), items, await loadClaims(run, clientId, [row.id]));
}

// --------------------------------------------------------------------------- pro-rata (read)

// lines: current group lines and/or unsaved new lines with the QS forecasts entered alongside.
function proposalLines(groupLines, newLines = []) {
  const existing = groupLines.map((line) => ({ ref: line.id, line: Number(line.variation_group_line), forecast: line.current_qs_forecast, forecastStatus: line.forecast_status || 'assessed' }));
  let next = existing.reduce((max, line) => Math.max(max, line.line), 0);
  const added = newLines.map((line) => {
    const forecast = line.qsForecast == null || String(line.qsForecast).trim() === '' ? null : line.qsForecast;
    next += 1;
    return { ref: `new:${text(line.key)}`, line: next, forecast, forecastStatus: forecast == null ? 'pending' : 'assessed' };
  });
  return [...existing, ...added];
}

async function proposal(clientId, body, auth) {
  requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
  const packageId = text(body.packageId);
  if (!ANY_UUID.test(packageId)) return fail(400, 'A valid package is required.');
  let groupLines = [];
  if (text(body.groupId)) {
    const group = (await query('SELECT id FROM package_variation_groups WHERE client_id=$1 AND package_id=$2 AND id=$3', [clientId, packageId, text(body.groupId)])).rows[0];
    if (!group) return fail(404, 'Variation group not found on this package.');
    groupLines = (await query("SELECT * FROM package_variation_account_items WHERE client_id=$1 AND variation_group_id=$2 AND status<>'withdrawn' ORDER BY variation_group_line", [clientId, group.id])).rows;
  } else if (text(body.sourceItemId)) {
    const source = (await query("SELECT * FROM package_variation_account_items WHERE client_id=$1 AND package_id=$2 AND id=$3 AND status='active'", [clientId, packageId, text(body.sourceItemId)])).rows[0];
    if (!source) return fail(404, 'Variation Account item not found on this package.');
    groupLines = [{ ...source, variation_group_line: 1 }];
  }
  const result = proRata.proposeProRata({ claim: body.contractorClaim, lines: proposalLines(groupLines, Array.isArray(body.newLines) ? body.newLines : []) });
  return { ok: true, status: 200, proposal: { ...result, fingerprint: proRata.proposalFingerprint(result) } };
}

// ------------------------------------------------------------------------------- saving

async function lockedGroup(db, clientId, packageId, groupId, expectedVersion) {
  const row = (await db.query('SELECT * FROM package_variation_groups WHERE client_id=$1 AND package_id=$2 AND id=$3 FOR UPDATE', [clientId, packageId, groupId])).rows[0];
  if (!row) throw failure(404, 'Variation group not found on this package.');
  if (row.status !== 'active') throw failure(409, 'This variation group has been withdrawn.');
  if (expectedVersion == null || Number(expectedVersion) !== Number(row.version)) throw failure(409, 'This variation changed elsewhere. Refresh it; your entries have been kept on screen.', { code: 'stale-group' });
  return row;
}

async function sourceLineCode(db, clientId, pkg, item, selectedCostCodeId) {
  // The original item keeps its recorded cost code; grouping only confirms its canonical record.
  // A recorded code that does not resolve to the selected governed code is never re-attributed.
  let candidate = text(selectedCostCodeId) || item.cost_code_id || null;
  if (!candidate) {
    const resolved = await resolveCanonicalCostCode(db, clientId, item.cost_code);
    if (resolved.state !== 'resolved') throw failure(409, `${item.variation_reference} was recorded against "${item.cost_code}", which does not identify one active company cost code. It cannot be grouped; record the work as a new line on the correct code.`, { code: 'source-code-unresolved' });
    candidate = resolved.id;
  }
  const governed = await governance.resolveGovernedCode(db, { clientId, pkg, costCodeId: candidate });
  if (!governed.ok) throw failure(governed.status, governed.message, { code: governed.code });
  if (normaliseCostCodeKey(item.cost_code) !== governed.costCodeKey) {
    throw failure(409, `${item.variation_reference} is recorded on cost code "${item.cost_code}" and cannot be re-attributed to ${governed.costCode}. Record the work on ${governed.costCode} as a new line instead.`, { code: 'source-code-mismatch' });
  }
  if (item.cost_code_id && String(item.cost_code_id) !== String(governed.costCodeId)) throw failure(409, `${item.variation_reference} already carries a different canonical cost code.`);
  // Codex P1: grouping freezes the line's canonical code, so a linked Commercial Event must already
  // be on that same code record; contradictory legacy linkage is never adopted into a group.
  if (item.source_commercial_event_id) {
    const event = (await db.query('SELECT id,event_number,cost_code,payload FROM commercial_events WHERE client_id=$1 AND id=$2 FOR SHARE', [clientId, item.source_commercial_event_id])).rows[0];
    const conflict = event && await governance.linkedCommercialEventConflict(db, { clientId, event, subject: { costCodeId: governed.costCodeId, costCode: governed.costCode }, subjectLabel: item.variation_reference });
    if (conflict) throw failure(409, conflict.message, { code: conflict.code });
  }
  return governed;
}

async function insertLine(db, { clientId, pkg, group, lineNumber, line, governed, reason, auth }) {
  const forecastGiven = !(line.qsForecast == null || String(line.qsForecast).trim() === '');
  const forecastPence = forecastGiven ? signedPence(line.qsForecast, `Line ${lineNumber} QS forecast`) : null;
  const forecastReason = text(line.forecastReason) || reason;
  if (forecastGiven && !forecastReason) throw failure(400, `Record the basis for the QS forecast on line ${lineNumber}.`);
  const reference = await allocateItemReference(db, clientId, pkg.id);
  const item = (await db.query(`INSERT INTO package_variation_account_items
    (client_id,development_id,package_id,cost_code,variation_reference,contractor_reference,description,current_contractor_value,current_qs_forecast,forecast_status,
     variation_group_id,variation_group_line,cost_code_id,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name)
    VALUES($1,$2,$3,$4,$5,$6,$7,NULL,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
  [clientId, pkg.development_id, pkg.id, governed.costCode, reference, group.contractor_reference, text(line.description) || group.description,
    forecastGiven ? money(forecastPence) : null, forecastGiven ? 'assessed' : 'pending', group.id, lineNumber, governed.costCodeId, ...actor(auth)])).rows[0];
  if (forecastGiven) {
    await db.query(`INSERT INTO package_variation_account_forecast_history
      (client_id,variation_account_item_id,prior_qs_forecast,new_qs_forecast,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,NULL,$3,$4,1,$5,$6,$7,$8)`, [clientId, item.id, money(forecastPence), forecastReason, ...actor(auth)]);
  }
  await db.query(`INSERT INTO package_variation_account_lifecycle_audit
    (client_id,variation_account_item_id,action,prior_status,new_status,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
    VALUES($1,$2,'created',NULL,'active',$3,1,$4,$5,$6,$7)`, [clientId, item.id, `Allocation line ${lineNumber} of ${group.group_reference} on ${governed.costCode}`, ...actor(auth)]);
  return item;
}

function resolveRef(ref, lineByRef) {
  const key = text(ref);
  const line = lineByRef.get(key);
  if (!line) throw failure(400, `Allocation line ${key || '(blank)'} is not part of this variation.`);
  return line;
}

async function recordAllocation(db, { clientId, group, claim, allocation, lines, lineByRef, newRefs, auth, requestId }) {
  const basis = text(allocation.basis);
  if (!ALLOCATION_BASES.has(basis)) throw failure(400, 'Choose how the claim is allocated: contractor breakdown, QS allocation, or the pro-rata proposal.');
  const claimPence = proRata.toPence(claim.contractor_claim);
  const entries = Array.isArray(allocation.lines) ? allocation.lines : [];
  if (!entries.length) throw failure(400, 'Allocate the claim to at least one line.');
  const values = new Map();
  for (const entry of entries) {
    const line = resolveRef(entry.ref, lineByRef);
    if (values.has(line.id)) throw failure(400, `Line ${line.variation_group_line} is allocated more than once.`);
    values.set(line.id, signedPence(entry.value, `Allocation to line ${line.variation_group_line}`));
  }
  const allocatedPence = [...values.values()].reduce((sum, pence) => sum + pence, 0);
  let provenance = { method: basis, claimPence };
  if (basis === 'pro_rata_accepted' || basis === 'pro_rata_amended') {
    const proposed = proRata.proposeProRata({ claim: money(claimPence), lines: lines.map((line) => ({ ref: line.id, line: Number(line.variation_group_line), forecast: line.current_qs_forecast, forecastStatus: line.forecast_status || 'assessed' })) });
    if (!proposed.available) throw failure(409, `No pro-rata proposal is available: ${proposed.reason}`, { code: 'pro-rata-unavailable' });
    // The fingerprint the QS reviewed is expressed with the refs they saw (new:<key> for lines
    // created in this save); translate the current proposal to those refs before comparing.
    const display = { ...proposed, allocations: proposed.allocations.map((entry) => ({ ...entry, ref: newRefs.get(entry.ref) || entry.ref })) };
    if (text(allocation.proposalFingerprint) !== proRata.proposalFingerprint(display)) {
      throw failure(409, 'The QS forecasts behind the pro-rata proposal have changed. Review the revised proposal before accepting it.', { code: 'pro-rata-stale' });
    }
    const proposedByItem = new Map(proposed.allocations.map((entry) => [entry.ref, entry.allocatedPence]));
    if (basis === 'pro_rata_accepted') {
      if (values.size !== proposedByItem.size || [...proposedByItem].some(([id, pence]) => values.get(id) !== pence)) {
        throw failure(400, 'An accepted proposal must be saved exactly as proposed. Choose "Amend proposal" to change any line.');
      }
    } else if (!text(allocation.reason)) {
      throw failure(400, 'Record the reason for amending the pro-rata proposal.');
    }
    const lineById = new Map(lines.map((line) => [line.id, line]));
    provenance = {
      method: proposed.method, claimPence, totalWeightPence: proposed.totalWeightPence, fingerprint: text(allocation.proposalFingerprint),
      weights: proposed.allocations.map((entry) => ({
        variationAccountItemId: entry.ref, line: entry.line, reference: lineById.get(entry.ref)?.variation_reference || null,
        costCode: lineById.get(entry.ref)?.cost_code || null, costCodeId: lineById.get(entry.ref)?.cost_code_id || null,
        forecastPence: entry.weightPence, itemVersion: Number(lineById.get(entry.ref)?.version || 0), proposedPence: entry.allocatedPence,
      })),
    };
  } else if (basis === 'qs_allocation' && !text(allocation.reason)) {
    throw failure(400, 'Record the basis for the QS allocation.');
  }
  // Codex P2a: an allocation is one complete reconciled current position for the claim. Every
  // active line needs a deliberate instruction (an explicit 0 where the claim no longer includes
  // it), so no earlier allocation is silently retained as a current contractor position. Line
  // identities, their history and every earlier claim and allocation are kept.
  const missing = lines.filter((line) => !values.has(line.id)).sort((a, b) => Number(a.variation_group_line) - Number(b.variation_group_line));
  if (missing.length) {
    const listed = missing.map((line) => `line ${line.variation_group_line} (${line.variation_reference}, ${line.cost_code})`).join(', ');
    throw failure(400, `Allocate claim ${claim.claim_sequence} of ${group.group_reference} to every line: enter a value for ${listed}. Enter 0 for a line this claim no longer includes; the line and its history are kept. Nothing has been saved.`, { code: 'allocation-incomplete' });
  }
  if (allocatedPence !== claimPence) {
    throw failure(400, `The allocation totals ${money(allocatedPence).toFixed(2)} but the claim is ${money(claimPence).toFixed(2)}. Allocate exactly the claimed amount (difference ${money(claimPence - allocatedPence).toFixed(2)}).`, { code: 'allocation-unreconciled' });
  }
  const revision = Number((await db.query('SELECT COALESCE(MAX(revision),0)+1 n FROM package_variation_group_claim_allocation_sets WHERE client_id=$1 AND claim_id=$2', [clientId, claim.id])).rows[0].n);
  const set = (await db.query(`INSERT INTO package_variation_group_claim_allocation_sets
    (client_id,claim_id,revision,basis,provenance,reason,request_id,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
  [clientId, claim.id, revision, basis, JSON.stringify(provenance), text(allocation.reason) || null, requestId, ...actor(auth)])).rows[0];
  for (const line of lines) {
    const pence = values.get(line.id);
    const row = (await db.query(`INSERT INTO package_variation_group_claim_allocations(client_id,allocation_set_id,variation_account_item_id,allocated_value) VALUES($1,$2,$3,$4) RETURNING id`, [clientId, set.id, line.id, money(pence)])).rows[0];
    // The allocated claim becomes the line's contractor position (claim evidence, not agreement
    // of entitlement, not a forecast and not an assessment).
    const nextVersion = Number(line.version) + 1;
    await db.query('UPDATE package_variation_account_items SET current_contractor_value=$3,contractor_reference=COALESCE($4,contractor_reference),version=$5,updated_at=NOW() WHERE client_id=$1 AND id=$2',
      [clientId, line.id, money(pence), claim.contractor_reference || null, nextVersion]);
    await db.query(`INSERT INTO package_variation_account_contractor_positions
      (client_id,variation_account_item_id,contractor_value,contractor_reference,source_type,source_id,reason,item_version,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,$3,$4,'manual_reconciliation',$5,$6,$7,$8,$9,$10,$11)`,
    [clientId, line.id, money(pence), claim.contractor_reference || group.contractor_reference || null, `variation-group-claim-allocation:${row.id}`,
      `${group.group_reference} claim ${claim.claim_sequence} allocated (${basis.replace(/_/g, ' ')})`, nextVersion, ...actor(auth)]);
    line.version = nextVersion;
    line.current_contractor_value = money(pence);
  }
  return set;
}

function digestOf(body) {
  return hashCanonicalJson(JSON.parse(JSON.stringify(body ?? {})));
}

// PO-001 Slice 7A: certificate-linked group evidence (a claim sourced from a payment application
// or a line assessment) may be recorded only against a Draft certificate of this tenant and
// package. The certificate row is locked after the package fence (the order certificate
// submission uses), so a concurrent submission cannot interleave: whichever commits first wins and
// the other sees the committed status. Ordinary Variation Account administration (no certificate)
// is unaffected; frozen certificate evidence is never touched.
async function lockDraftCertificate(db, clientId, packageId, certificateId) {
  if (!ANY_UUID.test(certificateId)) throw failure(400, 'Choose the Draft certificate this variation evidence belongs to.');
  const certificate = (await db.query('SELECT id,status,certificate_number FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND id=$3 FOR UPDATE', [clientId, packageId, certificateId])).rows[0];
  if (!certificate) throw failure(404, 'Payment certificate not found on this package.');
  if (certificate.status !== 'draft') {
    throw failure(409, `Certificate ${certificate.certificate_number ?? ''} is ${certificate.status}. Contractor claims and assessments can be recorded only on a Draft certificate; nothing has been saved.`.replace('Certificate  is', 'The certificate is'), { code: 'certificate-not-editable' });
  }
  return certificate;
}

// PO-001 Slice 7A (migration 079): the contractor's application variation line this claim
// evidences. Locked after the package fence and the certificate (the order the ordinary reconcile
// route uses), so a concurrent single-code reconciliation and this grouping serialise: whichever
// commits first resolves the line and the other is refused. The line must be unresolved, on a
// recorded application of the claim's Draft certificate, and its cumulative claim must equal the
// group claim being recorded (the claim is the line's evidence, not a new amount).
async function lockApplicationLine(db, clientId, packageId, lineId, certificateId) {
  if (!ANY_UUID.test(lineId)) throw failure(400, 'Choose the application variation line this claim resolves.');
  if (!certificateId) throw failure(400, 'An application variation line can be grouped only through a claim on its Draft certificate.');
  const line = (await db.query(`SELECT l.*, a.certificate_id, a.status application_status, a.application_reference
      FROM subcontract_payment_application_variation_lines l
      JOIN subcontract_payment_applications a ON a.client_id=l.client_id AND a.id=l.application_id
     WHERE l.client_id=$1 AND l.package_id=$2 AND l.id=$3 FOR UPDATE OF l`, [clientId, packageId, lineId])).rows[0];
  if (!line) throw failure(404, 'Application variation line not found on this package.');
  if (line.application_status !== 'recorded' || line.certificate_id !== certificateId) throw failure(409, 'This application variation line belongs to another or superseded application. Choose a line of the current application on this Draft certificate; nothing has been saved.', { code: 'application-line-not-current' });
  if (line.reconciliation_state === 'grouped') {
    const linked = (await db.query('SELECT g.group_reference, c.claim_sequence FROM package_variation_group_claims c JOIN package_variation_groups g ON g.id=c.variation_group_id WHERE c.client_id=$1 AND c.id=$2', [clientId, line.variation_group_claim_id])).rows[0];
    throw failure(409, `This application variation line is already resolved into ${linked?.group_reference || 'a variation group'} (claim ${linked?.claim_sequence ?? '?'}). Nothing has been saved.`, { code: 'application-line-grouped' });
  }
  if (line.variation_account_item_id || line.reconciliation_state === 'matched') {
    const item = (await db.query('SELECT variation_reference FROM package_variation_account_items WHERE client_id=$1 AND id=$2', [clientId, line.variation_account_item_id])).rows[0];
    throw failure(409, `This application variation line is already reconciled to ${item?.variation_reference || 'a variation'}. Its match is kept; it cannot also be grouped. Nothing has been saved.`, { code: 'application-line-matched' });
  }
  return line;
}

async function saveGroup(clientId, body, auth) {
  try {
    requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_VIEW);
    requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_CREATE);
    if (auth.clientId && auth.clientId !== clientId) throw failure(403, 'The authenticated company does not match this request.');
    if (Array.isArray(body?.assessments) && body.assessments.length) requireActor(auth, PERMISSIONS.VARIATION_ACCOUNT_ASSESS);
  } catch (error) { if (error.status) return fail(error.status, error.message); throw error; }
  const packageId = text(body?.packageId);
  if (!ANY_UUID.test(packageId)) return fail(400, 'A valid package is required.');
  if (!UUID.test(text(body.requestId))) return fail(400, 'A durable request ID is required.');
  const digest = digestOf(body);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const integrity = require('./variationCertificationIntegrity');
    const fenced = await integrity.lockPackage(db, clientId, packageId);
    const receipt = (await db.query('SELECT * FROM package_variation_group_requests WHERE client_id=$1 AND request_id=$2', [clientId, body.requestId])).rows[0];
    if (receipt) {
      if (receipt.request_digest !== digest || receipt.package_id !== packageId) throw failure(409, 'This request ID belongs to a different saved operation.', { code: 'request-conflict' });
      await db.query('COMMIT');
      return { ok: true, status: 200, replayed: true, ...receipt.result };
    }
    if (!fenced) throw failure(404, 'Package not found.');
    const pkg = (await db.query('SELECT * FROM packages WHERE client_id=$1 AND id=$2', [clientId, packageId])).rows[0];
    if (pkg.identity_basis !== 'contract') throw failure(409, 'Multi-cost-code variation grouping is available only on contractual packages. This package keeps single-code variations.', { code: 'grouping-not-applicable' });
    const description = text(body.description);
    const reason = text(body.reason);
    const newLineSpecs = Array.isArray(body.lines) ? body.lines : [];
    const claimCertificateId = text(body?.claim?.certificateId);
    const assessmentCertificateId = Array.isArray(body.assessments) && body.assessments.length ? text(body.certificateId) : '';
    if (claimCertificateId && assessmentCertificateId && claimCertificateId !== assessmentCertificateId) throw failure(400, 'The claim and the assessments must belong to the same certificate.');
    // Checked before anything is written, under the certificate row lock.
    for (const certificateId of new Set([claimCertificateId, assessmentCertificateId].filter(Boolean))) await lockDraftCertificate(db, clientId, packageId, certificateId);
    const applicationLineId = text(body?.claim?.applicationVariationLineId);
    const applicationLine = applicationLineId ? await lockApplicationLine(db, clientId, packageId, applicationLineId, claimCertificateId) : null;
    const orderCodes = await governance.packageOrderCodes(db, clientId, packageId);

    // 1. Group: amend (version-checked) or create.
    let group;
    let created = false;
    if (text(body.groupId)) {
      group = await lockedGroup(db, clientId, packageId, text(body.groupId), body.expectedVersion);
      const nextDescription = description || group.description;
      const nextReference = Object.hasOwn(body, 'contractorReference') ? (text(body.contractorReference) || null) : group.contractor_reference;
      group = (await db.query('UPDATE package_variation_groups SET description=$3,contractor_reference=$4,version=version+1,updated_at=NOW() WHERE client_id=$1 AND id=$2 RETURNING *',
        [clientId, group.id, nextDescription, nextReference])).rows[0];
    } else {
      if (!description && !applicationLine) throw failure(400, 'Describe the contractor variation.');
      const reference = await allocateGroupReference(db, clientId, packageId);
      group = (await db.query(`INSERT INTO package_variation_groups
        (client_id,development_id,package_id,group_reference,contractor_reference,description,created_by_user_id,created_by_membership_id,created_by_provider_user_id,created_by_display_name)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [clientId, pkg.development_id, packageId, reference, text(body.contractorReference) || applicationLine?.contractor_reference || null, description || applicationLine.contractor_description, ...actor(auth)])).rows[0];
      created = true;
    }

    // 2. "Add cost code" on an existing variation: it becomes line 1, keeping its reference,
    //    history and recorded code. Nothing is renumbered.
    if (text(body.sourceItemId)) {
      if (!created) throw failure(400, 'An existing variation can only become line 1 of a new group.');
      const item = (await db.query("SELECT v.*, is_disposable_draft_variation(v.client_id, v.id) disposable FROM package_variation_account_items v WHERE v.client_id=$1 AND v.package_id=$2 AND v.id=$3 FOR UPDATE", [clientId, packageId, text(body.sourceItemId)])).rows[0];
      if (!item || item.status !== 'active') throw failure(409, 'This variation is no longer active on the package.');
      if (item.variation_group_id) throw failure(409, `${item.variation_reference} already belongs to a variation group.`);
      if (body.sourceItemVersion == null || Number(body.sourceItemVersion) !== Number(item.version)) throw failure(409, 'This variation changed elsewhere. Refresh it; your entries have been kept on screen.', { code: 'stale-item' });
      if (item.disposable) throw failure(409, `${item.variation_reference} exists only on a Draft certificate. Save that certificate's variation first, then add cost codes.`, { code: 'source-disposable' });
      const governed = await sourceLineCode(db, clientId, pkg, item, body.sourceCostCodeId);
      await db.query('UPDATE package_variation_account_items SET variation_group_id=$3,variation_group_line=1,cost_code_id=$4,version=version+1,updated_at=NOW() WHERE client_id=$1 AND id=$2',
        [clientId, item.id, group.id, governed.costCodeId]);
    }

    // 3. New allocation lines, each on an explicitly selected governed code.
    const current = async () => (await db.query("SELECT * FROM package_variation_account_items WHERE client_id=$1 AND variation_group_id=$2 ORDER BY variation_group_line FOR UPDATE", [clientId, group.id])).rows;
    let lines = await current();
    const usedCodes = new Set(lines.map((line) => String(line.cost_code_id)));
    const newRefs = new Map();
    const lineByRef = new Map(lines.map((line) => [String(line.id), line]));
    const keys = new Set();
    let lineNumber = lines.reduce((max, line) => Math.max(max, Number(line.variation_group_line)), 0);
    for (const spec of newLineSpecs) {
      const key = text(spec.key);
      if (!key || keys.has(key)) throw failure(400, 'Each new line needs a distinct key.');
      keys.add(key);
      if (!text(spec.costCodeId)) throw failure(400, `Select the cost code for new line ${lineNumber + 1}. The package code is never assumed.`, { code: 'cost-code-required' });
      const governed = await governance.resolveGovernedCode(db, { clientId, pkg, costCodeId: spec.costCodeId, orderCodes });
      if (!governed.ok) throw failure(governed.status, governed.message, { code: governed.code });
      if (usedCodes.has(String(governed.costCodeId))) throw failure(400, `This variation already has a line on ${governed.costCode}. Amend that line instead of adding another.`, { code: 'duplicate-line-code' });
      usedCodes.add(String(governed.costCodeId));
      lineNumber += 1;
      const item = await insertLine(db, { clientId, pkg, group, lineNumber, line: spec, governed, reason, auth });
      newRefs.set(item.id, `new:${key}`);
      lineByRef.set(`new:${key}`, item);
    }
    lines = await current();
    for (const line of lines) {
      lineByRef.set(String(line.id), line);
      if (newRefs.has(line.id)) lineByRef.set(newRefs.get(line.id), line);
    }
    if (!lines.length) throw failure(400, 'A variation group needs at least one allocation line.');
    const activeLines = lines.filter((line) => line.status !== 'withdrawn');

    // 4. Contractor claim (recorded once for the variation) and its allocation.
    let claim = null;
    if (body.claim) {
      const claimPence = signedPence(body.claim.contractorClaim, 'Contractor claim');
      const sequence = Number((await db.query('SELECT COALESCE(MAX(claim_sequence),0)+1 n FROM package_variation_group_claims WHERE client_id=$1 AND variation_group_id=$2', [clientId, group.id])).rows[0].n);
      let sourceCertificateId = null;
      if (text(body.claim.certificateId)) {
        sourceCertificateId = (await lockDraftCertificate(db, clientId, packageId, text(body.claim.certificateId))).id;
      }
      // Valhalla UAT (S0019 Certificate 2, 9 Dec 2026): a separate per-line claim already recorded on
      // this certificate's current application for one of this group's lines would count the same
      // liability twice alongside the group claim. It is superseded only through a revised
      // application (the earlier line and its history are kept; saved assessments remain).
      if (sourceCertificateId) {
        const separate = (await db.query(`SELECT l.contractor_reference, l.cumulative_claim, v.variation_reference FROM subcontract_payment_application_variation_lines l
            JOIN subcontract_payment_applications a ON a.client_id=l.client_id AND a.id=l.application_id
            JOIN package_variation_account_items v ON v.client_id=l.client_id AND v.id=l.variation_account_item_id
           WHERE l.client_id=$1 AND a.certificate_id=$2 AND a.status='recorded' AND v.variation_group_id=$3 ORDER BY v.variation_group_line`, [clientId, sourceCertificateId, group.id])).rows;
        if (separate.length) {
          const listed = separate.map((row) => `${row.variation_reference} (${row.contractor_reference ? `${row.contractor_reference}, ` : ''}${Number(row.cumulative_claim).toFixed(2)})`).join(', ');
          throw failure(409, `This application already records a separate claim for ${listed}. ${group.group_reference}'s claim is recorded once for all its cost-code lines, so recording it as well would count the same liability twice. Record a revised application in Stage 1 to supersede the separate claim (it is kept as history and saved assessments are retained), then record ${group.group_reference}'s claim. Nothing has been saved.`, { code: 'group-line-separately-claimed' });
        }
      }
      if (applicationLine && claimPence !== proRata.toPence(applicationLine.cumulative_claim)) {
        throw failure(409, `The contractor claim (${money(claimPence).toFixed(2)}) must equal the application line's cumulative claim (${Number(applicationLine.cumulative_claim).toFixed(2)}). The claim is recorded once, from the application; nothing has been saved.`, { code: 'application-line-claim-mismatch' });
      }
      claim = (await db.query(`INSERT INTO package_variation_group_claims
        (client_id,variation_group_id,claim_sequence,contractor_claim,contractor_reference,source_type,source_certificate_id,request_id,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [clientId, group.id, sequence, money(claimPence), text(body.claim.contractorReference) || applicationLine?.contractor_reference || group.contractor_reference || null,
        sourceCertificateId ? 'payment_application' : 'manual', sourceCertificateId, body.requestId, ...actor(auth)])).rows[0];
      if (applicationLine) {
        // Resolve the application line against this claim (explicit 'grouped' state, set once).
        await db.query("UPDATE subcontract_payment_application_variation_lines SET reconciliation_state='grouped',variation_group_id=$3,variation_group_claim_id=$4,updated_at=NOW() WHERE client_id=$1 AND id=$2",
          [clientId, applicationLine.id, group.id, claim.id]);
        await db.query(`INSERT INTO subcontract_payment_application_variation_audit(client_id,line_id,action,detail,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name) VALUES($1,$2,'grouped',$3,$4,$5,$6,$7)`,
          [clientId, applicationLine.id, JSON.stringify({ variationGroupId: group.id, groupReference: group.group_reference, claimId: claim.id, claimSequence: Number(claim.claim_sequence), contractorClaim: Number(claim.contractor_claim), groupRequestId: body.requestId, priorState: applicationLine.reconciliation_state }), ...actor(auth)]);
      }
    } else if (applicationLine) {
      throw failure(400, 'Record the contractor claim to resolve the application line.');
    }
    let allocationSet = null;
    if (body.allocation) {
      let target = claim;
      if (text(body.allocation.claimId)) {
        target = (await db.query('SELECT * FROM package_variation_group_claims WHERE client_id=$1 AND variation_group_id=$2 AND id=$3', [clientId, group.id, text(body.allocation.claimId)])).rows[0];
        if (!target) throw failure(404, 'The claim being allocated is not part of this variation.');
        const latest = (await db.query('SELECT MAX(claim_sequence) n FROM package_variation_group_claims WHERE client_id=$1 AND variation_group_id=$2', [clientId, group.id])).rows[0].n;
        if (Number(latest) !== Number(target.claim_sequence)) throw failure(409, 'Only the current contractor claim can be allocated.');
      }
      if (!target) throw failure(400, 'Record the contractor claim before allocating it.');
      allocationSet = await recordAllocation(db, { clientId, group, claim: target, allocation: body.allocation, lines: activeLines, lineByRef, newRefs, auth, requestId: body.requestId });
    }

    // 4b. Approved two-section account (11 Dec 2026): each line's contractor overall claim and QS
    //     assessed value, recorded through the existing forecast authority and history, in this
    //     transaction and before any certification is checked against them.
    const valuation = require('./variationValuation');
    if (Array.isArray(body.valuations) && body.valuations.length) {
      const valuedCertificate = text(body.certificateId) || claimCertificateId;
      const certificateNumber = valuedCertificate ? (await db.query('SELECT certificate_number FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND id=$3', [clientId, packageId, valuedCertificate])).rows[0]?.certificate_number : null;
      const valued = new Set();
      for (const entry of body.valuations) {
        const line = resolveRef(entry.ref, lineByRef);
        if (valued.has(line.id)) throw failure(400, `Line ${line.variation_group_line} is valued more than once.`);
        valued.add(line.id);
        const locked = (await db.query('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND id=$2 FOR UPDATE', [clientId, line.id])).rows[0];
        await valuation.applyValuation(db, { clientId, item: locked, auth, contractorValue: entry.contractorValue, assessedValue: entry.qsAssessedValue, basis: entry.basis,
          label: `line ${line.variation_group_line} (${line.variation_reference})`, context: certificateNumber ? `Payment Certificate ${certificateNumber}` : null });
      }
    }

    // 5. Optional assessments on a Draft certificate, per line, through the existing governed
    //    certificate assessment path (cumulative position, ceilings, credit attribution and
    //    certificate validation are unchanged).
    const assessed = [];
    if (Array.isArray(body.assessments) && body.assessments.length) {
      const certificateId = text(body.certificateId);
      if (!ANY_UUID.test(certificateId)) throw failure(400, 'Choose the Draft certificate these assessments belong to.');
      const assessments = require('./variationAccountCertificateAssessmentRepository');
      const reasonRule = require('./variationAssessmentReasonRule');
      // Approved certificate design (11 Dec 2026): the same reason rule as single-code saves, applied
      // per line against the line's share of the group's current claim (after this request's allocation).
      const draftCertificate = (await db.query('SELECT certificate_number FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND id=$3', [clientId, packageId, certificateId])).rows[0];
      const positions = await integrity.loadPositions(db, clientId, packageId);
      const seen = new Set();
      for (const entry of body.assessments) {
        const line = resolveRef(entry.ref, lineByRef);
        if (seen.has(line.id)) throw failure(400, `Line ${line.variation_group_line} is assessed more than once.`);
        seen.add(line.id);
        let decision = entry.decision || undefined;
        let basis = text(entry.basis);
        if (draftCertificate && Number.isFinite(Number(entry.currentAssessment))) {
          const previousCertified = positions.assertPosition('va', line.id, draftCertificate.certificate_number).previousCertified;
          const fresh = (await db.query('SELECT * FROM package_variation_account_items WHERE client_id=$1 AND id=$2', [clientId, line.id])).rows[0];
          const cumulative = Number(previousCertified) + Number(entry.currentAssessment);
          // Unformalised expenditure is released only against an established QS assessed value.
          await valuation.assertReleasable(db, { clientId, item: fresh, current: Number(entry.currentAssessment), auth, label: `line ${line.variation_group_line} (${line.variation_reference})` });
          decision = decision || valuation.certificationDecision({ current: Number(entry.currentAssessment), cumulative, item: fresh });
          // Product Owner decision 5: a routine partial release needs no reason (same rule as single-code saves).
          const requirement = reasonRule.reasonRequirement({
            cumulative, previousCertified, decision, value: fresh.current_qs_forecast,
            formalVo: await reasonRule.formalVoAuthority(db, clientId, line.id, auth),
          });
          if (requirement && !reasonRule.hasReason(entry.basis)) throw failure(400, reasonRule.reasonRefusal(requirement, `line ${line.variation_group_line} (${line.variation_reference})`));
          // A routine release records the system's own basis; it is never mistaken for a reason.
          if (!basis) basis = decision === 'no_current_draw' ? 'Previous certification carried forward; no current draw' : 'Certified against the assessed value';
        }
        const saved = await assessments.saveAssessmentInTransaction(db, clientId, packageId, certificateId, {
          variationAccountItemId: line.id, currentAssessment: entry.currentAssessment, decision,
          basis, ...(entry.creditAttribution !== undefined ? { creditAttribution: entry.creditAttribution } : {}),
        }, auth);
        if (!saved.ok) throw failure(saved.status, `Line ${line.variation_group_line} (${line.variation_reference}): ${saved.message}`);
        assessed.push({ variationAccountItemId: line.id, assessmentId: saved.assessment.id, currentAssessment: saved.assessment.currentAssessment });
      }
      const certificate = (await db.query('SELECT * FROM package_payment_certificates WHERE client_id=$1 AND package_id=$2 AND id=$3', [clientId, packageId, certificateId])).rows[0];
      await integrity.validateCertificate(db, clientId, packageId, certificate, await assessments.listAssessments(clientId, packageId, certificateId, db));
    }

    const result = {
      groupId: group.id, groupReference: group.group_reference, groupVersion: Number(group.version), created,
      lines: lines.map((line) => ({ ref: newRefs.get(line.id) || line.id, variationAccountItemId: line.id, reference: line.variation_reference, line: Number(line.variation_group_line), costCode: line.cost_code, costCodeId: line.cost_code_id })),
      claimId: claim?.id || null, allocationSetId: allocationSet?.id || null, assessments: assessed,
      applicationVariationLineId: applicationLine?.id || null,
    };
    await db.query(`INSERT INTO package_variation_group_requests
      (client_id,request_id,package_id,operation,request_digest,variation_group_id,result,actor_user_id,actor_membership_id,actor_provider_user_id,actor_display_name)
      VALUES($1,$2,$3,'group_save',$4,$5,$6,$7,$8,$9,$10)`, [clientId, body.requestId, packageId, digest, group.id, JSON.stringify(result), ...actor(auth)]);
    await db.query('COMMIT');
    return { ok: true, status: created ? 201 : 200, ...result };
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    if (error.code === '23505' && ['uq_application_variation_group_claim', 'uq_application_variation_group_per_application'].includes(error.constraint)) return fail(409, 'This application already resolves a line into this variation. Nothing has been saved.', { code: 'application-line-grouped' });
    if (error.code === '23505' && error.constraint === 'package_variation_group_requests_pkey') return fail(409, 'This request was recorded by another operation. Retry to load its result.', { code: 'request-in-flight' });
    if (error.status) return fail(error.status, error.message, error.code ? { code: error.code } : {});
    throw error;
  } finally { db.release(); }
}

module.exports = { listGroups, getGroup, proposal, saveGroup, presentGroup, mapGroup };
