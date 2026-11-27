// Allocate within the caller's transaction. The instruction reserves its reference
// before any document is rendered; manual notices use the same tenant lock.
async function allocateNoticeReference(db, clientId, packageId, certificateNumber, type, poReference, requestedReference) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`payment-notice-reference:${clientId}`]);
  if (!poReference) {
    const row = (await db.query(`SELECT po.po_number FROM package_purchase_orders ppo
      JOIN purchase_orders po ON po.client_id=ppo.client_id AND po.po_number=ppo.po_number
      WHERE ppo.client_id=$1 AND ppo.package_id=$2 ORDER BY po.po_number LIMIT 1`, [clientId, packageId])).rows[0];
    poReference = row?.po_number;
  }
  if (!Number.isInteger(Number(certificateNumber)) || Number(certificateNumber) < 1)
    throw Object.assign(new Error('A certificate number is required for notice numbering.'), {status:409});
  // Preserve the existing manual route for legacy certificates without a PO link.
  const order = String(poReference || '').trim();
  const base = `${type === 'pay_less_notice' ? 'PLN' : 'PN'}-${order ? `${order}-` : ''}${String(certificateNumber).padStart(2, '0')}`;
  const rows = (await db.query(`SELECT notice_reference reference FROM package_payment_notices WHERE client_id=$1
    UNION ALL SELECT authority->>'commercialReference' FROM payment_notice_instructions WHERE client_id=$1`, [clientId])).rows;
  const used = new Set(rows.map(row => row.reference));
  if (String(requestedReference || '').trim()) {
    const requested = String(requestedReference).trim();
    if (used.has(requested)) throw Object.assign(new Error('Notice reference is already used or reserved by an authorised instruction.'), {status:409});
    return requested;
  }
  let reference = base;
  for (let revision = 2; used.has(reference); revision++) reference = `${base}-R${String(revision).padStart(2, '0')}`;
  return reference;
}
module.exports = {allocateNoticeReference};
