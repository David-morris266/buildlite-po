// Canonical Cost Code identity shared by Variation Order and Variation Account controls.
// Package and PO cost-code references can hold the full picker label ("5571 — External Works"),
// while Cost Code Master holds the bare code ("5571"). Identity uses the same key rule as CVR.
const { normalizeCostCodeKey } = require('./costCodeClassificationValidation');

function costCodeKey(value) {
  return normalizeCostCodeKey(value).toLowerCase();
}

function sameCostCodeIdentity(left, right) {
  const a = costCodeKey(left), b = costCodeKey(right);
  return Boolean(a) && a === b;
}

// Read-only. Resolves a reference to exactly one active tenant Cost Code Master record.
async function resolveCanonicalCostCode(db, clientId, reference) {
  const raw = String(reference || '').trim();
  const key = costCodeKey(raw);
  const code = normalizeCostCodeKey(raw);
  if (!key) return { state: 'blank', reference: raw, key, message: 'No package cost code is recorded for this Variation Order. Correct the subcontract package cost code before submitting.' };
  const { rows } = await db.query(
    `SELECT id, code, COALESCE(description, element, '') description, is_active
       FROM cost_codes
      WHERE client_id=$1 AND lower(regexp_replace(code, '\\s', '', 'g'))=$2
      ORDER BY id`,
    [clientId, key]
  );
  const active = rows.filter((row) => row.is_active === true);
  if (active.length === 1) {
    const row = active[0];
    return { state: 'resolved', reference: raw, key, id: row.id, code: row.code, description: row.description };
  }
  if (active.length > 1) {
    return { state: 'ambiguous', reference: raw, key, message: `Package cost code ${code} matches more than one active Company Cost Code. A Cost Code administrator must resolve the duplicate in Company Cost Codes; this draft is retained and can then be submitted without re-entry.` };
  }
  if (rows.length) {
    return { state: 'inactive', reference: raw, key, message: `Package cost code ${code} is inactive in Company Cost Codes. A Cost Code administrator must reactivate it; this draft is retained and can then be submitted without re-entry.` };
  }
  return { state: 'missing', reference: raw, key, message: `Package cost code ${code} is not in Company Cost Codes. A Cost Code administrator must add it; this draft is retained and can then be submitted without re-entry.` };
}

module.exports = { costCodeKey, sameCostCodeIdentity, resolveCanonicalCostCode };
