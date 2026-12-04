'use strict';

// PO-001 Slice 7B: governed recovery attribution on contractual subcontract accounts.
//
// A recovery (contra-charge deduction) on a multi-code contractual account must be attributed
// to a canonical cost code by a deliberate QS selection, and that code must be one of the
// account's own governed codes:
//   - a frozen financial order line of any approved order on the account (all memberships,
//     so a cancelled order's codes remain valid history); or
//   - a governed Variation Account allocation line on the account (migration 078 cost_code_id).
// The package display code is never assumed. A single-code or legacy package keeps its
// established behaviour (the one package code is the governed code).

// Product Owner decisions B and C (3 December 2026): on a multi-code contractual account every
// Commercial Event needs a deliberate governed cost-code selection before it is submitted for
// approval (a Draft may stay incomplete). Recoveries use the account's own codes; other events use
// the development's established codes (the existing Slice 7A eligibility rule), so legitimate
// expenditure on another established development code is not refused. Approval re-checks it, so
// an approved event is never financially unattributed. Single-code and legacy packages keep their
// established behaviour.
const { establishedCodes } = require('./developmentEstablishedCostCodes');

const text = (value) => String(value ?? '').trim();
const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text(value));
const labelOf = (row) => [row.code, row.trade, row.element || row.sub_heading].map(text).filter(Boolean).join(' — ');

async function accountCostCodes(db, clientId, packageId) {
  const none = { contract: false, multiCode: false, codes: [] };
  if (!isUuid(packageId)) return none;
  const pkg = (await db.query('SELECT identity_basis, cost_code FROM packages WHERE client_id=$1 AND id=$2', [clientId, packageId])).rows[0];
  if (!pkg || pkg.identity_basis !== 'contract') return { ...none, displayCode: pkg?.cost_code || null };
  const { rows } = await db.query(
    `SELECT c.id, c.code, c.trade, c.element, c.sub_heading, c.is_active, bool_or(x.order_line) order_line
       FROM (SELECT cost_code_id, true order_line FROM package_order_lines
              WHERE client_id=$1 AND package_id=$2 AND line_kind='financial' AND cost_code_id IS NOT NULL
             UNION ALL
             SELECT cost_code_id, false FROM package_variation_account_items
              WHERE client_id=$1 AND package_id=$2 AND cost_code_id IS NOT NULL) x
       JOIN cost_codes c ON c.client_id=$1 AND c.id=x.cost_code_id
      GROUP BY c.id, c.code, c.trade, c.element, c.sub_heading, c.is_active
      ORDER BY c.code`,
    [clientId, packageId]
  );
  const codes = rows.map((row) => ({ costCodeId: row.id, code: row.code, label: labelOf(row), active: row.is_active !== false, orderLine: row.order_line === true }))
    .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  // Multi-code exactly as certificate attribution decides it: more than one order-line code.
  const multiCode = codes.filter((code) => code.orderLine).length > 1;
  return { contract: true, multiCode, codes, displayCode: pkg.cost_code || null };
}

// Refusal (or null) for an explicit selection on a multi-code account. Selection records carry
// the canonical id (commercialEventRepository.selectionRecord).
function selectionOutsideAccount(account, selection) {
  if (!account?.multiCode || selection?.provenance !== 'explicit' || !selection.costCodeId) return null;
  if (account.codes.some((code) => String(code.costCodeId) === String(selection.costCodeId))) return null;
  const listed = account.codes.filter((code) => code.active).map((code) => code.label || code.code).join('; ');
  return {
    ok: false,
    status: 409,
    code: 'recovery-cost-code-outside-account',
    message: `Cost code ${selection.costCodeKey || ''} is not one of this subcontract account's cost codes. Select one of: ${listed}. Nothing has been saved.`.replace('code  is', 'code is'),
  };
}

// Refusal (or null) for an explicit non-recovery selection on a multi-code account: the code must
// be established in the development (budget line, CVR membership or an approved order code).
async function selectionOutsideDevelopment(db, clientId, developmentId, account, selection) {
  if (!account?.multiCode || selection?.provenance !== 'explicit' || !selection.costCodeId) return null;
  const codes = await establishedCodes(db, clientId, developmentId);
  if (codes.some((code) => String(code.costCodeId) === String(selection.costCodeId))) return null;
  return {
    ok: false,
    status: 409,
    code: 'commercial-event-cost-code-not-established',
    message: `Cost code ${selection.costCodeKey || ''} is not established in this development. Select one of the development's cost codes, or add the code to the development through governed cost-code onboarding first. Nothing has been saved.`.replace('code  is', 'code is'),
  };
}

// The submission (and approval) gate. `event` is the stored Commercial Event read model.
async function attributionRefusal(db, clientId, event, { stage = 'submit', isRecovery = false } = {}) {
  const account = await accountCostCodes(db, clientId, event?.packageUuid);
  if (!account.multiCode) return null;
  const selection = event?.costCodeSelection;
  const explicit = selection?.provenance === 'explicit' && Boolean(selection.costCodeId) && Boolean(text(event?.costCode));
  const action = stage === 'approve' ? 'approved' : 'submitted for approval';
  if (!explicit) {
    return {
      ok: false,
      status: 409,
      code: 'commercial-event-cost-code-required',
      message: isRecovery
        ? `This recovery is on a multi-code subcontract account and has no selected cost code, so it cannot be ${action}. Edit the Draft and select the recovery cost code from this account's codes. Nothing has changed.`
        : `This Commercial Event is on a multi-code subcontract account and has no selected cost code, so it cannot be ${action}. Edit the Draft and select the development cost code it belongs to. Nothing has changed.`,
    };
  }
  return isRecovery
    ? selectionOutsideAccount(account, selection)
    : selectionOutsideDevelopment(db, clientId, event.developmentId, account, selection);
}

// PO-001 Slice 7B presentation: a multi-code account is never labelled with its one display code
// (queues, document headers). It uses the established account wording ("spanning N cost codes"),
// with the per-code breakdown kept where it is shown. Single-code and legacy keep the display code.
function accountCodePresentation(account, displayCode) {
  if (!account?.multiCode) return displayCode || '';
  const codes = account.codes.map((code) => code.code);
  return `Subcontract account spanning ${codes.length} cost codes: ${codes.join(', ')}`;
}

async function packageCodePresentation(db, clientId, packageId, displayCode) {
  return accountCodePresentation(await accountCostCodes(db, clientId, packageId), displayCode);
}

module.exports = { accountCostCodes, selectionOutsideAccount, selectionOutsideDevelopment, attributionRefusal, accountCodePresentation, packageCodePresentation };
