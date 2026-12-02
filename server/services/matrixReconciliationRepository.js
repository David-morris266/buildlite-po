/**
 * PO-001 Slice 4 — per-code matrix/order reconciliation and deliberate variance acceptance
 * for contractual packages (design addendum §5, MAT-002 approach).
 *
 * Reconciliation compares matrix contract value with the package's frozen approved order
 * lines, per cost code and in total. A code with a variance blocks submission of
 * certificates carrying progress on that code until the QS deliberately accepts the
 * variance with a reason. Acceptance is append-only evidence bound to the exact matrix
 * version and order-line set; any later change to either needs a fresh acceptance.
 *
 * Acceptance never changes commitment, budget or forecast and confers no authority: ordered
 * certification per code stays bounded by that code's formal order-line scope.
 */

const { pool, query } = require("../db");
const { isValidPackageUuid } = require("./orderMatrixConstants");
const {
  isMixedMatrix,
  indexMixedMatrixCells,
  reconcileMatrix,
} = require("./measuredValuation");
const { indexMatrixCells } = require("./paymentCertificateCellIdentity");

const MAX_REASON_LENGTH = 500;

function run(db, text, params) {
  return db ? db.query(text, params) : query(text, params);
}

async function loadPackageContractLines(db, clientId, packageId) {
  const { rows } = await run(db,
    `SELECT po_number, line_number, line_kind, cost_code_id, cost_code_snapshot, cost_code_key, description, net_value
       FROM package_order_lines
      WHERE client_id = $1 AND package_id = $2
      ORDER BY po_number, line_number`,
    [clientId, packageId]);
  return rows.map((row) => ({
    poNumber: row.po_number,
    lineNumber: row.line_number,
    lineKind: row.line_kind,
    costCodeId: row.cost_code_id,
    costCode: row.cost_code_snapshot,
    costCodeKey: row.cost_code_key,
    description: row.description,
    netValue: Number(row.net_value),
  }));
}

async function loadAcceptances(db, clientId, packageId) {
  const { rows } = await run(db,
    `SELECT * FROM package_matrix_variance_acceptances
      WHERE client_id = $1 AND package_id = $2
      ORDER BY accepted_at, id`,
    [clientId, packageId]);
  return rows.map((row) => ({
    id: String(row.id),
    matrixId: row.matrix_id,
    matrixVersion: row.matrix_version,
    orderLineFingerprint: row.order_line_fingerprint,
    costCodeId: row.cost_code_id,
    costCodeKey: row.cost_code_key,
    variance: Number(row.variance),
    reason: row.reason,
    acceptedBy: row.accepted_by,
    acceptedAt: row.accepted_at instanceof Date ? row.accepted_at.toISOString() : row.accepted_at,
  }));
}

/**
 * Valuation context for a package: null for legacy packages (unchanged behaviour);
 * frozen order lines and acceptances for contractual packages.
 */
async function loadValuationContext(db, clientId, pkgRow) {
  if (!pkgRow || pkgRow.identity_basis !== "contract") return null;
  return {
    contract: true,
    contractLines: await loadPackageContractLines(db, clientId, pkgRow.id),
    acceptances: await loadAcceptances(db, clientId, pkgRow.id),
  };
}

function indexForReconciliation(matrix) {
  return isMixedMatrix(matrix) ? indexMixedMatrixCells(matrix) : indexMatrixCells(matrix);
}

function reconcileForContext(matrix, context) {
  if (!matrix || !context?.contract) return null;
  const indexed = indexForReconciliation(matrix);
  if (!indexed.ok) return { ok: false, errors: indexed.errors };
  return {
    ok: true,
    reconciliation: reconcileMatrix({
      cells: indexed.cells,
      contractLines: context.contractLines,
      matrixId: matrix.id,
      matrixVersion: matrix.version,
      acceptances: context.acceptances,
    }),
  };
}

async function loadPackageAndMatrix(db, clientId, packageId, { forUpdate = false } = {}) {
  const pkg = (await run(db, `SELECT * FROM packages WHERE id = $1 AND client_id = $2${forUpdate ? " FOR NO KEY UPDATE" : ""}`, [packageId, clientId])).rows[0] || null;
  if (!pkg) return { pkg: null, matrix: null };
  const row = (await run(db, `SELECT * FROM package_order_matrices WHERE client_id = $1 AND package_id = $2${forUpdate ? " FOR UPDATE" : ""}`, [clientId, packageId])).rows[0] || null;
  const payload = row?.payload && typeof row.payload === "object" ? row.payload : {};
  const matrix = row ? { ...payload, id: row.id, layout: row.layout, version: row.version } : null;
  return { pkg, matrix };
}

async function getMatrixReconciliation(clientId, packageId) {
  if (!isValidPackageUuid(packageId)) return { ok: false, status: 400, message: "packageId must be a valid UUID." };
  const { pkg, matrix } = await loadPackageAndMatrix(null, clientId, packageId);
  if (!pkg) return { ok: false, status: 404, message: "Package not found." };
  if (pkg.identity_basis !== "contract") {
    return { ok: false, status: 409, reason: "not-contract-package", message: "Per-code matrix reconciliation applies to contractual packages only." };
  }
  if (!matrix) return { ok: false, status: 404, message: "Order matrix not found." };
  const result = reconcileForContext(matrix, await loadValuationContext(null, clientId, pkg));
  if (!result.ok) return { ok: false, status: 409, message: result.errors.join(" ") };
  return { ok: true, status: 200, reconciliation: result.reconciliation };
}

async function acceptMatrixVariance(clientId, packageId, body = {}, { auth = null } = {}) {
  require("../auth/authorization").assertServicePermission(auth, require("../auth/permissions").PERMISSIONS.APPLICATION_RECORD);
  if (!isValidPackageUuid(packageId)) return { ok: false, status: 400, message: "packageId must be a valid UUID." };
  const reason = String(body.reason ?? "").trim();
  if (!reason) return { ok: false, status: 400, message: "A reason is required to accept a matrix variance." };
  if (reason.length > MAX_REASON_LENGTH) return { ok: false, status: 400, message: `The reason cannot exceed ${MAX_REASON_LENGTH} characters.` };
  const costCodeKey = String(body.costCodeKey ?? "").trim().toLowerCase();
  if (!costCodeKey) return { ok: false, status: 400, message: "costCodeKey is required." };

  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    // Lock the package, then the matrix, so the evidence accepted is the evidence current.
    const { pkg, matrix } = await loadPackageAndMatrix(db, clientId, packageId, { forUpdate: true });
    if (!pkg) { await db.query("ROLLBACK"); return { ok: false, status: 404, message: "Package not found." }; }
    if (pkg.identity_basis !== "contract") {
      await db.query("ROLLBACK");
      return { ok: false, status: 409, reason: "not-contract-package", message: "Per-code matrix reconciliation applies to contractual packages only." };
    }
    if (!matrix) { await db.query("ROLLBACK"); return { ok: false, status: 404, message: "Order matrix not found." }; }
    const result = reconcileForContext(matrix, await loadValuationContext(db, clientId, pkg));
    if (!result.ok) { await db.query("ROLLBACK"); return { ok: false, status: 409, message: result.errors.join(" ") }; }
    const { reconciliation } = result;
    if (Number(body.matrixVersion) !== Number(matrix.version) || String(body.orderLineFingerprint || "") !== reconciliation.orderLineFingerprint) {
      await db.query("ROLLBACK");
      return { ok: false, status: 409, reason: "stale-reconciliation", message: "The matrix or order lines have changed. Review the current reconciliation before accepting.", reconciliation };
    }
    const code = reconciliation.codes.find((row) => row.costCodeKey === costCodeKey);
    if (!code) { await db.query("ROLLBACK"); return { ok: false, status: 409, message: `Cost code ${costCodeKey} is not on the approved order.`, reconciliation }; }
    if (code.status === "reconciled") { await db.query("ROLLBACK"); return { ok: false, status: 409, message: "This cost code has no variance to accept.", reconciliation }; }
    if (code.status === "accepted") { await db.query("ROLLBACK"); return { ok: true, status: 200, replayed: true, reconciliation }; }
    if (body.variance != null && Math.round(Number(body.variance) * 100) !== Math.round(code.variance * 100)) {
      await db.query("ROLLBACK");
      return { ok: false, status: 409, reason: "stale-reconciliation", message: "The variance has changed. Review the current reconciliation before accepting.", reconciliation };
    }
    await db.query(
      `INSERT INTO package_matrix_variance_acceptances (
         client_id, package_id, matrix_id, matrix_version, order_line_fingerprint, cost_code_id, cost_code_key,
         cost_code_snapshot, matrix_value, order_value, variance, reason, accepted_by, accepted_by_user_id, accepted_by_membership_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [clientId, packageId, matrix.id, matrix.version, reconciliation.orderLineFingerprint, code.costCodeId, code.costCodeKey,
        code.costCodeSnapshot, code.matrixValue, code.orderValue, code.variance, reason,
        auth?.displayName || null, auth?.userId ? String(auth.userId) : null, auth?.membershipId ? String(auth.membershipId) : null]
    );
    const after = reconcileForContext(matrix, await loadValuationContext(db, clientId, pkg));
    await db.query("COMMIT");
    return { ok: true, status: 201, reconciliation: after.reconciliation };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

/**
 * Submission gate: every cost code carrying non-zero ordered movement on this certificate
 * must be reconciled or carry a current acceptance. Codes without movement do not block.
 */
function reconciliationBlockers(reconciliation, cells = []) {
  if (!reconciliation) return [];
  const moving = new Set(cells.filter((cell) => cell.costCodeKey && Math.round(Number(cell.thisCertificateValue || 0) * 100) !== 0).map((cell) => cell.costCodeKey));
  return reconciliation.codes
    .filter((code) => code.status === "variance" && moving.has(code.costCodeKey))
    .map((code) => `Cost code ${code.costCodeSnapshot}: the matrix (${code.matrixValue.toFixed(2)}) differs from the approved order (${code.orderValue.toFixed(2)}) by ${code.variance.toFixed(2)}. Reconcile the matrix or accept the variance with a reason before submitting progress on this code.`);
}

module.exports = {
  loadPackageContractLines,
  loadAcceptances,
  loadValuationContext,
  reconcileForContext,
  getMatrixReconciliation,
  acceptMatrixVariance,
  reconciliationBlockers,
};
