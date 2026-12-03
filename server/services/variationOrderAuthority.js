const APPROVED_EVENT_STATUSES = new Set(["approved", "includedInCertificate", "closed"]);
const PENDING_EVENT_STATUSES = new Set(["draft", "submitted"]);

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 100) / 100 : 0;
}

function isQualifyingContractEvent(event) {
  return APPROVED_EVENT_STATUSES.has(event?.status)
    && event?.relationshipType !== "recovery"
    && event?.relationship_type !== "recovery"
    && event?.eventType !== "budgetTransfer"
    && event?.event_type !== "budgetTransfer"
    && event?.financialTreatment !== "recoverableDeduction"
    && event?.financial_treatment !== "recoverableDeduction";
}

function voValue(vo) {
  if (vo?.signedValue != null) return money(vo.signedValue);
  return money((vo?.lines || []).reduce((sum, line) => sum + Number(line.netValue ?? line.net_value ?? 0), 0));
}

function sourceIds(vo) {
  return new Set((vo?.sourceCommercialEvents || vo?.source_commercial_events || [])
    .map((source) => String(source.commercialEventId ?? source.commercial_event_id ?? source.id ?? ""))
    .filter(Boolean));
}

function buildContractAuthority({ originalOrderValue = 0, events = [], variationOrders = [] } = {}) {
  const issuedAll = (variationOrders || []).filter((vo) => vo?.status === "issued");
  // Superseding instructions replace their predecessor. Reversals are signed
  // instructions and must remain beside the original so they net exactly once.
  const displaced = new Set(issuedAll.map(vo => vo.supersedesId || vo.supersedes_id).filter(Boolean).map(String));
  const issued = issuedAll.filter(vo => !displaced.has(String(vo.id)));
  const supersededEventIds = new Set();
  for (const vo of issued) for (const id of sourceIds(vo)) supersededEventIds.add(id);

  const approvedUninstructedEvents = (events || []).filter((event) =>
    isQualifyingContractEvent(event) && !supersededEventIds.has(String(event.id))
  );
  const approvedUninstructedValue = money(approvedUninstructedEvents.reduce(
    (sum, event) => sum + Number(event.value || 0), 0
  ));
  const issuedVariationOrderValue = money(issued.reduce((sum, vo) => sum + voValue(vo), 0));
  const pendingEventValue = money((events || []).filter((event) =>
    PENDING_EVENT_STATUSES.has(event?.status) && event?.relationshipType !== "recovery"
  ).reduce((sum, event) => sum + Number(event.value || 0), 0));
  const originalOrder = money(originalOrderValue);

  const authority = {
    originalOrder,
    approvedUninstructedValue,
    issuedVariationOrderValue,
    pendingEventValue,
    currentContract: money(originalOrder + approvedUninstructedValue + issuedVariationOrderValue),
    supersededCommercialEventIds: [...supersededEventIds],
    issuedVariationOrderCount: issued.length,
  };
  // The exact facts behind currentContract, for source-level cost-code attribution.
  // Non-enumerable so serialised provenance (package API responses) is unchanged.
  Object.defineProperties(authority, {
    qualifyingEvents: { value: approvedUninstructedEvents, enumerable: false },
    issuedVariationOrders: { value: issued, enumerable: false },
  });
  return authority;
}

function buildVariationOrderCertificationReadiness({ status, value, historicCertified = 0, lineCount = 1 } = {}) {
  const authority = money(value);
  const certified = money(historicCertified);
  const sameDirection = authority === 0 || certified === 0 || Math.sign(authority) === Math.sign(certified);
  const excess = sameDirection ? Math.max(0, Math.abs(certified) - Math.abs(authority)) : Math.abs(certified);
  const remainingMagnitude = Math.max(0, Math.abs(authority) - (sameDirection ? Math.abs(certified) : 0));
  const remaining = money(Math.sign(authority || 1) * remainingMagnitude);
  return {
    isIssuedAuthority: status === "issued",
    certifiable: status === "issued" && lineCount === 1 && remainingMagnitude > 0,
    authorityValue: authority,
    historicCertifiedValue: certified,
    remainingCertifiableValue: status === "issued" ? remaining : 0,
    overCertifiedAmount: money(excess),
    exception: excess > 0 ? `£${money(excess).toFixed(2)} certified above Issued Variation Order authority.` : null,
    readinessReason: status !== "issued"
      ? "Only Issued Variation Orders are formal certificate authority."
      : lineCount !== 1
        ? "Multi-line Variation Order certification requires typed line allocation."
        : remainingMagnitude === 0 ? "No certifiable balance remains." : null,
  };
}

async function listVariationOrderAuthorityFacts(db, clientId, { developmentId = null, packageIds = null } = {}) {
  const params = [clientId];
  const clauses = ["vo.client_id=$1"];
  if (developmentId) { params.push(developmentId); clauses.push(`vo.development_id=$${params.length}`); }
  if (packageIds) { params.push(packageIds); clauses.push(`vo.package_id=ANY($${params.length}::uuid[])`); }
  const { rows } = await db.query(
    `SELECT vo.id, vo.package_id, vo.order_key, vo.source_po_number,
            vo.variation_order_number, vo.reference, vo.description, vo.status,
            vo.supersedes_id, vo.reverses_id, vo.approved_at, vo.approved_by,
            vo.issued_at, vo.issued_by, vo.created_at, vo.created_by,
            COALESCE((SELECT SUM(lines.net_value) FROM variation_order_lines lines
                       WHERE lines.client_id=vo.client_id AND lines.variation_order_id=vo.id),0)::float AS signed_value,
            COALESCE((SELECT array_agg(links.commercial_event_id) FROM variation_order_commercial_events links
                       WHERE links.client_id=vo.client_id AND links.variation_order_id=vo.id), '{}') AS source_event_ids,
            COALESCE((SELECT json_agg(json_build_object('id',lines.id,'lineNumber',lines.line_number,'costCodeId',lines.cost_code_id,
                       'costCode',lines.cost_code,'description',lines.description,'netValue',lines.net_value) ORDER BY lines.line_number)
                        FROM variation_order_lines lines
                       WHERE lines.client_id=vo.client_id AND lines.variation_order_id=vo.id), '[]'::json) AS line_facts
       FROM variation_orders vo
      WHERE ${clauses.join(" AND ")}`, params
  );
  return rows.map((row) => ({
    id: row.id, packageId: row.package_id, orderKey: row.order_key,
    sourcePoNumber: row.source_po_number, variationOrderNumber: row.variation_order_number,
    displayReference: `${row.source_po_number}/${row.variation_order_number}`,
    reference: row.reference, description: row.description, status: row.status,
    supersedesId: row.supersedes_id, reversesId: row.reverses_id,
    approvedAt: row.approved_at, approvedBy: row.approved_by,
    issuedAt: row.issued_at, issuedBy: row.issued_by,
    createdAt: row.created_at, createdBy: row.created_by,
    signedValue: money(row.signed_value),
    sourceCommercialEvents: (row.source_event_ids || []).map((id) => ({ commercialEventId: id })),
    // PO-001 Slice 6: each VO line with its canonical code identity, so commitment on a
    // contractual package is attributed by line (costCodeAttribution) rather than unattributed.
    lines: (row.line_facts || []).map((line) => ({ ...line, netValue: money(line.netValue) })),
  }));
}

async function listContractEventFacts(db, clientId, { developmentId = null, packageIds = null, includeForecastEvidence = false } = {}) {
  const params = [clientId];
  const clauses = ["client_id=$1"];
  if (developmentId) { params.push(developmentId); clauses.push(`development_id=$${params.length}`); }
  if (packageIds) { params.push(packageIds); clauses.push(`package_id=ANY($${params.length}::uuid[])`); }
  const { rows } = await db.query(
    `SELECT id, package_id, order_key, status, event_type, relationship_type, financial_treatment, value::float AS value${includeForecastEvidence ? ',cost_code,expected_treatment,expected_amount' : ''}
       FROM commercial_events WHERE ${clauses.join(" AND ")}`, params
  );
  return rows.map((row) => ({
    id: row.id, packageUuid: row.package_id, orderKey: row.order_key, packageId: row.order_key,
    status: row.status, eventType: row.event_type, relationshipType: row.relationship_type,
    financialTreatment: row.financial_treatment, value: money(row.value),
    ...(includeForecastEvidence?{costCode:row.cost_code,expectedTreatment:row.expected_treatment||'default',expectedAmount:row.expected_amount==null?null:Number(row.expected_amount)}:{}),
  }));
}

module.exports = { buildContractAuthority, buildVariationOrderCertificationReadiness, isQualifyingContractEvent, listContractEventFacts, listVariationOrderAuthorityFacts, money, voValue };
