// PO-001 Slice 3: dormant contractual package identity (design addendum §1, §6, §9 final
// decision 2, §10 B2/B3).
//
// A contractual package is keyed by its governing subcontract order, not by cost code:
//   order_key = <developmentId>::<supplierId>::po:<governing PO number>
// Single-code and multi-code orders share this one architecture. Identity, exclusive
// membership and frozen order lines are written once, inside the PO approval transaction,
// and are never recomputed. Subsequent orders join only by a deliberate join request made at
// submission and revalidated at approval; nothing is merged automatically by supplier,
// development or cost code.
//
// Activation is a persisted, append-only, per-tenant server state (default OFF). Submission
// records the intended package mode; approval honours that intent and re-checks current
// activation. A contract-intent order is never silently approved through the legacy route.
// Slice 7B: the governed activation route (`changeActivation`) appends attributable events; it
// is reachable only with company_settings.manage and derives the actor from authentication.
const { resolveCanonicalCostCode } = require('./costCodeIdentity');
const { getPoCommittedNet } = require('./purchaseOrderAuthority');
const { buildEligiblePoRecord } = require('./packageMaterialisation');
const { isSubcontractPoType } = require('./packagePoExtract');
const { assertOrderCodesEligible } = require('./developmentEstablishedCostCodes');

const PACKAGE_MODES = Object.freeze({ legacy: 'legacy_cost_code', contract: 'contract' });
const WRITE_MARKER = 'buildlite.contract_package_write';

function contractError(status, message, reason, detail = undefined) {
  const error = new Error(message);
  error.status = status;
  error.reason = reason;
  if (detail !== undefined) error.detail = detail;
  return error;
}

const text = (value) => String(value ?? '').trim();
function toPence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round((number + Math.sign(number) * Number.EPSILON) * 100);
}
function lineAmount(item) {
  if (item?.amount != null) return Number(item.amount) || 0;
  return (Number(item?.qty ?? item?.quantity ?? 0) || 0) * (Number(item?.rate ?? item?.unitRate ?? 0) || 0);
}

function buildContractOrderKey(developmentId, supplierId, governingPoNumber) {
  return `${String(developmentId)}::${String(supplierId)}::po:${String(governingPoNumber)}`;
}

function activationLockKey(clientId) {
  return `contract-package-activation:${clientId}`;
}

// ---------------------------------------------------------------- activation

// Current activation for a tenant. With `lock`, takes a shared transaction lock so an
// activation change cannot interleave with the approval that relies on it.
async function getActivation(db, clientId, { lock = false } = {}) {
  if (lock) await db.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))', [activationLockKey(clientId)]);
  const { rows } = await db.query(
    `SELECT id, enabled, actor, reason, recorded_at FROM package_contract_activation_events
      WHERE client_id = $1 ORDER BY id DESC LIMIT 1`,
    [clientId]
  );
  const row = rows[0];
  return row
    ? { enabled: row.enabled === true, eventId: Number(row.id), actor: row.actor, reason: row.reason, recordedAt: row.recorded_at }
    : { enabled: false, eventId: null, actor: null, reason: null, recordedAt: null };
}

// Service-level only (no route in Slice 3). Appends an activation event in the caller's
// transaction after taking the exclusive activation lock.
async function recordActivation(db, clientId, { enabled, actor, reason }) {
  if (typeof enabled !== 'boolean') throw contractError(400, 'Activation must be true or false.', 'activation-invalid');
  if (!text(actor) || !text(reason)) throw contractError(400, 'An actor and reason are required to change contract package activation.', 'activation-reason-required');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [activationLockKey(clientId)]);
  const { rows } = await db.query(
    `INSERT INTO package_contract_activation_events (client_id, enabled, actor, reason)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [clientId, enabled, text(actor), text(reason)]
  );
  return { enabled, eventId: Number(rows[0].id) };
}

// ---------------------------------------------------------------- submission

function readJoinRequest(body) {
  const request = body?.contractPackage ?? body?.contractPackageJoin ?? null;
  if (request == null) return null;
  if (typeof request !== 'object' || Array.isArray(request)) {
    throw contractError(400, 'contractPackage must be an object with joinPackageId and reason.', 'join-request-invalid');
  }
  const joinPackageId = text(request.joinPackageId ?? request.packageId);
  const reason = text(request.reason);
  if (!joinPackageId) throw contractError(400, 'A join request must name the contractual package to join.', 'join-package-required');
  if (!reason) throw contractError(400, 'A join request must give a reason.', 'join-reason-required');
  return { joinPackageId, reason };
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
}

async function loadContractPackage(db, clientId, packageId, { forUpdate = false } = {}) {
  if (!isUuid(packageId)) return null;
  const { rows } = await db.query(
    `SELECT id, client_id, development_id, supplier_id, cost_code, order_key, identity_basis,
            governing_po_number, contract_account_state
       FROM packages WHERE client_id = $1 AND id = $2 ${forUpdate ? 'FOR UPDATE' : ''}`,
    [clientId, packageId]
  );
  return rows[0] || null;
}

// Called inside the request-approval transaction, after the PO row is locked. Records the
// mode approval must honour. Activation OFF: any contractual request is rejected and the
// order is recorded as legacy. Activation ON: subcontract orders are recorded as contract.
async function recordSubmissionIntent(db, clientId, po, { actor, body = {}, resolvedTerms = null } = {}) {
  const joinRequest = readJoinRequest(body);
  const subcontract = isSubcontractPoType(po);
  if (joinRequest && !subcontract) {
    throw contractError(400, 'Only a subcontract order can join a contractual package.', 'join-not-subcontract');
  }
  const activation = await getActivation(db, clientId, { lock: true });
  if (!subcontract) return { mode: null, activation };
  if (!activation.enabled) {
    if (joinRequest) {
      throw contractError(409, 'Contractual packages are not enabled for this tenant, so this order cannot be submitted to join a contractual package.', 'contract-activation-off');
    }
    await writeIntent(db, clientId, po.poNumber, { mode: PACKAGE_MODES.legacy, activationEventId: activation.eventId, actor, resolvedTerms });
    return { mode: PACKAGE_MODES.legacy, activation };
  }
  if (joinRequest) {
    const target = await loadContractPackage(db, clientId, joinRequest.joinPackageId);
    if (!target || target.identity_basis !== PACKAGE_MODES.contract) {
      throw contractError(409, 'The package to join is not a contractual package of this tenant.', 'join-target-not-contract');
    }
  }
  await writeIntent(db, clientId, po.poNumber, { mode: PACKAGE_MODES.contract, activationEventId: activation.eventId, joinRequest, actor, resolvedTerms });
  return { mode: PACKAGE_MODES.contract, activation, joinRequest };
}

async function writeIntent(db, clientId, poNumber, { mode, activationEventId, joinRequest = null, actor, resolvedTerms }) {
  await db.query(
    `INSERT INTO purchase_order_package_intents
       (client_id, po_number, intended_mode, activation_event_id, join_package_id, join_reason, submitted_terms_version_id, recorded_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (client_id, po_number) DO UPDATE SET
       intended_mode = EXCLUDED.intended_mode, activation_event_id = EXCLUDED.activation_event_id,
       join_package_id = EXCLUDED.join_package_id, join_reason = EXCLUDED.join_reason,
       submitted_terms_version_id = EXCLUDED.submitted_terms_version_id,
       recorded_by = EXCLUDED.recorded_by, recorded_at = NOW()`,
    [clientId, poNumber, mode, activationEventId, joinRequest?.joinPackageId || null, joinRequest?.reason || null,
      resolvedTerms?.version?.id || null, text(actor) || 'system']
  );
}

async function loadIntent(db, clientId, poNumber) {
  const { rows } = await db.query(
    `SELECT * FROM purchase_order_package_intents WHERE client_id = $1 AND po_number = $2`,
    [clientId, poNumber]
  );
  return rows[0] || null;
}

// ---------------------------------------------------------------- approval

// Line classification, made once at approval and persisted as package_order_lines.line_kind.
// Every consumer reads the persisted kind; nothing re-derives it later.
//   descriptive - an unpriced note: no cost code reference, no value and no rate. Kept as
//                 approved evidence; never part of financial attribution.
//   financial   - every other line: priced, signed (credit) and zero-value commercial lines
//                 (a line that names a cost code, or carries a rate, is commercial even at
//                 £0). A financial line must resolve to one active canonical tenant code.
const LINE_KINDS = Object.freeze({ financial: 'financial', descriptive: 'descriptive' });

function classifyOrderLine(item, pence) {
  const rate = Number(item?.rate ?? item?.unitRate ?? 0) || 0;
  return !text(item?.costCode) && pence === 0 && rate === 0 ? LINE_KINDS.descriptive : LINE_KINDS.financial;
}

// Resolves every financial order line to a canonical active tenant code and checks the
// lines sum, in pence, to the authoritative committed net. Nothing is guessed or
// redistributed.
async function freezeOrderLines(db, clientId, po) {
  const items = Array.isArray(po.items) ? po.items : [];
  const lines = [];
  const problems = [];
  let linePence = 0;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const pence = toPence(lineAmount(item));
    if (pence == null) { problems.push({ lineNumber: index + 1, message: 'Line value is not a number.' }); continue; }
    linePence += pence;
    const lineKind = classifyOrderLine(item, pence);
    if (lineKind === LINE_KINDS.descriptive) {
      lines.push({ lineNumber: index + 1, lineKind, costCodeId: null, costCodeSnapshot: null, costCodeKey: null, description: text(item?.description), pence: 0 });
      continue;
    }
    const reference = text(item?.costCode);
    const resolution = reference ? await resolveCanonicalCostCode(db, clientId, reference) : null;
    if (resolution?.state === 'resolved') {
      lines.push({ lineNumber: index + 1, lineKind, costCodeId: resolution.id, costCodeSnapshot: resolution.code, costCodeKey: resolution.key, description: text(item?.description), pence });
    } else {
      problems.push({ lineNumber: index + 1, costCode: reference || null, state: resolution?.state || 'blank', message: resolution?.message || 'No cost code is recorded on this commercial line.' });
    }
  }
  const committedPence = toPence(getPoCommittedNet(po));
  if (!problems.length && linePence !== committedPence) {
    problems.push({ message: `Order lines total ${linePence / 100} but the order value is ${committedPence / 100}.` });
  }
  if (!lines.some((line) => line.pence !== 0) && !problems.length) {
    problems.push({ message: 'A contractual package needs at least one priced order line.' });
  }
  if (problems.length) {
    throw contractError(409, 'Every commercial order line must carry an active Company Cost Code and the lines must reconcile to the order value before a contractual package can be approved.', 'order-lines-not-attributable', problems);
  }
  return { lines, committedPence };
}

function primaryCostCode(lines) {
  let best = null;
  for (const line of lines) {
    if (!line.costCodeId) continue;
    if (!best || Math.abs(line.pence) > Math.abs(best.pence)) best = line;
  }
  return best;
}

async function setWriteMarker(db, value) {
  await db.query('SELECT set_config($1, $2, true)', [WRITE_MARKER, value]);
}

async function bindingTermsVersion(db, clientId, poNumber) {
  const { rows } = await db.query(
    'SELECT terms_version_id FROM purchase_order_terms_bindings WHERE client_id = $1 AND po_number = $2',
    [clientId, poNumber]
  );
  return rows[0] ? rows[0].terms_version_id || null : undefined;
}

// Called inside the approval transaction, after the PO has been saved as Approved and its
// terms bound. Revalidates activation, supplier, development, exact terms revision and open
// account; then writes identity, membership, frozen lines and the legacy mirror atomically.
// Throws an error with .status/.reason on any failure; the caller rolls back.
async function approveContractPackage(db, clientId, po, { actor, intent }) {
  const activation = await getActivation(db, clientId, { lock: true });
  if (!activation.enabled) {
    throw contractError(409, 'This order was submitted to form or join a contractual package, but contractual packages are no longer enabled for this tenant. It remains pending approval: re-enable contractual packages, or reject the order and resubmit it.', 'contract-activation-off');
  }
  const record = await buildEligiblePoRecord(clientId, po, { developments: new Map(), jobNumbers: new Map() }, db);
  if (!record.ok) throw contractError(409, `Purchase Order is not eligible for a contractual package (${record.reason}).`, record.reason);
  const existing = await db.query('SELECT package_id FROM package_contract_memberships WHERE client_id = $1 AND po_number = $2', [clientId, po.poNumber]);
  if (existing.rows.length) throw contractError(409, 'This order already belongs to a contractual package.', 'already-member');

  const { lines, committedPence } = await freezeOrderLines(db, clientId, po);
  // PO-001 Slice 7A (Codex P1): authoritative approval-time eligibility for a new contractual
  // multi-code commitment, whether it forms a new account or joins one. It runs after the canonical
  // line freeze (so existing refusal reasons keep precedence) and before any package, membership or
  // frozen-line write. The order is already marked Approved inside this transaction, so its own
  // evidence is excluded: it can never establish the codes it is checked for. A refusal rolls back
  // the whole approval (order stays pending, nothing recorded).
  await assertOrderCodesEligible(db, clientId, po, { stage: 'approve' });
  const termsVersionId = (await bindingTermsVersion(db, clientId, po.poNumber)) || null;

  let pkg;
  let role;
  if (intent.join_package_id) {
    role = 'joined';
    pkg = await loadContractPackage(db, clientId, intent.join_package_id, { forUpdate: true });
    if (!pkg || pkg.identity_basis !== PACKAGE_MODES.contract) throw contractError(409, 'The package to join is not a contractual package of this tenant.', 'join-target-not-contract');
    if (pkg.contract_account_state !== 'open') throw contractError(409, 'The contractual package account is closed, so no order can join it.', 'join-account-closed');
    if (String(pkg.development_id) !== String(record.developmentId)) throw contractError(409, 'A joining order must be for the same development as the contractual package.', 'join-development-mismatch');
    if (String(pkg.supplier_id) !== String(record.supplierId)) throw contractError(409, 'A joining order must be for the same subcontractor as the contractual package.', 'join-supplier-mismatch');
    const governingTerms = await bindingTermsVersion(db, clientId, pkg.governing_po_number);
    if (!termsVersionId || !governingTerms || String(governingTerms) !== String(termsVersionId)) {
      throw contractError(409, 'A joining order must be bound to exactly the same subcontract terms revision as the contractual package. Orders on a different revision form a separate package.', 'join-terms-mismatch',
        { packageTermsVersionId: governingTerms || null, orderTermsVersionId: termsVersionId });
    }
  } else {
    role = 'governing';
    const primary = primaryCostCode(lines);
    await setWriteMarker(db, 'approval');
    const inserted = await db.query(
      `INSERT INTO packages (client_id, development_id, supplier_id, cost_code, order_key, supplier_label,
                             development_number, development_name, payload, version, materialised_at,
                             created_by, updated_by, identity_basis, governing_po_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 1, NOW(), $10, $10, 'contract', $11)
       RETURNING id, client_id, development_id, supplier_id, cost_code, order_key, identity_basis, governing_po_number, contract_account_state`,
      [clientId, record.developmentId, record.supplierId, primary.costCodeKey,
        buildContractOrderKey(record.developmentId, record.supplierId, po.poNumber), record.supplierLabel || null,
        record.developmentRow?.job_number || null, record.developmentRow?.development_name || null,
        JSON.stringify({ materialisationSource: 'contract-approval' }), text(actor) || null, po.poNumber]
    );
    pkg = inserted.rows[0];
  }

  await setWriteMarker(db, 'approval');
  await db.query(
    `INSERT INTO package_contract_memberships
       (client_id, package_id, po_number, role, join_reason, terms_version_id, order_net_value, approved_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [clientId, pkg.id, po.poNumber, role, role === 'joined' ? intent.join_reason : null, termsVersionId, committedPence / 100, text(actor)]
  );
  for (const line of lines) {
    await db.query(
      `INSERT INTO package_order_lines
         (client_id, package_id, po_number, line_number, line_kind, cost_code_id, cost_code_snapshot, cost_code_key, description, net_value)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [clientId, pkg.id, po.poNumber, line.lineNumber, line.lineKind, line.costCodeId, line.costCodeSnapshot, line.costCodeKey, line.description, line.pence / 100]
    );
  }
  await db.query(
    `INSERT INTO package_purchase_orders (package_id, client_id, po_number) VALUES ($1, $2, $3)`,
    [pkg.id, clientId, po.poNumber]
  );
  await setWriteMarker(db, '');
  return { packageId: pkg.id, orderKey: pkg.order_key, role, identityBasis: PACKAGE_MODES.contract, governingPoNumber: pkg.governing_po_number, termsVersionId };
}

// Governed cancellation of a membership (e.g. a cancelled governing order). The package is
// never rekeyed and frozen lines remain as history; a replacement order joins as a new
// membership. Commitment changes only through the governed VO/omission route.
async function cancelContractMembership(db, clientId, poNumber, { actor, reason }) {
  if (!text(actor) || !text(reason)) throw contractError(400, 'An actor and reason are required to cancel a contractual membership.', 'cancel-reason-required');
  const { rows } = await db.query(
    `UPDATE package_contract_memberships
        SET state = 'cancelled', cancelled_by = $3, cancelled_at = NOW(), cancellation_reason = $4
      WHERE client_id = $1 AND po_number = $2 AND state = 'active'
      RETURNING package_id, role, state`,
    [clientId, poNumber, text(actor), text(reason)]
  );
  if (!rows[0]) throw contractError(409, 'Only an active contractual membership can be cancelled.', 'membership-not-active');
  return rows[0];
}

// ---------------------------------------------------------------- read model

// Contract facts for a tenant's orders: membership and frozen lines keyed by PO number.
async function loadContractFacts(db, clientId, { developmentId = null } = {}) {
  const params = [clientId];
  const filter = developmentId ? (params.push(String(developmentId)), 'AND p.development_id::text = $2') : '';
  const memberships = await db.query(
    `SELECT m.po_number, m.role, m.state, m.package_id, m.terms_version_id, m.order_net_value,
            p.order_key, p.cost_code, p.governing_po_number, p.development_id, p.supplier_id, p.contract_account_state
       FROM package_contract_memberships m JOIN packages p ON p.id = m.package_id AND p.client_id = m.client_id
      WHERE m.client_id = $1 ${filter}`,
    params
  );
  const lines = await db.query(
    `SELECT l.po_number, l.line_number, l.line_kind, l.cost_code_id, l.cost_code_snapshot, l.cost_code_key, l.description, l.net_value
       FROM package_order_lines l JOIN packages p ON p.id = l.package_id AND p.client_id = l.client_id
      WHERE l.client_id = $1 ${filter} ORDER BY l.po_number, l.line_number`,
    params
  );
  const byPo = new Map();
  for (const row of memberships.rows) {
    byPo.set(row.po_number, {
      packageId: row.package_id, orderKey: row.order_key, role: row.role, state: row.state,
      governingPoNumber: row.governing_po_number, packageCostCode: row.cost_code,
      termsVersionId: row.terms_version_id, orderNetValue: Number(row.order_net_value), lines: [], descriptiveLines: [],
    });
  }
  // Financial lines feed commitment attribution; descriptive notes are carried separately
  // as evidence, by their persisted classification.
  for (const row of lines.rows) {
    const fact = byPo.get(row.po_number);
    if (!fact) continue;
    const line = {
      lineNumber: row.line_number, lineKind: row.line_kind, costCodeId: row.cost_code_id, costCode: row.cost_code_snapshot,
      costCodeKey: row.cost_code_key, description: row.description, netValue: Number(row.net_value),
    };
    if (row.line_kind === LINE_KINDS.descriptive) fact.descriptiveLines.push(line);
    else fact.lines.push(line);
  }
  return byPo;
}

// PO-001 Slice 7A: the authoritative contractual-package view of purchase orders for API readers.
// A stored order document may carry a contractPackage object written at approval; readers never
// rely on it. The persisted membership is the only authority: it is attached here (overwriting any
// stored value) and an order without a membership carries none, so a client can group orders by
// governing order without reconstructing identity from supplier or cost code. The submission
// intent (new account or a deliberate join request) is attached for orders not yet approved.
async function attachContractPackageAuthority(db, clientId, pos = []) {
  if (!Array.isArray(pos) || !pos.length) return pos;
  const numbers = pos.map((po) => String(po?.poNumber || '')).filter(Boolean);
  if (!numbers.length) return pos;
  const [memberships, intents] = await Promise.all([
    db.query(
      `SELECT m.po_number, m.role, m.state, m.package_id, m.join_reason, p.order_key, p.governing_po_number, p.contract_account_state,
              (SELECT COUNT(DISTINCT l.cost_code_id) FROM package_order_lines l
                 JOIN package_contract_memberships am ON am.client_id = l.client_id AND am.po_number = l.po_number AND am.state = 'active'
                WHERE l.client_id = m.client_id AND l.package_id = m.package_id AND l.line_kind = 'financial') account_cost_code_count
         FROM package_contract_memberships m JOIN packages p ON p.id = m.package_id AND p.client_id = m.client_id
        WHERE m.client_id = $1 AND m.po_number = ANY($2::text[])`,
      [clientId, numbers]
    ),
    db.query(
      `SELECT i.po_number, i.intended_mode, i.join_package_id, i.join_reason, p.order_key join_order_key, p.governing_po_number join_governing_po_number
         FROM purchase_order_package_intents i
         LEFT JOIN packages p ON p.client_id = i.client_id AND p.id = i.join_package_id
        WHERE i.client_id = $1 AND i.po_number = ANY($2::text[])`,
      [clientId, numbers]
    ),
  ]);
  const byPo = new Map(memberships.rows.map((row) => [row.po_number, row]));
  const intentByPo = new Map(intents.rows.map((row) => [row.po_number, row]));
  for (const po of pos) {
    if (!po || typeof po !== 'object') continue;
    const row = byPo.get(String(po.poNumber || ''));
    if (row) {
      po.contractPackage = {
        authority: 'membership', identityBasis: PACKAGE_MODES.contract, packageId: row.package_id, orderKey: row.order_key,
        role: row.role, state: row.state, governingPoNumber: row.governing_po_number, accountState: row.contract_account_state,
        joinReason: row.join_reason || null, accountCostCodeCount: Number(row.account_cost_code_count) || 0,
      };
    } else {
      delete po.contractPackage;
    }
    const intent = intentByPo.get(String(po.poNumber || ''));
    if (intent) {
      po.packageIntent = {
        mode: intent.intended_mode,
        joinPackageId: intent.join_package_id || null,
        joinOrderKey: intent.join_order_key || null,
        joinGoverningPoNumber: intent.join_governing_po_number || null,
        joinReason: intent.join_reason || null,
      };
    } else {
      delete po.packageIntent;
    }
  }
  return pos;
}

async function hasContractPackageRecord(db, clientId, poNumber) {
  const { rows } = await db.query(
    `SELECT 1 FROM package_contract_memberships WHERE client_id = $1 AND po_number = $2
     UNION ALL
     SELECT 1 FROM purchase_order_package_intents WHERE client_id = $1 AND po_number = $2 AND intended_mode = 'contract'
     LIMIT 1`,
    [clientId, poNumber]
  );
  return rows.length > 0;
}

// ---------------------------------------------------------------- governed activation (Slice 7B)

// The attributable actor is derived only from the authenticated principal; nothing in the
// request body can name or impersonate the actor.
function activationActor(auth) {
  const name = text(auth?.displayName) || text(auth?.email) || 'user';
  return `${name} (user ${auth.userId}${auth.roleKey ? `, role ${auth.roleKey}` : ''})`;
}

async function listActivationHistory(db, clientId, { limit = 50 } = {}) {
  const { rows } = await db.query(
    `SELECT id, enabled, actor, reason, recorded_at FROM package_contract_activation_events
      WHERE client_id = $1 ORDER BY id DESC LIMIT $2`,
    [clientId, Math.max(1, Math.min(200, Number(limit) || 50))]
  );
  return rows.map((row) => ({ eventId: Number(row.id), enabled: row.enabled === true, actor: row.actor, reason: row.reason, recordedAt: row.recorded_at }));
}

// Activate or suspend contractual subcontract accounts for the authenticated tenant. The
// route enforces company_settings.manage; this service re-checks the tenant and the
// principal, requires a reason, and refuses a change that would not change the state (so the
// history records only genuine transitions). Suspension never touches existing records.
async function changeActivation(pool, auth, input = {}) {
  if (!auth?.userId || !auth?.clientId) throw contractError(401, 'Authentication is required to change contractual subcontract accounts.', 'activation-unauthenticated');
  const enabled = input?.enabled;
  if (typeof enabled !== 'boolean') throw contractError(400, 'Choose whether contractual subcontract accounts are enabled (true) or suspended (false).', 'activation-invalid');
  const reason = text(input?.reason);
  if (!reason) throw contractError(400, 'Give a reason for activating or suspending contractual subcontract accounts.', 'activation-reason-required');
  const clientId = auth.clientId;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [activationLockKey(clientId)]);
    const current = await getActivation(client, clientId);
    if (current.enabled === enabled) {
      throw contractError(409, enabled ? 'Contractual subcontract accounts are already enabled. Nothing has been recorded.' : 'Contractual subcontract accounts are already suspended. Nothing has been recorded.', 'activation-unchanged');
    }
    const recorded = await recordActivation(client, clientId, { enabled, actor: activationActor(auth), reason });
    await client.query('COMMIT');
    return { enabled, eventId: recorded.eventId, history: await listActivationHistory(pool, clientId) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  PACKAGE_MODES,
  LINE_KINDS,
  classifyOrderLine,
  buildContractOrderKey,
  getActivation,
  recordActivation,
  changeActivation,
  listActivationHistory,
  recordSubmissionIntent,
  loadIntent,
  approveContractPackage,
  cancelContractMembership,
  loadContractFacts,
  hasContractPackageRecord,
  attachContractPackageAuthority,
  freezeOrderLines,
};
